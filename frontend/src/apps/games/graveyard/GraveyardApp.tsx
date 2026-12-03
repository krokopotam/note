import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './GraveyardApp.module.css';

/**
 * Graveyard to ten sam pojedynczy plik HTML, który leży w repository
 * (`graveyard-pinball.html`) i otwiera się z dysku bez reszty pulpitu. Build
 * dokłada go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`. Współdzielona konfiguracja nginx-a na
 * serwerze dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego
 * samego źródła; pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka
 * dalej jest w tej samej origin, więc rekord stołu przeżywa w `localStorage`.
 */
const ADRES = '/graveyard-pinball.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function GraveyardApp() {
  const [html, setHtml] = useState<string | null>(null);
  const [blad, setBlad] = useState(false);
  const [próba, setPróba] = useState(0);
  const ramka = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let żywe = true;
    setHtml(null);
    setBlad(false);
    fetch(ADRES)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((tekst) => {
        if (żywe) setHtml(tekst);
      })
      .catch(() => {
        if (żywe) setBlad(true);
      });
    return () => {
      żywe = false;
    };
  }, [próba]);

  const ponów = useCallback(() => setPróba((p) => p + 1), []);

  const stan: Widok = blad ? 'blad' : html !== null ? 'gra' : 'ladowanie';

  return (
    <div className={styles.okno} data-testid="graveyard" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="graveyard-ramka"
          title="Graveyard — pinball"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="graveyard-ladowanie" role="status">
          składam stół…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="graveyard-blad">
          <p>Stół nie chciał przyjść: brak `{ADRES}`.</p>
          <button type="button" data-testid="graveyard-ponów" onClick={ponów}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="graveyard-stopka">
          LShift / RShift flippery · spacja wyrzutnia · ↑ przechył · P pauza · M cisza — jeśli
          klawisze milczą, kliknij w stół
        </p>
      ) : null}
    </div>
  );
}
