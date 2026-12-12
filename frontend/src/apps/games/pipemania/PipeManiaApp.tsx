import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './PipeManiaApp.module.css';

/**
 * Pipe Mania to ten sam pojedynczy plik HTML, który leży w repository
 * (`pipe-mania.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje
 * w tej samej origin, więc postępy i wyciszenie przeżywają w `localStorage`.
 */
const ADRES = '/pipe-mania.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function PipeManiaApp() {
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
    <div className={styles.okno} data-testid="pipemania" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="pipemania-ramka"
          title="Pipe Mania — układanie rur"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="pipemania-ladowanie" role="status">
          skręcam rury…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="pipemania-blad">
          <p>Rury nie chciały przyjść: brak `{ADRES}`.</p>
          <button type="button" data-testid="pipemania-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="pipemania-stopka">
          dotknij rury w tacce i pola na planszy · OBRÓĆ / R obraca · długie przytrzymanie lub prawy
          przycisk usuwa rurę
        </p>
      ) : null}
    </div>
  );
}