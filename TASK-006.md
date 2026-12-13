# TASK-006: Architect — położenie tekstu elementu: nad / w środku / pod

**Complexity:** S

## Business Goal & Scope

Człowiek chce wybierać, gdzie leży tekst elementu: **nad** nim, **w środku**
(dziś) albo **pod** nim — jako opcję w inspektorze. Przydatne przy ciasnych
schematach: podpis pod symbolem nie zjada środka figury.

Umowy:

- pole `text_pos?: 'top' | 'center' | 'bottom'` na węźle; **brak pola = 'center'
  = dzisiejszy wygląd** (kontenery i notatki zachowują swą belkę/zagięcie —
  stare dokumenty ani drgną);
- przy `top` blok tekstu kończy się 8 px nad górną krawędzią, przy `bottom`
  zaczyna 8 px pod dolną; poziomo rządzi nadal `align`;
- tekst podlega rotacji razem z węzłem (rysuje się w tej samej grupie);
- rysuje go wspólny `textParts` — ekran, PNG i SVG zawsze tak samo;
- bez migracji (pole opcjonalne, JSON na serwerze nietknięty).

**In scope:** schemat + renderer + inspektor. | **Out of scope:** przenoszenie
edytora tekstowego (textarea nadal pokrywa pudełko), ramka zaznaczenia wokół
tekstu, auto-poszerzanie granic eksportu poza padding.

## Allowed Files & Modules

- `shared/schemas.js`
- `frontend/src/apps/architect/exporters.ts`, `exporters.test.ts`
- `frontend/src/apps/architect/PropertiesPanel.tsx`
- `frontend/src/apps/architect/ArchitectApp.test.tsx`
- `backend/test/architect.api.test.js`
- `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`, `TASK-006.md`

## Acceptance Criteria

^- [x] **AC-1** — Węzeł z `text_pos:'top'|'bottom'` zapisuje się (200), wartość
      spoza listy → 400; dokument bez pola ważki i renders się jak dziś.
^- [x] **AC-2** — `top`: wszystkie linii tekstu mają baseline < `node.y − 8 + fontSize`
      (blok nad elementem); `bottom`: pierwsza baseline > `node.y + h + 8`;
      brak pola = dzisiejsze centrowanie (kontener pod belką, nota pod zagięciem).
^- [x] **AC-3** — Inspektor: selektor „Położenie tekstu” (Nad elementem /
      Na środku / Pod elementem) zapisuje wybór do węzła.
^- [x] **AC-4** — Suite backend + frontend i lint (`tsc`) zielone.

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Schema | zapis i walidacja | `text_pos:'top'`; `'side'` | 200 + utrwalone; 400 |
| Export | blok nad elementem | text_pos top | `y < node.y` dla każdej linii |
| Export | blok pod elementem | text_pos bottom | `y > node.y + h` |
| Regresja | brak pola | node() default | centrowanie jak dziś |
| Panel | selektor | zmiana na „Nad elementem” | `text_pos='top'` w danych |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | enum + walidacja | `backend/test/architect.api.test.js`: „przyjmuje położenie tekstu węzła i odrzuca wartości spoza listy” |
| AC-2 | geometria bloku top/bottom | `exporters.test.ts`: describe „eksport — położenie tekstu (TASK-006)” (4 testy, w tym regresja braku pola) |
| AC-3 | selektor w inspektorze | `ArchitectApp.test.tsx`: „inspektor: położenie tekstu nad/pod elementem zapisuje się w węźle” |
| AC-4 | suite + lint | `npm test`, `npm run lint` |

## Implementation Hints

- `schemas.js`: `text_pos: z.enum(['top', 'center', 'bottom']).optional()` tuż
  za `align` — opcjonalne, więc żaden fixture nie musi się zmieniać.
- `exporters.ts` `textParts`: rozgałęzienie liczące `cursorY`; ikonę i wiele
  linii obsługuje już istniejący `blockHeight`.
- Panel: `<Field label="Położenie tekstu"><select …>` w grupie „Tekst”.
