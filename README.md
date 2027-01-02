# note

Pulpit w przeglądarce — i wersja na telefon (jedna aplikacja na ekranie, bez żadnej belki, która
zabierałaby jej miejsce):
okna, dock, launcher, kalkulator, notatnik z zakładkami, karteczki,
**workspace** — dokument pisany razem z innymi kontami, w stylu Worda (czcionka, wielkość,
pogrubienie, podkreślenie, skreślenie, kolory, nagłówki, listy, wyrównanie, obrazy), z czatem
dołączonym do zaproszonych osób —
pliki (drag & drop do zasobów, współdzielonych z innymi kontami), czaty — rozmowy z innymi
kontami, ze zmianą wiadomości przez 5 minut, ze zdjęciami i emotikonkami — tłumacz
z odczytywaniem zdjęć (przepisze paragon i od razu przetłumaczy), **NOTE Architect** —
edytor diagramów architektury systemów IT z biblioteką 151 elementów, konektorami, warstwami,
szablonami i udostępnianiem projektów innym kontom — oraz **NOTE IcePanel** — środowisko do
modelowania architektury C4: jeden model systemu (elementy, relacje, hierarchia) oglądany z
poziomów kontekst → kontenery → komponenty → kod, z nawigacją w obie strony, udostępnianiem
i dokumentacją.
Konta z własną przestrzenią: każdy widzi tylko swoje notatki, karteczki, pliki i układ pulpitu.
Backend Node + SQLite w pliku, jeden proces, jeden port.

## Jak to działa

```
przeglądarka
   └── nginx (note.wincyj.pl, HTTPS) ───────┐
          backend (Express, 127.0.0.1:8120) │
              ├── /api/auth/* → sesja       │
              ├── /api/*      → repos → SQLite  data/note.db  (plik w folderze aplikacji)
              ├── /api/chat/* → rozmowy, wiadomości i zdjęcia (API ankiety, bez gniazd)
              ├── /api/workspaces/* → dokument + log zmian (też bez gniazd), obrazy na dysk
              │                        data/files/workspaces/<dokument>/<uuid>
              ├── /api/architect/* → projekty diagramów + log zmian (bez gniazd)
              ├── /api/files/*→ strumień na dysk  data/files/<zasób>/<uuid>
              ├── /api/translator/* → dalej do serwisu z modelami (patrz „Tłumacz")
              └── /           → frontend/dist  ┘
```

Każde zapytanie o dane niesie `user_id` wyniku sesji (ciasteczko `note_session`, HttpOnly,
SameSite=Lax). Repository filterują po nim w każdym zleceniu — cudzy identyfikator daje 404,
nie 403, więc API nie potwierdza, że coś czyjegoś istnieje.

```
shared/      manifest (APPS, kolory) + schematy zod — jedno źródło kontraktu
backend/     Express + better-sqlite3; src/db/migrations/*.sql, src/repos, src/http
frontend/    React + Vite; src/shell (pulpit, okna, dock, launcher), src/apps/<apka>
deploy/      systemd + nginx + podstawowy install
```

Akcje wiersza — „Popraw", „Usuń", „Udostępnij" — chowają się pod **trzema kropkami** po prawej stronie
wiersza: wspólny `frontend/src/shared/RowMenu.tsx`, więc w pliku, karteczce, wiadomości i zasobie gest
jest ten sam. Na wierzchu zostaje tworzenie („Nowa notatka", „Dodaj zasób", „Nowy czat") i kolory
karteczek, czyli to, co wybiera się często. Tymi samymi kropkami chowa się to, co nie jest potrzebne
przy każdej czynności — pasek formatowania dokumentu na telefonie i ustawienia Tłumacza (poniżej).

## Kształt okna

Każde okno **da się zmienić przeciągnięciem dolnego prawego rogu**. Uchwyt mieszka w ramce
(`shell/WindowFrame.tsx`), nie w aplikacjach — dlatego dostają go wszystkie okna naraz, od
tłumacza i czatu po jedenaście gier i foldery, a aplikacje nadal nic nie wiedzą o współrzędnych.

- **granic pilnuje `windowStore`**: minimum 280×180, maksimum = ekran minus położenie okna, więc
  róg, za który ciągniemy, nigdy nie ucieka za krawędź ekranu (byłby jedyną drogą powrotną);
- **okno z manifestu mieści się tam, gdzie je otwarto** — notatnik chce 960×640, ale na mniejszym
  ekranie dostaje tyle, ile jest, zamiast zwisać pod dołem (dawny `max-width`/`max-height` w CSS-a
  zostały skreślone: ograniczały mocniej niż sklep i uchwyt rozjeżdżałby się z kursorem);
- **róg jest trójkątny** (`clip-path` tnie też trafienia), więc nie podjada przycisków aplikacji
  siedzących nisko po prawej — w czacie „Wyślij" klika się jak przedtem;
- **klik to nie przeciągnięcie** (próg 4 px), a przy oknie na cały ekran uchwytu nie ma;
- gry zmieniają kształt razem z oknem, bo plansze są liczone od pojemnika (`container-type: size`
  w `apps/games/gameShell.module.css`), nie od sztywnych pikseli.

Geometria jest nietrwała — okna żyją do zamknięcia karty; to, co warte zapamiętania (zakładki
notatnika, pozycje ikon, para języków tłumacza), trzymają same aplikacje.

## Telefon

Poniżej 760 px (`shell/viewport.ts`) to samo środowisko układa się inaczej, bez drugiego
rozkładu kodu:

- **ikony w kolejności czytania** — zapisane pozycje opisują pulpit kilka razy szerszy niż telefon,
  więc na telefonie są przepływowe (te same ikony, ten sam porządek, przeciąganie wyłączone,
  jedno tapnięcie otwiera);
- **aplikacja na cały ekran** — na wierzchu jest tylko ta otwarta, pozostałe czekają w tle i wracają
  tapnięciem w swoją ikonę; w nagłówku zamiast trzech kółek: „Wróć do pulpitu" i „Zamknij";
- **żadnej belki, która nie jest aplikacją** — launchera po lewej nie ma w ogóle, paska na dole też
  nie ma (zabierał ~60 px ekranu, a wszystko, co dawał, jest gdzie indziej: wyjście z aplikacji to
  strzałka w jej własnym nagłówku, wejście do niej — ikona na pulpicie albo „Wszystkie aplikacje"
  pod ikonami), a **górny pasek znika, kiedy jesteś w aplikacji** (`shell/chrome.ts`): zostaje na
  pulpicie, razem z nazwą konta i „Wyloguj";
- **pulpit ma wiersz działań** („Nowa notatka", „Nowa karteczka", „Nowy folder", „Wszystkie
  aplikacje"), bo prawy przycisk myszy na telefonie nie istnieje;
- wysokość liczona w `dvh` (pasek adresu przeglądarki), `viewport-fit=cover` + `env(safe-area-inset-*)`,
  pola tekstu 16 px (inaczej Safari przybliża przy pisaniu), cele dotyku ≥ 40 px, a tam, gdzie
  coś pojawiało się po najechaniu — widać to stale przy `hover: none`.

## Zależności idą w jednym kierunku: `http → repos → domain`, `shell → registry → apps → shared`.
Aplikacje nie importują shella, shell nie importuje aplikacji (tylko rejestr).

## Uruchomienie lokalne

```bash
npm install
npm run build                  # frontend → frontend/dist
npm start --workspace backend  # http://127.0.0.1:8120  (DB: data/note.db)
```

Tryb deweloperski z przeładowaniem: `npm run dev` (backend 8120, Vite 5173 z proxy `/api`).

## Testy

```bash
npm test                  # backend (285) + frontend (1023)
npm run lint              # tsc --noEmit dla frontendu
```

Backend testuje się na prawdziwym SQLite (pamięciowym), bez mocków. Frontend testuje zachowanie
przez role/etykiety, więc zmiana CSS albo markupu nie przewraca testów.

## API

| Metoda | Ścieżka | Co robi |
|---|---|---|
| POST | `/api/auth/register` | nowe konto: login + hasło wpisane dwa razy; od razu loguje |
| POST | `/api/auth/login` | logowanie (jedno hasło), `remember: true` = sesja na 10 dni |
| POST | `/api/auth/logout` | wyloguj (zawsze 204) |
| GET | `/api/auth/me` | kto jest zalogowany (401 dla anonimowego) |
| GET | `/api/notes?q=&sort=&limit=&offset=` | szukaj słów kluczowych, sortuj po dacie/tytule |
| POST/PATCH/DELETE | `/api/notes[/:id]` | zapis notatki (nadpisuje bieżącą wersję — historii nie ma) |
| GET/PUT | `/api/session/notepad` | otwarte zakładki i aktywna notatka |
| GET/POST/PATCH/DELETE | `/api/stickies[/:id]` | karteczki, `?pinned=true`, `q`, `sort` |
| GET/POST/PATCH/DELETE | `/api/desktop/items[/:id]` | ikony i foldery wraz z pozycjami w siatce |
| GET/PUT | `/api/desktop/favorites` | co stoi w doku i w launcherze |
| GET | `/api/chat/people` | do kogo można napisać |
| GET | `/api/chat/unread` | ile czeka we wszystkich rozmowach (znak na ikonie) |
| GET/POST | `/api/chat/conversations` | moje rozmowy / otwarcie rozmowy 1:1 z `{ user_id }` |
| POST | `/api/chat/conversations/group` | `{ title?, member_ids[] }` — rozmowa z kilkoma osobami |
| GET | `/api/chat/conversations/:id` | rozmowa razem z listą członków |
| POST | `/api/chat/conversations/:id/members` | `{ user_id }` — dopisanie osoby do grupy |
| POST | `/api/chat/conversations/:id/hide` | zamknięcie rozmowy **u siebie** (u rozmówcy zostaje wszystko; wraca sama) |
| GET | `/api/chat/conversations/:id/messages?since=` | wiadomości (od najstarszej; `since` = wszystko, co zmieniło się od tamtej chwili: nowe, poprawione, usunięte) |
| POST | `/api/chat/conversations/:id/attachments` | wrzucenie zdjęcia do rozmowy — ciało to surowe bajty, nazwa w `?name=` |
| GET | `/api/chat/attachments/:id?v=` | pobranie zdjęcia (tylko dla osób z rozmowy); `v` to moment wrzucenia — adres nie może dwóch zdjęć znaczyć |
| POST | `/api/chat/conversations/:id/messages` | `{ body, attachment_ids? }` — zapisanie wiadomości (tekst, zdjęcia albo jedno i drugie) |
| PATCH/DELETE | `/api/chat/messages/:id` | zmiana (tylko 5 minut) / usunięcie własnej wiadomości |
| GET/POST | `/api/workspaces` | moje dokumenty (własne i udostępnione) / nowy dokument |
| GET/PATCH/DELETE | `/api/workspaces/:id` | cały dokument (bloki, ludzie, watermark) / tytuł / usunięcie |
| GET | `/api/workspaces/:id/people` | konta, które można zaprosić |
| PUT | `/api/workspaces/:id/members` | `{ user_id, permission: "read" \| "edit" \| null }` — zaproszenie, zmiana roli, cofnięcie |
| GET | `/api/workspaces/:id/changes?since=` | log zmian od watermarku; `reset: true` = znów przeczytaj dokument |
| POST | `/api/workspaces/:id/blocks` | nowy akapit pod `{ after }` (`kind: "image"` + `attachment_id` = obraz) |
| PATCH | `/api/workspaces/:id/blocks` | `{ items: [{ id, html?, style?, align? }] }` — to, co poszło po wstrzymaniu pisania |
| DELETE | `/api/workspaces/:id/blocks/:blockId` | usunięcie akapitu (razem z bajtami obrazu) |
| POST | `/api/workspaces/:id/images?name=` | obraz do dokumentu — ciało to surowe bajty |
| GET | `/api/workspace-images/:id?v=` | serwowanie obrazu (tylko członkom dokumentu) |
| GET/POST | `/api/architect/projects` | moje projekty (własne i udostępnione; `?q=&sort=&filter=`) / nowy projekt (dostaje pierwszy diagram) |
| GET/PATCH/DELETE | `/api/architect/projects/:id` | projekt z diagramami, ludźmi i kształtami / nazwa, opis, archiwum / usunięcie |
| POST | `/api/architect/projects/:id/duplicate` | kopia projektu (diagramy i kształty, bez członkostwa) |
| PUT | `/api/architect/projects/:id/favorite` | `{ favorite }` — ulubione jednej osoby |
| GET | `/api/architect/projects/:id/shareable` | konta, które można zaprosić |
| PUT | `/api/architect/projects/:id/members` | `{ user_id, permission: "read" \| "edit" \| null }` — zaproszenie, zmiana roli, cofnięcie (tylko owner) |
| GET/POST | `/api/architect/projects/:id/diagrams[/:diagramId]` | lista diagramów / nowy; pełne dane diagramu |
| PATCH/DELETE | `/api/architect/projects/:id/diagrams/:diagramId` | nazwa, opis / usunięcie |
| PUT | `/api/architect/projects/:id/diagrams/:diagramId` | `{ data, base_rev }` — zapis; zła wersja = 409 `conflict` |
| GET/POST | `/api/architect/projects/:id/diagrams/:diagramId/revisions[/:revId/restore]` | historia wersji / przywrócenie |
| GET | `/api/architect/projects/:id/changes?since=` | log zmian od watermarku (+ obecność); `reset: true` = przeczytaj projekt od nowa |
| PUT | `/api/architect/projects/:id/diagrams/:diagramId/presence` | puls „jestem w diagramu” z kursorem |
| GET/PUT | `/api/architect/projects/:id/shapes` | własne kształty biblioteki projektu |
| GET/POST | `/api/files/resources` | lista zasobów / nowy zasób |
| GET/PATCH/DELETE | `/api/files/resources/:id` | zagląd (z listą osób), zmiana nazwy, usunięcie |
| GET | `/api/files/resources/:id/files?q=` | pliki w zasobie, szukanie po nazwie |
| PUT | `/api/files/resources/:id/files/<nazwa>` | wysłanie pliku — ciało to surowe bajty |
| GET | `/api/files/:id` | pobranie pliku |
| PATCH/DELETE | `/api/files/:id` | zmiana nazwy / usunięcie pliku |
| GET | `/api/files/users` | komu można współdzielić (tylko loginy) |
| PUT | `/api/files/resources/:id/members` | `{ user_id, permission: "read" \| "edit" \| null }` |
| GET | `/api/translator/status` | jakie modele są i które odpowiadają (nazwy, nie adresy) |
| POST | `/api/translator/translate` | `{ text, source, target, context?, llm? }` → strumień tokenów (`text/event-stream`) albo jeden JSON |
| POST | `/api/translator/detect-language` | `{ text }` → `{ language }` |
| POST | `/api/translator/ocr` | surowe bajty zdjęcia (`Content-Type: image/...`), `?hint=&llm=` → `{ text, chars, llm_name }` |
| GET/PUT | `/api/translator/settings` | para języków, para domyślna, kontekst i czy zdjęcie tłumaczyć od razu |

Błędy zawsze w jednym kształcie: `{ "error": { "code", "message", "details"? } }`.
Wszystko poza `/api/health` i `/api/auth/*` wymaga ciasteczka sesji — bez niego 401
(`code: "unauthorized"`), a frontend pokazuje wtedy ekran logowania.

Hasła: scrypt z solą (`scrypt$N$r$p$sól$hash`), porównanie stałoczasowe; w bazie nie ma
hasła w jakiejkolwiek postaci. Sesja to losowy token w ciasteczku, a w bazie jego SHA-256.
Logowanie i rejestracja mają limit prób (w procesie + `limit_req` w nginx).

## Tłumacz

Aplikacja przyszła z osobnego programu (`translator`, tego samego, który stoi pod
`trans.wincyj.pl`) — interfejs dwóch paneli, ten sam skrót Ctrl+Enter, ten sam odczyt zdjęcia.
**Nic tu nie tłumaczy i żadnego modelu nie uruchamia**: okno prosi backend note’a, a ten podaje
odpowiedź serwisu, który już stoi i już ma modele.

```text
okno Tłumacz ──▶ /api/translator/* ──▶ TRANSLATOR_URL (serwis z modelami) ──▶ LLM
                     (Express)              http://10.8.0.3:8111
```

Dlaczego przez backend, a nie prosto z przeglądarki:

* **jedno origin i jedna sesja** — okno nie potrzebuje drugiej bramki, drugiego ciasteczka ani CORS;
* **hasło zostaje na serwerze** — publiczne `trans.wincyj.pl` stoi za basic authem, a hasło w stronie
  to hasło oddane każdemu; adresy modeli żyją tylko po stronie serwera, w oknie są aliasy (`s1`–`s5`, lista przychodzi dynamicznie z `/api/translator/status`);
* **rozmawiamy dalej ze strumieniem** — tokeny idą do okna w tej samej kolejności, w jakiej model je
  pisze (`text/event-stream`, `X-Accel-Buffering: no`), więc tłumaczenie widać od pierwszego słowa.

Samego tłumaczenia, OCR i detekcji języka nie ma tu po raz drugi — jest przejście: doklejone
uwierzytelnianie, polskie komunikaty z błędów serwisu zamiast gołych 502, limit wielkości zdjęcia
i pilnowanie, żeby zamknięte okno kończyło robotę modelu (serwis po `data: [DONE]` zostawia
połączenie otwarte — proxy je domyka).

Ustawienia konta (para języków, kontekst, czy zdjęcie tłumaczyć od razu) są w bazie — `translator_settings`,
jedna linia na konto — więc telefon pamięta to samo co laptop. Wybrany model **nie** jest zapamiętywany:
która maszyna żyje zmienia się w ciągu dnia i wybór z wczoraj byłby dziś kłamstwem; o tym mówi
`/api/translator/status`, odpytywany co 20 s.

**Okno jest ciasne z rozmysłu**, bo dwa pola tekstu to cała jego robota. Na wierzchu zostało to, czego
trzeba przy każdym tłumaczeniu: para języków z zamianą, model z kroplą jego zdrowia, zdjęcie (po to to
okno istnieje) i „Tłumacz". Reszta czeka pod `shared/RowMenu` — w kropkach paska: kontekst, para
domyślna (zapis i przywrócenie) oraz auto-przewijanie wyniku; w kropkach lewego pola: wklejenie ze
schowka, kopiowanie, auto-tłumaczenie po odczycie zdjęcia i wyczyszczenie pól. Stan przełącznika siedzi
w etykiecie jego wpisu („…: włączone"), więc nie trzeba niczego otwierać, żeby sprawdzić, co stoi, a
wpis, który nic by nie zmienił (kontekst, którego wiersz już wisi na ekranie), w ogóle nie wchodzi do
menu. Wiersz kontekstu istnieje tylko wtedy, gdy coś znaczy — konto już coś w nim ma albo człowiek o
niego poprosił. **Na telefonie z paska schodzi także model**: para języków, zdjęcie i „Tłumacz" mieszczą
się w jednym rzędzie, a czwarta kontrolka dokładała drugi i okno płaciło za nią rzędem tekstu — lista
modeli weszła więc do tych samych kropek, z dopiskiem, który model odpowiada.

Ile to daje (Chromium, arkusz z builda): pasek 49 → 43 px (zawsze jeden rząd), rząd narzędzi 43 → 39 px,
liczniki znaków w rzędach narzędzi zamiast pod polami. Na telefonie pasek 141 → 51 px, więc oba pola
razem mają 605 px zamiast 447 (+35% widocznego tekstu). W oknie o szerokości minimum (280 px) nic się
nie przelewa — licznik kurczy się do zera, a rząd narzędzi, gdy musi, przechodzi na dwie linie.

Lokalnie, żeby okno miało z czym gadać:

```bash
# VPS dochodzi do domu WireGuardem, więc tunel wystarcza
ssh -N -L 18111:10.8.0.3:8111 ubuntu@10.8.0.1
TRANSLATOR_URL=http://127.0.0.1:18111 npm run dev --workspace backend
```

## Czaty

Rozmowa może być **jeden-na-jeden albo z kilkoma osobami**. Para 1:1 ma jeden wątek (unikalny klucz
`pair_key`), więc kliknięcie „nowy czat" dwa razy nie rozdwaja rozmowy. Grupa `pair_key` nie ma —
dzięki temu dwie osoby mogą mieć i swój osobny wątek, i grupę o czymś innym; grupę widać po nazwie
(brak nazwy = lista osób w środku) i można do niej dopisywać kolejne osoby. W drugą stronę się nie da:
rozmowy dwie-osoby nie da się „rozrostem" zamienić w grupę, bo jej klucz nadal twierdziłby, że to para.

**Każda zmiana dociera do drugiego okna.** Odpytywanie pyta „co się zmieniło od chwili X", a nie „co jest
nowsze niż wiadomość 12": wraca więc to, że ktoś **poprawił** swoją wcześniejszą wiadomość i to, że ją
**usunął**. Usunięcie zostawia w bazie nagrobek (`deleted_at`, pusta treść), a rozmówca widzi
“wiadomość usunięta" — inaczej nie miałby jak się dowiedzieć, że czegoś już nie ma.

**Rozmowę można zamknąć, nie usuwając.** Kropki przy wierszu listy ("Zamknij rozmowę") zdejmują ją
z tej **jednej** listy: wątek, jego wiadomości i lista rozmówcy pozostają nietknięte, bo znacznik
`hidden_at` siedzi na **członkostwie**, nie na rozmowie (i nie jest wypisaniem się — czyjś
`last_read_at` zostaje tam, gdzie był). Rozmowa wraca sama w dwóch momentach: kiedy **ktoś w niej
napisze** (`sendMessage` zeruje `hidden_at` wszystkim — wiadomość nie może trafić do rozmowy, której
adresat nie ma na liście) i kiedy **samemu wybierze się tę osobę ponownie** (`startConversation`).
Zamknięte rozmowy nie liczą się do znaku na ikonie czatu — inaczej świeciłby licznikiem, którego nie ma
gdzie kliknąć.

**Znak na ikonie czatu** liczy nieprzeczytane we wszystkich rozmowach (`GET /api/chat/unread`) i zapala
się na ikonie w doku, na launcherze i na pulpicie, nawet przy zamkniętym oknie czatu — pulpit pyta co
5 s, dopóki karta jest widoczna. Otwarcie rozmowy zeruje licznik po stronie serwera.

**Emotikonki i zdjęcia — żeby miało życie.** W polu pisania jest uśmieszek (panel z grupami: buzie,
gesty, serca, zwierzęta, jedzenie, świat) i spinacz. Emotikonka to zwykły znak: wstawia się w miejscu
kursora i jedzie w treści wiadomości jak każda inna litera, nic osobnego nie leży w bazie. Zdjęcie robi
dwie rzeczy: najpierw leci jako surowe bajty do rozmowy (`POST .../attachments`), a potem wiadomość
wymienia jego identyfikator (`attachment_ids`) — dlatego **wiadomość może być samym zdjęciem**, a
pasek boczny pokazuje wtedy „zdjęcie". Pliki należą do **rozmowy**, nie do osoby, więc zostają, kiedy
konto wysyłającego zniknie; usunięcie wiadomości usuwa jej zdjęcia, a `prune` zamiata te wrzucone i
nigdy niewysłane (po 24 h). Czat to nie dysk: tylko `.png`, `.jpg`, `.gif`, `.webp`, do
`CHAT_ATTACHMENT_MAX_MB` (8) każde i do 4 na wiadomość.

**Zdjęcie zmniejsza się w przeglądarce, zanim wyruszy** (`apps/chat/pictures.ts`, tak jak w Tłumaczu):
1600 px na dłuższym boku (`CHAT_PICTURE_MAX_SIDE`) i JPEG o jakości 0,72; gdyby to wciąż było ponad
`CHAT_PICTURE_TARGET_BYTES` (600 kB), najpierw idzie w dół jakość, a w ostateczności dodatkowo skala.
Klatka z telefonu (5,5 MB) waży potem ~120–400 kB i wchodzi na łączu natychmiast, a cztery zdjęcia lecą
równolegle, nie jedno po drugim. Orientacja z EXIF-a jest nakładana od razu, HEIC z iPhonea wychodzi
jako JPEG (tego serwer już przyjmuje), zrzut ekranu idzie przez WebP, żeby nie stracić
przezroczystości, a **GIF zostaje nietknięty** — z animacji zostałaby jedna klatka. Dopóki przeglądarka
zmniejsza, miniatura jest przygaszona z napisem „zmniejszam…”, a wysyłka czeka: nikt nie powinien
wcisnąć na drut pięciu megabajtów, będąc szybszym od zmniejszania. Kliknięcie zdjęcia powiększa je
w tym samym oknie.

**Adres w wiadomości jest linkiem** (`shared/links.ts`) i otwiera się w **nowej karcie**
(`target="_blank"`, `rel="noopener noreferrer"`), więc rozmowa zostaje tam, gdzie była. Działa `https://…`,
`http://…` i gołe `www.…` (dostaje `https://`), a kropka na końcu zdania zostaje ze zdaniem, nie z adresem.
Nawias, który adres niesie ze sobą (`…/wiki/Kot_(zwierze)`), zostaje w linku — ten sam przepis czyta
dokument, więc odcięcie go dawałoby link pod adres, którego nie ma.
Rysuje go jeden komponent (`frontend/src/shared/MessageLinks.tsx`) dla **obu** okien: okna Czatów
i panelu czatu wywiniętego przy dokumencie. Wcześniej panel dokumentu drukował litery —
w oknie czatu w adres dało się kliknąć, a w tym samym zdaniu obok dokumentu już nie.

**Rozmowa dokumentu zna swój dokument.** Grupa założona przez zaproszenie do Workspace dostaje w
`Conversation.workspace_id` identyfikator tego dokumentu — i **tylko dla ludzi, którzy mogą go otworzyć**
(właściciel albo zaproszony; dokument usunięty → znowu null). Dlatego klik w **nazwę** takiej rozmowy na
liście otwiera okno Workspace na tym dokumencie (nazwa jest podkreślona kolorem odnośnika, żeby było
widać, że coś za nią stoi), a w nagłówku wątku jest do tego prawdziwy przycisk — sięga po niego i
klawiatura. Klik w cokolwiek innego w wierszu zostaje przy rozmowie, a rozmowa przy klikiem w nazwę
te się wybiera, więc wracając do Czatu zastaje się ten sam wątek. Zwyczajna rozmowa nie ma nazwy-
odnośnika ani przycisku.

**Wiadomość można zmienić przez 5 minut od jej napisania** (`MESSAGE_EDIT_MINUTES`). Okno liczy się od
chwili wysłania, więc poprawka w czwartej minucie nie dokłada kolejnych pięciu. Po upływie czasu
serwer odpowiada `403 edit_window_closed`; interfejs pokazuje przycisk „Popraw" tylko dopóki czas nie
minął. Akcje wiadomości — podobnie jak gdzie indziej — siedzą pod trzema kropkami obok bańki;
pojawiają się, gdy najedzie się na wiadomość, a licznik czasu widać cały czas. Usunąć własną wiadomość
można zawsze.

Wiadomości układają się w **bańki**: swoje są niebieskie, obce szare, awatar z pierwszą literą nicku
koloruje się na stałe po nicku. Następujące jedna po drugiej wiadomości tej samej osoby spinają się w
blok — imię i godzina są przy pierwszej, przy następnych tylko bańka (przerwa dłuższa niż 5 minut
otwiera nowy blok). Na wąskim oknie lista rozmów chowa się za przyciskiem „Rozmowy".

Nowe wiadomości przychodzą przez **odpytywanie co 3 s**, dopóki okno jest otwarte i widoczne w karcie —
aplikacja nie ma procesów w tle ani gniazd websocket, więc da się ją zrestartować w każdej chwili.
Samo pobranie rozmowy zeruje licznik nieprzeczytanych w liście po lewej. Rozmowa przeżywa odejście
jednej osoby (wiadomości zostają, autor wyświetla się jako „—"), a znika dopiero wtedy, gdy odejdzie
ostatnia — `npm run cli -- prune` sprząta takie przypadki.

## Workspace

Notatnik jest prywatny. **Workspace** jest po to, żeby pisać dokument razem z kimś.

**Dokument to akapity, nie jeden ciąg HTML.** Każdy akapit to wiersz w `workspace_blocks`:
`html` (tylko śródliniowe znaczniki), `style` (`p`, `h1`, `h2`, `h3`, `quote`, `bullet`, `number`),
`align` (`left`, `center`, `right`) i `version`. Kształt akapitu mieszka w **kolumnach**, więc
nagłówek to `div` z klasą, a nie `<h2>` — zmiana kształtu nie kosztuje utraty zdania ani kursora,
a lista punktowana nie jest `<ul>` tylko sąsiedztwem akapitów (arkusz skleja je w listę przy
rysowaniu). Obraz jest **odrębnym akapitem** (`kind: "image"`), nigdy znacznikiem w zdaniu.

**Współdzielenie:** właściciel zaprasza konta na `read` (czyta i patrzy) albo `edit` (pisze).
Kto nie jest członkiem, dostaje **404**, nie 403 — API nie potwierdza, że czyjś dokument istnieje.
Tytuł, zapraszanie i usunięcie są tylko dla właściciela.

**Synchronizacja bez gniazd** — tak jak w czacie, te same liczby:

- wpis trafia na serwer po **500 ms** wstrzymania pisania (`WORKSPACE_PUSH_DEBOUNCE_MS`), jedno
  żądanie na wszystkie zmienione akapity;
- okno pyta `GET …/changes?since=<watermark>` **co 2 s** (`WORKSPACE_POLL_MS`), dopóki karta jest
  widoczna; każde zdarzenie niesie gotowy akapit, więc zmiana cudzego tekstu to zero dopraszania;
- razem: cudza zmiana jest widoczna w **~2,5 s**;
- log zmian jest przycinany (`WORKSPACE_EVENT_LOG_KEEP`), więc okno otwarte od weekendu dostaje
  `reset: true` i po prostu czyta dokument jeszcze raz.

**Jednostką współdzielenia jest akapit.** Nie ma scalania na poziomie znaków (CRDT/OT): dwie osoby
piszące w tym samym akapicie w tej samej sekundzie → wygrywa ostatni zapis, dokument pozostaje
spójny. Okno **nigdy nie nadpisuje akapitu, w którym właśnie się pisze** (fokus i niezapisana
zmiana) — dlatego odświeżenie nigdy nie wyrzuca kursora ze zdania w połowie.

**Bezpieczeństwo zapisanego HTML-a.** Serwer przepuszcza bloki przez białą listę
(`backend/src/domain/workspaceHtml.js`, `sanitize-html`): zostaje `b, strong, i, em, u, s, strike,
sub, sup, code, mark, br, a[href], span` i osiem właściwości stylu (`font-family`, `font-size`,
`color`, `background-color`, `font-weight`, `font-style`, `text-decoration`, `line-height`).
Nie ma `script`, `iframe`, handlerów, `style`, `<img>` ani `javascript:`. Wklejany z zewnątrz HTML
jest rozbierany na akapity **w przeglądarce** (`richText.pastedBlocks`) dokładnie tą samą białą
listą, zanim trafi do edytora — to, co wpisze człowiek, i to, co przyjdzie z cudzej strony, przechodzą
tymi samymi drzwiami.

**Czat dołącza się sam.** Pierwsze zaproszenie zakłada rozmowę grupową o tytule dokumentu (i każda
kolejna osoba dopisuje się do *tej samej*), cofnięcie zaproszenia wypisuje ją z rozmowy, zmiana
tytułu dokumentu zmienia nazwę rozmowy. Dokument bez zaproszonych osób **nie ma czatu** — nie ma
do kogo mówić; panel z zaproszonymi można zsunąć i rozsunąć przyciskiem „Czat" (`aria-expanded`).

**Na telefonie dokument i czat to dwie zakładki, nie dwa panele obok siebie.** Poniżej 860 px okno
ma pasek `Dokument | Czat | Dokumenty`, a szerokości ekranu nie trzeba już niczego odejmować: wątek
nie zasłania zdania, nad którym się siedzi. Który widok jest na ekranie, mówi `data-view` na korzeniu,
a tego drugiego po prostu nie ma (`hidden`) — ale **zostaje w drzewie**, więc ukryty wątek nadal pyta
o nowiny i **zakładka „Czat" świeci licznikiem**, kiedy ktoś napisze w środku twojego zdania; wejście
w czat gasi licznik. „Dokumenty" w tym samym pasku otwiera listę, więc z rozmowy da się wziąć inny
dokument.

**Na telefonie paska formatowania nie ma wcale — wchodzi pod istniejące kropki dokumentu.**
`RowMenu` w nagłówku (te same, pod którymi jest „Usuń dokument") ma dodatkowo wpis
**„Formatowanie tekstu"**, który rozkłada cały pasek: układ akapitu, `B I U S`, krój, wielkość, kolory
słów, zakreślenie, wyrównanie i obraz; wpis zmienia się wtedy w **„Zwiń formatowanie"**, a **Zwiń**
(`toolbar-close`) na końcu paska robi to samo bez otwierania menu. W nagłówku widoczne od razu zostaje
to, co człowiek musi widzieć bez proszenia: **nazwa dokumentu i kto jest zaproszony**. Drugich kropek
nie ma — jedne, te same, co zawsze; wpis w menu jest tylko na telefonie, bo na szerokim oknie pasek
wisi cały czas i wpis o niego byłby martwy. Sam pasek nic nie zaznacza i nic nie zapisuje — to tylko
decyzja, co na ekranie, więc kursor w zdaniu zostaje tam, gdzie był.

**Usunięcie dokumentu pyta.** Klik w „Usuń dokument" niczego nie kasuje: pod nagłówkiem rozkłada się
panel (`role="dialog"`, `data-testid="remove-confirm"`) z nazwą dokumentu i zdaniem, że znikają też
obrazy i rozmowa, z odpowiedziami **„Tak, usuń dokument"** i **„Zostaw"**. To panel, nie
`window.confirm`, bo natywny dialog nie pokaże nazwy tego, co się kasuje, a w „OK" klika się bez
czytania. Na szerokim oknie nic nie zastępuje kolumny: przycisk „Czat" dalej ją zsuwa i rozsuwa, a
kropka przy nim mówi, że przyszła wiadomość. Nie ma dokumentu w ogóle — ekran pusty mówi
`Załóż pierwszy dokument.` i daje pod nim przycisk **Nowy dokument** (jedno tapnięcie; tytuł
nadaje serwer, potem można go zmienić w nagłówku) oraz **Dokumenty** u góry.

**Adres w dokumencie jest linkiem — niezależnie od tego, skąd się wziął.** Czysty tekst ze schowka, adres
w środku cudzego HTML-a i adres bez żadnych znaczników (`text/html`, którym Chromium oddaje to, co
skopiowałeś z paska adresu) dostają `<a href>`; tak samo **adres wpisany palcami** — odnośnik siada w
akapicie w chwili, gdy go opuszczasz (blur), a nie w środku pisania, żeby kursor nie uciekł znad zdania.
Odnośnikiem jest i adres, który leży w bazie jako czysty tekst (pisany wcześniej albo przeniesiony Enterem
do nowego akapitu) — wiersz jest przerabiany przy malowaniu, więc widzi go każde okno, także to do czytania.
Ta sama reguła co w czacie (`frontend/src/shared/links.ts`): `www.to.pl/x` jedzie jako
`https://www.to.pl/x`, kropka zdania zostaje po adresem, w linku nie ma drugiego linku, `javascript:` nie
jest linkiem, a pusty `https://` to jeszcze nie strona — tylko ktoś, kto dopiero pisze.
**Adres pocięty przez schowek skleja się w jeden link:** Word, PDF i edytory online oddają jedno zdanie
pokawałkowane w `<span>`y (`htt` + `ps://a.pl`), a żaden taki kawałek osobna nie jest adresem — liczy się
to, co kawałki mówią razem, więc nic nie zostaje literami w bazie. Sklejanie działa tylko tam, gdzie lewy
kawałek **urywa się w środku adresu**: adres, który zmieścił się w swoim `<b>`, nie wchłania następnego
słowa, a `https://` po którym idzie spacja nadal jest pisaniem, nie stroną. **Adresu właśnie
zaznaczonego nie ma podmiany:** kliknięcie w guzik paska formatowania rozmywa akapit, ale zaznaczenie
zostawia w nim, a podmieniony węzeł zabrałby oba — tak pogrubienie adresu nadal działa, a odnośnik siada
przy następnym wyjściu z linii.
Klik w link otwiera adres w **nowej karcie** (`noopener,noreferrer`), ale **nie wtedy, kiedy kursor stoi w
tym akapicie** — tam klik ma przesunąć kursor, nie wynosić na zewnątrz. Ctrl/Cmd otwiera zawsze.

**Pusty wiersz jest okienkiem do pisania.** Akapit, w który można pisać a który nic
jeszcze nie niesie, dostaje ramkę, zaokrąglenie i ciemne tło — taką samą twarz jak
komposek czatu — z podpowiedzią `Pisz…` w środku; kursor w środku ożywia ramkę.
Ramka znika z pierwszym znakiem, nie z chwilą, w której zapis dojrzał do wysyłki
(`data-empty` liczy się od tego, co w akapicie leży teraz). Dokument oddany do czytania pola
nie dostaje, bo nie ma w czym pisać.

**Każdy wpis widać jako wpis.** Akapit dokumentu dostaje `›` przy lewym marginesie i włoską kreskę
nad sobą — dwa wklejone pod sobą zdania nie udają już jednego tekstu (znak siedzi na otoczce wiersza,
więc nie da się go zaznaczyć ani skasować; lista ma swoje punkty i znaku nie dostaje). Odnośnik ma
jeden kolor w całej aplikacji — `--link` w `frontend/src/styles/global.css` — bo granat, którego chce
przeglądarka, na ciemnej kartce był niewidoczny.

**Dokument nigdy nie kończy się pełnym wierszem.** Pod ostatnim akapitem jest pusty wiersz, w który
można wejść i pisać dalej — pojawia się **po każdym zapisie** (czyli także wtedy, kiedy wpiszesz tekst
i po prostu wyjdziesz z linii bez Enter), po wklejeniu kończącym dokument i po obrazie wrzuconym na
jego koniec (tu dodatkowo skacze w niego kursor, ale tylko gdy wiersz przed wklejeniem był pusty —
w środek zdania kursora nie wynosimy). Obraz kursora nie przyjmuje w ogóle, a pełny akapit nie
przyjmie następnego wiersza, więc bez tej reguły każdy wpis kosztowałoby Enter. Wklejone w środek
dokumentu nie dorzuca niczego, a `Backspace` na początku linii i `×` nie są powodem do dorzucania —
tam wiersz się **zabiera**, nie o niego prosi. Dokument, z którego usunięto ostatni akapit, dostaje
jeden nowy — inaczej nie ma w nim gdzie kliknąć.

**Obrazy** idą dokładnie tą samą ścieżką co w czacie: `frontend/src/shared/pictures.ts` zmniejsza
do 1600 px i zamienia na JPEG w przeglądarce (kilkaset kB zamiast kilku MB), surowe bajty lecą na
`POST …/images`, serwer pilnuje limitu (`WORKSPACE_IMAGE_MAX_MB = 8`) i formatu, adres dostaje `?v=`
dla cache, a `npm run cli -- prune` sprząta obrazki, które nigdy nie wpięły się w akapit.

`deploy/nginx/note.wincyj.pl.conf` ma własne `location ~ ^/api/workspaces/[0-9]+/images$`
(`client_max_body_size 12m`, `proxy_request_buffering off`) — bez niego kadr z telefonu wracał jako
413 stroną nginx, zanim aplikacja zobaczy bajty (patrz `PROJECT_STATE.md`, „Na serwerze: pliki a nginx").

## Pliki i zasoby

Plik zawsze leży w **zasobie** (nazwany folder, np. „Paragony 2026”). Zasób ma właściciela i może być
udostępniony innym kontom:

| Rola | zobaczy i pobierze | wyśle, zmieni nazwę, usunie | zmieni nazwę zasobu, współdzieli, usunie zasób |
|---|---|---|---|
| właściciel | tak | tak | tak |
| `edit` | tak | tak | nie |
| `read` | tak | nie | nie |

Rola jest liczona z bazy przy każdym żądaniu — nigdy z tego, co wyśle przeglądarka. Cudzy zasób
daje 404 tak samo jak notatki.

Bajty mieszkają w `data/files/<id zasobu>/<uuid>.<rozszerzenie>`: nazwa na dysku jest generowana,
więc żadna nazwa z zewnątrz nie ma wpływu na ścieżkę (`../../etc/passwd` ląduje jako plik o nazwie
`passwd` wewnątrz zasobu). Nazwa, którą widzi człowiek, jest tylko w bazie i można ją zmieniać.

Limit pliku to 100 MB (`MAX_UPLOAD_MB`). Upload idzie strumieniowo na dysk — ciało żądania nie jest
buforowane w pamięci procesu, więc kilka dużych wysłań naraz nie podnosi RAM-u. W nginx blok
`/api/files/` ma osobno `client_max_body_size 105m` i `proxy_request_buffering off`.

Właściciel i osoba z rolą `edit` mogą przy pliku kliknąć widoczny przycisk **Link** i podać czas
ważności (domyślnie 60 minut, maksymalnie 7 dni). Serwer zwraca adres
`/api/files/public/<token>/download`, który działa bez konta NOTE. Token ma 256 bitów entropii;
w bazie `file_download_links` jest wyłącznie jego hash SHA-256. Wygasły lub nieznany token
zwraca 404, a usunięcie pliku unieważnia wszystkie jego linki. Pozostałe trasy `/api/files/`
wymagają nadal sesji; rola `read` nie może tworzyć linków publicznych. Migracja
`031_file_download_links.sql` dodaje tabelę linków i klucze kaskadowe.

## NOTE Architect

Projektowanie architektury systemów IT: projekty z wieloma diagramami, w których rysuje się
logikę i fizykę systemów — moduły, mikroserwisy, API, bazy, kolejki, infrastrukturę, sieci, UML i C4.
Każdy projekt należy do konta, a właściciel udostępnia go innym kontom NOTE z rolami
**owner / edit (Editor) / read (Viewer)** — dokładnie jak w Workspace i plikach, bo to ten sam wzorzec:
członkostwo jest jedyną drogą dostępu (brak członkostwa to 404, nie 403), rola wychodzi z bazy przy
każdym żądaniu, a każdy zapis zostawia wiersz w logu zmian.

**Edytor** (własny, na SVG — bez ciężkich bibliotek, bo React + zustand już są w pulpicie):

- biblioteka 151 elementów w dziesięciu kategoriach (podstawy, architektura aplikacji, bazy,
  DevOps, sieć, ludzie, integracje, UML, C4, chmura) z wyszukiwarką; własne elementy projektu
  zapisują się w bazie (`architect_shapes`) i współdzielą z zaproszonymi — własny kształt to
  podstawa geometryczna + kolory + ikona, więc do diagramu nie da się wmasować cudzego skryptu,
- konektory: proste, ortogonalne, łagodne (Bezier) i łamane z ręcznymi punktami; końcówki
  (strzałka, otwarta, trójkąt, romb, koło, dziedziczenie UML) ustawiane osobno dla początku i końca;
  przyłączają się do portów węzłów i trzymają przy nich podczas przesuwania, a etykiety
  (np. „TCP : 5432”, „Kafka Event”) są edytowalne i mają własne pola (protokół, port, autoryzacja);
  po zaznaczeniu konektora na jego końcach pojawiają się uchwyty — można złapać ogon albo grot
  i przeciągnąć na inny punkt styku: na drugi bok lub róg tego samego elementu albo na inny
  element — na każdym boku pięć punktów styku: róg, ¼, środek, ¾, róg (szesnaście kotwic:
  `n/n1/n3`, `e/e1/e3`, `s/s1/s3`, `w/w1/w3` i rogi `nw/ne/se/sw`; puszczenie przy kółku
  portu wybiera tę kotwicę, na ciele — trasę automatyczną, a przy mieszanym zasięgu wygrywa
  najbliższa; puszczenie w tle, na ukrytym elemencie lub tam, gdzie powstałaby pętla self,
  anuluje gest bez śladu); nowe połączenie startuje od portu, w którym zaczęło się ciągnięcie
  (meta dobiera bok sama),
- kontenery (domeny, moduły, środowiska, trust boundaries) zagnieżdżane, przenoszące zawartość
  i opcjonalnie dociągające rozmiar; warstwy diagramu z widocznością, blokadą i kolejnością,
- tekst elementu nad, w środku albo pod nim (opcja „Położenie tekstu"; brak pola = środkowy
  wygląd jak dotąd, poziomo nadal rządzi wyrównanie),
- inspektor właściwości rysowany z katalogu pól per typ elementu (baza: silnik/port/replikacja;
  mikroserwis: język/endpoint/zależności; API: metoda/endpoint/auth) + własne pola klucz–wartość,
- undo/redo (stos migawek), snap do siatki, inteligentne prowadnice, wyrównywanie i rozrządzanie,
  automatyczne rozmieszczanie (hierarchiczny, drzewo, koło, siatka, siły), wyszukiwarka w diagramu,
  walidacja (osierocone komponenty), minimapa, skróty klawiaturowe, menu kontekstowe,
  cztery motywy apki (Ciemny / Jasny / Sepia / Blueszkic) wybierane ikoną przekreślonego
  prostokąta na pasku górnym (preferencja w localStorage, całe UI przez tokeny CSS),
- eksport PNG (1–3×), SVG, JSON diagramu i JSON całego projektu + import z walidacją, wydruk,
  18 szablonów startowych (Three-Tier, mikroserwisy, C4, Kubernetes, CI/CD i inne),
- synchronizacja bez gniazd jak w Workspace: zapis buforuje się (800 ms), okno pyta o zmiany co 2,5 s,
  obecność (kto w diagramie, gdzie kursor) pulsem co 5 s; konflikt wersji (dwa okna na tym samym
  `rev`) to jawny 409 i decyzja człowieka: nadpisz albo wczytaj cudzą wersję. Historia: ostatnie 30
  wersji diagramu z przywracaniem.

**Dane:** jedna tabela na projekt (`architect_projects`), członkowie (`architect_members`),
diagramy jako jeden dokument JSON z licznikiem wersji (`architect_diagrams`), wersje
(`architect_revisions`), log zmian (`architect_events`), własne kształty (`architect_shapes`)
i puls obecności (`architect_presence`). Migracja `029_architect.sql` dokłada też ikonę
„Architekt” na istniejące pulpity — ten sam zabieg co przy Workspace (019).

**Rozmiar:** diagram to jeden dokument JSON do 2 MB (osobny parser JSON-a dla tej trasy w `app.js`
i własny `location` w nginx z `client_max_body_size 5m` — reszta API i nginx zostaje nietknięta);
limit 5000 węzłów i 8000 konektorów. Renderowanie: memoizowane węzły, siatka jako tło CSS,
podgląd przeciągania bez wejścia do store (jedno committed na gest).

## NOTE IcePanel

**NOTE IcePanel** to środowisko do modelowania architektury systemów IT zgodne z modelem C4,
inspirowane narzędziem IcePanel (sposób modelowania i nawigacji) i NOTE Architektem (mechanika
edycji: projekty, role, log zmian, autosave z kontrolą wersji, undo/redo). Architekt stoi dalej
tykany — IcePanel ma własne tabele, własny router `/api/icepanel/*` i własny katalog
`frontend/src/apps/icepanel/`.

**Sedno — jeden model, wiele widoków.** Użytkownik nie projektuje czterech niezależnych
diagramów: projektuje JEDEN system, który ogląda z różnych poziomów szczegółowości. Model
architektury (elementy z trwałymi id, relacje, hierarchia) żyje jako jeden dokument na projekt,
a widoki diagramów to tylko sposoby patrzenia na ten model — fokus, poziom C4, pozycje
elementów i przypięcia/ukrycia. Zmiana nazwy komponentu w C3 jest widoczna w C2, C4 i w każdym
innym widoku; pozycja elementu na płótnie jest lokalna dla widoku.

**Poziomy C4 i nawigacja.** Context (C1), Container (C2), Component (C3), Code (C4) plus
Wdrożenie, Dynamiczny i Krajobraz wielu systemów. Klik albo dwuklik w element zagłębia się w
jego architekturę (system → kontenery → komponenty → kod i z powrotem): okruszki pokazują
ścieżkę, są przyciski „poziom wyżej” i „wróć” (stos widoków), drzewo Architecture Explorer z
wyszukiwarką, a ostatni widok projektu jest wspominany między sesjami. Hierarchia jest pilnowana
regułami C4 (dziecko o poziom niżej; typy grupujące — pakiet, moduł, węzeł, klasa, kontener —
tolerują dziecko tego samego poziomu), a usunięcie elementu zabiera jego architekturę
podrzędną i relacje.

**Relacje** to pełnoprawne obiekty modelu: typ (używa, woła, implementuje, dziedziczy, publikuje
… 11 typów), tryb wymiany (synchronicznie / asynchronicznie / czysta zależność), kierunek
(jedno- lub dwukierunkowo), technologia i protokół. Relację widać na diagramie tylko wtedy,
kiedy OBIE jej końce są w widoku — dlatego te same relacje modelowe pojawiają się na właściwych
poziomach automatycznie, a wiele relacji między tymi samymi elementami (różne kanały) jest
możliwe.

**Pozostałe funkcje:** Architecture Explorer (drzewo całej architektury), inspektor właściwości
zależny od typu obiektu, walidacja C4 (sieroty, hierarchia, braki opisów — badge w pasku),
Dependency Explorer (kto od kogo zależy, ścieżki komunikacji BFS, elementy osierocone),
wyszukiwarka architektury, 10 szablonów C4 tworzących prawdziwe obiekty modelu (e-commerce,
banking, SaaS, mikroserwisy, event-driven, monolit, three-tier, IoT, data processing,
authentication), dokumentacja generowana z modelu (Markdown, druk/PDF, eksport i import JSON),
autosave modelu i widoku z konfliktami jawnymi, wersje z przywracaniem, udostępnianie
owner/edit/read z rolą liczoną z bazy oraz synchronizacja bez gniazd jak w Workspace/Architekt.

**Furtka dla LLM:** `commands.ts` wystawia ustrukturyzowane polecenia na model
(dodaj/aktualizuj/usuń element i relację + zwięzły opis modelu tekstem) — czyste funkcje bez
fikcyjnej integracji AI, gotowe pod przyszłe sterowanie modelem przez lokalny model językowy.

**Dane:** `icepanel_projects`, `icepanel_members`, `icepanel_favorites`, jeden wiersz modelu na
projekt (`icepanel_model`), widoki jako prezentacja (`icepanel_views` z fokusem i poziomem w
kolumnach), wersje (`icepanel_revisions`) i log zmian (`icepanel_events`). Migracja
`030_icepanel.sql` dokłada ikonę „IcePanel” na istniejące pulpity — ten sam zabieg co przy
Workspace (019) i Architekcie (029).

Zapis modelu wymaga formatu `1` i poprawnej struktury C4: unikalnych ID, istniejących rodziców
i końców relacji oraz dozwolonej hierarchii. Przywracanie wersji przyjmuje opcjonalne `base_rev`
(obecny frontend wysyła je zawsze), a `/changes` przesuwa watermark tylko po odebranych wierszach
strony. Duży model bez danych w zdarzeniu jest pobierany osobnym żądaniem. Lista kandydatów do
zaproszenia (`/shareable`) jest dostępna wyłącznie dla właściciela projektu. Nawigacja może użyć
opcjonalnego `find_or_create: true` w `POST /views`; zwykłe tworzenie widoku zachowuje dotychczasową
semantykę. Widok `deployment` jest ograniczony do fokusu, a Viewer może przeglądać istniejące widoki
bez prawa ich tworzenia.

## Gry

Dwadzieścia dwie gierki mieszkają w folderze **Gry** na pulpicie: Wężyk, Tetris, Bąbelki, 2048,
Saper, Pamięć, Kółko i krzyżyk, Bilard 2D, Bilard 3D, Pinball, Arkanoid, Galaga, Graveyard,
Boulder Dash, Pipe Mania, Hashi, Slitherlink, Mastermind, Unblock Me, Flappy Bird, Gomoku,
Neon Dreams — plus Hexagon, który grą nie jest: to
piaskownica fizyczna (dwadzieścia numerowanych kół w obracającym się sześciokącie), bez wyniku
i bez końca.

```
frontend/src/apps/games/<gra>/
   ├── <gra>.ts          czyste funkcje: plansza, ruch, koniec gry (bez Reacta)
   ├── <gra>.test.ts     logika na sztywno, z ziarnem losowości podanym z zewnątrz
   ├── <Gra>App.tsx      widok: plansza, wynik, sterowanie
   └── <Gra>App.module.css
```

- **Nic nie idzie do bazy.** Runda żyje w oknie i tyle — brak tabel, endpointów i rzeczy,
  które można by zepsuć albo zgubić. `shared/manifest.js` zna je tylko po to, żeby istniały
  jako aplikacje i ikony.
- **Losowanie z zewnątrz.** Każda gra dostaje `Rng` (`shared/random.ts`, mulberry32), więc test
  odtwarza dokładnie tę partię, a nie „jakoś tak wyszło".
- **Sterowanie pod klawiaturą i pod palcem.** Kierunki: strzałki oraz krzyż pod planszą (`shared/Pad.tsx`),
  w 2048 i wężyku dodatkowo swipe. Bąbelki celują kursorem lub palcem i strzelają puszczeniem.
  Klawisze słucha tylko plansza (ma `tabIndex`), więc nie podsłuchuje innych okien.
- **Skala, nie przewijanie.** Plansze rysują się na CSS Grid i SVG z `viewBox`, więc mieszczą się
  w oknie o każdej szerokości — na telefonie też, bez suwaków.
- **Jedna pętla na klatkę, stały krok w środku.** Hexagon liczy 240 Hz, ilekroć przeglądarka
  tyle da: akumulator uzbiera zaległość, a klatka rysuje raz. Suwak „Skala czasu" zmienia ilość
  symulowanego świata, nie częstotliwość liczenia, więc fizyka zostaje ta sama.
- **Fizyka pokazuje, że nie kłamie.** Odczyt nad planszą podaje najgorsze wniknięcie w ścianę i
  nakładkę kół — przy zdrowej symulacji obie liczby są poniżej pół piksela i dokładnie tego
  pilnują testy.
- **Galaga rysuje się na płótnie, nie w DOM.** Plansza 600 × 800 w skali arcade: sprite'y są
  macierzami znaków (`sprites.ts`), dźwięk składa się z oscylatorów (`sound.ts`), a cała gra
  mieści w `logic.ts` bez dostępu do dokumentu. Dlatego tests liczą fale, kapsuły i zakręty
  nurków, nie klikając w piksele.
- **Na telefonie statek jedzie za palcem.** Płótno liczy 600 pikseli niezależnie od okna, a CSS
  skaluje je pudełkiem planszy (`--ratio: 0.75`), więc palec nigdy nie musi sięgać poza ekran.
  Dotyk strzela sam, `F` dokłada autocel, `P` i `M` to pauza i cisza — guziki obok wyników.

- **Graveyard jest plikiem, okno jest ramką.** `graveyard-pinball.html` (108 kB, zero zależności)
  to stół pinballowy w stylu „Nightmare”: świat 480 × 1080, okno 480 × 760 jadące za kulą, dziesięć
  podkroków fizyki na klatkę i obrotowe flippery przenoszące prędkość kątową. Ten sam plik otwiera
  się z dysku, wisi pod `note.wincyj.pl/graveyard-pinball.html` i stoi w folderze **Gry** jako
  aplikacja note — okno renderuje ramkę, a ramka dostaje `srcDoc`, bo współdzielony nginx na
  serwerze dokłada `X-Frame-Options: DENY`, który odcinałby zwykłe `src`. Origin zostaje ta sama,
  więc rekord stołu przeżywa w `localStorage`.
- **Boulder Dash znowu jest plikiem, okno znowu ramką.** `boulder-dash.html` (50 kB, zero
  zależności) to jaskinia 16 × 16 w stylu klasycznego Boulder Dash: głazy spadają, gdy pod nimi
  pusto, i wyłącznie w dół (bez toczenia się w boki), diamenty spadają tylko w pionie. Potwory biegają wyłącznie po
  pustych tunelach, pilnując diamentów — świeżo wykopane korytarze też robią się dla nich drodze.
  Sto poziomów o narastającym trudzie (pierwszy łatwy, setny bardzo trudny ale do przejścia),
  limit diamentów otwierający wyjście, licznik czasu i żyć;
  grafika i dźwięk rodzą się na canvasie i z oscylatorów, a sterowanie ma krzyżyk dotykowy oraz
  strzałki / WASD. Ten sam schemat co Graveyard: `srcDoc`, rekord i wyciszenie w `localStorage`.
- **Pipe Mania skręca rury, zanim popłynie woda.** `pipe-mania.html` (zero zależności) to klasyczne
  układanie rur: najpierw stawiasz sieć od źródła do wyjścia, potem ciecz płynie grafem połączeń i
  jeśli trafi na otwarty koniec albo ślepe zakończenie — koniec. Cztery rodzaje rur (prosta, zakręt,
  trójnik, krzyżak) we wszystkich obrotach, kolejka z podglądem, przeciąganie palcem, a obrót widać
  od razu na rurze w tacce — jeszcze zanim trafi na planszę (tap w postawioną rurę obraca ją w
  miejscu, a dźwignięta i upuszczona poza planszą wraca do kolejki. Rurę usuwa się z powrotem do
  tacki <b>długim przytrzymaniem palca</b> (rośnie wtedy czerwony pierścień wokół pola) albo
  <b>prawym przyciskiem myszy</b>. Zielone i czerwone kropki pokazują poprawne i złe połączenia. Wygląd nawiązuje do klasyki: lawendowe kafle-poduszki na
  szachownicy, miedziane rury z kołnierzami, jaskrawa ciecz z bąbelkami, mosiężny kran jako źródło i
  złoty odpływ jako cel. Trzydzieści dwa poziomy kampanii z gwiazdkami, tryb klasyczny, relaksacyjny
  i wyzwanie; wynik, rekordy i gwiazdki zostają w `localStorage`. Ten sam schemat co Graveyard i
  Boulder Dash: `srcDoc`, a grafika i dźwięk rodzą się na canvasie i z oscylatorów.
- **Hashi spina wyspy mostami i nie zgaduje.** `hashi.html` (zero zależności) to Hashiwokakero:
  każdą wyspę trzeba obdzielić dokładnie tyloma mostami, ile ma na sobie liczby, mosty biegają tylko w
  poziomie i w pionie, najwyżej dwa między tą samą parą, bez krzyży, a całość musi trzymać się w jednym
  kawałku. Generator robi to w tę stronę, w którą trzeba: najpierw losuje sieć mostów (wyspy rosną z
  siebie, drzewo rozpinające z kontrolą krzyży, potem dokładki), a liczby na wyspach są dopiero z niej
  odczytane — więc zagadka z definicji ma rozwiązanie. Solver (propagacja ograniczeń + backtracking z
  budżetem węzłów, nie z zegarem) dowodzi jednoznaczności; dwie znalezione odpowiedzi oznaczają, że
  kandydat wylatuje, a generator rzuca jeszcze raz. Zagadka dnia ma ziarno z daty, więc jest identyczna
  dla wszystkich, a niedzielna należy do eksperta. Podpowiedź nie losuje ruchu — solver liczy rozwiązanie
  zgodne z tym, co już stoi, i wskazuje most, który wynika wprost (albo mówi wprost, że wybrana droga
  prowadzi donikąd). Cztery poziomy trudności (5–10 / 10–18 / 18–30 / 30–50 wysp), gwiazdki, rekordy, seria
  dni i zapis partii w `localStorage`; dźwięk z oscylatorów, sterowanie palcem: tap–tap, tap w linie,
  przeciągnięcie z wyspy na wyspę, długie przytrzymanie burzy most, szczypnięcie powiększa. Ten sam
  schemat co Graveyard, Boulder Dash i Pipe Mania: plik w `deploy/copy-standalone.js`, okno renderuje
  ramkę z `srcDoc`, logika gry jest wyciągana z pliku do testów (`hashiLogika.test.ts`).
- **Slitherlink rysuje jedną pętlę i dowodzi, że jest jedyna.** `slitherlink.html` (zero
  zależności) to klasyczna gra logiczna: liczba w polu mówi, ile z jego czterech krawędzi ma
  należeć do pętli, a wszystkie zaznaczone krawędzie muszą tworzyć **jeden** zamknięty cykl —
  bez otwartych końców, rozgałęzień i osobnych kółek. Każda krawędź ma trzy stany (niezdecydowana,
  linia, krzyżyk), więc krzyżyk jest notatką dla siebie, a nie warunkiem zwycięstwa.
  **Generator idzie w dobrą stronę**: zamiast sypać liczbami najpierw składa zamkniętą pętlę
  (zbiór pól rośnie od ziarna, z kontrolą spójności dopełnienia i „szczypania" w węzłach — bez
  tego pętla przechodziłaby przez węzeł dwa razy), a liczby są z niej dopiero odczytane. Potem
  wycina wskazówki po jednej i za każdą dowodzi solverem, że zagadka wciąż ma dokładnie jedno
  rozwiązanie; dwie znalezione odpowiedzi oznaczają, że krawędź zostaje. Budżet jest w wędrzewach
  i w łącznej pracy, nie w zegarach, więc telefon i laptop liczą tak samo, a korutyna oddaje klatkę
  co 12 ms — ekran „składam pętlę" nie wisi. Cztery poziomy (5×5 / 7×7 / 9×9 / 10×10) różnią się
  rozmiarem i zapasem liczb; 80 wygenerowanych zagadek miało udowodnioną jednoznaczność
  (łatwy 1–4 ms, normalny 3–11 ms, trudny ~0,3 s, ekspert ~0,4 s na planszę).
  **Podpowiedź nie losuje**: bierze rozwiązanie z generatora i pokazuje jedną krawędź (albo krzyczy,
  że postawiona krawędź nie mieści się w rozwiązaniu). „Sprawdź" koloruje nadmiary na czerwono,
  komplety na zielono i sygnalizuje otwarte końce, rozgałęzienia i dwie pętle — liczy zasady, nie
  podgląda rozwiązania. Sterowanie: tapnięcie kręci stanami po kolei, przeciągnięcie palcem maluje
  dalej, mysz ma lewy/prawy przycisk, a strzałki prowadzą kursor. **Domyślnie motyw ciemny**,
  bo pulpit note jest ciemny i gierka ma wyglądać jak jego część; jasny (ten z specyfikacji)
  zostaje w Ustawieniach → Motyw i przeżywa odświeżenie razem z resztą preferencji. Gwiazdki,
  rekordy poziomów,
  zagadka dnia z ziarna daty i wznawianie partii po odświeżeniu siedzą w `localStorage`;
  `#testy` w adresie (albo guzik w menu) odpala wewnętrzne testy diagnostyczne. Ten sam schemat co
  przy Hashim: plik w `deploy/copy-standalone.js`, okno renderuje ramkę z `srcDoc`, a logika gry
  jest wyciągana z pliku do testów (`slitherlinkLogika.test.ts`).
- **Mastermind odgaduje tajny kod znacznikami, nigdy pozycjami.** `mastermind.html` (zero
  zależności) to klasyczne Mastermind: komputer losuje kod kolorów (`crypto.getRandomValues`,
  równomierny rozkład przez odrzucanie reszt modulo), a gracz w ograniczonej liczbie prób odgaduje
  jego dokładną kolejność. Po każdej próbie dostaje czarne znaczniki (kolor i pozycja) i białe
  (kolor tak, pozycja nie), a algorytm liczy je w dwóch etapach: najpierw trafienia idealne z
  oznaczeniem wykorzystanych pozycji, potem liczniki wystąpień kolorów z reszty — więc powtórzone
  kolory nigdy nie są zaliczane podwójnie (przykład ze specyfikacji: kod
  czerwony–czerwony–niebieski–zielony vs propozycja czerwony–niebieski–czerwony–żółty daje
  1 czarny i 2 białe). Kolejność znaczników nie ujawnia, który kolor trafił. Cztery poziomy (Łatwy 3·5·10, Normalny 4·6·10,
  Trudny 5·7·10, Ekspert 6·8·12 — pozycje·kolory·próby) i trzy tryby: Klasyczny (powtórki
  dozwolone), Bez powtórzeń (generator tasuje pulę kolorów, a paleta szarzeje zużyte kolory
  i blokuje duplikaty) oraz Wyzwanie (losowa długość, paleta i liczba prób, bez podpowiedzi,
  punkty ×1,5). Podpowiedzi dają jedną prawdziwą informację o kodzie (czy kolor występuje, czy
  się powtarza, co stoi na jednej pozycji, ile jest różnych kolorów) i nigdy się nie sprzeczają.
  Punktacja jest deterministyczna: baza za poziom + premia za niewykorzystane próby + premia za
  szybkość − kara za podpowiedzi; punkty dopisują się tylko przy wygranej, więc resetowanie tej
  samej gry nic nie daje. Statystyki osobno na każdy tryb (gry, wygrane/przegrane, skuteczność,
  najlepszy czas poziomu, średnia prób, podpowiedzi, najdłuższa seria), wznawianie partii po
  odświeżeniu (wiersze, bieżący wiersz, czas, licznik podpowiedzi), motyw ciemny domyślny
  (jasny w Ustawieniach), paleta klasyczna i daltoników (Okabe–Ito) z opcjonalnymi symbolami
  na pionkach, dźwięk z oscylatorów, długie przytrzymanie czyści pole, klawiatura 1–8/strzałki/
  Enter/Ctrl+Z. Instrukcja ma interaktywny przykład znaczników; `#testy` w adresie (albo guzik
  w Ustawieniach) odpala wewnętrzną diagnostykę. Ten sam schemat co przy Hashim i Slitherlinku:
  plik w `deploy/copy-standalone.js`, okno renderuje ramkę z `srcDoc`, a logika gry jest
  wyciągana z pliku do testów (`mastermindLogika.test.ts`).
- **Unblock Me uwalnia czerwony klocek przez wyjście.** `unblock-me.html` (zero zależności) to
  klasyczne Unblock Me na planszy 6×6: klocki jeżdżą wyłącznie wzdłuż swojej osi, nie da się ich
  obracać ani przejeżdżać przez inne, a czerwony musi wyjechać nyciem w prawej krawędzi planszy.
  Plansze powstaje z losowego rozmieszczenia sprawdzanego solverem BFS (haszowane stany kanoniczne,
  jedno pociągnięcie = jeden ruch niezależnie od liczby pól); gdy generator wyczerpie budżet,
  sięga po pulę plansz zweryfikowanych solverem — gracz nigdy nie dostaje planszy bez
  potwierdzonego rozwiązania. Podpowiedzi i tryb „Rozwiązanie krok po kroku" (następny/poprzedni,
  auto-odtwarzanie do zatrzymania, duch docelowej pozycji) liczy solver z bieżącej pozycji, więc
  zawsze są zgodne z optimum. Cztery poziomy (Łatwy/Normalny/Trudny/Ekspert) z zakresami ruchów
  odpowiadającymi zmierzonej złożoności 6×6 — pomiar na 6300 konfiguracjach pokazał sufit około
  18 ruchów przy liczeniu pociągnięcia o kilka pól jako jednego ruchu, więc progi odpowiadają
  tej rzeczywistej złożoności, a najgłębsze plansze (Ekspert) wyselekcjonowano solverem.
  Sterowanie na Pointer Events (`pointerdown/move/up/cancel`, `touch-action: none`) z gumowym
  oporem poza dozwolonym zakresem, odrzuceniem niemożliwego ruchu i przyskoczeniem do siatki;
  jeden ruch = jedno pociągnięcie licznikowi. Postęp (odblokowane plansze, powtórki), statystyki,
  deterministyczna punktacja (baza + premia za optimum i szybkość − kara za podpowiedzi, zero po
  rozwiązaniu) i wznawianie partii po odświeżeniu siedzą w `localStorage`; motyw jasny kremowy
  domyślny (ciemny guzikiem w pasku), dźwięk z oscylatorów, `prefers-reduced-motion` wygasza
  animacje; instrukcja ma interaktywny przykład na planszy 4×4; `#testy` w adresie (albo guzik
  w Statystykach) odpala 20 testów diagnostycznych. Ten sam schemat co przy Mastermindzie:
  plik w `deploy/copy-standalone.js`, okno renderuje ramkę z `srcDoc`, a logika gry jest
  wyciągana z pliku do testów (`unblockmeLogika.test.ts`).
- **Flappy Bird przelatuje przez szczeliny jednym tapnięciem.** `flappy-bird.html`
  (zero zależności) to klasyczny Flappy Bird: ptak sam leci w prawo, grawitacja ciągnie go
  w dół, a każde dotknięcie (albo spacja / ↑) daje dokładnie jeden impuls w górę —
  przytrzymanie palca milczy. Symulacja idzie stałym krokiem 1/128 s z akumulatorem
  czasu i obcięciem frame'u po uśpieniu karty (50 ms), więc lot przy 30/60/90/120 Hz
  jest bajt w bajt taki sam (test krzyżowy na 32/64/128 klatkach). Kolizja to koło ptaka
  (promień 13, mniejszy niż rysowany 17 — uczciwiej) kontra prostokąty rur testem
  najbliższego punktu; sufit i ziemia też zabijają, zgodnie z zasadami. Generator losuje
  środek szczeliny w bezpiecznym zakresie (46 nad, 60 pod) z limitem skoku względem
  poprzedniej rury (maxSkok proporcjonalny do odstępu, sufit 185), więc niemożliwych
  konfiguracji nie powstaje, a odstępy par rur trzymają `odstep` przy każdej prędkości.
  Trudność: Łatwy/Normalny/Trudny z własnymi progami startowymi, parametry płynnie
  zjeżdżają do maksimów przy 60 punktach i dalej nie rosną. Punkt raz na parę rur
  (linia = środek rury), popup +1 i puls wyniku; rekord, gry, punkty, średnia, liczba
  rekordów, ostatni wynik, trudność i dźwięk w `localStorage`. Sterowanie: Pointer
  Events z `touch-action: none` (jedno dotknięcie = jeden impuls), P/Esc pauza, M dźwięk;
  `visibilitychange` pauzuje grę i zeruje akumulator, więc powrót do karty nie robi
  skoku pozycji. Dźwięk z oscylatorów Web Audio (impuls, punkt, zderzenie, koniec,
  rekord) aktywowany przy pierwszej interakcji; `prefers-reduced-motion` gasi flash
  i kołysanie. 23 testy diagnostyczne w przeglądarce (`#testy` albo guzik w
  Statystykach), logika gry wyciągana z bloku LOGIKA (`flappybirdLogika.test.ts`).
  Ten sam schemat co przy Unblock Me: plik w `deploy/copy-standalone.js`, okno
  renderuje ramkę z `srcDoc`.
- **Gomoku stawia pięć pionków w linii na planszy 15×15.** `gomoku.html` (zero zależności) to
  klasyczne Gomoku: czarne ruszają pierwsze, a linia pięciu (albo więcej) w poziomie, pionie
  lub po skosie wygrywa — freestyle, więc linia sześciu też wygrywa i cała linia jest
  podświetlana; remis to pełna plansza bez linii. AI działa na trzy trudności: najpierw ruch
  wygrywający, potem blokada wygrywającego ruchu przeciwnika — obowiązkowe na każdej
  trudności. Łatwy dobiera ruch z szumem po samych atutach, Normalny waży atut + 0,9 obrony,
  Trudny dosuwa przeszukiwanie alfa-beta (głębokość 4, rozgałęzienie 8 kandydatów z
  heurystyki); pełna partia Trudny kontra Trudny liczy około 5 ms na ruch. Ocenę pozycji
  robią wzory linii (długość × otwarte końce) z wagą obrony 0,9, a zamknięta czwórka i
  otwarta trójka ważą tyle samo — obie są ruchem wymuszonym. Tryby: vs komputer (gracz czarnymi,
  trudność przełączana w trakcie gry) i vs gracz (dwie osoby na jednym ekranie).
  Cofnij zdaje parę ruchów w trybie vs komputer, a niedokończona partia (historia ruchów)
  wznawia się po odświeżeniu — historia ze zwycięstwem jest odrzucana, nie wznowiona.
  Drewniana plansza ze słojami z ustalonego ziarna, gwiazdy hoshi, czerwony znacznik ostatniego
  pionka i pulsująca linia zwycięstwa; `prefers-reduced-motion` gasi puls i wjazd pionka.
  Sterowanie: Pointer Events z `touch-action: none` i klawiatura (strzałki + Enter/spacja,
  U cofa, N zaczyna od nowa, M dźwięk); dźwięk z oscylatorów Web Audio. 21 testów
  diagnostycznych w przeglądarce (`#testy` albo guzik w Statystykach), logika gry wyciągana
  z bloku LOGIKA (`gomokuLogika.test.ts`). Ten sam schemat co przy Unblock Me: plik w
  `deploy/copy-standalone.js`, okno renderuje ramkę z `srcDoc`.
- **Neon Dreams to klasyczny pinball w neonowym wydaniu.** `neon-dreams.html` (zero zależności,
  otwiera się z dysku i działa offline) to stół 420 × 720 z plunżerem ładowanym przytrzymaniem
  spacji, trzema bumperami (100 pkt), dwoma slingshotami (50 pkt), czterema tarczami po bokach
  (500 pkt), słupkiem na środku i bramką jednokierunkową przy korytarzu wyrzutowym. Komplet tarcz
  daje bonus +2500 i podnosi mnożnik aż do x5; mnożnik obejmuje całą punktację w partii, a rekord
  siedzi w `localStorage`. Fizyka idzie stałym krokiem 1/240 s z akumulatorem: grawitacja, tarcie,
  kolizje kapsułkowe ścian i band oraz kołowe bumperów, tarcz i słupka; flippery obracają się z
  prędkością kątową i przekazują piłce prędkość punktu styku, więc kopia zależy od miejsca
  trafienia, a nie od klawisza. Kula ma 3 życia, wąski dół między flipperami pozwala spaść
  środkiem, a bramka przy wyrzutni przepuszcza tylko w górę. Oprawa: gradienty, gwiazdy, neonowe
  poświaty, pulsujące bumpery, cząsteczki, ślad piłki, wstrząs ekranu, komunikaty punktów i ekran
  GAME OVER; dźwięki z oscylatorów WebAudio (`M` wycisza). Sterowanie: `←`/`A`/`LShift` i `→`/`D`/`RShift` flippery,
  `SPACE` (przytrzymanie = mocniejszy strzał), `R` restart, `M` dźwięk; na dotyku przyciski
  `FLIP`/`LAUNCH`. Okno w pulpicie renderuje ramkę z `srcDoc` (`neondreams`, 520 × 780); plik jest
  w `deploy/copy-standalone.js`, a migracja `036_neon_dreams.sql` dokłada ikonę do folderu „Gry”.
  Gra sama skaluje stół do ramki w pętli, więc nagłówek ze statystykami może się zawinąć, a całość
  i tak mieści się w oknie bez przycięcia. Bramka przy wylocie korytarza jest pochyłą rampą:
  piłka spadająca z góry zjeżdża po niej w lewo nad ściankę i wraca na stół, zamiast zawisać
  w kącie (dodatkowo czujnik zastoju w wylocie po 1,2 s popycha ją do planszy).
- **Stół wygląda jak grafik, nie jak diagram.** Szare korytarze po bokach, czerwone koło zębate
  pośrodku, zielone gumowe bandy, krwiste bryzgi, pierścień rzymskich cyfr wokół koła i wioska
  z kościółkiem pod księżycem. Koło nie jest dekoracją: kręci się, a uderzenie dostaje od niego
  prędkość styczną obrzeża, więc kula oblizująca koło wypada tam, gdzie wiezie ją obrót.
- **Mechaniki trzymają się rysunku.** Bank pięciu tarcz po lewej (pochylony 18°, zaczyna się 48 px
  od ściany, żeby tor orbit został przejezdny), bank GRAIL po prawej, drabinka R-I-P jako okrągłe
  lampy, wsady ½ ⅓ ¼ w środku stołu — komplet podnosi mnożnik bonusa do ×4. Plus szukanie kuli:
  nieruchoma kula po dwóch sekundach dostaje kopnięcie, więc żadna kieszeń nie zatrzyma partii.
- **Fantazja jest w widoku.** Lot kuli, pękające bąbelki, iskry z band i liczby punktów rysuje
  widok na podstawie tego, co logika zapisała w wyniku strzału (`ShotOutcome` w bąbelkach,
  raport `last` w bilardzie). Animacja nie ma więc własnych stanów do zepsucia i nie zmienia
  reguł gry, a `prefers-reduced-motion` wygasza ją całą.
- **Jeden bilard, dwa rysunki.** Fizyka stołu (`games/billiards/billiards.ts`: zderzenia, tarcie,
  łuzy, przymiar z kulą-duchem) jest wspólna. 2D rysuje ją w SVG z góry, 3D w three.js — ta sama
  kulka wpada tam i tam do tej samej łuzys. three.js doczytuje się osobnym chunkiem dopiero po
  openieniu Bilarda 3D, więc reszta pulpitu nie płaci 137 kB gzipa za scenę, której nie otworzyła.
- **3D bez WebGL nie wywraca okna.** Silnik rysowania jest w `try/catch`; bez kontekstu bilard
  mówi, że nie ma czym rysować, i podpowiada wersję 2D.
- **Bilard 3D: celujesz dotknięciem albo myszą, naciągasz w dół.** Dotknięcie sukna lub ruch
  myszy ustawia kierunek od razu (na telefonie nie trzeba zgadywać kąta), w bok obraca kij,
  w dół ładuje siłę — a suwak, kółko i strzałki pokazują tę samą wartość. Spacja/Enter uderza,
  prawy przycisk lub dwa palce obracają kamerę (szczypanie przybliża), przechodząc w „Własny”
  bez skoku kadru (`poseFromPosition`).
- Saper pierwszego kliknięcia nie zabija: miny są rozkładane dopiero po nim, poza klikniętym polem
  i jego sąsiedztwem. Kółko i krzyżyk ma przeciwnika „łatwy" (losuje, wygrywa jeśli może) i „trudny"
  (minimax, nie do pokonania — najwyższy wynik to remis).

## Konta

```bash
npm run cli -- list                          # kto jest
npm run cli -- set-password ala <hasło>      # reset (i odblokowanie) — wygasza sesje
npm run cli -- lock ala                      # zablokuj konto i wszystkie sesje
npm run cli -- remove ala                     # usuń konto, jego dane i foldery plików na dysku
npm run cli -- adopt ala ola                 # przenieś CAŁE dane między kontami
npm run cli -- seed ala                      # daj kontu startowy pulpit
npm run cli -- sessions ala                  # otwarte sesje
npm run cli -- prune                         # posprzątaj rozmowy bez członków i obrazy dokumentów, które nigdy nie wpięły się w akapit
```

Konto `wincyj` tworzy migracja `002` i przejmuje wszystko, co powstało przed kontami.
Jest zablokowane, dopóki nikt nie ustawi mu hasła na serwerze — to jedyny sposób, żeby
odzetnieć dawne notatki bez logowania się "w czyjeś konto".

## Dodanie aplikacji

1. wpis w `shared/manifest.js` (`APPS`; gra additionally w `GAMES`, wtedy ląduje w folderze „Gry"
   zamiast na pulpicie i paskach),
2. folder `frontend/src/apps/<id>/` z komponentem i własnym `*.test.tsx`,
3. jedna linia w `APP_VIEWS` (i jedna w ikonie) w `frontend/src/shell/registry.tsx`,
4. migracja dokładająca ikonę na **istniejące** pulpity — inaczej nikt, kto już sobie poukładał
   pulpit, nie miałby czym otworzyć nowej aplikacji (patrz `004_files_icon.sql`, a dla gierek
   `011_games.sql`, które dokładają cały folder).

Ikona wskazująca na usuniętą aplikację nie wywali pulpitu — dostajesz okno z komunikatem.

## Wdrożenie

`npm run build` buduje pulpit, a potem `deploy/copy-standalone.js` dokłada samodzielne gry (jeden
plik HTML) do `frontend/dist` — backend serwuje je jak każdy inny zasób statyczny, więc trafiają
na serwer razem z resztą frontu i nie potrzebują własnego vhosta.

`deploy/` zawiera jednostkę systemd, vhost nginx i `install.sh`. Podstawowe hasło nginxa
zostało wyłączone razem z wprowadzeniem kont — bramką jest teraz ekran logowania.
Patrz `deploy/README.md`.
