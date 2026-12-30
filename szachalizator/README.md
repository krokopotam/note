# Szachalizator

Portal jest aplikacją `note`: statyczny frontend HTML/CSS/vanilla JS jest serwowany pod
`/szachalizator`, a dane i API pod `/api/chess` działają w istniejącym procesie Express.
Dane są w `data/note.db` (migracja `032_szachalizator.sql`). Portal nie potrzebuje osobnego
procesu, portu, bundlera ani bazy; do właściwej analizy jest natomiast potrzebny osobny lokalny
serwer Stockfish/Lc0/Maia.

## Uruchomienie

```bash
npm install
npm run build
npm start --workspace backend
```

Otwórz `http://127.0.0.1:8120/szachalizator/` albo ikonę **Szachalizator** na pulpicie.
Przy pierwszym starcie backend tworzy konto `admin` z hasłem `admin` (tylko hash scrypt).
Zaloguj się i natychmiast zmień dane w **Ustawienia admina**. Portal używa sesji `note_session`
i zezwala tylko administratorowi wpisanemu w `admin_settings`.

## Serwer analizy przez tunel

W `/etc/default/note.wincyj.pl` (lokalnie w zmiennych środowiska procesu backendu):

```bash
CHESS_ANALYSIS_URL=http://10.8.0.100:8080
# albo, zależnie od tunelu:
# CHESS_ANALYSIS_URL=http://10.8.0.101:8080
CHESS_ANALYSIS_TOKEN=
CHESS_ANALYSIS_TIMEOUT_MS=120000
# Opcjonalnie, jeśli lokalny serwer używa innych ścieżek:
# CHESS_ANALYSIS_GAME_PATH=/api/games/analyze
# CHESS_ANALYSIS_GM_PATH=/api/gm-database/upload
```

Przy dłuższym `CHESS_ANALYSIS_TIMEOUT_MS` zwiększ również `proxy_read_timeout` w sekcji
`/api/chess/` w `deploy/nginx/note.wincyj.pl.conf`.

Adres może wskazywać `192.168.0.100` lub `192.168.0.101` tylko po stronie backendu, gdy ruch
idzie przez tunel `10.8.0.x`. Przeglądarka nie zna adresu ani tokena. Pusty
`CHESS_ANALYSIS_URL` powoduje czytelny błąd `503 analysis_not_configured`.

## Logowanie do Lichess (prywatne studia)

W panelu **Dodaj wpis → Import z Lichess** jest przycisk **Zaloguj przez Lichess**. Uruchamia
oficjalny flow OAuth 2.0 z PKCE i zakresem `study:read`; backend nie prosi o hasło Lichess.
Po autoryzacji token jest szyfrowany AES-256-GCM w `lichess_connections`, a przeglądarka nigdy
nie otrzymuje tokena. Rozłączenie usuwa lokalny wpis i próbuje unieważnić token w Lichess.

Przed pierwszym logowaniem ustaw na backendzie:

```bash
# generuj lokalnie, nie commituj klucza:
openssl rand -hex 32
LICHESS_TOKEN_ENCRYPTION_KEY=<wynik_powyżej>
LICHESS_CLIENT_ID=note-szachalizator
LICHESS_REDIRECT_URI=https://note.wincyj.pl/api/chess/lichess/oauth/callback
```

Bez `LICHESS_TOKEN_ENCRYPTION_KEY` publiczne partie nadal działają, ale logowanie OAuth zwraca
czytelny błąd konfiguracji. Linki `/study/{id}/{rozdział}` są obsługiwane przez oficjalny endpoint
`/api/study/{id}/{rozdział}.pgn`. Prywatne studio wymaga zalogowania i uprawnień do niego;
inaczej API pokazuje komunikat o wymaganym logowaniu zamiast „nie znaleziono partii”.

## Integracja z serwerem analizy

- `POST /api/chess/games/:id/analyze` wysyła PGN, FEN i typ wpisu do
  `CHESS_ANALYSIS_GAME_PATH` (domyślnie `/api/games/analyze`). Odpowiedź może zawierać
  `job_id`, `status`, `analysis_summary` lub `summary`; backend zapisuje je w `games`.
- `POST /api/chess/gm-database/upload` przekazuje oryginalny strumień
  `multipart/form-data` do `CHESS_ANALYSIS_GM_PATH` (domyślnie `/api/gm-database/upload`).
  backend `note` nie przetwarza, nie buforuje i nie zapisuje pliku; token i adres pozostają po stronie backendu.
- `backend/src/domain/chessAnalysis.js` jest jedynym miejscem HTTP do Stockfish/Lc0/Maia i bazy GM.
- Menu **•••** w nagłówku partii zawiera przełącznik wykresu oraz presety `quick`/`deep`,
  `limits.stockfish`/`limits.lc0` (węzły na pozycję) oraz `engine_options`:
  `multi_pv` (1–10), `stockfish_threads` (1–16) i `stockfish_hash` (16–1024 MB).
  Stockfish i Lc0 domyślnie analizują quick: 300 000/30 000 węzłów, deep: 500 000/50 000; MultiPV: 5.
  Maia-2 `rapid` nie ma depth/nodes; jej parametry to model i Elo białego/czarnego.

Frontend korzysta lokalnie z `chessboard2` 0.5.0 (API z `chessboardjs.com/v2`) i `chess.js` 1.4.0
w `vendor/`; podmiana plików statycznych nie wymaga zmiany bundlera.

## Okno gry z analizą na żywo
Ikona komputera w pasku nawigacji pod szachownicą (i ta sama ikona w oknie podglądu PV)
otwiera nowe okno `/szachalizator/play.html?fen=…&orientation=…` startujące od bieżącej pozycji:
interaktywna szachownica (przeciąganie pionków), cofanie/ponawianie ruchów, lista ruchów
sesji i boxy Stockfish / Lc0 / Maia odświeżane po każdym ruchu. Okno dziedziczy **orientację
z ustawień partii**, więc gracz rusza tylko swoją stroną (białe u dołu = białe), a **komputer
odpowiada sam** najlepszym ruchem Stockfisha — przy grze czarnymi komputer zaczyna. Obok
planszy jest też **termometr silników** (z przełącznikiem w nagłówku okna), zasilany
ostatnią analizą z poprawną perspektywą cp. Okno korzysta z
synchronicznego endpointu `POST /api/chess/position-analyze` (proxy note → serwer analizy
`POST /analyze-position`, który analizuje jedną pozycję trzema silnikami pod wspólną
blokada silników; presety quick/deep obsługiwane). Zamknięcie okna nie rusza zapisanej
analizy partii w głównym oknie.

## Widok partii i wykres analizy

Widok partii ma trzy zakładki: **Szachownica** (lewy stos wszystkich czterech kompaktowych
boxów: Stockfish / Lc0 / Maia / Analiza półruchu oraz prawa kolumna z planszą, wąską listą
ruchów oraz panelem zakładek: Ocena pozycji / FEN / PGN / Opcje planszy), **Lichess**
(źródło i link do partii) oraz **Szczegóły partii**. Nagłówek ma dwa gęste rzędy: nazwy i wynik
partii w linii z powrotem, statusem, Edytuj i **•••**; zakładki w linii z przyciskiem analizy.
Ustawienia analizy (tryb, Elo, węzły, MultiPV, Threads i Hash) oraz wykres są schowane pod
**•••** wraz z przełącznikiem wykresu; pasek postępu pokazuje się tylko w trakcie analizy
lub przy błędzie, więc plansza jest widoczna w pełni bez przewijania, a wykres jest
otwarty domyślnie.
Pod planszą są przyciski zmiany ruchu ze znakami SVG (styl Lucide, licencja ISC).
Szachownica nie wyświetla współrzędnych, a panel ruchów ma wysokość szachownicy
(synchronizowana przez `ResizeObserver`). Panel pod planszą ma cztery zakładki:
**Ocena pozycji** (wykres), **FEN** (kopiowanie aktualnego FEN), **PGN** (podgląd
i kopiowanie całej partii, również wygenerowany z wpisu z samego FEN) oraz **Opcje planszy**
obrót, strzałka ostatniego ruchu i **Termometr silników** (domyślnie włączona).
Termometr to pionowe, cienkie paski po prawej stronie planszy — po jednym dla każdego
silnika włączonego w „Ocenie pozycji” (Stockfish zawsze, Maia/Lc0 przez checkboxy),
z wypełnieniem od środka w górę (białe) lub w dół (czarne) w skali log cp; kolory pasków
są zgodne z seriami wykresu, a opcję można wyłączyć w Opcjach planszy. Przy dodawaniu i edycji wpisu
formularz ma pole **Orientacja szachownicy** (białe/czarne u dołu); zapisuje się w kolumnie
`games.board_orientation` (migracja `035_game_board_orientation.sql`, domyślnie `white` dla
starszych wpisów) i przy otwarciu partii plansza startuje z tą orientacją. Przycisk „Obróć (F)”
obróca tylko bieżący widok — zapamiętany wybór zmienia się w oknie edycji. Lewy stos
zawiera wszystkie cztery boxy w naturalnym pionowym przepływie. Boxy odnoszą się do
**wyświetlonego ruchu**, a nie do następstwa: pokazują alternatywy dostępne w pozycji
*przed* zagraniem bieżącego ruchu (z zapisanych `*_before` dla każdego półruchu; starsze
wyniki korzystają z fallbacku do `*_after` poprzedniego półruchu). Stockfish listuje trzy najlepsze warianty
z ocenami, Lc0 i Maia — rozkład policy; zagrany ruch jest wyróżniony (przy listach policy
dołączany nawet poza TOP-3, a gdy silnik w ogóle go nie widział, pada czytelna notka).
Nagłówek każdego boxu ma wykonany ruch po prawej stronie; PV jest w jednej linii (zacięciem) z ikoną szachownicy,
która otwiera okno z drugą szachownicą do prześledzenia wariantu PV — śledzenie zaczyna się
od pozycji przed zgranym ruchem. Wykres uPlot ma wysokość
160 px i kompaktowe paddingi.
Wykres używa wspólnej skali **CP→Win%**: `Win% = 1 / (1 + exp(-cp / 400))`, a oś CP ma
nieliniową skalę log. Panel pokazuje osobno `przed ruchem` i `po ruchu`; surowy WDL jest
etykietowany jako diagnostyka. Lc0 używa CP, gdy jest dostępne, a Maia jest podpisana jako
osobny model. Pod listą ruchów jest legenda kolorów, aktywny półruch jest automatycznie
przewijany, a w **Opcjach planszy** można włączyć kontrastową strzałkę najlepszego ruchu
Stockfisha. Stockfish jest linią główną; przyciski **Maia** i **Lc0** włączają lub wyłączają
dodatkowe kolorowe serie. Aktywny ruch na szachownicy jest podświetlony na wykresie, a kliknięcie
punktu zmienia pozycję na szachownicy. Renderuje **uPlot 1.6.32** (lokalny plik w `vendor/`,
licencja MIT w `UPLOT-LICENSE`), bez kropek poza aktywnym ruchem i z rzadkimi tickami osi X.
Logika perspektywy i serii jest w `chart.js`; testy wykonuje się poleceniem
`node --test szachalizator/chart.test.mjs`.

## Ograniczenia metryk heurystycznych

- **Napięcie na szachownicy** (`tension-stats.js`) mierzy intensywność kontaktów,
  presji i dźwigni (0–100). Składowe symetryczne są dzielone między obie strony,
  więc panel nie pokazuje, kto ma przewagę — wysoki słupek nie oznacza lepszej
  pozycji. Ocena przewagi pochodzi z silników (Stockfish/Lc0/Maia).
- **Ocena heurystyczna** (`heuristic-eval.js`) jest statyczna: nie przeszukuje
  wariantów, wykrywa m.in. mata w 1 ruchu, ale w ostrych pozycjach taktycznych
  może różnić się od silnika. Pokazuje cechy pozycji i plan, a nie zamiennik
  oceny silnikowej.
- **Statystyka taktyczna** (`tactical-stats.js`) rozdziela prawdziwe związania
  geometryczne od przeciążeń obrońców (`geometric` / `geometricPinnedSquares`);
  checklista reguł używa wyłącznie prawdziwych związań przy liczeniu ataków.
- **Wyniki Stockfisha w panelach** są prezentowane w perspektywie białych
  (`formatCp`), spójnie z wykresem i termometrem.
