import { useEffect, useRef, useState } from 'react';
import type {
  ClipboardEvent as ReactClipboardEvent,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import {
  WORKSPACE_FONTS,
  WORKSPACE_FONT_SIZES,
  WORKSPACE_HIGHLIGHT_COLORS,
  WORKSPACE_POLL_MS,
  WORKSPACE_TEXT_COLORS,
} from '@note/shared/manifest';
import { RowMenu, type RowMenuItem } from '../../shared/RowMenu';
import { shrinkPicture } from '../../shared/pictures';
import { formatStamp } from '../../shared/format';
import { usePhone } from '../../shell/viewport';
import { WorkspaceChat } from './WorkspaceChat';
import {
  STYLE_LABELS,
  asAlignment,
  asBlockStyle,
  isEmptyHtml,
  renderRuns,
  sortBlocks,
  stripTags,
} from './documentModel';
import { cancelWorkspacePush, useWorkspace } from './workspaceStore';
import {
  caretAtStart,
  editingElement,
  focusAtTextOffset,
  focusEnd,
  focusStart,
  insertInlineHtml,
  linkifyElement,
  pastedBlocks,
  pastedImages,
  plainToHtml,
  runCommand,
  splitAtCaret,
  wrapSelection,
} from './richText';
import styles from './WorkspaceApp.module.css';
import type {
  WorkspaceBlock,
  WorkspaceBlockStyle,
  WorkspaceAlignment,
  WorkspaceMember,
} from '../../api/types';
import type { AppProps } from '../../shell/registry';

/** Where the caret should land after a structural change of the document. */
type CaretRequest = { id: number; at: 'start' | 'end' | number };

/**
 * Workspace: a document written by several people at once.
 *
 * The window is three things side by side — the list of documents, the document
 * itself, and (once somebody is invited) the conversation about it. Everything
 * that decides *what happens* lives in `workspaceStore` and `documentModel`; this
 * file renders and translates keystrokes, with one exception worth naming:
 *
 * **A paragraph is a `div` we paint ourselves.** React renders an empty
 * contenteditable and its `innerHTML` is set imperatively when the paragraph is
 * not the one holding the caret. React children inside a contenteditable would
 * rebuild the element on every keystroke and throw the selection away — and a
 * heading being a `div` with a class rather than an `<h2>` is what lets the
 * toolbar change a paragraph's shape without losing the sentence in it.
 */
export function WorkspaceApp({ payload }: AppProps) {
  const state = useWorkspace();
  const narrow = usePhone();
  const [listOpen, setListOpen] = useState(false);
  const [caret, setCaret] = useState<CaretRequest | null>(null);
  const [zoom, setZoom] = useState<{ url: string; name: string } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  /**
   * Czy pasek formatowania jest rozłożony. Na telefonie nie ma go na ekranie, dopóki
   * człowiek nie poprosi **istniejących już** kropek w nagłówku (`RowMenu`) — całe
   * sterowanie krojem, kolorem, pogrubieniem i obrazem wchodzi jednym wpisem w menu,
   * a nie własnym rzędem na ekranie. Na szerokim oknie nie znaczy nic: tam pasek wisi
   * zawsze i żadnego menu nie potrzeba.
   */
  const [formatOpen, setFormatOpen] = useState(false);
  /**
   * Dokument nie usuwa się od razu: jedno tapnięcie w kropki nie może kasować wpisu,
   * obrazów i rozmowy, których nie da się przywrócić. `true` znaczy, że na ekranie
   * wisi pytanie; odpowiedź na nie jest jedyną drogą do `removeActive()`.
   */
  const [confirmRemove, setConfirmRemove] = useState(false);

  const requestedId = typeof payload.workspaceId === 'number' ? payload.workspaceId : undefined;

  useEffect(() => {
    void useWorkspace.getState().init(requestedId);
    return cancelWorkspacePush;
    // Start-up only: re-running init on every store change would reload over typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * „Otwórz ten dokument” z okna Czatu nie zakłada nowego okna — podmienia tylko
   * payload tego, które stoi. Więc to obiekt payloadu, nie jego liczba, mówi że
   * człowiek poprosił ponownie: mógł w międzyczasie przeskoczyć w tym oknie na
   * inny dokument i klik w tę samą nazwę ma go tu z powrotem przyprowadzić.
   */
  const askedPayload = useRef(payload);
  useEffect(() => {
    if (payload === askedPayload.current) return;
    askedPayload.current = payload;
    if (typeof payload.workspaceId !== 'number') return;
    void useWorkspace.getState().open(payload.workspaceId);
  }, [payload]);

  // The other people. Two seconds is the agreed ceiling on how long a change from
  // another window may take; a hidden tab asks for nothing.
  useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') void useWorkspace.getState().poll();
    }, WORKSPACE_POLL_MS);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (caret === null) return;
    const element = document.querySelector<HTMLElement>(`[data-block-id="${caret.id}"]`);
    if (element) {
      if (caret.at === 'start') focusStart(element);
      else if (caret.at === 'end') focusEnd(element);
      else focusAtTextOffset(element, caret.at);
    }
    setCaret(null);
  }, [caret, state.blocks]);

  useEffect(() => {
    if (zoom === null) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoom(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zoom]);

  const editable = state.workspace !== null && state.workspace.role !== 'read';
  const conversationId = state.workspace?.conversation_id ?? null;
  /** The chat exists when somebody else was invited — a private document has nothing to say to itself. */
  const hasChat = conversationId !== null && state.members.length > 0;

  /**
   * On a phone the document and the conversation are two tabs, never two panes —
   * a chat drawn over a document is a chat that hides the thing being written.
   * The thread stays mounted while the document tab is up, because that is what
   * lets it notice a new line and light the tab.
   */
  const tabs = narrow && hasChat;
  const onChatTab = tabs && state.chatTab === 'chat';
  /**
   * The thread is mounted whenever the document has one — rolled up on a wide
   * window too. A panel that is not painted but still asks for news is what makes
   * the „Czat" button light up while the person is deep in a sentence.
   */
  const chatMounted = hasChat;
  /** Whether the person can read the thread at this moment. */
  const chatVisible = tabs ? state.chatTab === 'chat' : state.chatOpen;

  useEffect(() => {
    if (chatVisible) useWorkspace.getState().clearChatUnread();
  }, [chatVisible]);

  /**
   * A document whose last row was deleted has nothing left to click, to type in
   * or to paste into — so an editable one is never left without a paragraph.
   * The ref is the in-flight guard: this effect runs again while the answer from
   * the server is still on its way and must not ask for a second row.
   */
  const fillingFirstRow = useRef(false);
  useEffect(() => {
    if (state.blocks.length > 0) {
      fillingFirstRow.current = false;
      return;
    }
    if (!editable || state.status !== 'ready' || fillingFirstRow.current) return;

    fillingFirstRow.current = true;
    void useWorkspace.getState().addBlock({ afterId: null, html: '', style: 'p' }).then((created) => {
      // Nic z tego: następna zmiana stanu (odpytanie) spróbuje raz jeszcze.
      if (created === null) fillingFirstRow.current = false;
    });
  }, [editable, state.status, state.blocks.length]);

  const focusedBlock = state.blocks.find((block) => block.id === state.focusedId) ?? null;
  const runs = renderRuns(state.blocks);

  /** The paragraph the toolbar acts on: the one under the caret, or the last text one. */
  const shapeTarget = (): WorkspaceBlock | null =>
    focusedBlock ?? [...state.blocks].reverse().find((block) => block.kind === 'text') ?? null;

  const applyMark = (command: string) => {
    const element = editingElement();
    if (!element) {
      useWorkspace.setState({ error: 'Zaznacz tekst w akapicie.' });
      return;
    }
    runCommand(command);
    commit(element);
  };

  const applyStyle = (style: Record<string, string>) => {
    const element = editingElement();
    if (!element || !wrapSelection(style)) {
      useWorkspace.setState({ error: 'Zaznacz tekst, żeby nadać mu krój.' });
      return;
    }
    commit(element);
  };

  const applyColor = (property: 'color' | 'background-color', color: string) => {
    const element = editingElement();
    if (!element) {
      useWorkspace.setState({ error: 'Zaznacz tekst, żeby go pokolorować.' });
      return;
    }
    // Browsers disagree on the name of the highlight command; both are tried.
    if (!runCommand(property === 'color' ? 'foreColor' : 'hiliteColor', color) && property !== 'color') {
      runCommand('backColor', color);
    }
    commit(element);
  };

  const applyShape = (patch: { style?: WorkspaceBlockStyle; align?: WorkspaceAlignment }) => {
    const target = shapeTarget();
    if (!target) {
      useWorkspace.setState({ error: 'Wybierz akapit.' });
      return;
    }
    useWorkspace.getState().setShape(target.id, patch);
  };

  const onKeyDown = (block: WorkspaceBlock) => (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!editable) return;
    const element = event.currentTarget;

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const split = splitAtCaret(element);
      if (split === null) return;
      void useWorkspace.getState().splitBlock(block.id, split.before, split.after).then((created) => {
        if (created) setCaret({ id: created.id, at: 'start' });
      });
      return;
    }

    if (event.key === 'Backspace' && caretAtStart(element)) {
      const index = state.blocks.findIndex((item) => item.id === block.id);
      const previous = index > 0 ? state.blocks[index - 1] : null;
      if (previous === null || previous.kind !== 'text') return;
      event.preventDefault();
      const merged = `${previous.html}${block.html}`;
      const seam = stripTags(previous.html).length;
      void useWorkspace
        .getState()
        .joinWithPrevious(block.id, previous.id, merged)
        .then((id) => {
          if (id !== null) setCaret({ id, at: seam });
        });
    }
  };

  const onPaste = (block: WorkspaceBlock) => (event: ReactClipboardEvent<HTMLElement>) => {
    if (!editable) return;
    const files = pastedImages(event.clipboardData?.files);
    const html = event.clipboardData?.getData('text/html') ?? '';
    const plain = event.clipboardData?.getData('text/plain') ?? '';
    if (files.length === 0 && html === '' && plain === '') return;

    event.preventDefault();
    if (files.length > 0) {
      void insertPictures(files, block.id);
      return;
    }

    // Wiersz pusty przed wklejeniem to wiersz, który się wypełnił — po nim kursor
    // ma iść w dół; w środek zdania nie wolno go wynosić znad wklejanego słowa.
    const rowWasEmpty = isEmptyHtml(event.currentTarget.innerHTML);
    const [first, ...rest] = html !== ''
      ? pastedBlocks(html)
      : [{ html: plainToHtml(plain), style: asBlockStyle(block.style) }];
    insertInlineHtml(first.html);
    commit(event.currentTarget);
    // Wklejenie, które skończyło dokument, dostaje pod spodem pusty wiersz —
    // następny adres ma gdzie iść bez naciśnięcia Enter.
    void chainBlocks(rest, block.id).then((lastId) => keepWritingUnder(lastId, rowWasEmpty));
  };

  const onDrop = (block: WorkspaceBlock) => (event: ReactDragEvent<HTMLElement>) => {
    if (!editable) return;
    const files = pastedImages(event.dataTransfer?.files);
    if (files.length === 0) return;
    event.preventDefault();
    void insertPictures(files, block.id);
  };

  /** Pictures go in as their own paragraphs — the only place a picture lives. */
  const insertPictures = async (files: File[], afterId: number | null) => {
    let anchor = afterId;
    for (const file of files) {
      const shrunk = await shrinkPicture(file);
      const created = await useWorkspace.getState().uploadImage(shrunk, anchor);
      if (created === null) return;
      anchor = created.id;
    }
    await keepWritingUnder(anchor);
  };

  /** Walks the pasted rows down the document, returning the last one they occupy. */
  const chainBlocks = async (
    list: Array<{ html: string; style: WorkspaceBlockStyle }>,
    afterId: number,
  ): Promise<number> => {
    let anchor = afterId;
    for (const item of list) {
      const created = await useWorkspace.getState().addBlock({ afterId: anchor, html: item.html, style: item.style });
      if (created === null) break;
      anchor = created.id;
    }
    return anchor;
  };

  /**
   * A row to keep writing in, under whatever was just added.
   *
   * A picture is the one paragraph nobody types into and a pasted address fills
   * the row it lands in, so either of them ending a document leaves the next
   * paste with nowhere to go. This is `Enter` pressing itself: an empty paragraph
   * appears under the last row and the caret moves into it (`moveCaret`). What was
   * added in the middle of a document is left alone — the rows under it already
   * are writable.
   */
  const keepWritingUnder = async (addedId: number | null, moveCaret = true) => {
    const ordered = sortBlocks(useWorkspace.getState().blocks);
    const last = ordered[ordered.length - 1] ?? null;
    if (last === null || (addedId !== null && last.id !== addedId)) return;

    const created = await useWorkspace.getState().ensureLastBlock();
    if (created !== null && moveCaret) setCaret({ id: created.id, at: 'start' });
  };

  const createDocument = async () => {
    setListOpen(false);
    await useWorkspace.getState().create(draftTitle);
    setDraftTitle('');
  };

  /**
   * Odpowiedź na kropki w nagłówku. Pytanie o usunięcie zamyka się samo, zanim
   * `removeActive()` zdąży cokolwiek ruszyć — inaczej panel wisiałby nad dokumentem,
   * którego już nie ma.
   */
  const removeForGood = async () => {
    setConfirmRemove(false);
    setFormatOpen(false);
    await useWorkspace.getState().removeActive();
  };

  /**
   * Wpisy pod jednym przyciskiem `⋮`: pasek formatowania dla tego, kto może pisać
   * (tylko na telefonie — na szerokim oknie ten pasek wisi cały czas, więc wpis byłby
   * martwy), usunięcie dla właściciela. `RowMenu` nie pokazuje przycisku, gdy lista
   * jest pusta — dokument do czytania prowadzony przez kogoś innego nie ma więc znikąd
   * kropek.
   */
  const documentActions: RowMenuItem[] = [
    ...(editable && narrow
      ? [
          {
            label: formatOpen ? 'Zwiń formatowanie' : 'Formatowanie tekstu',
            onSelect: () => setFormatOpen((open) => !open),
          },
        ]
      : []),
    ...(state.workspace?.role === 'owner'
      ? [{ label: 'Usuń dokument', onSelect: () => setConfirmRemove(true), danger: true }]
      : []),
  ];

  const status = state.saving
    ? 'Zapisywanie…'
    : Object.keys(state.pending).length + Object.keys(state.pendingShape).length > 0
      ? 'Zmiany do zapisania'
      : 'Zapisano';

  const sidebar = (
    <aside className={listOpen || !narrow ? styles.sidebar : `${styles.sidebar} ${styles.hidden}`}>
      <form
        className={styles.create}
        onSubmit={(event) => {
          event.preventDefault();
          void createDocument();
        }}
      >
        <input
          className={styles.newTitle}
          value={draftTitle}
          placeholder="Nazwa dokumentu"
          aria-label="Nazwa nowego dokumentu"
          onChange={(event) => setDraftTitle(event.target.value)}
        />
        <button type="submit" className={styles.new} data-testid="new-workspace">
          Nowy dokument
        </button>
      </form>

      <ul className={styles.list} data-testid="workspace-list">
        {state.workspaces.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={item.id === state.activeId ? `${styles.row} ${styles.rowActive}` : styles.row}
              onClick={() => {
                setListOpen(false);
                void useWorkspace.getState().open(item.id);
              }}
              data-testid={`workspace-row-${item.id}`}
            >
              <span className={styles.rowTitle}>{item.title}</span>
              <span className={styles.rowMeta}>
                {item.role === 'owner' ? 'mój' : item.role === 'edit' ? 'wspólny' : 'do czytania'}
                {item.member_names.length > 0 ? ` · ${item.member_names.join(', ')}` : ''}
              </span>
              <span className={styles.rowStamp}>{formatStamp(item.updated_at)}</span>
            </button>
          </li>
        ))}
        {state.listLoaded && state.workspaces.length === 0 && (
          <li className={styles.empty}>Nie masz jeszcze żadnego dokumentu.</li>
        )}
      </ul>
    </aside>
  );

  return (
    <div
      className={styles.app}
      data-chat={state.chatOpen && hasChat ? 'open' : 'closed'}
      data-view={tabs ? (onChatTab ? 'chat' : 'document') : 'wide'}
      data-testid="workspace"
    >
      {sidebar}

      {tabs && (
        <div className={styles.tabs} role="tablist" aria-label="Widok dokumentu">
          <button
            type="button"
            role="tab"
            aria-selected={!onChatTab}
            className={onChatTab ? styles.tab : `${styles.tab} ${styles.tabOn}`}
            onClick={() => useWorkspace.getState().setChatTab('document')}
            data-testid="tab-document"
          >
            Dokument
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={onChatTab}
            className={onChatTab ? `${styles.tab} ${styles.tabOn}` : styles.tab}
            onClick={() => useWorkspace.getState().setChatTab('chat')}
            data-testid="tab-chat"
          >
            Czat
            {state.chatUnread > 0 && (
              <span className={styles.tabBadge} data-testid="chat-badge" aria-label={`${state.chatUnread} nowych wiadomości`}>
                {state.chatUnread > 9 ? '9+' : state.chatUnread}
              </span>
            )}
          </button>
          {/* Z poziomu rozmowy nadal trzeba umieć wziąć inny dokument. */}
          <button
            type="button"
            className={styles.listInTabs}
            onClick={() => setListOpen(true)}
            aria-expanded={listOpen}
            data-testid="list-open"
          >
            Dokumenty
          </button>
        </div>
      )}

      <main
        className={listOpen && narrow ? `${styles.main} ${styles.hidden}` : styles.main}
        hidden={onChatTab}
        data-testid="document-pane"
      >
        {state.workspace === null ? (
          <>
            {/* Żadnego dokumentu na ekranie: telefon nie ma wtedy nagłówka ani
                paska zakładek, a bez przycisku nie ma skąd wydostać listy. */}
            {narrow && state.status !== 'loading' && (
              <header className={styles.head}>
                <button
                  type="button"
                  className={styles.listToggle}
                  onClick={() => setListOpen(true)}
                  aria-expanded={listOpen}
                  data-testid="list-open"
                >
                  Dokumenty
                </button>
              </header>
            )}
            <div className={styles.blank}>
              <p className={styles.empty}>
                {state.status === 'loading'
                  ? 'Wczytywanie…'
                  : state.workspaces.length === 0
                    ? 'Załóż pierwszy dokument.'
                    : 'Wybierz dokument z listy albo załóż nowy.'}
              </p>
              {state.status !== 'loading' && (
                <button
                  type="button"
                  className={styles.blankNew}
                  onClick={() => void createDocument()}
                  data-testid="create-blank"
                >
                  Nowy dokument
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <header className={styles.head}>
              {/* Kiedy są zakładki, lista ma swój przycisk w ich pasku — stąd
                  wchodzi tylko wtedy, gdy paska zakładek nie ma. */}
              {narrow && !tabs && (
                <button type="button" className={styles.listToggle} onClick={() => setListOpen(true)} aria-expanded={listOpen}>
                  Dokumenty
                </button>
              )}
              <TitleField
                key={state.workspace.id}
                title={state.workspace.title}
                editable={state.workspace.role === 'owner'}
                onCommit={(title) => void useWorkspace.getState().rename(title)}
              />
              <People
                members={state.members}
                ownerOnly={state.workspace.role === 'owner'}
                onRevoke={(userId) => void useWorkspace.getState().revoke(userId)}
              />
              {state.workspace.role === 'owner' && (
                <button type="button" className={styles.invite} onClick={() => void useWorkspace.getState().openInvite()} data-testid="invite-open">
                  Zaproś
                </button>
              )}
              {hasChat && !narrow && (
                <button
                  type="button"
                  className={styles.chatToggle}
                  aria-expanded={state.chatOpen}
                  onClick={() => useWorkspace.getState().toggleChat()}
                  data-testid="chat-toggle"
                >
                  Czat
                  {state.chatUnread > 0 && !state.chatOpen && (
                    <span className={styles.tabBadge} data-testid="chat-badge" aria-label="nowe wiadomości w czacie dokumentu" />
                  )}
                </button>
              )}
              {/*
                Jedne kropki na dokument, nie dwa rodzaje. Na szerokim oknie mieści
                tylko czynności dokumentu; na telefonie wchodzi do nich dodatkowo
                pasek formatowania, bo własny przycisk dla paska zabierałby miejsce,
                o które cała ta zmiana się rozchodzi. Menu jest więc dla każdego, kto
                może pisać (`RowMenu` sam znika, gdy nie ma co pokazać).
              */}
              <RowMenu
                label={`Czynności dokumentu ${state.workspace.title}`}
                items={documentActions}
              />
            </header>

            {state.inviteOpen && <InvitePanel />}

            {confirmRemove && (
              <section className={styles.confirm} role="dialog" aria-label="Usunięcie dokumentu" data-testid="remove-confirm">
                <h3 className={styles.confirmTitle}>Usunąć dokument „{state.workspace.title}”?</h3>
                <p className={styles.confirmText}>
                  Zniknie razem z wpisami, obrazami i rozmową — dla wszystkich, którzy go widzą.
                  Tej zmiany nie da się cofnąć.
                </p>
                <div className={styles.confirmRow}>
                  <button
                    type="button"
                    className={styles.confirmYes}
                    onClick={() => void removeForGood()}
                    data-testid="remove-yes"
                  >
                    Tak, usuń dokument
                  </button>
                  <button
                    type="button"
                    className={styles.confirmNo}
                    onClick={() => setConfirmRemove(false)}
                    data-testid="remove-no"
                  >
                    Zostaw
                  </button>
                </div>
              </section>
            )}

            {editable ? (
              <Toolbar
                block={shapeTarget()}
                phone={narrow}
                open={formatOpen}
                onClose={() => setFormatOpen(false)}
                uploading={state.uploading}
                onMark={applyMark}
                onStyle={applyStyle}
                onColor={applyColor}
                onShape={applyShape}
                onPictures={(files) => void insertPictures(files, shapeTarget()?.id ?? null)}
              />
            ) : (
              <p className={styles.readOnly}>Ten dokument masz tylko do czytania.</p>
            )}

            <div className={styles.page} data-testid="document">
              {runs.map((run) =>
                run.kind === 'list' ? (
                  <ul
                    key={`list-${run.blocks[0].id}`}
                    className={run.style === 'number' ? styles.numberList : styles.bulletList}
                  >
                    {run.blocks.map((block) => (
                      <li key={block.id}>
                        <BlockRow
                          block={block}
                          editable={editable}
                          onKeyDown={onKeyDown(block)}
                          onPaste={onPaste(block)}
                          onDrop={onDrop(block)}
                          onZoom={setZoom}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <BlockRow
                    key={run.block.id}
                    block={run.block}
                    editable={editable}
                    onKeyDown={onKeyDown(run.block)}
                    onPaste={onPaste(run.block)}
                    onDrop={onDrop(run.block)}
                    onZoom={setZoom}
                  />
                ),
              )}
              {state.blocks.length === 0 && <p className={styles.empty}>Dokument jest pusty.</p>}
            </div>

            <footer className={styles.footer} data-testid="workspace-footer">
              <span data-testid="save-status">{status}</span>
              {state.workspace.member_names.length > 0 && (
                <span className={styles.meta}>Wspólny z: {state.workspace.member_names.join(', ')}</span>
              )}
            </footer>
          </>
        )}

        {state.error !== null && <p className={styles.error}>{state.error}</p>}
      </main>

      {chatMounted && conversationId !== null && (
        <WorkspaceChat
          conversationId={conversationId}
          hidden={!chatVisible}
          visible={chatVisible}
          onIncoming={(count) => useWorkspace.getState().noteChat(count)}
        />
      )}

      {zoom !== null && (
        <div className={styles.lightbox} role="dialog" aria-label={zoom.name} data-testid="lightbox" onClick={() => setZoom(null)}>
          <img className={styles.lightImage} src={zoom.url} alt={zoom.name} />
          <button type="button" className={styles.lightClose} onClick={() => setZoom(null)}>
            Zamknij
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * One paragraph on screen.
 *
 * Text paragraphs are contenteditable and painted imperatively; a picture is a
 * figure nobody can type into, with its own delete button.
 */
function BlockRow({
  block,
  editable,
  onKeyDown,
  onPaste,
  onDrop,
  onZoom,
}: {
  block: WorkspaceBlock;
  editable: boolean;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  onPaste: (event: ReactClipboardEvent<HTMLElement>) => void;
  onDrop: (event: ReactDragEvent<HTMLElement>) => void;
  onZoom: (zoom: { url: string; name: string }) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  /** Was this paragraph the one being edited *before* the pointer landed? */
  const wasEditing = useRef(false);

  /**
   * To, co w akapicie lezy w tej chwili — nie to, co ostatnio pojechalo na serwer.
   *
   * `editBlock` pisze do `pending`, a `blocks` czekaja na odpowiedz, wiec sam
   * `block.html` zmieniłby się z opóźnieniem i ramka pola do pisania
   * zostawałaby wokół już napisanego zdania. Po zapisie `pending` jest
   * czyszczony w tym samym `set`, które wkłada odpowiedź serwera — więc
   * ponizszy wybór nigdy nie ma dziury miedzy jednym a drugim.
   */
  const unsaved = useWorkspace((state) => state.pending[block.id]);
  const written = unsaved ?? block.html;

  /**
   * A click on an address opens it — unless the person is editing this very
   * paragraph, where the same click has to move the caret.
   *
   * `mousedown` moves the focus before `click` fires, so the decision is taken on
   * the way down, while the paragraph still says whether it was being written in.
   * `Ctrl`/`Cmd` always opens, which is what a browser does and what a person who
   * means to visit a link in a sentence they are editing already expects.
   */
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
    const anchor = selection !== null && selection.rangeCount > 0 ? selection.anchorNode : null;
    wasEditing.current = anchor !== null && event.currentTarget.contains(anchor);
  };

  const onLinkClick = (event: ReactMouseEvent<HTMLElement>) => {
    const link = (event.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link) return;

    const href = link.getAttribute('href') ?? '';
    // The server only lets http(s) in, but this is a window opening: check again.
    if (!/^https?:\/\//i.test(href)) return;
    if (wasEditing.current && !event.metaKey && !event.ctrlKey) return;

    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  // The server's version is painted unless this is the paragraph under the caret:
  // somebody else's poll never throws the cursor out of a sentence.
  useEffect(() => {
    const element = surface.current;
    if (!element || block.kind === 'image') return;
    if (document.activeElement === element) return;
    if (element.innerHTML !== block.html) {
      element.innerHTML = block.html;
      // Malujemy wiersz, jaki leży w bazie — adres wpisany kiedyś jako czysty tekst
      // albo przeniesiony Enterem do nowego akapitu odnośnikiem staje się dopiero
      // tutaj. Widzi go więc każde okno, także to do czytania, które niczego w dokumencie
      // poprawiać nie może.
      linkifyElement(element);
    }
  }, [block.html, block.kind]);

  if (block.kind === 'image') {
    return (
      <figure className={`${styles.figure} ${alignClass(asAlignment(block.align))}`} data-testid={`image-block-${block.id}`}>
        {block.image !== null && (
          <img
            className={styles.image}
            src={block.image.url}
            alt={block.image.file_name}
            onClick={() => onZoom({ url: block.image?.url ?? '', name: block.image?.file_name ?? '' })}
          />
        )}
        {editable && (
          <button
            type="button"
            className={styles.removeBlock}
            aria-label={`Usuń obraz ${block.image?.file_name ?? block.id}`}
            onClick={() => void useWorkspace.getState().removeBlock(block.id)}
          >
            ×
          </button>
        )}
      </figure>
    );
  }

  return (
    <div className={styles.blockRow}>
      <div
        ref={surface}
        className={`${styles.block} ${shapeClass(asBlockStyle(block.style))} ${alignClass(asAlignment(block.align))}`}
        contentEditable={editable}
        suppressContentEditableWarning
        spellCheck
        role="textbox"
        aria-multiline="false"
        aria-label={`Akapit ${block.id}`}
        data-block-id={block.id}
        data-testid={`block-${block.id}`}
        data-empty={isEmptyHtml(written) ? 'true' : 'false'}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={onDrop}
        onPointerDown={onPointerDown}
        onClick={onLinkClick}
        onFocus={() => useWorkspace.getState().focusBlock(block.id)}
        onBlur={(event) => commitOnBlur(event.currentTarget)}
        onInput={(event) => commit(event.currentTarget)}
      />
      {editable && (
        <button
          type="button"
          className={styles.removeBlock}
          aria-label={`Usuń akapit ${block.id}`}
          onClick={() => void useWorkspace.getState().removeBlock(block.id)}
        >
          ×
        </button>
      )}
    </div>
  );
}

/**
 * Blur commits too: leaving a paragraph saves what it holds without waiting.
 *
 * This is also the moment a typed address becomes a link — the letters say what
 * they are, exactly as with a paste, and leaving the paragraph is the first
 * instant where putting an anchor between them cannot disturb anybody's caret.
 * The anchor goes to the server with the rest, so the other windows read a link
 * rather than letters even in a document whose author never looks at it again.
 */
function commitOnBlur(element: HTMLElement) {
  linkifyElement(element);
  const id = Number(element.dataset.blockId);
  if (Number.isInteger(id) && id > 0) useWorkspace.getState().editBlock(id, element.innerHTML);
}

function commit(element: HTMLElement) {
  const id = Number(element.dataset.blockId);
  if (Number.isInteger(id) && id > 0) useWorkspace.getState().editBlock(id, element.innerHTML);
}

/**
 * A paragraph is always the same element with a shape class on it — see the note
 * at the top of the file about why a heading is not an `<h2>` in an editor.
 *
 * The class names are looked up by key because TypeScript has no way of knowing
 * what a CSS file contains, and an unknown key must not become `undefined` in the
 * middle of a `className`.
 */
const SHAPE_CLASSES = {
  p: 'plain',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  quote: 'quote',
  bullet: 'listItem',
  number: 'listItem',
} as const satisfies Record<WorkspaceBlockStyle, string>;

function shapeClass(style: WorkspaceBlockStyle): string {
  return styles[SHAPE_CLASSES[style]] ?? '';
}

function alignClass(align: WorkspaceAlignment): string {
  if (align === 'center') return styles.center ?? '';
  if (align === 'right') return styles.right ?? '';
  return styles.left ?? '';
}

/** The title of the document, committed when the field is left — not per letter. */
function TitleField({ title, editable, onCommit }: { title: string; editable: boolean; onCommit: (title: string) => void }) {
  const [value, setValue] = useState(title);

  useEffect(() => {
    setValue(title);
  }, [title]);

  return (
    <input
      className={styles.title}
      value={value}
      readOnly={!editable}
      aria-label="Tytuł dokumentu"
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => {
        const trimmed = value.trim();
        if (trimmed && trimmed !== title) onCommit(trimmed);
        else setValue(title);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
    />
  );
}

/** Who is in the document — the reason the chat exists at all. */
function People({
  members,
  ownerOnly,
  onRevoke,
}: {
  members: WorkspaceMember[];
  ownerOnly: boolean;
  onRevoke: (userId: number) => void;
}) {
  if (members.length === 0) return <span className={styles.private}>tylko ty</span>;

  return (
    <span className={styles.people} data-testid="people">
      {members.map((member) => (
        <span key={member.user_id} className={styles.chip} title={member.permission === 'edit' ? 'może pisać' : 'czyta'}>
          {member.username}
          {ownerOnly && (
            <button
              type="button"
              className={styles.chipClose}
              aria-label={`Zabierz dostęp ${member.username}`}
              onClick={() => onRevoke(member.user_id)}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </span>
  );
}

/** The panel that invites: a name, and what that name may do. */
function InvitePanel() {
  const state = useWorkspace();

  return (
    <section className={styles.invitePanel} data-testid="invite-panel">
      <h3 className={styles.inviteTitle}>Zaproś do edycji</h3>
      <p className={styles.inviteHint}>Osoba zaproszona zobaczy ten dokument w swoim pulpicie i jego czat.</p>
      <ul className={styles.peopleList}>
        {state.people.map((person) => (
          <li key={person.id} className={styles.personRow}>
            <span className={styles.personName}>{person.username}</span>
            <button
              type="button"
              className={styles.grant}
              onClick={() => void useWorkspace.getState().invite(person.id, 'edit')}
              data-testid={`invite-edit-${person.id}`}
            >
              Do pisania
            </button>
            <button
              type="button"
              className={styles.grant}
              onClick={() => void useWorkspace.getState().invite(person.id, 'read')}
              data-testid={`invite-read-${person.id}`}
            >
              Do czytania
            </button>
          </li>
        ))}
        {state.people.length === 0 && <li className={styles.empty}>Nie ma kogo zaprosić — nie ma innych kont.</li>}
      </ul>
      <button type="button" className={styles.inviteClose} onClick={() => useWorkspace.getState().closeInvite()}>
        Zamknij
      </button>
    </section>
  );
}

/**
 * The strip that decides what the words look like.
 *
 * Na szerokim oknie wisi zawsze i mieści wszystko w jednym rzędzie, bo miejsca nie
 * brakuje. Na telefonie **nie ma go w ogóle**, dopóki człowiek nie poprosi — prośba
 * mieszka pod istniejącymi kropkami `RowMenu` w nagłówku („Formatowanie tekstu"),
 * bo każdy rząd tego paska to rząd dokumentu mniej, a po krój, kolor czy obraz nie
 * sięga się przy każdym wpisie. Pod tym wpisem w menu siedzi więc wszystko — układ
 * akapitu, `B I U S`, czcionka, wielkość, kolory słów, zakreślenie, wyrównanie i
 * obraz — a w nagłówku widoczne od razu zostają nazwa dokumentu i to, kto jest
 * zaproszony. „Zwiń" na końcu paska jest po to, żeby nie trzeba było w tym celu
 * otwierać menu drugi raz.
 *
 * Otwarcie i zamknięcie nic nie zaznacza i nic nie zapisuje: to tylko decyzja, co
 * jest na ekranie, więc kursor w zdaniu zostaje tam, gdzie był. Decyzję trzyma
 * `WorkspaceApp`, bo przycisk siedzi w nagłówku, a pasek pod nim.
 *
 * Żadna kontrola nie jest tu przepisana drugi raz — te same fragmenty układają się
 * tylko w dwóch kolejnościach, dzięki czemu szerokie okno wygląda dokładnie jak
 * przedtem.
 */
function Toolbar({
  block,
  phone,
  open,
  onClose,
  uploading,
  onMark,
  onStyle,
  onColor,
  onShape,
  onPictures,
}: {
  block: WorkspaceBlock | null;
  /** Wąskie okno: pasek wchodzi dopiero na prośbę i zajmuje wtedy cały dostępny pas. */
  phone: boolean;
  /** Czy pasek jest rozłożony — na telefonie pyta o to nagłówek, na szerokim oknie nie dotyczy. */
  open: boolean;
  onClose: () => void;
  uploading: number;
  onMark: (command: string) => void;
  onStyle: (style: Record<string, string>) => void;
  onColor: (property: 'color' | 'background-color', color: string) => void;
  onShape: (patch: { style?: WorkspaceBlockStyle; align?: WorkspaceAlignment }) => void;
  onPictures: (files: File[]) => void;
}) {
  /** Krój i wielkość — owijane w `span`, nie przez `execCommand` (patrz `richText.ts`). */
  const fontFields = (
    <>
      <select
        className={styles.pick}
        aria-label="Czcionka"
        value=""
        onChange={(event) => {
          if (event.target.value) onStyle({ 'font-family': event.target.value });
        }}
      >
        <option value="">Czcionka…</option>
        {WORKSPACE_FONTS.map((font) => (
          <option key={font.value} value={font.value}>
            {font.label}
          </option>
        ))}
      </select>

      <select
        className={styles.pick}
        aria-label="Wielkość"
        value=""
        onChange={(event) => {
          const px = Number(event.target.value);
          if (Number.isInteger(px) && px > 0) onStyle({ 'font-size': `${px}px` });
        }}
      >
        <option value="">Wielkość…</option>
        {WORKSPACE_FONT_SIZES.map((px) => (
          <option key={px} value={px}>
            {px} px
          </option>
        ))}
      </select>
    </>
  );

  /** Kolor słów i zakreślenie — dwa szeregi próbek barwy obok siebie. */
  const colorFields = (
    <>
      <span className={styles.group} role="group" aria-label="Kolor tekstu">
        {WORKSPACE_TEXT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={styles.swatch}
            style={{ background: color }}
            aria-label={`Kolor tekstu ${color}`}
            onClick={() => onColor('color', color)}
          />
        ))}
      </span>

      <span className={styles.group} role="group" aria-label="Zakreślenie">
        {WORKSPACE_HIGHLIGHT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={styles.swatch}
            style={{ background: color }}
            aria-label={`Zakreślenie ${color}`}
            onClick={() => onColor('background-color', color)}
          />
        ))}
      </span>
    </>
  );

  const alignField = (
    <span className={styles.group}>
      <button type="button" className={styles.mark} aria-label="Do lewej" onClick={() => onShape({ align: 'left' })}>
        ⇤
      </button>
      <button type="button" className={styles.mark} aria-label="Do środka" onClick={() => onShape({ align: 'center' })}>
        ⇼
      </button>
      <button type="button" className={styles.mark} aria-label="Do prawej" onClick={() => onShape({ align: 'right' })}>
        ⇥
      </button>
    </span>
  );

  const pictureField = (
    <label className={styles.pictureButton}>
      Wstaw obraz
      <input
        type="file"
        accept="image/*"
        multiple
        className={styles.file}
        aria-label="Wstaw obraz"
        data-testid="insert-picture"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) onPictures(files);
          event.target.value = '';
        }}
      />
    </label>
  );

  /** Kształt akapitu i znaki śródliniowe. */
  const essentials = (
    <>
      <select
        className={styles.pick}
        aria-label="Układ akapitu"
        value={block?.style ?? 'p'}
        onChange={(event) => onShape({ style: event.target.value as WorkspaceBlockStyle })}
      >
        {Object.entries(STYLE_LABELS).map(([style, label]) => (
          <option key={style} value={style}>
            {label}
          </option>
        ))}
      </select>

      <span className={styles.group}>
        <button type="button" className={styles.mark} aria-label="Pogrubienie" onClick={() => onMark('bold')}>
          <b>B</b>
        </button>
        <button type="button" className={styles.mark} aria-label="Kursywa" onClick={() => onMark('italic')}>
          <i>I</i>
        </button>
        <button type="button" className={styles.mark} aria-label="Podkreślenie" onClick={() => onMark('underline')}>
          <u>U</u>
        </button>
        <button type="button" className={styles.mark} aria-label="Skreślenie" onClick={() => onMark('strikeThrough')}>
          <s>S</s>
        </button>
      </span>
    </>
  );

  const sending = uploading > 0 ? <span className={styles.uploading}>Wysyłanie obrazu…</span> : null;

  if (!phone) {
    return (
      <div className={styles.toolbar} role="toolbar" aria-label="Formatowanie dokumentu" data-testid="toolbar">
        {fontFields}
        {essentials}
        {colorFields}
        {alignField}
        {pictureField}
        {sending}
      </div>
    );
  }

  // Telefon: paska nie ma, dopóki nikt nie poprosi kropkami w nagłówku.
  if (!open) return null;

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Formatowanie dokumentu" data-testid="toolbar">
      {essentials}
      {fontFields}
      {colorFields}
      {alignField}
      {pictureField}
      {sending}
      <button type="button" className={styles.more} onClick={onClose} data-testid="toolbar-close">
        Zwiń
      </button>
    </div>
  );
}
