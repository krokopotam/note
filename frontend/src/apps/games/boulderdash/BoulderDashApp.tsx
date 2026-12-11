import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './BoulderDashApp.module.css';

/**
 * Boulder Dash to ten sam pojedynczy plik HTML, który leży w repository
 * (`boulder-dash.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje
 * w tej samej origin, więc rekord i wyciszenie przeżywają w `localStorage`.
 */
const ADRES = '/boulder-dash.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function BoulderDashApp() {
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
    <div className={styles.okno} data-testid="boulderdash" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="boulderdash-ramka"
          title="Boulder Dash — jaskinia"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="boulderdash-ladowanie" role="status">
          kopię jaskini…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="boulderdash-blad">
          <p>Jaskinia nie chciała przyjść: brak `{ADRES}`.</p>
          <button type="button" data-testid="boulderdash-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="boulderdash-stopka">
          krzyżyk dotykowy lub strzałki / WASD · P pauza · M cisza — jeśli klawisze milczą,
          kliknij w jaskinię
        </p>
      ) : null}
    </div>
  );
}