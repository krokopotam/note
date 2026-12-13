import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../flappy-bird.html?raw';

/**
 * Testy logiki Flappy Birda — fizyki lotu, generatora przeszkód, kolizji,
 * punktacji, progresji trudności i statystyk.
 *
 * Gra jest jednym plikiem HTML (otwiera się z dysku, bez budowania i bez
 * zależności), więc nie ma skąd zaimportować funkcji. Test prosi vite o
 * zawartość pliku gry (`?raw`) i wykonuje oznaczony blok czystych funkcji
 * (===LOGIKA_START=== / ===LOGIKA_KONIEC===). Blok nie zna dokumentu, dlatego
 * działa tu tak samo jak w przeglądarce — pilnuje tego ostatni test.
 */
function wczytajLogike(zrodlo: string): Logika {
  const poczatek = zrodlo.indexOf('/* ===LOGIKA_START=== */');
  const koniec = zrodlo.indexOf('/* ===LOGIKA_KONIEC=== */');
  if (poczatek < 0 || koniec < 0 || koniec < poczatek) {
    throw new Error('W flappy-bird.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)');
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

interface Ptak {
  x?: number;
  y: number;
  vy: number;
}

interface Rura {
  x: number;
  srodek: number;
  szczelina: number;
  gora: number;
  dol: number;
  oddane: boolean;
}

interface Parametry {
  predkosc: number;
  szczelina: number;
  odstep: number;
  maxSkok: number;
}

interface Staty {
  najlepszy: number;
  gry: number;
  punkty: number;
  rekordy: number;
  ostatni: number;
  nowyRekord?: boolean;
}

interface Logika {
  SWIAT: {
    WYS: number;
    ZIEMIA: number;
    ZIEMIA_Y: number;
    TRUBA_SZER: number;
    PTAK_KOLO: number;
    ODEJNIŚCIE_GORA: number;
    ODEJNIŚCIE_DOL: number;
  };
  FIZYKA: {
    GRAWITACJA: number;
    IMPULS: number;
    MAX_OPADANIE: number;
    MAX_WZNOSZENIE: number;
    KROK: number;
    MAX_KLATKA: number;
  };
  TRUDNOSCI: Record<
    string,
    {
      nazwa: string;
      start: number;
      max: number;
      gapStart: number;
      gapMin: number;
      odstepStart: number;
      odstepMin: number;
    }
  >;
  PROGRODZIE: number;
  walidujTrudnosc(k: string): string;
  mulberry32(zieno: number): () => number;
  impulsion(ptak: Ptak): Ptak;
  krokPtaka(ptak: Ptak, dt: number): Ptak;
  katPtaka(vy: number): number;
  DifficultyManager: new (rodzaj: string) => {
    rodzaj: string;
    paramsFor(punktacja: number): Parametry;
    maxSkok(odstep: number): number;
  };
  ObstacleGenerator: new (rng?: () => number) => {
    rury: Rura[];
    srodek: number | null;
    reset(): void;
    graniceSrodka(szczelina: number): number[];
    spawn(x: number, params: Parametry): Rura;
    update(dt: number, params: Parametry, swiatSzer: number, predkosc: number): void;
  };
  koloProstokat(
    kolo: { x: number; y: number; r: number },
    prostokat: { x: number; y: number; szer: number; wys: number },
  ): boolean;
  kolizjaPtaka(ptak: Ptak, rury: Rura[]): string | null;
  ScoreManager: new () => {
    wynik: number;
    reset(): void;
    sprawdz(rury: Rura[], xPtaka: number): { zysk: number; ostatnia: Rura | null };
  };
  PhysicsEngine: new (krok?: number) => {
    krok: number;
    kumul: number;
    reset(): void;
    kroki(dtReal: number): number;
  };
  STATYSTYKI: {
    puste(): Staty;
    srednia(s: Staty): number;
    policz(s: Staty, wynik: number): Staty;
  };
  storePobierz(store: { getItem(klucz: string): string | null }, klucz: string, domyslny: unknown): unknown;
  storeZapisz(store: { setItem(klucz: string, wartosc: string): void }, klucz: string, wartosc: unknown): boolean;
}

const L = wczytajLogike(zrodloGry);

function rura(x: number, srodek: number, szczelina: number): Rura {
  return {
    x,
    srodek,
    szczelina,
    gora: srodek - szczelina / 2,
    dol: srodek + szczelina / 2,
    oddane: false,
  };
}

describe('fizyka lotu', () => {
  it('impuls nadaje dokładnie -450 i nigdy nie schodzi poniżej sufitu', () => {
    const p: Ptak = { y: 300, vy: 200 };
    L.impulsion(p);
    expect(p.vy).toBe(L.FIZYKA.IMPULS);
    for (let i = 0; i < 50; i++) {
      L.impulsion(p);
      expect(p.vy).toBeGreaterThanOrEqual(L.FIZYKA.MAX_WZNOSZENIE);
    }
  });

  it('grawitacja przyspiesza opadanie, ale prędkość ma sufit 600', () => {
    const p: Ptak = { y: 0, vy: 0 };
    for (let i = 0; i < 600; i++) L.krokPtaka(p, L.FIZYKA.KROK);
    expect(p.vy).toBeLessThanOrEqual(L.FIZYKA.MAX_OPADANIE + 1e-9);
  });

  it('jeden krok to v += g·dt, potem y += v·dt', () => {
    const p: Ptak = { y: 100, vy: 0 };
    L.krokPtaka(p, L.FIZYKA.KROK);
    const v = L.FIZYKA.GRAWITACJA * L.FIZYKA.KROK;
    expect(p.vy).toBeCloseTo(v, 9);
    expect(p.y).toBeCloseTo(100 + v * L.FIZYKA.KROK, 6);
  });

  it('lot jest identyczny przy 32, 64 i 128 klatkach na sekundę', () => {
    const lot = (fps: number) => {
      const p: Ptak = { y: 300, vy: 0 };
      const silnik = new L.PhysicsEngine();
      for (let i = 0; i < fps * 2; i++) {
        const kroki = silnik.kroki(1 / fps);
        for (let k = 0; k < kroki; k++) L.krokPtaka(p, silnik.krok);
      }
      return p.y;
    };
    const a = lot(32);
    const b = lot(64);
    const c = lot(128);
    expect(b).toBeCloseTo(a, 9);
    expect(c).toBeCloseTo(a, 9);
  });

  it('frame po uśpieniu karty jest obcinany, nie nadgania się go lotem', () => {
    const s = new L.PhysicsEngine();
    expect(s.kroki(5)).toBe(Math.floor(L.FIZYKA.MAX_KLATKA / L.FIZYKA.KROK));
    s.reset();
    expect(s.kumul).toBe(0);
  });

  it('obrót ptaka mieści się w zakresie i zgadza się ze znakiem prędkości', () => {
    expect(L.katPtaka(-600)).toBeGreaterThanOrEqual(-0.51);
    expect(L.katPtaka(-600)).toBeLessThanOrEqual(0);
    expect(L.katPtaka(600)).toBeGreaterThan(1.3);
    expect(L.katPtaka(600)).toBeLessThanOrEqual(1.36);
    expect(L.katPtaka(0)).toBe(0);
  });
});

describe('kolizje', () => {
  const prostokat = { x: 100, y: 100, szer: 50, wys: 200 };

  it('koło w środku prostokąta trafia', () => {
    expect(L.koloProstokat({ x: 125, y: 200, r: 10 }, prostokat)).toBe(true);
  });

  it('koło nad prostokątem mine', () => {
    expect(L.koloProstokat({ x: 125, y: 50, r: 10 }, prostokat)).toBe(false);
  });

  it('narożnik liczy się odległością, nie polem', () => {
    expect(L.koloProstokat({ x: 103, y: 97, r: 5 }, prostokat)).toBe(true); // √18 ≈ 4,24
    expect(L.koloProstokat({ x: 90, y: 90, r: 4 }, prostokat)).toBe(false); // √200 ≈ 14,1
  });

  it('sufit, ziemia i rury zabijają, a środek szczeliny przelecisz', () => {
    const rury = [rura(200, 300, 160)];
    const p = (x: number, y: number) => ({ x, y, vy: 0 });
    expect(L.kolizjaPtaka(p(100, 5), rury)).toBe('sufit');
    expect(L.kolizjaPtaka(p(100, L.SWIAT.ZIEMIA_Y - 5), rury)).toBe('ziemia');
    expect(L.kolizjaPtaka(p(230, 100), rury)).toBe('rura');
    expect(L.kolizjaPtaka(p(230, 450), rury)).toBe('rura');
    expect(L.kolizjaPtaka(p(230, 300), rury)).toBeNull();
    expect(L.kolizjaPtaka(p(100, 300), rury)).toBeNull();
  });
});

describe('generator przeszkód', () => {
  it('300 szczelin na trzech trudnościach mieści się w granicach i skacze odpowiedzialnie', () => {
    for (const rodzaj of ['latwy', 'normalny', 'trudny']) {
      const dm = new L.DifficultyManager(rodzaj);
      const gen = new L.ObstacleGenerator(L.mulberry32(12345));
      gen.reset();
      let poprzedni: number | null = null;
      for (let i = 0; i < 100; i++) {
        const params = dm.paramsFor(i);
        const r = gen.spawn(400 + i * params.odstep, params);
        const granice = gen.graniceSrodka(params.szczelina);
        expect(r.srodek).toBeGreaterThanOrEqual(granice[0] - 1e-9);
        expect(r.srodek).toBeLessThanOrEqual(granice[1] + 1e-9);
        expect(r.gora).toBeGreaterThanOrEqual(L.SWIAT.ODEJNIŚCIE_GORA - 1e-9);
        expect(r.dol).toBeLessThanOrEqual(L.SWIAT.ZIEMIA_Y - L.SWIAT.ODEJNIŚCIE_DOL + 1e-9);
        if (poprzedni !== null) {
          expect(Math.abs(r.srodek - poprzedni)).toBeLessThanOrEqual(params.maxSkok + 1e-9);
        }
        poprzedni = r.srodek;
      }
    }
  });

  it('rury za lewą krawędzią znikają, a pierwsza wchodzi za prawą', () => {
    const gen = new L.ObstacleGenerator(L.mulberry32(7));
    gen.reset();
    const params = new L.DifficultyManager('normalny').paramsFor(0);
    gen.spawn(100, params);
    gen.rury[0].x = -1000;
    gen.update(0.016, params, 400, params.predkosc);
    expect(gen.rury).toHaveLength(1);
    expect(gen.rury[0].x).toBeGreaterThan(400);
  });

  it('odstępy między rurami zostają równe odstepowi', () => {
    const gen = new L.ObstacleGenerator(L.mulberry32(3));
    gen.reset();
    const params = new L.DifficultyManager('normalny').paramsFor(10);
    // Pierwsze wywołanie wkłada pierwszą parę za prawą krawędź i kończy;
    // trzy sekundy lotu (150 × 3 = 450 jednostek) wystarczą, żeby warunek
    // „najdalsza ≤ krawędź − odstep” się ziścił i doszła druga.
    gen.update(0.016, params, 500, params.predkosc);
    gen.update(3.0, params, 500, params.predkosc);
    expect(gen.rury.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < gen.rury.length; i++) {
      const odstep = gen.rury[i].x - gen.rury[i - 1].x;
      expect(odstep).toBeCloseTo(params.odstep, 6);
    }
  });
});

describe('punktacja', () => {
  it('punkt liczony raz i dopiero za linią środka rury', () => {
    const sm = new L.ScoreManager();
    const rury = [rura(200, 300, 160)];
    expect(sm.sprawdz(rury, 230).zysk).toBe(0); // środek rury to 237
    expect(sm.sprawdz(rury, 240).zysk).toBe(1);
    expect(sm.sprawdz(rury, 400).zysk).toBe(0);
    expect(sm.wynik).toBe(1);
    sm.reset();
    expect(sm.wynik).toBe(0);
  });
});

describe('trudność', () => {
  it('rośnie monotonicznie i ma sufit po PROGRODZIE punktach', () => {
    for (const rodzaj of ['latwy', 'normalny', 'trudny']) {
      const dm = new L.DifficultyManager(rodzaj);
      let poprz: Parametry | null = null;
      for (let i = 0; i <= 80; i++) {
        const p = dm.paramsFor(i);
        if (poprz) {
          expect(p.predkosc).toBeGreaterThanOrEqual(poprz.predkosc - 1e-12);
          expect(p.szczelina).toBeLessThanOrEqual(poprz.szczelina + 1e-12);
          expect(p.odstep).toBeLessThanOrEqual(poprz.odstep + 1e-12);
        }
        poprz = p;
      }
      const p60 = dm.paramsFor(L.PROGRODZIE);
      const p500 = dm.paramsFor(500);
      expect(p60).toEqual(p500);
    }
  });

  it('Łatwy < Normalny < Trudny w prędkości i w ciasnocie szczelin', () => {
    const t = L.TRUDNOSCI;
    expect(t.latwy.start).toBeLessThan(t.normalny.start);
    expect(t.normalny.start).toBeLessThan(t.trudny.start);
    expect(t.latwy.gapStart).toBeGreaterThan(t.normalny.gapStart);
    expect(t.normalny.gapStart).toBeGreaterThan(t.trudny.gapStart);
    expect(t.latwy.max).toBeLessThan(t.normalny.max);
    expect(t.normalny.max).toBeLessThan(t.trudny.max);
    expect(t.latwy.odstepStart).toBeGreaterThan(t.trudny.odstepStart);
  });

  it('nieznana trudność spada na normalną', () => {
    expect(L.walidujTrudnosc('czymkolwiek')).toBe('normalny');
    expect(new L.DifficultyManager('czymkolwiek').rodzaj).toBe('normalny');
  });
});

describe('statystyki i pamięć', () => {
  it('liczniki gier, rekordów i średniej', () => {
    let s = L.STATYSTYKI.puste();
    s = L.STATYSTYKI.policz(s, 5);
    s = L.STATYSTYKI.policz(s, 9);
    s = L.STATYSTYKI.policz(s, 2);
    expect(s.gry).toBe(3);
    expect(s.punkty).toBe(16);
    expect(s.najlepszy).toBe(9);
    expect(s.rekordy).toBe(2);
    expect(s.ostatni).toBe(2);
    expect(L.STATYSTYKI.srednia(s)).toBeCloseTo(16 / 3, 12);
    expect(L.STATYSTYKI.srednia(L.STATYSTYKI.puste())).toBe(0);
  });

  it('zerowy wynik nie ustanawia rekordu', () => {
    const s = L.STATYSTYKI.policz(L.STATYSTYKI.puste(), 0);
    expect(s.rekordy).toBe(0);
    expect(s.nowyRekord).toBe(false);
  });

  it('odczyt z pamięci z powrotem i uszkodzonym JSON', () => {
    const mapa = new Map<string, string>();
    const store = {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mapa.set(k, v);
      },
    };
    expect(L.storeZapisz(store, 'k', { a: 1 })).toBe(true);
    expect(L.storePobierz(store, 'k', null)).toEqual({ a: 1 });
    mapa.set('k', '{nie json');
    expect(L.storePobierz(store, 'k', 'zapas')).toBe('zapas');
  });
});

describe('sam blok logiki', () => {
  it('nie zna dokumentu ani okna — działa w node i w przeglądarce tak samo', () => {
    const poczatek = zrodloGry.indexOf('/* ===LOGIKA_START=== */');
    const koniec = zrodloGry.indexOf('/* ===LOGIKA_KONIEC=== */');
    const blok = zrodloGry.slice(poczatek, koniec);
    // Bez odnośnika do globalsów przeglądarki (komentarze mogą o nich mówić,
    // kod nie może ich tykać).
    expect(blok).not.toMatch(/document\./);
    expect(blok).not.toMatch(/window\./);
    expect(blok).not.toMatch(/localStorage\./);
  });

  it('mulberry32 z tego samego ziarna daje tę samą serię w [0,1)', () => {
    const a = L.mulberry32(42);
    const b = L.mulberry32(42);
    for (let i = 0; i < 200; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});