# TASK-001: Workspace — dokument redakcji wspólnej z czatem

**Complexity:** L

## Business Goal & Scope

Notatnik jest prywatny i jednostkowy. Użytkownik chce **workspace** — okno w stylu Worda,
w którym pisze dokument (tekst z czcionką, wielkością, pogrubieniem, podkreśleniem,
skreśleniem, kolorami, nagłówkami, listami, wyrównaniem oraz obrazami), zaprasza do niego
inne konta i **widzi ich zmiany w kilka sekund**, a cudze zmiany widzą inni. Do każdego
workspace, do którego ktoś jest zaproszony, dołącza **czat**, który można zsunąć i rozsunąć.

**In scope:**
- aplikacja `workspace` w manifeście, rejestrze, ikonie i (przez migrację) na pulpity istniejących kont;
- lista workspace (własne + udostępnione), utworzenie, zmiana tytułu, usunięcie (właściciel);
- edytor blokowy (akapit = blok) z paskiem: czcionka, wielkość (px), B / I / U / skreślenie,
  kolor tekstu, zakreślenie, nagłówek (Tytuł/Nagłówek/Podtytuł/Zwykły), listy, wyrównanie, wstaw obraz;
- synchronizacja bez gniazd: wpisywane zmiany lecą na serwer po 500 ms wstrzymania pisania,
  okna pobierają log zmian co 2 s (`?since=<seq>`) — czyli maksymalnie ~2,5 s do zobaczenia cudzej zmiany;
- zapraszanie kont (`read` / `edit`), cofanie zaproszenia (właściciel);
- panel czatu workspace (te same rozmowy i wiadomości co aplikacja Czaty), widoczny tylko gdy
  workspace ma zaproszone inne konto, ze zsuwaniem/rozsuwaniem;
- obrazy: zmniejszanie w przeglądarce **tą samą** ścieżką co w czacie (wspólny moduł
  `frontend/src/shared/pictures.ts`), wysyłka surowych bajtów, serwowanie tylko członkom,
  usuwanie bajtów razem z blokiem/workspaceem;
- serwowa sanitizacja HTML bloków (biała lista tagów i stylów) — brak możliwości XSS z zapisu.

**Out of scope:**
- scalanie na poziomie znaków (CRDT/OT). **Blok jest jednostką współdzielenia:** dwie osoby
  piszące w tym samym akapicie → wygrywa ostatni zapis, dokument pozostaje spójny;
- kursorzy i zaznaczenia innych osób, awatar „kto teraz pisze”;
- historia wersji, kosz, eksport (PDF/DOCX), szablony, numeracja stron, drukowanie;
- przeciąganie bloków (kolejność zmienia Enter / Backspace / usuwanie bloku);
- wiadomości głosowe, reakcje, edycja cudzych wiadomości czatu (rządzi tam 5 minut jak zawsze).

## Allowed Files & Modules

- Moduły: `shared` (manifest, schematy), `backend/domain`, `backend/repos`, `backend/http/routes`,
  `backend/db/migrations`, `frontend/apps/workspace` (nowy), `frontend/shared` (przeniesione zdjęcia),
  `frontend/api`, `frontend/shell` (rejestr + ikona), `deploy/nginx`.
- Pliki (strictly enforced):
  - `shared/manifest.js`, `shared/schemas.js`
  - `backend/src/db/migrations/019_workspace.sql`
  - `backend/src/domain/workspaceHtml.js`
  - `backend/src/repos/workspaces.js`, `backend/src/repos/workspaceImages.js`
  - `backend/src/http/routes/workspaces.js`
  - `backend/src/app.js`, `backend/src/cli/users.js`
  - `backend/test/helpers.js` (jedna opcja `maxWorkspaceImageBytes`),
    `backend/test/db.test.js` (lista migracji + próba migracji 019),
    `backend/test/workspaces.api.test.js`, `backend/test/workspaceDoc.api.test.js`,
    `backend/test/workspaceHtml.test.js`
  - `frontend/src/apps/workspace/**` (nowy katalog)
  - `frontend/src/shared/pictures.ts`, `frontend/src/shared/pictures.test.ts` (przeniesione
    z `frontend/src/apps/chat/`)
  - `frontend/src/apps/chat/ChatApp.tsx`, `frontend/src/apps/chat/ChatApp.test.tsx`
    (tylko importy/stałe po przenosinach zdjęć)
  - `frontend/src/api/types.ts`, `frontend/src/shell/registry.tsx`, `frontend/src/shell/icons.tsx`
  - `deploy/nginx/note.wincyj.pl.conf`, `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`

## Acceptance Criteria

- [x] **AC-1** — `POST /api/workspaces` tworzy workspace należący do wołającego, z jednym pustym
      blokiem tekstu, i zwraca pełny dokument; `GET /api/workspaces` zwraca go z `role: "owner"`.
- [x] **AC-2** — Workspace jest **niewidoczny** dla kogoś, kto nie jest członkiem: `GET`, `PATCH`,
      `DELETE`, `/changes`, `/blocks`, `/images` dają 404 `not_found` (nie 403), a cudzy obraz
      w `GET /api/workspace-images/:id` też daje 404.
- [x] **AC-3** — `PUT /api/workspaces/:id/members { user_id, permission }` daje zaproszonemu
      wgląd (`role: "read"` albo `"edit"` w `GET /api/workspaces`); ponowne PUT ze zmianą
      uprawnienia zmienia rolę, `permission: null` zabiera dostęp (potem znowu 404).
- [x] **AC-4** — Konto z `permission: "read"` może czytać dokument, a `POST/PATCH/DELETE`
      bloku i `POST /images` daje mu 403 `not_editable`; konto z `edit` przechodzi te same operacje.
- [x] **AC-5** — `PATCH /api/workspaces/:id` (tytuł), `PUT .../members` i `DELETE` są tylko dla
      właściciela: `edit` dostaje 403 `not_owner`.
- [x] **AC-6** — Zaproszenie pierwszego konta tworzy rozmowę grupową z tytułem workspace i
      zwraca `conversation_id`; zaproszenie drugiego dopisuje je do **tej samej** rozmowy; obaj
      mogą pisać w tej rozmowie (`POST /api/chat/conversations/:id/messages` → 201).
- [x] **AC-7** — Zmiana bloku (`PATCH /api/workspaces/:id/blocks`) podnosi `version` bloku i
      zapisuje zwrócony HTML; drugi członek na `GET .../changes?since=<watermark>` dostaje
      zdarzenie `block` z nowym HTML-em i nowy `watermark`.
- [x] **AC-8** — Nowy blok, usunięty blok (`block_removed` z `block_id`) i zmiana tytułu
      (`title`) też trafiają do logu zmian; `since` spoza zachowanego zakresu logu daje
      `reset: true` (okno ma prawo pobrać dokument od nowa).
- [x] **AC-9** — Sanitizer bloku: usuwa `<script>`, `<iframe>`, `onerror=`/`onclick=`, `<style>`,
      `href="javascript:…"`, `<img>`; zostawia `b, strong, i, em, u, s, strike, sub, sup, code,
      br, a[href], ul, ol, li, h1..h3, blockquote, span/p/div` z stylami `font-family, font-size,
      color, background-color, text-align, font-weight, font-style, text-decoration, line-height`.
- [x] **AC-10** — `POST /api/workspaces/:id/images?name=` zapisuje bajty na dysku i zwraca
      `url` postaci `/api/workspace-images/<id>?v=<created_at>`; `GET` tego adresu oddaje bajty
      członkom (200 + `Content-Type`), a nie-członkowi 404; rozmiar ponad limit → 413
      `file_too_large`; plik nieobrazek → 415 `not_an_image`.
- [x] **AC-11** — Blok `image` tworzy się z `attachment_id` (HTML buduje serwer), serwer odmawia
      wpięcia cudzego/neswojego obrazu, a usunięcie bloku albo workspace kasuje wiersz **i bajty**.
- [x] **AC-12** — Migracja `019_workspace.sql` daje każdemu kontu z ikonami jedną ikonę
      „Workspace" i po jednym slocie w doku i launcherze (jednym razem, bez duplikatów).
- [x] **AC-13** — Okno workspace pokazuje listę workspace i dokument; pasek narzędzi wysyła
      właściwe polecenia edycji (asercje na wywołaniach `bold`, `italic`, `underline`,
      `strikeThrough`, `fontName`, `fontSize`, `justify*`, `formatBlock`, `insertOrderedList`,
      `insertUnorderedList`) i pola wyboru czcionki/wielkości pokazują wartości z bloku.
- [x] **AC-14** — Panel czatu **nie ma**, gdy workspace nie ma zaproszonych kont; jest, gdy ma
      choć jedno; przycisk „Czat" zsuwa/rozsuwa go (`aria-expanded` + `data-open`).
- [x] **AC-15** — Zdarzenia z serwera zmieniają dokument w sklepie: HTML bloku zostaje
      zastąpiony, nowy blok wchodzi na swoje miejsce, usunięty znika — a blok, w którym właśnie
      piszę (mam fokus i własne niezapisane zmiany), **nie zostaje ruszony**.
- [x] **AC-16** — Wybranie obrazu do dokumentu przepuszcza go przez wspólną ścieżkę zmniejszania
      (te same stałe `PICTURE_*`, których używa czat), wysyła zmniejszone bajty i wstawia blok
      `image` z zwróconego `url`; plik ponad limit nie jest wysyłany w ogóle.
- [x] **AC-17** — Całe `/api/workspaces*` i `/api/workspace-images/:id` bez sesji dają 401.
- [x] **AC-18** — Na telefonie (≤ 860 px) dokument i czat są **osobnymi zakładkami**, a nie dwoma
      panami obok siebie: pasek `Dokument | Czat | Dokumenty`, klik przełącza cały widok
      (`data-view="document|chat"`), a wątek nie zasłania tego, na czym się pracuje. Dokument bez
      zaproszonych nie ma paska w ogóle.
- [x] **AC-19** — Wiadomość napisana, kiedy człowiek jest na dokumencie, **zapala licznik na zakładce
      „Czat"** (i kropkę przy przycisku na szerokim oknie); wejście w czat go zeruje. Wiersze swoje i
      usunięte nie zapalają; to, co już czekało przy otwarciu dokumentu, też nie.
- [x] **AC-20** — Adres wklejony do akapitu **staje się linkiem**: czysty tekst (`text/plain`) i adres
      w środku cudzego HTML-a dostają `<a href>`; `www.to.pl/x` jedzie jako `https://www.to.pl/x`,
      kropka zdania zostaje po adresem, w linku nie ma drugiego linku, a `javascript:` nie jest
      linkiem.
- [x] **AC-21** — Klik w link w akapicie otwiera adres w **nowej karcie** (`_blank`,
      `noopener,noreferrer`) — ale nie wtedy, kiedy kursor stoi w tym akapicie: tam klik ma przesunąć
      kursor. Ctrl/Cmd otwiera zawsze.

## Risks & Dependencies

- **Konkurencja w tym samym bloku** — brak OT. Rozwiązanie: blok = jednostka współdzielenia,
  okno nie nadpisuje bloku, w którym właśnie piszę; dokument nigdy nie jest częściowo nadpisany.
  Ryzyko: utrata wpisu w tym samym akapicie w tych samych sekundach. Zapisane w README i
  w „Znane ograniczenia".
- **Zapisany HTML = XSS.** Zależy od białej listy po stronie serwera (`sanitize-html`,
  nowa zależność backendu) plus przejrzenie wklejanego HTML w przeglądarce przed wejściem do
  edytora. `img` jest budowany wyłącznie przez serwer.
- **nginx a surowe wysyłki obrazów** — bez własnego `location` z `client_max_body_size` kadr z
  telefonu wróci jako 413 stroną nginx (patrz „Na serwerze: pliki a nginx"). Dodane w conf.
- **Migracja 019 na produkcji** — ALTER/CREATE + wstawianie ikon: przećwiczyć na kopii bazy
  produkcyjnej przed wejściem (procedura jak dla 006/015).
- **Odpytywanie** — jedno otwarte okno to ~0,5 żądania/s; log zmian jest przycinany
  (`WORKSPACE_EVENT_LOG_KEEP`), więc okno może dostać `reset: true` i musi pobrać dokument.

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Happy | utworzenie workspace | `POST /api/workspaces {title:"Plan"}` | 201, `title:"Plan"`, `role:"owner"`, jeden blok `text` z pustym HTML |
| Happy | zaproszenie i czat | `PUT .../members {user_id: ala, permission:"edit"}` | `workspace.conversation_id` nie-null, `members` zawiera alę; Ala widzi workspace z `role:"edit"` |
| Happy | ta sama rozmowa | drugie zaproszenie (bob) | ten sam `conversation_id`; bob może napisać wiadomość (201) |
| Happy | zapis bloku | `PATCH .../blocks {items:[{id, html:"<b>nowe</b>"}]}` | blok z `version+1` i `html:"<b>nowe</b>"` |
| Happy | czyjś zapis dociera | drugi członek `GET .../changes?since=<watermark>` | zdarzenie `block` z `html:"<b>nowe</b>"`, `watermark` > poprzedni |
| Edge | cudzy workspace | `GET /api/workspaces/<cudzy>` | 404 `not_found` |
| Edge | edycja przez „read" | `PATCH .../blocks` jako `read` | 403 `not_editable` |
| Edge | nie-właściciel zaprasza | `PUT .../members` jako `edit` | 403 `not_owner` |
| Edge | usunięcie dostępu | `PUT .../members {permission:null}` | potem `GET /api/workspaces/<id>` → 404 |
| Edge | sanitizer (testy domenowe) | `<p>a<script>x</script><b onerror="y">c</b><img src="/x"><a href="javascript:1">d</a></p>` | `<p>ac</p>`-shape: bez script/onerror/img/javascript, tekst zachowany |
| Edge | sanitizer zostawia formaty | `<span style="font-family:Georgia;font-size:20px;color:#fff"><u>s</u><s>k</s></span>` | atrybuty stylu zachowane, tagi zachowane |
| Edge | log zmian przycięty | `GET .../changes?since=0` po przekroczeniu `WORKSPACE_EVENT_LOG_KEEP` | `{reset:true}` |
| Happy | obraz | `POST .../images?name=kot.png` (bajty PNG) | 201, `url` z `/api/workspace-images/`, `GET url` → 200 `image/png` |
| Edge | obraz od nie-członka | `GET /api/workspace-images/<id>` przez trzecie konto | 404 |
| Edge | obraz za duży | `POST .../images` z ciałem > limitu | 413 `file_too_large` |
| Edge | nie obraz | `POST .../images?name=awto.exe` | 415 `not_an_image` |
| Edge | cudzy obraz w bloku | `POST .../blocks {kind:"image", attachment_id: <z innego workspace>}` | 400 `invalid_attachment` |
| Edge | brak sesji | `GET /api/workspaces` anonimowo | 401 `unauthorized` |
| Happy | migracja | baza z jednym kontem i ikonami → `openDb` | jedna ikona „Workspace", po jednym slocie w `dock` i `launcher` |
| Frontend | pasek narzędzi | klik „Skreślenie" | `document.execCommand('strikeThrough')` wywołane |
| Frontend | nie rugujemy piszącego | zdarzenie `block` dla bloku bez fokusa i dla bloku z fokusem i zmianami | HTML zastąpiony tylko w bloku bez fokusa |
| Frontend | czat | workspace z `member_count > 1` | panel czatu obecny; „Czat" przełącza `aria-expanded` |
| Frontend | zdjęcie do dokumentu | plik 3024×4032 | wywołane `shrinkPicture` (canvas 1600 px), wysłane zmniejszone bajty, wstawiony blok `image` |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | utworzenie workspace + pusty blok | `backend/test/workspaces.api.test.js` › „creates a document that starts with one empty paragraph", „names an untitled document instead of leaving a window with no name” |
| AC-2 | izolacja 404 (dokument, log, bloki, obrazy) | `workspaces.api.test.js` › „answers 404 for every route of a document that was not shared", „404s a document id that never existed, in the same shape”; `workspaceDoc.api.test.js` › „has no picture at all for somebody outside the document” |
| AC-3 | zaproszenie / zmiana roli / cofnięcie | `workspaces.api.test.js` › „gives an invited account the document with the role it was granted", „changes the role on a second grant and takes the document away on null” |
| AC-4 | read nie edytuje, edit edytuje | `workspaceDoc.api.test.js` › „lets a read-only account read everything and write nothing", „lets an edit account write, and its own name is on the paragraph” |
| AC-5 | tytuł, członkowie, usunięcie — tylko właściciel | `workspaces.api.test.js` › „keeps sharing, renaming and deleting to the owner", „renames the document, owner only…", „will not invite the owner, a stranger, or nobody at all” |
| AC-6 | rozmowa zakładana przy zaproszeniu | `workspaces.api.test.js` › „opens a group conversation with the document title on the first invitation", „grows the same conversation for the next person, and they can write in it", „follows a rename into the conversation…", „takes a revoked person out of the conversation as well” |
| AC-7 | zapis bloku → zdarzenie dla drugiego | `workspaceDoc.api.test.js` › „saves the text of a paragraph and bumps its version", „tells the second window what the first one wrote, with a cursor to send back” |
| AC-8 | zdarzenia bloków/tytułu + `reset` | `workspaceDoc.api.test.js` › „carries a new paragraph, a removed one and a new title to the other window", „reports the invitation, so the other window can show the chat", „asks for a fresh read when the cursor is older than the kept log", „tells a window with no cursor at all to read the document” |
| AC-9 | sanitizer HTML | `backend/test/workspaceHtml.test.js` (14 prób: czego nie wolno / co wolno), `workspaceDoc.api.test.js` › „stores the sanitized form…", „refuses a paragraph shape nobody offered”; frontend `richText.test.ts` › „pastedBlocks — co zostaje z cudzej strony” |
| AC-10 | upload/serwowanie/limity obrazów | `workspaceDoc.api.test.js` › „stores a picture, hands back its address, and shows it to the members", „refuses a file that is not a picture, an empty one, and one that is too big”, „has no picture at all for somebody outside the document” |
| AC-11 | blok obrazu, obce załączniki, kasowanie bajtów | `workspaceDoc.api.test.js` › „makes a paragraph out of a picture, with the address the server wrote", „will not hand the same picture to a second paragraph, a foreign one or a stranger upload", „deletes the bytes with the paragraph, and with the document", „has no text to correct in a paragraph that is a picture” |
| AC-12 | migracja: ikona i sloty | `backend/test/db.test.js` › „migracja 019 — Workspace na pulpity założone wcześniej” (ikona, sloty w doku i launcherze, bez duplikatów) + lista migracji i kolumny nowych tabel |
| AC-13 | pasek narzędzi edytora | `frontend/src/apps/workspace/WorkspaceApp.test.tsx` › „pasek narzędzi” (9 prób: B/I/U/S, kolor tekstu, czcionka, wielkość, układ akapitu, wyrównanie, stan zapisu, dokument tylko do czytania) + `richText.test.ts` › „polecenia paska narzędzi” |
| AC-14 | czat tylko przy zaproszonych + zsuvanie | `WorkspaceApp.test.tsx` › „czat dokumentu” (brak panelu bez zaproszonych, panel przy zaproszonym, `aria-expanded` w obie strony, rozsuwa się po zaproszeniu); `workspaceStore.test.ts` › „ludzie i czat”, „rolls the chat out only when the document has a conversation” |
| AC-15 | stosowanie zdarzeń bez rugowania piszącego | `documentModel.test.ts` › „stosowanie logu zmian” + „która wersja akapitu trafia na ekran”; `workspaceStore.test.ts` › „odpytywanie logu zmian” (9 prób); `WorkspaceApp.test.tsx` › „zmiany innych osób” (4 próby na prawdziwym DOM)” |
| AC-16 | zdjęcie przez wspólną ścieżkę zmniejszania | `WorkspaceApp.test.tsx` › „shrinks a chosen picture and puts it in a paragraph of its own", „uploads pictures that come out of the clipboard”, „takes a picture out of the document with its paragraph”; `workspaceStore.test.ts` › „obraz w treści”; ta sama ścieżka co `WorkspaceChat.test.tsx` |
| AC-17 | 401 bez sesji | `workspaces.api.test.js` › „refuses everything without a session” |
| AC-18 | dokument i czat jako zakładki na telefonie | `WorkspaceApp.test.tsx` › „telefon: dokument i czat na osobnych zakładkach” (zakładki zamiast nakładki, przełączanie w obie strony, braki paska przy dokumencie prywatnym, reset przy otwarciu innego dokumentu, lista dostępna z rozmowy) |
| AC-19 | licznik na zakładce „Czat” | `WorkspaceChat.test.tsx` › „lights the document tab when somebody writes while the thread is off screen”, „counts the first line of a conversation that was empty until now”, „stays dark for a line the person wrote themselves and for a deletion”, „says nothing when the thread is on screen while the news arrive”; `WorkspaceApp.test.tsx` › „lights the chat tab when a line arrives during work on the document”, „lights the „Czat" button when a line arrives while the panel is rolled up” |
| AC-20 | wklejony adres jest linkiem | `frontend/src/shared/links.test.ts` (12 prób, w tym „does not repeat the words when a www. turns out not to be a page”); `richText.test.ts` › „plainToHtml — sam tekst ze schowka” (4 próby o linkach), „linki we wklejanym HTML-u” (5 prób) |
| AC-21 | klik w link otwiera nową kartę | `WorkspaceApp.test.tsx` › „klik w link” (na zimno, w edytowanym akapicie, Ctrl+klik, klik obok linku) + próba w Chromium na `https://note.wincyj.pl` (PROJECT_STATE, „Wdrożone 2026-12-04 (dokument: zakładki…)”) |

## Implementation Hints

- **Blok = akapit.** Tabela `workspace_blocks` (`kind text|image`, `html`, `attachment_id`,
  `position REAL`, `version`). Kolejność przez ułamkowe pozycje; pozycję liczy **serwer**
  (`after`), a przy braku dziury numeruje cały dokument (`log_floor`-owy brak — rebalance).
- **Log zmian** (`workspace_events`, `seq AUTOINCREMENT`, `payload JSON`) — okno pyta
  `?since=<seq>` i dostaje.events z gotowym payloadem bloku, więc nie musi nic dopraszać.
  Przycinanie: trzymamy `WORKSPACE_EVENT_LOG_KEEP` ostatnich, `workspaces.log_floor` mówi,
  co już wylądowało (poniżej → `reset: true`).
- **Sanitizer:** `domain/workspaceHtml.js` na `sanitize-html` (biała lista tagów, atrybutów,
  właściwości CSS, schematów; `img` odrzucony — obrazy mają własną tabelę i własny adres).
- **Obrazy:** identyczna ścieżka jak załączniki czatu — surowe bajty strumieniowane na dysk
  (`data/files/workspaces/<workspace id>/`), `imageMime()` decyduje o formacie, limit
  `WORKSPACE_IMAGE_MAX_MB`, adres z `?v=` dla cache. Nieużyte (nie wpięte w blok) sprząta
  `npm run cli -- prune` tak jak w czacie.
- **Frontend:** `WorkspaceApp.tsx` (lista + edytor + panel czatu), `workspaceStore.ts` (zustand,
  bez timerów — zegarki żyją w komponencie), `documentModel.ts` (czyste funkcje: stosowanie
  zdarzeń, decyzja „nie ruszaj bloku piszącego", grupowanie list), `richText.ts` (polecenia
  edycji + rozbijanie/łączanie bloków + zmywanie wklejanego HTML). `contenteditable`
  **bez dzieci w React** — `innerHTML` ustawiany imperatywnie, żeby React nie zgubił kursora.
- **Wspólne zdjęcia:** `frontend/src/apps/chat/pictures.ts` → `frontend/src/shared/pictures.ts`,
  stałe `CHAT_PICTURE_*` → `PICTURE_*` (jedna ścieżka zmniejszania dla czatu, tłumacza i dokumentu).
- `deploy/nginx/note.wincyj.pl.conf`: własne `location` dla `POST /api/workspaces/<id>/images`
  z `client_max_body_size` hojniejszym niż limit aplikacji i `proxy_request_buffering off`.

## Co wyszło inaczej niż w liście poleceń (odnotowane, nie przemilczane)

- **AC-13 — pasek nie używa `fontName`, `fontSize`, `formatBlock`, `justify*`,
  `insertOrderedList`, `insertUnorderedList`.** Zostały tylko `bold`, `italic`, `underline`,
  `strikeThrough`, `foreColor`/`hiliteColor` (czyli to, co przeglądarka robi na zaznaczeniu i co
  sanitizer przyjmuje). Czcionka i wielkość są zapisywane jako `<span style="font-family…">` /
  `font-size`, a **układ akapitu, listy i wyrównanie w ogóle nie są HTML-em** — są kolumnami
  `style` i `align` bloku, bo inaczej `formatBlock`/`insertList` przebudowywałyby strukturę
  dokumentu, którego jednostką jest akapit (AC-7 liczy wersje bloku, nie drzewo). Nagłówek to
  `div` z klasą, nie `<h2>`: dzięki temu zmiana kształtu nie kosztuje utraty zdania ani kursora.
  Testy sprawdzają markup, który faktycznie powstaje, oraz kształt zapisany w sklepie.
- **AC-14 — atrybut stanu panelu to `data-chat="open|closed"` na korzeniu okna, nie `data-open`.**
  Nazwa wyszła z tego, że ten sam atrybut steruje trzema kolumnami w arkuszu; `aria-expanded` na
  przycisku „Czat” jest dokładnie tak, jak wymaga kryterium.
- **AC-9 — sanitizer nie przepuszcza `ul, ol, li, h1..h3, blockquote, p, div`.** Kształt akapitu
  mieszka w kolumnach, więc tagi blokowe w HTML-u byłyby drugą, sprzeczną wersją tej samej
  informacji. Wklejony HTML jest **rozbierany na akapity** w przeglądarce (`pastedBlocks`):
  `<ul><li>a</li><li>b</li></ul>` → dwa bloki `bullet`, `<h1>Tytuł</h1>` → blok `h1`. Bezpieczeństwo
  z kryterium (brak `script`, `iframe`, handlerów, `<style>`, `javascript:` i `<img>`) jest
  zachowane 1:1 — po obu stronach, serwera i edytora.
- **Poza listą plików: `backend/package.json` i `package-lock.json`** — jeden wpis `sanitize-html`
  (instalacja zależności wymuszona przez AC-9; bez niego biała lista filtrów nie istnieje). Nic więcej
  poza konfiguracją zależności nie zostało ruszone.

### Poprawka z tego samego dnia (dokument i czat jako zakładki, adresy jako linki)

Polecenie po pierwszym wdrożeniu: „na telefonie panel rozmowy osłania dokument — mają być osobne
zakładki; jeśli ktoś napisze, gdy pracuję na dokumencie, zakładka ma się podświetlić; wklejane linki
mają być linkami".

- **AC-18 nie mówi, jak widełki mają być zrobione** — wyszło `data-view="document|chat"` na korzeniu
  plus **atrybut `hidden`** na tym widoku, którego nie ma (`hidden` zamiast osobnej klasy, żeby
  test w jsdom widział to samo, co przeglądarka, a arkusz nie musiał dublować reguły). Wątek zostaje
  w drzewie także zjechany — inaczej nie zdąży zapytać o nową wiadomość i nie ma czego zapalać.
  Koszt: jedno odpytanie rozmowy co 3 s na otwarte okno dokumentu z zaproszonymi (dokument sam w
  sobie pyta co 2 s).
- **Pasek zakładek ma trzeci przycisk, „Dokumenty"** — ze środka rozmowy nadal trzeba umieć wziąć
  inny dokument. Nagłówkowy przycisk listy schodzi, kiedy są zakładki, żeby nie było dwóch takich
  samych obok siebie.
- **AC-20 wykorzystał regułę, która już była, ale w czacie** — `apps/chat/links.ts` →
  `frontend/src/shared/links.ts` (razem z testami). Adres w dokumencie i adres w wiadomości dzielą
  teraz jedną interpretację: to samo widać i to samo się otwiera.
- **Po drodze dwa prawdziwe błądy w tej przenoszonej regule** (były na produkcji od 2026-12-02):
  1. `splitLinks` dla kandydata na adres, którym okazuje się nie być (`www.b.pl!`, `www.x`),
     **wyrzucał ten sam tekst dwa razy obok siebie** — wiadomość „to strona www.b.pl!" rysowała się
     podwojona. Teraz fragment idzie do tekstu, a skan rusza za niego.
  2. `isAddress` dla nagiego `www.` wymagał dwóch znaków bez kropki po `www.`, więc **krótkie
     domeny (`www.b.pl`) nie były linkami wcale**. Reguła teraz: host i sufiks po `www.`.
  3. Do tego licznik nieprzeczytanych opierał się na `seen = 0`, a rozmowa, która była pusta,
     ma 0 jako „najnowszą" — pierwsza wiadomość nie zapalała światła. Bazeline to teraz
     „thread narysowany choć raz" (`-1`).
