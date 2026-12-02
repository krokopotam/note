import { useCallback, useEffect, useRef, useState } from 'react';
import shell from '../gameShell.module.css';
import { rngFrom } from '../shared/random';
import { PODKROK, utwórzSymulacja } from './hexagon';
import type { Symulacja } from './hexagon';
import { rysuj } from './draw';
import styles from './HexagonApp.module.css';

/** Naczynie zajmuje tyle krótszego boku planszy. */
const PROMIEN = 0.435;

/** Poniżej tej szerokości panel ustawień zasłaniałby pół planszy, więc startuje schowany. */
const SZEROKOSC_PANELU = 720;

/** Promień, w którym przeciągnięcie rozpycha koła. */
const DLON = 130;

/** Suwaki, które są po prostu liczbą w stanie symulacji. */
type Siła = 'grawitacja' | 'sprezystosc' | 'tarcie' | 'opor';

interface Odczyt {
  klatki: number;
  kola: number;
  sciana: number;
  styk: number;
  energia: number;
  kat: number;
}

const PUSTY_ODCZYT: Odczyt = { klatki: 60, kola: 0, sciana: 0, styk: 0, energia: 0, kat: 0 };

/**
 * Piaskownica, nie gra: dwadzieścia numerowanych kół w obracającym się
 * sześciokącie. Nie ma wyniku ani końca — tylko suwaki, palec i fizyka, która
 * trzyma koła w środku.
 */
export function HexagonApp() {
  const planszaRef = useRef<HTMLDivElement>(null);
  const płótnoRef = useRef<HTMLCanvasElement>(null);
  const symulacjaRef = useRef<Symulacja | null>(null);
  const dlonRef = useRef({ aktywna: false, x: 0, y: 0 });
  const wymiarRef = useRef({ w: 0, h: 0, dpr: 1 });

  if (symulacjaRef.current === null) symulacjaRef.current = utwórzSymulacja({ rng: rngFrom(Date.now() >>> 0) });
  const symulacja = symulacjaRef.current;

  const [pauza, setPauza] = useState(false);
  const [slady, setSlady] = useState(false);
  const [wektory, setWektory] = useState(false);
  const [panel, setPanel] = useState(false);
  const [odczyt, setOdczyt] = useState<Odczyt>(PUSTY_ODCZYT);
  const [sily, setSily] = useState({
    grawitacja: symulacja.stan.grawitacja,
    sprezystosc: symulacja.stan.sprezystosc,
    tarcie: symulacja.stan.tarcie,
    opor: symulacja.stan.opor,
    omega: symulacja.stan.naczynie.omega,
    liczba: symulacja.stan.liczba,
    skala: symulacja.stan.skalaCzasu,
  });

  const ustawSiłę = useCallback(
    (klucz: Siła, wartość: number): void => {
      setSily((poprzednie) => ({ ...poprzednie, [klucz]: wartość }));
      symulacja.stan[klucz] = wartość;
    },
    [symulacja],
  );

  const ustawOmega = (wartość: number): void => {
    setSily((poprzednie) => ({ ...poprzednie, omega: wartość }));
    symulacja.stan.naczynie.omega = wartość;
  };

  // Rozmiar okna note zmienia się bez zdarzenia `resize` — pilnujemy pojemnika.
  useEffect(() => {
    const plansza = planszaRef.current;
    const płótno = płótnoRef.current;
    if (!plansza || !płótno) return undefined;

    let pierwszy = true;
    const przeriesuj = (): void => {
      const prostokąt = plansza.getBoundingClientRect();
      const w = Math.max(1, prostokąt.width);
      const h = Math.max(1, prostokąt.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      płótno.width = Math.round(w * dpr);
      płótno.height = Math.round(h * dpr);
      wymiarRef.current = { w, h, dpr };
      symulacja.dopasuj(w / 2, h / 2, Math.min(w, h) * PROMIEN);
      if (pierwszy) {
        pierwszy = false;
        symulacja.odNowa();
        setPanel(w >= SZEROKOSC_PANELU);
      }
    };

    przeriesuj();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', przeriesuj);
      return () => window.removeEventListener('resize', przeriesuj);
    }
    const obserwator = new ResizeObserver(przeriesuj);
    obserwator.observe(plansza);
    return () => obserwator.disconnect();
  }, [symulacja]);

  // Pętla: symulacja stałe 240 Hz, rysowanie raz na klatkę.
  useEffect(() => {
    const ctx = płótnoRef.current?.getContext('2d');
    if (!ctx) return undefined;

    let rAF = 0;
    let ostatnia = performance.now();
    let akumulator = 0;
    let fps = 60;
    let odśwież = 1; // powyżej progu już przy pierwszej klatce, żeby odczyt nie był pusty

    const klatka = (teraz: number): void => {
      rAF = window.requestAnimationFrame(klatka);
      let dt = (teraz - ostatnia) / 1000;
      if (!(dt > 0)) dt = 1 / 60;
      dt = Math.min(0.05, dt); // po uśpieniu karty nie odrabiamy zaległości
      ostatnia = teraz;
      fps += (1 / dt - fps) * 0.08;

      const stan = symulacja.stan;
      if (!stan.pauza) {
        akumulator += dt * stan.skalaCzasu;
        let podkroki = 0;
        while (akumulator >= PODKROK && podkroki < 64) {
          symulacja.krok(PODKROK);
          akumulator -= PODKROK;
          podkroki += 1;
        }
        if (podkroki >= 64) akumulator = 0;
      } else {
        akumulator = 0;
      }

      const { w, h, dpr } = wymiarRef.current;
      if (w > 0 && h > 0) rysuj(ctx, symulacja, { w, h, dpr });

      odśwież += dt;
      if (odśwież > 0.2) {
        odśwież = 0;
        const a = symulacja.audyt();
        setOdczyt({
          klatki: fps,
          kola: stan.kole.length,
          sciana: a.sciana,
          styk: a.styk,
          energia: symulacja.energia(),
          kat: (stan.naczynie.kat * 180) / Math.PI,
        });
      }
    };

    rAF = window.requestAnimationFrame(klatka);
    return () => window.cancelAnimationFrame(rAF);
  }, [symulacja]);

  const pauzuj = (p: boolean): void => {
    symulacja.stan.pauza = p;
    setPauza(p);
  };

  const przelaczPauze = (): void => pauzuj(!symulacja.stan.pauza);

  const przelaczSlady = (): void => {
    symulacja.stan.slady = !symulacja.stan.slady;
    setSlady(symulacja.stan.slady);
  };

  const przelaczWektory = (): void => {
    symulacja.stan.wektory = !symulacja.stan.wektory;
    setWektory(symulacja.stan.wektory);
  };

  const krok = (): void => {
    pauzuj(true);
    for (let i = 0; i < 8; i += 1) symulacja.krok(PODKROK);
  };

  // Klawiatura: pięć klawiszy i tylko gdy focus nie siedzi w suwaku.
  useEffect(() => {
    const wDół = (zdarzenie: KeyboardEvent): void => {
      const element = zdarzenie.target as HTMLElement | null;
      if (element && /input|textarea/i.test(element.tagName)) return;
      const klawisz = (zdarzenie.key || '').toLowerCase();
      if (klawisz === ' ') {
        zdarzenie.preventDefault();
        przelaczPauze();
      } else if (klawisz === 'r') {
        symulacja.odNowa();
      } else if (klawisz === 'n') {
        symulacja.rozeslij(1400);
      } else if (klawisz === '.') {
        krok();
      } else if (klawisz === 't') {
        przelaczSlady();
      } else if (klawisz === 'h') {
        setPanel((poprzednia) => !poprzednia);
      }
    };
    window.addEventListener('keydown', wDół);
    return () => window.removeEventListener('keydown', wDół);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symulacja]);

  const wskazanie = (zdarzenie: React.PointerEvent<HTMLCanvasElement>): void => {
    const dłoń = dlonRef.current;
    if (!dłoń.aktywna) return;
    const prostokąt = zdarzenie.currentTarget.getBoundingClientRect();
    const x = zdarzenie.clientX - prostokąt.left;
    const y = zdarzenie.clientY - prostokąt.top;
    symulacja.mieszaj({ x, y }, x - dłoń.x, y - dłoń.y, DLON);
    dłoń.x = x;
    dłoń.y = y;
  };

  const OKNO = odczyt.sciana < 0.5 && odczyt.styk < 0.5;

  return (
    <div
      className={styles.okno}
      data-testid="hexagon"
      data-pauza={pauza ? 'tak' : undefined}
      data-panel={panel ? 'otwarty' : 'zamkniety'}
    >
      <div className={styles.plansza} ref={planszaRef}>
        <canvas
          ref={płótnoRef}
          className={styles.płótno}
          data-testid="hexagon-płótno"
          onPointerDown={(zdarzenie) => {
            const prostokąt = zdarzenie.currentTarget.getBoundingClientRect();
            dlonRef.current = {
              aktywna: true,
              x: zdarzenie.clientX - prostokąt.left,
              y: zdarzenie.clientY - prostokąt.top,
            };
            // jsdom i stare przeglądarki nie mają uchwycenia wskaźnika — bez niego
            // przeciągnięcie po prostu kończy się, kiedy palec zejdzie z płótna.
            zdarzenie.currentTarget.setPointerCapture?.(zdarzenie.pointerId);
          }}
          onPointerMove={wskazanie}
          onPointerUp={() => {
            dlonRef.current.aktywna = false;
          }}
          onPointerCancel={() => {
            dlonRef.current.aktywna = false;
          }}
        />

        <div className={styles.odczyt} data-testid="hexagon-odczyt">
          <span>
            klatki/s <b>{odczyt.klatki.toFixed(0)}</b>
          </span>
          <span>
            koła <b>{odczyt.kola}</b>
          </span>
          <span className={OKNO ? styles.dobrze : styles.zle} data-testid="hexagon-wnikanie">
            wnikanie {odczyt.sciana.toFixed(3)} px
          </span>
          <span>
            energia <b>{(odczyt.energia / 1e9).toFixed(2)}</b> Mu
          </span>
          <span>
            obrót {odczyt.kat.toFixed(0)}°
          </span>
        </div>

        {!panel ? (
          <button
            type="button"
            className={styles.guzikPanelu}
            data-testid="hexagon-panel-otworz"
            onClick={() => setPanel(true)}
          >
            ≡ Ustawienia
          </button>
        ) : null}
      </div>

      {panel ? (
        <div className={styles.panel} data-testid="hexagon-panel">
          <div className={styles.wiersz}>
            <button type="button" className={shell.action} data-testid="hexagon-pauza" onClick={przelaczPauze}>
              {pauza ? 'Wznów' : 'Pauza'}
            </button>
            <button type="button" className={shell.action} data-testid="hexagon-krok" onClick={krok}>
              Krok
            </button>
            <button
              type="button"
              className={shell.action}
              data-testid="hexagon-od-nowa"
              onClick={() => symulacja.odNowa()}
            >
              Od nowa
            </button>
            <button
              type="button"
              className={styles.zamknij}
              data-testid="hexagon-panel-zamknij"
              aria-label="Ukryj panel"
              onClick={() => setPanel(false)}
            >
              ✕
            </button>
          </div>

          <div className={styles.grupa}>
            <Suwak
              testid="hexagon-grawitacja"
              nazwa="Grawitacja"
              min={-1600}
              max={3200}
              skok={10}
              wartosc={sily.grawitacja}
              napis={`${sily.grawitacja.toFixed(0)} px/s²`}
              zmiana={(v) => ustawSiłę('grawitacja', v)}
            />
            <div className={styles.chipy}>
              {[
                ['zero', 0],
                ['Księżyc', 235],
                ['Ziemia', 1400],
                ['Jowisz', 2600],
              ].map(([nazwa, wartość]) => (
                <button
                  key={String(nazwa)}
                  type="button"
                  className={chip(sily.grawitacja === wartość)}
                  onClick={() => ustawSiłę('grawitacja', Number(wartość))}
                >
                  {nazwa}
                </button>
              ))}
            </div>

            <Suwak
              nazwa="Sprężystość"
              min={0}
              max={1}
              skok={0.01}
              wartosc={sily.sprezystosc}
              napis={sily.sprezystosc.toFixed(2)}
              zmiana={(v) => ustawSiłę('sprezystosc', v)}
            />
            <Suwak
              nazwa="Tarcie µ"
              min={0}
              max={1}
              skok={0.01}
              wartosc={sily.tarcie}
              napis={sily.tarcie.toFixed(2)}
              zmiana={(v) => ustawSiłę('tarcie', v)}
            />
            <Suwak
              nazwa="Opór powietrza"
              min={0}
              max={0.6}
              skok={0.01}
              wartosc={sily.opor}
              napis={sily.opor.toFixed(2)}
              zmiana={(v) => ustawSiłę('opor', v)}
            />
          </div>

          <div className={styles.grupa}>
            <Suwak
              testid="hexagon-obrot"
              nazwa="Obrót ω"
              min={-4}
              max={4}
              skok={0.05}
              wartosc={sily.omega}
              napis={`${sily.omega.toFixed(2)} rad/s`}
              zmiana={ustawOmega}
            />
            <div className={styles.chipy}>
              {[
                ['stój', 0],
                ['wolno', 0.7],
                ['szybko', 1.8],
                ['odwrotnie', -1.8],
                ['ostro', 4],
              ].map(([nazwa, wartość]) => (
                <button
                  key={String(nazwa)}
                  type="button"
                  className={chip(sily.omega === wartość)}
                  onClick={() => ustawOmega(Number(wartość))}
                >
                  {nazwa}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.grupa}>
            <Suwak
              testid="hexagon-liczba"
              nazwa="Liczba kół"
              min={4}
              max={34}
              skok={1}
              wartosc={sily.liczba}
              napis={String(sily.liczba)}
              zmiana={(v) => {
                setSily((poprzednie) => ({ ...poprzednie, liczba: v }));
                symulacja.stan.liczba = v;
              }}
            />
            <Suwak
              nazwa="Skala czasu"
              min={0.05}
              max={1.5}
              skok={0.05}
              wartosc={sily.skala}
              napis={`${sily.skala.toFixed(2)}×`}
              zmiana={(v) => {
                setSily((poprzednie) => ({ ...poprzednie, skala: v }));
                symulacja.stan.skalaCzasu = v;
              }}
            />
            <div className={styles.wiersz}>
              <button
                type="button"
                className={`${shell.action} ${slady ? styles.wlaczony : ''}`}
                data-testid="hexagon-slady"
                onClick={przelaczSlady}
              >
                Ślady
              </button>
              <button
                type="button"
                className={`${shell.action} ${wektory ? styles.wlaczony : ''}`}
                onClick={przelaczWektory}
              >
                Prędkości
              </button>
              <button
                type="button"
                className={shell.action}
                data-testid="hexagon-rozsyp"
                onClick={() => symulacja.rozeslij(1400)}
              >
                Rozsyp
              </button>
            </div>
            <p className={styles.podpowiedz}>przeciągnij po planszy, żeby zamieszać</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface SuwakProps {
  nazwa: string;
  min: number;
  max: number;
  skok: number;
  wartosc: number;
  napis: string;
  zmiana: (wartosc: number) => void;
  testid?: string;
}

/** Suwak z podpisem i wartością — wszystkie sterowniki wyglądają tak samo. */
function Suwak({ nazwa, min, max, skok, wartosc, napis, zmiana, testid }: SuwakProps) {
  return (
    <label className={styles.suwak}>
      <span>
        {nazwa} <b>{napis}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={skok}
        value={wartosc}
        data-testid={testid}
        onChange={(e) => zmiana(Number(e.target.value))}
      />
    </label>
  );
}

function chip(aktywny: boolean): string {
  return `${shell.action} ${styles.chip} ${aktywny ? styles.wlaczony : ''}`;
}
