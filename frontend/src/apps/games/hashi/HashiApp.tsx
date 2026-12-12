import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './HashiApp.module.css';

/**
 * Hashi to ten sam pojedynczy plik HTML, który leży w repository
 * (`hashi.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada go do
 * `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc postępy, gwiazdki i wyciszenie przeżywają w
 * `localStorage` — tak jak w Graveyard, Boulder Dash i Pipe Manii.
 */
const ADRES = '/hashi.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function HashiApp() {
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
    <div className={styles.okno} data-testid="hashi" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="hashi-ramka"
          title="Hashi — mosty między wyspami"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="hashi-ladowanie" role="status">
          liczę mosty…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="hashi-blad">
          <p>Mosty nie chcą nadpłynąć: brak `{ADRES}`.</p>
          <button type="button" data-testid="hashi-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="hashi-stopka">
          tapnij wyspę i drugą w tej samej linii · tap w most dokłada drugi, trzeci zabiera · długie
          przytrzymanie burzy cały most · szczypnięcie powiększa planszę
        </p>
      ) : null}
    </div>
  );
}
