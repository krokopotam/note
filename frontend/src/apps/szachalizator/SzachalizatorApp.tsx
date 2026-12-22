import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './SzachalizatorApp.module.css';

const ADRES = '/szachalizator/index.html';

export function SzachalizatorApp() {
  const [html, setHtml] = useState<string | null>(null);
  const [blad, setBlad] = useState(false);
  const [proba, setProba] = useState(0);
  const ramka = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let zywe = true;
    setHtml(null);
    setBlad(false);
    fetch(ADRES)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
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

  const ponow = useCallback(() => setProba((value) => value + 1), []);

  return (
    <div className={styles.okno} data-testid="szachalizator">
      {html !== null ? (
        <iframe
          ref={ramka}
          className={styles.ramka}
          data-testid="szachalizator-ramka"
          title="Szachalizator — analiza partii szachowych"
          referrerPolicy="same-origin"
          srcDoc={html}
          onLoad={() => ramka.current?.focus()}
        />
      ) : null}
      {html === null && !blad ? <div className={styles.status} role="status">Wczytywanie Szachalizatora…</div> : null}
      {blad ? (
        <div className={styles.status}>
          <p>Nie udało się wczytać portalu.</p>
          <button type="button" onClick={ponow}>Spróbuj jeszcze raz</button>
        </div>
      ) : null}
    </div>
  );
}
