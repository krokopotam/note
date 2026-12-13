# TASK-007: Architect — wybór motywu z górnego paska (4 motywy)

**Complexity:** M

## Business Goal & Scope

Dziś „motyw jasny" rozjaśnia tylko płótno — panele, paski i dialogi zostają
ciemne (kolory trzymane na sztywno w ośmiu plikach CSS). Człowiek chce
**prawdziwego wyboru motywu**: przycisk wśród górnych ikonek (prostokąt
przekreślony po przekątnej, na pół czarno-biały), a w nim **więcej motywów**:
**Ciemny** (dziisiejszy, domyślny), **Jasny**, **Sepia** (ciepły papier) i
**Blueszkic** (granat inżynierski).

Umowy:

- motyw to preferencja jednej osoby: localStorage `note-architect-theme`
  (klucz bez zmian; stare wartości `dark`/`light` ważne, śmieci → `dark`);
- paleta przez tokeny CSS `--a-*` definiowane na korzeniu apki per
  `data-theme`; moduły CSS tylko czytają `var()` — ekran, panele, dialogi,
  katalog i minimapa idą razem;
- płótno (`--a-canvas`) i siatka (`--a-grid`) mają własne tokeny (lekko
  odróżnione od tła apki);
- eksport (PNG/SVG/druk) **nadal białe tło** — wydruk ma być wydrukiem;
- barwy sygnalne (sukces/strzeżenie/błąd, akcent) mają wariant per motyw;
  ciemne „chipy" banerów i plakietek zostają wspólne dla wszystkich motywów;
- węzły i konektory mają kolory z danych użytkownika — motyw ich nie rusza.

**In scope:** tokeny CSS + 4 motywy + menu w topBar + selektor w Ustawieniach.
| **Out of scope:** motyw eksportu, motyw workspaces/gier, synchronizacja
preferencji między kontami, edytor własnej palety.

## Allowed Files & Modules

- `frontend/src/apps/architect/theme.ts` (nowy)
- `frontend/src/apps/architect/architectStore.ts`
- `frontend/src/apps/architect/ArchitectApp.tsx`
- `frontend/src/apps/architect/SettingsDialog.tsx`
- `frontend/src/apps/architect/*.module.css`
- `frontend/src/apps/architect/architectStore.test.ts`, `ArchitectApp.test.tsx`
- `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`, `TASK-007.md`

## Acceptance Criteria

^- [x] **AC-1** — W topBar jest przycisk „Motyw" (ikona: prostokąt przecięty po
      przekątnej, połowy czarno-białe); kliknięcie otwiera menu z 4 pozycjami,
      klik poza menu / Escape zamyka.
^- [x] **AC-2** — Wybór motywu: `data-theme` korzenia = wybrany id, motyw w
      localStorage, a tokeny CSS dają spójną paletę w panelach i na płótnie
      (żaden moduł CSS nie trzyma już koloru surface/text).
^- [x] **AC-3** — `readStoredTheme`: 'light'/'dark'/'sepia'/'blueprint' → one;
      wartość śmieciowa lub brak localStorage → 'dark'.
^- [x] **AC-4** — Selektor „Motyw" w Ustawieniach pokazuje te same 4 pozycje i
      zapisuje wybór (spójny z przyciskiem w pasku).
^- [x] **AC-5** — Eksport bez zmian (białe tło); suite backend + frontend i lint
      (`tsc`) zielone.

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| Store | odcyt klucza | 'sepia' / 'light' / 'zle' / rzut awaria | sepia / light / dark / dark |
| Store | zapis | setTheme('blueprint') | localStorage + stan |
| App | menu motywu | klik przycisku → «Sepia» | data-theme='sepia', pozycje widoczne |
| App | zamykanie | Escape | menu znika |
| Regresja | eksport | buildSvg | background '#ffffff' |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | przycisk + menu | `ArchitectApp.test.tsx`: „przycisk motywu w górnym pasku: menu z czterema paletami i przełączenie” |
| AC-2 | data-theme + zapis | `architectStore.test.ts`: „setTheme zapisuje motyw w stanie i w localStorage” + `var()` we wszystkich modułach (`grep -L 'var(--a-' *.module.css` pusty) |
| AC-3 | odporność odczytu | `architectStore.test.ts`: „readStoredTheme przyjmuje znane wartości, śmieci i brak klucza kierują na ciemny” |
| AC-4 | selektor w Ustawieniach | ten sam `ARCHITECT_THEMES` karmi menu i selektor (`SettingsDialog.tsx`) |
| AC-5 | suite + lint | `npm test`, `npm run lint` |

## Implementation Hints

- `theme.ts`: lista `ARCHITECT_THEMES` + `readStoredTheme`/`storeTheme`
  (THEME_KEY przenosi się tutaj); store tylko trzyma `theme: ArchitectTheme`.
- Tokeny na `.app` (dark) + `.app[data-theme='x']`;Canvas.module.css gubi swoje
  reguły `[data-theme='light']` (token załatwia); diacritics w hex-ach sedować
  małymi literami — pliki są konsekwentnie lowercase.
- Mapowanie: surface #131a26, panel #151d2b, raised #1b2536/#182130/#16202e,
  hover #22304a/#1d2839, sunken #0d131d, border #2c3a52, soft #232f44/#1c2637,
  text #e8eefb, text-2 #c9d6ea/#dce6f5/#d5deed/#c2cfe2/#b9c7dd,
  text-3 #9fb0cc/#93a3bd, text-4 #8fa0ba/#7787a0/#66788f,
  text-5 #6d84a8/#5d6e88, link #9fc1ff, accent #2f6fed,
  ok #6fbf8b, warn #f2b544, danger #e08a8a/#d99, tint #1b2c4a.
