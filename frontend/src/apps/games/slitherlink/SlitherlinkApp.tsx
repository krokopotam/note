import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './SlitherlinkApp.module.css';

/**
 * Slitherlink to ten sam pojedynczy plik HTML, który leży w repository
 * (`slitherlink.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc partia, rekordy i wyciszenie przeżywają w
 * `localStorage` — tak jak w Hashim, Pipe Manii i Graveyard.
 */
const ADRES = '/slitherlink.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function SlitherlinkApp() {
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
    <div className={styles.okno} data-testid="slitherlink" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="slitherlink-ramka"
          title="Slitherlink — jedna zamknięta pętla"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="slitherlink-ladowanie" role="status">
          składam pętlę…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="slitherlink-blad">
          <p>Pętli nie da się narysować: brak `{ADRES}`.</p>
          <button type="button" data-testid="slitherlink-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="slitherlink-stopka">
          tapnij krawędź: pusta → linia → krzyżyk · przeciągnij palcem, żeby rysować dalej · liczba w
          polu mówi, ile jego krawędzi jest w pętli
        </p>
      ) : null}
    </div>
  );
}