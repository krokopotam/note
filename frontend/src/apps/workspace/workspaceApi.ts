import { request, uploadRaw } from '../../api/client';
import type {
  Workspace,
  WorkspaceBlock,
  WorkspaceBlockStyle,
  WorkspaceAlignment,
  WorkspaceChanges,
  WorkspaceDoc,
  WorkspaceImage,
  WorkspaceMember,
  WorkspacePage,
} from '../../api/types';

/**
 * Every call the workspace window makes, in one file.
 *
 * Components never call `fetch` themselves: the URL shape lives in exactly one
 * place, and a component test can stub this module instead of the network.
 */
export const workspaceApi = {
  list: () => request<WorkspacePage>('/workspaces'),

  /** Creating answers with the whole document, so opening it costs nothing more. */
  create: (title: string) => request<WorkspaceDoc>('/workspaces', { method: 'POST', body: { title } }),

  doc: (workspaceId: number) => request<WorkspaceDoc>(`/workspaces/${workspaceId}`),

  rename: (workspaceId: number, title: string) =>
    request<Workspace>(`/workspaces/${workspaceId}`, { method: 'PATCH', body: { title } }),

  remove: (workspaceId: number) => request<void>(`/workspaces/${workspaceId}`, { method: 'DELETE' }),

  /** Accounts that could be invited — everybody but the person asking. */
  people: (workspaceId: number) =>
    request<{ items: Array<{ id: number; username: string }> }>(`/workspaces/${workspaceId}/people`),

  /** Invite (`read`/`edit`) or take away (`null`). The answer is the new roster. */
  setMember: (workspaceId: number, userId: number, permission: 'read' | 'edit' | null) =>
    request<{ workspace: Workspace; members: WorkspaceMember[] }>(
      `/workspaces/${workspaceId}/members`,
      { method: 'PUT', body: { user_id: userId, permission } },
    ),

  /**
   * What happened after our cursor. Each event carries the finished paragraph,
   * so applying a change costs no further request; `reset` means the cursor is
   * older than the log and the document has to be read again.
   */
  changes: (workspaceId: number, since: number) =>
    request<WorkspaceChanges>(`/workspaces/${workspaceId}/changes?since=${since}`),

  /**
   * A new paragraph. `after` names the neighbour it goes under (null = at the
   * end) — the server owns the ordering, so the window never sends a position.
   */
  addBlock: (
    workspaceId: number,
    input: {
      kind?: 'text' | 'image';
      html?: string;
      style?: WorkspaceBlockStyle;
      align?: WorkspaceAlignment;
      attachmentId?: number;
      after: number | null;
    },
  ) =>
    request<WorkspaceBlock>(`/workspaces/${workspaceId}/blocks`, {
      method: 'POST',
      body: {
        kind: input.kind ?? 'text',
        html: input.html ?? '',
        style: input.style ?? 'p',
        align: input.align ?? 'left',
        after: input.after,
        ...(input.attachmentId === undefined ? {} : { attachment_id: input.attachmentId }),
      },
    }),

  /** What typing sends: the paragraphs that changed, one request per pause. */
  saveBlocks: (
    workspaceId: number,
    items: Array<{ id: number; html?: string; style?: WorkspaceBlockStyle; align?: WorkspaceAlignment }>,
  ) =>
    request<{ blocks: WorkspaceBlock[] }>(`/workspaces/${workspaceId}/blocks`, {
      method: 'PATCH',
      body: { items },
    }),

  removeBlock: (workspaceId: number, blockId: number) =>
    request<void>(`/workspaces/${workspaceId}/blocks/${blockId}`, { method: 'DELETE' }),

  /**
   * A picture goes to the document first, then the paragraph that claims it —
   * two calls, because the bytes are streamed and a paragraph that fails to be
   * created must not leave the document showing a picture that is not there.
   */
  uploadImage: (workspaceId: number, file: File, onProgress?: (fraction: number) => void) =>
    uploadRaw<WorkspaceImage>(
      `/workspaces/${workspaceId}/images?name=${encodeURIComponent(file.name)}`,
      file,
      onProgress,
    ),
};
