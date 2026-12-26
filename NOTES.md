# Szachalizator — statystyka taktyczna pozycji

## Moduł i odświeżanie

- `szachalizator/tactical-stats.js` jest wydzielonym, deterministycznym modułem ES. Przyjmuje aktualny FEN i nie uruchamia Stockfisha, Lc0, Mai ani żadnego tunelu.
- `szachalizator/app.js` wywołuje `calculateTacticalStats(currentFen())` z `renderGame()`. Wszystkie istniejące ścieżki nawigacji — przyciski, lista ruchów, klik na wykresie i strzałki klawiatury — przechodzą przez `goToPly()` i `renderGame()`, więc panel odświeża się razem z planszą.
- `szachalizator/index.html` zawiera tabelę pod wykresem **Ocena pozycji**, a `szachalizator/styles.css` zachowuje ciemny motyw i zmienne CSS. Dane trafiają do DOM przez `textContent`; nie używa się `innerHTML` dla wyników.

## Reguły obliczeń

Macierz 8×8 liczy ataki geometryczne, wiązania i legalne ruchy. `chess.js` służy do walidacji FEN; nie jest wywoływany na sztucznie podmienionej turze. Wartości figur są w `VALUES`: P=1, N=3, B=3, R=5, Q=9.

- **Szach w 1:** wszystkie legalne ruchy dające nowy szach, w tym odsłony, podwójne szachy i promocje. `checkSafety()` oznacza pole szachujące jako bezpieczne albo do zbicia; bicie jest opłacalne przy tańszym atakującym lub przy braku obrońcy.
- **Niedostatecznie broniona figura:** `vulnerability()` porównuje liczbę atakujących i obrońców. Wisząca figura ma zero obrońców i co najmniej jednego atakującego; niedostatecznie broniona ma `atakujących > obrońców` przy co najmniej jednym obrońcy. Słabszy atak jest osobną informacją `weakerDetails`.
- **Figury grożące zbiciem:** główna wartość to unikalne własne figury z co najmniej jednym celem; `targetCount` to liczba unikalnych atakowanych figur przeciwnika. `capturableCount`/`capturableTargets` obejmują wszystkie te figury, które mogą zostać zbite (są w zasięgu ataku, niezależnie od obrońców). `vulnerableCount`/`vulnerableTargets` to podzbiór rzeczywiście zagrożonych: wiszących albo niedostatecznie bronionych (`atakujących > obrońców`). `hangingCount`/`hangingTargets` pozostają ścisłym licznikiem figur z zerową liczbą obrońców. W szczegółach wszystkie cele mają dopisek `(do zbicia)`.
- **Szach z odsłony:** `discoveryPatterns()` szuka dokładnie jednej własnej figury między własnym dalekosiężnym i królem przeciwnika. Ruch zasłaniającej figury musi być legalny i opuścić linię; `doubleCheck` wykrywa co najmniej dwóch szachujących.
- **Widełki:** po każdym legalnym ruchu sprawdzany jest przesunięty pionek/figura. Cel jest wartościowy jako król w nowym szachu, figura wisząca/niedostatecznie broniona albo figura o ściśle większej wartości. `riskyDetails` odfiltrowuje samobójcze lądowania: tańszy atakujący albo atak bez własnej ochrony nie zwiększa głównego wskaźnika.
- **Uwiązane obroną:** `pinFor()` wykrywa absolutny pin. `analyzeSide()` symuluje usunięcie każdego krytycznego obrońcy: po usunięciu celem jest figura wisząca lub niedostatecznie broniona (także jeśli była już zagrożona), albo atak słabszą figurą staje się realny po utracie wystarczającej liczby obrońców. Jedna figura jest liczona tylko raz.

Figury absolutnie związane nie są liczone jako obrońcy/atakujący poza linią wiązania; dalekosiężna figura związana może nadal bronić pola na tej linii. To ograniczenie znajduje się w `attacksFor()` i `pinFor()`.

## Strona nie na ruchu i szach

Dla strony nie na ruchu pole `en passant` jest zawsze zerowane. Jeżeli strona na ruchu jest w szachu, moduł nie tworzy nielegalnego FEN-u z podmienioną turą: dla strony przeciwnej używa generatora pseudo-legalnego z filtrem własnego króla i geometrii ataków. UI oznacza stronę jako `potencjalne`, a przy szachu pokazuje dodatkowy komunikat. Nowy szach i cel „król” nie są liczone jako nowa groźba, jeśli król przeciwnika jest już atakowany w wyjściowej pozycji.

## Gdzie zmieniać definicje

- Wiązanie i dozwolone ataki po linii pinu: `pinFor()`, `attacksFor()`.
- Krytyczny obrońca / przeciążenie: blok `weakerAfterLoss` i symulacja `withoutInfo` w `analyzeSide()`.
- Wartościowy cel widełek: warunek `isVulnerable(item) || valueOf(after[target]) > valueOf(movedPiece)` oraz filtr `risky`.
- Bezpieczeństwo szacha: `checkSafety()`.
- Wartości figur: `VALUES` na początku pliku.

## Weryfikacja

```bash
node szachalizator/test_tactical_stats.mjs
node --test szachalizator/chart.test.mjs
```

Test CLI wypisuje FEN-i i wyniki dla obu stron dla sześciu metryk, sprawdza przypadek strony na ruchu w szachu, zerowanie `en passant` i kontrolę bez fałszywych trafień.

## Napięcie na szachownicy

- `szachalizator/tension-stats.js` jest osobnym, deterministycznym modułem ES obok `tactical-stats.js`. Nie uruchamia silników ani tunelu i nie zmienia ich logiki. `calculateTensionStats(fen, previousFen, ply)` przyjmuje bieżący FEN, opcjonalny FEN poprzedniego półruchu i numer półruchu.
- Wszystkie wagi i normalizacja są w `TENSION_CONFIG` na początku modułu: wartości figur P=1, N=3, B=3, R=5, Q=9; dźwignia centralna `3.0`, skrzydłowa `1.5`, ekspozycja `0.5`, legalne bicie `0.25`; wzajemny kontakt figurowy `2.5`; presja bazowa `1.5`, cięższy cel `×1.5`, lżejszy cel `×0.75`, związany atak `×0.5`; X-ray dla K/Q/R `2.0`, dla lekkiej figury `1.0`, obcy blokujący `×1.25`; pole sporne: centrum `2.0`, rozszerzone centrum `1.5`, inne `1.0`, połowa przeciwnika `+0.5`, presja `×0.4`; udział symetryczny `0.5`; `sideK=18`, `totalK=32`, maksimum `100`; próg Δ `6`, pasmo utrzymania `5`.
- Wspólny surowy wynik to suma wag dźwigni pionowych i wzajemnych kontaktów figur. Każda strona dostaje połowę tej wartości, a własną presję jednostronną w całości. `raw_total = raw_białe + raw_czarne`; `symmetricRaw` i `asymmetricRaw` są zwracane osobno, więc symetryczne kontakty nie są zduplikowane.
- Presja pionowa to `max(0, ataki_na_dźwigniach - obrońcy) × 0.5 + legalne_bicia × 0.25`. Presja figurowa liczy każdy atak własnej figury na figurę przeciwnika z wagą zależną od wartości celu i pinu. X-ray wymaga dokładnie jednej figury między linią a celem; własny blokujący musi mieć legalny ruch poza linią. Pola sporne mają wagę zależną od centrum i połowy przeciwnika, a ich presja jest sumowana osobno dla każdej strony.
- Wynik strony i wynik łączny używają `score = round(100 * (1 - exp(-raw / K)))` z odpowiednio `K=18` i `K=32`. Poziomy: `Niskie` 0–24, `Średnie` 25–49, `Wysokie` 50–74, `Krytyczne` 75–100. Aby dostroić wrażliwość, zmień `TENSION_CONFIG.normalization.sideK` / `totalK`; wagi składowych zmieniaj w odpowiednich polach `TENSION_CONFIG`.
- `delta.total`, `delta.white` i `delta.black` są zmianami wyniku `score` w punktach; `rawTotal`, `rawWhite`, `rawBlack` pokazują także zmianę surową. `pawnLevers` i `mutualPieces` to zmiana liczby kontaktów. Przy `Δ >= +6` etykieta to `buduje napięcie`, przy `Δ <= -6` — `rozładowuje napięcie`, w pozostałym zakresie `-5..+5` — `utrzymuje napięcie`. Bez historii lub przy `ply=0` jest `—`.
- Moduł nie podmienia tury na nielegalnym FEN-ie. Generator legalnych ruchów pracuje jawnym kolorem i filtrem własnego króla; ataki uwzględniają absolutne piny. En passant jest przekazywany tylko stronie na ruchu i musi przejść ten sam filtr legalności.
- Do późniejszego przeniesienia 1:1 do Pythona w `chess-analyzer` pod tag `zbyt_szybka_wymiana` nadają się: `symmetric.pawnPairs`, `symmetric.centralPawnPairs`, `symmetric.mutualPieceContacts`, `delta.pawnLevers`, `delta.mutualPieces`, `delta.rawTotal`, `delta.label` oraz składowe `components` dla obu stron. Nie są potrzebne dane Stockfisha, Lc0 ani Mai.

```bash
node szachalizator/test_tension_stats.mjs
```

Test CLI wypisuje cztery pozycje, wyniki Białych/Czarnych/łączne, składowe, parę przed/po wymianie z Δ oraz przypadki szacha, pinu i en passant.

## Pytania / Zasady szachowe

- `szachalizator/rules-checklist.js` zawiera deklaracyjną tablicę `CHESS_RULES` z dokładnie **71 pytaniami** w grupach Aagaard, Silman, Nimzowitsch, Steinitz, Fine, Kmoch i Praktyczne. Każdy obiekt ma `id`, `group`, `phase`, `mode`, `title`, `question`, `hint` i `evaluate(ctx)`.
- Nowa zakładka **Pytania / Zasady** (`data-board-tab="rules"`) jest renderowana z `renderRules()` w `renderGame()`. Kontekst zawiera bieżący i poprzedni FEN, ostatni ruch i historię do `ply`, wyniki `tactical-stats.js` i `tension-stats.js`, fazę gry oraz opcjonalny zapis analizy dla bieżącego półruchu. Moduł nie uruchamia silników i nie podmienia tury na nielegalnym FEN-ie.
- Każda reguła zwraca dla Białych i Czarnych status `ok`, `warning`, `violation`, `neutral` lub `manual`, z konkretnym `evidence` i opcjonalnymi polami/strzałkami. Gdy reguła wymaga PV, a partia nie ma zapisanej analizy, status pozostaje `manual`, a pole `code` ma wartość `no_engine`; UI pokazuje to jako **Ręczne / no_engine** i zlicza w kategorii ręcznej/brak silnika.
- Faza jest wyliczana z materiału niepionowego i numeru półruchu. Filtry zbioru, fazy, statusu, trybu i wyszukiwarki działają na już wyliczonych wynikach. Akordeon grup otwiera grupy z uwagami/naruszeniami; klik w wiersz pokazuje evidence obu stron i podpowiedź oraz podświetla wskazane pola.
- Dla reguł `manual` przyciski **OK / Uwaga** zapisują własną notatkę w `localStorage` pod kluczem `szachalizator_rules_<game_id>_<ply>`. Nie ma zmian w backendzie.
- Aby dodać lub dostroić regułę, edytuj odpowiedni wpis w `DEFINITIONS` oraz pomocniczą funkcję oceny w `rules-checklist.js`; progi znajdują się w `RULE_CONFIG` na początku pliku. Nie duplikuj logiki taktyki ani napięcia — przekazuj ich wyniki w kontekście.

```bash
node szachalizator/test_rules_checklist.mjs
```

Test sprawdza wszystkie 71 reguł na debiucie, ostrej grze środkowej, ruchu z ujemnym Δ, końcówce z pionem wolnym oraz pozycji z szachem. Weryfikuje statusy, evidence, fazy, `no_engine` i konkretne reguły `FIN-K2`, `FIN-K6`, `FIN-K9`.

## Spinner odpowiedzi komputera

W oknie gry `play.html` / `play.js` spinner w rogach boxów Stockfisha, Lc0 i Mai pokazuje oczekiwanie na odpowiedź `/position-analyze`. Dodatkowy spinner w liście ruchów zajmuje dokładnie kolejne miejsce ruchu komputera, również gdy komputer zaczyna partię jako pierwszy. Stan jest czyszczony po sukcesie, błędzie, zmianie pozycji i anulowaniu odpowiedzi przez nawigację; logika wyboru ruchu nie uległa zmianie.

## Ocena heurystyczna

- `szachalizator/heuristic-eval.js` jest niezależnym, deterministycznym modułem statycznej oceny FEN. Nie wykonuje minimaxu, alpha-beta, przeszukiwania wariantów ani nie kopiuje ewaluacji Stockfisha. Nie uruchamia Stockfisha, Lc0, Mai ani tunelu.
- Nowa zakładka **Ocena heurystyczna** (`data-board-tab="heuristic"`) jest obok **Ocena pozycji**. Wynik jest liczony leniwie przy otwarciu zakładki i odświeżany przez `renderGame()` przy zmianie półruchu. Moduł przyjmuje opcjonalnie gotowe wyniki `tactical-stats.js` i `tension-stats.js` jako dane wejściowe.
- `HEURISTIC_CONFIG` zawiera wartości figur, włączenie kategorii, skalę wyniku i wagi dla debiutu, gry środkowej oraz końcówki. Wagi każdej fazy sumują się do 100%. W debiucie ważniejsze są rozwój i centrum, w grze środkowej aktywność, inicjatywa i bezpieczeństwo króla, a w końcówce struktura, aktywny król i piony wolne.
- Osobne analizatory obsługują: materiał, aktywność figur, bezpieczeństwo króla, strukturę pionową, centrum i przestrzeń, inicjatywę, współpracę figur, słabe pola/placówki oraz potencjał końcówki. Wynik zawiera `evaluation`, `playability`, `categories`, `strategic_plans`, `key_factors` i podsumowanie po polsku. `white_score` i `black_score` są perspektywą białych ze znakiem przeciwnym; `playability.easier_game` wskazuje stronę z łatwiejszą grą lub `equal`.
- Agregacja używa `raw = suma((wynik_białych - wynik_czarnych) * waga)` i `score = clamp(raw / 200, -1, 1)`. Plany powstają wyłącznie z wykrytych cech pozycji: realnej presji na króla, słabych pionów, otwartych linii, placówek, pionów wolnych, przestrzeni i ograniczonej mobilności. Nie generuje fikcyjnych wariantów.
- `playability` jest osobną oceną 0–10: uwzględnia naturalny plan, bezpieczne możliwości, presję przeciwnika, trwałe słabości i zablokowane ciężkie figury. Przewaga materiału nie musi oznaczać łatwiejszej gry.
- Aby zmienić wagę lub wyłączyć kategorię, edytuj `HEURISTIC_CONFIG.weights` lub `HEURISTIC_CONFIG.enabled`. Aby zmienić czułość wyniku, zmień `scoreScale`.

```bash
node szachalizator/test_heuristic_eval.mjs
```

Test obejmuje dziewięć pozycji: równowagę, przestrzeń bez przewagi materiału, parę gońców, placówkę skoczka, atak na króla, słabą strukturę, przewagę materiału przy słabej aktywności, pion wolny i inicjatywę przy równym materiale. Sprawdza determinizm, wszystkie kategorie, uzasadnienia, plany, playability i sumę wag faz.
