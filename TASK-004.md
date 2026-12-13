# TASK-004: Architect — słupek nad portem przy poziomym podejściu (degeneracja routingu)

**Complexity:** S

## Business Goal & Scope

Zgłoszenie z produkcji (zrzut): konektor ortogonalny wpięty w północny port
kontenera, którego źródło leży **na tej samej wysokości co kotwica**, wystawia
14-pikselowy kikut ponad port. Przyczyna: róg łokcia `(s1.x, s0.y)` pokrywa się
z `end`, a ogon `s1 → end` rysuje kreskę tam i z powrotem po tych samych
pikselach. **In scope:** naprawa degeneracji w `routeEdge` (+ przypadek
lustrzany). | **Out of scope:** skręty przy kotwicach-narożach ( celowe),
style curve/straight, waypointy.

## Allowed Files & Modules

- `frontend/src/apps/architect/geometry.ts`, `frontend/src/apps/architect/geometry.test.ts`
- `.agents/state/CHANGELOG.md`

## Acceptance Criteria

- [x] **AC-1** — Poziome podejście (`from_side e/w`, `to_side n/s`) przy
      `|s0.y − end.y| < 1`: trasa to `[start, s0, end]` — bez `s1`, bez kikuta.
- [x] **AC-2** — Lustrzany wypadek (`from_side n/s`, `to_side e/w`,
      `|s0.x − end.x| < 1`): trasa pionowa `[start, s0, end]`.
- [x] **AC-3** — Przypadki nie zdegenerowane nie zmieniają trasy (istniejące
      testy geometrii i eksporterów bez zmian).

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Edge | kikut z produkcji | e→n, źródło w linii kotwicy | 3 punkty, prosto w port |
| Edge | wypadek lustrzany | s→e, wspólna oś X | 3 punkty, prosto w port |
| Regresja | reszta rutera | istniejący zestaw | bez zmian |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | e→n bez kikuta | `geometry.test.ts`: „poziome podejście na wysokości kotwicy północnej — słupek nie wystaje nad port” |
| AC-2 | s→e bez kikuta | `geometry.test.ts`: „lustrzany wypadek: kotwica południowa źródła w osi X z kotwicą wschodnią celu” |
| AC-3 | brak zmian nie-zdegenerowanych | `geometry.test.ts` + `exporters.test.ts` (całe suite) |

## Implementation Hints

- Mieszane gałęzie routingu ortogonalnego: pomijać róg+i `s1`, gdy łokieć
  spada na `end` (próg 1 px na dryf zmiennoprzecinkowy).
