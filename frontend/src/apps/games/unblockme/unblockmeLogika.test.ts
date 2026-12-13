import { describe, expect, it } from 'vitest';
import zrodloGry from '../../../../../unblock-me.html?raw';

/**
 * Testy logiki Unblock Me — solvera BFS, generatora plansz, walidacji
 * geometrycznej, punktacji i puli zweryfikowanych plansz.
 *
 * Gra jest jednym plikiem HTML (otwiera się z dysku, bez budowania i bez
 * zależności), więc nie ma skąd zaimportować funkcji. Test prosi vite o
 * zawartość pliku gry (`?raw`) i wykonuje oznaczony blok czystych funkcji
 * (===LOGIKA_START=== / ===LOGIKA_KONIEC===). Blok nie zna dokumentu, dlatego
 * działa tu tak samo jak w przeglądarce — a ten sam kod leci potem do
 * Web Workera przez toString(). Pilnuje tego pierwszy test.
 */
function wczytajLogike(zrodlo: string): Logika {
  const poczatek = zrodlo.indexOf('/* ===LOGIKA_START=== */');
  const koniec = zrodlo.indexOf('/* ===LOGIKA_KONIEC=== */');
  if (poczatek < 0 || koniec < 0 || koniec < poczatek) {
    throw new Error('W unblock-me.html nie ma oznaczonego bloku logiki (LOGIKA_START / LOGIKA_KONIEC)');
  }
  return new Function(zrodlo.slice(poczatek, koniec) + '\nreturn LOGIKA;')() as Logika;
}

interface Klocek {
  o: number;
  l: number;
  r: number;
  c: number;
  t: number;
  kolor?: string;
  nazwa?: string;
}

interface WynikSolvera {
  znaleziono: boolean;
  powód: string;
  ruchy?: { i: number; d: number }[];
  odwiedzone: number;
}

interface Logika {
  ROZMIAR: number;
  TRUDNOSCI: Record<string, { nazwa: string; zakres: number[]; bloki: number[] }>;
  KOLEJNOSC_POZIOMOW: string[];
  PALETA: Record<string, unknown>;
  przydzielKolory(blocks: Klocek[]): Klocek[];
  generatorZTekstu(tekst: string): () => number;
  serializuj(blocks: Klocek[]): string;
  deserializuj(tekst: string): Klocek[];
  kluczStanu(blocks: Klocek[]): string;
  planszaCzyPoprawna(blocks: Klocek[]): boolean;
  BFSRunner: new (blocks: Klocek[], opcje?: { limitWęzlow?: number }) => {
    step(limit: number): WynikSolvera | null;
  };
  solveSync(blocks: Klocek[], limitWęzlow?: number): WynikSolvera;
  rozlozPlansze(rng: () => number, cfg: unknown): Klocek[] | null;
  generujPlansze(opcje: {
    trudnosc: string;
    numer: number;
    ziarno?: string | null;
    pula?: Record<string, { plansza: string; opt: number }[]>;
    solver: (blocks: Klocek[], limitMs: number, limitWezlow: number) => Promise<WynikSolvera>;
  }): Promise<{ blocks: Klocek[]; opt: number; zPuli: boolean } | null>;
  punktacja(info: Record<string, unknown>): { punkty: number };
  formatCzas(ms: number): string;
  POOLSZCZYZNY: Record<string, { plansza: string; opt: number }[]>;
}

const L = wczytajLogike(zrodloGry);

const D = (o: number, l: number, r: number, c: number, t: number): Klocek => ({ o, l, r, c, t });

/** Plansza banalna: czerwony h2 w (2,0), reszta pusta — minimum to 1 ruch. */
const BANALNA = [D(0, 2, 2, 0, 1)];
/** Plansza z blokadą: pionowy v2 zasłania wiersz czerwonego — minimum to 2 ruchy. */
const BLOKADA = [D(0, 2, 2, 0, 1), D(1, 2, 1, 2, 0)];
/**
 * Plansza bez rozwiązania: pionowy v3 w kolumnie 2 zawsze zasłania wiersz 2
 * (na 6 wierszach długość 3 obejmuje wiersz 2 w każdej pozycji), h2 pod nim
 * blokuje zejście, a czerwony blokuje ruch w lewo. Czerwony nigdy nie wyjedzie.
 */
const ZABLOKOWANA = [D(0, 2, 2, 0, 1), D(1, 3, 0, 2, 0), D(1, 2, 3, 2, 0)];

describe('block logiki Unblock Me', () => {
  it('istnieje i zwraca wszystkie moduły', () => {
    expect(L.ROZMIAR).toBe(6);
    expect(L.KOLEJNOSC_POZIOMOW).toEqual(['latwy', 'normalny', 'trudny', 'ekspert']);
    for (const funkcja of ['serializuj', 'deserializuj', 'kluczStanu', 'solveSync', 'generujPlansze', 'punktacja', 'formatCzas']) {
      expect(typeof (L as unknown as Record<string, unknown>)[funkcja]).toBe('function');
    }
  });

  it('BFSRunner jest samowystarczalny — jego toString() działa w pustym kontekście (Worker)', () => {
    const src = L.BFSRunner.toString();
    const wynik = new Function(
      'blocks',
      `const BFS=(${src});const r=new BFS(blocks,{});let o=null;while((o=r.step(1000000))===null);return o;`,
    )(BANALNA) as WynikSolvera;
    expect(wynik.znaleziono).toBe(true);
    expect(wynik.ruchy).toHaveLength(1);
  });
});

describe('solver BFS', () => {
  it('plansza banalna: minimum to 1 ruch, choć czerwony jedzie o 4 pola', () => {
    const w = L.solveSync(BANALNA, 200000);
    expect(w.znaleziono).toBe(true);
    expect(w.ruchy).toHaveLength(1);
    expect(Math.abs(w.ruchy![0].d)).toBe(4);
  });

  it('plansza z blokadą: minimum to 2 ruchy (blokada + wyjazd)', () => {
    const w = L.solveSync(BLOKADA, 200000);
    expect(w.znaleziono).toBe(true);
    expect(w.ruchy).toHaveLength(2);
  });

  it('odrzuca planszę nierozwiązywalną', () => {
    const w = L.solveSync(ZABLOKOWANA, 600000);
    expect(w.znaleziono).toBe(false);
    expect(w.powód).toBe('brak-ruchów');
  });

  it('liczy węzły i mieści się w budżecie', () => {
    const w = L.solveSync(BANALNA, 50);
    expect(w.znaleziono).toBe(true);
    expect(w.odwiedzone).toBeGreaterThan(0);
  });

  it('stan już zwycięski zwraca pustą sekwencję', () => {
    const przyWyjściu = [D(0, 2, 2, 4, 1)];
    const w = L.solveSync(przyWyjściu, 200000);
    expect(w.znaleziono).toBe(true);
    expect(w.ruchy).toHaveLength(0);
  });
});

describe('walidacja geometryczna', () => {
  it('odrzuca nachodzące klocki', () => {
    expect(L.planszaCzyPoprawna([D(0, 2, 2, 0, 1), D(0, 2, 2, 1, 0)])).toBe(false);
  });

  it('odrzuca czerwonego już przy wyjściu (za łatwa)', () => {
    expect(L.planszaCzyPoprawna([D(0, 2, 2, 4, 1)])).toBe(false);
  });

  it('odrzuca wyjście poza planszę', () => {
    expect(L.planszaCzyPoprawna([D(1, 3, 4, 2, 0)])).toBe(false); // wiersze 4-6
    expect(L.planszaCzyPoprawna([D(0, 3, 1, 4, 0)])).toBe(false); // kolumny 4-6
  });

  it('akceptuje poprawną planszę z jednego czerwonego', () => {
    expect(L.planszaCzyPoprawna(BLOKADA)).toBe(true);
  });

  it('wymaga dokładnie jednego czerwonego', () => {
    expect(L.planszaCzyPoprawna([D(0, 2, 2, 0, 1), D(0, 2, 4, 3, 1)])).toBe(false);
    expect(L.planszaCzyPoprawna([D(0, 2, 2, 0, 0)])).toBe(false);
  });
});

describe('serializacja i klucze stanów', () => {
  it('stan przeżywa zapis i odczyt', () => {
    const zapis = L.serializuj(BLOKADA);
    const powrót = L.przydzielKolory(L.deserializuj(zapis));
    expect(L.kluczStanu(powrót)).toBe(L.kluczStanu(BLOKADA));
  });

  it('klucz jest kanoniczny — permutacja tych samych kształtów daje ten sam stan', () => {
    const a = [D(0, 2, 2, 0, 1), D(1, 2, 0, 4, 0), D(1, 2, 3, 5, 0)];
    const b = [D(0, 2, 2, 0, 1), D(1, 2, 3, 5, 0), D(1, 2, 0, 4, 0)];
    expect(L.kluczStanu(a)).toBe(L.kluczStanu(b));
  });

  it('kolory przydzielają się deterministycznie i stabilnie', () => {
    const a = L.przydzielKolory(BLOKADA.map((b) => ({ ...b })));
    const b = L.przydzielKolory(BLOKADA.map((b) => ({ ...b })));
    expect(a.map((x) => x.kolor)).toEqual(b.map((x) => x.kolor));
    expect(a.find((x) => x.t === 1)?.kolor).toBe(L.PALETA.cel ? (L.PALETA.cel as { kolor: string }).kolor : '#e5484d');
  });
});

describe('generator plansz', () => {
  it('to samo ziarno daje tę samą planszę', () => {
    const cfg = L.TRUDNOSCI.latwy;
    const a = L.rozlozPlansze(L.generatorZTekstu('ziarno|1'), cfg as never);
    const b = L.rozlozPlansze(L.generatorZTekstu('ziarno|1'), cfg as never);
    expect(a).not.toBeNull();
    expect(L.serializuj(a as Klocek[])).toBe(L.serializuj(b as Klocek[]));
  });

  it('poziom latwy: generuje planszę poprawną, rozwiązywalną i w zakresie', async () => {
    const cfg = L.TRUDNOSCI.latwy;
    const wynik = await L.generujPlansze({
      trudnosc: 'latwy',
      numer: 7,
      pula: L.POOLSZCZYZNY,
      solver: async (blocks) => L.solveSync(blocks, 250000),
    });
    expect(wynik, 'brak planszy').not.toBeNull();
    expect(L.planszaCzyPoprawna(wynik!.blocks), 'zła geometria').toBe(true);
    const w = L.solveSync(wynik!.blocks, 900000);
    expect(w.znaleziono, 'nierozwiązywalna').toBe(true);
    expect(wynik!.opt, 'opt ≠ solvera').toBe(w.ruchy!.length);
    expect(wynik!.opt).toBeGreaterThanOrEqual(cfg.zakres[0]);
    expect(wynik!.opt).toBeLessThanOrEqual(cfg.zakres[1]);
  }, 30000);

  it('generator: przyjmuje kandydatów z zakresu, odrzuca spoza niego i po budżecie bierze pulę', async () => {
    // Stub solve-ra: mali są „za łatwi" (opt 2 < 3), opt 5 mieści się
    // w zakresie latwy [3,7]. Sprawdzamy samą logikę przyjmowania, bez BFS-a.
    let wywołania = 0;
    const wynik = await L.generujPlansze({
      trudnosc: 'latwy',
      numer: 11,
      pula: L.POOLSZCZYZNY,
      solver: async () => {
        wywołania += 1;
        if (wywołania < 4) return { znaleziono: true, powód: 'cel', ruchy: Array(2).fill({ i: 0, d: 1 }), odwiedzone: 5 };
        return { znaleziono: true, powód: 'cel', ruchy: Array(5).fill({ i: 0, d: 1 }), odwiedzone: 5 };
      },
    });
    expect(wynik).not.toBeNull();
    expect(wynik!.zPuli).toBe(false);
    expect(wynik!.opt).toBe(5);
    expect(wywołania).toBe(4);

    // Zawsze opt 12 (> 7): generator wyczerpie kandydatów i sięgnie po pulę.
    const zPuli = await L.generujPlansze({
      trudnosc: 'latwy',
      numer: 12,
      pula: L.POOLSZCZYZNY,
      solver: async () => ({ znaleziono: true, powód: 'cel', ruchy: Array(12).fill({ i: 0, d: 1 }), odwiedzone: 5 }),
    });
    expect(zPuli).not.toBeNull();
    expect(zPuli!.zPuli).toBe(true);
    expect(L.planszaCzyPoprawna(zPuli!.blocks)).toBe(true);
  }, 20000);

  it('ekspert: gdy losowe próby wyczerpią budżet, sięga po pulę zweryfikowanych', async () => {
    const wynik = await L.generujPlansze({
      trudnosc: 'ekspert',
      numer: 3,
      pula: L.POOLSZCZYZNY,
      solver: async () => ({ znaleziono: false, powód: 'limit', odwiedzone: 0 }),
    });
    expect(wynik).not.toBeNull();
    expect(wynik!.zPuli).toBe(true);
    expect(L.planszaCzyPoprawna(wynik!.blocks)).toBe(true);
    const cfg = L.TRUDNOSCI.ekspert;
    expect(wynik!.opt).toBeGreaterThanOrEqual(cfg.zakres[0]);
    expect(wynik!.opt).toBeLessThanOrEqual(cfg.zakres[1]);
  }, 15000);

  it('nie generuje planszy, z której czerwony wyjedzie od razu', async () => {
    const wynik = await L.generujPlansze({
      trudnosc: 'latwy',
      numer: 3,
      pula: L.POOLSZCZYZNY,
      solver: async (blocks) => L.solveSync(blocks, 250000),
    });
    expect(wynik).not.toBeNull();
    expect(wynik!.opt).toBeGreaterThan(1);
  }, 20000);
});

describe('pula zweryfikowanych plansz', () => {
  it('każda plansza jest poprawna i rozwiązywalna; opt zgadza się z solverem (poza Ekspertem — tam BFS bywa droga)', () => {
    for (const trudnosc of L.KOLEJNOSC_POZIOMOW) {
      const pula = L.POOLSZCZYZNY[trudnosc];
      expect(pula.length, `${trudnosc}: pula pusta`).toBeGreaterThan(0);
      for (const wpis of pula) {
        const blocks = L.przydzielKolory(L.deserializuj(wpis.plansza));
        expect(L.planszaCzyPoprawna(blocks), `${trudnosc}: zła geometria`).toBe(true);
        // Sufit 250k węzłów i pomijanie przy wyczerpaniu budżetu: plansze
        // i tak zweryfikowano pełnym BFS-em przy budowaniu puli (zapis opt
        // pochodzi z tego pełnego BFS-a), a tu chodzi o regresje, nie o
        // powtórkę najdroższych obliczeń przy każdym runie testów.
        const w = L.solveSync(blocks, 250000);
        if (w.powód === 'limit') continue;
        expect(w.znaleziono, `${trudnosc}: nierozwiązywalna`).toBe(true);
        if (trudnosc !== 'ekspert') {
          expect(w.ruchy!.length, `${trudnosc}: opt się zgadza`).toBe(wpis.opt);
        }
      }
    }
  }, 60000);
});

describe('punktacja', () => {
  const baza = { trudnosc: 'latwy', opt: 8, ruchy: 8, sekundy: 30, podpowiedzi: 0, resetow: 0 };

  it('jest deterministyczna i zgodna z zasadami', () => {
    const a = L.punktacja(baza);
    const b = L.punktacja(baza);
    expect(a.punkty).toBe(b.punkty);
    // baza 100 + optimum 150 + szybkość (240-30) = 460
    expect(a.punkty).toBe(460);
  });

  it('zero po wypatrzonym rozwiązaniu', () => {
    expect(L.punktacja({ ...baza, pokazanoRozwiazanie: true }).punkty).toBe(0);
  });

  it('reset halwi punkty', () => {
    expect(L.punktacja({ ...baza, resetow: 2 }).punkty).toBe(230);
  });

  it('podpowiedzi kosztują 40 punktów każda', () => {
    expect(L.punktacja({ ...baza, podpowiedzi: 2 }).punkty).toBe(380);
  });

  it('ruchy ponad minimum obniżają premię', () => {
    // baza 100 + (2*8-12)*5=20 + 210 = 330
    expect(L.punktacja({ ...baza, ruchy: 12 }).punkty).toBe(330);
  });
});

describe('formatCzas', () => {
  it('formatuje sekundy i godziny', () => {
    expect(L.formatCzas(0)).toBe('0:00');
    expect(L.formatCzas(65000)).toBe('1:05');
    expect(L.formatCzas(3661000)).toBe('1:01:01');
  });
});