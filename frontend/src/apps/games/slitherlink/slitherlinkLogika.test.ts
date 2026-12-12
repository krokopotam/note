import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../slitherlink.html?raw';

/**
 * Testy logiki Slitherlinka — generatora pętli, solvera i sędziego zasad.
 *
 * Gra jest jednym plikiem HTML (otwiera się z dysku, bez budowania i bez
 * zależności), więc nie ma skąd zaimportować funkcji. Zamiast dublować logikę
 * w osobnych modułach, test prosi vite o zawartość pliku gry (`?raw`) i wykonuje
 * oznaczony blok czystych funkcji. Blok nie zna dokumentu, dlatego działa tu
 * tak samo jak w przeglądarce. Pilnuje tego pierwszy test: jeśli ktoś zasłoni
 * granice bloku, test krzyczy zamiast milcząco nie sprawdzić niczego.
 */
function wczytajLogike(zrodlo: string): Logika {
  const poczatek = zrodlo.indexOf('/* ===LOGIKA_START=== */');
  const koniec = zrodlo.indexOf('/* ===LOGIKA_KONIEC=== */');
  if (poczatek < 0 || koniec < 0 || koniec < poczatek) {
    throw new Error(
      'W slitherlink.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)',
    );
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

const L = wczytajLogike(zrodloGry);

interface Logika {
  NIEZNANA: number;
  LINIA: number;
  PUSTA: number;
  hashujTekst(tekst: string): number;
  mulberry32(ziarno: number): () => number;
  losowa(rng: () => number, a: number, b: number): number;
  tasuj<T>(rng: () => number, tablica: T[]): T[];
  struktura(n: number): Struktura;
  utworzPlansze(n: number, wskazowki: number[] | Int8Array | null): Plansza | null;
  pusteStany(p: Plansza): Int8Array;
  kopiujStany(s: Int8Array): Int8Array;
  teSameStany(a: Int8Array | null, b: Int8Array | null): boolean;
  ocena(p: Plansza, s: Int8Array): Ocena;
  skladoweCykli(p: Plansza, s: Int8Array): { liczba: number; skladowe: number[][] };
  propaguj(st: Stan): boolean;
  propagacjaDomyka(p: Plansza): { pelne: boolean; solution: Int8Array | null };
  jednoznacznosc(p: Plansza, budzet?: number): { jednoznaczna: boolean; prosto: boolean; wezly: number };
  czyRozwiazaniem(st: Stan): boolean;
  rozwiaz(p: Plansza, start: Int8Array | null, o?: object): { status: string; rozwiazania: Int8Array[]; wezly: number };
  liczbaRozwiazan(p: Plansza, start: Int8Array | null, o?: object): { liczba: number; pelne: boolean; wezly: number };
  znajdzRozwiazanie(p: Plansza, start: Int8Array | null, o?: object): Int8Array | null;
  losowaPetla(n: number, rng: () => number, o?: object): Int8Array;
  wskazowkiZPetli(stany: Int8Array, n: number, s: Struktura): Int8Array;
  ileLiczonych(wsk: Int8Array | number[]): number;
  jakoscWskazowek(wsk: Int8Array): boolean;
  generujKroki(poziom: string, ziarno: string, o?: object): Generator<string, WynikGeneratora | null, unknown>;
  generuj(poziom: string, ziarno: string, o?: object): WynikGeneratora | null;
  podpowiedz(p: Plansza, s: Int8Array, rozw: Int8Array, o?: object): Podpowiedz;
  historia(): Historia;
  ruchWykonany(h: Historia, wpis: Wpis): Wpis;
  cofnijRuch(h: Historia): Wpis | null;
  ponowRuch(h: Historia): Wpis | null;
  moznaCofnac(h: Historia): boolean;
  moznaPonow(h: Historia): boolean;
  serializujPlansze(p: Plansza, rozw: Int8Array | null): unknown;
  odczytajPlansze(dane: unknown): { plansza: Plansza; rozwiazanie: Int8Array | null } | null;
  formatCzas(s: number): string;
  kluczDnia(data?: unknown): string;
  numerDnia(data?: unknown): number;
  poziomDzienny(data?: unknown): string;
  ziarnoDzienne(data?: unknown): string;
  czasWzorcowy(poziom: string): number;
  gwiazdki(z: { wygrana: boolean; czas: number; poziom: string; podpowiedzi: number }): number;
  POZIOMY: Record<string, Poziom>;
  KOLEJNOSC_POZIOMOW: string[];
  opisPoziomu(id: string): string;
}

interface Struktura {
  n: number;
  w: number;
  k: number;
  kH: number;
  a: Int32Array;
  b: Int32Array;
  pion: Uint8Array;
  krawedziePola: Int32Array;
  polaKrawedzi: number[][];
  krawedzieWezla: number[][];
}

interface Plansza {
  n: number;
  wskazowki: Int8Array;
  str: Struktura;
}

interface Poziom {
  id: string;
  nazwa: string;
  n: number;
  pozostaw: number;
  proby: number;
  budzetWyciecia: number;
  sufitPracy: number;
  budzet: number;
  czasWzorcowy: number;
}

interface Ocena {
  naPolu: Int8Array;
  stopnie: Int8Array;
  linie: number;
  nadmiar: number[];
  spelnione: number[];
  niekompletne: number[];
  rozgwiazdzenia: number[];
  cykle: { liczba: number; skladowe: number[][] };
  wygrana: boolean;
}

interface Stan {
  plansza: Plansza;
  str: Struktura;
  stany: Int8Array;
  naPolu: Int8Array;
  stopnie: Int8Array;
  linie: number;
  finalne: boolean;
  sprzecznosc: boolean;
}

interface WynikGeneratora {
  plansza: Plansza;
  rozwiazanie: Int8Array;
  proby: number;
  wskazowki: number;
  jednoznaczna: boolean;
  bezZgadywania: boolean;
}

interface Podpowiedz {
  typ: string;
  krawedz?: number;
  pole?: number;
  wiadomosc: string;
}

interface Wpis {
  krawedzie: number[];
  z: number[];
  do: number[];
}

interface Historia {
  stos: Wpis[];
  indeks: number;
}

/** Kwadrat: cztery krawędzie wokół jednego pola — zamknięty cykl z definicji. */
function kwadrat(p: Plansza, pole: number, stany: Int8Array) {
  for (let i = 0; i < 4; i++) stany[p.str.krawedziePola[4 * pole + i]] = L.LINIA;
  return stany;
}

/** Plansza bez wskazówek — wszystkie pola puste. */
function planszaBezLiczb(n: number) {
  const p = L.utworzPlansze(n, new Array(n * n).fill(-1));
  if (!p) throw new Error('nie zbudowano planszy');
  return p;
}

describe('granice bloku logiki', () => {
  it('blok jest w pliku gry i za <script>', () => {
    expect(zrodloGry).toContain('/* ===LOGIKA_START=== */');
    expect(zrodloGry).toContain('/* ===LOGIKA_KONIEC=== */');
    expect(zrodloGry.indexOf('<script>')).toBeLessThan(zrodloGry.indexOf('/* ===LOGIKA_START=== */'));
  });

  it('blok nie zna dokumentu — ani jednego odwołania do DOM-u', () => {
    const poczatek = zrodloGry.indexOf('/* ===LOGIKA_START=== */');
    const koniec = zrodloGry.indexOf('/* ===LOGIKA_KONIEC=== */');
    const blok = zrodloGry.slice(poczatek, koniec);
    for (const wzorzec of ['document.', 'window.', 'localStorage', 'requestAnimationFrame', 'getElementById']) {
      expect(blok).not.toContain(wzorzec);
    }
  });
});

describe('siatka', () => {
  it('liczy krawędzie: 2 · n · (n+1)', () => {
    for (const n of [2, 3, 5, 9, 12]) {
      const s = L.struktura(n);
      expect(s.k).toBe(2 * n * (n + 1));
      expect(s.kH).toBe(n * (n + 1));
    }
  });

  it('każda krawędź ma jedno albo dwa pola', () => {
    const s = L.struktura(5);
    for (let e = 0; e < s.k; e++) {
      expect(s.polaKrawedzi[e].length).toBeGreaterThanOrEqual(1);
      expect(s.polaKrawedzi[e].length).toBeLessThanOrEqual(2);
    }
    // na obrzeżu jest jedno pole, w środku dwa
    expect(s.polaKrawedzi[0]).toHaveLength(1);
    expect(s.polaKrawedzi[s.kH + 1 * s.w + 2]).toHaveLength(2);
  });

  it('pola krawędzi zgadzają się z krawędziami pól — obie strony liczby', () => {
    for (const n of [3, 6, 8]) {
      const s = L.struktura(n);
      const stany = new Int8Array(s.k).fill(L.LINIA);
      const przezKrawedzie = new Int32Array(n * n);
      const przezPola = new Int32Array(n * n);
      for (let e = 0; e < s.k; e++) for (const p of s.polaKrawedzi[e]) przezKrawedzie[p]++;
      for (let p = 0; p < n * n; p++) {
        for (let i = 0; i < 4; i++) if (stany[s.krawedziePola[4 * p + i]] === L.LINIA) przezPola[p]++;
      }
      expect(Array.from(przezKrawedzie)).toEqual(Array.from(przezPola));
    }
  });

  it('każdy węzeł ma dwie, trzy albo cztery krawędzie', () => {
    const s = L.struktura(4);
    for (let v = 0; v < s.w * s.w; v++) {
      expect(s.krawedzieWezla[v].length).toBeGreaterThanOrEqual(2);
      expect(s.krawedzieWezla[v].length).toBeLessThanOrEqual(4);
    }
  });

  it('plansza poza zakresem to null, a nie wywalenie aplikacji', () => {
    expect(L.utworzPlansze(0, [])).toBeNull();
    expect(L.utworzPlansze(21, [])).toBeNull();
    expect(L.utworzPlansze(2.5, [])).toBeNull();
    // 1×1 jest dopuszczalne (degenerowana, ale policzalna)
    expect(L.utworzPlansze(1, [2])?.n).toBe(1);
  });
});

describe('sędzia zasad', () => {
  it('pusty plansza to jeszcze nie pętla', () => {
    const p = planszaBezLiczb(4);
    const oc = L.ocena(p, L.pusteStany(p));
    expect(oc.linie).toBe(0);
    expect(oc.cykle.liczba).toBe(0);
    expect(oc.wygrana).toBe(false);
  });

  it('kwadrat jest zwycięstwem, gdy wszystkie liczby się zgadzają', () => {
    // 2×2 z jedynką w każdym polu: jedynym cyklem jest duża ramka, a każde pole
    // dotyka jej dwoma krawędziami — dokładnie tyle, ile mówią liczby
    const p = L.utworzPlansze(2, [2, 2, 2, 2]);
    if (!p) throw new Error('brak planszy');
    const stany = L.pusteStany(p);
    for (const e of [0, 1, 2 * 2, 2 * 2 + 1]) stany[e] = L.LINIA; // górny i dolny rząd
    for (let y = 0; y < 2; y++) {
      stany[p.str.kH + y * p.str.w] = L.LINIA; // lewa kolumna
      stany[p.str.kH + y * p.str.w + 2] = L.LINIA; // prawa
    }
    const oc = L.ocena(p, stany);
    expect(oc.cykle.liczba).toBe(1);
    expect(oc.rozgwiazdzenia).toHaveLength(0);
    expect(oc.wygrana).toBe(true);
  });

  it('jedna krawędź to otwarty koniec, a nie pętla', () => {
    const p = planszaBezLiczb(3);
    const stany = L.pusteStany(p);
    stany[p.str.kH + 1] = L.LINIA;
    const oc = L.ocena(p, stany);
    expect(oc.rozgwiazdzenia).toHaveLength(2);
    expect(oc.wygrana).toBe(false);
  });

  it('trzy krawędzie w węźle to rozgałęzienie', () => {
    const p = planszaBezLiczb(3);
    const s = p.str;
    const stany = L.pusteStany(p);
    // węzeł (1,1): dwie poziome nad nim i jedna pionowa
    [1 * 3 + 0, 1 * 3 + 1, s.kH + 0 * s.w + 1].forEach((e) => {
      stany[e] = L.LINIA;
    });
    const oc = L.ocena(p, stany);
    expect(oc.stopnie[1 * s.w + 1]).toBe(3);
    expect(oc.rozgwiazdzenia).toContain(1 * s.w + 1);
    expect(oc.wygrana).toBe(false);
  });

  it('dwa kwadraty obok siebie to dwie pętle, nie jedna', () => {
    const p = planszaBezLiczb(4);
    const stany = L.pusteStany(p);
    kwadrat(p, 0, stany);
    kwadrat(p, 15, stany);
    const oc = L.ocena(p, stany);
    expect(oc.cykle.liczba).toBe(2);
    expect(oc.rozgwiazdzenia).toHaveLength(0);
    expect(oc.wygrana).toBe(false);
  });

  it('pole z za dużą liczbą krawędzi jest błędem, nie kompletem', () => {
    const p = L.utworzPlansze(2, [1, -1, -1, -1]);
    if (!p) throw new Error('brak planszy');
    const stany = kwadrat(p, 0, L.pusteStany(p));
    const oc = L.ocena(p, stany);
    expect(oc.nadmiar).toEqual([0]);
    expect(oc.wygrana).toBe(false);
  });

  it('krzyżyk nie przeszkadza: PUSTA to nie LINIA', () => {
    const p = L.utworzPlansze(1, [-1]);
    if (!p) throw new Error('brak planszy');
    const stany = kwadrat(p, 0, L.pusteStany(p));
    expect(L.ocena(p, stany).linie).toBe(4);
    stany[0] = L.PUSTA; // ktoś zakreślił krawędź, która przecież jest
    expect(L.ocena(p, stany).linie).toBe(3);
    expect(L.ocena(p, stany).wygrana).toBe(false);
  });
});

describe('solver', () => {
  it('propagacja mówi „tak" tylko tam, gdzie rozwiązanie naprawdę przechodzi', () => {
    for (const id of L.KOLEJNOSC_POZIOMOW) {
      const wynik = L.generuj(id, 'propagacja-' + id);
      if (!wynik) throw new Error('brak zagadki');
      const w = L.propagacjaDomyka(wynik.plansza);
      if (!w.pelne) continue;
      expect(w.solution).not.toBeNull();
      expect(L.ocena(wynik.plansza, w.solution as Int8Array).wygrana, id).toBe(true);
    }
    // plansza bez liczb ma wiele rozwiązań: propagacja nie może tu nic dowieść
    expect(L.propagacjaDomyka(planszaBezLiczb(4)).pelne).toBe(false);
  });

  it('propagacja nie widzi rozwiązania tam, gdzie go nie ma', () => {
    // pole z zerem nie może mieć żadnej krawędzi: pusta plansza nie jest pętlą
    const p = L.utworzPlansze(1, [0]);
    if (!p) throw new Error('brak planszy');
    expect(L.propagacjaDomyka(p).pelne).toBe(false);
  });

  it('plansza bez liczb ma wiele rozwiązań', () => {
    const p = planszaBezLiczb(3);
    const w = L.liczbaRozwiazan(p, null, { maxRozwiazan: 2, limitWezlow: 50000 });
    expect(w.pelne).toBe(true);
    expect(w.liczba).toBe(2);
  });

  it('nie znajduje rozwiązania tam, gdzie go nie ma', () => {
    // pole z zerem nie może mieć krawędzi, a pętla musi mieć choć cztery
    const p = L.utworzPlansze(1, [0]);
    if (!p) throw new Error('brak planszy');
    const w = L.liczbaRozwiazan(p, null, { maxRozwiazan: 1, limitWezlow: 1000 });
    expect(w.liczba).toBe(0);
  });

  it('szanuje krawędzie postawione przez gracza', () => {
    const wynik = L.generuj('latwy', 'solver-start');
    if (!wynik) throw new Error('brak zagadki');
    const start = L.pusteStany(wynik.plansza);
    // wgraj część rozwiązania: solver dokończy resztę
    let wgrane = 0;
    for (let e = 0; e < start.length && wgrane < 8; e++) {
      if (wynik.rozwiazanie[e] !== L.LINIA) continue;
      start[e] = L.LINIA;
      wgrane++;
    }
    const rozw = L.znajdzRozwiazanie(wynik.plansza, start, { limitWezlow: 200000 });
    expect(rozw).not.toBeNull();
    for (let e = 0; e < start.length; e++) {
      if (start[e] === L.LINIA) expect(rozw![e]).toBe(L.LINIA);
    }
    expect(L.ocena(wynik.plansza, rozw as Int8Array).wygrana).toBe(true);
  });

  it('mówi „sprzeczność\", gdy gracz przekroczył liczbę na starcie', () => {
    const p = L.utworzPlansze(2, [1, -1, -1, -1]);
    if (!p) throw new Error('brak planszy');
    const start = kwadrat(p, 0, L.pusteStany(p));
    const w = L.liczbaRozwiazan(p, start, { maxRozwiazan: 1, limitWezlow: 1000 });
    expect(w.liczba).toBe(0);
  });

  it('budżet węzłów kończy pracę zamiast wisieć', () => {
    const p = planszaBezLiczb(6);
    const w = L.rozwiaz(p, null, { maxRozwiazan: 2, limitWezlow: 5 });
    expect(w.status).toBe('limit');
    expect(w.wezly).toBeLessThanOrEqual(6);
  });
});

describe('generator pętli', () => {
  it('każda wylosowana pętla jest jednym zamkniętym cyklem', () => {
    for (const n of [4, 6, 9]) {
      const rng = L.mulberry32(L.hashujTekst('petle-' + n));
      for (let i = 0; i < 6; i++) {
        const petla = L.losowaPetla(n, rng);
        const p = L.utworzPlansze(n, new Array(n * n).fill(-1));
        if (!p) throw new Error('brak planszy');
        const oc = L.ocena(p, petla);
        expect(oc.cykle.liczba, `n=${n} pętla ${i}`).toBe(1);
        expect(oc.rozgwiazdzenia, `n=${n} pętla ${i}`).toHaveLength(0);
        expect(oc.linie).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('pętla nie dotyka sama siebie: każdy węzeł ma 0 albo 2 krawędzie', () => {
    const rng = L.mulberry32(7);
    for (let i = 0; i < 5; i++) {
      const n = 7;
      const petla = L.losowaPetla(n, rng);
      const p = L.utworzPlansze(n, new Array(n * n).fill(-1));
      if (!p) throw new Error('brak planszy');
      const oc = L.ocena(p, petla);
      for (const d of Array.from(oc.stopnie)) expect(d === 0 || d === 2).toBe(true);
    }
  });

  it('wskazówki są z liczb 0…3 i brakujące tam, gdzie pętla jest po wszystkich czterech', () => {
    const rng = L.mulberry32(11);
    const n = 5;
    const petla = L.losowaPetla(n, rng);
    const s = L.struktura(n);
    const wsk = L.wskazowkiZPetli(petla, n, s);
    for (let p = 0; p < n * n; p++) {
      let l = 0;
      for (let i = 0; i < 4; i++) if (petla[s.krawedziePola[4 * p + i]] === L.LINIA) l++;
      expect(wsk[p]).toBe(l === 4 ? -1 : l);
    }
    expect(L.ocena(L.utworzPlansze(n, wsk) as Plansza, petla).nadmiar).toHaveLength(0);
  });
});

describe('zagadki', () => {
  for (const id of L.KOLEJNOSC_POZIOMOW) {
    it(`${id}: zagadka ma jedno rozwiązanie i jej rozwiązanie jest zwycięstwem`, () => {
      const poziom = L.POZIOMY[id];
      for (let i = 0; i < 3; i++) {
        const wynik = L.generuj(id, `test-${id}-${i}`) as WynikGeneratora;
        expect(wynik, `brak zagadki dla ${id}/${i}`).toBeTruthy();

        expect(wynik.plansza.n).toBe(poziom.n);
        expect(wynik.wskazowki).toBeGreaterThanOrEqual(4);
        for (const w of Array.from(wynik.plansza.wskazowki)) {
          expect(w).toBeGreaterThanOrEqual(-1);
          expect(w).toBeLessThanOrEqual(3);
        }

        // to, co ułożył generator, przechodzi sędziego
        const oc = L.ocena(wynik.plansza, wynik.rozwiazanie);
        expect(oc.wygrana, `${id}/${i}`).toBe(true);
        expect(oc.cykle.liczba).toBe(1);

        // solver dowodzi, że rozwiązanie jest jedno
        expect(wynik.jednoznaczna).toBe(true);
        const w = L.liczbaRozwiazan(wynik.plansza, null, { maxRozwiazan: 2, limitWezlow: 400000 });
        expect(w.pelne, `${id}/${i}: dowód urwał się`).toBe(true);
        expect(w.liczba, `${id}/${i}`).toBe(1);
      }
    });
  }

  it('zachowane rozwiązanie to dokładnie to, które znajduje solver', () => {
    for (const id of L.KOLEJNOSC_POZIOMOW) {
      for (let i = 0; i < 2; i++) {
        const wynik = L.generuj(id, `rozwiazanie-${id}-${i}`) as WynikGeneratora;
        const znalezione = L.znajdzRozwiazanie(wynik.plansza, null, { limitWezlow: 400000 });
        expect(znalezione, `${id}/${i}`).not.toBeNull();
        expect(L.teSameStany(znalezione, wynik.rozwiazanie), `${id}/${i}`).toBe(true);
      }
    }
  });

  it('to samo ziarno daje tę samą zagadkę, inne — inną', () => {
    const a = L.generuj('sredni', 'ziarno-stale') as WynikGeneratora;
    const b = L.generuj('sredni', 'ziarno-stale') as WynikGeneratora;
    const c = L.generuj('sredni', 'ziarno-inne') as WynikGeneratora;
    expect(L.teSameStany(a.rozwiazanie, b.rozwiazanie)).toBe(true);
    expect(L.teSameStany(a.plansza.wskazowki, b.plansza.wskazowki)).toBe(true);
    expect(L.teSameStany(a.rozwiazanie, c.rozwiazanie)).toBe(false);
  });

  it('plansze rosną z poziomem, a gęstość liczb maleje', () => {
    const rozmiary = L.KOLEJNOSC_POZIOMOW.map((id) => L.POZIOMY[id].n);
    for (let i = 1; i < rozmiary.length; i++) {
      expect(rozmiary[i], `poziom ${i} nie większy niż poprzedni`).toBeGreaterThan(rozmiary[i - 1]);
    }
    const gestosc = L.KOLEJNOSC_POZIOMOW.map((id) => {
      const wynik = L.generuj(id, 'gestosc-' + id) as WynikGeneratora;
      return { id, gestosc: wynik.wskazowki / (wynik.plansza.n * wynik.plansza.n) };
    });
    for (const { id, gestosc: g } of gestosc) {
      expect(g, `${id}: gęstość liczb`).toBeLessThan(0.75);
      expect(g, `${id}: gęstość liczb`).toBeGreaterThan(0.2);
    }
    expect(gestosc[0].gestosc).toBeGreaterThan(gestosc[gestosc.length - 1].gestosc);
  });

  it('plansza mieści się w siatce i nie ma niemożliwych liczb', () => {
    const wynik = L.generuj('trudny', 'siatka') as WynikGeneratora;
    const n = wynik.plansza.n;
    expect(wynik.plansza.wskazowki.length).toBe(n * n);
    const suma = Array.from(wynik.plansza.wskazowki).reduce((a, b) => a + (b > 0 ? b : 0), 0);
    // suma wskazówek nie może przekraczać długości pętli (pole liczy każdą krawędź raz)
    expect(suma).toBeLessThanOrEqual(2 * n * (n + 1));
  });
});

describe('podpowiedzi', () => {
  it('na pustej planszy wskazują krawędź, która jest w rozwiązaniu', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-1') as WynikGeneratora;
    const wskaz = L.podpowiedz(wynik.plansza, L.pusteStany(wynik.plansza), wynik.rozwiazanie);
    expect(wskaz.typ).toBe('linia');
    expect(wynik.rozwiazanie[wskaz.krawedz as number]).toBe(L.LINIA);
    expect(wskaz.wiadomosc.length).toBeGreaterThan(10);
  });

  it('krzyczą na krawędź, której w pętli nie ma', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-2') as WynikGeneratora;
    let zla = -1;
    for (let e = 0; e < wynik.rozwiazanie.length; e++) {
      if (wynik.rozwiazanie[e] !== L.LINIA) {
        zla = e;
        break;
      }
    }
    const stany = L.pusteStany(wynik.plansza);
    stany[zla] = L.LINIA;
    const wskaz = L.podpowiedz(wynik.plansza, stany, wynik.rozwiazanie);
    expect(wskaz.typ).toBe('blad');
    expect(wskaz.krawedz).toBe(zla);
  });

  it('mówią „gotowe\", gdy plansza jest rozwiązana', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-3') as WynikGeneratora;
    expect(L.podpowiedz(wynik.plansza, wynik.rozwiazanie, wynik.rozwiazanie).typ).toBe('gotowe');
  });

  it('druga podpowiedź bez ruchu podświetla pole, nie kolejną krawędź', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-4') as WynikGeneratora;
    const stany = L.pusteStany(wynik.plansza);
    const pierwsza = L.podpowiedz(wynik.plansza, stany, wynik.rozwiazanie);
    const druga = L.podpowiedz(wynik.plansza, stany, wynik.rozwiazanie, { pole: true });
    expect(druga.typ).toBe('pole');
    expect(druga.krawedz).toBeTypeOf('number');
    expect(pierwsza.typ).toBe('linia');
  });
});

describe('historia ruchów', () => {
  it('cofnij i ponów przywracają stan co do krawędzi', () => {
    const p = planszaBezLiczb(4);
    const h = L.historia();
    const stany = L.pusteStany(p);
    const before = L.kopiujStany(stany);

    stany[3] = L.LINIA;
    L.ruchWykonany(h, { krawedzie: [3], z: [L.NIEZNANA], do: [L.LINIA] });
    expect(L.moznaCofnac(h)).toBe(true);
    const wpis = L.cofnijRuch(h);
    if (!wpis) throw new Error('cofnij nic nie zwróciło');
    stany[wpis.krawedzie[0]] = wpis.z[0];
    expect(L.teSameStany(stany, before)).toBe(true);

    const wznow = L.ponowRuch(h);
    if (!wznow) throw new Error('ponów nic nie zwróciło');
    stany[wznow.krawedzie[0]] = wznow.do[0];
    expect(stany[3]).toBe(L.LINIA);
    expect(L.moznaPonow(h)).toBe(false);
  });

  it('nowy ruch po cofnięciu usuwa historię ponawiania', () => {
    const h = L.historia();
    L.ruchWykonany(h, { krawedzie: [1], z: [0], do: [1] });
    L.ruchWykonany(h, { krawedzie: [2], z: [0], do: [1] });
    L.cofnijRuch(h);
    expect(L.moznaPonow(h)).toBe(true);
    L.ruchWykonany(h, { krawedzie: [5], z: [0], do: [1] });
    expect(L.moznaPonow(h)).toBe(false);
    expect(h.stos).toHaveLength(2);
  });

  it('wyczyszczenie planszy to jeden ruch', () => {
    const p = planszaBezLiczb(3);
    const h = L.historia();
    const stany = L.pusteStany(p);
    const krawedzie: number[] = [];
    const z: number[] = [];
    for (let e = 0; e < 8; e++) {
      stany[e] = L.LINIA;
      krawedzie.push(e);
      z.push(L.NIEZNANA);
    }
    L.ruchWykonany(h, { krawedzie, z, do: new Array(8).fill(L.NIEZNANA) });
    expect(h.stos).toHaveLength(1);
    const wpis = L.cofnijRuch(h);
    expect(wpis?.krawedzie).toHaveLength(8);
  });
});

describe('zapis i drobiazgi', () => {
  it('plansza z rozwiązaniem przeżywa rundę przez JSON', () => {
    const wynik = L.generuj('sredni', 'zapis-1') as WynikGeneratora;
    const odtworzone = L.odczytajPlansze(JSON.parse(JSON.stringify(L.serializujPlansze(wynik.plansza, wynik.rozwiazanie))));
    expect(odtworzone).not.toBeNull();
    expect(odtworzone!.plansza.wskazowki.length).toBe(wynik.plansza.wskazowki.length);
    expect(Array.from(odtworzone!.plansza.wskazowki)).toEqual(Array.from(wynik.plansza.wskazowki));
    expect(L.teSameStany(odtworzone!.rozwiazanie, wynik.rozwiazanie)).toBe(true);
    expect(L.ocena(odtworzone!.plansza, odtworzone!.rozwiazanie as Int8Array).wygrana).toBe(true);
  });

  it('odczyt głupich danych zwraca null zamiast wywalić aplikację', () => {
    expect(L.odczytajPlansze(null)).toBeNull();
    expect(L.odczytajPlansze({})).toBeNull();
    expect(L.odczytajPlansze({ n: 5, wskazowki: [1, 2] })).toBeNull();
  });

  it('czas i gwiazdki liczą się rozsądnie', () => {
    expect(L.formatCzas(0)).toBe('0:00');
    expect(L.formatCzas(75)).toBe('1:15');
    expect(L.formatCzas(600)).toBe('10:00');
    expect(L.czasWzorcowy('ekspert')).toBeGreaterThan(L.czasWzorcowy('latwy'));

    expect(L.gwiazdki({ wygrana: false, czas: 10, poziom: 'latwy', podpowiedzi: 0 })).toBe(0);
    expect(L.gwiazdki({ wygrana: true, czas: 20, poziom: 'latwy', podpowiedzi: 0 })).toBe(3);
    expect(L.gwiazdki({ wygrana: true, czas: 20, poziom: 'latwy', podpowiedzi: 1 })).toBe(2);
    expect(L.gwiazdki({ wygrana: true, czas: 20, poziom: 'latwy', podpowiedzi: 4 })).toBe(1);
    expect(L.gwiazdki({ wygrana: true, czas: 9999, poziom: 'latwy', podpowiedzi: 0 })).toBe(1);
  });

  it('zagadka dnia bierze ziarno z daty', () => {
    expect(L.kluczDnia(new Date(2026, 0, 4))).toBe('2026-01-04');
    expect(L.numerDnia(new Date(2026, 0, 5))).toBe(L.numerDnia(new Date(2026, 0, 4)) + 1);
    expect(L.KOLEJNOSC_POZIOMOW).toContain(L.poziomDzienny(new Date(2026, 0, 5)));
    expect(L.poziomDzienny(new Date(2026, 0, 4))).toBe('ekspert'); // 4.01.2026 to niedziela
    expect(L.poziomDzienny(new Date(2026, 0, 5))).toBe('sredni');
    expect(L.ziarnoDzienne(new Date(2026, 0, 4))).toContain('2026-01-04');

    const a = L.generuj(L.poziomDzienny(new Date(2026, 0, 4)), L.ziarnoDzienne(new Date(2026, 0, 4)));
    const b = L.generuj(L.poziomDzienny(new Date(2026, 0, 4)), L.ziarnoDzienne(new Date(2026, 0, 4)));
    expect(L.teSameStany(a!.rozwiazanie, b!.rozwiazanie)).toBe(true);
  });

  it('opis poziomu mówi rozmiar', () => {
    expect(L.opisPoziomu('latwy')).toContain('5 × 5');
    expect(L.opisPoziomu('ekspert')).toContain('10 × 10');
  });
});