/**
 * Motywy Architecta: preferencja jednej osoby (localStorage), nie dane
 * diagramu. Palety mieszkają w CSS jako tokeny `--a-*` na korzeniu apki
 * (`data-theme`), tutaj tylko lista do menu i odporny odczyt/zapis klucza.
 */
export type ArchitectTheme = 'dark' | 'light' | 'sepia' | 'blueprint';

export const ARCHITECT_THEMES: { id: ArchitectTheme; name: string }[] = [
  { id: 'dark', name: 'Ciemny' },
  { id: 'light', name: 'Jasny' },
  { id: 'sepia', name: 'Sepia' },
  { id: 'blueprint', name: 'Blueszkic' },
];

export const THEME_KEY = 'note-architect-theme';

const isTheme = (value: string | null): value is ArchitectTheme =>
  ARCHITECT_THEMES.some((theme) => theme.id === value);

/** Stare wartości ('dark'/'light') są ważne; śmieci i brak klucza → 'dark'. */
export function readStoredTheme(): ArchitectTheme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return isTheme(stored) ? stored : 'dark';
  } catch {
    // Prywatny tryb / testy bez localStorage: motyw domyślny, bez dramatu.
    return 'dark';
  }
}

export function storeTheme(theme: ArchitectTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Brak miejsca to nie powód, by nie zmienić motywu tu i teraz.
  }
}
