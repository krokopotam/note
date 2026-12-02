import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import shell from '../gameShell.module.css';
import { randomRng } from '../shared/random';
import { LITERY_BONUS, SZER, utwórzGra } from './logic';
import type { Galaga, PozycjaSklepu, StanGry, Zdarzenie } from './logic';
import { rysuj } from './draw';
import { createSound } from './sound';
import type { Dźwięk } from './sound';
import styles from './GalagaApp.module.css';

/** Płótno ma stałą rozdzielczość arcade; skaluje je wyłącznie CSS. */
const SKALA_X = SZER;

const KLAWISZE = new Set([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

interface Odczyt {
  stan: StanGry;
  wynik: number;
  kasa: number;
  fala: number;
  litery: string[];
  życia: number;
  osłona: number;
  broń: number;
  działa: number;
  baner: string | null;
}

const PUSTY: Odczyt = {
  stan: 'tytuł',
  wynik: 0,
  kasa: 0,
  fala: 1,
  litery: [],
  życia: 3,
  osłona: 100,
  broń: 0,
  działa: 0,
  baner: null,
};

const KLUCZ_REKORDU = 'note:galaga:rekord';

function czytajRekord(): number {
  try {
    return Number(window.localStorage.getItem(KLUCZ_REKORDU)) || 0;
  } catch {
    return 0;
  }
}

function zapiszRekord(wartosc: number): void {
  try {
    window.localStorage.setItem(KLUCZ_REKORDU, String(wartosc));
  } catch {
    /* prywatny tryb przeglądarki — rekord po prostu nie przeżyje karty */
  }
}

/**
 * Galaga — arcade w oknie note. Sterowanie klawiaturą i palcem, między falami
 * sklep za kasę zebraną z rozbitych wrogów.
 */
/**
 * Widok wkłada grę na wierzch korzenia (`node.galaga`). Nie po to, żeby gracz
 * grzebał przy stanie — po to, żeby test i devtools mogły zajrzeć do środka bez
 * udawania gracza, który przez dwie minucie nic nie trafia.
 */
export interface WęzełGalagi extends HTMLDivElement {
  galaga?: Galaga;
}

export function GalagaApp() {
  const graRef = useRef<Galaga | null>(null);
  if (graRef.current === null) graRef.current = utwórzGra({ rng: randomRng() });
  const gra = graRef.current;

  const oknoRef = useRef<WęzełGalagi | null>(null);
  const płótnoRef = useRef<HTMLCanvasElement>(null);
  const dźwiękRef = useRef(createSound());
  const wejścieRef = useRef({ lewo: false, prawo: false, strzał: false, dotyk: null as number | null });
  const autocelRef = useRef(false);
  const palecRef = useRef(false);

  const [odczyt, setOdczyt] = useState<Odczyt>(PUSTY);
  const [rekord, setRekord] = useState(czytajRekord);
  const [wyciszony, setWyciszony] = useState(false);
  const [autofire, setAutofire] = useState(false);
  const [sklep, setSklep] = useState<PozycjaSklepu[]>([]);

  useLayoutEffect(() => {
    if (oknoRef.current) oknoRef.current.galaga = gra;
  }, [gra]);

  const zagraj = useCallback((nazwy: Zdarzenie[]): void => {
    for (const nazwa of nazwy) dźwiękRef.current.play(nazwa as Dźwięk);
  }, []);

  const odCzytaj = useCallback((): void => {
    const g = gra.gra;
    setOdczyt({
      stan: g.stan,
      wynik: g.wynik,
      kasa: g.kasa,
      fala: g.fala,
      litery: [...g.litery],
      życia: g.gracz.życia,
      osłona: Math.max(0, Math.round(g.gracz.osłona)),
      broń: g.gracz.broń,
      działa: g.gracz.działa,
      baner: g.baner?.tekst ?? null,
    });
  }, [gra]);

  // Pętla gry.
  useEffect(() => {
    const ctx = płótnoRef.current?.getContext('2d');
    if (!ctx) return undefined;

    let rAF = 0;
    let ostatnia = performance.now();
    let sygnatura = '';

    const klatka = (teraz: number): void => {
      rAF = window.requestAnimationFrame(klatka);
      const dt = Math.min(0.05, Math.max(0, (teraz - ostatnia) / 1000));
      ostatnia = teraz;

      gra.krok(dt, {
        lewo: wejścieRef.current.lewo,
        prawo: wejścieRef.current.prawo,
        strzał: wejścieRef.current.strzał || autocelRef.current,
        dotyk: wejścieRef.current.dotyk,
      });

      const zdarzenia = gra.gra.zdarzenia.splice(0, gra.gra.zdarzenia.length);
      if (zdarzenia.length > 0) zagraj(zdarzenia);

      const g = gra.gra;
      if (g.stan === 'koniec' && g.wynik > czytajRekord()) {
        setRekord(g.wynik);
        zapiszRekord(g.wynik);
      }

      rysuj(ctx, g);

      const znacznik = `${g.stan}|${g.wynik}|${g.kasa}|${g.fala}|${g.litery.join('')}|${g.gracz.życia}|${Math.round(
        g.gracz.osłona,
      )}|${g.gracz.broń}|${g.gracz.działa}|${g.baner?.tekst ?? ''}`;
      if (znacznik !== sygnatura) {
        sygnatura = znacznik;
        odCzytaj();
        if (g.stan === 'sklep') setSklep(gra.katalog());
      }
    };

    rAF = window.requestAnimationFrame(klatka);
    return () => window.cancelAnimationFrame(rAF);
  }, [gra, odCzytaj, zagraj]);

  const startuj = useCallback((): void => {
    dźwiękRef.current.odblokuj();
    if (gra.gra.stan === 'tytuł' || gra.gra.stan === 'koniec') gra.startPartii();
    else if (gra.gra.stan === 'pauza') gra.pauza(false);
  }, [gra]);

  const kupWybrane = useCallback(
    (indeks: number): void => {
      gra.kup(indeks);
      setSklep(gra.katalog());
      odCzytaj();
    },
    [gra, odCzytaj],
  );

  // Klawiatura.
  useEffect(() => {
    const wDół = (zdarzenie: KeyboardEvent): void => {
      const klawisz = zdarzenie.key;
      if (KLAWISZE.has(klawisz)) zdarzenie.preventDefault();
      dźwiękRef.current.odblokuj();

      if (gra.gra.stan === 'sklep') {
        if (klawisz === 'ArrowUp') gra.wybierz(gra.gra.sklep.wybrany - 1);
        else if (klawisz === 'ArrowDown') gra.wybierz(gra.gra.sklep.wybrany + 1);
        else if (klawisz === 'Enter' || klawisz === ' ') kupWybrane(gra.gra.sklep.wybrany);
        else if (klawisz === 'Escape') {
          gra.dalej();
          setSklep([]);
        }
        odCzytaj();
        return;
      }

      if (klawisz === 'ArrowLeft' || klawisz === 'a' || klawisz === 'A') wejścieRef.current.lewo = true;
      else if (klawisz === 'ArrowRight' || klawisz === 'd' || klawisz === 'D') wejścieRef.current.prawo = true;
      else if (klawisz === ' ') {
        if (gra.gra.stan === 'tytuł' || gra.gra.stan === 'koniec' || gra.gra.stan === 'pauza') {
          startuj();
          return;
        }
        wejścieRef.current.strzał = true;
      } else if (klawisz === 'f' || klawisz === 'F') {
        autocelRef.current = !autocelRef.current;
        setAutofire(autocelRef.current);
      } else if (klawisz === 'p' || klawisz === 'P') gra.pauza(gra.gra.stan === 'gra');
      else if (klawisz === 'm' || klawisz === 'M') {
        const on = !dźwiękRef.current.enabled();
        dźwiękRef.current.setEnabled(on);
        setWyciszony(!on);
      } else if (klawisz === 'Enter') {
        startuj();
      }
    };

    const doGóry = (zdarzenie: KeyboardEvent): void => {
      const klawisz = zdarzenie.key;
      if (klawisz === 'ArrowLeft' || klawisz === 'a' || klawisz === 'A') wejścieRef.current.lewo = false;
      else if (klawisz === 'ArrowRight' || klawisz === 'd' || klawisz === 'D') wejścieRef.current.prawo = false;
      else if (klawisz === ' ') wejścieRef.current.strzał = false;
    };

    window.addEventListener('keydown', wDół);
    window.addEventListener('keyup', doGóry);
    return () => {
      window.removeEventListener('keydown', wDół);
      window.removeEventListener('keyup', doGóry);
    };
  }, [gra, kupWybrane, odCzytaj]);

  // Pauza, kiedy kto przełącza kartę — nikt nie powinien ginąć w tle.
  useEffect(() => {
    const zmiana = (): void => {
      if (document.hidden) gra.pauza(true);
    };
    document.addEventListener('visibilitychange', zmiana);
    return () => document.removeEventListener('visibilitychange', zmiana);
  }, [gra]);

  useEffect(() => () => dźwiękRef.current.dispose(), []);

  const ośX = (zdarzenie: React.PointerEvent<HTMLCanvasElement>): number => {
    const prostokąt = zdarzenie.currentTarget.getBoundingClientRect();
    if (prostokąt.width <= 0) return 0;
    return ((zdarzenie.clientX - prostokąt.left) / prostokąt.width) * SKALA_X;
  };

  const wskazDół = (zdarzenie: React.PointerEvent<HTMLCanvasElement>): void => {
    dźwiękRef.current.odblokuj();
    palecRef.current = true;
    wejścieRef.current.dotyk = ośX(zdarzenie);
    wejścieRef.current.strzał = true;
    if (gra.gra.stan === 'tytuł' || gra.gra.stan === 'koniec') startuj();
    try {
      // Syntetyczny albo już zwolniony wskaźnik rzuca — palec i tak ma prowadzić.
      zdarzenie.currentTarget.setPointerCapture?.(zdarzenie.pointerId);
    } catch {
      /* nic */
    }
  };

  const wskazRuch = (zdarzenie: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!palecRef.current) return;
    wejścieRef.current.dotyk = ośX(zdarzenie);
  };

  const wskazGóra = (): void => {
    palecRef.current = false;
    wejścieRef.current.dotyk = null;
    wejścieRef.current.strzał = false;
  };

  return (
    <div ref={oknoRef} className={styles.okno} data-testid="galaga" data-stan={odczyt.stan}>
      <div className={shell.hud} data-testid="galaga-hud">
        <span>
          1UP <strong data-testid="galaga-wynik">{odczyt.wynik.toLocaleString('pl-PL')}</strong>
        </span>
        <span>
          REKORD <strong data-testid="galaga-rekord">{rekord.toLocaleString('pl-PL')}</strong>
        </span>
        <span>
          KASA <strong data-testid="galaga-kasa">${odczyt.kasa}</strong>
        </span>
        <span>
          FALA <strong data-testid="galaga-fala">{odczyt.fala}</strong>
        </span>
        <span className={styles.litery} data-testid="galaga-litery" aria-label="Litery BONUS">
          {LITERY_BONUS.map((litera) => (
            <b key={litera} className={odczyt.litery.includes(litera) ? styles.literaZebrana : undefined}>
              {litera}
            </b>
          ))}
        </span>
        <span className={shell.hudSpacer} />
        <span data-testid="galaga-życia" className={styles.życia} aria-label={`Życia: ${odczyt.życia}`}>
          {Array.from({ length: Math.max(0, Math.min(9, odczyt.życia)) }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        <span className={styles.osłona} aria-label={`Osłona ${odczyt.osłona}%`}>
          <i data-testid="galaga-osłona" style={{ width: `${odczyt.osłona}%` }} />
        </span>
        <button
          type="button"
          className={shell.action}
          data-testid="galaga-pauza"
          onClick={() => {
            if (gra.gra.stan === 'pauza') gra.pauza(false);
            else gra.pauza(true);
            odCzytaj();
          }}
        >
          {odczyt.stan === 'pauza' ? 'Wznów' : 'Pauza'}
        </button>
        <button
          type="button"
          className={shell.action}
          data-testid="galaga-mikrofon"
          onClick={() => {
            const on = !dźwiękRef.current.enabled();
            dźwiękRef.current.setEnabled(on);
            setWyciszony(!on);
          }}
        >
          {wyciszony ? 'Cisza' : 'Dźwięk'}
        </button>
      </div>

      <div className={shell.stage}>
        {/* Pudełko planszy trzyma proporcje 3:4 — okno note bywa niższe niż 800 px. */}
        <div className={shell.board} style={{ '--ratio': 0.75 } as React.CSSProperties} data-testid="galaga-plansza">
            <canvas
            ref={płótnoRef}
            width={SZER}
            height={800}
            className={styles.płótno}
            data-testid="galaga-płótno"
            onPointerDown={wskazDół}
            onPointerMove={wskazRuch}
            onPointerUp={wskazGóra}
            onPointerCancel={wskazGóra}
            onPointerLeave={wskazGóra}
          />

        {odczyt.baner && odczyt.stan === 'gra' ? (
          <div className={styles.baner} data-testid="galaga-baner">
            {odczyt.baner}
          </div>
        ) : null}

        {odczyt.stan === 'tytuł' ? (
          <div className={styles.zasłona} data-testid="galaga-tytuł" onPointerDown={startuj}>
            <p className={styles.tytuł}>GALAGA</p>
            <p className={styles.miga}>SPACJA ALBO DOTKNIJ</p>
            <p className={styles.podpowiedź}>
              ← → lub A D — ruch · spacja — ogień · F — autocel · P — pauza · M — dźwięk
              <br />
              na telefonie: przesuń palcem po planszy, statek leci za palcem i strzela sam
            </p>
            <button type="button" className={shell.action} data-testid="galaga-start" onClick={startuj}>
              START
            </button>
          </div>
        ) : null}

        {odczyt.stan === 'pauza' ? (
          <div className={styles.zasłona} data-testid="galaga-pauza-zasłona" onPointerDown={startuj}>
            <p className={styles.tytuł}>PAUZA</p>
            <p className={styles.podpowiedź}>spacja, P albo dotknięcie wznawiają</p>
          </div>
        ) : null}

        {odczyt.stan === 'koniec' ? (
          <div className={styles.zasłona} data-testid="galaga-koniec" onPointerDown={startuj}>
            <p className={styles.tytuł}>KONIEC GRY</p>
            <p className={styles.wynikKońca}>{odczyt.wynik.toLocaleString('pl-PL')} punktów</p>
            <p className={styles.podpowiedź}>rekord {rekord.toLocaleString('pl-PL')}</p>
            <button type="button" className={shell.action} data-testid="galaga-ponownie" onClick={startuj}>
              JESZCZE RAZ
            </button>
          </div>
        ) : null}

        {odczyt.stan === 'sklep' ? (
          <div className={styles.sklep} data-testid="galaga-sklep">
            <p className={styles.sklepTytuł}>SKLEP — fala {odczyt.fala}</p>
            <p className={styles.sklepKasa} data-testid="galaga-sklep-kasa">
              kasa ${odczyt.kasa}
            </p>
            <div className={styles.karty}>
              {sklep.map((pozycja, indeks) => (
                <button
                  key={pozycja.nazwa}
                  type="button"
                  className={`${styles.karta} ${gra.gra.sklep.wybrany === indeks ? styles.kartaWybrana : ''} ${
                    pozycja.dostępne ? '' : styles.kartaZablokowana
                  }`}
                  data-testid={`galaga-sklep-${indeks}`}
                  onClick={() => kupWybrane(indeks)}
                >
                  <b>{pozycja.nazwa}</b>
                  <span>{pozycja.opis}</span>
                  <em>${pozycja.cena}</em>
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`${shell.action} ${shell.actionPrimary}`}
              data-testid="galaga-dalej"
              onClick={() => {
                gra.dalej();
                odCzytaj();
              }}
            >
              DALEJ
            </button>
            <p className={styles.podpowiedź}>strzałki wybierają, Enter kupuje, Escape i DALEJ lecą dalej</p>
          </div>
          ) : null}
        </div>
      </div>

      <div className={styles.stopka} data-testid="galaga-stopka">
        <span>
          broń <strong>{['laser', 'podwójny', 'wachlarz', 'plazma'][odczyt.broń]}</strong>
        </span>
        <span>
          działa <strong>{odczyt.działa}/2</strong>
        </span>
        <span>
          autocel <strong>{autofire ? 'włączony' : 'wyłączony'}</strong>
        </span>
        <span className={shell.hudSpacer} />
        <span className={styles.podpowiedź}>F — autocel · P — pauza · M — dźwięk</span>
      </div>
    </div>
  );
}
