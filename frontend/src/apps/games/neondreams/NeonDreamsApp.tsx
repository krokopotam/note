import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './NeonDreamsApp.module.css';

/**
 * Neon Dreams to ten sam pojedynczy plik HTML, który leży w repozytorium
 * (`neon-dreams.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcięłoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc rekord stołu i wyciszenie przeżywają w `localStorage`.
 */
const ADRES = '/neon-dreams.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function NeonDreamsApp() {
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
    <div className={styles.okno} data-testid="neondreams" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="neondreams-ramka"
          title="Neon Dreams — pinball"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="neondreams-ladowanie" role="status">
          rozpalam neon…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="neondreams-blad">
          <p>Stół nie chciał się zapalić: brak `{ADRES}`.</p>
          <button type="button" data-testid="neondreams-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="neondreams-stopka">
          ←/A lub LShift i →/D lub RShift flippery · przytrzymaj SPACE, żeby wystrzelić · R restart · M dźwięk
        </p>
      ) : null}
    </div>
  );
}
