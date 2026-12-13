import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './MastermindApp.module.css';

/**
 * Mastermind to ten sam pojedynczy plik HTML, który leży w repository
 * (`mastermind.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc partia, statystyki i preferencje przeżywają w
 * `localStorage` — tak jak w Hashim, Slitherlinku, Pipe Manii i Graveyard.
 */
const ADRES = '/mastermind.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function MastermindApp() {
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
    <div className={styles.okno} data-testid="mastermind" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="mastermind-ramka"
          title="Mastermind — odgadnij tajny kod"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="mastermind-ladowanie" role="status">
          odszyfrowuję kod…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="mastermind-blad">
          <p>Kodu nie da się odszyfrować: brak `{ADRES}`.</p>
          <button type="button" data-testid="mastermind-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="mastermind-stopka">
          tapnij kolor i pole, żeby ułożyć propozycję · czarny znacznik = kolor na swoim miejscu w kodzie,
          biały = dobry kolor na złym miejscu · długie przytrzymanie pola czyści je
        </p>
      ) : null}
    </div>
  );
}
