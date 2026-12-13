# TASK-003: Architect — przyczeplanie konektorów do rogów elementów

**Complexity:** M

## Business Goal & Scope

TASK-002 dał uchwyty końców konektora i punkty styku na bokach (`n/s/e/w`).
Człowiek chce **analogicznie doczepiać końce do rogów** elementów — grot albo ogon
może wskazywać róg (`nw/ne/se/sw`), co daje czytelniejsze rozgałęzienia przy
gęstych diagramach. Decyzje (przyjęte przez zamawiającego trybem „leć z
rekomendacjami"):

1. rogi stają się pełnymi kotwicami: rekoniekt (TASK-002), tworzenie nowego
   połączenia (narzędzie łączenia) i wybór w inspektorze;
2. `auto` nigdy nie wybiera rogu — trasa automatyczna zostaje przy czterech bokach;
3. przy upuszczeniu wygrywa **najbliższa** kotwica w zasięgu (bok vs róg wg
   rzeczywistej odległości, nie kolejność wyliczenia);
4. selekty „Bok wyjścia / Bok wejścia" dostają cztery rogi z polskimi etykietami;
5. bez migracji: `from_side`/`to_side` to enum w schemacie współdzielonym —
   poszerzenie jest wstecznie zgodne, dane na serwerze zostają nietknięte.

**In scope:** enum `ARCHITECT_SIDES` + kotwice w geometrii, porty narożne na
płótnie (mniejsze kółka), trafianie najbliższej kotwicy w geście rekoniektu,
etykiety w inspektorze. | **Out of scope:** wolne końce, edycja waypointów,
zmiana `autoSide`/trasowania, jakakolwiek migracja bazy, kotwice dowolne (poza
8 stałymi).

## Allowed Files & Modules

- Moduły: `shared` (manifest), `frontend/apps/architect`.
- Pliki (strictly enforced):
  - `shared/manifest.js`
  - `backend/test/architect.api.test.js` (walidacja enuma przy zapisie)
  - `frontend/src/apps/architect/geometry.ts`, `frontend/src/apps/architect/geometry.test.ts`
  - `frontend/src/apps/architect/Canvas.tsx`, `frontend/src/apps/architect/Canvas.test.tsx`
  - `frontend/src/apps/architect/PropertiesPanel.tsx`
  - `frontend/src/apps/architect/ArchitectApp.test.tsx` (jeden przypadek selektora)
  - `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`

## Acceptance Criteria

^- [x] **AC-1** — `ARCHITECT_SIDES` = `auto,n,s,e,w,nw,ne,se,sw`; diagram z
      `to_side: 'se'` przechodzi walidację zapisu, a stary (`'e'`) nadal przechodzi.
^- [x] **AC-2** — `anchorPoint` zwraca punkty rogów (z rotacją węzła), a
      `sideNormal` dla rogów zwraca znormalizowaną przekątną (długość 1).
^- [x] **AC-3** — Na portach węzła obok czterech kółek boków pojawiają się cztery
      mniejsze kółka rogów (`data-port-side="nw|ne|se|sw"`); łapanie portu rogu
      tworzy połączenie z `from_side`/`to_side` = ten róg.
^- [x] **AC-4** — Rekoniekt: upuszczenie końca przy rogu (w zasięguchwytu) ustawia
      bok na ten róg; przy najbliższej kotwicy-mieszanej (róg bliżej niż bok)
      wygrywa róg i odwrotnie.
^- [x] **AC-5** — Selekty „Początek/Koniec trasy styku" w inspektorze konektora
      wymieniają 9 opcji w tym rogi po polsku (np. „Róg prawy dolny"); wybór
      zapisuje się w `to_side`.
^- [x] **AC-6** — `auto` pozostaje: `autoSide` nie zwraca rogów, diagram
      załadowany z `auto` renderuje się identycznie jak przed zmianą.
^- [x] **AC-7** — Suite frontendu + backendu i lint (`tsc`) zielone.

## Risks & Dependencies

- **Współdzielony enum** — walidacja zapisu diagramu liczy na `shared/schemas.js`;
  deploy musi znieść manifest i frontend razem (tak robi `push.sh`), inaczej
  okno zapisze róg, a stary backend odrzuci 400.
- **Tłok portów** — przy małych węzłach 8 kółek może nachodzić na siebie;
  rogi mniejszym promieniem, a przy trafieniu i tak liczy się najbliższa kotwica.
- **`sideAtPoint`** (marquee/upuszczanie z biblioteki) zostaje przy 4 bokach —
  nie jest osią kotwiczenia; poza scope celowo.

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Schema | zapis z rogiem | edge `to_side:'se'` | ok; `to_side:'e'` (stare) też ok |
| Geometria | kotwica rogu | `anchorPoint(node 0,0,100,60, obrót 0,'se')` | `{x:100,y:60}`; z obrotem 180° → `{x:0,y:0}` |
| Geometria | normalna rogu | `sideNormal('nw')` | `{x:-√2/2,y:-√2/2}`, długość 1 |
| Canvas | rekoniekt na róg | upuszczenie przy rogu `se` celu | `to_side='se'` |
| Canvas | róg wygrywa z bokiem | punkt bliższy rogu niż bokowi | `to_side='ne'` (np.), nie 'n'/'e' |
| Canvas | porty narożne widoczne | zaznaczony węzeł | 4× bok + 4× róg `data-port-side` |
| Panel | selektor z rogami | zaznaczony konektor | opcje „Róg …” w selectach, wybór → zapis |
| Edge | auto nietknięte | diagram 'auto' | render/trasa bez zmian (autoSide nie zwraca rogów) |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | enum + walidacja zapisu z rogiem | `backend/test/architect.api.test.js`: „przyjmuje kotwice rogów, stare boki i odrzuca wartości spoza listy” |
| AC-2 | kotwica i normalna rogu | `geometry.test.ts`: „liczy rogi prostokąta, a normalna przekątnej ma długość 1” |
| AC-3 | porty narożne + tworzenie z rogiem | `Canvas.test.tsx`: „AC-3: węzeł wystawia osiem portów, a złapanie rogu startuje połączenie z tym rogiem” |
| AC-4 | rekoniekt na róg, najbliższa kotwica | `Canvas.test.tsx`: „AC-4: rekoniekt wpuszczony w głąb ciała bliżej rogu — to_side = róg” |
| AC-5 | selektor z polskimi rogami | `ArchitectApp.test.tsx`: „inspektor: selektor boków wskazuje rogi i zapisuje wybór” |
| AC-6 | auto bez zmian | `geometry.test.ts`: „autoSide wybiera bok patrzący na sąsiada i nigdy nie wybiera rogu” |
| AC-7 | suite + lint | `npm test`, `npm run lint` |

## Implementation Hints

- `shared/manifest.js`: poszerzyć `ARCHITECT_SIDES`; `shared/schemas.js` niech
  patrzy na ten sam enum (już patrzy — zero zmian tam).
- `geometry.ts`: rozszerzyć `type Side` o rogi; `anchorPoint`/`sideNormal` —
  baza 8 kotwic; wyeksportować `ANCHOR_SIDES: Side[]` (bez `auto`); `autoSide`
  i `pickSide` bez zmian (cztery boki).
- `Canvas.tsx`: pętla portów (`data-port-node`) na `ANCHOR_SIDES`, rogi `r=4/zoom`
  (boki `5/zoom`); w geście rekoniektu zamiast `find` po 4 bokach — minimum
  odległości po 8 kotwicach w tolerancji `11/zoom` (najbliższa wygrywa).
- `PropertiesPanel.tsx`: `sideLabel` dopisuje „Róg lewy górny / prawy górny /
  prawy dolny / lewy dolny"; select bierze `ARCHITECT_SIDES` — samo się poszerzy.
- Testy istniejące (geometry/Canvas/Architect) nie mogą puścić wstecz — rogi tylko
  przybywają.
