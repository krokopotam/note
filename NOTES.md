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
