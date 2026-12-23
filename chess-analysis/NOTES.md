# Backend analizy szachowej

## Mapa

```text
chess-analysis/
├── server.py                 HTTP + kolejka SQLite + jeden worker
├── smoke_test.py             test Stockfish + Lc0 + Maia-2
├── install.sh                diagnostyka, binaria, wagi, venv, config
├── requirements.txt          przypięte zależności Pythona
├── config.example.env        wzór konfiguracji kontenera
├── config.env                generowana konfiguracja Dockera (nie commituj)
├── config.host.env           generowana konfiguracja smoke-testu (nie commituj)
├── Dockerfile                image z Pythonem, silnikami i wagami
├── docker-compose.yml        host network + ROCm + dane w ./data
├── engines/                  Stockfish, Lc0, wagi Lc0
├── models/                   rapid_model.pt Maia-2
└── analysis/
    ├── engines.py            UCI, WDL, policy, Maia-2
    ├── analyzer.py           PGN/FEN, półruchy, presety
    ├── detector.py           WDL drop, refutacja, klasyfikacja błędów
    └── fingerprints.py       struktura, materiał, faza, wektor cech
```

Dane jobów: `data/jobs.db`. Logi serwisu: journal/systemd albo stdout Dockera.

## Wersje i źródła zweryfikowane przed instalacją

- Stockfish `sf_19`, oficjalny asset `stockfish-linux-x86-64-universal.tar.gz`.
- Lc0: commit `6c75accfbb83da45af4706730f5d1fd26ea4f57c` z gałęzi `master` — tylko ta wersja źródeł, którą sprawdzono, zawiera natywny backend HIP. Nie używać `release/0.32` do HIP.
- Waga Lc0: `t1-256x10-distilled-swa-2432500.pb.gz` z `storage.lczero.org`; wybór T1 wynika z 2 GB VRAM na hoście LLM. BT3/BT4 można włączyć po zwiększeniu VRAM.
- Maia-2 `0.11.0` z PyPI, `rapid_model.pt`; oficjalny SHA-256 w pakiecie: `65aae8465eed5e65df66a24ea7370715579f9e5435098d06fe18bdb1e267e997`.
- Python: `python-chess==1.999`, `torch==2.8.0` (CPU wheel), zależności Maia-2 z `requirements.txt`.

**Status:** instalacja na `.101` i smoke-testy na hoście oraz w Dockerze przeszły. Zweryfikowane wersje: Stockfish 19, Lc0 `v0.34.0-dev+git.6c75acc` z `hip-fp16`, Maia-2 `0.11.0` (`rapid`). Stockfish i Lc0 zwracają 3 warianty bez fallbacku WDL; Lc0 i Maia zwracają policy dla 20 legalnych ruchów z pozycji startowej. Kontener `analysis` działa na `127.0.0.1:8113`, a `/health` raportuje wszystkie trzy silniki jako dostępne. Prawdziwy job `e4 e5` przez tunel VPS zakończył się statusem `completed`. Smoke-test obejmuje również matt (`f3 e5 g4 Qh4#`), a pełny test `note` na tymczasowej bazie zapisał 2 błędy w katalogu i zsynchronizował status partii.

## Komunikacja z `note`

Backend tłumacza działa na `.100:8111`, ale aktywny LLM to `.101:8093`. Analiza działa w Dockerze na `.101` z katalogu `/home/pablo/chess-analysis`, na `127.0.0.1:8113`.
Dedykowany tunel SSH z poprzedniego etapu przekazuje `127.0.0.1:18113` na VPS do `127.0.0.1:8113` na `.101`.

Po uruchomieniu kontenera na VPS:

```bash
CHESS_ANALYSIS_URL=http://127.0.0.1:18113
```

Przeglądarka nigdy nie łączy się z `.101` ani z portem analizy. `note` używa istniejącego klienta HTTP i sesji administratora.

Uruchomienie/restart:

```bash
docker compose up --build -d
docker compose logs -f analysis
curl http://127.0.0.1:8113/health   # na .101
curl http://127.0.0.1:18113/health  # przez tunel z VPS
```

## Gdzie szybko zmienić

- Waga Lc0: `LC0_WEIGHTS_PATH` w `config.env` i plik w `engines/`.
- Backend GPU: `LC0_BACKEND=hip-fp16` dla AMD, `cuda-fp16` dla NVIDIA; nie przełączać na OpenCL dla attention policy.
- Wariant Mai: `MAIA2_MODEL_TYPE=rapid` albo `blitz`, ścieżka `MAIA2_MODEL_DIR`.
- Limity presetów: `STOCKFISH_NODES_QUICK/DEEP`, `LC0_NODES_QUICK/DEEP`.
- Jakość pojedynczego zadania: `limits.stockfish/lc0` (węzły) oraz
  `engine_options.multi_pv`, `engine_options.stockfish_threads`,
  `engine_options.stockfish_hash` (MB).
- Progi: `WDL_DROP_THRESHOLD`, `INACCURACY_THRESHOLD`, `MAIA_OBVIOUS_THRESHOLD`, `TRAP_MAIA_MAX_PROB`, `MULTIPV_SPREAD_TOLERANCE`.
- Nowy tag błędu: `analysis/detector.py`, funkcja `classify_error`.
- Nowe pola fingerprints: `analysis/fingerprints.py`, funkcja `fingerprint`.

## Poziom analizy i sterowanie jakością

Stockfish i Lc0 pracują w trybie **nodes**, a nie depth: quick domyślnie wykonuje 20 000
węzłów Stockfisha i 2 000 Lc0 na pozycję, deep — 100 000 i 10 000. Można nadpisać te limity
w `limits` dla konkretnego zadania. `MultiPV` (1–10) steruje liczbą wariantów Stockfisha i Lc0;
`stockfish_threads` (1–16) i `stockfish_hash` (16–1024 MB) są przekazywane jako UCI `Threads`
i `Hash`. Domyślnie: MultiPV 3, Threads 1, Hash 16 MB.

Maia-2 `rapid` nie wykonuje depth/nodes. Jej jakość zależy od wybranego modelu i Elo graczy;
panel note wysyła `white_elo`/`black_elo` (100–3500, domyślnie 1500). Nie dodawano sztucznego
parametru głębokości dla Mai.

## Diagnostyka

```bash
./install.sh                         # instalacja + smoke-test
PYTHONPATH=. .venv/bin/python smoke_test.py
curl http://127.0.0.1:8113/health
```

Najczęstsze problemy:

- brak VRAM przy równoczesnym LLM — zostać przy T1 i `LC0_MINIBATCH_SIZE=1`, jeden job naraz;
- pad tunelu — sprawdzić `chess-analysis-tunnel.service` i listener `127.0.0.1:18113` na VPS;
- brak któregoś silnika — `/health` wskaże `available: false`; nie zastępować go stubem;
- Lc0 bez policy — sprawdzić `VerboseMoveStats` i surowe `info string` w wersji binaru.

Baza GM, ćwiczenia, powtórki i komentarze LLM są celowo poza tym etapem.

## Rozmiar odpowiedzi i iframe

- Wynik API zawiera liczbowe WDL `before`/`after`, ale nie zduplikowane surowe dumpy silników `before`; UI i katalog używają danych `after`.
- Klient `note` akceptuje odpowiedzi upstream do 16 MiB i sprawdza rozmiar w bajtach UTF-8 oraz `Content-Length`.
- Aktualizacja `History API` jest pomijana dla `about:srcdoc` i innych nie-HTTP(S) dokumentów osadzonych, dzięki czemu podgląd iframe nie zgłasza błędu origin.
