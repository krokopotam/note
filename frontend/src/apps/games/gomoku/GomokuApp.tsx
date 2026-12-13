import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './GomokuApp.module.css';

/**
 * Gomoku to ten sam pojedynczy plik HTML, który leży w repository
 * (`gomoku.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc statystyki, ustawienia i wznawianie partii przeżywają
 * w `localStorage` — tak jak w Mastermindzie, Slitherlinku, Hashim i Unblock Me.
 */
const ADRES = '/gomoku.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function GomokuApp() {
  const [html, setHtml] = useState<string | null>(null);
  const [blad, setBlad] = useState(false);
  const [proba, setProba] = useState(0);
  const ramka = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let zywe = true;
    setHtml(null);
    setBlad(false);
    fetch(ADRES)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((tekst) => {
        if (zywe) setHtml(tekst);
      })
      .catch(() => {
        if (zywe) setBlad(true);
      });
    return () => {
      zywe = false;
    };
  }, [proba]);

  const ponow = useCallback(() => setProba((p) => p + 1), []);

  const stan: Widok = blad ? 'blad' : html !== null ? 'gra' : 'ladowanie';

  return (
    <div className={styles.okno} data-testid="gomoku" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="gomoku-ramka"
          title="Gomoku — pięć pionków w jednej linii"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="gomoku-ladowanie" role="status">
          mieszam kamienie…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="gomoku-blad">
          <p>Planszy nie da się rozstawić: brak `{ADRES}`.</p>
          <button type="button" data-testid="gomoku-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="gomoku-stopka">
          dotknięcie stawia pionek na przecięciu · strzałki i Enter grają na klawiaturze · Tryb
          i Trudność przełączysz pod planszą
        </p>
      ) : null}
    </div>
  );
}