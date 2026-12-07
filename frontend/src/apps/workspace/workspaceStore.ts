import { create } from 'zustand';
import { WORKSPACE_PUSH_DEBOUNCE_MS } from '@note/shared/manifest';
import { ApiError } from '../../api/client';
import { workspaceApi } from './workspaceApi';
import { applyEvents, asBlockStyle, isEmptyHtml, sortBlocks, styleForNewBlock } from './documentModel';
import type {
  Workspace,
  WorkspaceAlignment,
  WorkspaceBlock,
  WorkspaceBlockStyle,
  WorkspaceMember,
} from '../../api/types';

/**
 * The workspace window: the list of documents, the one that is open, its
 * paragraphs, its people, and what is waiting to be sent.
 *
 * Three things are worth naming, because everything else follows from them:
 *
 * **The store holds no timer.** A component decides when to poll and when to
 * flush, so closing the window or hiding the tab stops the traffic without the
 * store knowing anything about either. The one module-level timer is the debounce
 * for typing, exactly as in the notepad: a keystroke must not cost a request.
 *
 * **`blocks` is what the server said, plus what we changed.** A paragraph being
 * typed in also has its text in `pending`; the element on screen is the working
 * copy and is never rewritten under the caret. That is how somebody else's poll
 * cannot steal the cursor out of a sentence in the middle.
 *
 * **A change arrives as data, not as a hint.** `poll` folds the change log into
 * the paragraphs it is given; the window repaints the ones that moved and leaves
 * the one it is typing in alone.
 */

/** Text waiting to be sent for one paragraph. */
type Pending = Record<number, string>;
/** Shape waiting to be sent for one paragraph (nagłówek, wyrównanie, list). */
type PendingShape = Record<number, { style?: WorkspaceBlockStyle; align?: WorkspaceAlignment }>;

interface WorkspaceStore {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;

  workspaces: Workspace[];
  listLoaded: boolean;

  activeId: number | null;
  workspace: Workspace | null;
  blocks: WorkspaceBlock[];
  members: WorkspaceMember[];
  /** Cursor into the change log; goes straight back to the next poll. */
  watermark: number;

  pending: Pending;
  pendingShape: PendingShape;
  saving: boolean;
  /** How many pictures are on their way to the server right now. */
  uploading: number;
  /** Paragraph the caret is in — the one a remote version may not overwrite. */
  focusedId: number | null;

  people: Array<{ id: number; username: string }>;
  inviteOpen: boolean;
  /** Whether the chat panel of this document is rolled out or rolled up. */
  chatOpen: boolean;
  /**
   * What the phone shows: the document or the conversation. On a wide window both
   * are on screen at once and this says nothing.
   */
  chatTab: 'document' | 'chat';
  /** Lines that arrived while the person was looking at the document. */
  chatUnread: number;

  init: (workspaceId?: number) => Promise<void>;
  refreshList: () => Promise<void>;
  open: (id: number) => Promise<void>;
  close: () => void;
  create: (title: string) => Promise<void>;
  rename: (title: string) => Promise<void>;
  removeActive: () => Promise<void>;

  openInvite: () => Promise<void>;
  closeInvite: () => void;
  invite: (userId: number, permission: 'read' | 'edit') => Promise<void>;
  revoke: (userId: number) => Promise<void>;

  toggleChat: () => void;
  /** Phone: which of the two panes is on screen. Reading the chat settles the glow. */
  setChatTab: (tab: 'document' | 'chat') => void;
  /** A poll found lines from somebody else while the chat was off screen. */
  noteChat: (count: number) => void;
  clearChatUnread: () => void;
  focusBlock: (id: number | null) => void;

  editBlock: (id: number, html: string) => void;
  setShape: (id: number, patch: { style?: WorkspaceBlockStyle; align?: WorkspaceAlignment }) => void;
  addBlock: (input: { afterId: number | null; html?: string; style?: WorkspaceBlockStyle }) => Promise<WorkspaceBlock | null>;
  /**
   * A paragraph to write in at the very end of the document, created when the
   * document does not end with an empty one. `null` when it already does.
   */
  ensureLastBlock: () => Promise<WorkspaceBlock | null>;
  /** Enter: this paragraph keeps `before`, a new one under it takes `after`. */
  splitBlock: (id: number, before: string, after: string) => Promise<WorkspaceBlock | null>;
  /** Backspace at the start: both halves become one paragraph, focused at the seam. */
  joinWithPrevious: (id: number, previousId: number, mergedHtml: string) => Promise<number | null>;
  removeBlock: (id: number) => Promise<void>;
  /** A picture that arrived: its own paragraph, under the one it was inserted from. */
  addImageBlock: (attachmentId: number, afterId: number | null) => Promise<WorkspaceBlock | null>;
  uploadImage: (file: File, afterId: number | null) => Promise<WorkspaceBlock | null>;

  /**
   * Send the paragraphs that changed. `keepTrailingRow` (default) also asks for
   * the empty paragraph under the last one; joining rows upwards switches it off.
   */
  flush: (options?: { keepTrailingRow?: boolean }) => Promise<void>;
  poll: () => Promise<void>;
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/** The window's reset point, and what `resetWorkspace` puts back. */
export const workspaceDefaults: Pick<
  WorkspaceStore,
  | 'status'
  | 'error'
  | 'workspaces'
  | 'listLoaded'
  | 'activeId'
  | 'workspace'
  | 'blocks'
  | 'members'
  | 'watermark'
  | 'pending'
  | 'pendingShape'
  | 'saving'
  | 'uploading'
  | 'focusedId'
  | 'people'
  | 'inviteOpen'
  | 'chatOpen'
  | 'chatTab'
  | 'chatUnread'
> = {
  status: 'idle',
  error: null,
  workspaces: [],
  listLoaded: false,
  activeId: null,
  workspace: null,
  blocks: [],
  members: [],
  watermark: 0,
  pending: {},
  pendingShape: {},
  saving: false,
  uploading: 0,
  focusedId: null,
  people: [],
  inviteOpen: false,
  chatOpen: true,
  chatTab: 'document',
  chatUnread: 0,
};

export const useWorkspace = create<WorkspaceStore>((set, get) => ({
  ...workspaceDefaults,

  init: async (workspaceId) => {
    set({ status: 'loading', error: null });
    try {
      const { items } = await workspaceApi.list();
      set({ workspaces: items, listLoaded: true, status: 'ready' });

      const wanted = workspaceId ?? get().activeId;
      const chosen = items.find((item) => item.id === wanted) ?? items[0] ?? null;
      if (chosen) await get().open(chosen.id);
    } catch (error) {
      set({ status: 'error', error: describe(error) });
    }
  },

  refreshList: async () => {
    try {
      const { items } = await workspaceApi.list();
      set({ workspaces: items, listLoaded: true });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  open: async (id) => {
    cancelWorkspacePush();
    set({
      activeId: id,
      status: 'loading',
      error: null,
      pending: {},
      pendingShape: {},
      focusedId: null,
      inviteOpen: false,
      // Nobody wants to land in a conversation when they asked for a document.
      chatTab: 'document',
      chatUnread: 0,
    });
    try {
      const doc = await workspaceApi.doc(id);
      set({
        workspace: doc.workspace,
        // A document opened while its chat was collapsed stays collapsed only if
        // there is no chat to show — an invitation is a reason to open it again.
        chatOpen: doc.workspace.conversation_id !== null,
        // Ordered here rather than trusted from the answer: every later change is
        // folded in by position too, and one shared rule is cheaper than two.
        blocks: sortBlocks(doc.blocks),
        members: doc.members,
        watermark: doc.watermark,
        status: 'ready',
      });
    } catch (error) {
      // A share taken away while the window was open: back to the list.
      set({ status: 'error', error: describe(error), activeId: null, workspace: null, blocks: [], members: [] });
      await get().refreshList();
    }
  },

  close: () => {
    cancelWorkspacePush();
    set({ ...workspaceDefaults, workspaces: get().workspaces, listLoaded: get().listLoaded });
  },

  create: async (title) => {
    try {
      const doc = await workspaceApi.create(title);
      set({
        workspaces: [doc.workspace, ...get().workspaces],
        activeId: doc.workspace.id,
        workspace: doc.workspace,
        blocks: sortBlocks(doc.blocks),
        members: doc.members,
        watermark: doc.watermark,
        pending: {},
        pendingShape: {},
        chatOpen: false,
        status: 'ready',
        error: null,
      });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  rename: async (title) => {
    const { activeId } = get();
    if (activeId === null) return;
    try {
      const updated = await workspaceApi.rename(activeId, title);
      set({
        workspace: updated,
        workspaces: get().workspaces.map((item) => (item.id === updated.id ? updated : item)),
      });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  removeActive: async () => {
    const { activeId } = get();
    if (activeId === null) return;
    cancelWorkspacePush();
    try {
      await workspaceApi.remove(activeId);
      const rest = get().workspaces.filter((item) => item.id !== activeId);
      set({
        ...workspaceDefaults,
        workspaces: rest,
        listLoaded: true,
        status: 'ready',
      });
      if (rest.length > 0) await get().open(rest[0].id);
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  openInvite: async () => {
    const { activeId } = get();
    if (activeId === null) return;
    try {
      const { items } = await workspaceApi.people(activeId);
      set({ people: items, inviteOpen: true, error: null });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  closeInvite: () => set({ inviteOpen: false }),

  invite: async (userId, permission) => {
    const { activeId } = get();
    if (activeId === null) return;
    try {
      const result = await workspaceApi.setMember(activeId, userId, permission);
      set({
        workspace: result.workspace,
        members: result.members,
        // The chat exists from the first invitation — that is what it is for.
        chatOpen: true,
        people: get().people.filter((person) => person.id !== userId),
        workspaces: get().workspaces.map((item) => (item.id === result.workspace.id ? result.workspace : item)),
      });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  revoke: async (userId) => {
    const { activeId } = get();
    if (activeId === null) return;
    try {
      const result = await workspaceApi.setMember(activeId, userId, null);
      const gone = get().members.find((member) => member.user_id === userId);
      set({
        workspace: result.workspace,
        members: result.members,
        chatOpen: result.workspace.conversation_id !== null && result.members.length > 0,
        people: gone ? [...get().people, { id: gone.user_id, username: gone.username }] : get().people,
        workspaces: get().workspaces.map((item) => (item.id === result.workspace.id ? result.workspace : item)),
      });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  toggleChat: () => set({ chatOpen: !get().chatOpen }),

  setChatTab: (tab) => {
    set({ chatTab: tab });
    if (tab === 'chat') set({ chatUnread: 0 });
  },

  noteChat: (count) => {
    if (count <= 0) return;
    // The tab glows, the number does not have to be exact — it says „there is
    // something new”, not „exactly seven lines”, and it clears on being read.
    set({ chatUnread: Math.min(99, get().chatUnread + count) });
  },

  clearChatUnread: () => set({ chatUnread: 0 }),

  focusBlock: (id) => set({ focusedId: id }),

  editBlock: (id, html) => {
    set({ pending: { ...get().pending, [id]: html } });
    schedulePush(get);
  },

  setShape: (id, patch) => {
    const block = get().blocks.find((item) => item.id === id);
    if (!block) return;
    const next = { ...patch };
    // Nothing to send when the toolbar was clicked on the shape it already has.
    if (next.style === block.style) delete next.style;
    if (next.align === block.align) delete next.align;
    if (Object.keys(next).length === 0) return;

    set({
      // The shape is ours the moment it is clicked: the toolbar and the paragraph
      // have to agree, and one click is not worth a debounce.
      blocks: get().blocks.map((item) => (item.id === id ? { ...item, ...next } : item)),
      pendingShape: { ...get().pendingShape, [id]: { ...get().pendingShape[id], ...next } },
    });
    schedulePush(get);
  },

  addBlock: async (input) => {
    const { activeId } = get();
    if (activeId === null) return null;
    try {
      const block = await workspaceApi.addBlock(activeId, {
        after: input.afterId,
        ...(input.html === undefined ? {} : { html: input.html }),
        ...(input.style === undefined ? {} : { style: input.style }),
      });
      set({ blocks: sortBlocks([...get().blocks, block]) });
      return block;
    } catch (error) {
      set({ error: describe(error) });
      return null;
    }
  },

  /**
   * The row under the last one, whenever the last one has words in it.
   *
   * A document that ends on a full row has no place for the next entry: a picture
   * takes no caret and a filled paragraph is already taken, so leaving a line
   * without `Enter` would leave the person with nothing to click into. Idempotent
   * by construction — a document that already ends with an empty paragraph asks
   * for nothing, which is what makes it safe to call after every save.
   *
   * `pending` counts as the text of a paragraph, because the letters typed a
   * second ago are what the person sees, not what the server stored yet.
   */
  ensureLastBlock: async () => {
    const { blocks, pending } = get();
    const ordered = sortBlocks(blocks);
    const last = ordered[ordered.length - 1] ?? null;

    if (last !== null && last.kind === 'text' && isEmptyHtml(pending[last.id] ?? last.html)) return null;
    return get().addBlock({ afterId: last?.id ?? null, html: '', style: 'p' });
  },

  splitBlock: async (id, before, after) => {
    const { blocks } = get();
    const current = blocks.find((block) => block.id === id);
    if (!current) return null;

    // The half on screen is the paragraph from now on — before the request, so the
    // letters the person already typed do not flicker back.
    set({
      blocks: blocks.map((block) => (block.id === id ? { ...block, html: before } : block)),
      pending: { ...get().pending, [id]: before },
    });

    const created = await get().addBlock({
      afterId: id,
      html: after,
      style: styleForNewBlock(asBlockStyle(current.style)),
    });
    if (created) {
      // Both halves are settled now — send at once instead of waiting out the pause.
      void get().flush();
    }
    return created;
  },

  joinWithPrevious: async (id, previousId, mergedHtml) => {
    const { activeId, blocks } = get();
    if (activeId === null) return null;

    // Both halves have to be on screen: a window that already saw the neighbour
    // disappear (a poll, another person's Backspace) must not send a paragraph into
    // one that is not there.
    if (!blocks.some((block) => block.id === id) || !blocks.some((block) => block.id === previousId)) {
      return null;
    }

    set({
      blocks: blocks.map((block) => (block.id === previousId ? { ...block, html: mergedHtml } : block)),
      pending: { ...get().pending, [previousId]: mergedHtml },
    });

    try {
      // Łączenie w górę to człowiek, który wiersz **zabiera**, a nie prosi o nowy —
      // pusty wiersz wróci sam przy następnym zapisie, jeśli będzie potrzebny.
      await get().flush({ keepTrailingRow: false });
      await workspaceApi.removeBlock(activeId, id);
      set({
        blocks: get().blocks.filter((block) => block.id !== id),
        pending: withoutKey(get().pending, id),
        pendingShape: withoutKey(get().pendingShape, id),
      });
      return previousId;
    } catch (error) {
      set({ error: describe(error) });
      return null;
    }
  },

  removeBlock: async (id) => {
    const { activeId } = get();
    if (activeId === null) return;
    try {
      await workspaceApi.removeBlock(activeId, id);
      set({
        blocks: get().blocks.filter((block) => block.id !== id),
        pending: withoutKey(get().pending, id),
        pendingShape: withoutKey(get().pendingShape, id),
      });
    } catch (error) {
      set({ error: describe(error) });
    }
  },

  addImageBlock: async (attachmentId, afterId) => {
    const { activeId } = get();
    if (activeId === null) return null;
    try {
      const block = await workspaceApi.addBlock(activeId, { kind: 'image', attachmentId, after: afterId });
      set({ blocks: sortBlocks([...get().blocks, block]) });
      return block;
    } catch (error) {
      set({ error: describe(error) });
      return null;
    }
  },

  uploadImage: async (file, afterId) => {
    const { activeId } = get();
    if (activeId === null) return null;

    set({ uploading: get().uploading + 1 });
    try {
      const image = await workspaceApi.uploadImage(activeId, file);
      return await get().addImageBlock(image.id, afterId);
    } catch (error) {
      set({ error: describe(error) });
      return null;
    } finally {
      set({ uploading: Math.max(0, get().uploading - 1) });
    }
  },

  /**
   * Send the paragraphs that changed.
   *
   * The answer is the sanitized form of each: the writer sees what everybody else
   * will see. A paragraph whose text moved on while the request was in flight
   * stays pending and goes with the next one, so nothing typed during a save is
   * ever lost or double-sent.
   */
  flush: async ({ keepTrailingRow = true } = {}) => {
    const { activeId, pending, pendingShape } = get();
    if (activeId === null) return;

    const ids = new Set([...Object.keys(pending), ...Object.keys(pendingShape)].map(Number));
    if (ids.size === 0) return;

    const items = [...ids].map((id) => ({
      id,
      ...(pending[id] === undefined ? {} : { html: pending[id] }),
      ...(pendingShape[id]?.style === undefined ? {} : { style: pendingShape[id].style }),
      ...(pendingShape[id]?.align === undefined ? {} : { align: pendingShape[id].align }),
    }));
    const sent = { pending: { ...pending }, pendingShape: { ...pendingShape } };

    cancelWorkspacePush();
    set({ saving: true });
    try {
      const { blocks } = await workspaceApi.saveBlocks(activeId, items);
      const rest = { ...get().pending };
      const restShape = { ...get().pendingShape };
      for (const id of ids) {
        if (rest[id] === sent.pending[id]) delete rest[id];
        if (restShape[id] === sent.pendingShape[id]) delete restShape[id];
      }

      const byId = new Map(get().blocks.map((block) => [block.id, block]));
      for (const block of blocks) byId.set(block.id, block);

      set({ blocks: sortBlocks([...byId.values()]), pending: rest, pendingShape: restShape, saving: false });
      // Somebody kept typing while we were sending: it goes now, not in an hour.
      if (Object.keys(rest).length > 0 || Object.keys(restShape).length > 0) schedulePush(get);
      // Saving is the one moment where the window knows what the document really
      // ends with, so this is where the empty row under the last one is asked for:
      // it covers typing, leaving a paragraph (blur commits too) and the toolbar —
      // without anybody having to press Enter for the next entry.
      if (keepTrailingRow) await get().ensureLastBlock();
    } catch (error) {
      set({ saving: false, error: describe(error) });
    }
  },

  /**
   * One turn of “what happened since I last looked”.
   *
   * `reset` is not an error: the log is trimmed, and a window left open over the
   * weekend simply reads the document again.
   */
  poll: async () => {
    const { activeId, watermark, focusedId } = get();
    if (activeId === null) return;

    try {
      const page = await workspaceApi.changes(activeId, watermark);
      if (page.reset) {
        await get().open(activeId);
        return;
      }
      if (page.events.length === 0) {
        set({ watermark: page.watermark });
        return;
      }

      // The paragraph being typed in is not touched, whatever the log says about it.
      const protectedIds = new Set<number>();
      if (focusedId !== null && (get().pending[focusedId] !== undefined || get().pendingShape[focusedId] !== undefined)) {
        protectedIds.add(focusedId);
      }

      const result = applyEvents(get().blocks, page.events, protectedIds);
      const described = [...page.events].reverse().find((event) => event.workspace !== null);
      set({
        blocks: result.blocks,
        watermark: page.watermark,
        workspace: described?.workspace ?? get().workspace,
      });

      // The roster and the conversation are not in the log as data — re-read them.
      if (result.reload) await get().open(activeId);
    } catch (error) {
      // 404 from the change log means the access was taken away while the window
      // was open: asking again is pointless, so the document is put back and the
      // person lands on the list with the reason on screen.
      if (error instanceof ApiError && error.status === 404) {
        cancelWorkspacePush();
        set({ ...workspaceDefaults, status: 'error', error: describe(error) });
        await get().refreshList();
        return;
      }
      // Anything else (a wifi blip, the backend restarting) leaves the document on
      // screen; the next poll asks again and usually fixes it.
      set({ error: describe(error) });
    }
  },
}));

function schedulePush(get: () => WorkspaceStore): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void get().flush();
  }, WORKSPACE_PUSH_DEBOUNCE_MS);
}

/** Drop the pending push; the window closing or the test ending. */
export function cancelWorkspacePush(): void {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
}

/** Back to an empty window; used by tests and when the shell closes the app. */
export function resetWorkspace(): void {
  cancelWorkspacePush();
  useWorkspace.setState(workspaceDefaults);
}

function withoutKey<T>(source: Record<number, T>, key: number): Record<number, T> {
  const copy = { ...source };
  delete copy[key];
  return copy;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'nieznany błąd';
}
