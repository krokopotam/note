/**
 * Plain data shared by backend and frontend: no zod, no runtime dependency.
 *
 * The split matters for the bundle: the frontend imports this file for values
 * (app manifest, colour list) and only ever imports the zod schemas as *types*.
 * Keeping them in one module would ship the whole validation runtime to the
 * browser for a handful of constants.
 */

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 200_000;
export const STICKY_BODY_MAX = 4_000;
export const DESKTOP_NAME_MAX = 80;

/** Sticky colours the UI can render. Unknown values are rejected by the API. */
export const STICKY_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];

/** Desktop item kinds: an app shortcut or a folder holding other items. */
export const DESKTOP_KINDS = ['app', 'folder'];

/** Slots the shell renders shortcuts into. */
export const FAVORITE_SLOTS = ['dock', 'launcher'];

// --- accounts ---------------------------------------------------------------

/**
 * Lowercase ASCII handle (3–32 chars): no look-alike accounts, no unicode tricks.
 * Runtime data, because the login form validates against it before sending.
 */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const USERNAME_HINT = '3–32 znaki, małe litery, cyfry, kropka, myślnik, podkreślenie';
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** "Zapamiętaj mnie na 10 dni"; without it a session still lives SESSION_HOURS. */
export const REMEMBER_DAYS = 10;
export const SESSION_HOURS = 12;

/**
 * Trim + lowercase, so 'Wincyj' and 'wincyj ' are the same account.
 *
 * @param {unknown} value
 * @returns {string}
 */
export const normalizeUsername = (value) => String(value ?? '').trim().toLowerCase();

/** Every ordering the list endpoints accept; each maps to one fixed ORDER BY. */
export const SORT_ORDERS = [
  'updated_desc',
  'updated_asc',
  'created_desc',
  'created_asc',
  'title_asc',
  'title_desc',
];

/**
 * Installed applications.
 *
 * The backend uses it to seed the desktop and to reject icons for apps that do
 * not exist; the shell uses it for names, window sizes and the app grid. Adding
 * an application means one entry here, one folder in frontend/src/apps and one
 * line in the frontend component map.
 */
// --- gierki -----------------------------------------------------------------

/**
 * Short games, all of them frontend-only: no table, no endpoint, nothing to
 * synchronise. A round is worth losing when the window closes.
 *
 * They live in one folder on the desktop (`GAMES_FOLDER`) rather than in the icon
 * grid and the quick bars, because a desktop is not an arcade and nine icons
 * would push the four real applications off the screen.
 */
export const GAMES_FOLDER = 'Gry';

export const GAMES = [
  { id: 'snake', title: 'Wężyk', width: 420, height: 640 },
  { id: 'tetris', title: 'Tetris', width: 400, height: 700 },
  { id: 'bubbles', title: 'Bąbelki', width: 460, height: 660 },
  { id: 'twentyforty', title: '2048', width: 460, height: 660 },
  { id: 'mines', title: 'Saper', width: 560, height: 640 },
  { id: 'memory', title: 'Pamięć', width: 480, height: 640 },
  { id: 'tictactoe', title: 'Kółko i krzyżyk', width: 440, height: 600 },
  { id: 'billiard2d', title: 'Bilard 2D', width: 860, height: 560 },
  // The 3D table pulls in three.js, so it is a window of its own size and the
  // library is loaded only when somebody opens it.
  { id: 'billiard3d', title: 'Bilard 3D', width: 940, height: 660 },
  // A whole pinball table. The canvas is a 256x596 Amiga-style buffer (84 px
  // of dot matrix over a 256x512 playfield) drawn one hardware pixel for one
  // screen pixel, so the window has to be tall and still leave a column
  // beside it for the score readout.
  { id: 'pinball', title: 'Pinball', width: 720, height: 680 },
  // Arkanoid draws a 256x320 playfield at one pixel for one, in a column, with
  // the readout beside it. The window is that column plus the readout.
  { id: 'arkanoid', title: 'Arkanoid', width: 640, height: 470 },
  // Piaskownica, nie gra: obracające się naczynie i dwadzieścia kół. Okno jest
  // duże, bo fizyka wygląda najlepiej, kiedy jest gdzie opaść.
  { id: 'hexagon', title: 'Hexagon', width: 900, height: 640 },
  // Pionowe arcade 3:4. Okno jest wysokie, bo plansza 600x800 skaluje się tylko
  // przez CSS — w oknie 620 px szerokości zostaje jeszcze pasek wyników.
  { id: 'galaga', title: 'Galaga', width: 620, height: 860 },
  // Stol pinballowy z osobnego pliku HTML. Okno jest wysokie i wąskie, bo plik
  // sam skaluje stół do rozmiaru ramki — jego proporcja to 480 : 910.
  { id: 'graveyard', title: 'Graveyard', width: 520, height: 780 },
  // Boulder Dash z osobnego pliku HTML: pionowa jaskinia 16×16 z paskiem wyników
  // na górze i krzyżykiem dotykowym na dole, więc okno jest wysokie jak Galaga.
  { id: 'boulderdash', title: 'Boulder Dash', width: 620, height: 860 },
  // Pipe Mania z osobnego pliku HTML: plansza rur z kolejką i przyciskami na dole,
  // więc okno jest wysokie jak Boulder Dash.
  { id: 'pipemania', title: 'Pipe Mania', width: 620, height: 860 },
  // Hashi z osobnego pliku HTML: wyspy i mosty na calej ramce, HUD na górze,
  // pasek guzików na dole. Plik sam skaluje siatkę i sam ogarnia szczypnięcie,
  // więc okno daje mu pionowy prostokąt — taki sam jak dwóm poprzednim grach.
  { id: 'hashi', title: 'Hashi', width: 620, height: 860 },
  // Slitherlink z osobnego pliku HTML: kwadratowa plansza od 5×5 do 10×10,
  // pasek guzików na dole. Okno jest pionowe jak przy dwóch poprzednich
  // grach, a plansza i tak bierze tyle szerokości, ile może — kwadrat w
  // pionowym prostokącie po prostu zostawia pas góry i dołu.
  { id: 'slitherlink', title: 'Slitherlink', width: 620, height: 860 },
  // Mastermind z osobnego pliku HTML: kolumna prób z paletą i paskiem
  // guzików na dole. Okno jest pionowe jak przy trzech poprzednich grach;
  // przy 12 próbach (Ekspert) plansza sama pomniejsza pola.
  { id: 'mastermind', title: 'Mastermind', width: 620, height: 860 },
  // Unblock Me z osobnego pliku HTML: plansza 6×6 z klockami i wyjściem po
  // prawej, pasek guzików na dole. Okno pionowe jak u sąsiadów — plansza i tak
  // bierze tyle szerokości, ile może, a solver generuje plansze w tle.
  { id: 'unblockme', title: 'Unblock Me', width: 620, height: 860 },
  // Flappy Bird z osobnego pliku HTML: pionowe arcade z ptakiem, rurami i
  // paskiem wyników na górze. Okno jest wąskie jak Graveyard, bo plansza i tak
  // skaluje się do wysokości — szerokość bierze tyle, ile może dać prostokąt.
  { id: 'flappybird', title: 'Flappy Bird', width: 520, height: 780 },
  // Gomoku z osobnego pliku HTML: kwadratowa plansza 15×15 z paskiem guzików
  // na dole. Okno jest pionowe jak u sąsiadów — plansza i tak bierze tyle
  // szerokości, ile może, a kwadrat po prostu zostawia pas góry i dołu.
  { id: 'gomoku', title: 'Gomoku', width: 620, height: 860 },
  // Neon Dreams z osobnego pliku HTML: klasyczny stół pinballowy w neonowym
  // wydaniu — plunżer, trzy bumpery, dwa slingshoty, cztery tarcze i mnożnik.
  // Okno jest pionowe jak u sąsiadów; plik sam skaluje stół do ramki.
  { id: 'neondreams', title: 'Neon Dreams', width: 520, height: 780 },
];

/** @param {string} id */
export const isGame = (id) => GAMES.some((game) => game.id === id);

export const APPS = [
  { id: 'calculator', title: 'Kalkulator', width: 320, height: 470 },
  { id: 'notepad', title: 'Notatnik', width: 960, height: 640 },
  { id: 'stickies', title: 'Karteczki', width: 820, height: 600 },
  { id: 'files', title: 'Pliki', width: 900, height: 620 },
  { id: 'chat', title: 'Czaty', width: 900, height: 640 },
  { id: 'translator', title: 'Tłumacz', width: 1000, height: 660 },
  // Dokument pisany razem: potrzebny szeroki pas na kartkę i drugi pasek na czat.
  { id: 'workspace', title: 'Workspace', width: 1180, height: 760 },
  // Projektowanie architektury: edytor diagramów potrzebuje całego okna —
  // biblioteka z lewej, obszar roboczy na środku, inspektor z prawej.
  { id: 'architect', title: 'Architekt', width: 1280, height: 820 },
  // Modelowanie C4 (NOTE IcePanel): jeden model architektury, wiele widoków.
  // Okno jest szerokie jak u Architekta, bo żyją w nim trzy panele naraz:
  // eksplorator architektury, płótno widoku i inspektor właściwości.
  { id: 'icepanel', title: 'IcePanel', width: 1360, height: 860 },
  { id: 'szachalizator', title: 'Szachalizator', width: 1180, height: 820 },
  ...GAMES,
];

// --- tłumacz ----------------------------------------------------------------

/**
 * Languages the translator offers, in the order the pickers show them.
 *
 * The codes are what travels to the translation backend; the labels are Polish
 * names for people, because nobody picks `sr` when they mean „Serbski".
 */
export const TRANSLATOR_LANGUAGES = [
  { code: 'pl', label: 'Polski' },
  { code: 'en', label: 'Angielski' },
  { code: 'de', label: 'Niemiecki' },
  { code: 'fr', label: 'Francuski' },
  { code: 'es', label: 'Hiszpański' },
  { code: 'it', label: 'Włoski' },
  { code: 'pt', label: 'Portugalski' },
  { code: 'ru', label: 'Rosyjski' },
  { code: 'uk', label: 'Ukraiński' },
  { code: 'zh', label: 'Chiński' },
  { code: 'ja', label: 'Japoński' },
  { code: 'ko', label: 'Koreański' },
];

/** Source-only choice: the backend is asked which language it is. */
export const TRANSLATOR_AUTO = 'auto';

export const TRANSLATOR_TEXT_MAX = 50_000;
export const TRANSLATOR_CONTEXT_MAX = 500;

/**
 * A picture sent for reading, in megabytes. The window shrinks a phone photo to
 * `TRANSLATOR_IMAGE_MAX_SIDE` pixels and reencodes it to JPEG before uploading,
 * so this is a ceiling for absurd input, not the normal size.
 */
export const TRANSLATOR_IMAGE_MAX_MB = 8;
export const TRANSLATOR_IMAGE_MAX_SIDE = 1600;

/** How often an open window asks which models are awake. */
export const TRANSLATOR_STATUS_POLL_MS = 20_000;

// --- pliki ------------------------------------------------------------------

/**
 * What one upload may weigh. nginx has to agree (`client_max_body_size`),
 * otherwise the request dies at the proxy with 413 before reaching the app.
 */
export const MAX_UPLOAD_MB = 100;
export const FILE_NAME_MAX = 200;
export const RESOURCE_NAME_MAX = 80;

/** Public download links expire after a caller-chosen window (default: one hour). */
export const FILE_DOWNLOAD_LINK_DEFAULT_MINUTES = 60;
export const FILE_DOWNLOAD_LINK_MAX_MINUTES = 7 * 24 * 60;

/** `read` = view and download, `edit` = also upload, rename and delete. */
export const FILE_PERMISSIONS = ['read', 'edit'];

// --- czaty ------------------------------------------------------------------

/** One message, counted in characters (a wall of text is not a chat message). */
export const MESSAGE_MAX_LENGTH = 2000;

/**
 * How long a message stays editable, counted from the moment it was written.
 * Editing does not restart the clock: five minutes after sending, what people
 * read is what was said.
 */
export const MESSAGE_EDIT_MINUTES = 5;

/** How often an open chat window asks for new messages. */
export const CHAT_POLL_MS = 3000;

/**
 * How often the desktop asks whether anything arrived while no chat window is
 * open — it is one cheap count, and it is what lights the badge on the icon.
 */
export const BADGE_POLL_MS = 5000;

/** A group conversation: a name it may be shown under, and a ceiling of people. */
export const CONVERSATION_TITLE_MAX = 60;
export const GROUP_MEMBERS_MAX = 32;

/**
 * Pictures in chat. Small on purpose: a phone photo is a couple of megabytes and
 * the server keeps other sites company, so this is "a picture in a conversation",
 * not a photo drive — that is what the Files app is for.
 */
export const CHAT_ATTACHMENT_MAX_MB = 8;
export const CHAT_ATTACHMENTS_PER_MESSAGE = 4;

/**
 * A picture is shrunk in the browser before it travels, the same way the
 * Translator shrinks one it hands to a model: 1600 pixels on the long side is
 * still a photo you can read on a phone, and a JPEG at this quality is a couple
 * of hundred kilobytes instead of the five megabytes the camera produced.
 * On a phone uplink that is the difference between "sent" and "still sending".
 *
 * `PICTURE_TARGET_BYTES` is the budget the encoder walks down towards —
 * quality first (what the eye forgives), one further scaling step only for a
 * picture that refuses to compress. `PICTURE_SKIP_BYTES` marks a file
 * already so small that re-encoding it could only make it worse.
 *
 * These are deliberately not called "chat" anything: a picture in a message and
 * a picture in a workspace document go through the very same pipeline
 * (`frontend/src/shared/pictures.ts`), so they share the numbers too.
 */
export const PICTURE_MAX_SIDE = 1600;
export const PICTURE_QUALITY = 0.72;
export const PICTURE_MIN_QUALITY = 0.5;
export const PICTURE_TARGET_BYTES = 600_000;
export const PICTURE_SKIP_BYTES = 400_000;

/**
 * Ceiling for picking a file at all. Shrinking needs the browser to decode the
 * picture first, and a file this big is not a photo — reading it into memory to
 * discover that is a good way to lose the whole tab.
 */
export const PICTURE_PICK_MAX_MB = 32;

/** An upload nobody turned into a message is swept away after this many hours. */
export const ATTACHMENT_STALE_HOURS = 24;

// --- workspace ---------------------------------------------------------------

/** Title of a shared document; same ceiling as a note title. */
export const WORKSPACE_TITLE_MAX = 200;

/** What an untitled document is called — a window with no name is not a document. */
export const WORKSPACE_DEFAULT_TITLE = 'Nowy dokument';

/**
 * Who may do what in a workspace. `read` = the document is open for reading,
 * `edit` = also writes, and the owner (never a member row) shares and destroys.
 */
export const WORKSPACE_PERMISSIONS = ['read', 'edit'];
export const WORKSPACE_MEMBERS_MAX = 32;

/**
 * One paragraph of a document, as HTML after the sanitizer had its say. A
 * paragraph is also the unit of sharing: two people typing in the same one are
 * resolved last-write-wins, in different ones they never see each other at all.
 */
export const WORKSPACE_BLOCK_HTML_MAX = 20_000;
export const WORKSPACE_BLOCKS_MAX = 2_000;

/**
 * Shape of a paragraph. Kept beside the HTML rather than inside it: the window
 * builds the element itself (`h1`, `li`, …), so the sanitizer only has to allow
 * inline markup and a list is simply neighbouring paragraphs of the same kind.
 */
export const WORKSPACE_BLOCK_STYLES = ['p', 'h1', 'h2', 'h3', 'quote', 'bullet', 'number'];
export const WORKSPACE_ALIGNMENTS = ['left', 'center', 'right'];
/** How many changed paragraphs one request may carry. */
export const WORKSPACE_PATCH_BATCH_MAX = 50;

/**
 * A picture inside a document. Same ceiling as a chat picture, because it is the
 * same pipeline: the browser shrinks it, the server only ever sees a few hundred kB.
 */
export const WORKSPACE_IMAGE_MAX_MB = 8;

/**
 * How fast a change travels. Typing is buffered for `WORKSPACE_PUSH_DEBOUNCE_MS`
 * (one request per pause, not per keystroke) and a window asks for what happened
 * every `WORKSPACE_POLL_MS`, so the other person sees a new sentence in about
 * two and a half seconds — without a single websocket in the building.
 */
export const WORKSPACE_PUSH_DEBOUNCE_MS = 500;
export const WORKSPACE_POLL_MS = 2_000;

/**
 * How much of the change log a workspace keeps. A window whose cursor fell out
 * of the log is told `reset: true` and re-reads the document — cheaper than
 * growing a table forever for somebody who left the tab open for a week.
 */
export const WORKSPACE_EVENT_LOG_KEEP = 800;

/** Fonts the toolbar offers: system faces only, so a phone renders them too. */
export const WORKSPACE_FONTS = [
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
  { value: 'Georgia, Times, serif', label: 'Georgia' },
  { value: "'Times New Roman', Times, serif", label: 'Times New Roman' },
  { value: 'Verdana, Geneva, sans-serif', label: 'Verdana' },
  { value: 'Tahoma, Verdana, sans-serif', label: 'Tahoma' },
  { value: "'Courier New', Courier, monospace", label: 'Courier New' },
];

/** Point sizes the toolbar offers, sent and stored in px so no browser decides for us. */
export const WORKSPACE_FONT_SIZES = [12, 14, 16, 18, 24, 32, 48];

/** Text colours and highlights — a short list is a design decision, not a limitation. */
export const WORKSPACE_TEXT_COLORS = [
  '#e7eefb',
  '#0f1420',
  '#b0333a',
  '#1f7a33',
  '#1d4ed8',
  '#7c3aed',
  '#8a5a00',
];
export const WORKSPACE_HIGHLIGHT_COLORS = ['#f5e14b', '#8ee0a1', '#8ecbff', '#f2a1c8', 'transparent'];

// --- architect (NOTE Architect) ------------------------------------------------

/**
 * Projektowanie architektury systemów IT: projekty, w których każdego diagram
 * rysuje się z biblioteki elementów (serwery, bazy, kolejki, chmura, UML, C4),
 * łączy się je konektorami i udostępnia się innym kontom NOTE z rolami
 * owner / edit / read — dokładnie jak w Workspace, bo to ten sam wzorzec:
 * członkostwo jest jedyną drogą dostępu, rola wychodzi z bazy, a każdy zapis
 * zostawia wiersz w logu zmian, po którym inne okno jedzie znacznikiem `?since=`.
 */

/** Nazwa i opis projektu; diagram ma nazwę jak dokument. */
export const ARCHITECT_NAME_MAX = 200;
export const ARCHITECT_DESCRIPTION_MAX = 2_000;
export const ARCHITECT_DEFAULT_PROJECT_NAME = 'Nowy projekt';
export const ARCHITECT_DEFAULT_DIAGRAM_NAME = 'Nowy diagram';

/** Ile projektów i diagramów może mieć jedno konto — granica porządku, nie produkcyjnego limitsu. */
export const ARCHITECT_PROJECTS_MAX = 200;
export const ARCHITECT_DIAGRAMS_PER_PROJECT_MAX = 100;

/** Role udostępniania: read =Viewer, edit =Editor; owner jest właścicielem i nie potrzebuje wiersza. */
export const ARCHITECT_PERMISSIONS = ['read', 'edit'];
export const ARCHITECT_MEMBERS_MAX = 32;

/**
 * Jedan diagram to jeden dokument JSON (węzły, konektory, warstwy, widok).
 * Limit bajtowy pilnuje, żeby jedno żądanie nie zjadło pamięci serwera, a limit
 * elementów mówi wprost, kiedy diagram jest już za duży na sensowną pracę.
 */
export const ARCHITECT_DIAGRAM_MAX_BYTES = 2_000_000;
export const ARCHITECT_NODES_MAX = 5_000;
export const ARCHITECT_EDGES_MAX = 8_000;
export const ARCHITECT_LAYERS_MAX = 32;

/** Ile wersji diagramu trzyma serwer (starsze są przycinane przy zapisie). */
export const ARCHITECT_REVISIONS_KEEP = 30;
/** Ile logu zmian trzyma projekt — starsze wiersze są przycinane, klient dostaje `reset`. */
export const ARCHITECT_EVENT_LOG_KEEP = 800;

/**
 * Ile bajtów danych diagramu może nieść jeden wiersz logu. Powyżej tego sufitu
 * zdarzenie niesie tylko metadane, a okno dociąga dane osobnym żądaniem —
 * bez tego kilka dużych diagramów wyprodukowałoby log ważniejszy niż sam projekt.
 */
export const ARCHITECT_EVENT_DATA_MAX_BYTES = 256_000;

/**
 * Sufit ciała JSON-a dla trasy zapisu diagramu (osobny parser w app.js, bo
 * globalny limit 1 mb dotyczy reszty API). nginx ma odpowiedni `location`
 * z `client_max_body_size` — bez tego 413 przyszedłby spoza aplikacji.
 */
export const ARCHITECT_JSON_MAX_BYTES = 4_000_000;

/**
 * Synchronizacja jak w Workspace: zapis buforuje się (jedno żądanie na pauzę,
 * nie na każdy klawisz), a okno pyta o zmiany co `ARCHITECT_POLL_MS`, więc cudza
 * zmiana jest widoczna w ~2,5 s bez gniazda WebSocket. Obecność (kto edytuje,
 * gdzie ma kursor) odświeża się pulsem co `ARCHITECT_PRESENCE_TTL_MS / 2`.
 */
export const ARCHITECT_PUSH_DEBOUNCE_MS = 800;
export const ARCHITECT_POLL_MS = 2_500;
export const ARCHITECT_PRESENCE_TTL_MS = 12_000;
export const ARCHITECT_PRESENCE_PING_MS = 5_000;

/** Rozmiar siatki pomocniczej, do której przyciągają elementy. */
export const ARCHITECT_GRID_SIZES = [10, 20, 25, 50, 100];

// --- icepanel (NOTE IcePanel) ------------------------------------------------

/**
 * Modelowanie architektury systemów zgodne z C4: JEDEN model (elementy,
 * relacje, hierarchia) i wiele widoków diagramów, które są tylko sposobami
 * patrzenia na ten sam model. To główna różnica względem Architekta, gdzie
 * każdy diagram jest osobnym dokumentem: tutaj zmiana nazwy komponentu w C3
 * jest widoczna w C2, C4 i w każdym innym widoku, bo wszystkie czytają ten sam obiekt.
 *
 * Te same reguły co u Architekta: członkostwo jest jedyną drogą dostępu,
 * rola wychodzi z bazy, każdy zapis zostawia wiersz w logu zmian, a okno
 * jedzie po zmiany znacznikiem `?since=` (bez gniazd WebSocket).
 */

/** Nazwa i opis projektu oraz widoku. */
export const ICEPANEL_NAME_MAX = 200;
export const ICEPANEL_DESCRIPTION_MAX = 2_000;
export const ICEPANEL_DEFAULT_PROJECT_NAME = 'Nowy model architektury';
export const ICEPANEL_DEFAULT_VIEW_NAME = 'Nowy widok';

/** Ile projektów i widoków może mieć jedno konto — granica porządku, nie limit produkcyjny. */
export const ICEPANEL_PROJECTS_MAX = 200;
export const ICEPANEL_VIEWS_PER_PROJECT_MAX = 100;

/** Role udostępniania: read =Viewer, edit =Editor; owner jest właścicielem i nie potrzebuje wiersza. */
export const ICEPANEL_PERMISSIONS = ['read', 'edit'];
export const ICEPANEL_MEMBERS_MAX = 32;

/**
 * Model to jeden dokument JSON (elementy + relacje), widok to drugi (układ,
 * przypięte/ukryte elementy, ustawienia płótna). Limity bajtowe pilnują, żeby
 * jedno żądanie nie zjadło pamięci serwera; limity elementów mówią wprost,
 * kiedy model jest już za duży na sensowną pracę.
 */
export const ICEPANEL_MODEL_MAX_BYTES = 4_000_000;
export const ICEPANEL_VIEW_MAX_BYTES = 2_000_000;
export const ICEPANEL_ELEMENTS_MAX = 3_000;
export const ICEPANEL_RELATIONS_MAX = 5_000;

/** Ile wersji modelu/widoku trzyma serwer (starsze są przycinane przy zapisie). */
export const ICEPANEL_REVISIONS_KEEP = 30;
/** Ile logu zmian trzyma projekt — starsze wiersze są przycinane, klient dostaje `reset`. */
export const ICEPANEL_EVENT_LOG_KEEP = 800;

/**
 * Ile bajtów danych może nieść jeden wiersz logu. Powyżej tego sufitu zdarzenie
 * niesie tylko metadane, a okno dociąga dane osobnym żądaniem.
 */
export const ICEPANEL_EVENT_DATA_MAX_BYTES = 256_000;

/** Sufit ciała JSON-a dla tras zapisu (model i widok); nginx ma odpowiednie `location`. */
export const ICEPANEL_JSON_MAX_BYTES = 4_000_000;

/** Synchronizacja jak u Architekta: debounce zapisu + polling zmian + puls obecności. */
export const ICEPANEL_PUSH_DEBOUNCE_MS = 800;
export const ICEPANEL_POLL_MS = 2_500;

/** Rozmiar siatki pomocniczej, do której przyciągają elementy. */
export const ICEPANEL_GRID_SIZES = [10, 20, 25, 50, 100];

/**
 * Poziomy widoku. `landscape` to widok wielu systemów (bez fokusu), `c1`–`c4`
 * to klasyczne poziomy C4, `deployment` i `dynamic` to widoki dodatkowe.
 */
export const ICEPANEL_LEVELS = ['landscape', 'c1', 'c2', 'c3', 'c4', 'deployment', 'dynamic'];

/**
 * Typy elementów modelu. Hierarchia C4 wynika z `ICEPANEL_KIND_TIERS`:
 * 0 = aktor, 1 = system, 2 = kontener, 3 = komponent, 4 = kod.
 * `interface` żyje na poziomie komponentów, `code_interface` na poziomie kodu —
 * ten sam słowo z specyfikacji C4 to w tym modelu dwa typy, bo ich poziom w
 * hierarchii jest różny, a poziom elementu decyduje o nawigacji.
 */
export const ICEPANEL_ELEMENT_KINDS = [
  'person',
  'software_system',
  'external_system',
  'container',
  'container_instance',
  'deployment_node',
  'component',
  'external_component',
  'interface',
  'class',
  'abstract_class',
  'enum',
  'package',
  'module',
  'function',
  'method',
  'code_interface',
];

/** Poziom hierarchii (C4) dla każdego typu elementu. */
export const ICEPANEL_KIND_TIERS = {
  person: 0,
  software_system: 1,
  external_system: 1,
  container: 2,
  container_instance: 2,
  deployment_node: 2,
  component: 3,
  external_component: 3,
  interface: 3,
  class: 4,
  abstract_class: 4,
  enum: 4,
  package: 4,
  module: 4,
  function: 4,
  method: 4,
  code_interface: 4,
};

/**
 * Typy, które mogą grupować elementy tego samego poziomu (pakiet zawiera klasy,
 * moduł funkcje, węzeł wdrożenia kontenery, klasa metody, kontener mieści
 * kontenery — w C4 kontenery bywają zagnieżdżane jak w IcePanel). Dla nich
 * reguła „dziecko o poziom niżej" ustępuje regule „dziecko nie wyżej niż rodzic".
 */
export const ICEPANEL_GROUPING_KINDS = ['package', 'module', 'deployment_node', 'class', 'container'];

/** Typy relacji: od kontekstu (C1) po implementację (C4). */
export const ICEPANEL_RELATION_TYPES = [
  'uses',
  'delivers_data_to',
  'sends_data_to',
  'interacts_with',
  'depends_on',
  'calls',
  'implements',
  'extends',
  'contains',
  'publishes',
  'consumes',
];

/** Tryb wymiany: synchroniczna, asynchroniczna albo bez wymiany (czysta zależność). */
export const ICEPANEL_INTERACTIONS = ['sync', 'async', 'none'];

/** Kierunek relacji: jednokierunkowa albo dwukierunkowa. */
export const ICEPANEL_DIRECTIONS = ['unidirectional', 'bidirectional'];

/**
 * Podstawy geometryczne, z których złożony kształt biblioteki jest rysowany.
 * Żyją w manifeście, bo frontend potrzebuje ich jako WARTOŚCI (lista w select,
 * miniatury), a schematy zod podróżują do przeglądarki tylko jako typy.
 */
export const ARCHITECT_BASE_SHAPES = [
  'rect',
  'roundrect',
  'ellipse',
  'diamond',
  'hexagon',
  'trapez',
  'container',
  'note',
  'label',
  'text',
  'image',
  'cylinder',
  'cloud',
  'actor',
  'package',
  'component',
  'line',
];

/**
 * Kierunki, z których konektor może wychodzić i do których wchodzi: boki
 * (`n/s/e/w`, środek), ich kotwice ćwierciowe (`n1`/`n3` — liczone od lewej
 * dla boków poziomych, od góry dla pionowych), rogi (`nw/ne/se/sw`) i `auto`
 * (trasa sama wybiera bok — rogu ani ćwierci nigdy nie wybiera).
 * Na każdym boku wypada więc pięć punktów styku: róg, ¼, środek, ¾, róg.
 */
export const ARCHITECT_SIDES = [
  'auto',
  'n', 'n1', 'n3',
  'e', 'e1', 'e3',
  's', 's1', 's3',
  'w', 'w1', 'w3',
  'nw', 'ne', 'se', 'sw',
];

/** Rodzaje linii i końcówek konektora. */
export const ARCHITECT_EDGE_STYLES = ['orthogonal', 'straight', 'curve', 'polyline'];
export const ARCHITECT_ARROW_HEADS = ['none', 'arrow', 'open', 'triangle', 'diamond', 'circle', 'inheritance'];

// --- szachalizator -----------------------------------------------------------

export const CHESS_NAME_MAX = 200;
export const CHESS_NICK_MAX = 100;
export const CHESS_NOTE_MAX = 10_000;
export const CHESS_PGN_MAX = 2_000_000;
export const CHESS_JSON_MAX_BYTES = 3_000_000;
export const CHESS_ANALYSIS_STATUS_DEFAULT = 'Nieprzeanalizowana';

/** @param {string} id @returns {(typeof APPS)[number] | null} */
export const appById = (id) => APPS.find((app) => app.id === id) ?? null;
