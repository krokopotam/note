# TASK-002: Architect — przeciąganie końca konektora na inny punkt styku

**Complexity:** M

## Business Goal & Scope

Człowiek rysuje diagram i chce **złapać za koniec istniejącej linii** łączącej dwa
elementy oraz **przeciągnąć go na inny punkt styku** — na drugi bok tego samego
elementu albo na zupełnie inny element. Dziś koniec można przestawić tylko
rozwijanym „Bok wyjścia / Bok wejścia" w inspektorze albo kasować linię i rysować
od nowa; brak manipulacji bezpośredniej.

**In scope:**
- po zaznaczeniu dokładnie jednego konektora: uchwyty (kółka) na **obu** końcach
  linii, umieszczone na realnych końcach trasy (`routeEdge().start` / `.end`);
- przeciągnięcie uchwytu: podgląd przerywanej linii do kursora (jak przy tworzeniu
  połączenia), podświetlenie kandydata i jego portów;
- upuszczenie **na ciele innego elementu** → ten koniec podczepia się do elementu
  z bokiem `auto`; upuszczenie **dokładnie na kółku portu** → bok = ten port
  (`n`/`s`/`e`/`w`);
- upuszczenie **na tym samym elemencie** co dotąd → zmienia tylko bok tego końca;
- upuszczenie w nieprawidłowym miejscu = **anulowanie bez zmiany danych** (patrz
  AC-5);
- rekoniekt przez `commit` → historia + autosave jak każda zmiana (jeden Ctrl+Z
  przywraca stan poprzedni); przy rekoniekcie czyszczone `waypoints` tego konektora;
- tryb read-only: żadnych uchwytów ani gestu.

**Out of scope:**
- **wolne końce** (odczepienie linii w powietrze) — wymaga zmiany modelu
  (`from`/`to` to id elementów) i eksportów;
- edycja punktów trasy (waypointów) w połowie linii;
- przekręcanie kierunku strzałki gestem (już jest w menu kontekstowym);
- rekoniekt wielu konektorów naraz;
- jakiekolwiek zmiany backendu, schematu, eksportów, `geometry.ts`, `EdgeView.tsx`.

## Allowed Files & Modules

- Moduły: `frontend/apps/architect` (canvas + model).
- Pliki (strictly enforced):
  - `frontend/src/apps/architect/model.ts` — nowa operacja `reconnectEdge`
  - `frontend/src/apps/architect/model.test.ts`
  - `frontend/src/apps/architect/Canvas.tsx` — stan gestu, uchwyty, podgląd, porty
  - `frontend/src/apps/architect/Canvas.test.tsx` (nowy) — test interakcji
  - `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md` — dokumentacja

## Acceptance Criteria

- [x] **AC-1** — Po zaznaczeniu jednego konektora renderują się dwa uchwyty końców
      (rozpoznawalne, np. `data-edge-end="from"` / `"to"`), pojedynczo przy
      zaznaczeniu zbiorczym i przy zaznaczonym węźle — nie ma ich w trybie read-only.
- [x] **AC-2** — Przeciągnięcie uchwytu `to` na ciało innego elementu ustawia
      `edge.to = <ten element>` i `to_side = 'auto'`; `from`, `from_side` i reszta
      pól bez zmian. Analogicznie uchwyt `from` (zmienia `from`/`from_side`).
      Kierunek strzałki się nie odwraca.
- [x] **AC-3** — Upuszczenie na kółko portu elementu ustawia bok tego końca na port
      (`n`/`s`/`e`/`w`) zamiast `auto`.
- [x] **AC-4** — Upuszczenie na tym samym elemencie, do którego koniec już należy,
      zmienia wyłącznie bok tego końca (na port albo `auto`); `from`/`to` bez zmian.
- [x] **AC-5** — Upuszczenie w tle, na elemencie, który stworzyłby pętlę self
      (uchwyt `to` na `edge.from` i odwrotnie), na ukrytym elemencie albo na
      elemencie z innej warstwy — żadnej zmiany w danych, żaden wpis w historii
      (Ctrl+Z po anulowanym geście cofa zmianę sprzed gestu, nie „pustkę").
- [x] **AC-6** — Udany rekoniekt kasuje `waypoints` reconnectowanego konektora i
      przechodzi przez `commit` (saveState → `dirty`, autosave jak każda zmiana);
      Ctrl+Z przywraca poprzednie `from`/`to`/boki wraz z waypointami.
- [x] **AC-7** — Pełny zestaw testów frontendu zielony (`npm test --workspace
      frontend`), `npm run lint --workspace frontend` czysty.

## Risks & Dependencies

- **Chwytliwość portów w trakcie gestu** — porty rysowane są warstwą wyżej niż
  węzły; during reconnect drag porty kandydata muszą być aktywne (wzór: istniejący
  stan `portHover` i gałąź `connect?.fromId` w renderze portów).
- **Rotacja węzłów** — `anchorPoint` zwraca wyrotowane kotwice (uchwyty trafią w
  koniec linii), ale `sideAtPoint` rotacji nie uwzględnia; akceptujemy to samo
  przybliżenie co marquee/upuszczanie z biblioteki.
- **Skala zoomu** — promień uchwytu i grubości liczyć przez `/ viewport.zoom`, jak
  istniejące uchwyty rozmiaru.
- **Zdarzenia dotyku na tle a `clearSelection`** — pointerdown w tle kasuje
  zaznaczenie; gest reconnecta zaczyna się `stopPropagation` na uchwycie (wzór:
  `beginResize`).

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Model | rekoniekt `to` na inny element | `reconnectEdge(data, e, 'to', nodeB, 'auto')` | `to=nodeB`, `to_side='auto'`, `from` bez zmian, `waypoints=[]` |
| Model | rekoniekt `from` na port | `reconnectEdge(data, e, 'from', nodeC, 'n')` | `from=nodeC`, `from_side='n'` |
| Model | próba pętli self | `to` na `edge.from` | dane zwrócone bez zmian (tożsamy referencyjnie lub równa struktura) |
| Model | niebyłe id | `edgeId`/`nodeId` nieistniejące | dane bez zmian |
| Model | ten sam element, nowy bok | `reconnectEdge(data, e, 'to', edge.to, 'w')` | tylko `to_side='w'`, `waypoints=[]` |
| Canvas | happy path gestem | pointerdown na uchwycie `to`, ruch na węzeł B, pointerup | `to=B`, `to_side='auto'`, saveState `dirty` |
| Canvas | upuszczenie w tło | gest zaczniony, pointerup w pustym polu | dane identyczne (brak commitu) |
| Canvas | read-only | próba gestu przy `role: 'read'` | uchwytów nie ma, dane bez zmian |
| Canvas | historia | udany rekoniekt → `undo()` | poprzednie `to`/`to_side`/`waypoints` wracają |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | uchwyty tylko dla 1 konektora, nie w read-only | `Canvas.test.tsx`: „AC-1: jedno zaznaczenie konektora daje dwa uchwyty…”, „AC-1/AC-5: w read-only gest nie ma czym zacząć…” |
| AC-2 | przeklejenie końca na inny element (auto) | `Canvas.test.tsx`: „AC-2: grot przeciągnięty na ciało innego elementu…”; `model.test.ts`: „rekoniekt grotu na inny element…”, „rekoniekt ogona na port…” |
| AC-3 | upuszczenie na porcie → bok portu | `Canvas.test.tsx`: „AC-3: upuszczenie na kółku portu ustawia bok tego portu” |
| AC-4 | ten sam element → tylko bok | `Canvas.test.tsx`: „AC-4: upuszczenie na tym samym elemencie zmienia tylko bok”; `model.test.ts`: „rekoniekt na ten sam element zmienia tylko bok” |
| AC-5 | tło / self-loop / ukryty → anuluj bez zmian | `Canvas.test.tsx`: „AC-5: tło, pętla self i ukryty element anulują gest…”, „AC-1/AC-5: w read-only…”; `model.test.ts`: „rekoniekt odrzuca pętlę self i niebyłe id…” |
| AC-6 | waypointy skasowane, commit + undo | `Canvas.test.tsx`: „AC-6: udany rekoniekt kasuje waypointy, a cofnięcie przywraca poprzedni stan”; `model.test.ts`: „rekoniekt grotu na inny element… (waypoints=[])” |
| AC-7 | suite + lint zielone | `npm test --workspace frontend`, `npm run lint --workspace frontend` |

## Implementation Hints

- Files to modify: patrz Allowed Files; **nie ruszać** `geometry.ts`,
  `EdgeView.tsx`, `exporters.ts` — wszystko potrzebne już tam jest.
- Model: `reconnectEdge(data, edgeId, end: 'from' | 'to', nodeId, side: Side | 'auto'):
  ArchitectDiagramData` — czysta operacja; walidacja w środku (brak edge/node,
  kolizja z drugim końcem → zwróć `data` bez zmian); ustaw `from`/`to` +
  `from_side`/`to_side` tego końca i `waypoints: []`.
- Canvas: rozszerzyć `DragState` o
  `{ kind: 'reconnect'; edgeId: string; end: 'from' | 'to'; currentX; currentY; targetId: string | null; targetSide: Side | 'auto' | null }`;
  pozycje uchwytów z `routeEdge(edge, from, to)` (start/end), promienie `/zoom`;
  w trakcie gestu renderować porty kandydata i podgląd `line` jak gałąź `connect`
  (zielony `#1f7a33` przy trafieniu); trafienie: port (po `data-port-node`/bok z
  geometrii) → `side`, w innym razie `pointInNode` → `'auto'`;
  `pointerup`: walidacja (kandydat widoczny, widoczna warstwa, nie drugi koniec)
  → `commit(reconnectEdge(...))`, inaczej cisza.
- Testy Canvas: `fireEvent.pointerDown/Move/Up` na uchwycie (wzór podejścia:
  usunięty `repro-focus.test.tsx` / `ArchitectApp.test.tsx` — store realny,
  `architectApi` mockiem, asercje na `useArchitect.getState().data`).
