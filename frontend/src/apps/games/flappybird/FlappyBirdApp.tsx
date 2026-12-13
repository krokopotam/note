import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './FlappyBirdApp.module.css';

/**
 * Flappy Bird to ten sam pojedynczy plik HTML, który leży w repository
 * (`flappy-bird.html`) i otwiera się z dysku bez reszty pulpitu. Build dokłada
 * go do `frontend/dist`, więc backend oddaje go pod własnym adresem.
 *
 * Ramka dostaje `srcDoc`, a nie `src`: współdzielona konfiguracja nginx-a
 * dokłada `X-Frame-Options: DENY`, co odcinałoby osadzenie nawet tego samego
 * źródła. Pobrany tekst osadza się bez pośrednictwa nagłówka, a ramka zostaje w
 * tej samej origin, więc rekord, statystyki i ustawienia dźwięku przeżywają w
 * `localStorage` — tak jak w Mastermindzie, Slitherlinku, Hashim i Unblock Me.
 */
const ADRES = '/flappy-bird.html';

type Widok = 'ladowanie' | 'gra' | 'blad';

export function FlappyBirdApp() {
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
    <div className={styles.okno} data-testid="flappybird" data-stan={stan}>
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="flappybird-ramka"
          title="Flappy Bird — przelatywać przez szczeliny"
          allow="autoplay"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}

      {stan === 'ladowanie' ? (
        <div className={styles.status} data-testid="flappybird-ladowanie" role="status">
          rozpytam ptaka…
        </div>
      ) : null}

      {stan === 'blad' ? (
        <div className={styles.status} data-testid="flappybird-blad">
          <p>Planszy nie da się rozpalić: brak `{ADRES}`.</p>
          <button type="button" data-testid="flappybird-ponow" onClick={ponow}>
            Spróbuj jeszcze raz
          </button>
        </div>
      ) : null}

      {stan === 'gra' ? (
        <p className={styles.stopka} data-testid="flappybird-stopka">
          jedno dotknięcie = jeden skok · spacja lub ↑ działają też na komputerze · ⏸ pauzuje, a
          przełączenie karty zatrzymuje grę samo
        </p>
      ) : null}
    </div>
  );
}