import { useWindows } from './windowStore';
import { usePhone } from './viewport';

/**
 * Czy górny pasek (nazwa konta, „Wyloguj", zegar) ma być na ekranie.
 *
 * Na pulpicie jest potrzebny: to jedyne miejsce, gdzie widać czyj ten ekran i da
 * się z niego wyjść. W aplikacji — nie: okno ma własny pasek z powrotem i
 * zamknięciem, a 40 px górnej belki to 40 px mniej na dokument czy listę wiadomości
 * na ekranie, który ma tego miejsca najmniej.
 *
 * „W aplikacji" znaczy tyle co `focusedKey !== null`: po powrocie do pulpitu
 * (`goHome`) żadne okno nie trzyma ekranu i pasek wraca razem z „Wyloguj".
 *
 * `WindowFrame` pyta o tę samą odpowiedź, żeby jego arkusz mógł rozciągnąć się na
 * pas odzyskany po pasku — jedno prawo, dwóch czytających.
 */
export function useTopBarShown(): boolean {
  const phone = usePhone();
  const inApp = useWindows((state) => state.focusedKey !== null);
  return !phone || !inApp;
}
