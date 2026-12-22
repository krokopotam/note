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

## Integracja z serwerem analizy

- `POST /api/chess/games/:id/analyze` wysyła PGN, FEN i typ wpisu do
  `CHESS_ANALYSIS_GAME_PATH` (domyślnie `/api/games/analyze`). Odpowiedź może zawierać
  `job_id`, `status`, `analysis_summary` lub `summary`; backend zapisuje je w `games`.
- `POST /api/chess/gm-database/upload` przekazuje oryginalny strumień
  `multipart/form-data` do `CHESS_ANALYSIS_GM_PATH` (domyślnie `/api/gm-database/upload`).
  backend `note` nie przetwarza, nie buforuje i nie zapisuje pliku; token i adres pozostają po stronie backendu.
- `backend/src/domain/chessAnalysis.js` jest jedynym miejscem HTTP do Stockfish/Lc0/Maia i bazy GM.

Frontend korzysta lokalnie z `chessboard2` 0.5.0 (API z `chessboardjs.com/v2`) i `chess.js` 1.4.0
w `vendor/`; podmiana plików statycznych nie wymaga zmiany bundlera.
