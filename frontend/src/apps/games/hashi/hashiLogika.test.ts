import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../hashi.html?raw';

/**
 * Testy logiki Hashi — generatora, solvera i sędziego zasad.
 *
 * Gra jest jednym plikiem HTML (otwiera się z dysku, bez budowania i bez
 * zależności), więc nie ma skąd zaimportować funkcji. Zamiast dublować logikę
 * w osobnych modułach, test prosi vite o zawartość pliku gry (`?raw`) i wykonuje
 * oznaczony blok czystych funkcji. Blok nie zna dokumentu, dlatego działa tu tak
 * samo jak w przeglądarce. Pilnuje tego pierwszy test: jeśli ktoś zasłoni granice
 * bloku, test krzyczy zamiast milcząco nie sprawdzić niczego.
 */
function wczytajLogike(zrodlo: string): Logika {
  const poczatek = zrodlo.indexOf('/* ===LOGIKA_START=== */');
  const koniec = zrodlo.indexOf('/* ===LOGIKA_KONIEC=== */');
  if (poczatek < 0 || koniec < 0 || koniec < poczatek) {
    throw new Error('W hashi.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)');
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

const L = wczytajLogike(zrodloGry);

interface Logika {
  KOLEJNOSC_POZIOMOW: string[];
  POZIOMY: Record<string, { minW: number; maxW: number; podpowiedzi: number; limit: number }>;
  zbudujPlansze(cols: number, rows: number, poz: Array<{ x: number; y: number; n: number }>): Plansza;
  pusteStany(p: Plansza): Int8Array;
  mostyWyspy(p: Plansza, s: Int8Array): Int16Array;
  krzyzujacePary(p: Plansza, s: Int8Array): number[][];
  skladowe(p: Plansza, s: Int8Array): { liczba: number };
  ocen(p: Plansza, s: Int8Array): Ocena;
  czyRuchDozwolony(
    p: Plansza,
    s: Int8Array,
    para: number,
    wartosc: number,
  ): { ok: boolean; powod?: string; wadliwa?: number; wadliwaWyspa?: number };
  kotwice(s: Int8Array): Int8Array;
  solver(p: Plansza, start: Int8Array | null, o?: object): { status: string; rozwiazania: Int8Array[]; wezly: number };
  liczbaRozwiazan(p: Plansza, start: Int8Array | null, o?: object): number | string;
  znajdzRozwiazanie(p: Plansza, start: Int8Array | null, o?: object): Int8Array | null;
  generuj(poziom: string, ziarno: string, o?: object): WynikGeneratora | null;
  teSameStany(a: Int8Array | null, b: Int8Array | null): boolean;
  podpowiedz(p: Plansza, s: Int8Array, o?: object): Podpowiedz;
  serializujPlansze(p: Plansza): unknown;
  odczytajPlansze(dane: unknown): Plansza;
  kluczDnia(data?: unknown): string;
  numerDnia(data?: unknown): number;
  poziomDzienny(data?: unknown): string;
  ziarnoDzienne(data?: unknown): string;
  formatCzas(s: number): string;
  czasWzorcowy(p: Plansza): number;
  gwiazdki(z: { wygrana: boolean; czas: number; par: number; podpowiedzi: number }): number;
}

interface Plansza {
  cols: number;
  rows: number;
  islands: Array<{ i: number; x: number; y: number; n: number }>;
  pary: Array<{ id: number; a: number; b: number; dir: string; dl: number }>;
  poWyspie: number[][];
  krzyz: number[][];
}

interface Ocena {
  mosty: Int16Array;
  braki: Int16Array;
  pelne: number[];
  nadmiar: number[];
  krzyze: number[][];
  skladowe: { liczba: number; skladowe: number[][] };
  zbudowane: number;
  wymagane: number;
  wygrana: boolean;
}

interface WynikGeneratora {
  plansza: Plansza;
  rozwiazanie: Int8Array;
  unikalna: boolean;
  proby: number;
}

interface Podpowiedz {
  typ: string;
  para?: number | null;
  para2?: number | null;
  wyspa?: number | null;
  ilosc?: number;
  brakuje?: number;
  wiadomosc: string;
}

/**
 * Niezależne od solvera przeliczenie wszystkich ustawień mostów (siła brute
 * force). Pilnuje, czy propagacja ograniczeń nie jest za mocna — jedno źle
 * odcięte drzewo dałoby fałszywe „rozwiązanie jest jednoznaczne".
 */
function bruteForce(plansza: Plansza, limitPar = 15): { liczba: number } | null {
  const m = plansza.pary.length;
  if (m > limitPar) return null;
  const stany = new Int8Array(m);
  const sumy = new Int32Array(plansza.islands.length);
  let liczba = 0;

  function kompletny(): boolean {
    for (const w of plansza.islands) if (sumy[w.i] !== w.n) return false;
    for (let p = 0; p < m; p++) {
      if (stany[p] > 0) for (const q of plansza.krzyz[p]) if (q > p && stany[q] > 0) return false;
    }
    const wid = new Uint8Array(plansza.islands.length);
    const kolejka = [0];
    wid[0] = 1;
    let licznik = 1;
    while (kolejka.length) {
      const w = kolejka.pop() as number;
      for (const p of plansza.poWyspie[w]) {
        if (!stany[p]) continue;
        const P = plansza.pary[p];
        const o = P.a === w ? P.b : P.a;
        if (wid[o]) continue;
        wid[o] = 1;
        licznik++;
        kolejka.push(o);
      }
    }
    return licznik === plansza.islands.length;
  }

  (function rek(p: number) {
    if (liczba > 1) return;
    if (p === m) {
      if (kompletny()) liczba++;
      return;
    }
    const P = plansza.pary[p];
    for (let v = 0; v <= 2; v++) {
      if (sumy[P.a] + v > plansza.islands[P.a].n) break;
      if (sumy[P.b] + v > plansza.islands[P.b].n) break;
      if (v > 0 && plansza.krzyz[p].some((q) => q < p && stany[q] > 0)) continue;
      stany[p] = v;
      sumy[P.a] += v;
      sumy[P.b] += v;
      rek(p + 1);
      stany[p] = 0;
      sumy[P.a] -= v;
      sumy[P.b] -= v;
    }
  })(0);

  return { liczba };
}

/** Ręczna plansza: trzy wyspy w rzędzie, A — B — C. */
function trzyWKrzesle() {
  return L.zbudujPlansze(5, 3, [
    { x: 0, y: 1, n: 1 },
    { x: 2, y: 1, n: 2 },
    { x: 4, y: 1, n: 1 },
  ]);
}

/** Ręczna plansza: krzyż — dwa ramiona, które nie mogą stać razem. */
function krzyzPlansza() {
  return L.zbudujPlansze(5, 5, [
    { x: 0, y: 2, n: 1 },
    { x: 4, y: 2, n: 1 },
    { x: 2, y: 0, n: 1 },
    { x: 2, y: 4, n: 1 },
  ]);
}

/** Drabinka 3 × 2: ta sama sieć da się ułożyć na dwa sposoby. */
function drabinkaDwoista() {
  return L.zbudujPlansze(3, 3, [
    { x: 0, y: 0, n: 2 },
    { x: 1, y: 0, n: 3 },
    { x: 2, y: 0, n: 2 },
    { x: 0, y: 2, n: 2 },
    { x: 1, y: 2, n: 3 },
    { x: 2, y: 2, n: 2 },
  ]);
}

describe('plansza i zasady', () => {
  it('pilnuje, żeby blok logiki w pliku gry został czytelny', () => {
    expect(zrodloGry).toContain('/* ===LOGIKA_START=== */');
    expect(zrodloGry).toContain('/* ===LOGIKA_KONIEC=== */');
    expect(zrodloGry.indexOf('<script>')).toBeLessThan(zrodloGry.indexOf('/* ===LOGIKA_START=== */'));
  });

  it('most łączy tylko najbliższe wyspy w linii', () => {
    const p = trzyWKrzesle();
    expect(p.pary.map((x) => `${x.a}-${x.b}`)).toEqual(['0-1', '1-2']);
  });

  it('most nie przeskakuje wyspy: środkowa ma dokładnie dwóch sąsiadów', () => {
    const p = trzyWKrzesle();
    expect(p.poWyspie[1]).toHaveLength(2);
    expect(p.poWyspie[0]).toHaveLength(1);
  });

  it('para biegnie wyłącznie poziomo albo pionowo', () => {
    const p = drabinkaDwoista();
    for (const P of p.pary) {
      const A = p.islands[P.a];
      const B = p.islands[P.b];
      expect(A.x === B.x || A.y === B.y).toBe(true);
    }
  });

  it('macierz konfliktów wyławia krzyż w połowie drogi', () => {
    const p = krzyzPlansza();
    expect(p.pary).toHaveLength(2);
    expect(p.krzyz[0]).toEqual([1]);
    expect(p.krzyz[1]).toEqual([0]);
  });

  it('ramiona krzyża: drugie jest niedozwolone, gdy pierwsze stoi', () => {
    const p = krzyzPlansza();
    const stany = L.pusteStany(p);
    stany[0] = 1;
    const wyrok = L.czyRuchDozwolony(p, stany, 1, 1);
    expect(wyrok.ok).toBe(false);
    expect(wyrok.powod).toMatch(/krzy/i);
    expect(wyrok.wadliwa).toBe(0);
  });

  it('mosty nie liczą się po dwa razy i ocena pokazuje braki', () => {
    const p = trzyWKrzesle();
    const stany = new Int8Array([1, 1]);
    const oc = L.ocen(p, stany);
    expect(Array.from(oc.mosty)).toEqual([1, 2, 1]);
    expect(Array.from(oc.braki)).toEqual([0, 0, 0]);
    expect(oc.wygrana).toBe(true);
  });

  it('wyspa z kompletem nie przyjmie kolejnego mostu', () => {
    const p = trzyWKrzesle();
    const stany = new Int8Array([1, 0]);
    // skrajna wyspa ma jedynkę — pierwszy most już ją zamyka
    const wyrok = L.czyRuchDozwolony(p, stany, 0, 2);
    expect(wyrok.ok).toBe(false);
    expect(wyrok.powod).toMatch(/komplet/i);
    expect(wyrok.wadliwaWyspa).toBe(0);
    // a środkowa (dwójka) wciąż ma zapas
    expect(L.czyRuchDozwolony(p, stany, 1, 1).ok).toBe(true);
  });

  it('sieć dwóch kawałków to jeszcze nie zwycięstwo', () => {
    const p = L.zbudujPlansze(6, 2, [
      { x: 0, y: 0, n: 1 },
      { x: 1, y: 0, n: 1 },
      { x: 4, y: 0, n: 1 },
      { x: 5, y: 0, n: 1 },
    ]);
    const stany = new Int8Array([1, 0, 1]);
    const oc = L.ocen(p, stany);
    expect(oc.pelne).toHaveLength(4);
    expect(oc.skladowe.liczba).toBe(2);
    expect(oc.wygrana).toBe(false);
  });

  it('przekroczenie liczby jest błędem, nie stanem końcowym', () => {
    const p = trzyWKrzesle();
    const stany = new Int8Array([2, 1]);
    const oc = L.ocen(p, stany);
    expect(oc.nadmiar).toContain(0);
    expect(oc.wygrana).toBe(false);
  });
});

describe('solver', () => {
  it('znajduje rozwiązanie prostej planszy', () => {
    const p = trzyWKrzesle();
    const rozw = L.znajdzRozwiazanie(p, null);
    expect(rozw).not.toBeNull();
    expect(L.ocen(p, rozw as Int8Array).wygrana).toBe(true);
  });

  it('na drabince widzi, że rozwiązania są dwa', () => {
    const p = drabinkaDwoista();
    expect(L.liczbaRozwiazan(p, null)).toBe(2);
  });

  it('na planszy z sumą nieparzystą nie znajduje niczego', () => {
    const p = L.zbudujPlansze(3, 3, [
      { x: 0, y: 0, n: 2 },
      { x: 1, y: 0, n: 3 },
      { x: 2, y: 0, n: 2 },
      { x: 0, y: 2, n: 2 },
      { x: 1, y: 2, n: 2 },
      { x: 2, y: 2, n: 2 },
    ]);
    expect(L.liczbaRozwiazan(p, null)).toBe(0);
  });

  it('szanuje mosty już postawione przez gracza', () => {
    const p = drabinkaDwoista();
    const start = new Int8Array(p.pary.length).fill(-1);
    start[0] = 2; // wariant, w którym górny poziom idzie podwójnie
    const rozw = L.znajdzRozwiazanie(p, start);
    expect(rozw).not.toBeNull();
    expect(rozw![0]).toBe(2);
    expect(L.ocen(p, rozw as Int8Array).wygrana).toBe(true);
  });

  it('mówi „sprzeczność", gdy gracz przekroczył liczbę na starcie', () => {
    const p = trzyWKrzesle();
    const start = new Int8Array([2, 2]);
    const wynik = L.solver(p, start, { maxRozwiazan: 1 });
    expect(wynik.status).toBe('sprzecznosc');
    expect(wynik.rozwiazania).toHaveLength(0);
  });

  it('nie myli się co do liczby rozwiązań — przeciwko brute force', () => {
    let sprawdzone = 0;
    for (let i = 0; i < 25; i++) {
      const wynik = L.generuj('latwy', 'brute-' + i);
      if (!wynik) continue;
      const bf = bruteForce(wynik.plansza);
      if (!bf) continue;
      sprawdzone++;
      expect(L.liczbaRozwiazan(wynik.plansza, null, { limit: 500000 })).toBe(bf.liczba);
    }
    expect(sprawdzone).toBeGreaterThan(10);
  });

  it('ogranicza się budżetem węzłów, nie wisi w nieskończoność', () => {
    const p = drabinkaDwoista();
    const wynik = L.solver(p, null, { maxRozwiazan: 2, limit: 1 });
    expect(['limit', 'ok', 'wyczerpany']).toContain(wynik.status);
    expect(wynik.wezly).toBeLessThanOrEqual(2);
  });
});

describe('generator', () => {
  for (const id of L.KOLEJNOSC_POZIOMOW) {
    it(`${id}: osiem zagadek pod rząd jest poprawnych i jednoznacznych`, () => {
      const poziom = L.POZIOMY[id];
      for (let i = 0; i < 8; i++) {
        const wynik = L.generuj(id, `test-${id}-${i}`) as WynikGeneratora;
        expect(wynik, `brak zagadki dla ${id}/${i}`).toBeTruthy();
        const { plansza, rozwiazanie } = wynik;

        // rozmiar wysp zgodny z tabelą trudności
        expect(plansza.islands.length).toBeGreaterThanOrEqual(poziom.minW);
        expect(plansza.islands.length).toBeLessThanOrEqual(poziom.maxW);

        // liczby wzięte z rozwiązania: od 1 do 8 (cztery kierunki po dwa mosty)
        for (const w of plansza.islands) {
          expect(w.n).toBeGreaterThanOrEqual(1);
          expect(w.n).toBeLessThanOrEqual(8);
        }

        // to, co ułożył generator, jest zwycięskie według zasad — i nie ma krzyża
        const oc = L.ocen(plansza, rozwiazanie);
        expect(oc.krzyze).toHaveLength(0);
        expect(oc.nadmiar).toHaveLength(0);
        expect(oc.skladowe.liczba).toBe(1);
        expect(oc.wygrana).toBe(true);

        // solver dowodzi, że rozwiązanie jest jedno
        expect(wynik.unikalna, `generator nie udowodnił jednoznaczności ${id}/${i}`).toBe(true);
        expect(L.liczbaRozwiazan(plansza, null, { limit: 400000 })).toBe(1);
      }
    });
  }

  it('ta sama seed daje tę samą zagadkę co do mostu', () => {
    const a = L.generuj('sredni', 'ziarno-stale');
    const b = L.generuj('sredni', 'ziarno-stale');
    expect(a && b && L.teSameStany(a.rozwiazanie, b.rozwiazanie)).toBe(true);
    const innA = L.generuj('sredni', 'ziarno-inne');
    expect(innA && a && L.teSameStany(innA.rozwiazanie, a.rozwiazanie)).toBe(false);
  });

  it('plansza mieści się w siatce i nie sadza dwóch wysp na jednym polu', () => {
    const wynik = L.generuj('trudny', 'siatka') as WynikGeneratora;
    const pola = new Set<string>();
    for (const w of wynik.plansza.islands) {
      expect(w.x).toBeGreaterThanOrEqual(0);
      expect(w.y).toBeGreaterThanOrEqual(0);
      expect(w.x).toBeLessThan(wynik.plansza.cols);
      expect(w.y).toBeLessThan(wynik.plansza.rows);
      const klucz = w.x + ',' + w.y;
      expect(pola.has(klucz)).toBe(false);
      pola.add(klucz);
    }
  });

  it('wyspa bez sąsiada w linii nie ma prawa trafić na planszę', () => {
    for (let i = 0; i < 6; i++) {
      const wynik = L.generuj('ekspert', 'samotna-' + i) as WynikGeneratora;
      for (const w of wynik.plansza.islands) {
        expect(wynik.plansza.poWyspie[w.i].length).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('podpowiedzi', () => {
  it('na pustej planszy wskazują most, który jest w rozwiązaniu', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-1') as WynikGeneratora;
    const stany = L.pusteStany(wynik.plansza);
    const wskaz = L.podpowiedz(wynik.plansza, stany);
    expect(['most', 'spojnosc']).toContain(wskaz.typ);
    expect(wskaz.para).toBeTypeOf('number');
    expect(wynik.rozwiazanie[wskaz.para as number]).toBeGreaterThan(0);
    expect(wskaz.wiadomosc.length).toBeGreaterThan(10);
  });

  it('krzyczą na wyspę, której ktoś dołożył za dużo mostów', () => {
    // stan złożony ręcznie: w grze pilnuje tego czyRuchDozwolony, ale
    // podpowiedź musi rozpoznawać taki układ choćby z uszkodzonego zapisu
    const p = drabinkaDwoista();
    const stany = L.pusteStany(p);
    stany[0] = 2; // 0—1 w poziomie
    stany[2] = 1; // 1—2 w poziomie
    stany[3] = 1; // 1—4 w pionie: wyspa 1 ma cztery mosty przy liczbie 3
    expect(L.ocen(p, stany).nadmiar).toContain(1);
    const wskaz = L.podpowiedz(p, stany);
    expect(wskaz.typ).toBe('blad');
    expect(wskaz.wiadomosc).toMatch(/za dużo/);
    expect(wskaz.wyspa).toBe(1);
  });

  it('krzyczą na mosty, które się przecinają', () => {
    const p = krzyzPlansza();
    const stany = new Int8Array([1, 1]);
    const wskaz = L.podpowiedz(p, stany);
    expect(wskaz.typ).toBe('blad');
    expect(wskaz.para).toBe(0);
    expect(wskaz.para2).toBe(1);
    expect(wskaz.wiadomosc).toMatch(/przecin/i);
  });

  it('ostrzegają, gdy obecny most odcina drogę do rozwiązania', () => {
    // drabinka ma dwa rozwiązania; podwójny słupek 1—4 nie mieści się w żadnym
    const p = drabinkaDwoista();
    const stany = L.pusteStany(p);
    stany[3] = 2;
    expect(L.liczbaRozwiazan(p, L.kotwice(stany))).toBe(0);
    const wskaz = L.podpowiedz(p, stany);
    expect(wskaz.typ).toBe('dzadka');
    expect(wskaz.wiadomosc).toMatch(/cofnij|odcin/i);
  });

  it('mówią „gotowe", gdy plansza jest domknięta', () => {
    const wynik = L.generuj('latwy', 'podpowiedz-4') as WynikGeneratora;
    const wskaz = L.podpowiedz(wynik.plansza, wynik.rozwiazanie);
    expect(wskaz.typ).toBe('gotowe');
  });
});

describe('codzienna zagadka', () => {
  it('ta sama data znaczy ta sama zagadka', () => {
    const dzien = '2026-01-04';
    const a = L.generuj(L.poziomDzienny(dzien), L.ziarnoDzienne(dzien));
    const b = L.generuj(L.poziomDzienny(dzien), L.ziarnoDzienne(dzien));
    expect(a && b && L.teSameStany(a.rozwiazanie, b.rozwiazanie)).toBe(true);
  });

  it('następny dzień to już inna zagadka', () => {
    const a = L.generuj(L.poziomDzienny('2026-01-04'), L.ziarnoDzienne('2026-01-04'));
    const b = L.generuj(L.poziomDzienny('2026-01-05'), L.ziarnoDzienne('2026-01-05'));
    expect(a && b).toBeTruthy();
    expect(L.teSameStany(a!.rozwiazanie, b!.rozwiazanie)).toBe(false);
  });

  it('klucz i numer dnia są porządkowe', () => {
    expect(L.kluczDnia(new Date(2026, 0, 4))).toBe('2026-01-04');
    expect(L.numerDnia(new Date(2026, 0, 5))).toBe(L.numerDnia(new Date(2026, 0, 4)) + 1);
    expect(L.KOLEJNOSC_POZIOMOW).toContain(L.poziomDzienny('2026-01-04'));
  });
});

describe('zapis i drobiazgi', () => {
  it('plansza przeżywa rundę przez JSON', () => {
    const wynik = L.generuj('sredni', 'zapis-1') as WynikGeneratora;
    const odtworzona = L.odczytajPlansze(JSON.parse(JSON.stringify(L.serializujPlansze(wynik.plansza))));
    expect(odtworzona).not.toBeNull();
    expect(odtworzona!.islands).toHaveLength(wynik.plansza.islands.length);
    expect(odtworzona!.pary).toHaveLength(wynik.plansza.pary.length);
    expect(
      odtworzona!.islands.every((w, i) => w.n === wynik.plansza.islands[i].n && w.x === wynik.plansza.islands[i].x),
    ).toBe(true);
    // to ta sama zagadka: rozwiązanie pasuje co do mostu
    expect(L.ocen(odtworzona!, wynik.rozwiazanie).wygrana).toBe(true);
  });

  it('odczyt zgadza się na brak danych zamiast wywalić aplikację', () => {
    expect(L.odczytajPlansze(null)).toBeNull();
    expect(L.odczytajPlansze({})).toBeNull();
  });

  it('gwiazdki: bez podpowiedzi i w tempie to trzy, z podpowiedzią to jedna', () => {
    expect(L.gwiazdki({ wygrana: true, czas: 60, par: 120, podpowiedzi: 0 })).toBe(3);
    expect(L.gwiazdki({ wygrana: true, czas: 400, par: 120, podpowiedzi: 0 })).toBe(2);
    expect(L.gwiazdki({ wygrana: true, czas: 60, par: 120, podpowiedzi: 1 })).toBe(2);
    expect(L.gwiazdki({ wygrana: true, czas: 60, par: 120, podpowiedzi: 2 })).toBe(1);
    expect(L.gwiazdki({ wygrana: false, czas: 60, par: 120, podpowiedzi: 0 })).toBe(0);
  });

  it('czas wzorcowy rośnie z liczbą wysp, a format jest minutowy', () => {
    const mala = L.zbudujPlansze(4, 4, [{ x: 0, y: 0, n: 1 }]);
    const duza = L.zbudujPlansze(9, 9, [
      { x: 0, y: 0, n: 1 },
      { x: 8, y: 8, n: 1 },
    ]);
    expect(L.czasWzorcowy(duza)).toBeGreaterThan(L.czasWzorcowy(mala));
    expect(L.formatCzas(0)).toBe('0:00');
    expect(L.formatCzas(75)).toBe('1:15');
    expect(L.formatCzas(600)).toBe('10:00');
  });
});
