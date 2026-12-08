/**
 * The workspace window, driven like a person: format a sentence, invite somebody,
 * roll the chat out and back in, drop a picture in, and let the other people's
 * changes arrive while a sentence is half-written.
 *
 * The API is a mock — what is proved here is what happens on screen, not what the
 * database does.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openRowMenu, pickRowAction } from '../../test/rowMenu';
import { workspaceApi } from './workspaceApi';
import { WorkspaceApp } from './WorkspaceApp';
import { resetWorkspace, useWorkspace } from './workspaceStore';
import { shrinkPicture } from '../../shared/pictures';
import { stubViewport, clearViewportStub } from '../../test/viewport';
import type { Workspace, WorkspaceBlock, WorkspaceChanges, WorkspaceDoc, WorkspaceImage } from '../../api/types';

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

// The chat panel polls on its own and has its own test; here it is a thing that
// is on screen or is not, plus a button that stands in for „somebody wrote”.
vi.mock('./WorkspaceChat', () => ({
  WorkspaceChat: ({
    conversationId,
    hidden,
    onIncoming,
  }: {
    conversationId: number;
    hidden?: boolean;
    onIncoming?: (count: number) => void;
  }) => (
    <div data-testid="chat-panel" hidden={hidden}>
      rozmowa {conversationId}
      <button type="button" data-testid="chat-incoming" onClick={() => onIncoming?.(2)}>
        niech ktoś napisze
      </button>
    </div>
  ),
}));

vi.mock('../../shared/pictures', () => ({
  shrinkPicture: vi.fn(async (file: File) => file),
  shouldShrink: vi.fn(() => false),
  formatKilo: vi.fn(() => '1 kB'),
}));

const api = vi.mocked(workspaceApi);

const workspace = (overrides: Partial<Workspace> = {}): Workspace => ({
  id: 1,
  title: 'Plan',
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

const image = (overrides: Partial<WorkspaceImage> = {}): WorkspaceImage => ({
  id: 60,
  url: '/api/workspace-images/60',
  file_name: 'rzeka.png',
  mime: 'image/png',
  size: 120_040,
  created_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

const doc = (overrides: Partial<WorkspaceDoc> = {}): WorkspaceDoc => ({
  workspace: workspace(),
  blocks: [block(1, { html: 'pierwszy akapit' }), block(2, { html: 'drugi akapit' })],
  members: [],
  watermark: 10,
  ...overrides,
});

const page = (overrides: Partial<WorkspaceChanges> = {}): WorkspaceChanges => ({
  events: [],
  watermark: 10,
  reset: false,
  workspace: workspace(),
  ...overrides,
});

const renderWindow = () => render(<WorkspaceApp windowKey="workspace" appId="workspace" payload={{ workspaceId: 1 }} />);

/**
 * Select `length` characters of a paragraph, the way a person does with the mouse.
 *
 * The offsets count the first piece of text in the paragraph, which is what a
 * person sees — after a command wrapped part of it in a span, the marked words are
 * still the same words.
 */
function selectIn(element: HTMLElement, start: number, length: number): void {
  const text = firstTextNode(element);
  if (text === null) throw new Error('no text to select in ' + element.className);

  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, Math.min(start + length, text.data.length));

  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function firstTextNode(node: Node): Text | null {
  if (node.nodeType === Node.TEXT_NODE && (node as Text).data !== '') return node as Text;
  for (const child of Array.from(node.childNodes)) {
    const found = firstTextNode(child);
    if (found !== null) return found;
  }
  return null;
}

/** Put the caret in a paragraph without selecting anything. */
function caretIn(element: HTMLElement, offset: number): void {
  selectIn(element, offset, 0);
}

/** …and in an empty one, where there is no text to count yet. */
function caretInEmpty(element: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(true);

  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** The commands whose third argument is a colour. */
const COLOR_COMMANDS = new Set(['foreColor', 'hiliteColor', 'backColor']);

/** What each toolbar command writes, in the browser we are standing in for. */
const COMMAND_TAGS: Record<string, string> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  strikeThrough: 's',
};

/** Stand in for the browser's own formatting, so the toolbar has something to do. */
function stubExecCommand(): ReturnType<typeof vi.fn> {
  const exec = vi.fn((command: string, _ui: boolean, value?: string) => {
    // `styleWithCSS` only decides how the browser writes the rest; it changes nothing.
    if (command === 'styleWithCSS') return true;

    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if (!range || range.collapsed) return true;

    const tag = COMMAND_TAGS[command] ?? 'b';
    const wrapper = document.createElement(tag);
    if (COLOR_COMMANDS.has(command) && value !== undefined) wrapper.setAttribute('style', `color: ${value};`);
    const contents = range.extractContents();
    wrapper.append(contents);
    range.insertNode(wrapper);
    return true;
  });
  vi.stubGlobal('execCommand', exec);
  document.execCommand = exec as unknown as typeof document.execCommand;
  return exec;
}

beforeEach(() => {
  resetWorkspace();
  vi.clearAllMocks();
  stubViewport(1280);

  api.list.mockResolvedValue({ items: [workspace()] });
  api.doc.mockResolvedValue(doc());
  api.changes.mockResolvedValue(page());
  api.saveBlocks.mockResolvedValue({ blocks: [] });
  api.removeBlock.mockResolvedValue(undefined);
  // Po każdym zapisie dorasta pusty wiersz „na zaś" — niech mock ma co oddać,
  // kiedy test nie szykuje własnego (testy z `mockResolvedValueOnce` wygrywają).
  api.addBlock.mockResolvedValue(block(90, { html: '', position: 90 }));
});

afterEach(() => {
  // A test that switched to fake timers and failed halfway would otherwise leave
  // every later `findBy` waiting on a clock that never ticks.
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearViewportStub();
});

describe('okno dokumentu', () => {
  it('shows the list on the left and the document on the right', async () => {
    renderWindow();

    expect(await screen.findByTestId('workspace-row-1')).toHaveTextContent('Plan');
    expect(screen.getByTestId('block-1')).toHaveTextContent('pierwszy akapit');
    expect(screen.getByTestId('block-2')).toHaveTextContent('drugi akapit');
  });

  it('says so when there is nothing to open yet', async () => {
    api.list.mockResolvedValue({ items: [] });
    renderWindow();

    expect(await screen.findByText('Nie masz jeszcze żadnego dokumentu.')).toBeInTheDocument();
    expect(screen.getByText('Załóż pierwszy dokument.')).toBeInTheDocument();
    expect(screen.getByTestId('create-blank')).toBeInTheDocument();
  });

  it('makes a new document from the field in the list', async () => {
    api.create.mockResolvedValue(doc({ workspace: workspace({ id: 2, title: 'Drugi plan' }) }));
    renderWindow();

    await screen.findByTestId('workspace-row-1');
    fireEvent.change(screen.getByLabelText('Nazwa nowego dokumentu'), { target: { value: 'Drugi plan' } });
    fireEvent.click(screen.getByTestId('new-workspace'));

    await waitFor(() => expect(api.create).toHaveBeenCalledWith('Drugi plan'));
    expect(await screen.findByTestId('workspace-row-2')).toBeInTheDocument();
  });

  it('renames a document when the title field is left', async () => {
    api.rename.mockResolvedValue(workspace({ title: 'Plan ogólny' }));
    renderWindow();

    const title = await screen.findByLabelText('Tytuł dokumentu');
    fireEvent.change(title, { target: { value: 'Plan ogólny' } });
    fireEvent.blur(title);

    await waitFor(() => expect(api.rename).toHaveBeenCalledWith(1, 'Plan ogólny'));
  });

  it('keeps writing in the document when a poll brings nothing new', async () => {
    renderWindow();
    const first = await screen.findByTestId('block-1');

    first.innerHTML = 'wpisane przez ale';
    fireEvent.input(first);

    await waitFor(() => expect(useWorkspace.getState().pending[1]).toBe('wpisane przez ale'));
    expect(screen.getByTestId('block-1')).toHaveTextContent('wpisane przez ale');
  });
});

/*
 * Pusty wiersz dokumentu jest polem do pisania i ma byc widac ktorym: ramke
 * dostaje z CSS (`data-empty` + `contenteditable`), wiec test pilnuje, ze ten
 * opis naprawde oddaje to, co w akapicie lezy — rowniez w srodku pisania.
 */
describe('puste pole do pisania', () => {
  it('marks an empty writable paragraph as the field it is', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: '' })] }));
    renderWindow();

    const first = await screen.findByTestId('block-1');

    expect(first).toHaveAttribute('data-empty', 'true');
    expect(first).toHaveAttribute('contenteditable', 'true');
  });

  it('stops marking the field the moment the first letter arrives, before any save', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: '' })] }));
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = 'slowo';
    fireEvent.input(first);

    // Bez tego ramka zostawalaby wokol juz napisanego zdania — `editBlock` pisze
    // do `pending`, a `block.html` czeka na odpowiedz serwera.
    await waitFor(() => expect(first).toHaveAttribute('data-empty', 'false'));
  });

  it('does not offer a field in a document that is only to read', async () => {
    api.doc.mockResolvedValue(
      doc({ workspace: workspace({ role: 'read' }), blocks: [block(1, { html: '' })] }),
    );
    renderWindow();

    const first = await screen.findByTestId('block-1');

    // Ramka w arkuszu wisi na `contenteditable='true'` — tu jej nie ma.
    expect(first).toHaveAttribute('contenteditable', 'false');
  });
});

describe('pasek narzędzi', () => {
  it('bolds the marked words and owes the change to the server', async () => {
    const exec = stubExecCommand();
    renderWindow();

    const first = await screen.findByTestId('block-1');
    selectIn(first, 0, 8); // „pierwszy”

    fireEvent.click(screen.getByRole('button', { name: 'Pogrubienie' }));

    expect(exec.mock.calls.map((call) => call[0])).toEqual(['styleWithCSS', 'bold']);
    expect(first.innerHTML).toBe('<b>pierwszy</b> akapit');
    await waitFor(() => expect(useWorkspace.getState().pending[1]).toBe('<b>pierwszy</b> akapit'));
  });

  it('has underline and strikethrough as separate commands', async () => {
    const exec = stubExecCommand();
    renderWindow();

    const first = await screen.findByTestId('block-1');
    selectIn(first, 9, 6);

    fireEvent.click(screen.getByRole('button', { name: 'Podkreślenie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skreślenie' }));

    expect(exec.mock.calls.map((call) => call[0])).toEqual([
      'styleWithCSS',
      'underline',
      'styleWithCSS',
      'strikeThrough',
    ]);
    expect(first.innerHTML).toContain('<u>');
    expect(first.innerHTML).toContain('<s>');
  });

  it('colours the marked words', async () => {
    const exec = stubExecCommand();
    renderWindow();

    const first = await screen.findByTestId('block-1');
    selectIn(first, 0, 4);

    fireEvent.click(screen.getByRole('button', { name: /Kolor tekstu #b0333a/ }));

    expect(exec).toHaveBeenCalledWith('styleWithCSS', false, 'true');
    expect(exec).toHaveBeenCalledWith('foreColor', false, '#b0333a');
    expect(first.innerHTML).toContain('color:');
  });

  it('asks for a marking instead of doing nothing quietly', async () => {
    stubExecCommand();
    renderWindow();

    await screen.findByTestId('block-1');
    // No selection at all — a bare click in the document.
    window.getSelection()?.removeAllRanges();

    fireEvent.click(screen.getByRole('button', { name: 'Pogrubienie' }));

    expect(screen.getByText('Zaznacz tekst w akapicie.')).toBeInTheDocument();
  });

  it('sets a font and a size on the marked words', async () => {
    renderWindow();
    const first = await screen.findByTestId('block-1');
    // The debounce is stopped here: this test is about what the two pickers write
    // into the paragraph, not about when it goes out.
    vi.useFakeTimers();

    selectIn(first, 0, 4);
    fireEvent.change(screen.getByLabelText('Czcionka'), { target: { value: 'Georgia, Times, serif' } });

    expect(first.innerHTML).toContain('font-family: Georgia, Times, serif');
    expect(useWorkspace.getState().pending[1]).toContain('font-family');

    selectIn(first, 0, 4);
    fireEvent.change(screen.getByLabelText('Wielkość'), { target: { value: '24' } });

    expect(first.innerHTML).toContain('font-size: 24px');
    expect(useWorkspace.getState().pending[1]).toContain('font-size');
  });

  it('gives the whole paragraph a shape, from the paragraph the caret is in', async () => {
    renderWindow();

    const second = await screen.findByTestId('block-2');
    caretIn(second, 0);
    fireEvent.click(screen.getByTestId('block-2'));

    fireEvent.change(screen.getByLabelText('Układ akapitu'), { target: { value: 'h2' } });

    await waitFor(() => expect(useWorkspace.getState().pendingShape[2]).toEqual({ style: 'h2' }));
    expect(screen.getByTestId('block-2').className).toContain('h2');
    // The other paragraph keeps being an ordinary one.
    expect(screen.getByTestId('block-1').className).not.toContain('h2');
  });

  it('aligns a paragraph and centres it on screen', async () => {
    renderWindow();

    const first = await screen.findByTestId('block-1');
    // The toolbar acts on the paragraph the caret is in, and the caret is announced
    // to the store by the element taking focus.
    fireEvent.focus(first);
    caretIn(first, 0);

    fireEvent.click(screen.getByRole('button', { name: 'Do środka' }));

    await waitFor(() => expect(useWorkspace.getState().pendingShape[1]).toEqual({ align: 'center' }));
    expect(screen.getByTestId('block-1').className).toContain('center');
  });

  it('says the change is waiting, then that it is saved', async () => {
    renderWindow();
    const first = await screen.findByTestId('block-1');
    vi.useFakeTimers();

    first.innerHTML = 'po zmianie';
    fireEvent.input(first);

    expect(screen.getByTestId('save-status')).toHaveTextContent('Zmiany do zapisania');

    await vi.advanceTimersByTimeAsync(1_000);

    expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: 'po zmianie' }]);
    expect(screen.getByTestId('save-status')).toHaveTextContent('Zapisano');
    vi.useRealTimers();
  });

  it('is not there at all for a document that is only to read', async () => {
    api.doc.mockResolvedValue(doc({ workspace: workspace({ role: 'read' }) }));
    renderWindow();

    expect(await screen.findByText('Ten dokument masz tylko do czytania.')).toBeInTheDocument();
    expect(screen.queryByTestId('toolbar')).not.toBeInTheDocument();
    expect(screen.getByTestId('block-1')).toHaveAttribute('contenteditable', 'false');
    expect(screen.queryByRole('button', { name: 'Usuń akapit 1' })).not.toBeInTheDocument();
  });
});

describe('pasek narzedzi na telefonie', () => {
  /** Pasek wchodzi pod istniejacymi kropkami dokumentu — nie własnym przyciskiem. */
  const openFormat = () => pickRowAction(screen.getByTestId('document-pane'), /Czynności dokumentu/, 'Formatowanie tekstu');

  it('nie ma go wcale — pod kropkami siedzi calosc, a w naglowku nazwa i zaproszeni', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(
      doc({
        workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
        members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
      }),
    );
    renderWindow();

    await screen.findByTestId('block-1');

    // Zadna kontrola formatowania nie zajmuje ekranu, dopoki nikt nie poprosil.
    expect(screen.queryByTestId('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Układ akapitu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pogrubienie' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Czcionka')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Wielkość')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kolor tekstu/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Do środka' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('insert-picture')).not.toBeInTheDocument();
    // I zadnej drugiej kropeczki przy tym: jedne, te same, co „Usuń dokument".
    expect(screen.getAllByRole('button', { name: /Czynności dokumentu/ })).toHaveLength(1);

    // Widoczne od razu: nazwa dokumentu i kto jest zaproszony.
    expect(screen.getByLabelText('Tytuł dokumentu')).toHaveValue('Plan');
    expect(screen.getByTestId('people')).toHaveTextContent('ola');

    await openFormat();

    expect(screen.getByTestId('toolbar')).toBeInTheDocument();
    expect(screen.getByLabelText('Układ akapitu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pogrubienie' })).toBeInTheDocument();
    expect(screen.getByLabelText('Czcionka')).toBeInTheDocument();
    expect(screen.getByLabelText('Wielkość')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Kolor tekstu/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Do środka' })).toBeInTheDocument();
    expect(screen.getByTestId('insert-picture')).toBeInTheDocument();
  });

  it('koloruje zaznaczone slowa z rozwiniętego paska i tak samo jest winna serwerowi', async () => {
    const exec = stubExecCommand();
    stubViewport(420);
    renderWindow();

    const first = await screen.findByTestId('block-1');
    await openFormat();
    selectIn(first, 0, 4);

    fireEvent.click(screen.getByRole('button', { name: /Kolor tekstu #b0333a/ }));

    expect(exec).toHaveBeenCalledWith('foreColor', false, '#b0333a');
    expect(first.innerHTML).toContain('color:');
  });

  it('zwija sie — „Zwiń" w pasku i tym samym wpisem w menu', async () => {
    stubViewport(420);
    renderWindow();
    await screen.findByTestId('block-1');

    await openFormat();
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('toolbar-close'));

    expect(screen.queryByTestId('toolbar')).not.toBeInTheDocument();
    expect(screen.getByTestId('block-1')).toBeInTheDocument();

    // Menu mowi prawde o stanie paska, kiedy jest otwarty.
    await openFormat();
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();
    await pickRowAction(screen.getByTestId('document-pane'), /Czynności dokumentu/, 'Zwiń formatowanie');

    expect(screen.queryByTestId('toolbar')).not.toBeInTheDocument();
  });

  it('nie daje kropek tam, gdzie dokument jest tylko do czytania', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(doc({ workspace: workspace({ role: 'read' }) }));
    renderWindow();

    expect(await screen.findByText('Ten dokument masz tylko do czytania.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Czynności dokumentu/ })).not.toBeInTheDocument();
  });

  it('na szerokim oknie pokazuje wszystko bez pytania i bez wpisu w menu', async () => {
    renderWindow();

    await screen.findByTestId('toolbar');

    expect(screen.getByLabelText('Czcionka')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kolor tekstu #b0333a/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Do środka' })).toBeInTheDocument();

    // Sam pasek wisi, więc wpis o niego byłby martwy.
    const menu = await openRowMenu(screen.getByTestId('document-pane'), /Czynności dokumentu/);
    expect(within(menu).queryByRole('menuitem', { name: /formatowanie/i })).not.toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Usuń dokument' })).toBeInTheDocument();
  });
});

describe('usuniecie dokumentu', () => {
  it('pyta, zanim usunie, i usuwa dopiero po potwierdzeniu', async () => {
    api.remove.mockResolvedValue(undefined);
    renderWindow();
    await screen.findByTestId('block-1');

    await pickRowAction(screen.getByTestId('document-pane'), /Czynności dokumentu/, 'Usuń dokument');

    const ask = await screen.findByTestId('remove-confirm');
    expect(ask).toHaveTextContent('Usunąć dokument „Plan”');
    expect(ask).toHaveTextContent('nie da się cofnąć');
    // Jedno tapnięcie w kropki niczego nie kasuje.
    expect(api.remove).not.toHaveBeenCalled();

    fireEvent.click(within(ask).getByTestId('remove-yes'));

    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(1));
    expect(screen.queryByTestId('remove-confirm')).not.toBeInTheDocument();
  });

  it('zostawia dokument, kiedy człowiek się rozmyśli', async () => {
    renderWindow();
    await screen.findByTestId('block-1');

    await pickRowAction(screen.getByTestId('document-pane'), /Czynności dokumentu/, 'Usuń dokument');
    fireEvent.click(await screen.findByTestId('remove-no'));

    expect(api.remove).not.toHaveBeenCalled();
    expect(screen.queryByTestId('remove-confirm')).not.toBeInTheDocument();
    expect(screen.getByTestId('block-1')).toBeInTheDocument();
    expect(screen.getByLabelText('Tytuł dokumentu')).toHaveValue('Plan');
  });

  it('nie pyta o usunięcie tego, kto dokument ma tylko do pisania', async () => {
    api.doc.mockResolvedValue(doc({ workspace: workspace({ role: 'edit' }) }));
    renderWindow();

    await screen.findByTestId('block-1');

    expect(screen.queryByRole('button', { name: /Czynności dokumentu/ })).not.toBeInTheDocument();
  });
});

describe('obraz w tresci dokumentu', () => {
  it('shrinks a chosen picture and puts it in a paragraph of its own', async () => {
    const picture = new File(['b'], 'rzeka.png', { type: 'image/png' });
    vi.mocked(shrinkPicture).mockResolvedValue(picture);
    api.uploadImage.mockResolvedValue(image());
    api.addBlock
      .mockResolvedValueOnce(block(7, { kind: 'image', html: '', image: image(), position: 2.5 }))
      // wiersz, ktory pod obrazem dorasta sam — bez niego nie ma gdzie pisac dalej
      .mockResolvedValue(block(8, { html: '', position: 3 }));

    renderWindow();
    await screen.findByTestId('block-1');

    const input = screen.getByTestId('insert-picture') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [picture] } });

    await waitFor(() => expect(shrinkPicture).toHaveBeenCalledWith(picture));
    await waitFor(() => expect(api.uploadImage).toHaveBeenCalledWith(1, picture));
    expect(await screen.findByTestId('image-block-7')).toBeInTheDocument();
    expect(screen.getByAltText('rzeka.png')).toHaveAttribute('src', '/api/workspace-images/60');

    // Obraz nie moze byc ostatnim wierszem dokumentu: pod nim rosnie pusty.
    await waitFor(() => expect(api.addBlock).toHaveBeenLastCalledWith(1, { after: 7, html: '', style: 'p' }));
    expect(await screen.findByTestId('block-8')).toBeInTheDocument();
  });

  it('shows the picture bigger when it is clicked, and lets it go', async () => {
    api.doc.mockResolvedValue(
      doc({ blocks: [block(3, { kind: 'image', html: '', image: image() })] }),
    );
    renderWindow();

    fireEvent.click(await screen.findByAltText('rzeka.png'));

    expect(screen.getByTestId('lightbox')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(screen.queryByTestId('lightbox')).not.toBeInTheDocument();
  });

  it('takes a picture out of the document with its paragraph', async () => {
    api.doc.mockResolvedValue(
      doc({ blocks: [block(1), block(3, { kind: 'image', html: '', image: image() })] }),
    );
    renderWindow();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń obraz rzeka.png' }));

    await waitFor(() => expect(api.removeBlock).toHaveBeenCalledWith(1, 3));
    await waitFor(() => expect(screen.queryByTestId('image-block-3')).not.toBeInTheDocument());
  });
});

describe('czat dokumentu', () => {
  it('is not there while the document belongs to one person', async () => {
    renderWindow();

    await screen.findByTestId('block-1');
    // Brak rozmowy to brak panelu — nie ma o co pytać serwera.

    expect(screen.queryByTestId('chat-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('chat-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('workspace')).toHaveAttribute('data-chat', 'closed');
  });

  it('appears with the first invited person', async () => {
    api.doc.mockResolvedValue(
      doc({
        workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
        members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
      }),
    );
    renderWindow();

    const toggle = await screen.findByTestId('chat-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('rozmowa 77');
    expect(screen.getByTestId('workspace')).toHaveAttribute('data-chat', 'open');
  });

  it('rolls up and back down without losing the conversation', async () => {
    api.doc.mockResolvedValue(
      doc({
        workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
        members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
      }),
    );
    renderWindow();

    const toggle = await screen.findByTestId('chat-toggle');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Zjechany panel znika z ekranu, ale zostaje w drzewie — inaczej nie zauważy,
    // że ktoś napisał, i przycisk się nie zaświeci.
    expect(screen.getByTestId('chat-panel')).toHaveAttribute('hidden');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('chat-panel')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('rozmowa 77');
  });

  it('lights the „Czat" button when a line arrives while the panel is rolled up', async () => {
    api.doc.mockResolvedValue(
      doc({
        workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
        members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
      }),
    );
    renderWindow();

    const toggle = await screen.findByTestId('chat-toggle');
    fireEvent.click(toggle); // zwinięty
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByTestId('chat-incoming'));

    expect(screen.getByTestId('chat-badge')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByTestId('chat-badge')).not.toBeInTheDocument();
  });

  it('rolls out by itself the moment somebody is invited', async () => {
    api.people.mockResolvedValue({ items: [{ id: 5, username: 'ola' }] });
    api.setMember.mockResolvedValue({
      workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
      members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
    });

    renderWindow();
    fireEvent.click(await screen.findByTestId('invite-open'));

    fireEvent.click(await screen.findByTestId('invite-edit-5'));

    expect(await screen.findByTestId('chat-panel')).toBeInTheDocument();
    expect(screen.getByTestId('people')).toHaveTextContent('ola');
  });

  it('lets the owner take access away again', async () => {
    api.doc.mockResolvedValue(
      doc({ members: [{ user_id: 5, username: 'ola', permission: 'edit' }] }),
    );
    api.setMember.mockResolvedValue({ workspace: workspace(), members: [] });
    renderWindow();

    fireEvent.click(await screen.findByRole('button', { name: 'Zabierz dostęp ola' }));

    await waitFor(() => expect(api.setMember).toHaveBeenCalledWith(1, 5, null));
    expect(await screen.findByText('tylko ty')).toBeInTheDocument();
  });
});

describe('telefon: dokument i czat na osobnych zakladkach', () => {
  const shared = () =>
    doc({
      workspace: workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
      members: [{ user_id: 5, username: 'ola', permission: 'edit' }],
    });

  it('lists the tabs instead of drawing the chat over the document', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(shared());
    renderWindow();

    expect(await screen.findByTestId('tab-document')).toBeInTheDocument();
    expect(screen.getByTestId('tab-chat')).toBeInTheDocument();

    // Na starcie widać dokument, a wątek żyje schowany — żeby zdążył zauważyć nową wiadomość.
    expect(screen.getByTestId('workspace')).toHaveAttribute('data-view', 'document');
    expect(screen.getByTestId('document-pane')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('chat-panel')).toHaveAttribute('hidden');

    // Przycisk „Czat" z szerokiego okna tu nie wchodzi — jego role pełnią zakładki.
    expect(screen.queryByTestId('chat-toggle')).not.toBeInTheDocument();
  });

  it('keeps the list of documents within reach from the conversation', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(shared());
    api.list.mockResolvedValue({
      items: [
        workspace({ conversation_id: 77, member_count: 1, member_names: ['ola'] }),
        workspace({ id: 2, title: 'Drugi szkic' }),
      ],
    });
    renderWindow();

    fireEvent.click(await screen.findByTestId('tab-chat'));

    const listButton = screen.getByTestId('list-open');
    expect(listButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(listButton);
    expect(listButton).toHaveAttribute('aria-expanded', 'true');

    // Wzięcie innego dokumentu pokazuje jego dokument, nie jego rozmowę.
    await useWorkspace.getState().open(2);

    expect(api.doc).toHaveBeenLastCalledWith(2);
    expect(useWorkspace.getState().chatTab).toBe('document');
  });

  it('switches the whole window to the conversation and back', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(shared());
    renderWindow();

    fireEvent.click(await screen.findByTestId('tab-chat'));

    expect(screen.getByTestId('workspace')).toHaveAttribute('data-view', 'chat');
    expect(screen.getByTestId('document-pane')).toHaveAttribute('hidden');
    expect(screen.getByTestId('chat-panel')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('tab-chat')).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByTestId('tab-document'));

    expect(screen.getByTestId('workspace')).toHaveAttribute('data-view', 'document');
    expect(screen.getByTestId('document-pane')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('chat-panel')).toHaveAttribute('hidden');
  });

  it('lights the chat tab when a line arrives during work on the document', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(shared());
    renderWindow();

    await screen.findByTestId('tab-document');
    expect(screen.queryByTestId('chat-badge')).not.toBeInTheDocument();

    // Wątek jest ukryty, ale pyta — stąd zna nową wiadomość.
    fireEvent.click(screen.getByTestId('chat-incoming'));

    expect(screen.getByTestId('chat-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('tab-chat')).toHaveAttribute('aria-selected', 'false');

    // Klik w zakładkę pokazuje rozmowę i gasi światełko.
    fireEvent.click(screen.getByTestId('tab-chat'));

    expect(screen.queryByTestId('chat-badge')).not.toBeInTheDocument();
    expect(useWorkspace.getState().chatUnread).toBe(0);
  });

  it('does not leave the phone with no way to start after the last document is deleted', async () => {
    stubViewport(420);
    renderWindow();

    await screen.findByTestId('block-1');
    api.remove.mockResolvedValue(undefined);
    await useWorkspace.getState().removeActive();

    // Lista pusta, dokumentu brak — bez nagłówka i bez paska zakładek telefon
    // nie miał skąd wydostać ani listy, ani „Nowego dokumentu".
    expect(await screen.findByTestId('create-blank')).toBeInTheDocument();
    expect(screen.getByTestId('list-open')).toHaveAttribute('aria-expanded', 'false');

    api.create.mockResolvedValue(doc({ workspace: workspace({ id: 9, title: 'Od nowa' }) }));
    fireEvent.click(screen.getByTestId('create-blank'));

    await waitFor(() => expect(api.create).toHaveBeenCalledWith(''));
    expect(useWorkspace.getState().activeId).toBe(9);
  });

  it('does not offer a tab for a document that has nobody invited', async () => {
    stubViewport(420);
    renderWindow();

    await screen.findByTestId('block-1');

    expect(screen.queryByTestId('tab-chat')).not.toBeInTheDocument();
    expect(screen.getByTestId('workspace')).toHaveAttribute('data-view', 'wide');
  });

  it('forgets the tab and the glow when another document is opened', async () => {
    stubViewport(420);
    api.doc.mockResolvedValue(shared());
    renderWindow();

    fireEvent.click(await screen.findByTestId('tab-chat'));
    expect(useWorkspace.getState().chatTab).toBe('chat');

    // Inna dokument to nowy widok: wraca dokument, a światełko gaśnie.
    fireEvent.click(screen.getByTestId('chat-incoming'));
    await useWorkspace.getState().open(1);

    expect(useWorkspace.getState().chatTab).toBe('document');
    expect(useWorkspace.getState().chatUnread).toBe(0);
  });
});

describe('klik w link', () => {
  const withLink = () =>
    doc({ blocks: [block(1, { html: 'zobacz <a href="https://wincyj.pl/plan">plan</a> i tyle' })] });

  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    open = vi.fn();
    vi.stubGlobal('open', open);
  });

  it('opens the address in a new tab when the paragraph is not being written in', async () => {
    api.doc.mockResolvedValue(withLink());
    renderWindow();

    const first = await screen.findByTestId('block-1');
    const link = first.querySelector('a') as HTMLAnchorElement;

    fireEvent.pointerDown(link);
    fireEvent.click(link, { ctrlKey: false, metaKey: false });

    expect(open).toHaveBeenCalledWith('https://wincyj.pl/plan', '_blank', 'noopener,noreferrer');
  });

  it('lets the caret do its job in a paragraph that is being written in', async () => {
    api.doc.mockResolvedValue(withLink());
    renderWindow();

    const first = await screen.findByTestId('block-1');
    // Kursor siedzi w tym akapicie — klik ma przesunąć kursor, nie otwierać strony.
    selectIn(first, 0, 3);
    const link = first.querySelector('a') as HTMLAnchorElement;

    fireEvent.pointerDown(link);
    fireEvent.click(link);

    expect(open).not.toHaveBeenCalled();

    // Ctrl to inna para rękawów: wtedy link otwiera się nawet w pisanym akapicie.
    fireEvent.click(link, { ctrlKey: true });
    expect(open).toHaveBeenCalledWith('https://wincyj.pl/plan', '_blank', 'noopener,noreferrer');
  });

  it('does nothing on a click that is not a link', async () => {
    renderWindow();

    const first = await screen.findByTestId('block-1');
    fireEvent.pointerDown(first);
    fireEvent.click(first);

    expect(open).not.toHaveBeenCalled();
  });
});

describe('zmiany innych osób', () => {
  it('repaints a paragraph another person changed', async () => {
    renderWindow();
    await screen.findByTestId('block-2');

    api.changes.mockResolvedValue(
      page({
        events: [
          {
            seq: 11,
            kind: 'block',
            block_id: 2,
            block: block(2, { html: 'poprawione przez ole' }),
            workspace: null,
            actor_name: 'ola',
            created_at: '2026-01-05T10:01:00.000Z',
          },
        ],
        watermark: 11,
      }),
    );
    await useWorkspace.getState().poll();

    await waitFor(() => expect(screen.getByTestId('block-2')).toHaveTextContent('poprawione przez ole'));
  });

  it('leaves alone the paragraph being written in right now', async () => {
    renderWindow();
    const first = await screen.findByTestId('block-1');

    // The caret is in the first paragraph and half a sentence is already typed.
    first.focus();
    first.innerHTML = 'wpisuje własne';
    fireEvent.input(first);
    fireEvent.focus(first);

    api.changes.mockResolvedValue(
      page({
        events: [
          {
            seq: 12,
            kind: 'block',
            block_id: 1,
            block: block(1, { html: 'ktoś mnie nadpisał' }),
            workspace: null,
            actor_name: 'ola',
            created_at: '2026-01-05T10:01:00.000Z',
          },
          {
            seq: 13,
            kind: 'block',
            block_id: 2,
            block: block(2, { html: 'a tu spokojnie' }),
            workspace: null,
            actor_name: 'ola',
            created_at: '2026-01-05T10:01:00.000Z',
          },
        ],
        watermark: 13,
      }),
    );
    await useWorkspace.getState().poll();

    await waitFor(() => expect(screen.getByTestId('block-2')).toHaveTextContent('a tu spokojnie'));
    expect(screen.getByTestId('block-1')).toHaveTextContent('wpisuje własne');
  });

  it('draws a paragraph another person added, in its place', async () => {
    renderWindow();
    await screen.findByTestId('block-1');

    api.changes.mockResolvedValue(
      page({
        events: [
          {
            seq: 14,
            kind: 'block',
            block_id: 5,
            block: block(5, { html: 'dopisane na górze', position: 0.5 }),
            workspace: null,
            actor_name: 'ola',
            created_at: '2026-01-05T10:01:00.000Z',
          },
        ],
        watermark: 14,
      }),
    );
    await useWorkspace.getState().poll();

    const paragraph = await screen.findByTestId('block-5');
    // It goes to the top of the page, not to the end of the list.
    expect(screen.getByTestId('document').firstElementChild).toContainElement(paragraph);
  });

  it('removes a paragraph another person threw away', async () => {
    renderWindow();
    await screen.findByTestId('block-2');

    api.changes.mockResolvedValue(
      page({
        events: [
          {
            seq: 15,
            kind: 'block_removed',
            block_id: 2,
            block: null,
            workspace: null,
            actor_name: 'ola',
            created_at: '2026-01-05T10:01:00.000Z',
          },
        ],
        watermark: 15,
      }),
    );
    await useWorkspace.getState().poll();

    await waitFor(() => expect(screen.queryByTestId('block-2')).not.toBeInTheDocument());
  });
});

describe('klawisze, ktore przebudowuja dokument', () => {
  it('Enter splits a paragraph into two', async () => {
    api.addBlock.mockResolvedValue(block(9, { html: 'akapit', position: 1.5 }));
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = 'pierwszy akapit';
    caretIn(first, 8);

    fireEvent.keyDown(first, { key: 'Enter' });

    await waitFor(() => expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: ' akapit', style: 'p' }));
    // What was left behind went to the server without waiting for the pause.
    await waitFor(() => expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: 'pierwszy' }]));
  });

  it('Backspace at the very start joins the paragraph above', async () => {
    renderWindow();

    const second = await screen.findByTestId('block-2');
    caretIn(second, 0);

    fireEvent.keyDown(second, { key: 'Backspace' });

    await waitFor(() => expect(api.removeBlock).toHaveBeenCalledWith(1, 2));
    // Both halves went as one paragraph, and the one that disappeared is gone.
    await waitFor(() =>
      expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 1, html: 'pierwszy akapitdrugi akapit' }]),
    );
    const state = useWorkspace.getState();
    expect(state.blocks.map((item) => item.id)).toEqual([1]);
    expect(state.blocks[0].html).toBe('pierwszy akapitdrugi akapit');
  });

  it('leaves Backspace alone when there is nothing above to join', async () => {
    renderWindow();

    const first = await screen.findByTestId('block-1');
    caretIn(first, 0);

    fireEvent.keyDown(first, { key: 'Backspace' });

    expect(api.removeBlock).not.toHaveBeenCalled();
  });

  it('keeps Shift+Enter as a line break inside the same paragraph', async () => {
    renderWindow();

    const first = await screen.findByTestId('block-1');
    caretIn(first, 4);

    fireEvent.keyDown(first, { key: 'Enter', shiftKey: true });

    expect(api.addBlock).not.toHaveBeenCalled();
  });
});

describe('wiersz, ktory dorasta sam', () => {
  it('grows the next row under a line that was typed and left without Enter', async () => {
    api.addBlock.mockResolvedValue(block(3, { html: '', position: 3 }));
    renderWindow();

    const last = await screen.findByTestId('block-2');
    vi.useFakeTimers();

    last.innerHTML = 'wpis bez entera';
    fireEvent.input(last);
    fireEvent.blur(last);

    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();

    expect(api.saveBlocks).toHaveBeenCalledWith(1, [{ id: 2, html: 'wpis bez entera' }]);
    // Nie było Entera — a mimo to jest w co kliknąć pod spodem.
    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 2, html: '', style: 'p' });
    expect(screen.getByTestId('block-3')).toBeInTheDocument();
  });

  it('gives back a row to write in when the last one was thrown away', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'jedyny' })] }));
    api.addBlock.mockResolvedValue(block(5, { html: '', position: 2 }));
    renderWindow();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń akapit 1' }));

    // Bez tego dokument nie mialby gdzie wkleic nastepnej rzeczy — ani jednego
    // akapitu, w ktory mozna kliknac.
    await waitFor(() => expect(api.addBlock).toHaveBeenCalledWith(1, { after: null, html: '', style: 'p' }));
    expect(await screen.findByTestId('block-5')).toBeInTheDocument();
  });

  it('asks for one row only, even while the first answer is still on its way', async () => {
    api.doc.mockResolvedValue(doc({ blocks: [block(1, { html: 'jedyny' })] }));
    renderWindow();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń akapit 1' }));
    await waitFor(() => expect(api.addBlock).toHaveBeenCalledTimes(1));
    // Dokument nadal pusty (odpowiedz w locie) — drugiego ządania nie bedzie.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.addBlock).toHaveBeenCalledTimes(1);
  });

  it('does not touch a document that is only to read', async () => {
    api.doc.mockResolvedValue(doc({ workspace: workspace({ role: 'read' }), blocks: [] }));
    renderWindow();

    await screen.findByTestId('document');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.addBlock).not.toHaveBeenCalled();
  });
});

describe('wklejanie', () => {
  it('takes the words out of foreign HTML and leaves the scripts behind', async () => {
    const data: Record<string, string> = {
      'text/html': '<p>uwaga<script>alert(1)</script><b>tresc</b><img src="x" onerror="alert(2)"></p>',
      'text/plain': 'uwagatresc',
    };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() => {
      const html = useWorkspace.getState().pending[1] ?? '';
      expect(html).toContain('<b>tresc</b>');
      expect(html).not.toContain('script');
      expect(html).not.toContain('onerror');
      expect(html).not.toContain('img');
    });
  });

  it('turns pasted bullet points into paragraphs of the list shape', async () => {
    api.addBlock.mockResolvedValue(block(11, { style: 'bullet', position: 1.5 }));
    const data: Record<string, string> = { 'text/html': '<ul><li>raz</li><li>dwa</li></ul>', 'text/plain': 'raz\ndwa' };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() => expect(api.addBlock).toHaveBeenCalledTimes(1));
    expect(api.addBlock).toHaveBeenCalledWith(1, { after: 1, html: 'dwa', style: 'bullet' });
  });

  it('uploads pictures that come out of the clipboard', async () => {
    const picture = new File(['b'], 'ze-schowka.png', { type: 'image/png' });
    vi.mocked(shrinkPicture).mockResolvedValue(picture);
    api.uploadImage.mockResolvedValue(image({ id: 61 }));
    api.addBlock
      .mockResolvedValueOnce(block(12, { kind: 'image', html: '', image: image({ id: 61 }), position: 2.5 }))
      .mockResolvedValue(block(13, { html: '', position: 3 }));
    renderWindow();

    const first = await screen.findByTestId('block-1');
    fireEvent.paste(first, { clipboardData: { getData: () => '', files: [picture] } });

    await waitFor(() => expect(api.uploadImage).toHaveBeenCalledWith(1, picture));
  });

  it('makes an address out of what the clipboard gave as bare text', async () => {
    const data: Record<string, string> = { 'text/html': 'https://wincyj.pl/plan', 'text/plain': 'https://wincyj.pl/plan' };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() => expect(first.querySelector('a')).not.toBeNull());
    expect(first.querySelector('a')).toHaveAttribute('href', 'https://wincyj.pl/plan');
    // To samo leci na serwer — inny okno zobaczy ten sam odnośnik.
    expect(useWorkspace.getState().pending[1]).toContain('<a href="https://wincyj.pl/plan">');
  });

  it('opens a fresh row under the last one after a pasted address', async () => {
    api.addBlock.mockResolvedValue(block(3, { html: '', position: 3 }));
    const data: Record<string, string> = { 'text/html': 'https://wincyj.pl/plan', 'text/plain': 'https://wincyj.pl/plan' };
    renderWindow();

    const last = await screen.findByTestId('block-2');
    last.innerHTML = '';
    caretInEmpty(last);

    fireEvent.paste(last, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    // Nie ma czekania na Enter: pusty wiersz jest, kursor siedzi w nim.
    await waitFor(() => expect(api.addBlock).toHaveBeenCalledWith(1, { after: 2, html: '', style: 'p' }));
    const fresh = await screen.findByTestId('block-3');
    await waitFor(() => expect(document.activeElement).toBe(fresh));
  });

  it('sends every pasted row with its address as a link, not only the first one', async () => {
    // Wiersze poza pierwszym ida na serwer prosto z `pastedBlocks` — jesli ktorys
    // z nich zgubi adres, zostaje literami w bazie i w kazdym innym oknie.
    api.addBlock.mockResolvedValue(block(11, { position: 1.5 }));
    const data: Record<string, string> = {
      'text/html': 'https://a.pl<br>https://b.pl/x',
      'text/plain': 'https://a.pl\nhttps://b.pl/x',
    };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() =>
      expect(api.addBlock).toHaveBeenCalledWith(1, {
        after: 1,
        html: '<a href="https://b.pl/x">https://b.pl/x</a>',
        style: 'p',
      }),
    );
  });

  it('links an address the clipboard delivered in pieces, not as letters', async () => {
    // Word, PDF i edytory online oddaja jedno zdanie pokawałkowane w <span>y.
    // Zaden kawałek osobna nie jest adresem — jeśli wtedy nic się nie skleja, do
    // bazy jadą litery i tak samo litery widzi każde inne okno dokumentu.
    const data: Record<string, string> = {
      'text/html': '<span>https://</span><span>wincyj.pl/plan</span>',
      'text/plain': 'https://wincyj.pl/plan',
    };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() => expect(first.querySelector('a')).not.toBeNull());
    expect(first.querySelector('a')).toHaveAttribute('href', 'https://wincyj.pl/plan');
    expect(first.textContent).toBe('https://wincyj.pl/plan');

    // To samo leci na serwer — inne okno zobaczy ten sam odnośnik, nie litery.
    expect(useWorkspace.getState().pending[1]).toContain('<a href="https://wincyj.pl/plan">');
  });

  it('keeps a bracket the address carries, so the link still leads somewhere', async () => {
    const data: Record<string, string> = {
      'text/html': 'https://pl.wikipedia.org/wiki/Kot_(zwierze)',
      'text/plain': 'https://pl.wikipedia.org/wiki/Kot_(zwierze)',
    };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });

    await waitFor(() => expect(first.querySelector('a')).not.toBeNull());
    expect(first.querySelector('a')).toHaveAttribute('href', 'https://pl.wikipedia.org/wiki/Kot_(zwierze)');
  });

  it('grows a row under a filled last one without taking the caret out of the sentence', async () => {
    api.addBlock.mockResolvedValue(block(3, { html: '', position: 3 }));
    const data: Record<string, string> = { 'text/html': 'https://wincyj.pl/plan', 'text/plain': 'https://wincyj.pl/plan' };
    renderWindow();

    const last = await screen.findByTestId('block-2');
    caretIn(last, 5);

    fireEvent.paste(last, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });
    await waitFor(() => expect(api.addBlock).toHaveBeenCalledWith(1, { after: 2, html: '', style: 'p' }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByTestId('block-3')).toBeInTheDocument();
    expect(document.activeElement).not.toBe(screen.getByTestId('block-3'));
  });

  it('leaves the rows under a middle paragraph alone when something is pasted there', async () => {
    const data: Record<string, string> = { 'text/html': 'https://wincyj.pl/plan', 'text/plain': 'https://wincyj.pl/plan' };
    renderWindow();

    const first = await screen.findByTestId('block-1');
    first.innerHTML = '';
    caretInEmpty(first);

    fireEvent.paste(first, { clipboardData: { getData: (kind: string) => data[kind] ?? '', files: [] } });
    await waitFor(() => expect(useWorkspace.getState().pending[1]).toContain('wincyj.pl'));
    // Dokonczenia dokumentu nie dotknelismy — nie ma czego dorastac.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.addBlock).not.toHaveBeenCalled();
  });
});

describe('adres wpisany w dokument', () => {
  it('zostaje odnośnikiem, kiedy akapit zostanie opuszczony', async () => {
    renderWindow();

    const last = await screen.findByTestId('block-2');
    last.focus();
    last.innerHTML = 'strona https://wincyj.pl/plan';
    fireEvent.input(last);

    // W trakcie pisania adres jeszcze śpi: odnośnik wciśnięty między litery wyniósłby
    // kursor znad zdania, którego człowiek nie skończył.
    expect(last.querySelector('a')).toBeNull();

    fireEvent.focusOut(last);

    // Na ekranie i w tym, co idzie na serwer — inne okno ma przeczytać to samo.
    expect(last.querySelector('a')).toHaveAttribute('href', 'https://wincyj.pl/plan');
    expect(useWorkspace.getState().pending[2]).toBe(
      'strona <a href="https://wincyj.pl/plan">https://wincyj.pl/plan</a>',
    );
  });

  it('jest odnośnikiem także w akapicie, który przyszedł z bazy litami', async () => {
    // Dokument pisany przed tą zmianą (albo wiersz przeniesiony Entera) ma w bazie
    // czysty tekst. Czytający nie ma skąd go poprawić — więc adres widać pod nim.
    api.doc.mockResolvedValue(
      doc({ workspace: workspace({ role: 'read' }), blocks: [block(1, { html: 'dyskusja: https://wincyj.pl/raport' })] }),
    );
    renderWindow();

    const first = await screen.findByTestId('block-1');

    expect(first.querySelector('a')).toHaveAttribute('href', 'https://wincyj.pl/raport');
  });
});

describe('dokument wskazany z okna Czatu', () => {
  it('przełącza okno na dokument, o który poproszono po raz drugi', async () => {
    const view = render(<WorkspaceApp windowKey="workspace" appId="workspace" payload={{ workspaceId: 1 }} />);
    await screen.findByTestId('block-1');
    expect(api.doc).toHaveBeenCalledWith(1);

    // Czatu się nie zamyka i nowe okno się nie zakłada — podmienia się tylko
    // payload tego, które stoi, więc to ono ma pokazać wskazany dokument.
    view.rerender(<WorkspaceApp windowKey="workspace" appId="workspace" payload={{ workspaceId: 4 }} />);

    await waitFor(() => expect(api.doc).toHaveBeenCalledWith(4));
    expect(useWorkspace.getState().activeId).toBe(4);
  });

  it('nie prosi o dokument, którego payload nie wskazuje', async () => {
    const view = render(<WorkspaceApp windowKey="workspace" appId="workspace" payload={{}} />);
    await screen.findByTestId('block-1');
    const asked = api.doc.mock.calls.length;

    view.rerender(<WorkspaceApp windowKey="workspace" appId="workspace" payload={{ tab: 'lista' }} />);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.doc).toHaveBeenCalledTimes(asked);
  });
});
