import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../gomoku.html?raw';

/**
 * Testy logiki Gomoku — planszy, wykrywania zwycięstwa, oceny pozycji,
 * AI (trzy trudności), statystyk i wznawiania partii.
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
    throw new Error('W gomoku.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)');
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

interface TrudnoscParams {
  nazwa: string;
  glebokosc: number;
  kandydatow: number;
  szum: number;
}

interface Staty {
  gry: number;
  wygrane: number;
  przegrane: number;
  remisy: number;
  seria: number;
  najlepsza: number;
}

interface Zwyciestwo {
  gracz: number;
  linia: [number, number][];
}

interface Pole {
  x: number;
  y: number;
}

interface OdtworzonaPartia {
  plansza: number[];
  historia: number[];
  graczNaTuri: number;
  tryb: string;
  trudnosc: string;
}

interface Logika {
  ROZMIAR: number;
  PUSTE: number;
  CZARNE: number;
  BIALE: number;
  TRUDNOSCI: Record<string, TrudnoscParams>;
  idx(x: number, y: number): number;
  wGranicy(x: number, y: number): boolean;
  nowaPlansza(): number[];
  kopiujaPlansze(plansza: number[]): number[];
  drugi(gracz: number): number;
  mulberry32(zeno: number): () => number;
  zwyciestwo(plansza: number[], x: number, y: number, gracz: number): Zwyciestwo | null;
  remis(plansza: number[]): boolean;
  punktyLini(dlugosc: number, otwarte: number): number;
  ocenPunkt(plansza: number[], x: number, y: number, gracz: number): number;
  ocena(plansza: number[], gracz: number): number;
  kandydaci(plansza: number[], promien?: number): Pole[];
  wybierzRuch(plansza: number[], gracz: number, trudnosc: string, rng: () => number): Pole | null;
  walidujTrudnosc(k: string): string;
  walidujTryb(k: string): string;
  STATYSTYKI: {
    puste(): Staty;
    policz(s: Staty, wynik: string | null): Staty;
  };
  wynikDlaCzlowieku(tryb: string, zwyciezca: number, czyRemis: boolean): string | null;
  serializujPartii(dane: { historia: number[]; tryb: string; trudnosc: string }): {
    historia: number[];
    tryb: string;
    trudnosc: string;
  };
  deserializujPartii(dane: unknown): OdtworzonaPartia | null;
  storePobierz(
    store: { getItem(klucz: string): string | null },
    klucz: string,
    domyslny: unknown,
  ): unknown;
  storeZapisz(store: { setItem(klucz: string, wartosc: string): void }, klucz: string, wartosc: unknown): boolean;
}

const L = wczytajLogike(zrodloGry);

/** Plansza z/lista kamieni [x, y, kolor]. */
function planszaZ(kamienie: [number, number, number][]): number[] {
  const p = L.nowaPlansza();
  for (const [x, y, gracz] of kamienie) p[L.idx(x, y)] = gracz;
  return p;
}

const TRUDNOSCI = ['latwy', 'normalny', 'trudny'] as const;

/** Ruch AI albo jasny błąd testu — bez tego strict TS widziałby tu nullable. */
function ruchAI(ruch: Pole | null): Pole {
  if (!ruch) throw new Error('AI nie podała ruchu');
  return ruch;
}

describe('plansza i zwycięstwo', () => {
  it('nowa plansza ma 15×15 pustych pól', () => {
    const p = L.nowaPlansza();
    expect(p).toHaveLength(L.ROZMIAR * L.ROZMIAR);
    expect(p.every((pole) => pole === L.PUSTE)).toBe(true);
    expect(L.ROZMIAR).toBe(15);
  });

  it('zwycięstwo liczy się w poziomie, w pionie i po obu skosach', () => {
    const poziomo = planszaZ([[3, 7, 1], [4, 7, 1], [5, 7, 1], [6, 7, 1], [7, 7, 1]]);
    const zP = L.zwyciestwo(poziomo, 7, 7, 1);
    expect(zP).not.toBeNull();
    expect(zP?.linia).toHaveLength(5);
    expect(zP?.linia[0]).toEqual([3, 7]);
    expect(zP?.linia[4]).toEqual([7, 7]);

    const pionowo = planszaZ([[2, 10, 2], [2, 11, 2], [2, 12, 2], [2, 13, 2], [2, 14, 2]]);
    expect(L.zwyciestwo(pionowo, 2, 12, 2)?.linia).toHaveLength(5);

    const skos = planszaZ([[2, 2, 1], [3, 3, 1], [4, 4, 1], [5, 5, 1], [6, 6, 1]]);
    expect(L.zwyciestwo(skos, 4, 4, 1)).not.toBeNull();

    const przeciwny = planszaZ([[2, 12, 1], [3, 11, 1], [4, 10, 1], [5, 9, 1], [6, 8, 1]]);
    expect(L.zwyciestwo(przeciwny, 4, 10, 1)).not.toBeNull();
  });

  it('cztery to nie zwycięstwo, sześć to zwycięstwo (linia może być dłuższa)', () => {
    const cztery = planszaZ([[3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1]]);
    expect(L.zwyciestwo(cztery, 5, 3, 1)).toBeNull();
    const szesc = planszaZ([[2, 3, 1], [3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1], [7, 3, 1]]);
    expect(L.zwyciestwo(szesc, 4, 3, 1)?.linia).toHaveLength(6);
  });

  it('linia może dotykać krawędzi planszy i musi należeć do właściwego koloru', () => {
    const krawedz = planszaZ([[0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1]]);
    expect(L.zwyciestwo(krawedz, 0, 0, 1)?.linia).toHaveLength(5);
    expect(L.zwyciestwo(krawedz, 0, 0, 2)).toBeNull();
    // Puste pole i pole poza planszą też nie wygrywają.
    expect(L.zwyciestwo(krawedz, 9, 9, 1)).toBeNull();
    expect(L.zwyciestwo(krawedz, -1, 0, 1)).toBeNull();
    expect(L.zwyciestwo(krawedz, 15, 0, 1)).toBeNull();
  });

  it('remis to plansza bez ani jednego pustego pola', () => {
    const pelna = new Array(L.ROZMIAR * L.ROZMIAR).fill(L.CZARNE);
    expect(L.remis(pelna)).toBe(true);
    pelna[0] = L.PUSTE;
    expect(L.remis(pelna)).toBe(false);
  });
});

describe('ocena pozycji', () => {
  it('tablica wzorów rośnie z długością linii i otwartością końców', () => {
    expect(L.punktyLini(5, 0)).toBe(100000);
    expect(L.punktyLini(4, 2)).toBeGreaterThan(L.punktyLini(4, 1));
    // Zamknięta czwórka i otwarta trójka ważą tyle samo: obie są ruchem
    // wymuszającym blokadę, więc AI nie może preferować jednej nad drugą.
    expect(L.punktyLini(4, 1)).toBe(L.punktyLini(3, 2));
    expect(L.punktyLini(3, 2)).toBeGreaterThan(L.punktyLini(2, 2));
    expect(L.punktyLini(2, 2)).toBeGreaterThan(L.punktyLini(1, 2));
    // Linia zamknięta z obu stron nic nie warta.
    expect(L.punktyLini(4, 0)).toBe(0);
    expect(L.punktyLini(1, 0)).toBe(0);
  });

  it('pusta plansza jest zerem; czwórka wyceniona wyżej; obrona widzi zagrożenie', () => {
    const pusta = L.nowaPlansza();
    expect(L.ocena(pusta, L.CZARNE)).toBe(0);
    const czworka = planszaZ([[5, 7, 1], [6, 7, 1], [7, 7, 1], [8, 7, 1]]);
    expect(L.ocena(czworka, L.CZARNE)).toBeGreaterThan(L.ocena(pusta, L.CZARNE));
    expect(L.ocena(czworka, L.BIALE)).toBeLessThan(0);
  });

  it('ocenPunkt: zajęte pole dostaje zero, a pole przy kamieniu więcej niż izolowane', () => {
    const p = planszaZ([[7, 7, 1]]);
    expect(L.ocenPunkt(p, 7, 7, L.CZARNE)).toBe(0); // zajęte
    const przyKamieniu = L.ocenPunkt(p, 8, 7, L.CZARNE);
    const izolowane = L.ocenPunkt(p, 0, 0, L.CZARNE);
    expect(przyKamieniu).toBeGreaterThan(izolowane);
    // Stanie czarnego obok własnego kamienia jest warte więcej niż startowego.
    expect(przyKamieniu).toBeGreaterThan(0);
  });
});

describe('AI', () => {
  it('AI bierze wygrywający ruch na każdej trudności', () => {
    const p = planszaZ([
      [5, 5, 2], [6, 5, 2], [7, 5, 2], [8, 5, 2],
      [0, 0, 1], [1, 0, 1], [0, 1, 1], [14, 14, 1],
    ]);
    for (const trudnosc of TRUDNOSCI) {
      const ruch = ruchAI(L.wybierzRuch(p, 2, trudnosc, L.mulberry32(1)));
      const brzegi = (ruch.x === 4 && ruch.y === 5) || (ruch.x === 9 && ruch.y === 5);
      expect(brzegi).toBe(true);
    }
  });

  it('AI blokuje otwartą czwórkę przeciwnika na każdej trudności', () => {
    const p = planszaZ([
      [5, 7, 1], [6, 7, 1], [7, 7, 1], [8, 7, 1],
      [0, 14, 2], [1, 14, 2], [2, 13, 2], [13, 0, 2],
    ]);
    for (const trudnosc of TRUDNOSCI) {
      const ruch = ruchAI(L.wybierzRuch(p, 2, trudnosc, L.mulberry32(7)));
      const blokuje = (ruch.x === 4 && ruch.y === 7) || (ruch.x === 9 && ruch.y === 7);
      expect(blokuje).toBe(true);
    }
  });

  it('AI nigdy nie gra na zajętym polu ani spoza planszy', () => {
    const rng = L.mulberry32(99);
    for (let proba = 0; proba < 12; proba++) {
      const p = L.nowaPlansza();
      const ile = 4 + Math.floor(rng() * 40);
      for (let i = 0; i < ile; i++) {
        const x = Math.floor(rng() * L.ROZMIAR);
        const y = Math.floor(rng() * L.ROZMIAR);
        p[L.idx(x, y)] = i % 2 === 0 ? 1 : 2;
      }
      const gracz = proba % 2 === 0 ? 1 : 2;
      const trudnosc = TRUDNOSCI[proba % 3];
      const ruch = ruchAI(L.wybierzRuch(p, gracz, trudnosc, L.mulberry32(proba)));
      expect(L.wGranicy(ruch.x, ruch.y)).toBe(true);
      expect(p[L.idx(ruch.x, ruch.y)]).toBe(L.PUSTE);
    }
  });

  it('kandydaci: pusta plansza daje środek, a z kamieniami tylko puste pola w pobliżu', () => {
    const srodek = L.kandydaci(L.nowaPlansza());
    expect(srodek).toHaveLength(1);
    expect(srodek[0]).toEqual({ x: 7, y: 7 });

    const p = planszaZ([[7, 7, 1], [8, 8, 2]]);
    const cand = L.kandydaci(p, 2);
    expect(cand.length).toBeGreaterThan(0);
    for (const c of cand) {
      expect(L.wGranicy(c.x, c.y)).toBe(true);
      expect(p[L.idx(c.x, c.y)]).toBe(L.PUSTE);
    }
  });

  it('ta sama pozycja i to samo ziarno dają ten sam ruch (trudność deterministyczna)', () => {
    const p = planszaZ([
      [7, 7, 1], [8, 8, 1], [6, 6, 2], [8, 6, 2], [9, 9, 1],
    ]);
    const a = L.wybierzRuch(p, 2, 'normalny', L.mulberry32(123));
    const b = L.wybierzRuch(p, 2, 'normalny', L.mulberry32(999));
    expect(a).toEqual(b);
  });

  it('Trudny AI mieści się w limicie czasu ruchu', () => {
    const rng = L.mulberry32(2026);
    const p = L.nowaPlansza();
    for (let i = 0; i < 24; i++) {
      const x = 3 + Math.floor(rng() * 9);
      const y = 3 + Math.floor(rng() * 9);
      if (p[L.idx(x, y)] === L.PUSTE) p[L.idx(x, y)] = i % 2 === 0 ? 1 : 2;
    }
    const start = Date.now();
    const ruch = L.wybierzRuch(p, 1, 'trudny', rng);
    const koszt = Date.now() - start;
    expect(ruch).not.toBeNull();
    expect(koszt).toBeLessThan(1500);
  });

  it('pełna partia AI kontra AI kończy się bez wyjątków i mieści się w 225 ruchach', () => {
    const p = L.nowaPlansza();
    const rng = L.mulberry32(20261213);
    let gracz = 1;
    let ruchy = 0;
    let zwyciezca = 0;
    while (ruchy < L.ROZMIAR * L.ROZMIAR) {
      const trudnosc = gracz === 1 ? 'trudny' : 'normalny';
      const ruch = L.wybierzRuch(p, gracz, trudnosc, rng);
      if (!ruch) break;
      p[L.idx(ruch.x, ruch.y)] = gracz;
      const z = L.zwyciestwo(p, ruch.x, ruch.y, gracz);
      if (z) {
        zwyciezca = gracz;
        break;
      }
      gracz = L.drugi(gracz);
      ruchy++;
    }
    expect(ruchy).toBeLessThanOrEqual(225);
    // Rozstrzygnięta partia albo pełna plansza (remis) — obie sytuacje są OK.
    // Jeśli ktoś wygrał, plansza z pewnością nie jest jeszcze pełna.
    if (zwyciezca !== 0) {
      expect(p.filter((pole) => pole !== L.PUSTE).length).toBeLessThan(225);
    }
  });
});

describe('trudność, tryb i statystyki', () => {
  it('walidatory znają swoje klucze, a dziwny klucz spada na wartość domyślną', () => {
    expect(L.walidujTrudnosc('trudny')).toBe('trudny');
    expect(L.walidujTrudnosc('czymkolwiek')).toBe('normalny');
    expect(L.walidujTryb('gracz')).toBe('gracz');
    expect(L.walidujTryb(undefined as unknown as string)).toBe('komputer');
    expect(Object.keys(L.TRUDNOSCI)).toEqual(['latwy', 'normalny', 'trudny']);
  });

  it('statystyki: liczniki, serie i gra dwóch osób liczy się tylko jako gra', () => {
    let s = L.STATYSTYKI.puste();
    s = L.STATYSTYKI.policz(s, 'wygrana');
    s = L.STATYSTYKI.policz(s, 'wygrana');
    s = L.STATYSTYKI.policz(s, null);
    s = L.STATYSTYKI.policz(s, 'przegrana');
    expect(s.gry).toBe(4);
    expect(s.wygrane).toBe(2);
    expect(s.przegrane).toBe(1);
    expect(s.seria).toBe(0);
    expect(s.najlepsza).toBe(2);
    s = L.STATYSTYKI.policz(s, 'remis');
    expect(s.remisy).toBe(1);
    expect(s.seria).toBe(0);
    expect(s.najlepsza).toBe(2);
  });

  it('wynikDlaCzlowieku: vs komputer ma zwycięstwo/przegrana/remis, vs gracz nic', () => {
    expect(L.wynikDlaCzlowieku('komputer', L.CZARNE, false)).toBe('wygrana');
    expect(L.wynikDlaCzlowieku('komputer', L.BIALE, false)).toBe('przegrana');
    expect(L.wynikDlaCzlowieku('komputer', 0, true)).toBe('remis');
    expect(L.wynikDlaCzlowieku('gracz', L.CZARNE, false)).toBeNull();
    expect(L.wynikDlaCzlowieku('gracz', 0, true)).toBeNull();
  });
});

describe('partia i pamięć', () => {
  it('zapis i odtworzenie partii zachowują kolory, turę i ustawienia', () => {
    const historia = [L.idx(7, 7), L.idx(8, 8)];
    const zapis = L.serializujPartii({ historia, tryb: 'komputer', trudnosc: 'trudny' });
    const odtworzona = L.deserializujPartii(zapis);
    expect(odtworzona).not.toBeNull();
    expect(odtworzona?.historia).toEqual(historia);
    expect(odtworzona?.graczNaTuri).toBe(L.CZARNE);
    expect(odtworzona?.plansza[L.idx(7, 7)]).toBe(L.CZARNE);
    expect(odtworzona?.plansza[L.idx(8, 8)]).toBe(L.BIALE);
    expect(odtworzona?.tryb).toBe('komputer');
    expect(odtworzona?.trudnosc).toBe('trudny');

    // Nieparzysta liczba ruchów — po nich ruszają białe.
    const odtworzona3 = L.deserializujPartii(
      L.serializujPartii({ historia: [...historia, L.idx(6, 6)], tryb: 'gracz', trudnosc: 'latwy' }),
    );
    expect(odtworzona3?.graczNaTuri).toBe(L.BIALE);
  });

  it('zepsute historie są odrzucane zamiast wznowione', () => {
    expect(L.deserializujPartii(null)).toBeNull();
    expect(L.deserializujPartii({ historia: [] })).toBeNull();
    expect(L.deserializujPartii({ historia: [5, 5] })).toBeNull(); // duplikat
    expect(L.deserializujPartii({ historia: [999] })).toBeNull(); // poza planszą
    expect(L.deserializujPartii({ historia: [-1] })).toBeNull();
    expect(L.deserializujPartii({ historia: [1.5] })).toBeNull(); // niecałkowite
    // Czarna piątka domknięta ostatnim ruchem: partia skończona, nie do wznowienia.
    const zwycieska = [
      L.idx(0, 0), L.idx(14, 14),
      L.idx(1, 0), L.idx(13, 14),
      L.idx(2, 0), L.idx(12, 14),
      L.idx(3, 0), L.idx(11, 14),
      L.idx(4, 0),
    ];
    expect(L.deserializujPartii({ historia: zwycieska })).toBeNull();
  });

  it('pamięć: odczyt-zapis, brak klucza, uszkodzony JSON i awaria zapisu', () => {
    const mapa = new Map<string, string>();
    const store = {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mapa.set(k, v);
      },
    };
    expect(L.storeZapisz(store, 'k', { a: [1, 2] })).toBe(true);
    expect(L.storePobierz(store, 'k', null)).toEqual({ a: [1, 2] });
    expect(L.storePobierz(store, 'brak', 'zapas')).toBe('zapas');
    mapa.set('k', '{nie json');
    expect(L.storePobierz(store, 'k', 'zapas')).toBe('zapas');

    const awaryjny = {
      getItem: () => null,
      setItem: () => {
        throw new Error('pełna pamięć');
      },
    };
    expect(L.storeZapisz(awaryjny, 'k', 1)).toBe(false);
    expect(L.storePobierz(awaryjny, 'k', 'zapas')).toBe('zapas');
  });
});

describe('mulberry32', () => {
  it('z tego samego ziarna daje tę samą serię w [0,1)', () => {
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
});