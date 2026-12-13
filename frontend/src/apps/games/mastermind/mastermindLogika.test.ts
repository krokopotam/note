import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../mastermind.html?raw';

/**
 * Testy logiki Masterminda — silnika znaczników, generatora kodu,
 * podpowiedzi, punktacji i statystyk.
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
    throw new Error('W mastermind.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)');
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

const L = wczytajLogike(zrodloGry);

interface Kolor {
  nazwa: string;
  kolor: string;
  symbolKolor: string;
}

interface Paleta {
  id: string;
  nazwa: string;
  kolory: Kolor[];
}

interface Poziom {
  nazwa: string;
  dlugosc: number;
  kolory: number;
  proby: number;
}

interface Ocena {
  czarne: number;
  biale: number;
}

interface Podpowiedz {
  typ: 'kolor' | 'wiecej' | 'pozycja' | 'rozne';
  kolor?: number | null;
  pozycja?: number;
  liczba?: number;
  jest?: boolean;
}

interface StatystykiTrybu {
  gry: number;
  wygrane: number;
  przegrane: number;
  punkty: number;
  podpowiedzi: number;
  najlepszyCzas: Record<string, number>;
  sumaProb: number;
  liczbaProb: number;
  seria: number;
  seriaNajdluzsza: number;
}

interface Logika {
  POZIOMY: Record<string, Poziom>;
  KOLEJNOSC_POZIOMOW: string[];
  TRYBY: Array<{ id: string; nazwa: string }>;
  PALETY: Paleta[];
  SYMBOLE: string[];
  BAZY_PUNKTOW: Record<string, number>;
  TYPY_PODPOWIEDZI: string[];
  rngKrypto(): () => number;
  rngZiarna(ziarno: string | number): () => number;
  losujCalkowite(rng: () => number, gora: number): number;
  sprawdzKonfiguracja(o: { dlugosc: number; liczbaKolorow: number; powtorki: boolean }): { ok: boolean; powod?: string };
  generujKod(o: { dlugosc: number; liczbaKolorow: number; powtorki: boolean }, rng?: () => number): number[];
  konfiguracjaWyzwania(rng?: () => number): { tryb: string; dlugosc: number; liczbaKolorow: number; maxProb: number; powtorki: boolean };
  ocen(propozycja: number[], kod: number[]): Ocena;
  podpowiedz(kod: number[], liczbaKolorow: number, rng?: () => number, unikaj?: string): Podpowiedz;
  sygnaturaPodpowiedzi(h: Podpowiedz): string;
  punkty(o: {
    tryb: string;
    poziom: string;
    maxProb: number;
    probyUzyte: number;
    czasMs: number;
    podpowiedzi: number;
  }): number;
  formatCzas(ms: number): string;
  noweStatystykiTrybu(): StatystykiTrybu;
  procentWygranych(wygrane: number, gry: number): number;
  sredniaProb(suma: number, liczba: number): number | null;
}

/** Pomocniczy, odtwarzalny RNG do testów losowych. */
const rng = () => L.rngZiarna('testy-mastermind');

describe('blok logiki', () => {
  it('jest w pliku gry i wykonuje się bez dokumentu', () => {
    expect(L).toBeTruthy();
    expect(typeof L.ocen).toBe('function');
  });
});

describe('parametry rozgrywki (spec §3)', () => {
  it('poziomy mają dokładnie tabselowe wartości', () => {
    expect(L.POZIOMY.latwy).toMatchObject({ dlugosc: 3, kolory: 5, proby: 10 });
    expect(L.POZIOMY.normalny).toMatchObject({ dlugosc: 4, kolory: 6, proby: 10 });
    expect(L.POZIOMY.trudny).toMatchObject({ dlugosc: 5, kolory: 7, proby: 10 });
    expect(L.POZIOMY.ekspert).toMatchObject({ dlugosc: 6, kolory: 8, proby: 12 });
    expect(L.KOLEJNOSC_POZIOMOW).toEqual(['latwy', 'normalny', 'trudny', 'ekspert']);
  });

  it('klasyczny Mastermind to Normalny: 4 pozycje, 6 kolorów, 10 prób', () => {
    expect(L.POZIOMY.normalny.dlugosc).toBe(4);
    expect(L.POZIOMY.normalny.kolory).toBe(6);
    expect(L.POZIOMY.normalny.proby).toBe(10);
  });

  it('na każdym poziomie kolorów jest ≥ pozycji (tryb bez powtórek działa wszędzie)', () => {
    for (const id of L.KOLEJNOSC_POZIOMOW) {
      const p = L.POZIOMY[id];
      expect(p.kolory).toBeGreaterThanOrEqual(p.dlugosc);
    }
  });

  it('są trzy tryby i dwie ośmiekolorowe palety z ośmioma symbolami', () => {
    expect(L.TRYBY.map((t) => t.id)).toEqual(['klasyczny', 'bezPowtorzen', 'wyzwanie']);
    expect(L.PALETY).toHaveLength(2);
    for (const paleta of L.PALETY) {
      expect(paleta.kolory).toHaveLength(8);
      for (const k of paleta.kolory) {
        expect(k.nazwa).toBeTruthy();
        expect(k.kolor).toMatch(/^#[0-9a-f]{6}$/i);
        expect(k.symbolKolor).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
    expect(L.SYMBOLE).toHaveLength(8);
  });
});

describe('FeedbackEngine.ocen — trafienia idealne i częściowe (spec §7)', () => {
  it('liczy przykład ze specyfikacji: 1 czarny, 2 białe', () => {
    // kod: czerwony, czerwony, niebieski, zielony
    // propozycja: czerwony, niebieski, czerwony, żółty
    const o = L.ocen([0, 1, 0, 3], [0, 0, 1, 2]);
    expect(o).toEqual({ czarne: 1, biale: 2 });
  });

  it('pełne trafienie to same czarne', () => {
    expect(L.ocen([2, 0, 3, 1], [2, 0, 3, 1])).toEqual({ czarne: 4, biale: 0 });
    expect(L.ocen([7], [7])).toEqual({ czarne: 1, biale: 0 });
  });

  it('same kolory na złych miejscach to same białe', () => {
    expect(L.ocen([1, 2, 3, 0], [0, 1, 2, 3])).toEqual({ czarne: 0, biale: 4 });
    expect(L.ocen([2, 0, 3, 1], [0, 1, 2, 3])).toEqual({ czarne: 0, biale: 4 });
  });

  it('brak wspólnych kolorów to zero znaczników', () => {
    expect(L.ocen([4, 5, 6, 7], [0, 1, 2, 3])).toEqual({ czarne: 0, biale: 0 });
  });

  it('powtarzające się kolory nie są zaliczane podwójnie', () => {
    // cztery powtórzone po dwa — każdy kolor pasuje, ale tylko po tyle, ile jest w kodzie
    expect(L.ocen([1, 1, 0, 0], [0, 0, 1, 1])).toEqual({ czarne: 0, biale: 4 });
    // kod ma trzy zera; propozycja dwa zera na swoich miejscach + jedynkę
    expect(L.ocen([0, 0, 1, 1], [0, 0, 0, 1])).toEqual({ czarne: 3, biale: 0 });
    // dwójki z propozycji pokrywają się z jedną dwójką kodu, reszta z zer
    expect(L.ocen([2, 2, 0, 0], [0, 0, 1, 2])).toEqual({ czarne: 0, biale: 3 });
    // jedna idealna, reszta kolorów spoza kodu
    expect(L.ocen([0, 1, 1, 1], [0, 0, 0, 0])).toEqual({ czarne: 1, biale: 0 });
  });

  it('suma czarnych i białych = suma minimów wystąpień (400 losowych przypadków)', () => {
    const r = rng();
    for (let i = 0; i < 400; i++) {
      const n = 1 + L.losujCalkowite(r, 7);
      const kolory = 1 + L.losujCalkowite(r, 8);
      const kod: number[] = [];
      const prop: number[] = [];
      for (let j = 0; j < n; j++) {
        kod.push(L.losujCalkowite(r, kolory));
        prop.push(L.losujCalkowite(r, kolory));
      }
      const o = L.ocen(prop, kod);

      const licznikKod: Record<number, number> = {};
      const licznikProp: Record<number, number> = {};
      for (const k of kod) licznikKod[k] = (licznikKod[k] || 0) + 1;
      for (const k of prop) licznikProp[k] = (licznikProp[k] || 0) + 1;
      let sumaMin = 0;
      for (const k of Object.keys(licznikKod)) {
        sumaMin += Math.min(licznikKod[Number(k)], licznikProp[Number(k)] || 0);
      }
      let czarne = 0;
      for (let j = 0; j < n; j++) if (kod[j] === prop[j]) czarne++;

      expect(o.czarne).toBe(czarne);
      expect(o.czarne + o.biale).toBe(sumaMin);
      expect(o.czarne).toBeLessThanOrEqual(n);
      expect(o.biale).toBeLessThanOrEqual(n);
    }
  });

  it('wynik jest symetryczny: zamiana propozycji z kodem nie zmienia liczb', () => {
    const r = rng();
    for (let i = 0; i < 200; i++) {
      const n = 2 + L.losujCalkowite(r, 5);
      const kod: number[] = [];
      const prop: number[] = [];
      for (let j = 0; j < n; j++) {
        kod.push(L.losujCalkowite(r, 5));
        prop.push(L.losujCalkowite(r, 5));
      }
      const a = L.ocen(prop, kod);
      const b = L.ocen(kod, prop);
      expect(a).toEqual(b);
    }
  });

  it('odrzuca rozjechane długości i puste tablice', () => {
    expect(() => L.ocen([0, 1], [0])).toThrow();
    expect(() => L.ocen([], [])).toThrow();
    expect(() => L.ocen('01' as unknown as number[], [0, 1])).toThrow();
  });
});

describe('CodeGenerator (spec §13)', () => {
  it('generuje kody o poprawnej długości i w zakresie palety', () => {
    for (const id of L.KOLEJNOSC_POZIOMOW) {
      const p = L.POZIOMY[id];
      for (let i = 0; i < 20; i++) {
        const kod = L.generujKod(
          { dlugosc: p.dlugosc, liczbaKolorow: p.kolory, powtorki: true },
          L.rngZiarna('gen-' + id + '-' + i),
        );
        expect(kod).toHaveLength(p.dlugosc);
        for (const k of kod) {
          expect(k).toBeGreaterThanOrEqual(0);
          expect(k).toBeLessThan(p.kolory);
        }
      }
    }
  });

  it('bez powtórek nie duplikuje koloru (100 losowań na poziom)', () => {
    for (const id of L.KOLEJNOSC_POZIOMOW) {
      const p = L.POZIOMY[id];
      for (let i = 0; i < 100; i++) {
        const kod = L.generujKod(
          { dlugosc: p.dlugosc, liczbaKolorow: p.kolory, powtorki: false },
          L.rngZiarna('bez-powt-' + id + '-' + i),
        );
        expect(new Set(kod).size).toBe(p.dlugosc);
      }
    }
  });

  it('to samo ziarno daje ten sam kod (powtarzalność testów)', () => {
    const a = L.generujKod({ dlugosc: 5, liczbaKolorow: 7, powtorki: true }, L.rngZiarna('ziarno-1'));
    const b = L.generujKod({ dlugosc: 5, liczbaKolorow: 7, powtorki: true }, L.rngZiarna('ziarno-1'));
    expect(a).toEqual(b);
  });

  it('domyślny generator (crypto) zwraca poprawny kod bez wstrzykiwanego rng', () => {
    const kod = L.generujKod({ dlugosc: 4, liczbaKolorow: 6, powtorki: true });
    expect(kod).toHaveLength(4);
    for (const k of kod) expect(k).toBeGreaterThanOrEqual(0);
    for (const k of kod) expect(k).toBeLessThan(6);
  });

  it('rozkład kolorów jest równomierny (20 000 losowań, 5 kolorów)', () => {
    const r = L.rngKrypto();
    const zliczenie = [0, 0, 0, 0, 0];
    for (let i = 0; i < 20000; i++) zliczenie[L.losujCalkowite(r, 5)]++;
    const oczekiwane = 4000;
    for (const n of zliczenie) {
      // 20k losowań: błąd standardowy ~63; 6 sigma zapas
      expect(Math.abs(n - oczekiwane)).toBeLessThan(380);
    }
  });

  it('odrzuca konfigurację bez powtórek z za mało kolorami', () => {
    expect(() => L.generujKod({ dlugosc: 5, liczbaKolorow: 4, powtorki: false })).toThrow();
    expect(() => L.generujKod({ dlugosc: 0, liczbaKolorow: 6, powtorki: true })).toThrow();
    expect(() => L.generujKod({ dlugosc: 4, liczbaKolorow: 9, powtorki: true })).toThrow();
  });
});

describe('sprawdzKonfiguracja i tryb Wyzwanie (spec §14)', () => {
  it('bez powtórzeń wymaga kolorów ≥ pozycji', () => {
    expect(L.sprawdzKonfiguracja({ dlugosc: 5, liczbaKolorow: 5, powtorki: false }).ok).toBe(true);
    const zle = L.sprawdzKonfiguracja({ dlugosc: 5, liczbaKolorow: 4, powtorki: false });
    expect(zle.ok).toBe(false);
    expect(zle.powod).toBeTruthy();
    expect(L.sprawdzKonfiguracja({ dlugosc: 5, liczbaKolorow: 4, powtorki: true }).ok).toBe(true);
  });

  it('Wyzwanie mieści się w granicach i ma sens (300 losowań)', () => {
    for (let i = 0; i < 300; i++) {
      const k = L.konfiguracjaWyzwania(L.rngZiarna('wyz-' + i));
      expect(k.tryb).toBe('wyzwanie');
      expect(k.dlugosc).toBeGreaterThanOrEqual(3);
      expect(k.dlugosc).toBeLessThanOrEqual(6);
      expect(k.liczbaKolorow).toBeGreaterThanOrEqual(k.dlugosc);
      expect(k.liczbaKolorow).toBeLessThanOrEqual(8);
      expect(k.maxProb).toBeGreaterThanOrEqual(10);
      expect(k.maxProb).toBeLessThanOrEqual(14);
      expect(k.powtorki).toBe(true);
      // konfiguracja musi przechodzić walidację i dawać się zasilić kodem
      expect(L.sprawdzKonfiguracja(k).ok).toBe(true);
      expect(L.generujKod(k, L.rngZiarna('wyz-kod-' + i))).toHaveLength(k.dlugosc);
    }
  });
});

describe('HintSystem — podpowiedzi prawdziwe i niesprzeczne (spec §10)', () => {
  it('zwraca tylko znane typy', () => {
    const r = rng();
    const kod = [0, 1, 2, 3];
    for (let i = 0; i < 50; i++) {
      const h = L.podpowiedz(kod, 6, r);
      expect(L.TYPY_PODPOWIEDZI).toContain(h.typ);
    }
  });

  it('każdy typ mówi prawdę o kodzie (300 losowych kodów)', () => {
    const r = rng();
    for (let i = 0; i < 300; i++) {
      const dlugosc = 3 + L.losujCalkowite(r, 4);
      const liczbaKolorow = dlugosc + L.losujCalkowite(r, 9 - dlugosc);
      const powtorki = r() < 0.5;
      const kod = L.generujKod({ dlugosc, liczbaKolorow, powtorki }, r);

      for (let j = 0; j < 6; j++) {
        const h = L.podpowiedz(kod, liczbaKolorow, r);
        if (h.typ === 'kolor') {
          expect(h.jest).toBe(kod.includes(h.kolor as number));
        } else if (h.typ === 'wiecej') {
          if (h.kolor !== null && h.kolor !== undefined) {
            expect(kod.filter((k) => k === h.kolor).length).toBeGreaterThanOrEqual(2);
          } else {
            // jeśli twierdzi, że nic się nie powtarza, to naprawdę nic się nie powtarza
            for (const k of kod) expect(kod.filter((x) => x === k).length).toBeLessThan(2);
          }
        } else if (h.typ === 'pozycja') {
          expect(kod[h.pozycja as number]).toBe(h.kolor);
          expect(h.pozycja as number).toBeGreaterThanOrEqual(0);
          expect(h.pozycja as number).toBeLessThan(dlugosc);
        } else if (h.typ === 'rozne') {
          expect(h.liczba).toBe(new Set(kod).size);
        }
      }
    }
  });

  it('podpowiedź nie zdradza całego kodu za jednym razem', () => {
    // pojedyncza podpowiedź to jedna informacja: jeden kolor, jedna pozycja,
    // jedna liczba — nigdy mapa pozycji
    const r = rng();
    for (let i = 0; i < 100; i++) {
      const kod = L.generujKod({ dlugosc: 5, liczbaKolorow: 7, powtorki: true }, r);
      const h = L.podpowiedz(kod, 7, r);
      const klucze = Object.keys(h).filter((k) => k !== 'typ');
      expect(klucze.length).toBeLessThanOrEqual(2);
    }
  });

  it('stara się nie powtarzać tej samej podpowiedzi (unikaj)', () => {
    const r = rng();
    const kod = [0, 1, 2, 3, 4, 5];
    // wymuśmy pierwszą sygnaturę typu „rozne" i sprawdź, że kolejna jest inna,
    // whenever to w ogóle możliwe (kody 6-różne mają wiele możliwych typów)
    let pierwsza: Podpowiedz | null = null;
    for (let i = 0; i < 40 && !pierwsza; i++) {
      const h = L.podpowiedz(kod, 6, r);
      if (h.typ === 'rozne') pierwsza = h;
    }
    if (pierwsza) {
      const sygnatura = L.sygnaturaPodpowiedzi(pierwsza);
      const druga = L.podpowiedz(kod, 6, r, sygnatura);
      expect(L.sygnaturaPodpowiedzi(druga)).not.toBe(sygnatura);
    }
  });
});

describe('punktacja (spec §15)', () => {
  it('jest deterministyczna', () => {
    const o = { tryb: 'klasyczny', poziom: 'normalny', maxProb: 10, probyUzyte: 6, czasMs: 120000, podpowiedzi: 1 };
    expect(L.punkty(o)).toBe(L.punkty(o));
  });

  it('baza rośnie z poziomem trudności', () => {
    const o = { tryb: 'klasyczny', maxProb: 10, probyUzyte: 10, czasMs: 600000, podpowiedzi: 0 };
    const latwy = L.punkty({ ...o, poziom: 'latwy' });
    const normalny = L.punkty({ ...o, poziom: 'normalny' });
    const trudny = L.punkty({ ...o, poziom: 'trudny' });
    const ekspert = L.punkty({ ...o, poziom: 'ekspert' });
    expect(normalny).toBeGreaterThan(latwy);
    expect(trudny).toBeGreaterThan(normalny);
    expect(ekspert).toBeGreaterThan(trudny);
  });

  it('premia za mniej prób i szybszy czas, kara za podpowiedzi', () => {
    const baza = { tryb: 'klasyczny', poziom: 'normalny', maxProb: 10, czasMs: 1000, podpowiedzi: 0 };
    const jedna = L.punkty({ ...baza, probyUzyte: 1 });
    const dziesiec = L.punkty({ ...baza, probyUzyte: 10 });
    expect(jedna - dziesiec).toBe(9 * 25);

    const wolno = L.punkty({ ...baza, probyUzyte: 5, czasMs: 600000 });
    const szybko = L.punkty({ ...baza, probyUzyte: 5, czasMs: 1000 });
    expect(szybko).toBeGreaterThan(wolno);

    const bezPod = L.punkty({ tryb: 'klasyczny', poziom: 'latwy', maxProb: 10, probyUzyte: 5, czasMs: 1000, podpowiedzi: 0 });
    const zPod = L.punkty({ tryb: 'klasyczny', poziom: 'latwy', maxProb: 10, probyUzyte: 5, czasMs: 1000, podpowiedzi: 3 });
    expect(bezPod - zPod).toBe(120);
  });

  it('nie spada poniżej zera i Wyzwanie ma mnożnik 1,5', () => {
    const zero = L.punkty({ tryb: 'klasyczny', poziom: 'latwy', maxProb: 10, probyUzyte: 10, czasMs: 999000, podpowiedzi: 50 });
    expect(zero).toBe(0);
    // wyzwanie: baza 250, 1 próba zapasowa (+25), czas 0 (+600), bez kar → 875 × 1,5
    const wyz = L.punkty({ tryb: 'wyzwanie', poziom: 'latwy', maxProb: 10, probyUzyte: 9, czasMs: 0, podpowiedzi: 0 });
    expect(wyz).toBe(Math.round(875 * 1.5));
  });
});

describe('czas i statystyki (spec §12)', () => {
  it('formatCzas składa MM:SS z godzinami', () => {
    expect(L.formatCzas(0)).toBe('0:00');
    expect(L.formatCzas(999)).toBe('0:00');
    expect(L.formatCzas(65000)).toBe('1:05');
    expect(L.formatCzas(599000)).toBe('9:59');
    expect(L.formatCzas(3661000)).toBe('1:01:01');
    expect(L.formatCzas(-5)).toBe('0:00');
  });

  it('statystyki startują z zera i liczą się poprawnie', () => {
    const s = L.noweStatystykiTrybu();
    expect(s.gry).toBe(0);
    expect(s.wygrane).toBe(0);
    expect(s.przegrane).toBe(0);
    expect(s.najlepszyCzas).toEqual({});
    expect(s.seria).toBe(0);
    expect(L.procentWygranych(0, 0)).toBe(0);
    expect(L.procentWygranych(1, 3)).toBe(33.3);
    expect(L.sredniaProb(0, 0)).toBeNull();
    expect(L.sredniaProb(13, 4)).toBe(3.3);
  });
});
