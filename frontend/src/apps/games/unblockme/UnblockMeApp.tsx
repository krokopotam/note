import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './UnblockMeApp.module.css';

/**
 * Unblock Me to ten sam pojedynczy plik HTML, który leży w repository
 * (`unblock-me.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc partia, statystyki i preferencje przeżywają w
 * `localStorage` — tak jak w Mastermindzie, Slitherlinku, Hashim i Pipe Manii.
 */
const ADRES = '/unblock-me.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function UnblockMeApp() {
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
    <div className={styles.okno} data-testid="unblockme" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="unblockme-ramka"
          title="Unblock Me — uwolnij czerwony klocek"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="unblockme-ladowanie" role="status">
          układam planszę…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="unblockme-blad">
          <p>Planszy nie da się ułożyć: brak `{ADRES}`.</p>
          <button type="button" data-testid="unblockme-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="unblockme-stopka">
          przeciągnij klocek wzdłuż jego osi · uwolnij czerwony przez wyjście po prawej · jedno
          pociągnięcie = jeden ruch, niezależnie od liczby pól
        </p>
      ) : null}
    </div>
  );
}