# Backend analizy szachowej

## Mapa

```text
chess-analysis/
├── server.py                 HTTP + kolejka SQLite + jeden worker
├── calibrate.py              kalibracja progów na PGN z adnotacjami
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
- Progi: `MIN_CP_LOSS`, `MIN_WIN_PCT_DROP`, `MISTAKE_MIN_CP_LOSS`, `MISTAKE_MIN_WIN_PCT_DROP`,
  `BLUNDER_MIN_CP_LOSS`, `BLUNDER_MIN_WIN_PCT_DROP`, `BLUNDER_HIGH_CONFIDENCE_CP_LOSS`,
  `BLUNDER_MAIA_REFUTATION_MIN_PROB`, `WINNING_POSITION_CP_MARGIN`,
  `WINNING_POSITION_MAX_CP_LOSS`, `LC0_CONSENSUS_*`, `MAIA_OBVIOUS_THRESHOLD`,
  `TRAP_MAIA_MAX_PROB`, `MULTIPV_SPREAD_TOLERANCE`. Stare `WDL_DROP_THRESHOLD` i
  `INACCURACY_THRESHOLD` pozostają wyłącznie dla kompatybilności starych wywołań.
- Nowy tag błędu: `analysis/detector.py`, funkcja `classify_error`.
- Nowe pola fingerprints: `analysis/fingerprints.py`, funkcja `fingerprint`.

## Poziom analizy i sterowanie jakością

W istniejącym `config.env` lub `config.host.service.env` trzeba dodać nowe klucze progów;
`install.sh` celowo nie nadpisuje istniejącej konfiguracji. Wartości domyślne są w
`config.example.env`.

Stockfish i Lc0 pracują w trybie **nodes**, a nie depth: quick domyślnie wykonuje 300 000
węzłów Stockfisha i 30 000 Lc0 na pozycję, deep — 500 000 i 50 000. Można nadpisać te limity
w `limits` dla konkretnego zadania. `MultiPV` (1–10) steruje liczbą wariantów Stockfisha i Lc0;
`stockfish_threads` (1–16) i `stockfish_hash` (16–1024 MB) są przekazywane jako UCI `Threads`
i `Hash`. Domyślnie: MultiPV 5, Threads 1, Hash 16 MB. Wyższe limity są potrzebne dla taktycznych
pozycji; diagnostyka na partii testowej pokazała, że 20 000/2 000 i 100 000/10 000 dają zbyt szumne wyniki.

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

- Wynik API zawiera pełne dumpy silników `before` i `after` dla każdego półruchu oraz kompaktowe metryki CP/Win%, surowy WDL i policy. Dzięki temu panel nie musi odtwarzać pozycji „przed ruchem” z poprzedniego półruchu.
- Decyzyjna skala to `cp_logistic_400`: `Win% = 1 / (1 + exp(-cp / 400))`. Pole `wdl_drop` jest zachowane dla kompatybilności i zawiera spadek Win%; `raw_wdl_drop` oznacza osobno surowy `UCI_ShowWDL`.
- Klient `note` akceptuje odpowiedzi upstream do 16 MiB i sprawdza rozmiar w bajtach UTF-8 oraz `Content-Length`.
- Aktualizacja `History API` jest pomijana dla `about:srcdoc` i innych nie-HTTP(S) dokumentów osadzonych, dzięki czemu podgląd iframe nie zgłasza błędu origin.

## Kalibracja wykrywania błędów — partia testowa

### Diagnostyka przed zmianą progów

Najpierw pobrano surowy `result_json` z produkcyjnej bazy `note` (`game_analyses`, partia
„Droga do mistrzostwa OPEN 28.11.2026: Runda 1”). Zrzut `quick` miał 71 półruchów,
20 000 węzłów Stockfisha, 2 000 Lc0 i `MultiPV=3`. Parser `python-chess` poprawnie trzyma
tylko linię główną: zagnieżdżone warianty i komentarze nie tworzą dodatkowych pozycji,
a `ply` jest sekwencyjne. Kontrola perspektywy `white`/`black` nie wykazała przesunięcia
indeksu; problemem była niezgodność skal i zbyt mała liczba węzłów w taktyce.

W tabeli CP i WDL są pokazane z perspektywy gracza wykonującego ruch. `cp_loss` porównuje
zagrany ruch z najlepszym wariantem z `MultiPV`, jeśli jest dostępny; w przeciwnym razie używa
oceny pozycji po ruchu. `raw_wdl_drop` pochodzi z starego zrzutu, a `win_pct_drop` z jednolitej
krzywej CP→Win%. Dane `before` w starym API były odtwarzane z poprzedniego `after`.

| ruch | adnotacja_ref | sf_before (cp, WDL) | sf_after (cp, WDL) | cp_loss | raw_wdl_drop | win_pct_drop (krzywa wykresu) | lc0_policy_rank/% | maia_played_% | maia_refutation_prob | winning_replies_count | error_class (klasa) | tagi |
|---|---|---|---|---:|---:|---:|---|---|---:|---:|---|---|
| 6... b6 | ?! | +1 cp / 50.0% | -50 cp / 44.1% | 51 | 5.9% | 3.2% | 7/1.6% | 3.8% | 78.0% | 3 | OK | — |
| 11. Bf4 | czysty | +96 cp / 72.9% | +58 cp / 57.6% | 28 | 15.3% | 1.7% | 2/25.4% | 9.1% | 23.7% | 1 | niejednoznaczny błąd | inny błąd pozycyjny |
| 12... Rc8 | ?! | -71 cp / 38.4% | -205 cp / 0.6% | 134 | 37.8% | 8.1% | 8/1.5% | 14.8% | 8.3% | 1 | ryzykowna pułapka | przeoczenie taktyki, oddanie inicjatywy |
| 13. Rac1 | czysty | +205 cp / 99.4% | +99 cp / 74.4% | 106 | 24.9% | 6.4% | 9/3.0% | 16.1% | 74.2% | 1 | utrata kontroli | inny błąd pozycyjny |
| 14. Qb1 | czysty | +94 cp / 72.0% | +53 cp / 56.1% | 41 | 15.8% | 2.5% | 11/1.1% | 9.7% | 35.3% | 3 | utrata kontroli | inny błąd pozycyjny |
| 18. g4 | ? | +34 cp / 52.9% | -3 cp / 49.8% | 37 | 3.1% | 2.3% | 17/1.4% | 2.0% | 27.8% | 3 | OK | — |
| 18... Ra8 | ?! | +3 cp / 50.2% | -19 cp / 48.7% | 16 | 1.5% | 1.0% | 5/9.9% | 2.8% | 38.5% | 3 | OK | — |
| 19. Kh1 | ? | +19 cp / 51.3% | -74 cp / 37.4% | 93 | 14.0% | 5.8% | 8/3.4% | 5.1% | 54.0% | 1 | utrata kontroli | przeoczenie taktyki, osłabienie króla |
| 20... Bf8 | ?! | +71 cp / 60.8% | +33 cp / 52.2% | 28 | 8.6% | 1.7% | 6/3.8% | 1.3% | 9.8% | 2 | niedokładność | — |
| 21... Bd6 | ?! | +55 cp / 55.9% | +4 cp / 50.2% | 51 | 5.6% | 3.2% | 1/26.7% | 14.0% | 51.5% | 2 | OK | — |
| 22... Bf8 | ?? | -34 cp / 47.6% | -132 cp / 9.7% | 98 | 37.9% | 6.1% | 11/1.9% | 0.8% | 34.3% | 1 | niejednoznaczny błąd | przeoczenie taktyki, oddanie inicjatywy |
| 23. g5 | ?? | +132 cp / 90.3% | +121 cp / 86.2% | 11 | 4.1% | 0.7% | 1/27.9% | 34.6% | 75.2% | 1 | OK | — |
| 24. fxg5 | czysty | +104 cp / 77.2% | +28 cp / 51.6% | 22 | 25.6% | 1.4% | 2/20.2% | 95.0% | 50.9% | 3 | utrata kontroli | błędna wymiana, przeoczenie taktyki |
| 24... Nh5 | ?? | -28 cp / 48.4% | -165 cp / 2.3% | 137 | 46.1% | 8.4% | 4/8.2% | 20.7% | 20.9% | 1 | niejednoznaczny błąd | przeoczenie taktyki, oddanie inicjatywy |
| 25. Rg1 | ?? | +165 cp / 97.7% | -16 cp / 49.2% | 181 | 48.5% | 11.2% | 3/12.4% | 37.7% | 20.0% | 1 | niejednoznaczny błąd | przeoczenie taktyki |
| 25... g6 | ?? | +16 cp / 50.8% | -182 cp / 1.1% | 198 | 49.7% | 12.2% | 3/6.5% | 49.2% | 0.6% | 1 | ryzykowna pułapka | przeoczenie taktyki, oddanie inicjatywy, osłabienie króla |
| 29... Kh8 | ?! | -503 cp / 0.0% | -677 cp / 0.0% | 81 | 0.0% | 3.3% | 2/7.7% | 8.5% | 39.6% | 3 | OK | — |
| 33... Rd8 | mat | -695 cp / 0.0% | -30000 cp / 0.0% | 29305 | 0.0% | 15.0% | 6/2.6% | 0.8% | 93.9% | 3 | OK | — |

`11. Bf4` dostał stare `15,3 pp · niejednoznaczny błąd`, ponieważ surowy `UCI_ShowWDL` jest znacznie
stromszy niż krzywa wykresu: `h4` ma `+96 cp` i `72.9%`, wariant `Bf4` `+68 cp`/`60.6%`, a
najlepsza odpowiedź po ruchu daje białym `+58 cp`/`57.6%`. Stary próg `0.12` zadziałał na
surowym spadku `0.153`, a klasa refutacji dała `niejednoznaczny błąd`. Różnica CP wynosi tylko
28 cp (38 cp względem najlepszej odpowiedzi), wykres daje około 1,7 pp spadku Win%, a Lc0
ma `Bf4` na 2. miejscu (`25.4%` przy `h4 26.2%`). To jest szum/konsensus, nie błąd.

`18. g4?` nie był oznaczony, bo stary surowy spadek wynosił tylko `3.1 pp`, poniżej progu
`6%`. `23. g5??` w `quick` miał zaledwie `4.1 pp` surowego spadku i `0.7 pp` według CP;
przy 20 000 węzłów ocena była zbyt szumna. Niezależny test `deep` pokazał `128 cp` straty,
`7.84 pp` Win% i `maia_refutation_prob=75.2%`, dlatego nowy próg i wyższe limity go łapią.

### Ujednolicona skala i progi

Decyzyjna skala to **`cp_logistic_400`**: `Win% = 1 / (1 + exp(-cp / 400))`. Panel i wykres
używają tej samej skali. `raw_wdl_drop` oraz surowe dumpy WDL pozostają wyłącznie jako
diagnostyka; fallback sigmoid w `engines.py` używa teraz tej samej krzywej. Dla wariantu bez
CP wartość WDL jest przeliczana na CP przez odwrotną krzywą, zamiast mieszać dwie skale.

Domyślne, ogólne progi (wszystkie są w `config.example.env` i można je nadpisać zmiennymi
środowiskowymi albo `thresholds` w żądaniu):

| próg | wartość |
|---|---:|
| `min_cp_loss` / `min_win_pct_drop` | 30 cp / 2,5% |
| `mistake_min_cp_loss` / `mistake_min_win_pct_drop` | 160 cp / 8% |
| `blunder_min_cp_loss` / `blunder_min_win_pct_drop` | 120 cp / 7% |
| `blunder_high_confidence_cp_loss` | 180 cp |
| `blunder_maia_refutation_min_prob` | 15% |
| `winning_position_cp_margin` / `winning_position_max_cp_loss` | 25 cp / 120 cp |
| `lc0_consensus_max_cp_loss` / rank / `lc0_consensus_min_prob` | 60 cp / 4 / 5% |
| `maia_obvious_threshold` / `trap_maia_max_prob` | 40% / 15% |
| `multipv_spread_tolerance` | 5% |

Wynik ma cztery poziomy: `ok`, `inaccuracy`, `mistake`, `blunder`. Do `mistake_catalog`
trafiają tylko `mistake` i `blunder`; niedokładności pozostają w wynikach półruchów. Mała
strata w pozycji wygranej jest traktowana jako szum. Konsensus Lc0 obniża tylko drobną
classyfikację; nie zastępuje dużej straty CP. klasy `utrata kontroli`, `ryzykowna pułapka` i `niejednoznaczny błąd`
opisują refutację po ruchu, a nie poziom samego ruchu.

### Wynik kontrolny i CLI

Pełny zrzut kontrolny CLI (`quick`, `300 000/30 000` węzłów, `MultiPV=5`) z nowymi progami
dał zero fałszywych alarmów i zero pominięć dla wskazanych ruchów. Macierz: `ok` 57 TP,
niedokładność 6 TP, gruby błąd 6 TP; zero FP/FN, a dwa referencyjne `?` są w kolumnie
`zła klasa` jako niedokładności. Czyste `11. Bf4`,
`13. Rac1`, `14. Qb1`, `24. fxg5` są `ok`. Wszystkie pięć wskazanych blunderów oraz
`33... Rd8` są wykryte jako `blunder`; `18. g4` i `19. Kh1` są co najmniej `inaccuracy`.
Dwa referencyjne `?` pozostają niedokładnościami — to zgodne z minimalnym kryterium akceptacji,
ale macierz pokazuje je jako `zła klasa`, nie ukrywa różnicy poziomu. Tagi na rzeczywistych
błędach to m.in. `przeoczenie taktyki`, `oddanie inicjatywy` i `osłabienie króla`; fallback
`inny błąd pozycyjny` zniknął na wskazanych blunderach i matcie. W tej partii nie było
rzeczywistego błędu wymiany ani struktury pionowej; ścieżki `bledna_wymiana`,
`zbyt_szybka_wymiana` i `pogorszenie_struktury` są pokryte testami jednostkowymi.

Końcowe metryki refutacji dla istotnych błędów:

| ruch | maia_refutation_prob | winning_replies_count | klasa |
|---|---:|---:|---|
| 22... Bf8 | 37,2% | 3 | utrata kontroli |
| 23. g5 | 75,2% | 1 | utrata kontroli |
| 24... Nh5 | 20,9% | 1 | niejednoznaczny błąd |
| 25. Rg1 | 20,0% | 1 | niejednoznaczny błąd |
| 25... g6 | 0,6% | 1 | ryzykowna pułapka |
| 33... Rd8 | 93,9% | 3 | utrata kontroli (mat) |

Uruchomienie kalibracji na kolejnych partiach:

```bash
cd chess-analysis
PYTHONPATH=. .venv/bin/python calibrate.py /sciezka/partia.pgn --preset deep --json calibration.json
# przykładowe nadpisanie progu:
PYTHONPATH=. .venv/bin/python calibrate.py /sciezka/partia.pgn --preset quick \
  --set min_win_pct_drop=0.025 --set blunder_min_win_pct_drop=0.07
```

CLI przyjmuje jedną lub wiele partii, zapisuje adnotacje `?!`, `?`, `??` i mat jako referencje,
usuwa warianty, komentarze i NAG przed analizą, a następnie drukuje macierz TP/FP/FN,
klasę błędu i tagi. `--json` zachowuje surowe wyniki i czyste PGN do dalszej diagnostyki.
