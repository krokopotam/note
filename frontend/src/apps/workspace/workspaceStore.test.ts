/**
 * The store of one document: what is owed to the server, what a poll is allowed to
 * change, and when the window has to throw the document away and read it again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { workspaceApi } from './workspaceApi';
import { resetWorkspace, useWorkspace } from './workspaceStore';
import type {
  Workspace,
  WorkspaceBlock,
  WorkspaceChanges,
  WorkspaceDoc,
  WorkspaceEvent,
  WorkspaceImage,
  WorkspaceMember,
} from '../../api/types';

vi.mock('./workspaceApi', () => ({
  workspaceApi: {
    list: vi.fn(),
    create: vi.fn(),
    doc: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    people: vi.fn(),
    setMember: vi.fn(),
    changes: vi.fn(),
    addBlock: vi.fn(),
    saveBlocks: vi.fn(),
    removeBlock: vi.fn(),
    uploadImage: vi.fn(),
  },
}));

const api = vi.mocked(workspaceApi);

const workspace = (overrides: Partial<Workspace> = {}): Workspace => ({
  id: 1,
  title: 'Notatka',
  role: 'owner',
  member_count: 0,
  member_names: [],
  conversation_id: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

const block = (id: number, overrides: Partial<WorkspaceBlock> = {}): WorkspaceBlock => ({
  id,
  workspace_id: 1,
  kind: 'text',
  html: `akapit ${id}`,
  style: 'p',
  align: 'left',
  position: id,
  version: 1,
  image: null,
  updated_at: '2026-01-05T10:00:00.000Z',
  updated_by: 10,
  updated_by_name: 'ala',
  ...overrides,
});

const member = (id: number, username = `ola${id}`, permission: 'read' | 'edit' = 'edit'): WorkspaceMember => ({
  user_id: id,
  username,
  permission,
});

const doc = (overrides: Partial<WorkspaceDoc> = {}): WorkspaceDoc => ({
  workspace: workspace(),
  blocks: [],
  members: [],
  watermark: 10,
  ...overrides,
});

const event = (overrides: Partial<WorkspaceEvent> = {}): WorkspaceEvent => ({
  seq: 11,
  kind: 'block',
  block_id: null,
  block: null,
  workspace: null,
  actor_name: 'ola',
  created_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

const page = (overrides: Partial<WorkspaceChanges> = {}): WorkspaceChanges => ({
  events: [],
  watermark: 10,
  reset: false,
  workspace: workspace(),
  ...overrides,
});

const image = (overrides: Partial<WorkspaceImage> = {}): WorkspaceImage => ({
  id: 60,
  url: '/api/workspace-images/60',
  file_name: 'rzeka.png',
  mime: 'image/png',
  size: 120_040,
  created_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

/** The shape `api/client` throws: status, code and the Polish text of the backend. */
const fail = (status: number, code: string, message: string) => new ApiError(status, code, message);

beforeEach(() => {
  resetWorkspace();
  vi.clearAllMocks();
  api.list.mockResolvedValue({ items: [] });
  // Po każdym zapisie dokłada się pusty wiersz „na zaś" — niech mock ma co oddać,
  // kiedy test nie szykuje własnego (testy z `mockResolvedValueOnce` wygrywają).
  api.addBlock.mockResolvedValue(block(90, { html: '', position: 90 }));
});

describe('otwieranie dokumentu', () => {
  it('reads a document with its paragraphs, people and cursor', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(2), block(1)], members: [member(5)], watermark: 42 }));

    await useWorkspace.getState().open(1);

    const state = useWorkspace.getState();
    expect(state.activeId).toBe(1);
    expect(state.blocks.map((item) => item.id)).toEqual([1, 2]);
    expect(state.members).toEqual([member(5)]);
    expect(state.watermark).toBe(42);
    expect(state.status).toBe('ready');
  });

  it('rolls the chat out only when the document has a conversation', async () => {
    api.doc.mockResolvedValue(doc());
    await useWorkspace.getState().open(1);
    expect(useWorkspace.getState().chatOpen).toBe(false);

    api.doc.mockResolvedValue(doc({ workspace: workspace({ conversation_id: 77, member_count: 1 }) }));
    await useWorkspace.getState().open(1);
    expect(useWorkspace.getState().chatOpen).toBe(true);
  });

  it('lands back on the list when the access was taken away', async () => {
    api.doc.mockRejectedValue(fail(404, 'not_found', 'Brak takiego dokumentu.'));

    await useWorkspace.getState().open(1);

    const state = useWorkspace.getState();
    expect(state.activeId).toBeNull();
    expect(state.blocks).toEqual([]);
    expect(state.error).toBe('Brak takiego dokumentu.');
    expect(api.list).toHaveBeenCalled();
  });

  it('shows the reason the backend gave, in Polish', async () => {
    api.doc.mockRejectedValue(fail(403, 'not_editable', 'Ten dokument jest tylko do czytania.'));

    await useWorkspace.getState().open(1);

    expect(useWorkspace.getState().error).toBe('Ten dokument jest tylko do czytania.');
  });

  it('picks the first document of the list when the window starts without one', async () => {
    api.list.mockResolvedValue({ items: [workspace({ id: 3 }), workspace({ id: 4 })] });
    api.doc.mockResolvedValue(doc({ workspace: workspace({ id: 3 }) }));

    await useWorkspace.getState().init();

    expect(api.doc).toHaveBeenCalledWith(3);

    api.doc.mockResolvedValue(doc({ workspace: workspace({ id: 4 }) }));
    await useWorkspace.getState().init(4);

    expect(api.doc).toHaveBeenLastCalledWith(4);
  });
});

describe('to, co czeka na wysylke', () => {
  it('remembers a paragraph as changed and sends it once, after the pause', async () => {
    vi.useFakeTimers();
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [block(1, { html: '<b>poprawione</b>', version: 2 })] });
    useWorkspace.getState().editBlock(1, '<b>poprawione</b>');

    expect(useWorkspace.getState().pending[1]).toBe('<b>poprawione</b>');
    expect(api.saveBlocks).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);

    expect(api.saveBlocks).toHaveBeenCalledTimes(1);
    expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: '<b>poprawione</b>' }]);
    // What the server sanitized is what stays on screen — the writer sees what
    // everybody else will see.
    expect(useWorkspace.getState().blocks[0].html).toBe('<b>poprawione</b>');
    expect(useWorkspace.getState().pending[1]).toBeUndefined();
    vi.useRealTimers();
  });

  it('does not send the same paragraph twice when nothing was typed again', async () => {
    vi.useFakeTimers();
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [block(1)] });
    useWorkspace.getState().editBlock(1, 'dwa zdania');
    await vi.advanceTimersByTimeAsync(600);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(api.saveBlocks).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('keeps a paragraph waiting when it was typed in while the request was in flight', async () => {
    let resolve: (value: { blocks: WorkspaceBlock[] }) => void = () => {};
    api.saveBlocks.mockReturnValue(new Promise((done) => { resolve = done; }));

    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    useWorkspace.getState().editBlock(1, 'pierwsze');
    const sending = useWorkspace.getState().flush();

    useWorkspace.getState().editBlock(1, 'pierwsze dokończone');
    resolve({ blocks: [block(1, { html: 'pierwsze' })] });
    await sending;

    expect(useWorkspace.getState().pending[1]).toBe('pierwsze dokończone');
  });

  it('sends the shape of a paragraph together with its text', async () => {
    vi.useFakeTimers();
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'tytul' })] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [block(1, { style: 'h2' })] });
    useWorkspace.getState().editBlock(1, 'tytul');
    useWorkspace.getState().setShape(1, { style: 'h2' });

    await vi.advanceTimersByTimeAsync(600);

    expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: 'tytul', style: 'h2' }]);
    vi.useRealTimers();
  });

  it('applies a clicked shape at once, so the toolbar and the paragraph agree', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [] });
    useWorkspace.getState().setShape(1, { align: 'center' });

    expect(useWorkspace.getState().blocks[0].align).toBe('center');
    // The caret moved to the other paragraph and the toolbar followed it.
    useWorkspace.getState().setShape(2, { align: 'right' });
    expect(useWorkspace.getState().blocks[1].align).toBe('right');

    await useWorkspace.getState().flush();
    expect(api.saveBlocks).toHaveBeenCalledWith(1, [
      { id: 1, align: 'center' },
      { id: 2, align: 'right' },
    ]);
  });

  it('sends nothing when the toolbar was clicked on the shape it already had', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { style: 'h1' })] }));
    await useWorkspace.getState().open(1);

    useWorkspace.getState().setShape(1, { style: 'h1' });

    expect(useWorkspace.getState().pendingShape[1]).toBeUndefined();
    await useWorkspace.getState().flush();
    expect(api.saveBlocks).not.toHaveBeenCalled();
  });

  it('leaves a paragraph marked as changed when the write did not go through', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockRejectedValue(fail(500, 'boom', 'Nie udało się zapisać.'));
    useWorkspace.getState().editBlock(1, 'nowe');
    await useWorkspace.getState().flush();

    expect(useWorkspace.getState().pending[1]).toBe('nowe');
    expect(useWorkspace.getState().saving).toBe(false);
    expect(useWorkspace.getState().error).toBe('Nie udało się zapisać.');
  });

  it('stops sending the moment the window is closed', async () => {
    vi.useFakeTimers();
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    useWorkspace.getState().editBlock(1, 'niedokończone');
    useWorkspace.getState().close();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(api.saveBlocks).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('podzial i laczenie akapitow', () => {
  it('puts the second half in a new paragraph under the first', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'razdwa' })] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockResolvedValue(block(2, { html: 'dwa', position: 1.5 }));
    api.saveBlocks.mockResolvedValue({ blocks: [] });

    const created = await useWorkspace.getState().splitBlock(1, 'raz', 'dwa');

    expect(created?.id).toBe(2);
    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: 'dwa', style: 'p' });
    // The half left behind was sent without waiting out the pause.
    expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: 'raz' }]);
    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1, 2]);
  });

  it('continues a list with the same list shape', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { style: 'bullet' })] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockResolvedValue(block(2, { style: 'bullet' }));
    await useWorkspace.getState().splitBlock(1, '', 'nowy');

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: 'nowy', style: 'bullet' });
  });

  it('joins two paragraphs and forgets the one that disappeared', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [] });
    api.removeBlock.mockResolvedValue(undefined);

    await expect(useWorkspace.getState().joinWithPrevious(2, 1, 'razdwa')).resolves.toBe(1);

    expect(api.removeBlock).toHaveBeenCalledWith(1, 2);
    const state = useWorkspace.getState();
    expect(state.blocks.map((item) => item.id)).toEqual([1]);
    expect(state.blocks[0].html).toBe('razdwa');
    expect(state.pending[2]).toBeUndefined();
  });

  it('refuses to join the first paragraph with nothing', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    await expect(useWorkspace.getState().joinWithPrevious(1, 99, 'x')).resolves.toBeNull();
    expect(api.removeBlock).not.toHaveBeenCalled();
  });

  it('says so when a new paragraph could not be made', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockRejectedValue(fail(403, 'not_editable', 'Ten dokument jest tylko do czytania.'));

    await expect(useWorkspace.getState().addBlock({ afterId: 1, html: 'x' })).resolves.toBeNull();
    expect(useWorkspace.getState().error).toBe('Ten dokument jest tylko do czytania.');
  });
});

describe('pusty wiersz po zapisie', () => {
  it('dokłada się, kiedy zapisany dokument kończy się pełnym wierszem', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'raz' })] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [block(1, { html: 'raz dwa' })] });
    api.addBlock.mockResolvedValue(block(2, { html: '', position: 2 }));

    useWorkspace.getState().editBlock(1, 'raz dwa');
    await useWorkspace.getState().flush();

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: '', style: 'p' });
    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1, 2]);
  });

  it('nie prosi o nic, kiedy dokument kończy się już pustym wierszem', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'raz' }), block(2, { html: '' })] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [block(1, { html: 'raz dwa' })] });

    useWorkspace.getState().editBlock(1, 'raz dwa');
    await useWorkspace.getState().flush();

    expect(api.addBlock).not.toHaveBeenCalled();
  });

  it('nie dokłada wiersza, kiedy człowiek łączy dwa wiersze w górę', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2)] }));
    await useWorkspace.getState().open(1);

    api.saveBlocks.mockResolvedValue({ blocks: [] });
    api.removeBlock.mockResolvedValue(undefined);

    await useWorkspace.getState().joinWithPrevious(2, 1, 'razdwa');

    expect(api.addBlock).not.toHaveBeenCalled();
    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1]);
  });
});

describe('pusty wiersz na koncu dokumentu', () => {
  it('asks for one under the last paragraph when the last one has words', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2)] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockResolvedValue(block(3, { html: '', position: 3 }));
    const created = await useWorkspace.getState().ensureLastBlock();

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 2, html: '', style: 'p' });
    expect(created?.id).toBe(3);
    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1, 2, 3]);
  });

  it('leaves a document that already ends with an empty paragraph alone', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2, { html: '' })] }));
    await useWorkspace.getState().open(1);

    await expect(useWorkspace.getState().ensureLastBlock()).resolves.toBeNull();
    expect(api.addBlock).not.toHaveBeenCalled();
  });

  it('counts the words typed but not sent yet as filling the last row', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: '' })] }));
    await useWorkspace.getState().open(1);

    // Wklejony adres jest w `pending`: na ekranie wiersz jest pelny, serwer o tym
    // jeszcze nie wie i pusty wiersz pod nim nalezy sie dokladnie tak samo.
    useWorkspace.getState().editBlock(1, '<a href="https://a.pl">https://a.pl</a>');
    api.addBlock.mockResolvedValue(block(2, { html: '', position: 2 }));

    await useWorkspace.getState().ensureLastBlock();

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: '', style: 'p' });
  });

  it('treats a picture as a row that cannot be written in', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(7, { kind: 'image', html: '' })] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockResolvedValue(block(8, { html: '', position: 8 }));
    await useWorkspace.getState().ensureLastBlock();

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 7, html: '', style: 'p' });
  });

  it('starts a document that has no paragraph at all', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [] }));
    await useWorkspace.getState().open(1);

    api.addBlock.mockResolvedValue(block(4, { html: '' }));
    await useWorkspace.getState().ensureLastBlock();

    expect(api.addBlock).toHaveBeenCalledWith(1, { after: null, html: '', style: 'p' });
  });
});

describe('obraz w tresci', () => {
  it('uploads a picture and gives it a paragraph of its own', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.uploadImage.mockResolvedValue(image());
    api.addBlock.mockResolvedValue(block(7, { kind: 'image', html: '', image: image() }));

    const created = await useWorkspace.getState().uploadImage(new File(['x'], 'rzeka.png'), 1);

    expect(created?.id).toBe(7);
    expect(api.uploadImage).toHaveBeenCalledWith(1, expect.any(File));
    expect(api.addBlock).toHaveBeenCalledWith(1, { kind: 'image', attachmentId: 60, after: 1 });
    expect(useWorkspace.getState().blocks[1].kind).toBe('image');
    expect(useWorkspace.getState().uploading).toBe(0);
  });

  it('reports a refused picture and adds nothing to the document', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.uploadImage.mockRejectedValue(fail(413, 'too_large', 'Plik jest za duży.'));

    await expect(useWorkspace.getState().uploadImage(new File(['x'], 'za-duzy.png'), null)).resolves.toBeNull();

    expect(api.addBlock).not.toHaveBeenCalled();
    expect(useWorkspace.getState().blocks).toHaveLength(1);
    expect(useWorkspace.getState().error).toBe('Plik jest za duży.');
    expect(useWorkspace.getState().uploading).toBe(0);
  });

  it('drops a paragraph on request, text and picture alike', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1), block(2)] }));
    await useWorkspace.getState().open(1);

    api.removeBlock.mockResolvedValue(undefined);
    await useWorkspace.getState().removeBlock(2);

    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1]);
  });
});

describe('ludzie i czat', () => {
  it('rolls the chat out the moment the first person is invited', async () => {
    api.doc.mockResolvedValue(doc({ workspace: workspace() }));
    await useWorkspace.getState().open(1);
    expect(useWorkspace.getState().chatOpen).toBe(false);

    api.people.mockResolvedValue({ items: [{ id: 5, username: 'ola' }] });
    await useWorkspace.getState().openInvite();
    expect(useWorkspace.getState().inviteOpen).toBe(true);

    api.setMember.mockResolvedValue({
      workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
      members: [member(5)],
    });
    await useWorkspace.getState().invite(5, 'edit');

    const state = useWorkspace.getState();
    expect(state.members).toEqual([member(5)]);
    expect(state.chatOpen).toBe(true);
    expect(state.workspace?.conversation_id).toBe(77);
    // The invited account is no longer offered in the picker.
    expect(state.people).toEqual([]);
  });

  it('rolls the chat away when the last person is let go', async () => {
    api.doc.mockResolvedValue(
      doc({ workspace: workspace({ conversation_id: 77, member_count: 1 }), members: [member(5)] }),
    );
    await useWorkspace.getState().open(1);

    api.setMember.mockResolvedValue({ workspace: workspace(), members: [] });
    await useWorkspace.getState().revoke(5);

    const state = useWorkspace.getState();
    expect(state.members).toEqual([]);
    expect(state.chatOpen).toBe(false);
  });

  it('keeps the picker filled when the account does not exist', async () => {
    api.doc.mockResolvedValue(doc());
    await useWorkspace.getState().open(1);

    api.people.mockResolvedValue({ items: [{ id: 5, username: 'ola' }] });
    await useWorkspace.getState().openInvite();

    api.setMember.mockRejectedValue(fail(404, 'no_such_user', 'Brak takiego konta.'));
    await useWorkspace.getState().invite(99, 'edit');

    expect(useWorkspace.getState().error).toBe('Brak takiego konta.');
    expect(useWorkspace.getState().members).toEqual([]);
    expect(useWorkspace.getState().people).toEqual([{ id: 5, username: 'ola' }]);
  });
});

describe('odpytywanie logu zmian', () => {
  it('applies what the server reports and moves the cursor along', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)], watermark: 10 }));
    await useWorkspace.getState().open(1);

    api.changes.mockResolvedValue(
      page({
        events: [event({ seq: 11, block_id: 2, block: block(2, { html: 'nowy akapit', position: 2 }) })],
        watermark: 12,
      }),
    );

    await useWorkspace.getState().poll();

    expect(api.changes).toHaveBeenCalledWith(1, 10);
    expect(useWorkspace.getState().blocks.map((item) => item.id)).toEqual([1, 2]);
    expect(useWorkspace.getState().blocks[1].html).toBe('nowy akapit');
    expect(useWorkspace.getState().watermark).toBe(12);
  });

  it('never rewrites the paragraph the person is typing in', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'moje zdanie' })] }));
    await useWorkspace.getState().open(1);

    useWorkspace.getState().focusBlock(1);
    useWorkspace.getState().editBlock(1, 'moje zdanie w toku');

    api.changes.mockResolvedValue(
      page({ events: [event({ block_id: 1, block: block(1, { html: 'ktoś mnie nadpisał' }) })], watermark: 13 }),
    );
    await useWorkspace.getState().poll();

    const state = useWorkspace.getState();
    // Ani obca wersja, ani to, co wpisane, nie ginie: akapit trzyma ostatni tekst
    // potwierdzony przez serwer, a pisanie czeka w `pending`.
    expect(state.blocks[0].html).toBe('moje zdanie');
    expect(state.pending[1]).toBe('moje zdanie w toku');
    expect(state.watermark).toBe(13);
  });

  it('rewrites a paragraph that is merely focused, with nothing typed in it', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    useWorkspace.getState().focusBlock(1);
    api.changes.mockResolvedValue(
      page({ events: [event({ block_id: 1, block: block(1, { html: 'poprawione przez ole' }) })] }),
    );
    await useWorkspace.getState().poll();

    expect(useWorkspace.getState().blocks[0].html).toBe('poprawione przez ole');
  });

  it('reads a title change straight from the event', async () => {
    api.doc.mockResolvedValue(doc());
    await useWorkspace.getState().open(1);

    api.changes.mockResolvedValue(
      page({ events: [event({ kind: 'title', workspace: workspace({ title: 'Nowy tytuł' }) })], watermark: 14 }),
    );
    await useWorkspace.getState().poll();

    expect(useWorkspace.getState().workspace?.title).toBe('Nowy tytuł');
  });

  it('reads the document again when the log says it rolled over', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.changes.mockResolvedValue(page({ reset: true, watermark: 900 }));
    api.doc.mockResolvedValue(doc({ blocks: [block(5, { html: 'po przeładowaniu' })], watermark: 900 }));

    await useWorkspace.getState().poll();

    expect(api.doc).toHaveBeenCalledTimes(2);
    expect(useWorkspace.getState().blocks[0].html).toBe('po przeładowaniu');
    expect(useWorkspace.getState().watermark).toBe(900);
  });

  it('reads the document again when somebody joined or left', async () => {
    api.doc.mockResolvedValue(doc());
    await useWorkspace.getState().open(1);

    api.changes.mockResolvedValue(page({ events: [event({ kind: 'member' })], watermark: 15 }));
    api.doc.mockResolvedValue(
      doc({ workspace: workspace({ conversation_id: 77, member_count: 1 }), members: [member(5)], watermark: 15 }),
    );

    await useWorkspace.getState().poll();

    expect(api.doc).toHaveBeenCalledTimes(2);
    expect(useWorkspace.getState().members).toHaveLength(1);
    expect(useWorkspace.getState().chatOpen).toBe(true);
  });

  it('closes the document when the poll says the access is gone', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.changes.mockRejectedValue(fail(404, 'not_found', 'Brak takiego dokumentu.'));
    await useWorkspace.getState().poll();

    expect(useWorkspace.getState().activeId).toBeNull();
    expect(useWorkspace.getState().error).toBe('Brak takiego dokumentu.');
  });

  it('leaves the document on screen when the backend is merely unreachable', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1)] }));
    await useWorkspace.getState().open(1);

    api.changes.mockRejectedValue(fail(503, 'unavailable', 'Serwer nie odpowiada.'));
    await useWorkspace.getState().poll();

    expect(useWorkspace.getState().activeId).toBe(1);
    expect(useWorkspace.getState().blocks).toHaveLength(1);
  });

  it('does not ask at all without a document open', async () => {
    await useWorkspace.getState().poll();

    expect(api.changes).not.toHaveBeenCalled();
  });
});

describe('tytul', () => {
  it('renames the document on the server and in the list', async () => {
    api.doc.mockResolvedValue(doc());
    api.list.mockResolvedValue({ items: [workspace()] });
    await useWorkspace.getState().init();

    api.rename.mockResolvedValue(workspace({ title: 'Nowy tytuł' }));
    await useWorkspace.getState().rename('Nowy tytuł');

    expect(api.rename).toHaveBeenCalledWith(1, 'Nowy tytuł');
    expect(useWorkspace.getState().workspace?.title).toBe('Nowy tytuł');
    expect(useWorkspace.getState().workspaces[0].title).toBe('Nowy tytuł');
  });

  it('makes a document and opens it straight away', async () => {
    api.create.mockResolvedValue(doc({ workspace: workspace({ id: 2, title: 'Nowy dokument' }) }));

    await useWorkspace.getState().create('Nowy dokument');

    const state = useWorkspace.getState();
    expect(state.activeId).toBe(2);
    expect(state.workspaces.map((item) => item.id)).toEqual([2]);
    expect(state.status).toBe('ready');
  });

  it('opens the next document when the current one is thrown away', async () => {
    api.list.mockResolvedValue({ items: [workspace({ id: 1 }), workspace({ id: 2 })] });
    api.doc.mockResolvedValue(doc({ workspace: workspace({ id: 1 }) }));
    await useWorkspace.getState().init();

    api.remove.mockResolvedValue(undefined);
    api.doc.mockResolvedValue(doc({ workspace: workspace({ id: 2 }) }));
    await useWorkspace.getState().removeActive();

    expect(api.remove).toHaveBeenCalledWith(1);
    expect(api.doc).toHaveBeenLastCalledWith(2);
    expect(useWorkspace.getState().activeId).toBe(2);
  });
});
