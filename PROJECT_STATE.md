# PROJECT_STATE

Projekt: **note** — pulpit w przeglądarce (okna, dock, launcher) z aplikacjami: kalkulator,
notatnik (wiele zakładek + wyszukiwarka), karteczki, pliki (wrzucanie, pobieranie,
współdzielenie zasobów między kontami), czaty (rozmowy 1:1 i grupy, edycja wiadomości do 5 minut,
zdjęcia w wiadomościach, emotikonki, znak na ikonie), tłumacz (strumień tokenów, odczyt zdjęć,
ustawienia trzymane na koncie — tłumaczy serwis stojący pod `trans.wincyj.pl`, nie własny backend)
oraz **workspace** (dokument pisany razem z innymi kontami: akapity z czcionką, wielkością,
akcentami i obrazami, zapraszanie `read`/`edit`, log zmian zamiast gniazd, czat dołączony do
zaproszonych — na telefonie dokument i czat jako dwie zakładki), **NOTE Architect** (edytor
diagramów architektury systemów IT: projekty z wieloma diagramami, biblioteka 151 elementów,
konektory z portami, kontenery, warstwy, undo/redo, autosave, wersje, udostępnianie owner/edit/read,
eksport PNG/SVG/JSON, szablony, synchronizacja bez gniazd jak w Workspace) oraz **NOTE IcePanel**
(środowisko C4: jeden model architektury — elementy, relacje, hierarchia — i wiele widoków
kontekst/kontenery/komponenty/kod z nawigacją w obie strony, eksploratorem, walidacją,
Dependency Explorerem, szablonami, dokumentacją i udostępnianiem).

## Stan

| Element | Status |
|---|---|
| Backend (Express + SQLite, migracje, API) | gotowy, 285 testów |
| Konta: rejestracja, logowanie, sesja 10 dni, dane oddzielone po `user_id` | gotowy, działa |
| Shell pulpitu (siatka ikon, foldery, okna, dock, launcher, menu) | gotowy, testy jednostkowe i integracyjne |
| Zmiana kształtu okna przeciągnięciem dolnego prawego rogu (wszystkie aplikacje, granice w `windowStore`) | gotowy, **wdrożony**, testy + próba w Chromium na produkcji |
| Kalkulator | gotowy (logika jako czyste funkcje + klawiatura) |
| Notatnik (zakładki, autosave, szukanie, sortowanie) | gotowy |
| Karteczki (CRUD, kolory, przypinanie, szukanie, sortowanie) | gotowy |
| Pliki (zasoby, drag & drop, pobieranie, zmiana nazw, udostępnianie read/edit, czasowo ograniczone linki publiczne, widoczny przycisk Link) | gotowy, **wdrożony 2026-12-21** |
| Czaty (1:1 i grupy, wiadomości, okno edycji 5 min, nieprzeczytane, znak na ikonie) | gotowy, działa |
| Workspace (dokument + udostępnianie + log zmian + czat dokumentu) | gotowy, **wdrożony 2026-12-04**, sprawdzony na publicznym HTTPS |
| NOTE IcePanel (model C4: jeden model, wiele widoków, nawigacja C1–C4, eksplorator, walidacja, dependencje, szablony, dokumentacja, udostępnianie) | gotowy, **wdrożony 2026-12-14**, poprawki behawioralne review wdrożone 2026-12-21 |
| Klik w nazwę rozmowy dokumentu w Czatach otwiera Workspace na tym dokumencie (`Conversation.workspace_id`) | gotowy, **wdrożony 2026-12-07**, sprawdzony na produkcji (konta tymczasowe usunięte) |
| Workspace na telefonie: `Dokument` / `Czat` jako osobne zakładki + licznik przy wiadomości | gotowy, **wdrożony 2026-12-04**, sprawdzony w Chromium 390×844 na produkcji |
| Adres w akapicie zostaje linkiem — każdą drogą schowka, wpisany palcami i taki, który leży w bazie literami (klik → nowa karta, chyba że kursor stoi w akapicie) | gotowy, **wdrożony 2026-12-07** (dziesiąty raz tego dnia), sprawdzony w Chromium na produkcji |
| Pusty wiersz na końcu dokumentu zawsze: po wpisaniu tekstu (także po wyjściu z linii bez Enter), po wklejeniu, po obrazie | gotowy, **wdrożony 2026-12-07** (drugi raz tego samego dnia) |
| Wpisy dokumentu rozdzielone nitką i oznaczone `›` przy lewym marginesie; odnośnik w jednym kolorze (`--link`) w dokumencie i w czacie | gotowy, **wdrożony 2026-12-07** |
| Pusty ekran dokumentu na telefonie: `Nowy dokument` + `Dokumenty` w zasięgu palca | gotowy, sprawdzony w Chromium (usuwanie ostatniego dokumentu z UI) |
| Edytor akapitowy: czcionka, wielkość, B/I/U/S, kolory, nagłówki, listy, wyrównanie, obrazy | gotowy, testy na DOM (jsdom) |
| Synchronizacja bez gniazd: zapis po 500 ms, log zmian co 2 s (~2,5 s do cudzej zmiany) | gotowy, testy |
| Tłumacz (dwa panele, strumień tokenów, auto-wykrywanie języka, OCR zdjęcia, ustawienia na koncie) | gotowy, działa — sprawdzony na żywym modelu |
| Zdjęcia w czacie (wrzucanie, miniatury, powiększanie, sprzątanie) + emotikonki | gotowy, działa |
| Zdjęcie zmniejszane w przeglądarce przed wysyłką (1600 px, kilkaset kB zamiast 5–12 MB) | gotowy, **wdrożony** |
| Klikalny adres w wiadomości, otwiera się w nowej karcie | gotowy, **wdrożony** |
| Wiersz wątku nie zwija się pod zdjęciami (telefon: rozmowa nie nachodzi na siebie) | gotowy, **wdrożony** |
| Jeden przewijany element w oknie czatu (wątek) — bez drugiego scrolla ramki | gotowy, sprawdzony 320–600 px |
| Układ na telefon (ikony w przepływie, aplikacja na cały ekran, pasek na dole, safe area) | gotowy, testy |
| Notatnik na telefonie (osobny ekran listy i osobny ekran notatki) | gotowy, działa |
| Gry: Wężyk, Tetris, Bąbelki, 2048, Saper, Pamięć, Kółko i krzyżyk, Bilard 2D, Bilard 3D, Pinball, Arkanoid, Galaga, Graveyard, Hexagon (folder „Gry") | gotowy, działa |
| Boulder Dash — jaskinia 16×16 w jednym pliku HTML w ramce (jak Graveyard): 100 poziomów o narastającym trudzie, głazy spadają wyłącznie w dół, potwory biegają tunelami przy diamentach, krzyżyk dotykowy | gotowy, **wdrożony 2026-12-11**, migracja 021 na ośmiu pulpitach |
| Pipe Mania — układanie rur w jednym pliku HTML w ramce (jak Boulder Dash): ciecz płynie grafem połączeń, 4 rodzaje rur, obrót widoczny na rurze w tacce przed postawieniem, usuwanie długim przytrzymaniem lub prawym przyciskiem, kafelki i miedziane rury rysowane proceduralnie, 32 poziomy z gwiazdkami, tryby kampania/klasyczny/relaks/wyzwanie | gotowy, **wdrożony**, migracja 022 |
| Slitherlink (Fences, Loopy) — jedna zamknięta pętla w jednym pliku HTML w ramce (jak Hashi): generator składa pętlę z rosnącego zbioru pól, czyta z niej liczby, wycina wskazówki dowodząc solverem jednoznaczności (budżet węzłów i łącznej pracy, nie zegar), 4 poziomy 5×5–10×10, trzy stany krawędzi, podpowiedzi z rozwiązania, gwiazdki/rekordy/zagadka dnia w `localStorage`, testy diagnostyczne w przeglądarce | gotowy, testy logiki + próba w Chromium 390×844 i w oknie pulpitu, migracja 024 |
| Mastermind — odgadnij tajny kod kolorów w jednym pliku HTML w ramce (jak Slitherlink): znaczniki liczone w dwóch etapach (trafienia idealne, potem liczniki kolorów z reszty — powtórki nigdy nie liczone podwójnie), 4 poziomy 3·5·10 / 4·6·10 / 5·7·10 / 6·8·12, trzy tryby (Klasyczny, Bez powtórzeń, Wyzwanie z losową konfiguracją i mnożnikiem punktów ×1,5), podpowiedzi zawsze prawdziwe, deterministyczna punktacja, statystyki osobno na tryb, wznawianie partii po odświeżeniu, paleta daltoników (Okabe–Ito) i symbole na pionkach, testy diagnostyczne w przeglądarce | gotowy, testy logiki + próba w Chromium 900×860 i 390×844 z dotykiem, migracja 025 |
| Unblock Me — uwolnij czerwony klocek w jednym pliku HTML w ramce (jak Mastermind): generator losowych plansz sprawdzanych solverem BFS (kanoniczne haszowane stany, pociągnięcie o kilka pól = 1 ruch), pula 10 zweryfikowanych solverem plansz (opt 14–21) jako awaria generatora, podpowiedzi i rozwiązanie krok po kroku liczone z bieżącej pozycji, 4 poziomy o zakresach odpowiadających zmierzonej złożoności 6×6 (losowe rozmieszczenia zamykają się przy ~18 ruchów; pomiar: 6300 konfiguracji), Pointer Events z gumowym oporem, odrzucaniem niemożliwych ruchów i snapem do siatki, deterministyczna punktacja, statystyki i postęp w `localStorage`, wznawianie partii, instrukcja z interaktywnym przykładem 4×4, testy diagnostyczne w przeglądarce | gotowy, testy logiki + próba w Chromium 900×860 i 390×844 z dotykiem, migracja 026 |
| Flappy Bird — przelatywać przez szczeliny w jednym pliku HTML w ramce (jak Unblock Me): fizyka w stałym kroku 1/128 s z akumulatorem i obcięciem frame'u po uśpieniu karty (lot identyczny bajt w bajt przy 30/60/90/120 Hz), kolizja koła ptaka z prostokątami rur, generator ze bezpiecznym zakresem szczeliny i limitem skoku względem poprzedniej rury, trzy trudności z sufitem progresji przy 60 punktach, punkt raz na parę rur, statystyki i dźwięk w `localStorage`, pauza przy przełączeniu karty, dźwięk z oscylatorów Web Audio, 23 testy diagnostyczne w przeglądarce | gotowy, testy logiki + próba w Chromium 900×860 i 390×844 z dotykiem oraz na produkcji (HTTPS), migracja 027 |
| Hashi (Hashiwokakero) — gra o mostach w jednym pliku HTML w ramce (jak Pipe Mania): generator najpierw układa sieć mostów, potem czyta z niej liczby, solver dowodzi jednoznaczności (backtracking + propagacja, budżet węzłów zamiast zegara), 4 poziomy 5–50 wysp, zagadka dnia z ziarna daty, podpowiedzi liczone solverem, gwiazdki/rekordy/seria dni w `localStorage` | gotowy, testy logiki + próba w Chromium 390×844, migracja 023 |
| NOTE Architect — edytor diagramów architektury IT (biblioteka 151 elementów w 10 kategoriach + własne kształty projektu, konektory proste/ortogonalne/Bezier/łamane z końcówkami UML i przeciąganiem końców na inny punkt styku — po pięć kotwic na boku i cztery rogi (TASK-002…005),
tekstem elementu nad/w środku/pod nim (TASK-006) i czterema motywami apki z menu
na pasku górnym (TASK-007), kontenery zagnieżdżone, warstwy, inspektor pól per typ, undo/redo, autosave + szkic awaryjny, historia 30 wersji, udostępnianie owner/edit/read egzekwowane po stronie serwera, eksport PNG/SVG/JSON + import, 18 szablonów, autosave, synchronizacja poll + obecność z kursorami, konflikt wersji 409 z jawną decyzją) | gotowy, testy + próba w Chromium, migracja 029 |
| Build produkcyjny (`frontend/dist`, 454 kB / 151 kB gzip; three.js osobnym chunkiem, Workspace dokłada ~35 kB / 11 kB gzip) | przechodzi |
| Wdrożenie `https://note.wincyj.pl` | **działa**, certyfikat do 2027-02-07 |

Testy: `npm test` → 1961 przechodzi (backend 390, frontend 1571). `npm run lint` → czysto.

Migracja `021_boulder_dash.sql` (ikona „Boulder Dash" na istniejące pulpity) przećwiczona w
`db.test.js` (pętla `DOKŁADANE_GRY`), a przed restartem na serwerze zrobiona kopia `VACUUM INTO`
z `integrity_check: ok`. **Wdrożona 2026-12-11** — na serwerze osiem ikon (po jednej na pulpit),
`integrity_check: ok`, `/boulder-dash.html` oddaje się z HTTP 200.

Migracja `022_pipe_mania.sql` (ikona „Pipe Mania" na istniejące pulpity) przećwiczona w
`db.test.js` (pętla `DOKŁADANE_GRY`), a przed restartem na serwerze zrobiona kopia `VACUUM INTO`
z `integrity_check: ok`. `/pipe-mania.html` oddaje się z HTTP 200.

Migracja `023_hashi.sql` (ikona „Hashi" na istniejące pulpity) przećwiczona w `db.test.js`
(pętla `DOKŁADANE_GRY`). Plik `hashi.html` dokłada się do frontu w `deploy/copy-standalone.js`
i serwowany jest pod `/hashi.html`.

Migracja `024_slitherlink.sql` (ikona „Slitherlink" na istniejące pulpity) przećwiczona w
`db.test.js` (ta sama pętla `DOKŁADANE_GRY` plus wykreślenie ikon i migracji w `pretendNo*`,
żeby test porównywał folder do stanu z dnia migracji). Plik `slitherlink.html` dokłada się do
frontu w `deploy/copy-standalone.js` i serwowany jest pod `/slitherlink.html`.

Migracja `025_mastermind.sql` (ikona „Mastermind" na istniejące pulpity) przećwiczona w
`db.test.js` (ta sama pętla `DOKŁADANE_GRY` plus `mastermind` w listach `pretendNo*`). Plik
`mastermind.html` dokłada się do frontu w `deploy/copy-standalone.js` i serwowany jest pod
`/mastermind.html`.

Migracja `026_unblock_me.sql` (ikona „Unblock Me" na istniejące pulpity) przećwiczona w
`db.test.js` (ta sama pętla `DOKŁADANE_GRY` plus `unblockme` w listach `pretendNo*`). Plik
`unblock-me.html` dokłada się do frontu w `deploy/copy-standalone.js` i serwowany jest pod
`/unblock-me.html`.

Migracja `029_architect.sql` (osiem tabel NOTE Architect + ikona „Architekt" na istniejące pulpity
tym samym strażnikiem NOT EXISTS co 019) przećwiczona w `db.test.js` (lista migracji, dok, archiwum)
oraz pełnym zestawem testów API (26 przypadków: CRUD, role, konflikty wersji, historia, log zmian,
obecność, własne kształty, separacja kont). Przed restartem na serwerze — kopia `VACUUM INTO`
z `integrity_check: ok`, tak jak przy 019. **Wdrożona 2026-12-13** — na serwerze osiem ikon
(po jednej na pulpit) i szesnaście slotów (po dwa na konto), `integrity_check: ok`, konta próbne
usunięte po próbie.

Zasada warsztatowa ustalona z człowiekiem (2026-12-14): **po każdym domkniętym zadaniu agent sam
robi `./deploy/push.sh` + restart serwisu + `git push`** — bez pytania. Dotyczy też następnych
sesji.

Poprawki review NOTE IcePanel (2026-12-21): `push.sh` przez publiczny adres, kopia
`/home/ubuntu/backups/note-przed-icepanel-review-2026-12-21T22-25-34-574Z.db` (`integrity_check: ok`),
restart serwisu i ponowna kontrola bazy (`integrity_check: ok`). Produkcyjna próba: niepoprawny model →
400, stary `base_rev` przy restore → 409, poprawny restore → 200, Viewer `/shareable` → 403. Konta
testowe usunięte; w bazie pozostał jeden pierwotny projekt IcePanel.

Poprawki behawioralne IcePanel po review produktu (2026-12-21): kopia
`/home/ubuntu/backups/note-przed-icepanel-behavior-2026-12-21T22-49-22-946Z.db`
(`integrity_check: ok`), restart i ponowna kontrola bazy. Produkcyjna próba: system pod osobą → 400,
`external_system` jako korzeń → 200, powtórzony find-or-create zwraca ten sam widok, Viewer przy
braku widoku → 403, przy istniejącym widoku → 201. Konta testowe usunięte; został jeden pierwotny
projekt IcePanel.

Wdrożenie czasowo ograniczonych linków plików na `https://note.wincyj.pl` (2026-12-21): `push.sh`
przez publiczny adres, przed restartem kopia
`/home/ubuntu/backups/note-przed-linkami-2026-12-21T21-26-57-749Z.db` (`integrity_check: ok`).
Migracja `031_file_download_links.sql` została nałożona, serwis aktywny, baza po restarcie też ma
`integrity_check: ok`. Próba na produkcji z tymczasowym kontem: zwykły anonimowy `/api/files/:id`
→ 401, nowy publiczny link → 200 i identyczne bajty, po wymuszeniu wygaśnięcia → 404. Konto testowe
usunięto; `file_download_links` wróciło do zera.

Naprawa uploadu plików (2026-12-21): frontend wysyłał surowy body jako POST, podczas gdy endpoint
plików przyjmuje PUT; parser JSON próbował wtedy odczytać bajty pliku i zwracał błąd JSON. `uploadRaw`
dostał opcjonalny method (`POST` domyślnie dla czató/obrazów), a `filesApi` wysyła PUT. Dodano test
regresji tej metody oraz widoczny przycisk **Link** przy każdym pliku. Wdrożone na produkcji; próba
PUT → utworzenie linku → anonimowe pobranie 200 przeszła, konto testowe usunięte.

Wdrożenie NOTE Architect na `https://note.wincyj.pl` (2026-12-13): `push.sh` przez publiczny adres
(`wg0` stał), kopia bazy `note-przed-architektem-*.db` przed restartem, vhost nginx odświeżony
`install-https.sh` (addytywny `location` dla trasy zapisu diagramu, `client_max_body_size 5m`),
restart serwisu = migracja 029. Próba w Chromium na produkcji: 28 sprawdzeń OK (rejestracja, ikona,
projekt, edytor, konektor z portu, cofanie, zapis, trwałość po odświeżeniu, udostępnianie Viewerowi,
zapis Viewera odrzucony 403, czysta konsola). Regresja: wszystkie API zwracają 401 anonimowo,
gry standalone działają, ikony wyłącznie po jednej na pulpit.

Wdrożenie NOTE IcePanel na `https://note.wincyj.pl` (2026-12-14): `push.sh` przez publiczny adres
(`10.8.0.1` nie odpowiada, `wg0` nie stał), kopia bazy `note-przed-icepanel-2026-12-13T23-51-51.db`
(`VACUUM INTO`, `integrity_check: ok`) przed restartem. Migracja `030_icepanel.sql` (siedem tabel +
ikona „IcePanel” na istniejące pulpity, strażnik NOT EXISTS jak 019/029) przećwiczona na kopii
produkcyjnej: `integrity_check: ok`, osiem ikon (po jednej na pulpit), szesnaście slotów (dock +
launcher na konto), drugie otwarcie bez zmian, `architect_projects` nietknięte. Vhost odświeżony
`install-https.sh` (addytywny `location` dla `PUT /api/icepanel/projects/<id>/model|views/<id>`,
`client_max_body_size 5m`), restart serwisu = migracja 030.

Próba w Chromium na produkcji: 31 sprawdzeń OK (rejestracja, ikona, ekran projektów, projekt z
szablonu e-commerce, okruszki «Krajobraz / Platforma e-commerce», badge C1, elementy na płótnie,
dwuclk w eksploratorze → C2 z kontenerami, powrót o poziom → C1, edycja nazwy + Ctrl+S + trwałość
po odświeżeniu [jeden model], udostępnianie Viewerowi, brak eksploratora u Viewera, zapis Viewera
odrzucony 403, API Architekta 200, API IcePanel anonimowo 401, czysta konsola). Po próbie: wszystkie
konta testowe usunięte (`npm run cli -- remove`), na serwerze zero sierot (`icepanel_projects: 0`),
`users` wróciło do ośmiu, `desktop_items` 268 (260 + osiem ikon), `favorites` 144 (128 + szesnaście).

Dwie usterki złapała próba w przeglądarce i naprawiono przed drugą próbą: (1) wiersze zagnieżdżone
eksploratora dziedziczyły akcje rodzica (klik w kontener zaznaczał system) — każdy wiersz liczy teraz
swoje akcje ze swojego id; (2) powrót o poziom z C2 korzenia systemu pomijał kontekst (C1) — cofa się
teraz schodek po schodku. Przy okazji ekran błędu `init()` dostał przycisk „Spróbuj ponownie”
(chwilowy limit nginx nie może być wyrokiem).

Migracja `019_workspace.sql` (pięć tabel + ikona „Workspace" na istniejących pulpitach) była
przećwiczona **w testach** na bazie zbudowanej bez niej (`db.test.js`, „migracja 019 — Workspace na
pulpity założone wcześniej"), a potem **na kopii bazy produkcyjnej** (`db.backup()` na serwerze →
ściągnięta → `openDb` lokalnie): `integrity_check: ok`, `desktop_items` 157→164 (po jednej ikonie pod
ostatnią własną), `favorites` 84→98 (po jednym slocie w doku i launcherze, na końcu), reszta tabel
bez zmian, drugie otwarcie nie zmienia nic. **Wdrożona 2026-12-04** — na serwerze dokładnie te same
liczby (siedem desktopów, 14 slotów, `integrity_check: ok`).

Migracja `015_translator.sql` (tabela `translator_settings` + ikona „Tłumacz") przećwiczona na
**kopii produkcyjnej bazy** przed wejściem: `integrity_check: ok`, pięć kont dostało po jednej ikonie
pod ostatnią i po jednym slocie w obu paskach (`desktop_items` 91→96, `favorites` 50→60), reszta
tabel bez zmian, potem **wdrożona 2026-11-27** (przed restartem kopia na serwerze:
`/home/ubuntu/backups/note-przed-tlumaczem-2026-11-27T12-43-46.db`, `integrity_check: ok`).

Wdrożone na `https://note.wincyj.pl`: pliki, `TRANSLATOR_URL=http://10.8.0.3:8111` w
`/etc/default/note.wincyj.pl`, nowe `location /api/translator/` w vhoście i restart serwisu.
Sprawdzone na publicznym HTTPS (konto testowe założone i usunięte po próbie): `/status` ✓,
tłumaczenie strumieniowe ✓ (42 tokeny w rozkładzie 551 ms, więc nginx nie buforuje),
`/ocr` na zrzucie paragonu ✓, ustawienia konta ✓, walidacja pary ✓, anonimowo 401 ✓.

Migracje `009_chat_media.sql` (nowa tabela + indeksy) i `010_no_reused_ids.sql` (odbudowa `files`
i `message_attachments` z `AUTOINCREMENT`) przećwiczone na **kopii produkcyjnej bazy** przed wejściem:
wiersze i `stored_name` bez zmian, liczniki przesunięte o 100, `integrity_check: ok`.

Migracje `005_chat.sql` + `006_chat_icon.sql` przećwiczone na **kopii produkcyjnej bazy**
(`db.backup()` na serwerze → ściągnięte → `openDb` lokalnie): dane nietknięte, każde z trzech kont
dostało ikonę „Czaty" i slot w obu paskach.

Serwer: `/home/ubuntu/src/note`, backend `127.0.0.1:8120` (systemd `note.wincyj.pl.service`),
baza `data/note.db`, nginx + letsencrypt. SSH poszło przez publiczny adres, bo `wg0` stał.

## Decyzje (NOTE Architect)

- **To nie jest osobny backend — to kolejna aplikacja w pulpicie.** NOTE Architect ma własne tabele
  i własny router (`/api/architect/*`), ale stoi w tym samym Expressie, na tym samym porcie i z tej
  samej bazy `data/note.db` co wszystko inne. Osobny proces+port miał sens tylko wtedy, gdyby reszta
  pulpitu nie istniała; przy jednym serwerze jeden proces to mniej rzeczy do pszenia i restartu.
- **Wzorzec zapożyczony z Workspace co do zdania.** Członkostwo jedyną drogą dostępu (brak = 404,
  nie 403), rola liczona z bazy przy każdym żądaniu (`domain/access.js`), log zmian
  (`architect_events`) z kursorem `?since=` i `reset` po przycięciu logu, dokładnie jak
  `workspace_events`. Niczego nie wymyślono na nowo — to samo przetestowano na Workspace i plikach.
- **Diagram to jeden dokument JSON z licznikiem `rev`.** Zapis wymaga `base_rev`; zły numer to 409
  `conflict` i jawna decyzja człowieka (nadpisz / wczytaj cudzą), a nie ciche nadpisanie. Przed
  każdym zapisem starsza treść leci do `architect_revisions` (ostatnie 30 na diagram), więc każda
  wersja jest do przywrócenia, a przywrócenie samo jest zapisem.
- **Własny silnik na SVG zamiast bibliotki (JointJS i tym podobne).** Pulpit ma Reacta, zustand i
  zero graficznych zależności; dociągnięcie JointJS/Rete to nowa licencja, nowy bundle i ryzyko dla
  builda, którego nikt nie chce. Edytor ma to, czego potrzebuje architektura: porty, trasy
  ortogonalne/Bezier, kontenery, warstwy — a cały model (operacje, geometria, layouty, szablony,
  eksport) to czyste funkcje testowane bez DOM-u. Render i eksport SVG współdzielą jeden zestaw
  deskryptów (`exporters.ts`), więc plik PNG wygląda identycznie jak ekran.
- **Synchronizacja bez gniazd, jak w Workspace.** Zapis buforuje się 800 ms, okno pyta o zmiany co
  2,5 s, obecność (kto w diagramie, gdzie kursor) pulsem co 5 s. Duży diagram (>256 kB) nie jedzie
  w logu — zdarzenie niesie metadane, a okno dociąga dane osobno, żeby log nie ważył więcej niż projekt.
- **Własne kształty bez surowego SVG.** Własny element to podstawa geometryczna + kolory + ikona
  (`architect_shapes`), więc do diagramu nie da się wmasować cudzego skryptu; obraz elementu przyjmuje
  tylko `http(s):` i `data:image/`.
- **Rozmiar dużych diagramów: osobny parser JSON-a i własny `location` w nginx.** Globalny limit 1 MB
  zostaje dla reszty API nietknięty; trasa zapisu diagramu ma parser na 4 MB (`ARCHITECT_JSON_MAX_BYTES`)
  i addytywny blok nginx z `client_max_body_size 5m`. Migracja 029 dokłada ikonę „Architekt” na
  istniejące pulpity tym samym strażnikiem NOT EXISTS co 019 (Workspace).
- **Próba w Chromium złapała prawdziwy błąd UX:** port przyłączenia żył poza `<g>` węzła, więc
  przejście kursora z węzła na port wypalało `pointerleave` węzła i port znikał dokładnie w momencie,
  gdy człowiek chciał go złapać. Fix: stan `portHover` trzymający port + powiększacz chwytu (11 px).
  Drugi błąd z próby: rama okna daje aplikacji kontener z `overflow: auto`, więc apka musi mieć
  `height: 100%` (jak Workspace) — bez tego biblioteka ciągnęła treść na kilka tysięcy pikseli.

## Decyzje (NOTE IcePanel)

- **To nie jest kolejny edytor diagramów — to jeden model, wiele widoków.** Sedno aplikacji:
  model architektury (elementy z trwałymi id, relacje, hierarchia C4) żyje jako JEDEN dokument
  na projekt (`icepanel_model`, jeden wiersz 1:1), a widoki (`icepanel_views`) przechowują
  wyłącznie PREZENTACJĘ: fokus, poziom C4, pozycje elementów, przypięcia/ukrycia. Dzięki temu
  zmiana nazwy komponentu w C3 jest widoczna w każdym widoku (wszystkie czytają ten sam obiekt),
  a pozycja elementu na płótnie jest lokalna dla widoku. To główna różnica względem Architekta,
  gdzie każdy diagram jest osobnym dokumentem.
- **Wywód zawartości to czysta funkcja** (`derive.ts` → `deriveView(model, view, data)`): dzieci
  fokusu pasujące do poziomu (C2→kontenery, C3→komponenty, C4→kod), bezpośredni sąsiedzi z
  poziomów zewnętrznych (`externalTierCap`: C1/C2→aktorzy+systemy, C3→+kontenery, C4→+komponenty)
  i relacje, których OBIE końce są w widoku. Jednoprzebiegowe odkrywanie sąsiadów (bez domknięcia
  tranzycyjnego) trzyma poziomy czyste — C2 nie brodzi w cudzych komponentach. Czystość funkcji
  pozwala testować „co widać na diagramu” bez DOM-u i Reacta.
- **Nawigacja C1→C4 to find-or-create widoku.** Jedna operacja (`openViewFor(focus, level)`)
  obsługuje zagłębianie (`drillTarget`), powrót o poziom (`upTarget`), okruszki i „nowy widok”:
  klik w element otwiera (albo tworzy) widok jego wnętrza; z krajobrazu w system otwiera najpierw
  kontekst (C1). Stos widoków („wróć”) i ostatni widok w localStorage dają powrót bez gubienia
  kontekstu. Hierarchia pilnuje poziomów: dziecko o poziom niżej, typy grupujące (pakiet, moduł,
  węzeł wdrożenia, klasa, kontener) tolerują dziecko tego samego poziomu, pętle są odrzucane.
- **Backend to ten sam wzorzec co Architect/Workspace** (członkostwo = jedyna droga dostępu,
  404 zamiast 403, rola z bazy, log zmian ze kursorem `?since=` i `reset` po przycięciu, zapis z
  `base_rev` → 409 conflict, wersje z przywracaniem). Fokus i poziom widoku są KOLUMNAMI
  (`icepanel_views.focus_id/level`), bo nawigacja i lista widoków muszą je widzieć bez wczytywania
  układu; dokument układu nosi je tylko jako lustro (PATCH synchronizuje oba).
- **Wspólny stos Undo/Redo dla modelu i widoku:** każdy wpis historii pamięta, którego dokumentu
  dotyczy (`History<Model, View>` z polem `doc`), więc cofanie działa jak u użytkownika —
  „co zrobiłem ostatnio” — niezależnie od tego, czy przeciągał element, czy zmieniał mu nazwę.
- **Zero zmian w Architekcie i reszcie pulpitu.** Nowe tabele, router `/api/icepanel/*`, katalog
  `frontend/src/apps/icepanel/`; jedyne Changes w istniejących plikach są addytywne (manifest,
  schematy, rejestr, ikona, `app.js`, nginx, listy w `db.test.js`). Migracja 030 dokłada ikonę
  „IcePanel” na istniejące pulpity tym samym strażnikiem NOT EXISTS co 019/029.
- **Furtka dla LLM bez fikcji:** `commands.ts` wystawia ustrukturyzowane polecenia na model
  (add/update/remove elementu i relacji + `modelToText`) jako czyste funkcje — stabilne API i
  model danych pod przyszłe sterowanie modelem przez lokalny LLM, bez udawanej integracji AI.

## Decyzje (tłumacz)

- **To nie jest nowy backend tłumaczący — to przejście.** Okno prosi `/api/translator/*`, a Express
  podaje odpowiedź serwisu z `TRANSLATOR_URL` (u nas `http://10.8.0.3:8111`, czyli tego samego, na co
  wskazuje `trans.wincyj.pl`). W przeglądarce nie ma ani adresu serwisu, ani adresów modeli, ani hasła
  basic authu — okno operuje aliasami (`s1`, `s2`, `s3`).
- **Strumień idzie przez proxy, ale proxy zna dwa słowa.** `data: [DONE]` i `data: {"error": …}` kończą
  odpowiedź po naszej stronie: serwis tłumaczący po zapisaniu markeru zostawia połączenie otwarte, a
  proxy, które tylko kopiuje bajty, trzymałoby potem i socket przez ~2 min (tyle czekali na `curl`, żeby
  się o tym przekonać). Po naprawie: 0,65 s.
- **Komunikaty serwisu są pokazywane, ale nie bezwarunkowo.** Dla 400/401/403/404/413/415/502/504
  tamten serwer odpowiada o żądaniu, więc jego zdanie po polsku jest właściwe; dla reszty (500,
  strona błędu pośrednika) zostaje nasze, a cudze idzie do logu.
- **Ustawienia są na koncie, model nie jest.** Para języków, kontekst i „tłumacz zdjęcie od razu" przeżywają
  zmianę przeglądarki (`translator_settings`, jedna linia na konto, PUT z debounce'em). Wybrany model —
  nie: która maszyna żyje zmienia się w ciągu dnia, a wybór z wczoraj byłby dziś kłamstwem. O tym mówi
  `/status`, odpytywane co 20 s.
- **Warstwy jak w pozostałych aplikacjach:** `languages.ts`, `sse.ts` i `image.ts` to czyste funkcje
  (testowane bez DOM-u), `translatorApi.ts` jest jedynym miejscem, które dotyka sieci, `translatorStore.ts`
  trzyma kolejność i zegarki, a `TranslatorApp.tsx` tylko to, czego można dotknąć. Strumień jest
  bufrowany 60 ms — jeden token to nie powód, żeby przepisywać okno.
- **Z przeniesionej aplikacji zostały zachowania, nie kod.** Pierwowzór (`translator`, ten sam
  co na `trans.wincyj.pl`) ma 3170 linii HTML+JS z własną warstwą mobilną (bottom-sheety, przełącznik
  widoku). W pulpicie o telefon dba shell, więc została dwukolumnowa siatka, która na wąskim oknie
  przechodzi w dwa rzędy — reszta (Ctrl+Enter, kolejka „wykryj język, potem tłumacz", 🔁 przy zdjęciu,
  auto-scroll wyniku z blokadą) działa tak jak była.

## Decyzje (Galaga — arcade à la Deluxe Galaga na płótnie)

- **Cztery warstwy, jedna gra.** `sprites.ts` (macierze znaków + paleta), `logic.ts` (całe
  przepisy, bez dokumentu), `sound.ts` (oscylatory i szum, bez plików), `draw.ts` (płótno na
  podmalowanych zapasowo sprite'ach), a `GalagaApp.tsx` tylko wiąże klawiaturę, palec i HUD.
  Logika bez DOM-u to 30 testów na ziarnie, w tym partia grana przez maszynę: fala → fala →
  sklep z kasą, bez ani jednego kliknięcia.
- **Stała plansza 600 × 800, skaluje ją CSS.** Płótno w pudełku `shell.board` z `--ratio: 0.75`
  (jednostki kontenera), więc w oknie note o dowolnym kształcie zostaje proporcja arcade, a
  współrzędne palca przeliczają się jednym `rect.width → 600`. W oknie 620 × 860 na biurku i na
  telefonie 390 px płótno wychodzi 378 × 504 i mieści cały świat wraz z statkiem.
- **Palec prowadzi i strzela.** `pointerdown`/`pointermove` wystawiają `dotyk` — statek jedzie za
  palcem i ogniem; oderwanie palca zatrzymuje. Do tego klawiatura (strzałki/A D, spacja, `F`
  autocel, `P` pauza, `M` cisza) i guziki Pauza/Dźwięk w HUD, bo na telefonie klawiszy nie ma.
  `setPointerCapture` owinięty w `try` — syntetyczny albo już zwolniony wskaźnik rzucał, a palec
  i tak miał prowadzić. Napis „SPACJA ALBO DOTKNIJ" musi dotknąć, więc nakładka tytułowa sama
  przyjmuje `onPointerDown` (płótno jest pod nią i dotknięcia nie widzi).
- **Ekonomię robi kapsuła, ale kill też coś płaci.** Złotówki lecą do kieszeni od razu (2/3/8 za
  pszczołę/motyla/bossa plus premia za czystą planszę), a kapsuły dają więcej: kasę, broń,
  szybkostrzelność, osłonę, życie i litery B-O-N-U-S. Bez tego sklep przy 20 s gry świecił
  pustkami, czyli był dekoracją zamiast decyzją.
- **Anty-blokada i burza meteorytów.** Wróg, który wyleci dołem, wraca górą na swój slot (faza
  `powrót`), więc fala zawsze się domknie; co czwarta fala to deszcz meteorytów zamiast szyku.
  Co trzecia fala przerywa sklepem — pauza na zakupy z klawiatury i z palca.
- **Dźwięk tylko z gestu.** `AudioContext` rodzi się uśpiony, więc `odblokuj()` woła z
  `keydown`/`pointerdown`, a nie z pętli klatek — inaczej Chrome trzyma ciszę do końca świata.
- **Rekord w `localStorage`** (`note:galaga:rekord`), nic w bazie — jak pozostałe gierki.
- **Migracja `017_galaga.sql`** dokłada ikonkę do „Gry" kontom, które już folder mają (te same
  zasady co 013/014/016: pierwsze wolne miejsce siatki); nowe konto bierze ją z `repos/seed.js`.
- **Sprawdzone na produkcji** (`note.wincyj.pl`, 2026-12-02): konto wchodzi w Galagę z foldera
  „Gry" na biurku i z szuflady na telefonie, tap odpala grę, palec prowadzi statek (300 → 150 px)
  i strzela, płótno 495 × 660 w oknie biurkowym i 378 × 504 przy 390 px, zero błędów konsoli.
  `017_galaga.sql` weszło w 17 migracjach, ikonkę ma 7 z 7 kont, żadna nie leży luzem na pulpicie.

- **Zaczep do testów leży na wierzchu.** Widok odkłada grę na `node.galaga`, więc test (i devtools)
  zaglądają do środka bez udawania gracza, który przez dwie minuty nic nie trafia.

## Decyzje (hexagon — piaskownica z HTML-a staje się grą w rejestrze)

- **Start: samodzielny `hexagon-bounce.html` z katalogu głównego.** Fizyka była dobra od razu
  (21 checków `test-hexagon.mjs`: wnikanie 0,0000 px przy 34 kulach i ω=4, sprężystość zgoda z
  teorią, pęd zachowany, 0,15 ms/podkrok), za to nadawało się do grania tylko na biurku: panel
  ustawień ma 272 px, czyli prawie całą szerokość telefonu, zakrywał wszystkie koła, a schować
  go dało się tylko klawiszem `h`. Naprawione przed portem: guzik „≡ Ustawienia" i ✕ w panelu,
  na wąskim ekranie panel startuje zamknięty, UI z angielskiego na polski.
- **Port zamiast iframe.** Note nie osadza stron: gry to komponenty w `frontend/src/apps/games`
  plus wpis w manifeście. Rdzeń (`hexagon.ts`) przeniósł się 1:1 — te same stałe, ta sama
  kolejność (240 Hz, trzy przejścia solwera, na końcu `rozluznij`) — tylko zamiast globalnego
  `HEXSIM` jest `utwórzSymulacja({ rng, liczba })`, bo dwa okna nie mogą dzielić stanu.
  Rysowanie osobno (`draw.ts`), widok osobno (`HexagonApp.tsx`).
- **Rozmiar okna note nie jest `resize` window.** Płótno pilnuje `ResizeObserver` na pojemniku;
  `symulacja.dopasuj(x, y, R)` skaluje koła razem z naczyniem (promień, masa, moment bezwładności,
  prędkość i obrotne), więc przeciąganie okna nie wybacza sceny. Bez ResizeObservera (jsdom) widok
  wraca do `window.resize`.
- **Panel dokowany po prawej, a poniżej 720 px kładzie się na planszę** — przy 390 px kolumna
  250 px zostawiłaby planszę szerokości palca. Panel mieści się w oknie 900×640 bez własnego
  przewijania (sprawdzone w przeglądarce: `scrollHeight == clientHeight`).
- **Migracja `016_hexagon.sql`** odkłada ikonkę do foldera „Gry" kontom, które już go mają — na
  tych samych zasadach co pinball (013) i arkanoid (014): pierwsze wolne miejsce siatki, nikogo
  nie przykrywa. Nowe konto dostaje ją prosto z `repos/seed.js`.
- **Testy liczą to, co da się liczyć.** `hexagon.test.ts`: wnikanie i nakładki przy skrajnych
  parametrach, spoczywająca hałda, pęd i energia przy zderzeniu czołowym, `dopasuj` przy zmianie
  rozmiaru, palec i „Rozsyp" dodają prędkości, limit prędkości. `HexagonApp.test.tsx`: atrapa płótna i
  pętli klatek, otwieranie i zamykanie panelu, wąskie okno startuje z panelem schowanym, spacja
  pauzuje, „Liczba kół" przekłada scenę, przeciągnięcie podnosi energię, a wnikanie zostaje 0,000.
- **Pułap drgający solwera to nie samonagrzewanie.** Pierwotny check „damped scene loses energy"
  wysypywał się w 5 z 6 przebiegów, bo porównywał dwie próbki energii na dnie szumu (resztkowe
  |v| rzędu 8–14 px/s). Zmierzone dwie minuty trzymają płasko (1,00×/0,98×/0,30×), więc check
  liczy teraz tak: minuta na uśpienie, druga nie może podnieść energii o więcej niż 10%.

## Decyzje (arkanoid)

- **Logika, rysowanie, dźwięk i widok w czterech plikach.** `arkanoid/logic.ts` to cała gra: kula,
  klocki, kapsułki, serie, życia, plany. `draw.ts` dostaje stan i zdarzenia, `sound.ts` tylko
  przepisy, `ArkanoidApp.tsx` — pętlę klatek i wejście. Partię da się rozegrać w teście bez DOM-u
  (33 testy logiki, w tym pięć minut klapki bieżącej za kulą).
- **Płótno 256 × 320, API canvas 2D, nie bufor programowy.** Tu nie ma czego składać jak matrycy
  pinballa: kreski są proste, a `image-rendering: pixelated` trzyma grube piksele. Rozmiar wzięty z
  wysokości kontenera (`flex: 0 0 auto` + `height: 100%`), nigdy z szerokości panelu — to ta sama
  lekcja co przy pinballu. Na 390 × 844 płótno ma **384 × 624**, wcześniej stało we własnych 260 px.
- **Cyfry siedmiosegmentowe, nie czcionka.** Licznik wyniku rysowany z siedmiu kawałków, zera z
  przodu przygaszone. Wspólna czcionka z pinballem spleciałaby dwie gry dla kilkunastu linii;
  własnych pliku z fontem ani bitmapy nie ma.
- **Generator dźwięku poszedł do `games/shared/sound.ts`.** Wcześniej był w pinballu; teraz każda
  gra podaje tylko przepis (częstotliwości, czas, kształt), a granie, włączanie ciszy i sprzątanie
  `AudioContext` są jedne.
- **Sterowanie to kąt, nie celownik.** `KĄT_MAX` 65° przy samej krawędzi klapki, prosto w środku.
  Z tego wynika cała gra: podstawienie krawędzi, nie wcelowanie. Czerwone końce klapki mówią, gdzie
  odbija najmocniej.
- **Podkroki co 2 px i luz 0,06 px przy wypychaniu.** Klocek ma 8 px grubości, a kula przy 240 px/s
  przeskakuje go w jednej klatce. Bez luzu kula po odbiciu dotyka krawędzi z milimetra i następny
  podkrok liczy to jako kolejne trafienie — jeden klocek znikał w trzy klatki.
- **Zbity klocek schodzi z planu, plan jest zaliczony, gdy zostają same szynki.** Klocek z
  zerową wytrzymałością wiszący w powietrzu psuje i rysunek, i warunek końca poziomu. Plan, w którym
  nie ma już czego zbić, liczy się jako zaliczony — inaczej plan ze samiuteńkich szynek wisi wiecznie.
- **Wyrzutnik zawsze daje przechył ≥ 0,2 rad.** Kula puszczona idealnie pionowo wraca w środek
  klapki, odbija idealnie pionowo i tak w kółko: poziom nie do przejścia. `prostuj` nie pozwala
  kuli zejść do lotu poziomego (`|vy| ≥ 0,34 · prędkość`).
- **Plany to ASCII 15 × 8** (`PLANY`): `.` pusto, `1`–`3` wytrzymałość, `S` szynka. Pięć planów,
  potem kręcą się od nowa, a kula przyspiesza (`prędkośćPoziomu`, sufit 240 px/s).
- **Kapsułki pięciu rodzajów** (`szeroko`, `wąsko`, `kule`, `zwolnij`, `życie`), dwie są kłopotem.
  Które cegiełki je mają, rozstrzyga `Rng` przy budowie planu, więc ta sama partia wychodzi dwa razy.
- **Mnożnik z serii**, nie z czasu: `1 + seria / 4`, sufit ×5, zeruje się przy dotknięciu klapki.
- **Rekord w `localStorage`** (`note:arkanoid:rekord`), migracja `014_arkanoid.sql` odkłada ikonkę
  w pierwszy wolny slot foldera „Gry".

## Decyzje (pinball)

- **Prawą klapkę psuł jeden znak przy lustrzeniu kąta, a nie fizyka.** Prawa
  połowa stołu idzie do `π − θ`, było `π + θ`: spoczynek 150,2°, „góra” 145,6° —
  zamach 4,6° w dół, w stronę odpływu. Kątów nie liczy fizyka, tylko tabelka w
  `table.ts`, dlatego naprawa jest w jednym wierszu, a pilnują jej trzy testy w
  `table.test.ts`: ten sam zakres po obu stronach, „góra” musi znaczyć wyżej i
  `podbite('prawa')` musi podnieść kulę tak samo jak `podbite('lewa')`.
  Testy fizyki od pierwszej wersji budowały klapkę lewą — dlatego usterka
  przeżyła tyle wydań.
- **Mapa klawiszy jest osobną funkcją (`pressKey`), bo widok jej nie sprawdzał.**
  `PinballKeys.test.tsx` podgląda prawdziwy silnik i pilnuje, że `ArrowRight`
  daje `right`, `ArrowUp` daje `mini`, a spacja i strzałka w dół do klapek nie
  należą. To ten sam błąd poznawczy: przeklikiwaliśmy ekran, ale nikt nie patrzył,
  co naprawdę trafia do symulacji.
- **Mini-klapka (trzecia) stoi wysoko na lewej burcie**, oś (12, 250), długość
  24, sterowana strzałką w górę. Jedna i po lewej celowo: tędy wraca większość
  kul po wystrzale, a dwie zrobiłyby ze stołu bilard. Osobny guzik w interfejsie,
  bo palec steruje nią inny niż klapkami głównymi.
- **Obrona kuli: jedna na kulę, osiem sekund od strzału, dwanaście po jackpocie.**
  Bez niej pierwsza kula partii potrafi zniknąć w cztery sekundy. `saveUsed` jest
  krytyczne: ratunek odkłada kulę na wyrzutnik, a każdy strzał uzbraja obronę —
  bez tej flagi partia jest nieskończona.
- **Obrony NIE zapala nalot.** Pierwsza wersja właśnie tak wyglądała i gra była
  nieśmiertelna: nalot leży tuż nad odpływem, więc kula wpadająca do kanału
  zapalała obronę w drodze do dołka i była ratowana za każdym razem. Zapalają ją
  pasy J A C K P — wysoko, z doskoku, tam, gdzie trzeba trafić.
- **Pole `launch` w unii zdarzeń jest martwe** — fizyka nigdy go nie emituje.
  Obrona startuje więc w `engine.launch()` przez wyeksportowane `startBall()`, a
  nie w reduktorze zasad.
- **Częstość kroków fizyki zmienia partię, ale nie może zmieniać reguły.** W
  tempie 1/60 partia bez klapek kończy się w 34 s, w 1/120 kula krążyła znacznie
  dłużej; testy partii chodzą w 1/120 i dlatego potrzebują dwukrotnie większego
  budżetu czasu niż przed obroną.
 a `PULL_PEWNY` wyznacza próg, po którym kula
  na pewno wychodzi z toru.** Krzywa kwadratowa z podłogą 0,35 dawała przy połowie skali ~690 px/s,
  a z toru (461 → 78 px, czyli 391 px pod górę) wynosi kulę dopiero ~771 px/s — środkowe i krótkie
  wciśnięcia nie mogły zacząć partii. `PRÓG_TORU` to 830 px/s: 771 potrzebne plus zapas na tarcie.
  Muśnięcie wciąż zostawia kulę w torze; to decyzja gracza, nie usterka.
- **Kula na naciągniętym wyrzutniku siada razem ze sprężyną** (`PULL_SAG`, wspólna stała dla
  logiki kadru i rysowania sprężyny). Ruch do góry wygląda jak dźwignia, która wcale nie ciągnie,
  tylko podstawia kulę pod bramę — kierunek pilnuje test w `engine.test.ts`.


- **Silnik poza Reactem.** `pinball/engine.ts` (`createEngine(seed, onSound, startowe)`) przeprowadza
  całą partię przy stałym `dt` i podanym `Rng`: fazy `ładowanie / gra / koniec`, kule, tryby, efekty.
  Komponent to tylko pętla `requestAnimationFrame`, klawiatura/mysz i `putImageData` — dzięki temu
  partia jest testowana bez DOM-u (153 testy pinballa, w tym 10 minut ciągłej gry bez NaN i bez
  zakleszczenia fazy).
- **Rozdzielczość automatu, nie okna.** Bufor 256 × 512 pola gry plus 84 px matrycy DMD nad nim,
  paleta OCS, `image-rendering: pixelated`. Płótno ma **dokładnie 256 × 596 CSS px** — jeden piksel
  bufora to jeden piksel ekranu, więc nie ma rozmycia ani „skali okna". Układ jest sztywny:
  `.stage { flex: 0 0 auto }`, `.panel { flex: 1 1 0; min-width: 0 }`. Wcześniej panel rósł razem z
  treścią podpowiedzi i płótno przy pierwszym strzale malało z 245 × 571 do 175 × 408.
- **Matryca liczy 15 znaków** (`LED_KROK = 16`, `WIERSZ_MAX`, `zmieść()`). Odstęp 18 px był o trzy za
  duży i „ZBIERAJ JACKPOT" traciło ostatnie litery. Wszystkie napisy zasad zmieściłem w 15 znakach
  (`MNOŻNIK W GÓRĘ`, `KUPKI +5000`, `KULA WOLNA`), a `zmieść` jest siecią bezpieczeństwa: dłuższy
  napis dostaje kropkę, nie urwaną literę.
- **Plastik pieczony raz, reszta rysowana co klatkę.** `createPlastic(bodies)` wypala druk stołu
  (gradient, odblaski, kliny koloru, siatka szumów, strzałki lejów, tor wyrzutnika), `paint()` kopiuje
  go z drżeniem ekranu i dokłada ciała, efekty i kulę. `compose()` wrzuca matrycę nad stół.
- **Geometria rogu nad torem wyrzutnika decyduje o całej partii.** Kula leci toriem do góry i po
  odbiciu musi pójść *w lew* róg stołu, przez pasy i zbijaki. Dwa razu to psuło: płytki róg oddawał
  kulę na prawą burtę, a przegroda pasów wystawała dokładnie w korytarz wejściowy (kula odbijała się
  od niej przy `y ≈ 62`) — stąd pasy zjechały na `y = 84`, kupki na `y = 112`, a róg to dziś
  odcinek `(206,44) → (248,78)`. Test „pełne wciśnięcie prowadzi kulę przez punkty" pilnuje obu
  rzeczy: wyniku > 0 i wizyty w lewej połowie stołu.
- **Klapki stożkowe** (`radius` → `tipRadius`): bez zwężenia dwie klapki tworzą widełki, w których kula
  stoi wieczność. Gdy szybka klapka obejmie kulę, normalna zetknięcia jest zdegenerowana i bierze się
  z kierunku zamiata klapy.
- **Słaby wyrzutnik nie zamraża gry.** Kula leżąca w kanale z małą prędkością dłużej niż 0,5 s
  dostaje sztuczne `drain` — tak jak w automacie, który nie pilnuje kuli w torze.
- **Brama w jedną stronę** ma `blockNormal`: wpuszcza od tyłu, blokuje od przodu. Odwrotna interpretacja
  wyrzucała kulę z toru.
- **Drżenie, tarcze i liczby punktów są w `view.ts`**, a nie w logice: reguły zwracają `Effect[]`,
  `applyEffects` zamienia je na iskry, pierścienie, świecenie ciał i energię drżenia. Logika nie ma
  stanu do rozjechania (patrz decyzja o `ShotOutcome` w bąbelkach).
- **Dźwięk syntezowany** (`sound.ts`, oscylator + wykładnicze wybrzmienie, dziewięć odezwek), zero
  plików. Cisza przełączana w komponencie, `AudioContext` leniwy, bez dźwięku aplikacja działa dalej.
- **Rekord w `localStorage`** (`note:pinball:rekord`). Zgodnie z założeniem gier: żadnej tabeli,
  żadnego endpointu, żadnych danych między urządzeniami.
- **Telefon oddaje stołowi prawie cały ekran**: wynik, kule i litery są na matrycy w płótnie, więc ich
  powtórka pod spodem (`pole`, `hint`) znika poniżej 760 px, klapki i `strzał` składają się w jeden
  rząd, a `nowa` / `cisza` wysiadają z panelu do rogu nad odpływem (`.kącik`, `position: absolute`).
  Płótno na 390 × 844: **194 × 452 → 256 × 596**, czyli pełna szerokość bufora.

## Decyzje (gry)

- **Frontend tylko, zero bazy.** Runda jest wortha tyle, ile trwa okno; nie ma tabeli `games` ani
  endpointów, więc nie ma też czego synchronizować ani co zepsuć migracją. `APPS` wystarczy, żeby
  istniały jako ikony i okna.
- **Folder „Gry", nie pasek.** Siedem ikon w `favorites` przykryłoby cztery aplikacje, dla których
  pulpit istnieje (`seedUser` odkłada gry do foldera, `011_games.sql` robi to samo na starych kontach).
- **Logika jako czyste funkcje z `Rng` podanym z zewnątrz** (`snake.ts`, `tetris.ts`, `bubbles.ts`,
  `twentyforty.ts`, `mines.ts`, `memory.ts`, `tictactoe.ts`). Test widzi dokładnie tę partię, a wideoki
  tylko przeklikują planszę — tak jak w notatniku i kalkulatorze.
- **Ruszt heksów ma `parity`, nie przesuwane indeksy** (`bubbles`): dokładany rząd zmienia parzystość
  wszystkich rzędów, a z nią offset i liczbę miejsc. Przesuwanie danych wynosi kulki za ścianę i tnie
  sąsiedztwo; przechylona parzystość zostawia je na miejscu. Wsuwany rząd musi być **pełny** — ściana
  czepia się sufitu.
- **Testy losowych gier nie zakładają układu planszy**: losuje logika, więc test wybiera pola według
  stanu („pierwsze zamknięte”, „para czy pomyłka”), a nie z góry nadanych numerów.
- **Dziewięć gierek w folderze „Gry"** (`snake`, `tetris`, `bubbles`, `twentyforty`, `mines`,
  `memory`, `tictactoe`, `billiard2d`, `billiard3d`). Logika czysta + test, widok + test. Zero bazy,
  zero endpointów: runda żyje w oknie. Migrują je `011_games.sql` (folder) i `012_billiards.sql`.
- **Fantazja jest w widoku, reguły w logice.** Logika mówi, co się stało (`ShotOutcome` w bąbelkach,
  `last` w bilardzie), widok z tego rysuje lot, pęknięcia, spadanie i liczby punktów. Nie ma więc
  drugiego stanu do rozjechania, a `prefers-reduced-motion` ścisza efekty do zera.
- **Bilard: jedna fizyka, dwa rysunki.** `games/billiards/billiards.ts` liczy zderzenia, tarcie,
  łuzy i przymiar; 2D rysuje to w SVG, 3D w three.js. Step dzieli się na podpikroki (kula nie
  przelatuje przez kulę), krok czasu podaje widok, więc test idzie na stopklatce.
- **Pasek pokazuje tylko to, czego potrzebuje strzał** (`ControlStrip.tsx`): `Celowanie`, ewentualnie
  suwak siły, trzy kropki i `Uderz`. Reszta — `Widok`, presety kamery, `Uderzenie`, `Dystans`,
  `Nowy bilard` i zdanie o sterowaniu — mieszka w panelu za kropkami (`position: fixed`, jak menu
  wierszy: ten sam gest, którego uczymy się raz). Telefon policzył to brzydko: trzy rzędy
  przełączników i stolik pod lupą. Zostały dwa rzędy, plansza urosła z ~200 px do ~610 px.
- **Trzy widełki sterowania, każdy osobno** (`games/billiards/controls.ts`):
  - **Celowanie**: `Kij` albo `Stół`. Oba czytają ten sam `dragEffect` — w bok kręci, do gracza
    nabiera siły — różnią się tym, co wolno pójść za palcem: przy kiju tylko kij (kamera trzyma
    słowo), przy stole cały świat, więc uderzenie zawsze od gracza.
  - **Uderzenie**: `Pociągnięcie` (puszczenie odpala) albo `Guzik` (uderza tylko „Uderz").
  - **Widok**: `Auto` (kamera pilnuje stołu), `Swobodny` (ekran należy do palca, **celowanie śpi**:
    znikają kij i przymiar, „Uderz" jest zablokowany) i `Własny` — kadr zamrożony tam, gdzie gracz
    go zostawił, a kij celuje w środku niego.
  Siła w pikselach ekranu: 12 px to drgnienie ręki, 200 px pełna — ten sam gest na telefonie i na
  monitorze. Celowanie i uderzenie mieszkają w `localStorage` pod jednym kluczem obu bilardów;
  **widoku nie zapisujemy**: to kadr na jedną chwilę, a start gry z wyłączonym celowaniem byłby głupi.
- **Tapnięcie w celowanie nie wyrzuca ustawionego kadru** (`afterAimTap`): `Swobodny` → `Własny`,
  kamera staje w miejscu, kij wraca. `auto` zostaje `auto`. `aimingActive(camera)` odcina kij,
  przymiar i `fire()`, dopóki gracz ustawia widok.
- **Bilard 3D słucha palca i myszy tak samo** (`Billiards3dApp.tsx`): dotknięcie sukna (albo
  przesunięcie myszy) od razu celuje w wskazany punkt, więc pierwszy strzał na telefonie nie
  zaczyna się od losowego kąta. W bok obraca kij, w dół go naciąga; ten sam suwak siły dostaje
  wartość z przeciągnięcia (`onPower`), koła myszy i strzałek, a spacja/Enter uderza. Prawy
  przycisk albo dwa palce w każdej chwili obracają kamerę (szczypanie ją przybliża) i przechodzą
  w `Własny` bez skoku — `poseFromPosition()` startuje z bieżącej pozycji oka, a celowanie dalej
  działa. Kółko i klawisze działają po najechaniu/kliknięciu płótna (fokus canvasu).
  Kulki to tekstury `CanvasTexture` 2:1 (jednolite albo białe z pasem i numerem na dwóch
  stronach) — bez wystającego walca; w rozpince mają różne obroty, a toczenie idzie wokół
  osi prostopadłej do ruchu.
- **Kadr 2D liczy się z obrotu, nie z góry założonej ramki** (`turnedBox`): `viewBox` to naprawdę
  pudełko, którego stół potrzebuje po obrocie, więc wypełnia okno pod każdym kątem (na telefonie
  pionowym długa krawędź stołu staje się długą krawędzią ekranu), a palec wraca na stół przez
  `screenToTable` (odkręć, pomniejsz, przesuń). Bez tego centrującego `translate` stół stoi poza
  własnym kadrem — i tak stał, dopóki nikt nie zajrzał w zrzut z telefonu.
- **Kadr 3D liczy się z rogów stołu, nie z proporcji okna** (`fitFor(poseAt, aspect)` w czystym
  `camera.ts`, z `project()` tym samym rzutem co three.js): cztery rogi stołu są naprawdę
  rzucane na kadr, a oko cofa się bisekcją, aż najgorszy z nich zmieści się z palcem oddechu
  (`FILL`). Szeroki monitor oddala się o 1.7, telefon pionowy o 2.5 — i dlatego obrót telefonu
  nie wycina stołu. `poseAt` to **funkcja** kadru, nie gotowa poza: każde ujęcie cofa się po
  swojemu (niskie wznosi się przy okazji, stromy kadr telefonu nie), a dopasowywanie czyjejś
  drogi cofania kończyło się stołem wystającym za ramę.
- **Pionowy ekran patrzy na stół z góry, poziomy — znad bandy** (`looksLengthwise`): stół jest
  szeroki i niski, kadr telefonu wysoki i wąski — te dwa kształty walczą, a stół przegrywa
  (był znaczkiem pośrodku nieba). Z tyłu i z góry, pod ~57°, długi bok idzie w górę ekranu
  i sukno zgadza się z ramką: 55%×21% płótna → 81%×63%. Presety `Z góry`/`Z boku` też są
  dopasowywane, kadru z ręki — nie, jego dystans jest wyborem gracza.
- **Wspólna odzież gier jest szczupła** (`gameShell.module.css`): 6 px zamiast 8, liczniki 12 px
  (na telefonie 11), guziki 30 px, a `hint` na telefonie w ogóle znika — zdanie o sterowaniu
  jest w panelu gier, a piksel należy do planszy.
- **three.js jest leniwe** (`registry.tsx`): `lazy` + `Suspense`, osobny chunk ~137 kB gzip.
  Kamera 3D (`camera.ts`, czyste funkcje) nie zależy od kierunku celowania — obracała stołem w
  pętli z rzutem ekranowym; widok z góry potrzebuje własnego `up`. Rusza ją tylko to, co gracz
  przeciągnął sam: kursor kamery nie rusza.
- **Plansze z DOM i SVG, bez canvasu** — to samo, co widzi test (jsdom nie ma `getContext`), i skalują
  się razem z oknem (`grid-template-columns`, `viewBox`) zamiast przewijać.
- **Wysokość okna jest w ramie** (`WindowFrame` → `height: win.height`). Wszystkie aplikacje są napisane
  `height: 100%`, więc bez tego okno miało tyle, ile wypadło z treści: gry bez treści znikały. Plansza
  bierze największe pudełko o swoim kształcie przez `--ratio` + `boardStyle()` (jednostki kontenera,
  z zapasem w `@supports`).
- **Saper rozkłada miny po pierwszym kliknięciu**, więc opening ruch nigdy nie jest miną i zawsze
  otwiera kawał pola.
- **Kółko i krzyżyk: minimax (negamax).** Test „trudny przeciwnik zamyka linię" złapał prawdziwy błąd —
  brak negacji na poziomie rekurencji sprawiał, że komputer maksymalizował wynik przeciwnika.
- **Klawisze słucha plansza**, nie `window`: okna nie podsłuchują się nawzajem. Kierunki ma też krzyż
  pod planszą (`shared/Pad.tsx`, `onPointerDown`), a 2048 i wężyk swipe.

## Decyzje (telefon)

- **Jeden kod, dwa układy.** `usePhone()` (`shell/viewport.ts`, 760 px) pyta `matchMedia`, a nie
  agenta. Nie ma osobnej aplikacji mobilnej ani drugiego drzewa komponentów: `Desktop`, `IconGrid`,
  `WindowFrame`, `Dock` i `Launcher` wiedzą o telefonie po jednej fladze.
- **Zapisane pozycje ikon zostają deskkopowe.** Na telefonie siatka jest przepływowa — numeruje te
  same ikony w tej samej kolejności. Próba wyświetlenia komórek `x/y` na 390 px oznaczała ikony,
  których nie da się dosiągnąć ani przewinąć.
- **Telefon ma jedną aplikację na ekranie, ale nic nie ginie.** `goHome()` minimalizuje wszystko
  zamiast zamykać: okno wraca tym samym przyciskiem na dole, z tym samym stanem w środku.
- **Szuflada „Wszystkie aplikacje" jest jedna** (`AppDrawer` + `drawerStore`) — launcher i pasek
  telefonu otwierają to samo okno, z tymi samymi test ids.
- **Wysokość w `dvh`, dolna krawędź w `env(safe-area-inset-bottom)`** — bez tego pole pisania w czacie
  lądowało pod paskiem przeglądarki albo pod gestem „home".

## Decyzje (poprawka: zdjęcia nachodziły na rozmowę na telefonie)

- **Wiersz wątku nigdy nie zwija się do mniej niż jego treść.** Wątek to kolumna flexowa, więc jego
  dzieci są elementami flexu i domyślnie się kurczą, gdy treści jest więcej niż miejsca. Dopóki
  `min-height` elementu flexu jest `auto`, przeglądarka nie pozwoli zgnieść wiersza poniżej treści —
  ale reguła dotyku `@media (hover: none) { .message { min-height: 44px } }` ustawia tę wartość
  jawnie i **zabiera tę ochronę**: wystarczyło, że wątek zaczął się przewijać, a każdy wiersz
  zwijał się do 44 px, a zdjęcie (180 px) malowało po sąsiadach. Stąd objaw „rozmowa nachodzi sama na
  siebie", tylko na telefonie i tylko gdy zdjęć było dość. Naprawa: `flex: 0 0 auto` na `.message`
  (docelowo i dla porządku `grid-template-rows: minmax(0, 1fr)` na `.app`).
- **Objaw da się złapać tylko na udawanym telefonie z `hover: none`.** W Chromium na desktopie layout
  był poprawny przy tych samych wiadomościach — próba robi się przez `page.emulateMedia({ hover:
  'none' })` / kontekst `isMobile`, liczy się przecięcie prostokątów miniatur z bańkami, nie zrzut oka.

## Decyzje (zdjęcia: rozmiar wysyłki i klikalne adresy)

- **Zmniejszamy w przeglądarce, nie na serwerze.** `apps/chat/pictures.ts` robi to samo co
  `apps/translator/image.ts` (tam już był sprawdzony sposób): `createImageBitmap` → canvas →
  `toBlob`. Serwer nie ma zależności do dekodowania obrazów i nie ma po co mu jej dokładać; poza tym
  bajty i tak muszą gdzieś przejść, a telefon ma je dopiero co w pamięci.
- **Budżet, nie jednorazowe kliknięcie: 1600 px, potem jakość, na końcu skala.** Staramy się o
  `CHAT_PICTURE_TARGET_BYTES` (600 kB) — najpierw 0,72 → 0,61 → 0,5, a dopiero gdy to nie wystarczy,
  obraz dostaje dodatkowo 0,72 swojej wielkości i próby idą od nowa. Jakość boli oko mniej niż
  utracone piksele, więc idzie do dół pierwsza.
- **Co wychodzi na zewnątrz:** JPEG (i nazwa `.jpg`, bo serwer patrzy na rozszerzenie w `?name=` i na
  `Content-Type` — `domain/media.js`), PNG idzie przez WebP, żeby nie stracić przezroczystości, GIF
  **nie jest ruszany** (canvas zostawiłby jedną klatkę animacji), HEIC z iPhonea zamienia się w JPEG,
  czyli w format, który serwer przyjmuje — wcześniej taki plik dostawał 415.
- **Nic tu nie może zepsuć wysyłki.** Nie ma `createImageBitmap`, nie ma canvasa, nie da się
  rozkodować pliku → wychodzi oryginał, dokładnie jak przed zmianą. Nie ma więc drogi, w której
  „zmniejszanie" jest wymówką dla zgubionego zdjęcia.
- **Limit na wejściu jest dwa razy inny.** Plik powyżej `CHAT_PICK_MAX_MB` (32) jest odrzucany od ręki,
  bo rozkodowanie czegoś takiego kosztuje kartę więcej, niż jest warta (a i tak by nie zmieścił się w
  limicie). Wszystko poniżej próbuje zostać zmniejszone; dopiero *po* zmniejszeniu sprawdzamy
  `CHAT_ATTACHMENT_MAX_MB` (8). Send czeka na zmniejszanie (miniatura z napisem „zmniejszam…”), żeby
  nikt przez pośpiech nie wrzucił na łącz pięciu megabajtów.
- **Adres w wiadomości to link, a link idzie do nowej karty** (`target="_blank"`,
  `rel="noopener noreferrer"`). Świadomie inaczej niż przy powiększaniu zdjęcia, które zostaje w oknie:
  tam otwarcie przeglądarki rozbijałoby iluzję pulpitu, a tu rozmówca *prosi o wyjście na zewnątrz* i
  nikt nie chce w tym celu tracić wątku. treść wiadomości w bazie jest nietknięta —
  `shared/links.ts` (od 2026-12-02 tam, od 2026-12-04 pod tą samą regułą także w dokumencie) mówi
  tylko, gdzie podzielić ją przy rysowaniu.
- **Zdjęcia lecą równolegle** (`Promise.all` zamiast pętli `await`): cztery z nich jedno po drugim to
  cztery rundy podróży po łączu, który jest i tak najwolniejszym ogniwem wysyłania.

## Wdrożone 2026-12-02 (drugi raz: drugi pasek przewijania)

Druga wysyłka tego dnia (`2c77a1b`), znowu przez publiczny adres, restart serwisu, `status: ok`,
bez migracji; na produkcji ten sam bundle co lokalnie (`assets/index-CUbkFgWS.js`).

Próba na `https://note.wincyj.pl`, Chromium `isMobile + hasTouch`, 390×844 / 390×500 / 320×600, w
najgorszym stanie jakim da się go doprowadzić (długi szkic + cztery zdjęcia w kolejce + otwarty panel
emotikonek):

- **żaden obcy element nie przewija** — ramka okna (`WindowFrame .body`) ma `scrollHeight == clientHeight`
  na każdej wysokości; przewija się tylko wątek, a w razie scisku siatka emotikonek, pole i sam panel
  pisania,
- pociągnięcie palcem po czacie nie przesuwa okna (`scrollTop` ramki i okna zostaje 0),
- guzik wysyłki mieści się w oknie także na 320 px (przed `min-width: 0` na `.pill` wystawał 11 px),
- zdjęcie 11,6 MB z przeglądarki: **380 ms** do odpowiedzi serwera, link `|_blank|noopener noreferrer` ✓.

Konta testowe usunięte razem z danymi (`npm run cli -- remove` + `prune`); na dysku serwera zero
plików z próby, katalogi rozmów 1/3/5 nietknięte.

## Wdrożone 2026-12-02 (zdjęcia w czacie: rozmiar, linki, telefon)

`./deploy/push.sh` przez **publiczny adres** (`HOST_SSH=ubuntu@57.129.68.45`, bo `wg0` stał i
`10.8.0.1` nie odpowiada), restart `note.wincyj.pl.service`, `status: ok`, bez migracji — rusza tylko
frontend i `shared/manifest.js`, baza nietknięta. Bundle na produkcji to ten sam plik co lokalnie
(`assets/index-DJ3CwxMc.js`).

Próba na produkcji, Chromium 390×844 (`isMobile` + `hasTouch`, czyli dokładnie ten układ, w którym
było zepsute), konto testowe założone i po próbie usunięte razem z danymi (`npm run cli -- remove`,
potem `prune` — folder rozmowy i bajty zdjęcia zniknęły z dysku):

- zdjęcie z telefonu **4032×3024 / 12,7 MB** (przed zmianą nie zmieściłoby się w ogóle w limicie 8 MB)
  → na serwerze **1600×1200 / 501 kB**; samo zmniejszanie 386 ms, **wysyłka po publicznym HTTPS 341 ms**;
- etykieta „zmniejszam…” widoczna, wysyłka w tym czasie nieaktywna;
- **zero przecięć** miniatur z bańkami i z nagłówkami wiadomości (w lokalnym wątku ze zdjęciami było ich
  236 przed naprawą), brak przewijania w poziomie na 320 / 390 / 600 / 1180 px;
- `https://note.wincyj.pl/status` i `www.example.com` rysują się jako linki z `target="_blank"`,
  `rel="noopener noreferrer"`, drugi łapie `https://`, a kropka zdania zostaje poza adresem.

## Decyzje (poprawka: drugi pasek przewijania na oknie czatu)

- **Przewija się wyłącznie wątek.** Po naprawie ze zdjęciami został jeden objaw: na telefonie obok
  wątku chodził drugi scroll, a pociągnięcie za niego przesuwało cały czat do góry. Źródło: panel
  pisania (panel emotikonek + kolejka zdjęć + pole) rósł nad wyżej niż miał miejsca, a to, co z niego
  wyciekło, stawało się przewijalną treścią ramki okna (`WindowFrame .body` ma `overflow: auto`).
  Krótkie okno = klawiatura na telefonie, dlatego widać to było tylko tam.
- **Kolejność ustępowania jest wyrażona w CSS, nie w kodzie:** panel emotikonek zwija się pierwszy
  (`min-height: 0` zdejmuje mu automatyczne minimum treści, siatka przewija się w środku i ma sufit
  `min(168px, 24vh)`), potem pole pisania (`min(160px, 22vh)`, a przy otwartym panelu `min(88px, 12vh)`
  przez `data-emoji` na panelu pisania), na końcu wątek (`flex: 1 1 0; min-height: 0`).
- **Dwie siatki bezpieczeństwa:** `.main` i `.app` mają `overflow: hidden`, więc cokolwiek urośnie nie
  przedostanie się już do ramki okna. `.writing` przewija siebie, gdyby mimo wszystko było za ciasno —
  to lepsze niż ucięty guzik wysyłki.
- **Przy okazji wyszło na jaw, że composer był o jedenaście pikseli za szeroki:** `.pill` (a w nim
  `textarea`) wnosił swoją naturalną szerokość ~20 znaków, przez co guzik wysyłki wystawał za prawą
  krawędź okna — wcześniej po prostu malował się poza niczym, z `overflow: hidden` zostałby ucięty.
  `min-width: 0` na `.pill` i `.input` zamyka sprawę na 320 px.
- **Próba nie może być zrzutem oka:** liczone są przecięcia prostokątów i `scrollHeight > clientHeight`
  dla elementów o `overflowY !== hidden`, na 320/390/430/600 px i wysokościach 400–932 px, w stanach
  „sam wątek / długi szkic / +zdjęcia / +emotikonki". Jedynym przewijalnym elementem okna ma być
  `_thread` (plus siatka emotikonek i pole, które przewijają siebie).

## Decyzje (poprawka: „miniatura poprzedniego zdjęcia")

- **Numer wiersza, który raz poszedł w świat, nie wraca** (`010_no_reused_ids.sql`: `AUTOINCREMENT`
  na `files.id` i `message_attachments.id`). `INTEGER PRIMARY KEY` to rowid — po skasowaniu najnowszego
  wiersza SQLite oddaje ten sam numer następnemu, a oba te adresy trzyma się w cache (pliki: rok,
  zdjęcia: doba). Stąd objaw: kasujesz zdjęcie, wrzucasz następne, przeglądarka rysuje **poprzednie**,
  choć serwer odpowiadał poprawnie. Przy kasowaniu przed migracją numery mogły być wyższe niż zostało
  `MAX(id)`, więc liczniki są dodatkowo przesunięte o 100.
- **Adres zdjęcia niesie moment wrzucenia**: `/api/chat/attachments/:id?v=<created_at>` (backend
  ignoruje zapytanie). To poduszka dla cache'y, które już zdążyły zapamiętać numery wydane przed
  migracją — bez niej musiałbyś czekać dobę albo czyścić pamięć przeglądarki.
- **Miniatura pliku, którego jeszcze nie wysłano, jest robiona raz** (`PendingThumb`: adres obiektu
  w `useEffect`, `revokeObjectURL` przy zniknięciu) i ma **własny klucz**, nie indeks. Wcześniejszy
  kod robił nowy adres obiektu przy każdym renderze — a render leci z każdym odpytywaniem rozmowy.

## Decyzje (ostatnia runda: życie w czacie)

- **Emotikonki to znaki, nie zasoby.** Panel (`apps/chat/EmojiPicker.tsx`) wkłada emoji w miejscu
  kursora (`emoji.ts: insertAtCaret` — liczy jednostki kodu, bo „❤️" to dwie), a treść wiadomości
  jedzie jak każdy inny tekst. W bazie nie ma nic nowego, historia rozmowy zostaje listą stringów.
  Lista jest krótka i pogrupowana (buzie, gesty, serca, zwierzęta, jedzenie, świat) — picker, którego
  trzeba szukać, to picker, którego się nie otwiera.
- **Zdjęcie idzie do rozmowy, nie do wiadomości.** Najpierw `POST /chat/conversations/:id/attachments`
  (surowe bajty, limit `CHAT_ATTACHMENT_MAX_MB` = 8 MB), potem `POST .../messages` z `attachment_ids`.
  Dzięki temu wiadomość może
  być **samym zdjęciem**, a upload, z którego nic nie wyszło, jest widoczny i zamiatany przez `prune`
  po 24 h. `message_attachments.conversation_id` + `ON DELETE CASCADE`: bajty przeżywają usunięcie
  konta, które je wrzuciło (`uploader_id SET NULL`), tak samo jak plik należy do zasobu, nie do osoby.
- **Czat to nie dysk.** `domain/media.js` przepuszcza tylko `.png/.jpg/.gif/.webp` i musi się zgadzać
  zarówno rozszerzenie, jak i `Content-Type`; reszta dostaje 415 `not_an_image`. Limit na wiadomość:
  4 zdjęcia (`CHAT_ATTACHMENTS_PER_MESSAGE`). Surowe pliki wykonywalne byłyby tu tym samym, czym
  śmieci w zasobach — tylko częściej wrzucanym.
- **Wiersz `message_id IS NULL` to upload, nie wiadomość.** Wiązanie z wiadomością dzieje się w
  transakcji i tylko wśród wierszy tego samego autora w tej samej rozmowie — stąd `400 invalid_attachment`,
  zamiast cichego podpięcia czyjegoś pliku.
- **Miniatury serwowane są z backentu** (`GET /api/chat/attachments/:id`, `Cache-Control: private`),
  więc `<img src>` działa na tej samej sesji co reszta API; przycisk powiększa w tym samym oknie
  (lightbox), bo przekierowanie do nowej karty w „systemie" byłoby pęknięciem iluzji.

## Decyzje

- **SQLite w pliku** `data/note.db` w folderze aplikacji; migracje `backend/src/db/migrations/NNN_*.sql`,
  rejestrowane w `schema_migrations`. Kopia zapasowa = skopiowanie pliku.
- **Bez ORM.** Repozytoria to surowy SQL; testy działają na prawdziwej bazie (pamięciowej), nie na mockach.
- **Kontrakt w `shared/`**: `manifest.js` (dane: lista aplikacji, kolory, limity) osobno,
  `schemas.js` (zod) osobno. Frontend importuje schematy **tylko jako typy**, więc zod nie wchodzi
  do bundla (271 kB → 181 kB).
- **Jeden proces, jeden port**: backend obsługuje `/api/*` i wydaje `frontend/dist`.
- **Rejestr aplikacji** (`frontend/src/shell/registry.tsx`) to jedyne powiązanie shella z aplikacjami.
- **Pozycje ikon w jednostkach siatki**, nie w pikselach — układ przeżywa zmianę rozmiaru okna/ekranu.
- **Stan okien nietrwały** (zamknięcie przeglądarki = czysty pulpit), a to co cenne (zakładki notatnika,
  ikony, karteczki) leży w bazie.
- **Kształt okna: uchwyt w ramce, granice w sklepie.** `WindowFrame` dokłada róg do przeciągania, więc
  gest mają wszystkie okna — także te, które o współrzędnych nie wiedzą — a `windowStore` liczy
  dozwolony zakres: 280×180 minimum (te same liczby co `min-width` w arkuszu), ekran minus położenie
  okna maksimum. W `.window` nie ma `max-width`/`max-height`: ograniczały mocniej niż sklep, a wtedy
  uchwyt rozjeżdża się z kursorem w czasie przeciągania.
- **Konta w aplikacji, nie w nginx.** Rejestracja otwarta (hasło dwa razy), logowanie po jednym
  haśle, „Zaloguj na 10 dni” = `Max-Age` ciasteczka. `auth_basic` został wyłączony, bo stałby
  przed ekranem logowania i odcinał nowych użytkowników.
- **Hasła**: scrypt + sól, format `scrypt$N$r$p$sól$hash` (parametry w środku → można podnieść bez
  utraty kont), `timingSafeEqual`, pozorowana weryfikacja gdy login nie istnieje (brak odpowiedzi
  „ten login istnieje, tylko hasło złe”).
- **Sesje**: losowy token w ciasteczku, w bazie wyłącznie jego SHA-256; wygasanie sprawdzane przy
  odczycie + `purgeExpired` przy logowaniach — bez schedulerów.
- **Własność danych**: `user_id` w każdej tabeli z treścią, filtr w każdym zapytaniu repozytorium,
  `assertUserId` jako strażnik. Cudzy id → 404 (nie potwierdzamy istnienia). Sesja notatnika i
  ulubione mają klucz główny per konto.
- **Konto `wincyj`** tworzy migracja i przejmuje dane sprzed kontów; hash `!locked` dopóki ktoś nie
  ustawi hasła przez `npm run cli` — jedyny uczciwy sposób na przejęcie cudzych starych danych.
- **Limit prób logowania** w procesie (okno 10 min) + osobny `limit_req` dla `/api/auth/` w nginx —
  rejestracja jest publiczna, więc zgadywanie hasła musi być drogie.
- **Pliki: bity na dysku, nazwy w bazie.** `data/files/<id zasobu>/<uuid>.<rozszerzenie>`; ścieżka jest
  składana wyłącznie z wygenerowanej nazwy i sprawdzana `path.resolve`, więc nazwa z żądania nie ma
  wpływu na to, gdzie zapisujemy. Nazwa dla człowieka jest osobną kolumną i zmienia się bez ruszania bajtów.
- **Upload strumieniowo** (`req.pipe(writeStream)`) zamiast `express.raw`: limit (100 MB) jest liczony
  w chunkach, a nie przez bufor parsera. Serwer dzieli RAM z innymi usługami i nie ma swapu — 100 MB
  w pamięci na wysłanie to była dziura do wykorzystania przez każde nowo zarejestrowane konto.
- **Właściciel / `edit` / `read`** — rola wyliczana z bazy w każdym zapytaniu (`roleFor`), nigdy z ciała
  żądania. `edit` pozwala pracować na plikach, ale nie współdzielić ani nie ruszać samego zasobu;
  współdzielenie i usunięcie zasobu ma wyłącznie właściciel.
- **Plik należy do zasobu, nie do autora**: `files.created_by ON DELETE SET NULL` (pozostaje „—"),
  bo skasowanie konta nie może niszczyć czyichś dokumentów. Zasoby idą za właścicielem kaskadowo.
- **Nowa aplikacja = migracja z ikoną.** Pulpit jest jedynym wejściem do aplikacji, więc `004_files_icon.sql`
  dokłada „Pliki" pod ostatnią ikonę każdego istniejącego pulpitu i na koniec obu pasków (004 jest na
  ikonę plików, a `006_chat_icon.sql` na ikonę czatu — ten sam zabieg).
- **Czat: para ma jeden wątek.** `conversations.pair_key` (`minId:maxId`, UNIQUE) rozstrzyga wyścig
  „dwoje kliknęło jednocześnie" bez sprawdzania wprzód; druga strona po prostu wczyta ten sam wątek.
- **Wiadomość należy do rozmowy, nie do autora** (`messages.author_id ON DELETE SET NULL`) — skasowanie
  konta nie wymazuje tego, co ktoś powiedział komuś innemu; znika tylko jego członkostwo w rozmowie.
- **Okno edycji liczy się od `created_at`, nie od ostatniej poprawki** (`domain/chat.js`: `isEditable`,
  `editable_until`). Serwer decyduje i wysyła `can_edit`; przeglądarka tylko to rysuje i odlicza sekundy
  do tej samej chwili.
- **Czat bez websocketów: odpytywanie co 3 s** (`CHAT_POLL_MS`), dopóki okno jest otwarte i widoczne.
  Jeden proces, jedno żądanie, nic do odtworzenia po restarcie; `?after=<id>` niesie tylko to, co nowe.
- **Przeczytane = pobrane.** Znacznik `conversation_members.last_read_at` aktualizuje się przy odczycie
  wiadomości, więc licznik nieprzeczytanych jest liczony w bazie i drugi okienko widzi to samo.
- **To, czyja jest wiadomość, mówi serwer** (`from_me` w `MessageSchema`) — okno czatu nie zagląda do
  store'a logowania, więc aplikacje nie zależą od `shell` i bańka wie, po której stronie stanąć.
- **Kształt wątku to czyste funkcje** (`apps/chat/chatView.ts`: `startsGroup`, `avatarHue`,
  `avatarInitial`): grupowanie po autorze i 5 minutach, kolor awatara z nicku. Komponent tylko pyta
  „rysować imię tutaj?" i ma to testowane bez renderowania.
- **Wąskie okno: lista rozmów za przyciskiem** (`@media (max-width: 620px)`, `data-side` na kontenerze).
  jsdom nie ma `matchMedia`, więc komponent pyta o niego przez `typeof` i bez niego przyjmuje „jest szeroko".
- **Stan czatu rozchodzi się po chwili `since`, nie po id wiadomości.** Odpytywanie pyta „co się zmieniło
  od tamtej chwili" i dostaje nowe + poprawione + usunięte, a w odpowiedzi `watermark`, które oddaje
  następny raz. Granica jest `>=`, więc wiersz graniczny przychodzi dwa razy — to cena za to, żeby
  wiadomość napisana w tej samej milisekundzie co znacznik nie zginęła; okno scala po `id`.
- **Usunięcie wiadomości to nagrobek** (`messages.deleted_at`, treść czyszczona). Wcześniejsze
  `DELETE FROM messages` znaczyło, że druga strona czytała wiadomość, której już nie ma, i nie miała jak
  się o tym dowiedzieć. `unread` nagrobków nie liczy.
- **Rozmowa wieloosobowa bez `pair_key`.** Grupa ma `title` (może być pusty — wtedy lista osób) i żadnych
  ograniczeń pary; `pair_key` zostaje tylko dla 1:1, więc unikalność pary dalej działa, a grupa niczego
  nie łamie (SQLite i na `ADD COLUMN`, i na wielokrotne NULL w UNIQUE). Dodanie osoby do rozmowy 1:1 to
  `409 direct_conversation` — klucz mówiłby dalej, że to para.
- **Znaki nieprzeczytanych należą do pulpitu** (`shell/badgeStore.ts`, `GET /chat/unread`,
  `BADGE_POLL_MS = 5 s`). Pulpit nie może importować aplikacji, więc sam pyta i sam rysuje liczbę w rogu
  ikony (dok, launcher, pulpit); aplikacja czatu o istnieniu znaku nie wie.
- **Notatnik nie ma historii** (migracja `007_drop_note_revisions.sql` kasuje tabelę `note_revisions`).
  Historia była zgadywanką: autozapis co 500 ms, każdy skuteczny zapis dodawał wpis, a lista „Historia”
  zapełniała się wersjami, których nikt nie otwierał. Notatka to teraz dokładnie to, co w polu tekstowym —
  jeden `UPDATE` i nic obok. Świadomie **nieodwracalne**: przed wdrożeniem kopia bazy ląduje w
  `/home/ubuntu/backups`, tam leży `note-*.db`.

## Konwencje

- Zależności jednokierunkowe: `http → repos → domain`, `shell → registry → apps → shared`.
- Logika poza komponentami: komponent React renderuje i przekazuje zdarzenia, reszta to czyste funkcje.
- Testy frontendu pytają o role i etykiety (`getByRole('button', { name: 'dodaj' })`), nie o klasy CSS.
- **Akcje wiersza idą pod trzy kropki** (`shared/RowMenu.tsx`): menu otwiera się przy krawędzi wiersza,
  pozycjonowane `fixed`, bo wiersze żyją w przewijanych panelach. Testy otwierają je przez
  `test/rowMenu.ts` (`pickRowAction`), więc wszędzie tak samo. Tworzenie ("Nowa notatka") zostaje
  widoczne — kropki są na to, co grozi zmianą albo stratą.
- Każde okno aplikacji ma jeden klucz (`appId`), foldery `folder:<id>` — stąd aplikacje są singletonami,
  a foldery można otworzyć wiele razy.

## Na serwerze: pliki a nginx (pułapka na przyszłość)

Każde miejsce, które przyjmuje ciało większe niż kilka kilobajtów, potrzebuje **własnego `location`
z `client_max_body_size`**. Domyślna setka nginx to 1 MB i nie pyta aplikacji o zdanie: pierwszy
telefonowy kadr wracał jako 413 ze strony HTML, a aplikacja nie widziała bajtów. Dlatego
`deploy/nginx/note.wincyj.pl.conf` ma `location /api/files/` (105 m),
`location ~ ^/api/chat/conversations/[0-9]+/attachments$` i
`location ~ ^/api/workspaces/[0-9]+/images$` (oba 12 m przy limicie aplikacji 8 MB) —
nginx jest zawsze hojniejszy o zapas, żeby to aplikacja odpowiadała 413 po polsku (`file_too_large`).
Do tego `proxy_request_buffering off`, żeby wolne wrzucanie nie leżało buforem na dysku serwera.
Każde kolejne miejsce z ciałem większym niż kilka kB dorzuca własny blok, nie podnosi wspólnej setki.

## Wdrożone 2026-12-04 (dokument: zakładki na telefonie i adresy jako linki)

Druga wysyłka tego dnia. Zmiany są **wyłącznie po stronie przeglądarki** (`frontend/**`), więc bazy
nie ruszamy, nginx-a też nie (żadnego nowego `location` nie przybyło): `npm run build` →
`rsync` na `ubuntu@57.129.68.45:/home/ubuntu/src/note` (bez `.git`, `node_modules`, `data`, `*.db*`)
→ serwer podaje nowy plik sam, bo statyki czyta z `frontend/dist`. Restart serwisu nie był potrzebny.
Produkcyjny `index.html` wskazuje `assets/index-DAZcYLmx.js` + `assets/index-Df5z33G7.css` oba 200,
ten sam hash po `curl` i lokalnie.

Próba w Chromium na `https://note.wincyj.pl`, 390×844 (`isMobile` + `hasTouch`), konta
`wstab1204a` / `wstab1204b` założone na czas próby i **usunięte po niej** (`cli remove` + `prune`):

- pasek zakładek ma **53 px** wysokości, przyciski 40 px (`min-height`), a wybrany widok dostaje
  **całe 639 px** zostające po nim — dokument i wątek mają identyczną ramkę, nic na siebie nie nachodzi;
  (przed naprawą siatki pasek rozciągał się na 210 px, bo `align-content: stretch` rozdzielał wolny
  pas na każdy auto-wiersz; teraz `grid-template-rows: auto minmax(0, 1fr)` dla `data-view`),
- start: `data-view=document`, dokument widoczny, wątku nie ma na ekranie (ale żyje i pyta),
- wiadomość od drugiego konta w trakcie pracy nad dokumentem → **`Czat ①`** (licznik w zakładce),
- klik w `Czat`: `data-view=chat`, dokument `hidden`, wątek na pełnej szerokości 390 px, wiersz
  widoczny, **licznik zgaśnięty**,
- pisanie z poziomu zakładki działa (pole + „Wyślij" na dole, odpowiedź widoczna od razu),
- „Dokumenty" w pasku zakładek otwiera listę **znad rozmowy** (2 dokumenty, tło przyciemnione),
- klik w adres w akapicie → `window.open('https://note.wincyj.pl/…', '_blank',
  'noopener,noreferrer')` i **nowa karta** (`page` event), a klik w tym samym akapicie z kursorem
  w środku — nic nie otwiera, Ctrl+klik otwiera znowu,
- wklejenie `a to https://note.wincyj.pl/status i www.b.pl` daje
  `<a href="https://note.wincyj.pl/status">…</a>` i `<a href="https://www.b.pl">www.b.pl</a>`,
  w zapisie (`PATCH`) i w logu zmian zostają prawdziwe znaczniki, nie tekst.

**Ślepy zaułek po usunięciu ostatniego dokumentu (telefon).** Pusty ekran nie miał nagłówka, więc
nie było na nim ani `Dokumenty`, ani `Nowy dokument` — lista z formularzem stoi w panelu, który na
telefonie jest zamknięty, a pasek zakładek istnieje tylko wtedy, gdy jest dokument z rozmową. Naprawa:
ekran bez dokumentu ma własny środkowy blok `Załóż pierwszy dokument.` + przycisk `Nowy dokument`
(`create-blank`, jedno tapnięcie = dokument bez nazwy, tytuł nadaje serwer) i `Dokumenty` u góry
(`list-open`, ten sam testid co w pasku zakładek — widoki się wykluczają). Przejrzane w Chromium
390×844: `⋮ → Usuń dokument` → pusty ekran → `Nowy dokument` → dokument z jednym akapitem i wiersz
w liście; `Dokumenty` z pustego ekranu otwiera listę z formularzem.

Po próbie: `users 7`, `workspaces 0`, `workspace_blocks/members/images/events 0`,
`data/files/workspaces` usunięty, `integrity_check: ok`, serwis `active`.

Ten sam scenariusz był przejrzany lokalnie (backend na kopii bazy w `.scratch`, vite na 5173) —
lokalnie wyszły dwa błądy, których jsdom nie widział: rozmiar paska zakładek (siatka) i `seen = 0`
jako bazeline nieprzeczytanych (rozmowa, która była pusta, nie zapalała licznika nigdy).

## Wdrożone 2026-12-07 (workspace: wklejony adres, pusty wiersz, znak wpisu)

Dwa commity (`4135dec`, `f8bbf9b`), **wyłącznie `frontend/**`** — ani jednej migracji, ani jednej
zmiany w backendzie. `git push` → `./deploy/push.sh` (testy 1351, lint, `npm run build`, `rsync`;
`install.sh` staje na sprawdzaniu portu 8120 i o to chodzi) → restart serwisu. Kopia bazy zrobiona
przez ostrożność, nie przez migrację: `/home/ubuntu/backups/note-przed-workspace-2026-12-07T12-18-33.db`,
`integrity_check: ok`. Po restarcie: `active`, `/api/health` → `{"status":"ok"}`.

Produkcja podaje nowy build — ten sam hash lokalnie i przez `curl`:
`assets/index-CY3XxPcG.js` + `assets/index-Ft1NUjqr.css` (oba 200), a w samym CSS siedzi teraz
`--link: #7cc0ff`, `_page > :not(:first-child) { border-top: 1px … }` i `_blockRow::before { content: "›" }`.
`/api/workspaces` bez ciasteczka oddaje 401, czyli API żyje i pilnuje dostępu.

Co poprawione:

- **Wklejony adres był linkiem tylko w jednej ścieżce.** `walkPasted` linkował tekst siedzący w
  znacznikach, a nagi tekst ze schowka (tak Chromium oddaje adres z paska adresu) i **wszystkie
  wiersze poza pierwszym** szły bokiem — w bazie zostawały literami. Teraz każdy wiersz przechodzi
  przez `linkifiedMarkup`. Testy padają bez tej poprawki (sprawdzone mutacją).
- **Pod wpisem dorasta pusty wiersz** (`ensureLastBlock`): wklejenie kończące dokument i obraz na
  jego końcu. Wcześniej każdy kolejny wpis kosztował naciśnięcie Enter, a skasowanie ostatniego
  akapitu zostawiało dokument, do którego nie było gdzie kliknąć.
- **Odnośnik widoczny** (`--link` zamiast granatu przeglądarki, ten sam w dokumencie i w czacie) i
  **wpisy rozróżnialne**: `›` przy lewym marginesie + włoska kreska nad wierszem, jaśniejące w fokusie.

Wzorzec wizualny przejrzany w headless Chromium na **dokładnej kopii arkuszy** (800 px i 390 px):
cztery wpisy z adresami, cytat, lista, pusty wiersz na końcu — linki czytelne, kreska widać, lista nie
dostaje drugiego znaku. **Nie** robione na koncie produkcyjnym (backend bez zmian, a filtr akapitów
jest tym samym kodem, który przechodzi testy backendu) — jeśli coś na żywym dokumencie będzie
nieczytelne, korekta jest w `WorkspaceApp.module.css` (`--link`, `content`, `border-top`).

## Wdrożone 2026-12-07, drugi raz: pusty wiersz po wpisaniu tekstu

Zgłoszenie po pierwszym wdrożeniu: „wpisałem w nowej linii jakiś tekst i po prostu wyszedłem z tej
linii nie naciskając Enter — niestety nie utworzył się nowy pusty wpis". Słusznie: pusty wiersz
dorastał tylko po **wklejeniu** i po **obrazie**, a samo pisanie nie było dla nikogo powodem, żeby o
niego poprosić.

Reguła przestawiona z „przy okazji wklejenia" na **każdy zapis**: `flush()` (klapa 500 ms, ta sama,
która wysyła akapit na serwer) na końcu woła `ensureLastBlock()`. Jedno miejsce przykręca regułę do
pisania z klawiatury, do wyjścia z akapitu (`blur` też zapisuje) i do paska narzędzi naraz; nie ma
cienia szansy, że któraś ścieżka zapisze pełny wiersz na końcu dokumentu i o nim zapomni.
`joinWithPrevious` dostaje `flush({ keepTrailingRow: false })` — `Backspace` na początku linii to
człowiek, który wiersz **zabiera**, więc pusty nie może mu wracać pod palce w tej samej sekundzie.
Usunięcie wiersza (`×`) podobnie: nic nie dorzuca, pusty wróci przy najbliższym zapisie.

Testy: 1070 na froncie (nowe cztery: zapis dokłada wiersz / dokument kończący się pustym nie pyta o
nic / łączenie w górę nic nie dokłada / „wpisałem i wyszedłem bez Enter" na oknie dokumentu).
Zamknięte mutacjami: usunięcie `ensureLastBlock()` z `flush` ubija dwa z nich, przywrócenie
`flush()` w `joinWithPrevious` — trzy.

Wdrożenie tym samym tokiem co dwie godziny wcześniej (znowu **tylko `frontend/**`**, zero migracji):
`./deploy/push.sh` → `install.sh` staje na porcie 8120 → restart → `active`, `/api/health` ok.
Produkcja podaje `assets/index-BeeeLxP2.js` (ten sam hash lokalnie i przez `curl`, w środku
`ensureLastBlock`) i niezmieniony `assets/index-Ft1NUjqr.css` — tej poprawki w arkuszach nie ma, bo
cała jest w logice sklepu. `/api/workspaces` bez ciasteczka → 401.

## Wdrożone 2026-12-07, trzeci raz: klik w nazwę rozmowy otwiera dokument

Tutaj pierwszy raz tego dnia zmienia się **backend** (`CONVERSATION_SELECT` + `shapeConversation`,
`shared/schemas.js`), więc restart był obowiązkowy, nie opcjonalny. Kopia przed restartem:
`/home/ubuntu/backups/note-przed-czat-dokument-2026-12-07T12-56-57.db`, `integrity_check: ok` (migracji
nie ma żadnej). Po `./deploy/push.sh` → restart: `active`, `/api/health` ok, front podaje
`assets/index-D2dMRV2A.js` + `assets/index-DDyj-OE-.css` (ten sam hash lokalnie i przez `curl`).

Próba na `https://note.wincyj.pl` dwoma kontami założonymi na czas próby i **usuniętymi po niej**
(`cli remove` ×2 + `prune`), przez API (curl + ciasteczka):

- dokument `Plan probny` (id 8) + zaproszenie drugiego konta → rozmowa 10; lista Czatu **właściciela**:
  `workspace_id = 8`, lista **zaproszonego**: `workspace_id = 8`, nagłówek wątku (`GET …/conversations/10`):
  `workspace_id = 8` — więc przycisk w nagłówku ma z czego korzystać,
- rozmowa 1:1 między tymi samymi kontami → `workspace_id = null` (nazwa nie udaje drogi do dokumentu),
- po sprzątaniu: `users 10→8`, `workspaces 2→1`, `workspace_blocks 6→5`, `workspace_members 2→1`,
  `conversations 11→9`, `conversation_members 20→16`, `messages 127` bez zmian (wątki próby nie miały
  wiadomości), `LIKE 'proba-czat-%'` → 0 wierszy, `integrity_check: ok`.

Kliknięcia w przeglądarce nie przerabiałem na produkcji (nie ma tu automatu do logowania) — trzymają
je testy: pięć na oknie Czatu (nazwa prosi pulpit o `openApp('workspace', { payload: { workspaceId } })`,
klik w zdanie pod nazwą zostaje przy rozmowie, zwykła rozmowa nie prosi o nic, przycisk w nagłówku,
brak przycisku dla zwykłej) i dwa na oknie dokumentu (payload wskazujący inny dokument przełącza okno,
payload bez dokumentu nie prosi o żaden). Wszystkie zgaśnięte mutacjami.

## Znane ograniczenia / następne kroki

- Wybrane sterowanie bilarda pamięta **przeglądarka**, nie konto: na innym telefonie trzeba je
  ustawić ponownie. Świadomie — gierki nie mają własnych tabel, a jedna wartość w bazie za pasek
  przełączników to cena, której nikt nie poprosił. Ustawionego kadru nie pamiętamy wcale.
- Swobodna kamera nie ma gestu dwoma palcami ani kółka myszy: obraca ją przeciągnięcie, a dystans daje
  suwak. Dwa palce w jednym `PointerEvent`-owym szkielecie to osobna robota.

- Arkanoid: pięć planów i po pięciu kręcą się od nowa; nie ma edytora planów, drugiego gracza ani
  kapsułek zmieniających tor kuli (magnez, tunel). Rekord, tak jak w pinballu, zna tylko ta
  przeglądarka.
- Pinball: rekord żyje w `localStorage`, więc na innym urządzeniu zaczyna się od zera; nie ma
  przechylania stoiska (tilt), trybów difficulty ani zapisu partii w połowie. Dźwięk jest syntezowany,
  nie sample — brzmi jak 1989, bo tak miał.
- Okno zmienia się tylko za dolny prawy róg: nie ma ciągnięcia za lewą ani górną krawędź, nie ma
  rozmiaru z klawiatury, a wybrany kształt nie przeżywa zamknięcia karty (geometria jest nietrwała
  z tym samym założeniem co reszta okna).
- Kolejność aplikacji w doku i launcherze zapisuje baza, ale nie ma jeszcze interfejsu do przeciągania
  po samych paskach.
- Notatnik nie ma autoformatowania ani markerdownu — czysty tekst.
- Workspace: **Enter w środku akapitu duplikuje jego ogon** (stare, nie od tej zmiany — zapisane 2026-12-07,
  widać na produkcji). Akapit trzymany pod kursorem nie jest przemalowywany, więc `blur`, który przychodzi
  po podziale, zapisuje stan sprzed podziału: zostaje i nowy wiersz z przeniesionym tekstem, i stary wiersz
  z nim jeszcze raz. Na końcu akapitu nie szkodzi (przecinamy po całości). Naprawa: po `splitBlock` oddać
  temu wierszowi to, co w nim zostało (`before`), nie pozwalać `blur`owi zapisywać tego, co zeszło niżej.
- Workspace: adres wpisany palcami **czeka na link do chwili opuszczenia akapitu** — dopóki kursor siedzi
  w zdaniu, `https://…` jest literami (odnośnik wciśnięty między nie wyniósłby kursor znad pisanego), więc
  klik w adres w akapicie, który właśnie piszemy, nadal tylko przesuwa kursor (Ctrl/Cmd otwiera). Tak samo
  adres trzymany w zaznaczeniu — inaczej pasek formatowania nie miałby na czym działać.
- Workspace: adres pocięty przez schowek skleja się w odnośnik tylko wtedy, gdy lewy kawałek
  **urywa się w środku adresu** (`https://` | `example.com`, `htt` | `ps://a.pl`). Kiedy lewy kawałek
  mieści adres w całości (`<b>https://a.pl</b>` + `x=1`), link kończy się na granicy znacznika, a
  `x=1` zostaje tekstem — świadomie: reguła, która sklejała każde sąsiedztwo adresu, włożyłaby do linku
  następne słowo (`…</b>i wróć`).
- Workspace: adres schowany przez nadawcę we własnym `<a href="mailto:…">` zachowuje cel nadawcy.
  Litery mówią `https://…`, ale klik idzie tam, dokąd prowadzi cudzny link — nie poprawiamy tego po
  cichu, bo nadawca powiedział wyraźnie, dokąd te słowa mają prowadzić.
- Workspace: puste pole dokumentu chowa znak `›` dzieki `:has()` w arkuszu — w testach
  tego nie widać (testy pilnują atrybutu, nie pikseli). Przeglądarka bez `:has()`
  zostawi znak obok ramki: reguła przepada cicho, pole dalej jest polem.
- Workspace: **jednostką współdzielenia jest akapit**, nie znak. Dwie osoby w tym samym akapicie
  w tej samej sekundzie → wygrywa ostatni zapis (brak OT/CRDT — świadomie, patrz decyzja niżej).
  Nie ma kursorów innych osób, historii wersji, eksportu do PDF-a ani przeciągania akapitów;
  kolejność zmieniają tylko Enter, Backspace i usunięcie bloku.
- Brak odzyskiwania hasła (jest `npm run cli -- set-password`), brak zmiany hasła z poziomu
  interfejsu i brak widoku „ moje aktywne sesje”.
- Limit prób logowania żyje w pamięci procesu — po restarcie licznik startuje od zera.
- Pliki: brak pobierania wielu naraz (zip), brak podglądu w oknie, brak limitu miejsca na konto
  (liczy się tylko rozmiar pojedynczego pliku) — każdy może założyć dowolną liczbę zasobów.
- Usunięcie zasobu kasuje folder z dysku od razu; nie ma kosza ani odzyskiwania plików.
- Nazwa pliku jest etykietą w bazie — dwa pliki w zasobie mogą nazywać się tak samo (rozróżnia je data).
- Zdjęcia w czacie nie mają miniatur w sensie rozmazywania (serwer oddaje oryginalne bajty) ani
  limitu miejsca na rozmowę — liczy się tylko limit na plik (8 MB) i 4 na wiadomość. Od strony
  wysyłki plik jest już mały (zmniejszany w przeglądarce), ale serwer nadal nie produkuje
  pomniejszonych wersji do wyświetlania: do rozmowy wracają te same bajty, które ktoś wysłał, więc plik
  wrzucony przez inny klient (albo z `?name=` innej aplikacji) leci w całości.
- Grupy istnieją, ale nie ma z nich wyjścia (tylko autor może dopisywać, nikt się nie wypisuje) ani
  szukania w wiadomościach; powiadomienie to liczba na ikonie, nie komunikat systemowy. Znak znika do
  5 s po przeczytaniu, bo pulpit pyta własnym rytmem — okno czatu mu o tym nie mówi.
- Usunięta wiadomość znika bez powrotu (brak kosza), a edytowana nie zachowuje poprzedniej wersji.
  Notatki też nie mają historii — patrz decyzja poniżej.

## Decyzje (Graveyard — pinball w jednym pliku HTML, serwowany obok pulpitu)

- **Jeden plik, zero zależności.** `graveyard-pinball.html` (89 kB) ma własny `<style>` i `<script>`:
  canvas, Web Audio i `localStorage`. Nie importuje niczego, więc da się go otworzyć z dysku,
  wysłać mailem i wrzucić na dowolny serwer — dlatego nie jest komponentem Reacta jak pozostałe gry.
- **Buduje się go razem z frontem, ale osobno od niego żyje.** `deploy/copy-standalone.js` kopiuje
  plik do `frontend/dist`, a `express.static` oddaje go przed fallbackiem SPA. Nie ma vhosta, nie ma
  logina, nie ma zapisów w bazie: rekord stołu zna tylko przeglądarka, dokładnie jak w Arkanoidzie.
- **Fizyka nie ma prawa wypuścić kuli.** Geometria to zamknięte polilieinie (koniec odcinka jest
  początkiem następnego), a każdy z dziesięciu podkroków kończy się twardym klampem do wnętrza
  obwodu. Audyt: 75 zrzutów kuli w 75 miejscach stołu — zero klinów, zero ucieczek; 120 s soaku przy
  realnych wejściach — zero ucieczek.
- **Półki są zakazane.** Test `polki` wylicza nachylenie każdej krawędzi stołu; poziome dno prosników
  i prosty bank tarcz zamieniły się w pochylenia, żeby kula zjeżdżała, a nie leżała. Flippery
  przenoszą na kulę prędkość kątową (`ω × r`), więc czubek wystrzeliwuje ją ~1200 px/s — dawniej
  znak `ω` był odwrócony i uderzenie miało 200 px/s.
- **Sterowanie dotykowe liczy palce, nie ekrany.** Każdy dotyk śledzi własny `touch.identifier`:
  lewa połowa to lewy flipper, prawa to prawy, puszczenie jednego palca nie zwalnia drugiego,
  `touchcancel` sprząta oba, a `visibilitychange` pauzuje partię. Spacja i strzałki idą w
  `preventDefault`, więc strona nie skacze podczas gry.
- **Ekrany są po angielsku, kod po polsku.** Napisy HUD (`SCORE`, `BALL 1/3`, `MULT`, `HIGH`,
  `NUDGE`, `PAUSE`, `MUTE`, `HOLD TO LAUNCH`, `TILT`, `GAME OVER`) są arcade'owe zgodnie z
  zamówieniem; identyfikatory i komentarze zostają polskie jak w reszcie repozytorium.

## Decyzje (Graveyard jako aplikacja note — plik HTML w ramce, nie port na Reacta)

- **Gierka jest tym samym plikiem, nie jego kopią.** `GraveyardApp` nie przepisuje stołu na
  komponent: pobiera `/graveyard-pinball.html` i wstawia go do ramki. Fizyka, HUD i audio są więc
  dokładnie te same co w pliku otwieranym z dyska — nie ma drugiego źródła prawdy, które by
  rozjechało przy pierwszej poprawce.
- **`srcDoc`, nie `src`.** Współdzielony `/etc/nginx/sites-enabled/wincyj-services.conf` dokłada
  `X-Frame-Options: DENY`, a to blokuje osadzenie nawet tego samego źródła — sprawdzone na
  produkcji: `src` dostaje „Refused to display", `srcdoc` odpala grę i `localStorage` działa.
  Nie ruszamy cudzego vhosta dla jednej gierki.
- **Ramka dostaje fokus po załadowaniu.** Inaczej podwójne kliknięcie w ikonę zostawia klawiaturę
  na pulpicie i pierwsze sekundy gry są głuche. Pod stopką wisi przypomnienie, a na telefonie
  stopki nie ma (`@media (hover: none)`), bo tam startuje sam dotyk.
- **Okno 520 × 780, nie 560 × 900.** Plik skaluje się sam do ramki (480 : 910), więc okno tylko
  decyduje, jak dużo czerni zostanie po bokach; 900 px nie mieściło się na biurku 900 px razem
  z paskiem tytułu.
- **Migracja 018 siada obok pozostałych gierek**, na pierwszym wolnym miejscu w folderze „Gry",
  tak jak 013/014/016/017 — nowe konto dostaje ją z `GAMES` w manifeście przy zakładaniu pulpitu.

## Decyzje (Graveyard — szata graficzna wg obrazka i co z niej wynikło w fizyce)

- **Rysunek jest licencją dla geometrii.** Na obrazku są dwie jasne szyby po bokach, czerwone koło
  zębate w środku, zielone gumowe bandy na dole, pierścień rzymskich cyfr i wieś pod spodem — stół
  przeniesiono 1:1 na płótno 480 × 1080: `Art.korytarze`, `Art.kołoZębate`, `Art.bandy`,
  `Art.wieś`, `Art.plama`. Warstwa statyczna jest raz rysowana do offscreenu, więc animacja nic nie
  kosztuje w pętli.
- **Koło zębate to przeszkoda, nie tapeta.** `KołoZębate` liczy zderzenie kuliste (zasięg = zęby +
  kula), a przy trafieniu dodaje kuli prędkość styczną `ω · (r + 9)`: kula oblizująca koło zostaje
  wyrzucona zgodnie z obrotem. Po uderzeniu koło dostaje `przyspieszenie`, które samo gaśnie —
  sprawia wrażenie, że żre, kiedy jest bite.
- **Kolizja to promień kuli plus grubość szyny.** `R_KULA + grubość` (tarcza: 9 + 4 = 13). Bank
  GRAIL oparty wcześniej o przegrodę wyrzutni przy x = 428 dotykał kuli toczonej korytarzem (środek
  kuli x ≈ 441) i wyżerał z niej energię — kula nie przełamywała bramy i wracała na korytarz.
  Tarcze kończą się teraz w 404, R-I-P w 406; luz do kuli w kanale jest większy niż dwie grubości.
- **Słupki gumowe trzyma się na linii bandy**, nie w lustrzanym odbiciu lewej strony: prawa banda
  startuje od przegrody (x = 430), nie od ściany, więc słupek przy x = 440 stawał w samym korytarzu
  wyrzutni i zbijał strzał. Teraz (420, 827), (411, 895), (395, 956).
- **Banki nie zamykają torów.** Lewy bank zaczyna się 48 px od ściany (x = 60), żeby tor orbitalny
  po lewej (czujniki 36/472 i 32/382) pozostał przejezdny, i jest pochylony 18° w dół — kula
  zjeżdża po nim do środka, nie leży na nim.
- **Szukanie kuli (`stojak` > 2 s).** Kieszeń między uniesionym flipperem a bandą trzyma kulę w
  równowadze: dwie powierzchnie o normalnych ze składową do góry dają punkt spoczynku. Zamiast
  układać geometrię w nieskończoność, kula po dwóch sekundach bezruchu dostaje kopnięcie w dół —
  jak ball search w prawdziwym automacie. Audyt 75 zrzutów: zero wiszenia, zero postojów, średnie
  odprowadzenie 3,3 s.
- **Mnożnik bonusa (`mnożnikBonusa`) to osobna ścieżka od `mnożnik` (D-I-E).** Wkłady ½ ⅓ ¼ zgarnia
  się rolloverami w środku stołu; komplet zwiększa mnożnik do ×4 i zapala lampy od nowa. Przelicznik
  partii (`tally.bonus`) idzie przez `bonusKroki · bonusKrok · mnożnikBonusa`, żeby D-I-E pozostało
  mnożnikiem punktów, a GRAIL — mnożnikiem bonusa.
- **Sprawdzone lokalnie po zmianie:** biurko 1280 × 900 i telefon 390 × 844 w oknie note (ramka
  518 × 706 i 390 × 512), start klawiaturą i dotykiem, `PLAYING` z rosnącym wynikiem, 75 zrzutów
  kuli bez kieszeni, trzy wsady = `BONUS ×2` na DMD.

## Decyzje (workspace — dokument redakcji wspólnej z czatem)

Pytanie było z dwu stron: „notatnik jest mój i tyle, a chcę pisać dokument z kimś" oraz „niech to
będzie coś jak Word — żebym wybrał czcionkę, wielkość, podkreślenie, skreślenie, włożył obraz i żeby
druga osoba widziała to w ciągu kilku sekund". Do tego czat, który pojawia się **dopiero gdy są
jacyś ludzie** i który da się zsunąć.

- **Akapit to wiersz, nie znacznik.** `workspace_blocks`: `html` (tylko śródliniowe znaczniki),
  `style`, `align`, `position REAL`, `version`. Kształt akapitu w **kolumnach** zamiast w tagach, bo
  tagi blokowe byłyby drugą, sprzeczną wersją tej samej informacji — a `version` bloku jest tym, co
  liczy log zmian. Nagłówek to `div` z klasą: `formatBlock` w przeglądarce przebudowałby element pod
  kursorem i zgubił zdanie, a tu zmiana kształtu to jedna kolumna i jedno `PATCH`.
- **Listy to sąsiedztwo.** `bullet` obok `bullet` to bieg, który arkusz skleja w `<ul>` przy
  rysowaniu (`documentModel.renderRuns`); w bazie nie ma `<li>`, więc wklejenie cudzej listy nie
  mnoży struktur, których nikt nie edytuje.
- **Kolejność liczy serwer.** Klient mówi „wstaw pod tym" (`after`), a nie „na pozycji 4,5" —
  ułamkowe pozycje daje się dzielić bez przepisywania dokumentu, a kiedy dziury się wyczerpią,
  serwer numeruje całość od nowa (`renumber`). Dzięki temu dwa okna nie walczą o liczby.
- **Log zmian zamiast gniazd.** `workspace_events` (`seq AUTOINCREMENT`, przycinany do
  `WORKSPACE_EVENT_LOG_KEEP`), okno pyta `?since=<watermark>` co 2 s, wpis leci po 500 ms
  wstrzymania. Zdarzenie niesie **gotowy akapit**, więc cudza zmiana to zero dopraszania; okno z
  kursorem starszym niż zachowany log dostaje `reset: true` i czyta dokument od nowa — to nie błąd,
  to poniedziałek po weekendzie z otwartą kartą.
- **Nie nadpisujemy tego, kto pisze.** `canApplyRemote(focused, dirty)`: akapit z fokusem i własną
  niezapisaną zmianą jest chroniony, reszta dostaje wersję serwera. Razem z debounce'em i jednym
  żądaniem na wsad daje to widoczność ~2,5 s bez rugowania kursora ze zdania. Świadomie **bez OT/
  CRDT** — jednostką współdzielenia jest akapit; dwie osoby w jednym akapicie w tej samej sekundzie
  to ostatni zapis wygrywa, a dokument nigdy nie jest częściowo nadpisany.
- **HTML akapitu przechodzi przez serwer.** `domain/workspaceHtml.js` na `sanitize-html`: biała
  lista tagów śródliniowych + osiem właściwości stylu, odrzucone `script`, `iframe`, handler,
  `<style>`, `javascript:` i **`<img>`**. Obraz nie jest znacznikiem w zdaniu, tylko osobnym blokiem
  pod własnym adresem — inaczej cudzy `<img onerror>` omijałby cały filtr. Edytor przegląda
  wklejany HTML **tą samą** listą (`richText.pastedBlocks`, `insertInlineHtml` przez `DOMParser`),
  więc to, co ktoś wklei z banku albo z cudzego bloga, nie wchodzi do DOM-u w oryginalnej postaci.
- **Odpowiedź po zapisie jest wersją ostateczną.** `PATCH …/blocks` zwraca akapity po filtrze, i to
  one wracają na ekran: piszący widzi dokładnie to, co zobaczą inni. Akapit, który zmienił się w
  trakcie żądania, zostaje w `pending` i jedzie następny razem — żaden wpis nie ginie w locie.
- **Czat to rozmowa z Czatów, nie nowy byt.** Pierwsze zaproszenie zakłada grupę o tytule dokumentu,
  drugie dopisuje do *tej samej*, cofnięcie wypisuje, zmiana tytułu zmienia nazwę rozmowy. Panel
  używa `chatApi` i tych samych wiadomości, więc ta nitka jest widoczna także w oknie Czaty.
  Dokument bez zaproszonych **nie ma czatu**: okno nie odpytuje o rozmowę, której nie ma, a panel
  zsuwa się przyciskiem „Czat" (`aria-expanded`, `data-chat` na korzeniu).
- **Obrazy: jedna ścieżka dla całego pulpitu.** `apps/chat/pictures.ts` przeprowadził się do
  `shared/pictures.ts`, a `CHAT_PICTURE_*` stały się `PICTURE_*` — dokument, czat i tłumacz
  zmniejszają tak samo (1600 px, JPEG). `POST …/images` przyjmuje surowe bajty i zwraca adres z
  `?v=`, a wpięcie obrazu w akapit to **drugi** krok (`attachment_id`), więc nieudany akapit nie
  zostawia w dokumencie obrazu, którego nie ma; `claimImage` nie pozwala dwóm akapitom pokazywać tej
  samej fotki, a `prune` sprząta te, które nigdy się nie wpięły. Usunięcie akapitu albo dokumentu
  kasuje wiersz **i bajty**.
- **Nie-członek dostaje 404, nie 403** — całe `/api/workspaces*`, log zmian i obrazy. API nie mówi
  światu, że czyjś dokument istnieje; ten sam kształt odpowiedzi dla „nie ma takiego" i „nie twój".
- **Polecenia edycji tam, gdzie przeglądarka jest dobra, i dane tam, gdzie nie jest.** `bold`,
  `italic`, `underline`, `strikeThrough`, `foreColor`/`hiliteColor` idą przez `execCommand` (z
  `styleWithCSS(true)` przed każdym, żeby nie wracały `<font>`); czcionka i wielkość są owijane w
  `span` z stylem, a kształt i wyrównanie w ogóle nie dotykają HTML-a. `editingElement()` pyta
  **zaznaczenia**, nie `document.activeElement`, bo `isContentEditable` to odpowiedź przeglądarki,
  której środowisko testowe nie daje — bez tej zmiany cała logika paska byłaby poza testami.
- **Akapit rysujemy sami.** `contenteditable` bez dzieci w Reactie: React renderuje pusty `div`, a
  `innerHTML` wchodzi imperatywnie, gdy akapit nie trzyma kursora. Inaczej każda litera
  przebudowywała element i zaznaczenie znikało razem z nią.
- **Na telefonie dokument i czat to zakładki, nie nakładka.** Wątek narysowany na dokumencie zabiera
  dokładnie to, nad czym ktoś siedzi, a palcem i tak nie obsłuży się dwóch przewijanych warstw
  naraz. Pasek `Dokument | Czat | Dokumenty` staje się jedynym sposobem przełączenia; który widok
  jest na ekranie, mówi `data-view` na korzeniu (arkusz nic z tego nie wie o szerokości —
  `narrow` decyduje w komponecie).
- **Ukryty widok znika przez atrybut `hidden`, nie przez klasę.** `hidden` widzi przeglądarka,
  widzi jsdom i widzi test, więc nie trzeba dublować reguły w arkuszu ani ufać, że `display:none`
  z pliku CSS nałożono w teście. Wystarczy jedna linia `.app [hidden] { display: none }`, bo
  `.main` i `.panel` ustawiają sobie `display` same.
- **Wątek żyje, kiedy go nie widać — i o to chodzi.** Panel jest zamontowany zawsze, gdy dokument ma
  rozmowę (na szerokim oknie także zjechany). Dzięki temu rozmowa odpytuje co `CHAT_POLL_MS`,
  zauważa wiersz napisany pod nieobecność i zapala licznik na zakładce albo kropkę przy przycisku.
  Cena: ~0,33 żądania/s na otwarte okno dokumentu z zaproszonymi (samo okno i tak pyta log zmian
  co 2 s). Świadomie: „ktoś napisał" ma być widać, zanim człowiek sam zajrzy.
- **Licznik liczy od „wątek narysowany choć raz", nie od `id > 0`.** Rozmowa, która była pusta, ma
  0 jako najnowszą wiadomość; bazeline musiał więc wyrażać fakt pierwszego odczytu (`seen = -1`),
  inaczej pierwsza w historii wiadomość nigdy by nie zapaliła światła. Swoje (`from_me`) i usunięte
  nie zapalają; wejście w czat zeruje licznik, a otwarcie innego dokumentu resetuje i zakładkę,
  i licznik.
- **Adres w dokumencie interpretuje ta sama reguła co w czacie.** `apps/chat/links.ts` →
  `shared/links.ts`: jeden wykaz tego, co jest adresami, więc `www.to.pl/x`, kropka po adresie i
  brak zagnieżdżania linków działają identycznie w wiadomości i w akapicie. W edytorze link powstaje
  na **wklejeniu** (`plainToHtml` dla czystego tekstu, `copyNodeInto` dla cudzego HTML-a), a nie przy
  każdym naciśnięciu klawisza — inaczej psułby zaznaczenie w połowie wpisywanego adresu.
- **Rozmowa wie, czyim jest czatem, ale mówi to tylko swoim.** `CONVERSATION_SELECT` dokłada
  podzapytanie o dokument (`workspaces.conversation_id = c.id`) z warunkiem, że pyta właściciel albo
  zaproszony — więc listą Czatu jedzie `workspace_id` tylko dla kogoś, kto ten dokument otworzy, a nie
  dla każdego członka grupy (ktoś wpisany do rozmowy SQL-em nie zobaczy nic). Podzapytanie z `LIMIT 1`,
  nie `JOIN`, bo wiersz listy rozmnażający się przy okazji to błąd do Findowania potem; przy
  usuniętym dokumencie zostaje null i rozmowa wygląda znowu jak zwykła grupa. Okno Czatu nie zgaduje
  po nazwie ani nie pyta `/api/workspaces` — bierze to, co i tak dostało.
  Klik w nazwę (podkreśloną kolorem odnośnika) otwiera `openApp('workspace', { payload: { workspaceId } })`,
  w nagłówku wątku jest do tego prawdziwy `<button>` — cały wiersz listy jest przyciskiem, a przycisku w
  przycisku wstawiać nie wolno. Wiersz i tak wybiera rozmowę, więc powrót do Czatu zastaje ten sam
  wątek. Workspace **reaguje na nowy payload obiektu**, nie na liczbę: okno już otwarte podmienia się
  tylko przez payload (`windowStore.open`), a człowiek mógł w międzyczasie przeskoczyć na inny
  dokument — klik w tę samą nazwę ma go z powrotem przyprowadzić (dokładnie ten sam wzorzec co
  „Nowa notatka" w notatniku).
- **Klik w link decyduje kursor, nie mysz.** `onPointerDown` zapamiętuje, czy zaznaczenie siedziało w
  tym akapicie; jeśli tak i nie ma Ctrl/Cmd → klik nie otwiera nic (ma przesunąć kursor). Bez tego
  każdy klik w słowo z adresem wynosił piszącego na zewnątrz strony. `window.open(href, '_blank',
  'noopener,noreferrer')` — ten sam wybór co w czacie; adres sprawdzany jest ponownie mimo filtra
  serwera, bo to okno przeglądarki.
- **Przeniesienie reguły wydobyło dwa jej błądy** (oba widoczne na produkcji od 2026-12-02):
  kandydat na adres, którym nie był (`www.b.pl!`, `www.x`), **powtarzał cały tekst wiadomości dwa
  razy**, bo pętla zostawiała `rest` tam, gdzie był, i końcowy `push` dorzucał go ponownie; a
  `isAddress` dla nagiego `www.` wymagał dwóch znaków bez kropki, więc **krótkie domeny nie były
  linkami**. Testy `shared/links.test.ts` zamykają obie ścieżki.
- **Każda ścieżka wklejenia linkuje, nie tylko ta w znacznikach.** Chromium oddaje adres skopiowany
  z paska adresu jako `text/html` **bez żadnych znaczników**, a `walkPasted` linkował dotąd tylko
  tekst siedzący w znacznikach (`copyNodeInto`) — nagi tekst wchodził boczną furtką i zostawał
  literami. Teraz wiersz ze schowka idzie przez `linkifiedMarkup` (ta sama reguła co
  `appendLinkified`), więc wszystko jedno, czy schowek przyniósł `<p>https://a.pl</p>`, samo
  `https://a.pl`, czy tylko `text/plain`: wychodzi odnośnik. Do tego `.block a` w arkuszu — granat,
  jakiego chce przeglądarka, znikał na ciemnej kartce dokumentu, więc link nie wyglądał jak link.
- **Wpis ma swój znak i swoją nitkę.** Dwa akapity wklejone jeden pod drugim wyglądały na jeden
  tekst, więc każdy wiersz dokumentu dostaje `›` przy lewym marginesie i włoską kreskę nad sobą
  (`.blockRow::before`, `.page > :not(:first-child)`). Znak siedzi na **otoczce**, nie wewnątrz
  `contenteditable`, więc nie da się go zaznaczyć ani skasować, a `pointer-events: none` sprawia, że
  klik w niego jest klikiem w wiersz. Listy znaku nie dostają — mają własne punkty i cyfry.
  Kolor odnośnika jest jeden w całej aplikacji: `--link` w `styles/global.css` (granat, jakiego chce
  przeglądarka, na ciemnej kartce był po prostu niewidoczny), z jaśniejszym `--link-on` na
  podświetleniu.
- **Dokument nigdy nie kończy się pełnym wierszem.** Pełny akapit nie przyjmie następnego wpisu, a
  obraz nie przyjmuje kursora w ogóle, więc pod ostatnim wierszem zawsze jest pusty, w który można
  wejść. Pilnuje tego `workspaceStore.ensureLastBlock` (idempotentne: gdy dokument kończy się pustym
  akapitem, nie pyta o nic), a wołane jest z trzech miejsc:
  - **po każdym zapisie** (`flush`, klapa 500 ms) — czyli także wtedy, kiedy człowiek wpisze tekst i
    po prostu wyjdzie z linii; to było drugie zgłoszenie po wdrożeniu: „wpisałem coś w nowej linii,
    wyszedłem bez Enter i nie ma w co kliknąć". Zapis jest jedynym momentem, w którym okno wie,
    czym dokument naprawdę się kończy, więc jedno miejsce przykręca regułę do pisania,
    do wyjścia z akapitu (`blur` też zapisuje) i do paska narzędzi naraz,
  - **po wklejeniu i po obrazie** (`WorkspaceApp.keepWritingUnder`) — tu kursor skacze do nowego
    wiersza, ale tylko gdy wiersz przed wklejeniem był pusty; w środek zdania wynosimy go nie wolno,
  - **gdy dokument nie ma ani jednego akapitu** (skasowano ostatni) — okno prosi o jeden,
    strażnik w `ref` pilnuje, żeby nie prosić dwa razy, zanim nadejdzie odpowiedź.
  Świadomie **bez** dorzucania wiersza przy `joinWithPrevious` (`Backspace` na początku linii) i przy
  usuwaniu wiersza: tam człowiek wiersz **zabiera**, a nie prosi o nowy — wróci sam przy następnym
  zapisie, jeśli będzie potrzebny. Reguła pilnuje **końca** dokumentu: wklejone w środek nie dorzuca
  niczego. `ensureLastBlock` liczy `pending` jako tekst akapitu, bo wklejony adres jest u piszącego w
  tej samej sekundzie, w której serwer jeszcze o nim nie wie.

## Decyzje (telefon bez belek; pasek formatowania pod przyciskiem)

Zgłoszenie: „w wersji mobilnej opcje koloru, czcionki itd. ukryj pod guzikiem, żeby było widać tylko
na życzenie; dolne menu też ukryć w ogóle, bo zabiera miejsce; tak samo górna belka z »Wyloguj«,
kiedy jestem w jakiejś aplikacji".

- **Telefon nie ma żadnej belki, która nie jest aplikacją.** `Dock` na telefonie nie rysuje niczego
  (`if (phone) return null`) — pasek pod kciuk kosztował ~60 px ekranu, którego i tak jest najmniej,
  a wszystko, co dawał, jest gdzie indziej: wyjście z aplikacji to strzałka w jej własnym nagłówku
  (`WindowFrame`), wejście do niej — ikona na pulpicie, „Wszystkie aplikacje" pod ikonami (`Desktop`)
  i ta sama szuflada. Pasek był też jedynym miejscem z „Pulpit" dla okna otwartego z poziomu innego
  okna — po zmianie drodze przez pulpit, dlatego `Dock.module.css` traci cały blok `.tabbar`, a
  `icons.tsx` traci `HomeIcon`, który niczemu innemu nie służył.
- **`--dock-band` na telefonie to `0px`, nie liczba paska.** Wszystkie miejsca czytają
  `calc(var(--dock-band) + env(safe-area-inset-bottom, 0px))`, więc zerowanie belki nie zeruje safe
  area: notch i pasek gestów nadal są liczone. To jedna wartość w `styles/global.css` pilnuje trzech
  konsumentów (arkusz okna, pulpit, szuflada) — nie ma drugiej listy miejsc do pamiętania.
- **Górny pasek znika w aplikacji, wraca na pulpicie** — `useTopBarShown()` (`shell/chrome.ts`) to
  jedno prawo czytane przez dwóch: `Shell` (rysuje pasek albo nie) i `WindowFrame` (arkusz bierze pas
  odzyskany po pasku, `.sheetFull { top: 0 }`). „W aplikacji" = `focusedKey !== null`: `goHome()`
  zeruje fokus, więc nazwa konta i „Wyloguj" wracają razem z pulpitem — wylogowanie jest zawsze
  osiągalne, nigdy nie jest ukryte głębiej niż jedno tapnięcie. Świadomie **bez** osobnego „Wyloguj"
  w nagłówku okna: aplikacja nie jest od zarządzania kontem, a dwa wyjścia z tej samej rzeczy to dwa
  miejsca do utrzymania.
- **Pasek formatowania dokumentu: na telefonie tylko to, po co sięga się w każdym akapicie.**
  `Toolbar` dostaje `phone` (z `usePhone`, arkusz o szerokości nie decyduje) i pod przyciskiem
  „Czcionka i kolory" (`aria-expanded`, `data-testid="toolbar-more"`) chowa krój, wielkość, kolory
  słów, zakreślenie i wyrównanie; na wierzchu zostaje kształt akapitu, `B I U S`, obraz. Panel
  rozkłada się na **własny wiersz** (`.format { flex: 1 1 100% }`), nie wciśnięty w koniec paska, więc
  kilkanaście próbek koloru zawija się samo i tyle samo ekranu oddaje po zamknięciu.
- **Nic nie jest przepisane drugi raz.** Krój/kolory/wyrównanie/obraz to jeden `JSX` w zmiennych
  (`fontFields`, `colorFields`, `alignField`, `pictureField`, `essentials`), układ składa je w dwóch
  kolejnościach; na szerokim oknie kolejność jest **dokładnie ta sama co przed zmianą** i nie ma
  żadnego przycisku. `formatOpen` żyje w `Toolbar`, bo to decyzja wyłącznie o widoku: panel nic nie
  zaznacza i nic nie zapisuje, więc kursor w zdaniu zostaje tam, gdzie był — a bez tego zakładka
  paska kosztowałaby utratę zaznaczenia.
- **Testy**: 1083 na froncie. Nowe: pasek chowa i pokazuje formatowanie na życzenie, koloruje z
  rozwiniętego panelu (ten sam `execCommand`), zwija panel z powrotem, na szerokim oknie nie pokazuje
  przycisku w ogóle; w shellu — telefon nie ma żadnego paska, wychodzi strzałką i wraca ikoną, górny
  pasek znika w aplikacji i wraca na pulpicie, szerokie okno nadal ma pasek przy otwartym oknie.
  Poprawione trzy testy, które twierdziły, że dolny pasek istnieje (`phone-bar`, `phone-home`,
  `phone-drawer`) — zamiast udawać, że przycisk jest, sprawdzają teraz tę samą drogę przez pulpit.

## Wdrożone 2026-12-07, czwarty raz: telefon bez belek, formatowanie pod przyciskiem

`60dd22d`, **wyłącznie `frontend/**`** — zero migracji, zero zmian w backendzie. `./deploy/push.sh`
(testy 289 backend + 1083 frontend, lint, `npm run build`, `rsync`) → `install.sh` staje na
sprawdzaniu portu 8120 (i o to chodzi) → `sudo systemctl restart note.wincyj.pl` → `active`,
`/api/health` → `{"status":"ok"}`, `/api/workspaces` bez ciasteczka → 401.

Produkcja podaje nowy build — ten sam hash lokalnie i przez `curl`: `assets/index-BIxIyB4s.js` +
`assets/index-D1Gj6V7U.css`. W CSS siedzi `@media (max-width: 760px) { :root { --dock-band: 0px } }`
(oraz `_more_`, `_format_`, `_sheetFull`), w JS jest „Czcionka i kolory" i `toolbar-more`, a **nie ma
`phone-bar`** — dolnego paska na telefonie naprawdę nie ma, nie jest tylko niewidzialny.

Co weszło (decyzje opisane wyżej w „Telefon bez belek"):

- **Dolny pasek aplikacji skasowany na telefonie** — ~60 px wraca do aplikacji; wyjście z okna to
  jego strzałka, wejście — ikona na pulpitcie albo „Wszystkie aplikacje" pod ikonami.
- **Górna belka (nazwa konta, „Wyloguj", zegar) znika w aplikacji** i wraca na pulpicie, więc
  wylogowanie nadal jest o jedno tapnięcie (strzałka w tył).
- **Pasek formatowania dokumentu: krój, wielkość, kolory, zakreslenie i wyrównanie pod przyciskiem**
  na telefonie; na szerokim oknie bez zmian, bez przycisku, w tej samej kolejności co dotąd.

Testy, które twierdziły, że dolny pasek istnieje (`phone-bar`, `phone-home`, `phone-drawer`),
przepisane na drogę przez pulpit — nie na udawanie, że przycisk jest. Cztery nowe dla paska
dokumentu (kryje / pokazuje na życzenie / koloruje z panelu / zwija), dwie nowe dla belek telefonu
(znika w aplikacji, wraca na pulpicie; szerokie okno nadal ma pasek przy otwartym oknie).

## Decyzje (poprawka: pod kropkami ma byc CALOSC, nie polowa)

Zgłoszenie bezpośrednio po czwartym wdrożeniu: „dlaczego nadal widzę wybór czcionki na wierzchu?
też zajmuje miejsce. schowaj wszystko pod trzema kropeczkami — czcionki, pogrubienie, wstaw obraz,
czcionkę i kolory. zostaw widoczną od razu nazwę, kto zaproszony".

- **Poprawka chowała pół paska.** Zostawiała na wierzchu układ akapitu, `B I U S` i obraz, więc pasek
  i tak miał własny rząd (~40 px) przy każdym dokumencie, a `select` „Układ akapitu" wyglądał z boku
  jak wybór czcionki. Teraz `Toolbar` na telefonie **zwraca `null`**, dopóki nikt nie poprosi: pasek
  nie jest zwinięty do jednego przycisku w swoim rzędzie, go nie ma.
- **Kropki mieszkają w nagłówku, nie w pasku.** `formatOpen` przeszło z `Toolbar` do `WorkspaceApp`,
  bo przycisk jest w nagłówku, a pasek pod nim — inaczej stan musiałby przekraczać granicę komponentu
  w drugą stronę. dalej jest to wyłącznie decyzja o widoku: nic nie zaznacza, nic nie zapisuje, kursor
  w zdaniu zostaje tam, gdzie był.
- **Kropki są poziome.** Pionowe (`RowMenu`, „Usuń dokument") siedzą dwa pola dalej w tym samym
  nagłówku; dwa rodzaje kropek o identycznym kształcie to na 390 px dwie rzeczy do odgadywania.
  Poziome = formatowanie, pionowe = czynności dokumentu.
- **W nagłówku widoczne od razu: nazwa dokumentu i lista zaproszonych** (plus to, co musi być
  klikalne: „Dokumenty", „Zaproś", oba rodzaje kropek). `.head` na telefonie dostał `flex-wrap`, bo
  nazwa + chips + trzy przyciski nie mieszczą się na 390 px w jednym rzędzie, a pasek uciekający za
  prawą krawędź to pasek, którego nie da się ani dotknąć, ani przewinąć.
- **Szerokie okno bez zmian**: `if (!phone)` zwraca pasek w dawnej kolejności (krój, wielkość, układ,
  znaki, kolory, zakreślenie, wyrównanie, obraz) i bez żadnego przycisku; żadna kontrola nie jest
  przepisana drugi raz, tylko te same fragmenty składane w dwóch kolejnościach.

## Wdrożone 2026-12-07, piąty raz: caly pasek formatowania pod kropkami (telefon)

`05ab4cb`, znowu **wyłącznie `frontend/**`** — zero migracji. Testy 289 backend + **1084** frontend,
lint czysto, `./deploy/push.sh` → `install.sh` staje na porcie 8120 → `sudo systemctl restart
note.wincyj.pl` → `active`, `/api/health` → `{"status":"ok"}`, `/api/workspaces` bez ciasteczka → 401.

Produkcja podaje `assets/index-6dJNBuSU.js` + `assets/index-Cfnu0GiX.css` (te same hash lokalnie i
przez `curl`). W JS jest `toolbar-more`, `toolbar-close` i „Zwiń", a **nie ma już napisu
„Czcionka i kolory"** — stary przycisk zniknął razem z paskiem widocznym na wierzchu; w CSS jest
`_formatToggle_` i `@media (max-width: 860px) { .head { flex-wrap: wrap } }`.

Testy nowe/przepisane (telefon): paska nie ma wcale, a pod kropkami jest wszystko — przy jednoczesnej
nazwie dokumentu i liście zaproszonych; kolorowanie ze rozłożonego paska wysyła `foreColor`; „Zwiń"
zabiera pasek i zostawia dokument; dokument do czytania nie dostaje kropek w ogóle; szerokie okno nie
ma kropek i pokazuje wszystko po staremu.

## Decyzje (poprawka: jedne kropki, nie dwa; usuwanie dokumentu pyta)

Zgłoszenie po piątym wdrożeniu: „dodałeś nowe 3 kropeczki niepotrzebnie — już istnieją 3 kropeczki,
gdzie jest »usuń dokument«, tam przenieś to, co zrobiłeś. Przy usuwaniu dokumentu ma być pytanie,
czy na pewno chcesz usunąć dokument".

- **Drugie kropki były błędem, nie oszczędnością.** Poziome (formatowanie) stały obok pionowych
  (`RowMenu`, „Usuń dokument") w tym samym nagłówku: dwa przyciski o tym samym kształcie i różnym
  znaczeniu to na 390 px rzecz do odgadywania, a nie miejsce odzyskane. `formatToggle` i
  `OverflowIcon` wyleciały; `RowMenu` dokumentu dostaje `documentActions` i na telefonie ma dodatkowo
  wpis **„Formatowanie tekstu"**, który rozkłada pasek. Wpis zmienia się w **„Zwiń formatowanie"**, kiedy
  pasek wisi — menu mówi prawdę o stanie, którego dotyczy.
- **Wpis tylko na telefonie.** Na szerokim oknie pasek wsiada na swoje miejsce na stałe, więc wpis
  o niego byłby martwy (klikalny i bez efektu) — `editable && narrow`, nie samo `editable`.
- **Menu jest dla każdego, kto może pisać.** Wcześniej `RowMenu` w nagłówku rysował się wyłącznie dla
  właściciela; razem z formatowaniem pod kropkami redaktor straciłby dostęp do paska razem z prawem do
  usunięcia. `RowMenu` sam znika, gdy lista jest pusta, więc dokument do czytania prowadzony przez
  kogoś innego dalej nie ma kropek wcale.
- **Usunięcie pyta.** Jedno tapnięcie w kropki nie może kasować dokumentu, którego nie da się
  przywrócić. Panel `role="dialog"` (`remove-confirm`) z **nazwą dokumentu** i zdaniem, że znikają też
  obrazy i rozmowa, odpowiedzi „Tak, usuń dokument" / „Zostaw". Świadomie **nie** `window.confirm`:
  natywny dialog nie pokaże nazwy tego, co się kasuje, a w „OK" klika się bez czytania — poza tym w
  tym projekcie nie ma go nigdzie indziej i nie pojawiałby się pierwszy raz przy najbardziej niszczącym
  kliknięciu. `removeForGood()` zamyka pytanie i pasek **przed** `removeActive()`, żeby panel nie
  został nad dokumentem, którego już nie ma.
- **Stan paska nadal w `WorkspaceApp`** (`formatOpen`), bo wywołanie siedzi w menu, a pasek pod
  nagłówkiem — zmiana tylko taka, że `RowMenu` zamyka się po wyborze wpisu, więc pasek pojawia się pod
  już zamkniętym menu.

## Wdrożone 2026-12-07, szósty raz: formatowanie pod istniejacymi kropkami + pytanie o usuniecie

`4c38005`, deprecjonuje poprzedni akapit o poziomym `⋯` (ten przycisk nie istnieje). Znowu **wyłącznie
`frontend/**`**, zero migracji. Testy 289 backend + **1087** frontend, lint czysto, `./deploy/push.sh`
→ `install.sh` staje na porcie 8120 → `sudo systemctl restart note.wincyj.pl` → `active`,
`/api/health` → `{"status":"ok"}`, `/api/workspaces` bez ciasteczka → 401.

Produkcja podaje `assets/index-BvvPuKiD.js` + `assets/index-Do4VvgvT.css` (te same hash lokalnie i
przez `curl`). W JS są „Formatowanie tekstu", „Zwiń formatowanie", `remove-confirm` i „Tak, usuń
dokument", a **nie ma `toolbar-more` ani napisu „Czcionka i kolory"** — drugiego przycisku kropek już
w aplikacji nie ma.

Testy nowe/przepisane: telefon — paska nie ma, pod kropkami jest wszystko i w nagłówku jest **dokładnie
jedne** kropki, nazwa oraz lista zaproszonych widoczne od razu, kolorowanie z rozłożonego paska
(`foreColor`), zwijanie obiema drogami (`toolbar-close` i „Zwiń formatowanie"), brak kropek dla
dokumentu do czytania; szerokie okno — pasek wisi, a w menu nie ma martwego wpisu; usuwanie — pyta i
kasuje dopiero po „Tak, usuń dokument" (`DELETE /api/workspaces/1`), „Zostaw" nie kasuje nic, redaktor
nie ma wpisu o usunięciu.

## Decyzje (zamknięcie rozmowy: `hidden_at` na członkostwie)

Zgłoszenie: „chciałbym móc zamykać czaty z osobami, z którymi już nie rozmawiam, żeby nie były
wyświetlane na liście rozmówców; zainicjowanie nowej rozmowy przywraca rozmówcę".

- **Znacznik na członkostwie, nie na rozmowie.** „Nie chcę jej widzieć" jest zdaniem o jednej osobie;
  wątek, jego wiadomości i lista rozmówcy nie mają prawa drgnąć. `conversation_members.hidden_at`
  (migracja `020_chat_hidden.sql`, `NULL` = widoczna).
- **To nie jest wypisanie się.** `DELETE` wiersza członkostwa wygląda tak samo z boku, a gubi czyjś
  `last_read_at` — rozmowa wróciłaby jako kompletnie nieprzeczytana. Zamknięcie zmienia tylko widok.
- **Brak przycisku „otwórz z archiwum" — rozmowa wraca sama, w dwóch momentach:**
  `sendMessage` zeruje `hidden_at` **wszystkim** (wiadomość nie może trafić do rozmowy, której adresat
  nie ma na liście: byłaby to wiadomość, którą tylko da się przeoczyć), a `startConversation` zeruje go
  u tego, kto sam o tę osobę poprosił (inaczej klik w kolegę z „Nowy czat" odpowiadałby oknem
  pustym, bo rozmowa jest, ale jej nie widać). Osobny endpoint „pokaż" byłby trzecią rzeczą do
  zapamiętania dla stanu, który i tak wraca przy pierwszym wpisie.
- **Zamknięte nie liczą się do znaku na ikonie** (`unreadTotal` pomija `hidden_at`), inaczej pulpit
  świeciłby licznikiem, którego nie ma gdzie kliknąć. `GET /conversations/:id` nadal zwraca zamkniętą
  — zamknięcie nie jest ukrywaniem czegokolwiek przed samym sobą, tylko porządkiem na liście.
- **Kropki przy wierszu obok przycisku, nie w nim**: cały wiersz listy jest `<button>`, a przycisku w
  przycisku wstawiać nie wolno (ten sam powód, dla którego nazwa rozmowy o dokumencie jest `span`em z
  `data-doc`). Stąd otoczka `.rowWrap` z własnym `data-testid="conversation-row-N"`. Pod `hover: none`
  kropki są zawsze widoczne, a wiersz ma min. 44 px.
- **Sklep zdejmuje wiersz od razu** (bez czekania na odpytanie) i domyka okno, jeśli to ta rozmowa
  była otwarta — nie ma trzymać wątku, którego człowiek właśnie nie chce widzieć. Odmowa serwera
  przywraca listę taką, jaka była, razem z powodem.

## Wdrożone 2026-12-07, siódmy raz: zamykanie rozmów (`1072211`)

Pierwszy raz tego dnia ze **zmianą schematu** — jedna migracja, `020_chat_hidden.sql`
(`ALTER TABLE conversation_members ADD COLUMN hidden_at TEXT`), uruchamia się sama przy starcie
aplikacji (`openDb` → `migrate`). Kopia bazy PRZED restartem, robiona nie `cp`, tylko przez
`better-sqlite3.backup()` (WAL, więc `cp` mogłoby rozjechać się z `-wal`):
`/home/ubuntu/backups/note-przed-chat-hidden-2026-12-07.db`.

Tą samą kopię przeprowadziłem przez migracje **lokalnie**, zanim cokolwiek poszło na serwer:
`hidden_at` dochodzi, `integrity_check: ok`, 9 rozmów / 16 członkostw / 127 wiadomości bez zmian,
`hidden_at IS NULL` dla wszystkich 16 — więc po wdrozeniu niczyja lista sama się nie zmienia.

Testy: 296 backend (7 nowych endpointowo: znika u siebie i zostaje u drugiego, wraca po wpisie
rozmówcy, wraca po ponownym wyborze osoby — ten sam `id`, nie drugi obok, licznik `unread` nie liczy i
liczy z powrotem, 404 dla cudzej rozmowy, zamknięcie jednej nie dotyka drugiej, grupa wraca po wpisie
kogokolwiek) + 1093 frontend (sklep: zdjęcie z listy / domknięcie okna / oddanie listy po odmowie;
okno: kropki → „Zamknij rozmowę", napis „wybierz rozmowę", powrót wiersza po błędzie). `db.test.js`
dostał `020_chat_hidden.sql` do obu wykazów migracji — to ten test, który pilnuje, że nic nie wchodzi
dwa razy.

`./deploy/push.sh` → `install.sh` staje na porcie 8120 → restart → `active`, `/api/health` ok,
na bazie produkcyjnej: `020: 1`, kolumny `…,hidden_at`, `ukryte: 0 / wszystkie: 16`, `integrity: ok`.
`POST /api/chat/conversations/1/hide` bez ciasteczka → 401 (endpoint jest za sesją, nie jest dziurą).
Frontend: `assets/index-Bur1AWVF.js` + `assets/index-Mwrg6T5y.css`, te same hash lokalnie i przez
`curl`; w JS są „Zamknij rozmowę" i „Czynności rozmowy".

## Decyzje (poprawka: `transform` na otoczce kropek więzi `position: fixed`)

Zgłoszenie zaraz po siódmym wdrożeniu: „coś turbo popsute — pojawiły się 3 kropeczki obok rozmówcy,
ale kliknięcie wywołuje dziwny efekt dodania scrolla do okna rozmówców; nic się nie pojawia, nic nie
widać; to samo na komputerze i to samo na telefonie".

- **Przyczyna była w mojej otoczce kropek, nie w `RowMenu`.** Wyśrodkowanie `top: 50%` +
  `transform: translateY(-50%)` robi z przodka **blok zawierający** dla `position: fixed` — dokładnie
  tego, na czym `RowMenu` polega: menu i jego tło są `fixed`, więc liczyły współrzędne od wiersza, a
  nie od ekranu. Efekt: menu za krawędzią listy („nic nie widać") i pasek przewijania w miejsce niczego
  („dziwny scroll"). Dotyczyło każdej listy, gdzie `fixed` siedzi wewnątrz przekształconej otoczki —
  telefony i desktop tak samo, bo to nie sprawa dotyku, tylko CSS-a.
- **Wyśrodkowanie przez `top: 0; bottom: 0` + `align-items: center`.** Identyczny wygląd, zero
  więzienia `fixed`. Ta sama reguła wykreśla `filter`, `backdrop-filter`, `contain`, `container-type` i
  `will-change` z każdego przodka elementu `fixed` — jest napisana w komentarzu przy `.rowMenu`, bo
  jsdom nie ma layoutu i żaden test tego nie złapie.
- **`opacity` też zeszło z otoczki**, ale z innego powodu: nie więzi `fixed`, tylko wytłumiłoby samo
  menu, które renderuje się w środku. Śmierśnie więc wyłącznie guzik (`.rowDots`), a `RowMenu` dostał
  w tym celu opcjonalny `className` **na guzik** — nie na otoczkę.
- **Jak to sprawdziliśmy bez testów.** Repro w prawdziwym Chromium (`/tmp/repro.mjs`): `fixed` wewnątrz
  otoczki z `transform` dokłada przewijanej liście 210 px scrolla w poziomie, bez `transform` — zero.
  Drugi przebieg (`/tmp/verify3.mjs`) na **arkuszu z builda i z produkcji**, z markupem `RowMenu`:
  po poprawce menu siada dokładnie pod kropkami (lewo = prawa krawędź kropek − 180 px, góra = jej dół
  + 4), a mutacja przywracająca `transform` przestawia je na lewą krawędź okna — czyli dokładnie objaw
  ze zgłoszenia.
- **Lekcja dla następnych:** `RowMenu` można wstawiać do przodka, który ma `position: relative` albo w
  ogóle nic, ale nie do przodka z `transform`/`filter`/`contain`. Na telefonie dotyczy to też
  `.side` Czatu, które ma `transform: translateX(-100%)`, gdy szuflada jest zamknięta — dlatego menu
  działa, gdy lista jest otwarta (`data-side="open"` → `transform: none`), i dlatego nie wolno tego
  „usprawnić" transformem na otwartym panelu.

## Wdrożone 2026-12-07, ósmy raz: naprawione kropki rozmów (`d0c5ed7`)

**Wyłącznie `frontend/**`** (plus jedna opcjonalna właściwość w `shared/RowMenu.tsx`), zero migracji,
zero zmian w API. Testy 296 backend + 1093 frontend, lint czysto, `./deploy/push.sh` → `install.sh`
staje na porcie 8120 → restart → `active`, `/api/health` → `{"status":"ok"}`.

Produkcja podaje `assets/index-C4Syg1T5.css` + `assets/index-DRUt1m2h.js` — te same hash lokalnie i przez
`curl`. W arkuszu na żywie: `._rowMenu_…{position:absolute;right:2px;top:0;bottom:0;display:flex;
align-items:center}`, a `translateY(-50%)` nie ma w pliku **ani jednego** wystąpienia. Tym arkuszem
zrobiłem ostatni przebieg w Chromium — menu pod kropkami, lista bez przyrostu przewijania.

## Decyzje (Tłumacz: tylko najważniejsze opcje na wierzchu, reszta pod kropkami)

Zgłoszenie: „zoptymalizuj przestrzeń dla aplikacji tłumacza, zostaw tylko najważniejsze opcje, a resztę
ukryj pod trzema kropeczkami".

- **`RowMenu`, nie własny przycisk „więcej".** Kropki są w tym projekcie jednym gestem od ośmiu aplikacji;
  drugi rodzaj „chowania" (rozwijany pasek, koło guzików) uczylałby od nowa tego, co człowiek już zna.
  Zgodnie z lekcją z dokumentu — **jedne kropki na jeden przedmiot**: pasek ma swoje („Ustawienia
  tłumacza"), lewe pole swoje („Czynności tekstu źródłowego"), bo to inne rzeczy, więc i menu inne.
- **Co zostało na szkle:** para języków z zamianą, model z kroplą jego zdrowia, zdjęcie i aparat (po to
  to okno istnieje), kopiowanie wyniku i „Tłumacz". **Pod kropkami paska:** kontekst, para domyślna
  (zapis i przywrócenie), auto-przewijanie wyniku. **Pod kropkami lewego pola:** wklejenie ze schowka,
  kopiowanie źródła, auto-tłumaczenie po odczycie zdjęcia, wyczyszczenie pól (`danger`, bo nie ma cofnięcia).
- **Stan przełącznika jest w etykiecie wpisu** („Auto-przewijanie wyniku: włączone"), nie w `aria-pressed`
  guzika, którego nie ma — inaczej sprawdzenie, co stoi, wymagałoby otwarcia menu. Wpis, który nic by nie
  zmienił (kontekst, którego wiersz już wisi na ekranie), **nie wchodzi do menu** — martwy wpis byłby
  gorszy niż jego brak.
- **Wiersz kontekstu istnieje, tylko gdy coś znaczy:** `contextOpen || context.trim() !== ''`. Pole
  pustego, opcjonalnego hinta nie może kosztować rzędu przy każdym otwarciu okna. `onFocus` na tym polu
  nie jest ozdobą: bez niego skasowanie ostatniej litery zabrałoby pole sprzed kursora w połowie pisania,
  a `✕` obok pola czyści **i** chowa (inaczej „ukryj" byłoby kłamstwem, bo treść nadal by leciała do modelu).
- **Na telefonie model schodzi z paska do tych samych kropek.** Para + zamiana + model + kropki nie mieszczą
  się w 390 px (mierzone w Chromium), a flex-line łamie przed kurczeniem selektorów — pasek miał dwa rzędy.
  Czwarta kontrolka kupowała swój rząd rzędem tekstu, więc na wąskim oknie zostaje para, zdjęcie i „Tłumacz",
  a lista modeli wchodzi do menu z tym, co na szerokim oknie mówi kropla: `s2 — dostępny`, `s1 — brak
  odpowiedzi`, `Model domyślny serwisu`, z `✓` na tym, który jest wybrany. Na szerokim oknie selektor zostaje:
  tam jest miejsce, a kolor kropli widać bez klikania.
- **Liczniki znaków pojechały do rzędów narzędzi** (źródło przy zdjęciach, wynik przy „Tłumaczu"). Osobny
  pasek na dole pola mówił to samo i zabierał linijkę tekstu obu panelom naraz.
- **Szerokość minimalna okna (280 px) nie może dać poziomego paska.** Trzy rzeczy: `min-width: 0` na
  `textarea` (ma własną szerokość z `cols` i nie chciała zmieścić się w kolumnie), licznik, który kurczy się
  do zera z wielokropkiem, i `flex-wrap` w rzędzie narzędzi — w oknie 280 px rząd przechodzi na dwie linie
  zamiast wypychać „Tłumacza" za krawędź (przedtem właśnie tak było: ~36 px poza oknem).
  **Pokusa, której nie uległem:** licznik chować „gdy wąsko" chciałem zrobić przez `container-type` na
  panelu. To dokładnie ta sama pułapka co `transform` na otoczce kropek — `container-type` (jak `contain`,
  `filter`, `will-change`) robi z przodka blok zawierający dla `position: fixed` i menu `RowMenu` siadłoby
  na panelu, nie na ekranie. Zamiast tego `flex-wrap`, który niczego nie więzi.
- **Kropki na dotyku muszą mieć rozmiar kciuka.** `RowMenu.dots` to 26x24 i po tej zmianie jest jedyną
  drogą do wklejenia, kasowania i przełączników, więc w `@media (max-width: 760px)` dostają 38x38
  selektorem `.app.narrow .bar > button` — dwoma klasami, bo `.dots` współdzielonego modułu ma
  specyficzność niższą i wygrywamy niezależnie od kolejności arkuszy w buildzie (o tym, że kolejność
  bywa zaskoczeniem, przekonałem się przy `translateY(-50%)`).

## Wdrożone 2026-12-07, dziewiąty raz: Tłumacz pod kropkami (`910a508`)

**Wyłącznie `frontend/**`** (plus akapit w README), zero migracji, zero zmian w API — sklepowe końcówki
`/api/translator/*` i `translator_settings` są nietknięte, więc kopia bazy nie była potrzebna.
Testy 296 backend + 1101 frontend, lint czysto, `./deploy/push.sh` → `install.sh` staje na porcie 8120 →
`sudo systemctl restart note.wincyj.pl` → `active`, `/api/health` → `{"status":"ok"}`.

Produkcja podaje `assets/index-n2pACuDs.js` + `assets/index-DGDmNofQ.css` — te same hash lokalnie i przez
`curl`. W JS na żywo są „Ustawienia tłumacza", „Czynności tekstu źródłowego", „Model domyślny serwisu",
„Wyczyść i ukryj kontekst", a **nie ma** „⭐ Domyślne", „↩️ Przywróć" ani „Blokuj auto-przewijanie wyniku".
W arkuszu na żywie jest `._app…_narrow… ._bar…>button{min-width:38px;height:38px}`, a klasy `.iconOn`
i `.count` (martwe po tej zmianie) zniknęły. Chromium na `https://note.wincyj.pl/`: 200, brak błędów
konsoli poza jednym oczekiwanym 401: `/api/auth/me` przed logowaniem.

Pomiary w Chromium (arkusz z builda, ten sam markup co React):

| | przed | po |
|---|---|---|
| pasek, okno 960×640 | 49 px (dwa rzędy) | **43 px (jeden rząd)** |
| rząd narzędzi | 43 px | **39 px** |
| pasek, telefon 390×780 | 141 px | **51 px** |
| oba pola tekstu, telefon | 447 px | **605 px (+35%)** |
| przelew poziomy, okno 280 px | ~36 px | **0** |

Kropki sprawdzone tak samo jak przy czacie: menu `fixed` z klasą `RowMenu` siada **dokładnie** pod
guzikiem (lewo = prawa krawędź guzika − 180, góra = jej dół + 4, `delta 0/0`), wpis jest
`elementFromPoint`em osiągalny (nic go nie przykrywa), a całość mieści się w ekranie 390 px.

Testy nowe/przepisane: co zostaje na szkle (a czego nie da się już kliknąć: „Wklej tekst", „Kopiuj tekst",
„Auto-tłumaczenie po odczycie zdjęcia", „Blokuj auto-przewijanie wyniku", „Wyczyść pola", „⭐ Domyślne",
„↩️ Przywróć"), stan przełącznika w etykiecie wpisu (dwa otwarcia menu, `scrollLocked` i `ocr_auto` w sklepie),
wklejenie ze schowka przez kropki, czyszczenie obu pól przez kropki, wiersz kontekstu tylko gdy ma treść
(+ `toHaveFocus` po wezwaniu z menu, + „Wyczyść i ukryj kontekst" zeruje `context` i przywraca wpis do menu),
auto-tłumaczenie po zdjęciu uszanowane po wyłączeniu, telefon (`stubViewport(420)`): selektora „Model" nie ma,
jego lista jest w menu z dopiskiem i `✓`, a para, zdjęcie i „Tłumacz" zostają na wierzchu.

## Decyzje (workspace: adres wpisany palcami jest linkiem)

Zgłoszenie: „w aplikacji workspace, jeśli tekst to http:// lub https:// to traktuj to jak link".
Wklejany adres był linkiem od dawna; **wpisany nie był** — człowiek, który wystuka
`https://note.wincyj.pl` w akapicie, widział litery i nie miał w co kliknąć.

- **Jedna reguła, jedno źródło.** Adres rozpoznaje `frontend/src/shared/links.ts` — ta sama
  reguła, z której żyje czat i ścieżka wklejania. Dokument nie wymyśla własnej po raz drugi;
  nowy jest tylko *moment*, w którym reguła zostaje użyta.
- **`linkifyElement(element)` — podmiana w miejscu, nie przebudowa akapitu.** `richText.ts`
  zlicza węzły tekstu `TreeWalkerem` (z `FILTER_REJECT` dla tych, które siedzą w `<a>`, bo link
  nie zagnieżdża linku), a potem podmienia **tylko** te kawałki, w których `splitLinks` widzi
  adres. Pogrubienie, kolor i krój słów wokół adresu zostają tam, gdzie były; nic nie jest
  składane z powrotem z tekstu i żadnego markupu nie wklejamy przez `innerHTML` — węzły są
  budowane (`appendLinkified`), więc reguła #1 pliku (nic nieufnego przez `innerHTML`) pozostaje
  prawdziwa. Zwraca `boolean`: akapit bez adresu nie zostaje nawet dotknięty.
- **Kiedy: `blur`, nie `input`.** Odnośnik wciśnięty między wpisywane litery zabrałby kursor ze
  środka zdania przy każdej spacji. Chwila, w której akapit zostaje opuszczony, jest pierwszą, w
  której odnośnik nikomu nie przeszkadza — i to ona zapisuje treść na serwer, więc **do bazy jedzie
  już `<a href>`**, a nie litery: inne okno nie musi nic domyślać, a filtr serwera (`workspaceHtml.js`)
  przepuszcza `http`/`https`/`mailto` od zawsze.
- **Tego, co właśnie zaznaczone, nie rusza.** Kliknięcie w guzik paska formatowania rozmywa akapit
  (`blur`!), ale zaznaczenie zostawia w nim — i gdyby `blur` podmienił węzeł trzymanego właśnie adresu,
  człowiek zamiast pogrubienia dostałby „Zaznacz tekst w akapicie". `linkifyElement` pomija więc kawałki
  tekstu, na które nachodzi otwarty zakres (`Range.intersectsNode`); adres spod zaznaczenia zostaje
  literami do następnego wyjścia z akapitu, a pasek ma na co działać. Kolizja kosztuje jedno kliknięcie,
  zniszczenie zaznaczenia — całą czynność.
- **Druga połowa: malowanie wiersza, który przyszedł z bazy.** Sam `blur` nie wystarczy, bo w bazie
  leżą już dokumenty pisane literami, jest wiersz utworzony Enterem (nowy akapit bierze tekst
  przerzucony z górnego, a ten nikt przez `blur` nie przerabia) i jest okno **do czytania**, którego
  nic nie nauczy klikanie gdziekolwiek. Więc `BlockRow` po pomalowaniu `element.innerHTML = block.html`
  woła `linkifyElement(element)` — w akapicie trzymanym pod kursorem nie robimy nic (jak dotąd),
  a porównanie `element.innerHTML !== block.html` zostało nietknięte, więc nadpisywanie cudzego
  wiersza wersją z serwera działa dokładnie jak przedtem.
- **Czego reguła nie wymyśla:** `https://` bez reszty to wciąż ktoś, kto pisze, nie strona; kropka na
  końcu zdania zostaje ze zdaniem; `www.` dostaje `https://`, ale na ekranie zostaje w tej postaci,
  w jakiej je wpisano.

Testy nowe: `richText.test.ts` — siedem dla `linkifyElement` (adres między słowy, brak adresu =
`false` i markup nietknięty, oznaczenia wokół adresu + kropka zdania poza linkiem, zaznaczone nietknięte
i `getSelection().toString()` nadal niesie adres, brak zagnieżdżania i idempotentność, `https://` bez
domeny, gołe `www.`); `WorkspaceApp.test.tsx` — dwa dla okna
(wpisywanie: w trakcie pisania `<a>` nie ma, po `focusOut` jest na ekranie i w `pending`, które
leci na serwer; akapit z bazy literami jest odnośnikiem w dokumencie `role: 'read'`).
Bez `linkifyElement` nie przechodzi żaden z nich; strażnik zaznaczenia upada dodatkowo po samym jego
wyłączeniu (sprawdzone). 1406 przechodzi (backend 296, frontend 1110), `npm run lint` czysto.

## Wdrożone 2026-12-07, dziesiąty raz: adres wpisany palcami (`d955144`)

**Wyłącznie `frontend/**`** (plus akapit w README), zero migracji, zero zmian w API — `PATCH
/api/workspaces/:id/blocks` i filtr `workspaceHtml.js` są nietknięte, więc kopia bazy nie była potrzebna.
Uwaga z bramy: **pierwsze `./deploy/push.sh` stanęło na testach** — `PinballApp.test.tsx` („nowa partia
zeruje wynik…") nie wyrobił w 5 s i `set -e` zatrzymało wysyłkę, nic nie pojechało na serwer; drugie
uruchomienie przeszło (1406 testów, lint, build, `rsync`), `install.sh` staje na sprawdzaniu portu 8120
i o to chodzi → `sudo systemctl restart note.wincyj.pl`. **Ten test jest flakiem** (raz na ~10 uruchomień,
nie ma nic wspólnego z Workspace): zapisuję tu, żeby następnym razem nie szukać przyczyny w zmianie.

Produkcyjny `index.html` podaje `assets/index-BdPuRTDa.js` + `assets/index-DGDmNofQ.css` — ten sam hash
lokalnie i przez `curl` (arkusz bez zmian, bo nic tu nie dotyczy stylu). Po restarcie: `active`,
`/api/health` → `{"status":"ok"}`, `/api/workspaces` bez ciasteczka → 401. Dowód, że w serwowanym JS jest
nowy kod: `NodeFilter.FILTER_REJECT` występuje w źródle **jedno** miejsce (strażnik w `linkifyElement`)
i **jedno** miejsce w `index-BdPuRTDa.js` znad `https://note.wincyj.pl`.

Próba w headless Chromium (Playwright, 1280×820) na `https://note.wincyj.pl`, konto tymczasowe
`wstab1207c` założone na czas próby i **usunięte po niej** (`cli remove` + `prune`; po sprzątaniu
`users 8`, `workspaces 1`, `workspace_blocks 6`, `integrity_check: ok`, serwis `active`):

| | wynik |
|---|---|
| adres w trakcie pisania | **zero** `<a>` — kursor zostaje w zdaniu |
| po wyjściu z akapitu (klik w nazwę dokumentu) | **jeden** `<a href="https://note.wincyj.pl/api/health">`, tekst na ekranie bez zmian |
| co pojechało na serwer | `PATCH /api/workspaces/9/blocks` z `html: "strona <a href=\"…\">…</a> i tyle"` — w bazie leży odnośnik, nie litery |
| klik w adres (kursor już poza akapitem) | **nowa karta** z `https://note.wincyj.pl/api/health` |
| Enter na końcu akapitu z adresem | adres zostaje linkiem w swoim wierszu, pod spodem pusty wiersz |
| `⋮ → Usuń dokument → Tak, usuń dokument` | dokument znika z UI |

**Znalezisko przy okazji (wada starsza od tej zmiany, na produkcji dziś):** Enter **w środku** akapitu
duplikuje jego ogon. `splitAtCaret` tylko czyta, a akapit trzymany pod kursorem nie jest przemalowywany,
więc `blur` (który następuje, gdy kursor przeskakuje do nowego wiersza) oddaje na serwer **cały** stan sprzed podziału:
`POST …/blocks {html:" gamma"}` idzie poprawnie, potem `PATCH {id:45, html:"alfa beta"}`, a po nim drugi
`PATCH {id:45, html:"alfa beta gamma"}` — wiersz 0 zostaje z „alfa beta gamma", a pod nim „ gamma".
Enter wciśnięty na końcu akapitu nic nie psuje (`before` = cały wiersz), dlatego nikt tego nie widział przy
adresach. Naprawa jest z tej samej okolicy co ta zmiana, ale to osobna robota — patrz „Znane ograniczenia".

## Decyzje (workspace: kazdy wklejony adres jest linkiem)

Zgloszenie: „w aplikacji workspace niech wszystkie wklejone teksty zaczynajace sie od
http:// lub https:// beda traktowane jako linki, bo cos nie zawsze to chyba lapie”.
Regula adresow (`shared/links.ts`) byla od poczatku jedna i sluszna — gubily ja dwie
**sciezki**, ktore jej nie widzialy:

- **Regula patrzyla na jeden wezel tekstu naraz.** Word, PDF i edytory online oddaja
  jedno zdanie pokawałkowane w `<span>`y: `https://` siedzi w jednym, `example.com`
  w nastepnym. Zaden z nich osobna nie jest adresem, wiec `splitLinks` nie widzial
  adresu zadny i do bazy jechaly litery — a wiec same litery widzialo kazde inne okno
  dokumentu, takze to do czytania. To jest wlasnie to „nie zawsze”.
- **Ogon zdania odcinal nawias, ktory adres niesie ze soba.** Ostatnia klamra byla
  strzyzona zawsze, wiec `https://pl.wikipedia.org/wiki/Kot_(zwierze)` dawalo
  odnośnik pod `…/Kot_(zwierze` — adres, ktorego nie ma. Odnośnik byl, wiec testy
  „czy jest link” nie krzyczaly; psulo sie dopiero klikniecie.

Ustalenia:

- **Sklejanie nie zmienia zdania.** Lewy kawalek musi **urwac sie w srodku adresu**
  (`https://` | reszta), a nawet w polowie samego schematu (`htt` | `ps://a.pl`).
  Adres, ktory zmiescil sie w swoim `<b>`, jest robota pierwszego kroku i nie wolno
  mu wchlonac nastepnego slowa — stad straznik: nadaje sie do sklejenia tylko kawalek
  konczacy sie na `CUT_ADDRESS` (`h`, `ht`, …, `https://…` bez bialej spacji).
- **Kandydat musi byc adresem od pierwszej znaki.** `…h` + `https://a.pl` laczy sie w
  zdanie, nie w adres — jesli splitLinks widzi strone dopiero kawalek dalej, nic nie
  ruszamy.
- **Rozstrzyga jak dotad jedno miejsce.** Nawias zostaje w adresie, jezeli tekst przed
  nim nadal trzyma otwarta klamre; klamra, ktorej nikt nie otworzyl, konczy zdanie.
  Ten sam przepis czyta czat, wiec `…(x)` w wiadomosci dostaje to samo co w akapicie.
- **Jedne drzwi dla linkowania.** `copyNodeInto` przeklada juz tylko litery;
  `linkifyElement` przechodzi po **zbudowanym** akapicie — wklejony wiersz
  (`walkPasted` trzyma biegnacy wiersz jako wezel, nie string), `inlineMarkup`
  (punkt listy, naglowek, cyt), `insertInlineHtml` (przed wlozeniem do dokumentu) oraz
  `blur` i malowanie wiersza z bazy. Zaden wiersz nie musi zgadywac, która droga szedł.
- **Nie ruszamy tego, co czytnik trzyma.** Sklejanie przerywa `<br>` (lamie wiersz,
  wiec i zdanie), slowo w cudzym `<a>` (odnośnik nie zagnieźdża odnośnika) i kawalek
  objety otwartym zaznaczeniem (`Range.intersectsNode`) — inaczej pasek formatowania
  nie miałby na czym działać.

Testy (15 nowych, frontend 1110 → 1125): sklejanie w `pastedBlocks` (po schemacie, w polowie
schematu, z kropka zdania, punkt listy), brak sklejenia przez `<br>`, przez `<a>` i przy
spacji po schemacie, akapit na stronie + idempotentnosc, straznik zaznaczenia; nawiasy w
`links.test.ts`; dwa wklejenia w oknie dokumentu (`WorkspaceApp.test.tsx`) — na ekranie `<a>`,
w `pending` (czyli w tym, co jedzie na serwer) tez `<a>`. Mutacja: wyjęcie sklejenia
zabija 6 testów, wyjęcie zasady nawiasów — 3.

## Wdrożone 2026-12-08, jedenasty raz: kazdy wklejony adres jest linkiem (`5bb1ff0`)

**Wylacznie `frontend/**`** (plus README i ten plik), zero migracji, zero zmian w API — filtr
`workspaceHtml.js` przepuszcza `a[href]` od dawna, wiec kopia bazy nie byla potrzebna.
Bramka `./deploy/push.sh`: testy (296 backend + 1125 frontend), `tsc --noEmit`, `vite build`,
`rsync`, etap 1 instalacji; `install.sh` staje na sprawdzaniu portu 8120 i o to chodzi →
`sudo systemctl restart note.wincyj.pl` → `active`.

Produkcyjny `index.html` podaje `assets/index-BdYGV65o.js` (ten sam hash lokalnie i przez
`curl`) + `assets/index-DGDmNofQ.css` bez zmian — arkusz został nietknięty, bo nic tu nie
dotyczy stylu. Po restarcie: `/api/health` → `{"status":"ok"}`, `/api/workspaces` bez
ciasteczka → 401.

Dowod, ze w serwowanym JS jest nowy kod (obie naprawy, nie tylko jedna):
`htt|ht|h)` — wzorzec urwanego adresu — wystepuje w `index-BdYGV65o.js` **jedno** miejsce,
i **jedno** miejsce wystepuje strzyzenie ogona ze straznikiem nawiasow
(`e[r-1]===")" && count(o,"(") > count(o,")")`).

Czego **nie** sprawdzalem tym razem: nie robilem proby w headless Chromium na produkcji
(poprzednie wdrozenia robily to na koncie tymczasowym). Weryfikacja konczy sie na testach
(jsdom, w tym wklejenie przez prawdziwy komponent okna) i na powyzszych markerach w
serwowanym pliku. Jesli cos jeszcze ucieka w prawdziwej przegladarce, to z tej samej
okolicy co „Znane ograniczenia” wyzej.

## Decyzje (czat dokumentu linkuje, pusty wiersz jest polem)

Zgloszenie: „wdroz regule linkow rowniez na chacie, zeby http* byly traktowane jako
linki; w oknie workspace wyroznij mocniej pusty obszar do wprowadzania tekstu —
moze tak jak jest w chat, takie okienko z widoczna ramka”.

**Co bylo naprawde do zrobenia w czacie:** reguly nie trzeba bylo pisac — okno
Czatów linkuje od dawna (`shared/links.ts` przez `MessageText`). **Panel czatu
przy dokumencie** (ten wywiniety obok akapitow) renderowal `message.body` w samym
`<span>`, wiec ten sam adres, ktory w Czatach byl kotwica, obok dokumentu byl
literami i klik w niego nie robil nic. Ta sama reguła, dwa markupy — i jedno
okno zgubione.

- **Jeden renderer dla obu okien:** `frontend/src/shared/MessageLinks.tsx`. Bierze
  `splitLinks` i zwraca albo tekst, albo kotwice (`target=_blank`,
  `rel=noopener,noreferrer`); kolor klasy rysuje kazde okno z wlasnego arkusza
  (`--link`, na wlasnym dymku `--link-on`), wiec wspolny komponent nie musi znac
  CSS-u aplikacji.
- `MessageText` z `ChatApp.tsx` zniknął jako duplikat — zostało jedno
  miejsce, które decyduje, jak adres wygląda.

**Puste pole w dokumencie.** Wczesniej widoczne bylo dopiero pod kursorem
(`.block:focus[data-empty]`), wiec świeżo otwarty dokument nie mowil, gdzie sie
pisze. Nowy ksztalt bierze wprost z composerka czatu (`.pill`): ramka,
zaokraglenie 12 px, ciemne tlo, podpowiedz `Pisz…`; kursor wsrod rozjaśnia ramke.
Dokument oddany do czytania pola nie dostaje — reguły wiszą na
`[contenteditable='true']`, wiec okno do czytania zostaje czyste.

- **Ramka ma znikac z pierwszym znakiem, nie z pierwszym zapisem.** `editBlock`
  pisze wylacznie do `pending`; `blocks` czekaja na odpowiedz serwera, a `flush`
  czyści `pending` i wklada odpowiedz w tym samym `set`. `BlockRow` subskrybuje
  `pending[block.id]` i `data-empty` liczy z `pending ?? block.html` — stad opis
  wiersza nigdy nie ma dziury miedzy jednym a drugim.
- **Znak `›` znika przy pustym polu** (`:has()` w arkuszu): mowi, gdzie zaczyna
  sie wpis, a puste pole wpisem jeszcze nie jest.
- **Adres w wierszu pustym liczy sie tak samo** — zmiana nie dotyka tresci, tylko
  tego, ktory wiersz jest polem.

Testy (8 nowych, frontend 1125 -> 1133): panel dokumentu — adres jako kotwica
z nowa karta i calym zdaniem wokol, gołe `www.` z `https://`, adres we wlasnej
wiadomosci, nawias przy Wikipedii, zdanie bez adresu bez kotwicy; okno dokumentu —
pusty wiersz oznaczony jako pole, **oznaczenie znika z pierwszym znakiem przed
jakimkolwiek zapisem**, dokument do czytania nie ma pola. Mutacja: powrot do
`{message.body}` zabija 4 testy panelu, `data-empty` liczone z `block.html` — test
o pierwszym znaku.

## Wdrożone 2026-12-08, dwunasty raz: czat dokumentu linkuje + okienko do pisania (`18b434a`)

**Wylacznie `frontend/**`** (plus README i ten plik), zero migracji, zero zmian w API — tresc
wiadomosci i akapitow zostaje ta sama, zmienia sie tylko to, jak jest narysowana.
Bramka `./deploy/push.sh`: testy (296 backend + 1133 frontend), `tsc --noEmit`, `vite build`,
`rsync`, etap 1 instalacji; `install.sh` staje na sprawdzaniu portu 8120 i o to chodzi →
`sudo systemctl restart note.wincyj.pl` → `active`.

Produkcyjny `index.html` podaje `assets/index-MPWU8IPw.js` i `assets/index-DoG5RspT.css` —
oba hashe identyczne lokalnie i przez `curl` (tym razem arkusz **tez** sie zmienil, bo tu
chodzilo o wyglad). Po restarcie: `/api/health` → `{"status":"ok"}`, `/api/workspaces` bez
ciasteczka → 401.

Dowod w serwowanym CSS (minifier zdejmuje cudzyslowy, wiec szukac trzeba po
`[data-empty=true][contenteditable=true]`): cztery reguly pustego pola — ramka
(`min-height:38px`, `border-radius:12px`, `background:#0d1420`), jasnienie pod kursorem
(`border-color:#5894f699`), podpowiedz `content:"Pisz…"` i schowanie `›` przez `:has()`.
Do tego jedna regula `._mine_… ._link_…` — odnośnik na wlasnym dymku w panelu dokumentu.

Czego **nie** sprawdzalem: znowu nie robilem proby w headless Chromium na produkcji (ostatnio
tez nie). Sprawdzone: testy jsdom (w tym panel czatu i okno dokumentu) oraz powyzsze markery
w plikach serwowanych przez `nginx`. Widok ramki okiem czlowieka — do potwierdzenia przy
nastepnym kliencie.

## Wdrożone 2026-12-12, trzynasty raz: Hashi — mosty między wyspami (`5835932`)

**Nowa gierka w jednym pliku HTML** (`hashi.html`, 107 kB, zero zależności) plus jej wpięcie w
pulpit: manifest, ikona, okno z ramką na `srcDoc`, `deploy/copy-standalone.js`, migracja
`023_hashi.sql`. Application code poza tym nietknięty — backend nie wie, że Hashi istnieje.

**Logika jest jedna i ta sama w przeglądarce oraz w testach.** W pliku gry oznaczyłem blok
`/* ===LOGIKA_START=== */ … /* ===LOGIKA_KONIEC=== */`: czyste funkcje, ani jednego odwołania do
dokumentu. Test frontendowy bierze plik przez `?raw`, wycina blok i wykonuje — dlatego plansza,
solver i generator są badane dokładnie tym kodem, który widzi gracz, a nie jego kopią. Pierwszy
test pilnuje, żeby granice bloku nie zniknęły przy redakcji pliku.

- **Generator w dobrą stronę.** Najpierw sieć mostów (wyspy rosną z siebie → graf widzialności
  spójny z konstrukcji, drzewo rozpinające z kontrolą krzyży, potem dokładki drugich mostów),
  potem z niej odczytane liczby. Zagadka ma rozwiązanie z definicji, nie po fakcie.
- **Solver dowodzi jednoznaczności, nie zgaduje.** Propagacja ograniczeń (wyspa pełna → zeruje
  wolne pary; braki = suma sufitów → wszystkie mosty przesądzone; stojący most kasuje krzyżujące;
  składowe, których już nie da się połączyć → sprzeczność) + DFS z **budżetem węzłów, nie zegarem**
  — ten sam wynik na telefonie i w teście, a napęd `wykonajAsync` dzieli pracę na plastry po 12 ms,
  więc ekran „liczę mosty" nie wisi. Dwa znalezione rozwiązania = kandydat wyrzucony.
- **Kontrprzykład liczony inaczej.** Test porównuje solver z brutalną enumeracją wszystkich
  ustawień mostów (osobna implementacja w teście, 3ⁿ z cięciami). To jedyne, co naprawdę dowodzi,
  że propagacja nie ucięła rozwiązań i że „jednoznaczna" znaczy jednoznaczna.
- **Pomiar przed strojeniem.** 150 zagadek na poziom: wyspy 5–10 / 10–18 / 18–30 / 30–50 zgodne
  z tabelą trudności, 600/600 z udowodnioną jednoznacznością, ≤18 prób, max 2,9 ms na zagadkę.
  Gęstość (szansa na drugi most) jest wyznaczona z tej tabeli, nie z guza: przy 0,12 ekspert był
  jednoznaczny w 10% przypadków, przy 0,4–0,55 prawie zawsze — stąd obecne wartości.
- **Siatka przycinana do zajętego obszaru.** Wcześniejsza wersja rysowała pełną siatkę generatora
  (6×8 dla pięciu wysp) i połowa ekranu telefonu była pusta, a wyspy dwa razy mniejsze.

**Sprawdzone nie tylko testami (Chromium 390×844, dotyk, DPR 2):** tap w wyspę i w drugą buduje
most, tap w linie dokłada drugi, trzeci zeruje; most na wyspie z kompletem jest odrzucany z
komunikatem i nie wchodzi do historii, więc COFIJ cofa tylko ruchy gracza; RESET, PONÓW, PODP.,
SPRAWDŹ, pauza z zasłoniętą planszą, „Pokaż rozwiązanie" (oznacza partię jako poddaną i nie rusza
statystyk), kółko/FIT jako zoom; wygrana daje ekran z gwiazdkami, a `localStorage` przeżywa
`reload` — „Kontynuuj" wraca do tej samej sieci. Ten sam scenariusz przeszedł **w oknie pulpitu**:
rejestracja → folder „Gry" → ikona Hashi → ramka z `srcDoc` → partia do trzech gwiazdek. Zrobione
lokalnie (backend na porcie 8199, temp DB) i na produkcji (konto tymczasowe usunięte po próbie).

Bramka `HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`: testy (backend 308, frontend 1181 = 1489),
`tsc --noEmit`, `vite build`, `rsync`, etap 1 instalacji staje na sprawdzaniu portu 8120 i o to
chodzi → kopia bazy `VACUUM INTO` + `integrity_check: ok` → `sudo systemctl restart
note.wincyj.pl.service` → `active`.

Po restarcie: `023_hashi.sql` w `schema_migrations`, **8 ikon Hashi dla 8 folderów „Gry"**,
`PRAGMA integrity_check → ok`, `/hashi.html` → HTTP 200 i 107 379 B (co do bajta tyle ile w
repozytorium, dwa trafienia na `LOGIKA_START`/`Hashiwokakero`), `/api/health` → `{"status":"ok"}`,
`/api/notes` bez ciasteczka → 401, a `index.html` z serwera wskazuje te same co lokalnie
`assets/index-jwTseHfy.js` i `assets/index-DOkACpMX.css`.

Czego **nie** sprawdzalem: nie grałem na prawdziwym Androidzie — dotyk, wibracje i szczypnięcie
były robione w Chromium z `hasTouch`/`isMobile`, więc gest dwoma palcami sprawdziłem tylko przez
przeliczenie skali i guzik FIT, nie przez kciuk.

## Decyzje (Slitherlink — pętla z rosnącego zbioru pól i dowód jednoznaczności)

Zgłoszenie: „zrób kolejną grę wg opisu [kompletna specyfikacja Slitherlinka], dostosuj, żeby
uruchamiała się jak inne gry". Specyfikacja była szczegółowa (trzy stany krawędzi, generator z
dowodem jednoznaczności, solver, podpowiedzi z rozwiązania, statystyki, testy diagnostyczne),
więc port zrobiłem jak przy Hashim: jeden plik HTML w korzeniu, okno pulpitu jako ramka z
`srcDoc`, logika wycięta z pliku do testów.

- **Pętla rodzi się z zbioru pól, nie z losowych linii.** Każda pojedyncza pętla na siatce dzieli
  płaszczyznę na środek i zewnątrz, a żadna jej krawędź nie leży w środku (inaczej krzyżowałaby
  się z samą sobą) — czyli pętla to *granica zbioru pól*. Warunki jedyności są znane i tanie:
  zbiór 4-spójny (rośnie od ziarna, dokleja się do sąsiada), dopełnienie z ramką zewnątrz też
  4-spójne (bez dziury, bo dziura to druga pętla) i brak „szczypania" (dwa pola na ukos w
  czwórce pól wokół węzła = węzeł stopnia 4). Rosnięcie z wagą na wąsy (kandydat z jednym
  sąsiadem waży cztery razy) daje wydłużone pętle zamiast plam: środek plamy ma cztery krawędzie
  w pętli, a takiego pola nie da się ogłosić liczbą.
- **Wycinanie liczb działa tylko od pełnego zestawu.** Podzbiór jest *słabszy* niż zbiór pełny,
  więc jeśli pełny zestaw ma dwa rozwiązania, to żaden podzbiór ich nie ma. Dlatego
  generator najpierw sprawdza pełny zestaw (praktycznie zawsze jednoznaczny), a potem wycina
  po jednej i za każdą dowodzi, że dalej jest jedno. Dwie znalezione odpowiedzi = krawędź
  zostaje.
- **Solver ma budżet w wędrzewach, nie w zegarach** — tak jak w Hashim: ten sam wynik na telefonie
  i w teście. Doszedł sufit łącznej pracy na wycinanie (`sufitPracy`), bo bez niego dowody przy
  rzadkich liczbach potrafiły zjeść kilka sekund na jedną planszę. Propagacja to reguły pól
  (licznik vs wskazówka) i węzłów (stopień 0 albo 2) plus domknięcie: gdy każdy aktywny węzeł ma
  stopień 2, krawędzie LINIA są sumą zamkniętych cykli — jeden to gotowa pętla, dwa więcej to
  sprzeczność, bo nigdy nie zrosną w jedną. To najsilniejszy pojedynczy skrót w całym solverze.
- **Błąd, który złapał test krzyżowy, nie test funkcjonalny.** `polaKrawedzi` (które pole danej
  krawędzi dotyczą) liczyło się z pól, a nie z krawędzi — gubiło ostatni rząd i ostatnią kolumnę
  siatki. Objaw: solver twierdził, że rozwiązanie generatora ma za mało krawędzi przy wskazówkach
  *policzonych z tej samej pętli*. Test „pola krawędzi zgadzają się z krawędziami pól — obie
  strony liczby\" porównuje dwie niezależne drogi policzenia i to jest jedyny test, który tu
  pomógł; w Hashim nie było czego takiego złapać.
- **Pomiar przed strojeniem.** 80 zagadek (po 20 na poziom): 80/80 z udowodnioną jednoznacznością
  i 80/80, w których zapisane rozwiązanie przechodzi sędziego. Czas: łatwy 1–4 ms, normalny 3–11 ms,
  trudny ~0,3 s, ekspert ~0,4 s na planszę (korutyna oddaje klatkę co 12 ms, więc ekran
  „składam pętlę" żyje). Liczby po wycięciu: 17 / 26 / 32–44 / 34–56. `bezZgadywania` (czy sama
  propagacja dowiezie) wychodzi 0/80 — przy regułach pól i węzłów to normalne i nie jest to
  nigdzie obiecane graczowi.
- **Motyw ciemny domyślnie, mimo specyfikacji, która prosiła o jasny.** Pierwsza wersja szła
  w jasną kremową planszą i w ciemnym oknie pulpitu wyglądała jak wklejony slajd. Barwy siedzą
  teraz wyłącznie w zmiennych `:root` (ciemne) i `html[data-motyw='jasny']`, a plansza dostaje
  **klasy, nie atrybuty** `fill`/`stroke` — atrybut pierwszeństwa przed arkuszem, więc
  `fill="#ffffff"` w rendererze zablokowałoby zmian motywu. Przełącznik jest w Ustawieniach i
  zapisuje się z resztą preferencji; test diagnostyczny pilnuje, żeby atrybut na `<html>` w ogóle
  istniał. Jasny motyw został, bo specyfikacja gry prosiła o jasne tło — nikt nie traci tej opcji.
- **Trzy stany krawędzi, dwa sposoby ich zmieniania.** Mysz: lewy przełącza niezdecydowana↔linia,
  prawy niezdecydowana↔krzyżyk, menu kontekstowe zablokowane. Palec: tap kręci stanami po kolei,
  a przeciągnięcie maluje dalej (każda krawędź raz na gest). Trafienie w krawędź liczy się z
  najbliższej w zasięgu 0,44 pola, więc palec nie musi trafiać w linię, a środek pola pozostaje
  martwy — przypadkowe dotknięcie nie zmienia stanu. `touch-action: none` na planszy, bo inaczej
  przeglądarka zabiera pierwszy pionowy gest jako przewijanie i gest kończy się `pointercancel`.
- **„Sprawdź" liczy zasady, nie podgląda rozwiązania.** Koloruje nadmiary (czerwono), komplety
  (zielono) i sygnalizuje otwarte końce, rozgałęzienia i osobne pętle. Podpowiedź bierze rozwiązanie
  z generatora i mówi jedną krawędź; drugie naciśnięcie bez ruchu podświetla pole, żeby nie
  wydawać rozwiązania za jednym razem.

**Wdrożone 2026-12-12** (`HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`): testy (backend 312,
frontend 1229 = 1541), `tsc --noEmit`, `vite build`, `rsync`, a etap 1 instalacji staje na
sprawdzaniu portu 8120 — o to i chodzi. Przed restartem kopia `VACUUM INTO`
(`/home/ubuntu/backups/note-przed-slitherlinkem-2026-12-12T19-11.db`, `integrity_check: ok`,
212 `desktop_items`), potem `systemctl restart note.wincyj.pl.service` → `active`.

Po restarcie: `024_slitherlink.sql` w `schema_migrations`, **8 ikon Slitherlink dla 8 kont**
(po jednej w folderze „Gry", bez duplikatów), `desktop_items` 212 → 220, `integrity_check: ok`,
`/api/health` → `{"status":"ok"}`, `/api/notes` bez ciasteczka → 401, a
`https://note.wincyj.pl/slitherlink.html` → HTTP 200 i 116 923 B — bajt w bajt tyle co w
repozytorium (`cmp`). `index.html` z serwera wskazuje te same assety co lokalny build
(`assets/index-DpGchVxm.js`, `assets/index-BwAkiY4Z.css`).

Próba na produkcji w Chromium 900×900 z dotykiem (konto `probaslither` założone i usunięte po
próbie): rejestracja → folder „Gry" → ikona Slitherlink → ramka z `srcDoc` → tapnięcie krawędzi
stawia linię, drugie tapnięcie krzyżyk, PODP./SPRAWDŹ/COFIJ/PONÓW odpowiadają, partia do ekranu
wygranej, rekord w `localStorage`, zero błędów w konsoli.

Czego **nie** sprawdzałem: nie grałem na prawdziwym Androidzie (dotyk, wibracje i przeciąganie
były w Chromium z `hasTouch`/`isMobile`, DPR 3), a próby w oknie pulpitu robiłem myszą i tapnięciem
w Chromium, nie palcem na szybie.

## Decyzje (Mastermind — znaczniki liczone dwa razy, ale bez podwójnego zaliczania)

Zgłoszenie: „zrób grę wg opisu [kompletna specyfikacja Masterminda], zainstaluj na
note.wincyj.pl analogicznie jak inne gry". Specyfikacja była szczegółowa (algorytm znaczników
w dwóch etapach, poziomy, tryby, podpowiedzi, punktacja, statystyki, testy), więc port zrobiłem
jak przy Slitherlinku: jeden plik HTML w korzeniu, okno pulpitu jako ramka z `srcDoc`, logika
wycięta z pliku do testów.

- **Kolory w kodzie to indeksy, nie nazwy.** Przełączenie palety (klasyczna ↔ daltoników
  Okabe–Ito) w trakcie gry nie psuje ani tajnego kodu, ani podpowiedzi, ani zapisanej partii —
  zmienia się tylko to, co widać i jak kolor się nazywa. To jedyny sposób, żeby preferencja
  wizualna działała „od razu" bez przerywania partii.
- **Silnik znaczników ma dwa etapy i liczniki, nie pary.** Najpierw trafienia idealne z
  oznaczeniem wykorzystanych pozycji, potem licznik wystąpień każdego koloru z reszty kodu,
  zużywany po jednym na trafienie częściowe. Dzięki licznikom ten sam kolor nie zostanie
  zaliczony więcej razy, niż w kodzie występuje — test krzyżowy porównuje to z sumą minimów
  wystąpień na 400 losowych parach (plus 5000 w próbie przeglądarkowej). Symetria
  `ocen(a,b) == ocen(b,a)` też jest testowana: liczby znaczników nie mogą zależeć od tego,
  kto czyj kod zgaduje.
- **Znaczniki to liczby, nie pozycje.** Wiersz odpowiedzi wypełnia się od lewej (czarne, potem
  białe, reszta pusta) i nie mówi, który kolor trafił — zgodnie ze specyfikacją.
- **Podpowiedzi liczą się z prawdziwego kodu i są strukturalne.** `podpowiedz()` zwraca obiekt
  (`kolor` / `wiecej` / `pozycja` / `rozne`), a tekst składa interfejs — dzięki temu testy
  sprawdzają prawdziwość bez parsowania polskich zdań. Przy wyłączonych powtórkach podpowiedź
  „wiecej" potrafi uczciwie powiedzieć, że żaden kolor się nie powtarza. `unikaj` pilnuje, by
  ta sama podpowiedź nie wyszła dwa razy pod rząd (8 losowań, ostatnie zwraca mimo wszystko).
- **Punktacja jest deterministyczna i zapisuje się raz.** Baza za poziom + 25 za każdą
  niewykorzystaną próbę + 1 za sekundę poniżej 10 minut − 40 za podpowiedź, podłoga zero,
  Wyzwanie ×1,5. Punkt dopisuje się wyłącznie przy przejściu do `wygrana`, a stan końca gry
  zapisuje się od razu — odświeżenie na ekranie wyniku niczego nie powtarza, więc „resetowanie
  tej samej gry" nie jest kanałem dochodu.
- **Zegar normalizuje się przy zapisie.** Zapis doesyła pełny czas bazowy i zeruje „od", więc
  zamknięta karta nie zawyża czasu gry o czas nieobecności; po wznowieniu zegar jedzie od
  wznowienia. To samo dotyczy `pagehide`.
- **Paleta szarzeje zużyte kolory, ale nie blokuje kliknięcia.** Przy wyłączonych powtórkach
  kliknięcie zużytego koloru po prostu nie wmiesza duplikatu (komunikat + bzyczek), a tapnięcie
  zajętego pola bez wyboru koloru czyści je — to jedyny sposób na „odznaczanie" palcem.
- **Motyw ciemny domyślnie**, jak przy Slitherlinku: pulpit note jest ciemny, a jasny zostaje
  w Ustawieniach i przeżywa odświeżenie razem z resztą preferencji.
- **Testy w dwóch miejscach, bez duplikowania logiki.** Blok `LOGIKA_START/KONIEC` nie zna
  dokumentu, więc `mastermindLogika.test.ts` wykonuje go przez `?raw` (jak u Hashi i
  Slitherlinka) — 30+ asercji na silnik, generator, podpowiedzi, punktację i statystyki.
  `diagnostyka()` w przeglądarce dokłada kontrole interfejsu (liczba wierszy, paleta, ukrycie
  kodu przed DOM i API) i odpala się guzikiem w Ustawieniach albo `#testy` w adresie.

Czego nie testowałem na żywo: nie grałem na prawdziwym Androidzie — dotyk, długie przytrzymanie
i wibracje były w Chromium z `hasTouch`/`isMobile` (DPR 3, 390×844), a próby w oknie pulpitu
robiłem w Chromium 900×860.

**Wdrożone 2026-12-13** (`HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`): testy (backend 316,
frontend 1264 = 1580), `tsc --noEmit`, `vite build`, `rsync`, a etap 1 instalacji staje na
sprawdzaniu portu 8120 — o to i chodzi. Przed restartem kopia `VACUUM INTO`
(`/home/ubuntu/backups/note-przed-mastermindem-2026-12-13T09-58.db`, `integrity_check: ok`),
potem `systemctl restart note.wincyj.pl.service` → `active`.

Po restarcie: `025_mastermind.sql` w `schema_migrations`, **8 ikon Masterminda dla 8 kont**
(po jednej w folderze „Gry", bez duplikatów), `desktop_items` 220 → 228, `integrity_check: ok`,
`/api/health` → `{"status":"ok"}`, `/api/notes` bez ciasteczka → 401, a
`https://note.wincyj.pl/mastermind.html` → HTTP 200 i 110 295 B — bajt w bajt tyle co w
repozytorium (`cmp`). `index.html` z serwera wskazuje te same assety co lokalny build
(`assets/index-C2OzARVb.js`, `assets/index-C59ybWPX.css`).

Próba na produkcji w Chromium 900×900 (konto `probamastermind` założone i usunięte po próbie):
rejestracja → folder „Gry" z 19 ikonami → ikona Mastermind → okno z ramką `srcDoc` →
diagnostyka w przeglądarce 17/17 → partia do ekranu `Wygrana!` → statystyki w `localStorage`
(975 punktów, najlepszy czas 523 ms) → zero błędów konsoli (poza oczekiwanym 401 sprawdzenia
sesji przed logowaniem). Dotyk, długie przytrzymanie i brak poziomego przewijania sprawdzane
lokalnie w Chromium 390×844 z `hasTouch`/`isMobile` (DPR 3) — nie na prawdziwym Androidzie.

## Decyzje (Flappy Bird — stały krok, impuls który nadaje prędkość, sufit który zabija)

Zgłoszenie: „napisz grę wg wskazówek [kompletna specyfikacja Flappy Birda], zainstaluj na
note.wincyj.pl analogicznie jak inne gry". Specyfikacja była szczegółowa (model fizyki
`velocityY += gravity * deltaTime`, stały krok z akumulatorem, koło kontra prostokąty,
proceduralny generator z limitami, trzy warianty trudności, testy diagnostyczne), więc port
zrobiłem jak przy Unblock Me: jeden plik HTML w korzeniu, okno pulpitu jako ramka z `srcDoc`,
logika wycięta z pliku do testów.

- **Impuls nadaje prędkość, nie dodaje do niej.** `velocityY = flapStrength` zamiast
  `+=`: kolejny tap zawsze daje dokładnie -450 px/s, niezależnie od tego, co ptak robił
  przed chwilą — sterowanie przewidywalne i powtarzalne, jak chciała specyfikacja.
- **Sufit też zabija.** Zasady mówią, że uderzenie w górną LUB dolną granicę kończy grę,
  więc sufit nie jest ścianą do odbijania się od niej: trafienie w niego kończy partię
  (z małym odbiciem od rury/sufitu i animacją upadku, żeby zderzenie było czytelne).
- **Stały krok 1/128 s, nie 1/120.** Potęga dwójki: akumulator czasu nie gromadzi
  śmieci po zmiennoprzecinku, więc test „lot przy 32/64/128 klatkach" wychodzi bajt w
  bajt równy, a nie „około tego samego". Frame dłuższy niż 50 ms (uśpienie karty) jest
  obcinany — powrót do aktywnej karty nie teleportuje ptaka.
- **Generator ma limity, nie szczęście.** Środek szczeliny losowany w zakresie [46 +
  pół szczeliny, 544 − 60 − pół szczeliny], skok względem poprzedniej rury ograniczony
  do `maxSkok = min(185, max(90, odstep * 0.62))` — ile ptak realnie zdąży wspiąć się
  w czasie między rurami. Test generuje 300 par na trzech trudnościach i pilnuje obu
  granic; niemożliwych konfiguracji po prostu nie ma skąd się wziąć.
- **Autopilot zamiast „ludzkiego" gracza w próbie przeglądarkowej.** Próba nie tapie
  na oślep: `setInterval` celujący w środek najbliższej szczeliny zdejmuje punkty —
  to dowód, że szczeliny są przeleczone, a nie tylko wygenerowane. Świadoma kolizja
  (celowo w sufit) domyka partię i sprawdza ekran Game Over.
- **Wynik w górnym pasie, nie na planszy.** Specyfikacja chciała dużego wyniku, który
  nie zasłania przeszkód ani ptaka: duży biały tekst z ciemnym obrysem siedzi w pasku
  HUD nad canvasem, a na planszy pojawia się tylko krótki popup „+1" z miejsca
  pokonanej rury.
- **Testy w dwóch miejscach, bez duplikowania logiki.** Blok `LOGIKA_START/KONIEC`
  nie zna dokumentu, więc `flappybirdLogika.test.ts` wykonuje go przez `?raw` — 22
  asercje na fizykę, kolizje, generator, punktację, trudność i statystyki, plus test
  że blok w ogóle nie tyka `document.`/`window.`/`localStorage.`. `diagnostyka()`
  w przeglądarce dokłada kontrole interfejsu (DOM, rozmiar przycisków, stany) i
  odpala się `#testy`-em w adresie albo guzikiem w Statystykach: 23/23.

Czego nie testowałem na żywo: nie grałem na prawdziwym Androidzie — dotyk, szybkie
tapnięcia i DPR 3 były w Chromium z `hasTouch`/`isMobile`, a próby w oknie pulpitu
robiłem myszą i tapnięciem w Chromium 900×860.

**Wdrożone 2026-12-13** (`HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`): testy (backend
324, frontend 1320 = 1644), `tsc --noEmit`, `vite build`, `rsync`, a etap 1 instalacji
staje na sprawdzaniu portu 8120 — o to i chodzi. Przed restartem kopia `VACUUM INTO`
(`/home/ubuntu/backups/note-przed-flappybirdem-2026-12-13T12-57.db`, `integrity_check: ok`,
236 `desktop_items`), potem `systemctl restart note.wincyj.pl.service` → `active`.

Po restarcie: `027_flappy_bird.sql` w `schema_migrations`, **8 ikon Flappy Birda dla 8 kont**
(po jednej w folderze „Gry", bez duplikatów), `desktop_items` 236 → 244, `integrity_check: ok`,
`/api/health` → `{"status":"ok"}`, a `https://note.wincyj.pl/flappy-bird.html` → HTTP 200
i 75 321 B — bajt w bajt tyle co w repozytorium (`cmp`).

Próba na produkcji w Chromium 900×860 z dotykiem (plik jest statyczny, konto niepotrzebne):
diagnostyka 23/23 → tapnięcie odpala lot (`playing`) → zero błędów konsoli. Próby lokalne:
file:// w 900×860 (32 kontrole: stany, impuls -450, milczenie przytrzymania, spacja,
pauza klawiszem, `visibilitychange`, autopilot do punktów, Game Over, statystyki,
restart) i 390×844 z `hasTouch`/`isMobile` (tapnięcie, dwa szybkie tapnięcia, DPR 3,
brak poziomego przewijania).

## Decyzje (Gomoku — freestyle, blokada przed myśleniem, historia zamiast stanu)

Zgłoszenie: „napisz grę wg wskazówek [pięć pionków w jednej linii], zainstaluj na
note.wincyj.pl analogicznie jak inne gry". Wskazówek było mało, więc zasady dopinałem
podgodzinnymi decyzjami — wszystkie testowalne, wszystkie w bloku LOGIKA.

- **Zwycięstwo od pięciu w górę.** Freestyle zamiast renju: linia sześciu też wygrywa,
  a podświetla się cała linia. Wykrywanie idzie od ostatniego ruchu po czterech osiach
  (`zwyciestwo`), więc po każdym pionku nie przegląda całej planszy, a test pilnuje
  krawędzi (linia przy ścianie liczy się tak samo) i tego, że wygrywa tylko właściwy kolor.
- **Blokada przed myśleniem.** `wybierzRuch` na każdej trudności najpierw bierze ruch
  wygrywający, potem blokuje wygrywający ruch przeciwnika — dopiero potem się „myśli".
  Dzięki temu Łatwy nie wygląda na głupka przy oczywistej czwórce, a Trudny nie musi
  odnajdywać tego samego w przeszukiwaniu.
- **Trudność różni się spostrzegawczością, nie siłą obliczeń.** Łatwy dobiera ruch z
  szumem po samych atutach (spóźnia się podwójne zagrożenia — właśnie po to jest łatwy),
  Normalny waży atut + 0,9 obrony, Trudny dosuwa alfa-beta (głębokość 4, rozgałęzienie
  8 kandydatów z heurystyki). Pomiar: pełna partia Trudny kontra Trudny to ~5 ms na ruch,
  więc AI nie zawiesza okna na mobile.
- **Wzory linii z wagą obrony 0,9.** Ocenę pozycji robią długość × otwarte końce;
  zamknięta czwórka i otwarta trójka ważą tyle samo, bo obie są ruchem wymuszonym —
  test pilnuje tej równości, żeby nikt (w tym ja za pół roku) nie „poprawił" jej na chybił trafił.
- **Partia to historia ruchów, nie stan.** Zapis do pamięci to lista pól; pozycję, turę
  i kolory odtwarza `deserializujPartii`, która odrzuca duplikaty, pola spoza planszy i
  historie kończące się zwycięstwem (skończonej partii nie wznowiamy jako „w trakcie").
  Cofnij w trybie vs komputer schodzi o parę ruchów, żeby gracz zawsze dostał swój ruch.
- **Statystyki tylko dla vs komputer.** Wygrana/przegrana/remis ma sens tylko względem
  AI; gra dwóch osób liczy się do liczby gier i do nic więcej. Licznik zapisuje się raz
  na partię (`statZapisane`), a cofnięcie po końcu zeruje znacznik — partia domknięta
  ponownie nie liczy się podwójnie.
- **Testy w dwóch miejscach, bez duplikowania logiki.** Blok `LOGIKA_START/KONIEC` nie
  zna dokumentu, więc `gomokuLogika.test.ts` wykonuje go przez `?raw`: zwycięstwa we
  wszystkich osiach i przy krawędziach, wzory, AI na fixture'ach (bierze piątkę, blokuje
  otwartą czwórkę, nie gra na zajętym polu — na trzech trudnościach), partia, pamięć.
  `diagnostyka()` dokłada kontrole interfejsu (DOM, rozmiar przycisków, stany) i odpala
  się `#testy`-em w adresie albo guzikiem w Statystykach: 21/21.
- **Plansza drewniana, ale ziarno ustalone.** Słoje rysują się z ziarna `mulberry32(20261213)`,
  więc nie migają przy odrysowaniu; puls zwycięstwa i wjazd pionka gasi `prefers-reduced-motion`.

Czego nie testowałem na żywo: nie grałem na prawdziwym Androidzie — dotyk i DPR 3 były
w Chromium z `hasTouch`/`isMobile`, a próby w oknie pulpitu robiłem myszą i tapnięciem
w Chromium 900×900. Dwuklik w ikonę potrafił w próbie trafić drugi raz w już otwarte
okno (playwright dispatchuje go w trakcie stabilizacji ramki) — gra odpowiada na to
komunikatem „pole zajęte", nie podwójnym ruchem.

**Wdrożone 2026-12-13** (`HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`): testy (backend
328, frontend 1346 = 1674), `tsc --noEmit`, `vite build`, `rsync`, a etap 1 instalacji
staje na sprawdzaniu portu 8120 — o to i chodzi. Przed restartem kopia `VACUUM INTO`
(`/home/ubuntu/backups/note-przed-gomoku-2026-12-13T16-51.db`, `integrity_check: ok`,
244 `desktop_items`), potem `systemctl restart note.wincyj.pl.service` → `active`.

Po restarcie: `028_gomoku.sql` w `schema_migrations`, **8 ikon Gomoku dla 8 kont**
(po jednej w folderze „Gry", bez duplikatów), `desktop_items` 244 → 252, `integrity_check: ok`,
`/api/health` → `{"status":"ok"}`, a `https://note.wincyj.pl/gomoku.html` → HTTP 200
i 68 673 B — bajt w bajt tyle co w repozytorium (`cmp`).

Próba na produkcji w Chromium 900×900: standalone bez logowania (diagnostyka 21/21,
klik stawia pionek i AI odpowiada, zero błędów konsoli) oraz okno pulpitu przez tymczasowe
konto (rejestracja, folder „Gry" z 22 ikonami, ikona Gomoku → okno z ramką `srcDoc`,
ruch w ramce i diagnostyka logiki 21/21); konto usunięte po próbie
(`node backend/src/cli/users.js remove probagomoku`). Próby lokalne: file:// w 900×860
(24 kontrole: klik, klawiatura, cofanie, tryby, trudność, dźwięk, nakładki, wygrana ze
statystykami, wznawianie partii, `#testy` 21/21) i 390×844 z `hasTouch`/`isMobile`
(tapnięcie, brak poziomego przewijania).
## Decyzje (Neon Dreams — pinball w jednym pliku, fizyka flipperów i skala okna)

Zgłoszenie: „napisz mi jakiegoś klasycznego pinballa z fajną grafiką w html + javascript
w osobnym folderze, coś jak pinball dreams albo fantasies", a potem „dorzuć tę grę do
~/dev/workspace/note obok innych gier i zdeployuj to na github i na proda".

- **Osobny folder na prototyp, jeden plik w repozytorium.** Gra powstała w
  `/home/pablo/pinball-neon/` (`index.html` + `style.css` + `game.js`), ale note trzyma
  samodzielne gry jako pojedyncze pliki HTML w korzeniu — więc do repo trafił
  `neon-dreams.html` (54 kB) z wbudowanym CSS i JS, bez zewnętrznych fontów i bibliotek.
  Ten sam plik otwiera się z dysku, jest kopiowany przez `deploy/copy-standalone.js` do
  `frontend/dist` i osadzany w oknie przez `srcDoc` (jak Graveyard, Gomoku i reszta).
- **Stół 420 × 720 i fizyka w stałym kroku 1/240 s.** Akumulator zbiera czas klatki
  (obcięty do 0,1 s), a symulacja idzie małymi krokami, więc przy 60 Hz wypadają 4 podkroki,
  a przy zgubionej klatce kula nie przeskakuje przez bandę. Kolizje to kapsuły (ściany,
  bandy, flippery — najbliższy punkt na odcinku) i koła (bumpery, tarcze, słupek); odbicie
  zmienia tylko składową normalną, tarcie zostaje. Prędkość jest ograniczona do 1800 px/s.
- **Flipper kopie prędkością punktu styku, nie magicznym impulsem.** Kąt flippera idzie do
  celu z prędkością 28 rad/s (w górę) albo 15 rad/s (powrót), a `omega` z różnicy kątów
  w podkroku daje prędkość `omega × r` w punkcie kontaktu. Piłka odbija się względem
  poruszającej się powierzchni, więc trafienie przy pivocie ledwo ją podnosi, a przy
  końcówce wyrzuca pod maksymalną prędkość; test w Chromium pokazał kopnięcie ~1770 px/s
  z okolic środka flippera. Przy nieruchomym flipperze małe prędkości normalne mają
  zerową restytucję, żeby kula leżała spokojnie, a nie drżała.
- **Trzy kule, cztery tarcze i mnożnik do x5.** Bumper 100, slingshot 50, tarcza 500;
  komplet tarcz daje +2500 i podnosi mnożnik (maks. x5), tarcze gasną po 1,1 s. Wynik
  i rekord (`localStorage`) aktualizują się na żywo; po trzeciej stracie jest GAME OVER
  i restart `R`/spacją/tapnięciem. Plunżer wyrzuca kulę z prędkością 1120–1550 px/s
  zależnie od ładowania; nawet słabszy strzał przechodzi nad bramką, a jeśli kula opadnie,
  bramka odbija ją w lewo do stołu, więc partia nie utyka w korytarzu. Kula czekająca na
  starcie (albo nowa po stracie poprzedniej) stoi na plunżerze i można doładować strzał.
- **Geometria z asymetrią korytarza.** Górny łuk ma środek (210, 210) i promień 196, a pod nim
  stół jest symetryczny względem x = 192 (flippery na 106 i 278, prześwit 26 px między
  powierzchniami — kula o średnicy 18 mieści się tylko środkiem). Korytarz wyrzutowy zabiera
  36 px po prawej; bramka `(404,232)–(372,258)` koliduje tylko z kulą lecącą w dół, więc
  wyrzut przechodzi, a powrót do korytarza jest odcięty i odbijany w stronę stołu.
- **Oprawa rysowana na canvasie, dźwięk z oscylatorów.** Tło z gwiazdami i nebula, neonowe
  ściany z poświatą `shadowBlur`, bumpery z pulsującym pierścieniem i rozbłyskiem po
  trafieniu, tarcze zmieniające kolor po zbiciu, trójkątne slingshoty, flippery z gradientem,
  kula z odbiciem i zanikającym śladem, cząsteczki, wstrząs ekranu, popupy punktów i ekran
  końcowy. Dźwięki (bumper, slingshot, tarcza, bonus, flipper, wyrzut, utrata kuli, koniec)
  powstają z `OscillatorNode`/`GainNode` i szumu; `AudioContext` startuje przy pierwszej
  interakcji, `M` wycisza.
- **Skalowanie okna w pętli, nie jednym pomiarem.** Pierwsza wersja `fitCanvas` mierzyła
  chrome raz: w oknie pulpitu 520 × 780 iframe ma 518 × 720, po zwężeniu canvasu nagłówek
  ze statystykami zawijał się do dwóch wierszy i `cabinet` miał 741 px zamiast 720 —
  góra i dół były przycięte. Poprawka skaluje w pętli (do 4 iteracji), aż `scrollH` zmieści
  się w viewportcie. Sprawdzone dla 518 × 720, 520 × 780, 390 × 844 i 1280 × 900.
- **Integracja jak przy sąsiadach.** `GAMES` w `shared/manifest.js` (520 × 780), ikona
  `NeonDreamsIcon` (neonowy łuk, bumpery, flippery, piłka), wpis w `APP_VIEWS`/`AppGlyph`,
  `NeonDreamsApp` z ramką `srcDoc` i czterema testami (ładowanie, błąd z ponowieniem, HTTP
  500, stopka), plik w `deploy/copy-standalone.js` oraz migracja `036_neon_dreams.sql`
  dokładająca ikonę do istniejącego folderu „Gry” (pierwsze wolne miejsce w siatce, bez
  duplikatów). Testy bazy rozszerzono o nową migrację w dwóch listach wersji, w obu
  „pretendNo…” (usuwanie ikon i wpisu migracji) oraz w `DOKŁADANE_GRY`.
- **Czego nie ma.** Gra nie ma osobnego bloku `LOGIKA` ani `#testy` — jak Graveyard jest
  pojedynczym plikiem z fizyką związaną z canvasem; testowany jest wrapper okna, migracja
  i zachowanie w przeglądarce (Playwright: start, orbita wokół łuku, trafienia bumperów,
  komplet tarcz i bonus z mnożnikiem x2, kopnięcie flippera, trzy dreny → GAME OVER,
  restart, układ mobilny 390 × 844 z dotykiem). W produkcji sprawdzono okno pulpitu przez
  tunel SSH do backendu, bo nginx na VPS nadal ma włączone `auth_basic` (nie ruszane).

**Wdrożone 2027-01-02** (`HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`, potem restart):
testy (backend 427, frontend 1584 = 2011), `tsc --noEmit`, `vite build`, `rsync` —
etap 1 instalacji zatrzymuje się na sprawdzaniu portu 8120, zgodnie z opisem wdrożenia.
Przed restartem kopia `VACUUM INTO` (`/home/ubuntu/backups/note-przed-neondreams-2027-01-02-18-20.db`,
`integrity_check: ok`, 310 `desktop_items`, 35 migracji, 9 kont), potem
`systemctl restart note.wincyj.pl.service` → `active`, `/api/health` → `{"status":"ok"}`.

Po restarcie: `036_neon_dreams.sql` w `schema_migrations`, **9 ikon Neon Dreams dla 9 kont**
(bez duplikatów), `desktop_items` 310 → 319. Plik `/neon-dreams.html` (53 788 B, sha256
`14da888b…`) jest serwowany przez backend bajt w bajt z repozytorium (HTTP 200 przez
`127.0.0.1:8120`; przez publiczny nginx nadal 401 z powodu istniejącego `auth_basic`).
Próba w Chromium przez tunel SSH do backendu: rejestracja tymczasowego konta, folder „Gry”
z 23 grami, ikona Neon Dreams → okno z ramką `srcDoc`, stół mieści się w 518 × 720
(`scrollH = innerH = 720`, kanwa 343 × 588), wyrzut z plunżera działa, piłka spada
z pierwszej kuli → druga kula, zero błędów konsoli; konto `probaneondreams` usunięte
(`users` z powrotem 9, `desktop_items` 319). Pierwsze wdrożenie miało przycięte okno
(741 px w 720 px) — złapał to test okna na produkcji i poprawił commit `320fa4e`
(`fix(gry): Neon Dreams mieści się w oknie pulpitu bez przycięcia`).

GitHub: `3690f6c` (feat) i `320fa4e` (fix) wypchnięte na `origin/main`.

## Poprawka (Neon Dreams — LShift/RShift na flippery i rampa przy wylocie)

Zgłoszenie: „niech piłka odbija się na lewy i prawy shift" oraz „piłka zawisa na
wylocie piłki i trzeba restart, zrób tam spadek, aby wlatywała z powrotem do planszy"
(zrzut pokazywał kulę w kącie u góry korytarza wyrzutowego).

- **LShift i RShift to flippery.** `ShiftLeft` włącza lewy flipper, `ShiftRight` prawy —
  w `keydown` i `keyup`, obok strzałek, `A`/`D` i `Z`/`X`/`/`. Podpowiedź pod stołem
  i stopka okna w pulpicie wymieniają nowe klawisze; na dotyku bez zmian.
- **Przyczyna zawieszania: stara bramka tworzyła kieszeń ze ścianką.** Segment
  `(404,232)–(372,258)` kończył się pod szczytem ścianki `x = 370` (która zaczyna się
  na `y = 230`), a jego normalna wypychała spadającą kulę w lewo. Kula siadała na
  bramce i jednocześnie dotykała ścianki (środek ok. `(382,236)`, prędkość ~2 px/s):
  grawitacja, bramka i ścianka równoważyły się, a kopnięcie „stuck ball" po 8 s
  wrzucało ją z powrotem w ten sam kąt. Test debugowy odtworzył to w 100%.
- **Bramka jest teraz rampą nad ścianką.** Nowy odcinek `(404,198)–(338,234)` (nadal
  jednokierunkowy: działa tylko, gdy `vy > 0`, więc wyrzut z plunżera go nie widzi)
  opada w lewo aż za szczyt ścianki. Spadająca kula zjeżdża po nim w lewo, mijając
  czubek ścianki z zapasem (środek ok. `(365,207)` przy `x = 370`, dystans do czubka
  ~24 px > 12 px promienia kolizji) i wpada na stół. Rysunek bramki dostał strzałkę
  wzdłuż rampy. Test: kula puszczona z `(388,180)` po 1,4 s jest już w planszy po
  lewej (`x ≈ 302`), a z `(392,170)` obiega bumpery i wraca na stół — bez zawisu.
- **Czujnik wylotu jako siatka bezpieczeństwa.** Jeśli kula stoi (prędkość < 45 px/s)
  w prostokącie `x 340–402, y 175–310` dłużej niż 1,2 s, dostaje `vx = -280, vy = 90`
  i wraca do planszy; licznik zeruje się przy spawnie i restarcie.
- **Wdrożenie (2027-01-02).** Commit `aa769c9` na `origin/main`; testy bez zmian
  (backend 427, frontend 1584 = 2011), `tsc --noEmit`, `vite build`, `rsync` przez
  `HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh` (etap instalacji jak zwykle staje
  na porcie 8120). Migracji nie ma, więc restart serwisu nie był potrzebny — backend
  oddaje pliki statyczne z dysku. Backend serwuje `/neon-dreams.html` 54 893 B,
  sha256 `59be4799…`, bajt w bajt z repo; nowy bundle `assets/index-DVZCwh__.js`
  zawiera stopkę z `LShift`/`RShift`, `/api/health` → `{"status":"ok"}`, serwis
  `active`, baza bez zmian (9 kont, 319 `desktop_items`, 036 w `schema_migrations`).
  Próba w Chromium na pliku z produkcji (przez tunel SSH do backendu): `ShiftLeft`
  podnosi lewy flipper, `ShiftRight` prawy (zrzuty), wyrzut z plunżera działa,
  zero błędów konsoli.
