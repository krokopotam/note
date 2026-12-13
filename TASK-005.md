# TASK-005: Architect — pięć punktów styku na boku (kotwice ¼ i ¾)

**Complexity:** M

## Business Goal & Scope

Na boku elementu widać dziś 3 punkty styku: dwa narożniki (wspólne z sąsiednim
bokiem) i środek. Człowiek chce **5 na każdym boku** — dochodzą dwie kotwice
ćwierciowe: **¼ i ¾ długości boku**. Daje to swobodę rozsuwania równoległych
połączeń przy dużych kontenerach bez sięgania po waypointy.

Umowy nazewnicze (kod + dane, wstecznie zgodne — stare `n/s/e/w/rogi` żyją
dalej):

- `n1`/`n3` — ¼ i ¾ góry (liczone od lewej), `s1`/`s3` — dół od lewej,
  `e1`/`e3` — prawo od góry, `w1`/`w3` — lewo od góry;
- normalna kotwicy ćwierciowej = normalna jej boku (linia wychodzi prostopadle);
- `auto` nie wybiera ćwierci (jak rogu);
- selektor „Bok wyjścia/wejścia" pokazuje wszystkie 17 wartości z polskimi
  etykietami;
- brak migracji — enum tylko się poszerza, dokumenty JSON na serwerze nietknięte.

**In scope:** enum + geometria + porty na płótnie + rekoniekt + inspektor.
| **Out of scope:** przesuwane kotwice ciągłe (t ∈ ℝ), kotwice wewnętrzne,
zmiana `autoSide`/`sideAtPoint`, migracje.

## Allowed Files & Modules

- `shared/manifest.js`
- `frontend/src/apps/architect/geometry.ts`, `geometry.test.ts`
- `frontend/src/apps/architect/Canvas.tsx`, `Canvas.test.tsx`
- `frontend/src/apps/architect/PropertiesPanel.tsx`
- `backend/test/architect.api.test.js`
- `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`, `TASK-005.md`

## Acceptance Criteria

- [ ] **AC-1** — `ARCHITECT_SIDES` = auto + 4 boki + 8 ćwierci + 4 rogi (17);
      zapis diagramu z `to_side:'n1'` przechodzi (200), wartość spoza enuma → 400.
- [ ] **AC-2** — `anchorPoint(...,'n1')` = punkt ¼ górnej krawędzi (z rotacją),
      `sideNormal('n1')` = normalna północy; analogicznie 8 ćwierci.
- [ ] **AC-3** — Router ortogonalny traktuje `e1/w1/e3/w3` jak podejście poziome
      (rury jak dla `e/w`), a `n1/s1/...` jak pionowe.
- [ ] **AC-4** — Węzeł wystawia 16 portów (`data-port-side` = wszystkie 16
      kotwic); rekoniekt upuszczony na kotwicę ¼ zapisuje tę wartość w `to_side`.
- [ ] **AC-5** — Selektory w inspektorze wymieniają ćwierci z etykietami
      („Góra — 1/4 od lewej" …) i zapisują wybór.
- [ ] **AC-6** — Suite backend + frontend i lint (`tsc`) zielone; stare trasy
      (boki/rogi/auto) bez zmian.

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Schema | zapis z ćwiercią | `to_side:'n1'` | 200; `'n7'` → 400 |
| Geometria | kotwice ćwierci | node(0,0,100,60): n1,n3,e1,w3 | (25,0),(75,0),(100,15),(0,45); obrót 180° zgodny |
| Geometria | normalna ćwierci | `sideNormal('e3')` | {1,0} |
| Router | e1 jak e | from_side e1 → cel z boku | rury poziome jak dla 'e' |
| Canvas | 16 portów | zaznaczony węzeł | 16 `data-port-side` |
| Canvas | rekoniekt na ¼ | upuszczenie na (x+¼w, y) celu | `to_side='n1'` |
| Panel | selektor | zaznaczony konektor | opcja „Góra — 1/4 od lewej" → zapis `'n1'` |
| Regresja | stare kotwice | istniejące suite | bez zmian |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | enum + walidacja | `backend/test/architect.api.test.js`: „przyjmuje kotwice ćwierciowe boku i odrzuca nieistniejące” |
| AC-2 | kotwice i normalne ćwierci | `geometry.test.ts`: „kotwice ćwierciowe leżą w 1/4 i 3/4 boku, z rotacją też”, „ćwierć ma normalną swojego boku” |
| AC-3 | klasyfikacja routera | `geometry.test.ts`: „router prowadzi kotwice e/w-ćwierciowe poziomo jak ich bok” |
| AC-4 | 16 portów + rekoniekt na ¼ | `Canvas.test.tsx`: „AC-3/AC-4: węzeł wystawia szesnaście portów…”, „AC-4: rekoniekt na kotwicę 1/4 górnego boku — to_side = n1” |
| AC-5 | selektor z ćwierciami | `ArchitectApp.test.tsx`: „inspektor: selektor boków wskazuje rogi i zapisuje wybór” |
| AC-6 | suite + lint | `npm test`, `npm run lint` |

## Implementation Hints

- `geometry.ts`: `Side` += `'n1'|'n3'|'s1'|'s3'|'e1'|'e3'|'w1'|'w3'`; baza
  `anchorPoint` liczy ułamki; `sideNormal` bierze literę boku (drugi znak
  cyfra ⇒ nie róg); `ANCHOR_SIDES` = 16; w `routeEdge` klasyfikacja
  `horizontalFrom/To` po **pierwszej literze** (`e`/`w`) — ćwierci odziedziczą
  zachowanie boku, rogi zostają jak dziś.
- `Canvas.tsx`: pętla portów na `ANCHOR_SIDES`; promień ćwierci między bokiem
  a rogiem (4/zoom); trafianie rekoniektu liczy najbliższą z 16.
- `PropertiesPanel.tsx`: `sideLabel` += 8 etykiet „— 1/4 od …".
