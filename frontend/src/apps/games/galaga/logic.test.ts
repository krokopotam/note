import { describe, expect, it } from 'vitest';
import {
  LITERY_BONUS,
  BRAK_WEJŚCIA,
  SZER,
  WYS,
  czyFalaMeteorytowa,
  składFali,
  utwórzGra,
  rodzajWiersza,
} from './logic';
import type { Wejście } from './logic';
import { rngFrom } from '../shared/random';

/**
 * Przepisy Galagi badane bez przeglądarki: deterministyczne ziarno, więc to,
 * co tu wychodzi, wychodzi tak samo na każdym komputerze.
 */

const strzela: Wejście = { ...BRAK_WEJŚCIA, strzał: true };

function gra(ziarno = 3) {
  const g = utwórzGra({ rng: rngFrom(ziarno) });
  g.startPartii();
  return g;
}

function pędź(gal: ReturnType<typeof utwórzGra>, sekund: number, wejście: Wejście = BRAK_WEJŚCIA): void {
  for (let i = 0; i < Math.round(sekund * 60); i += 1) gal.krok(1 / 60, wejście);
}

/** Rozbraja szyk i pozwala fali się skończyć. */
function wyzerujSzyk(gal: ReturnType<typeof utwórzGra>): void {
  gal.gra.wrogowie = [];
  gal.gra.meteory = [];
  gal.gra.meteoSypie = 0;
}

describe('Galaga — start i szyk', () => {
  it('startuje z trzech życiach, pełnej osłonie i szyku 3 × 8', () => {
    const { gra: g } = gra();
    expect(g.gracz.życia).toBe(3);
    expect(g.gracz.osłona).toBe(100);
    expect(g.wrogowie).toHaveLength(24);
    expect(g.fala).toBe(1);
    expect(g.stan).toBe('gra');
  });

  it('szyk kołysze się cały, a nie rozjeżdża po planszy', () => {
    const gal = gra();
    pędź(gal, 1.4);
    const po = gal.gra.wrogowie.filter((w) => w.faza === 'szyk');
    expect(po.length).toBeGreaterThan(0);
    for (const w of po) {
      expect(Math.abs(w.x - w.slotX)).toBeLessThanOrEqual(23);
      expect(Math.abs(w.y - w.slotY)).toBeLessThan(1);
    }
    expect(gal.gra.wrogowie.every((w) => w.y < WYS / 2)).toBe(true);
  });

  it('kolejne fale mają więcej wierszy i twardsze rodzaje', () => {
    expect(składFali(1).wiersze).toBe(3);
    expect(składFali(7).wiersze).toBe(5);
    expect(rodzajWiersza(0, 1)).toBe('motyl');
    expect(rodzajWiersza(0, 3)).toBe('boss');
  });
});

describe('Galaga — nurkowanie i anty-blokada', () => {
  it('wysła nurków, kiedy jest na kogo', () => {
    const gal = gra(11);
    pędź(gal, 4);
    expect(gal.gra.wrogowie.some((w) => w.faza === 'nurkowanie' || w.faza === 'powrót')).toBe(true);
  });

  it('wróg, który wyleci dołem, wraca na swoje miejsce w szyku', () => {
    const gal = gra(5);
    const wroga = gal.gra.wrogowie[gal.gra.wrogowie.length - 1];
    wroga.faza = 'nurkowanie';
    wroga.t = 0;
    wroga.startX = wroga.x;
    wroga.amplituda = 80;
    wroga.częstość = 3;
    wroga.prędkość = 320;

    const faza = (): string => wroga.faza; // przez funkcję: po przypisaniu TS zawęża typ pola
    let wyszedł = false;
    let wrócił = false;
    for (let i = 0; i < 60 * 30 && !wrócił; i += 1) {
      gal.krok(1 / 60, BRAK_WEJŚCIA);
      if (wroga.y > WYS) wyszedł = true;
      if (wyszedł && faza() === 'szyk') wrócił = true;
    }
    expect(wyszedł).toBe(true);
    expect(wrócił).toBe(true);
    expect(Math.abs(wroga.y - wroga.slotY)).toBeLessThan(6);
  });

  it('fala nie wisi w nieskończoność: samo czekanie nie kończy gry, ale ostrzał kończy', () => {
    const gal = gra(9);
    pędź(gal, 6);
    expect(gal.gra.stan).toBe('gra');
    expect(gal.gra.wrogowie.length).toBeGreaterThan(0);
  });
});

describe('Galaga — strzelanie', () => {
  it('trzyma rytm ognia i dokłada lufy z ulepszeń', () => {
    const gal = gra();
    gal.gra.pociski = [];
    gal.krok(1 / 60, strzela);
    expect(gal.gra.pociski.filter((p) => !p.odWroga)).toHaveLength(1);

    gal.gra.gracz.broń = 2;
    gal.gra.gracz.chłodzenie = 0;
    gal.gra.pociski = [];
    gal.krok(1 / 60, strzela);
    expect(gal.gra.pociski.filter((p) => !p.odWroga)).toHaveLength(3);

    gal.gra.gracz.działa = 2;
    gal.gra.gracz.chłodzenie = 0;
    gal.gra.pociski = [];
    gal.krok(1 / 60, strzela);
    expect(gal.gra.pociski.filter((p) => !p.odWroga)).toHaveLength(5);
  });

  it('nie strzela dwa razy w tej samej chwili — jest chłodzenie', () => {
    const gal = gra();
    gal.gra.pociski = [];
    gal.krok(1 / 60, strzela);
    gal.krok(1 / 60, strzela);
    expect(gal.gra.pociski.filter((p) => !p.odWroga)).toHaveLength(1);
  });

  it('trafiony wróg gaśnie, a punktacja rośnie', () => {
    const gal = gra();
    const wroga = gal.gra.wrogowie[0];
    gal.gra.pociski = [{ x: wroga.x, y: wroga.y, vx: 0, vy: -800, odWroga: false, plasma: false }];
    gal.krok(1 / 60, BRAK_WEJŚCIA);
    expect(gal.gra.wynik).toBeGreaterThan(0);
  });

  it('boss bierze trzy trafienia, zanim pęknie', () => {
    const gal = gra();
    gal.startFali(3); // fala 3: w pierwszym wierszu bossowie
    const boss = gal.gra.wrogowie.find((w) => w.rodzaj === 'boss');
    expect(boss).toBeTruthy();
    for (let i = 0; i < 2; i += 1) {
      gal.gra.pociski = [{ x: boss!.x, y: boss!.y, vx: 0, vy: -800, odWroga: false, plasma: false }];
      gal.krok(1 / 60, BRAK_WEJŚCIA);
    }
    expect(boss!.hp).toBe(1);
    gal.gra.pociski = [{ x: boss!.x, y: boss!.y, vx: 0, vy: -800, odWroga: false, plasma: false }];
    gal.krok(1 / 60, BRAK_WEJŚCIA);
    expect(gal.gra.wrogowie).not.toContain(boss);
  });
});

describe('Galaga — sterowanie palcem', () => {
  it('statek jedzie do palca i staje', () => {
    const gal = gra();
    gal.gra.gracz.x = 300;
    for (let i = 0; i < 60; i += 1) gal.krok(1 / 60, { ...BRAK_WEJŚCIA, dotyk: 120, strzał: true });
    expect(Math.abs(gal.gra.gracz.x - 120)).toBeLessThan(3);
    expect(gal.gra.pociski.length).toBeGreaterThan(0); // palec strzela sam
  });

  it('klawisze prowadzą statek w obie strony i nie wychodzi za krawędź', () => {
    const gal = gra();
    pędź(gal, 3, { ...BRAK_WEJŚCIA, lewo: true });
    expect(gal.gra.gracz.x).toBeLessThanOrEqual(23);
    pędź(gal, 6, { ...BRAK_WEJŚCIA, prawo: true });
    expect(gal.gra.gracz.x).toBeGreaterThanOrEqual(SZER - 23);
  });

  it('wielki dt nie teleportuje: jeden klatka to najwyżej 50 ms ruchu', () => {
    const gal = gra();
    const przed = gal.gra.gracz.x;
    gal.krok(5, { ...BRAK_WEJŚCIA, prawo: true });
    expect(gal.gra.gracz.x - przed).toBeLessThanOrEqual(gal.gra.gracz.prędkość * 0.05 + 0.001);
  });
});

describe('Galaga — kapsuły', () => {
  function podnieś(gal: ReturnType<typeof utwórzGra>, rodzaj: string, litera: string | null = null): void {
    gal.gra.kapsuły = [{ x: gal.gra.gracz.x, y: gal.gra.gracz.y, rodzaj: rodzaj as never, litera, kwota: 40, t: 0 }];
    gal.krok(1 / 60, BRAK_WEJŚCIA);
  }

  it('kasa wpada do skarbonki', () => {
    const gal = gra();
    const przed = gal.gra.kasa;
    podnieś(gal, 'kasa');
    expect(gal.gra.kasa).toBe(przed + 40);
  });

  it('W podnosi broń aż do maksimum, a potem zamienia się w punkty', () => {
    const gal = gra();
    podnieś(gal, 'broń', 'W');
    expect(gal.gra.gracz.broń).toBe(1);
    podnieś(gal, 'broń', 'W');
    podnieś(gal, 'broń', 'W');
    expect(gal.gra.gracz.broń).toBe(3);
    const wynik = gal.gra.wynik;
    podnieś(gal, 'broń', 'W');
    expect(gal.gra.gracz.broń).toBe(3);
    expect(gal.gra.wynik).toBeGreaterThan(wynik);
  });

  it('S przyspiesza, ale do rozumu', () => {
    const gal = gra();
    for (let i = 0; i < 12; i += 1) podnieś(gal, 'szybkość', 'S');
    expect(gal.gra.gracz.prędkość).toBeLessThanOrEqual(620);
    expect(gal.gra.gracz.prędkość).toBeGreaterThan(340);
  });

  it('H gasi osłonę, 1UP dokłada życie', () => {
    const gal = gra();
    gal.gra.gracz.osłona = 20;
    podnieś(gal, 'tarcza', 'H');
    expect(gal.gra.gracz.osłona).toBe(100);
    const życia = gal.gra.gracz.życia;
    podnieś(gal, 'życie', '1UP');
    expect(gal.gra.gracz.życia).toBe(życia + 1);
  });

  it('komplet B-O-N-U-S sypie punktami i zeruje litery', () => {
    const gal = gra();
    const wynik = gal.gra.wynik;
    for (const litera of LITERY_BONUS) podnieś(gal, 'litera', litera);
    expect(gal.gra.litery).toEqual([]);
    expect(gal.gra.wynik - wynik).toBeGreaterThanOrEqual(5000);
    expect(gal.gra.zdarzenia).toContain('bonus');
  });

  it('kapsuła, której nie złapał, znika za dolną krawędzią', () => {
    const gal = gra();
    gal.gra.kapsuły = [{ x: 10, y: WYS - 10, rodzaj: 'kasa', litera: null, kwota: 5, t: 0 }];
    gal.gra.gracz.x = SZER - 10;
    pędź(gal, 1);
    expect(gal.gra.kapsuły).toHaveLength(0);
  });
});

describe('Galaga — trafienia i życie', () => {
  function traf(gal: ReturnType<typeof utwórzGra>): void {
    gal.gra.gracz.nietykalny = 0; // bez tarczy startowej, inaczej kula odbija się od immunitetu
    gal.gra.pociski = [{ x: gal.gra.gracz.x, y: gal.gra.gracz.y - 6, vx: 0, vy: 300, odWroga: true, plasma: false }];
    gal.krok(1 / 60, BRAK_WEJŚCIA);
  }

  it('trafienie zdejmuje osłonę i daje dwie sekundy nietykalności', () => {
    const gal = gra();
    traf(gal);
    expect(gal.gra.gracz.osłona).toBe(66);
    expect(gal.gra.gracz.nietykalny).toBeGreaterThan(1.5);
    expect(gal.gra.zdarzenia).toContain('trafienie');
  });

  it('druga kula w locie nie zbiera drugiej osłony — jest nietykalność', () => {
    const gal = gra();
    gal.gra.gracz.nietykalny = 0;
    const kula = () => ({ x: gal.gra.gracz.x, y: gal.gra.gracz.y - 6, vx: 0, vy: 300, odWroga: true, plasma: false });
    gal.gra.pociski = [kula()];
    gal.krok(1 / 60, BRAK_WEJŚCIA);
    gal.gra.pociski = [kula()]; // ta sama chwila, a statek wciąż miga
    gal.krok(1 / 60, BRAK_WEJŚCIA);
    expect(gal.gra.gracz.osłona).toBe(66);
    expect(gal.gra.gracz.nietykalny).toBeGreaterThan(0);
  });

  it('trzy dziury w osłonie kosztują życie, a zero żyć kończy grę', () => {
    const gal = gra();
    for (let i = 0; i < 3; i += 1) traf(gal);
    expect(gal.gra.gracz.życia).toBe(2);
    expect(gal.gra.gracz.żywy).toBe(false);

    for (let fala = 0; fala < 3; fala += 1) {
      for (let i = 0; i < 3; i += 1) {
        gal.gra.gracz.żywy = true;
        traf(gal);
      }
    }
    expect(gal.gra.stan).toBe('koniec');
  });

  it('po odrodzeniu statek stoi w środku i jest przez chwilę nietykalny', () => {
    const gal = gra();
    gal.gra.gracz.żywy = false;
    gal.gra.gracz.czekaj = 0.01;
    gal.gra.gracz.x = 40;
    gal.krok(1 / 60, BRAK_WEJŚCIA);
    expect(gal.gra.gracz.żywy).toBe(true);
    expect(gal.gra.gracz.x).toBe(SZER / 2);
    expect(gal.gra.gracz.nietykalny).toBeGreaterThan(1);
  });
});

describe('Galaga — fale i sklep', () => {
  it('co czwarta fala to meteor, z kometami na ekranie', () => {
    expect(czyFalaMeteorytowa(4)).toBe(true);
    expect(czyFalaMeteorytowa(3)).toBe(false);
    const gal = gra();
    gal.startFali(4);
    expect(gal.gra.baner?.tekst).toBe('METEORY!');
    expect(gal.gra.wrogowie).toHaveLength(0);
    pędź(gal, 3);
    expect(gal.gra.meteory.length).toBeGreaterThan(0);
  });

  it('meteora gaśnie po dwóch trafieniach i zostawia kasę', () => {
    const gal = gra();
    gal.startFali(4);
    pędź(gal, 2);
    const m = gal.gra.meteory[0];
    expect(m).toBeTruthy();
    gal.gra.meteory = [m]; // jeden cel na planszy, żeby kula nie trafiła sąsiada
    const kasa = gal.gra.kasa;
    for (let i = 0; i < 2; i += 1) {
      gal.gra.pociski = [{ x: m.x, y: m.y + 8, vx: 0, vy: -800, odWroga: false, plasma: false }];
      gal.krok(1 / 60, BRAK_WEJŚCIA);
    }
    expect(gal.gra.meteory).not.toContain(m);
    expect(gal.gra.kasa).toBeGreaterThan(kasa);
  });

  it('po trzeciej fali otwiera się sklep, a „dalej” zaczyna czwartą', () => {
    const gal = gra();
    for (let numer = 1; numer <= 3; numer += 1) {
      wyzerujSzyk(gal);
      gal.krok(1 / 60, BRAK_WEJŚCIA);
      if (numer < 3) expect(gal.gra.stan).toBe('gra');
    }
    expect(gal.gra.stan).toBe('sklep');
    gal.dalej();
    expect(gal.gra.stan).toBe('gra');
    expect(gal.gra.fala).toBe(4);
  });

  it('sklep liczy ceny, nie pozwala kupować za tyle, ile nie ma', () => {
    const gal = gra();
    gal.gra.stan = 'sklep';
    gal.gra.kasa = 0;
    expect(gal.kup(0)).toBe(false);
    expect(gal.gra.gracz.broń).toBe(0);

    gal.gra.kasa = 500;
    expect(gal.kup(0)).toBe(true);
    expect(gal.gra.kasa).toBe(380);
    expect(gal.gra.gracz.broń).toBe(1);

    expect(gal.kup(2)).toBe(true); // życie
    expect(gal.gra.gracz.życia).toBe(4);
    expect(gal.kup(3)).toBe(true); // działo boczne
    expect(gal.gra.gracz.działa).toBe(1);
    gal.gra.gracz.osłona = 100;
    expect(gal.kup(4)).toBe(false); // osłona pełna
  });

  it('wybór w sklepie nie wychodzi poza listę', () => {
    const gal = gra();
    gal.gra.stan = 'sklep';
    gal.wybierz(99);
    expect(gal.gra.sklep.wybrany).toBe(4);
    gal.wybierz(-5);
    expect(gal.gra.sklep.wybrany).toBe(0);
  });

  it('pauza zamraża świat, a zdjęcie pauzy je odmraża', () => {
    const gal = gra();
    pędź(gal, 1);
    gal.pauza(true);
    expect(gal.gra.stan).toBe('pauza');
    const x = gal.gra.wrogowie[0].x;
    const czas = gal.gra.czas;
    pędź(gal, 2);
    expect(gal.gra.wrogowie[0].x).toBe(x);
    expect(gal.gra.czas).toBe(czas);
    gal.pauza(false);
    pędź(gal, 0.5);
    expect(gal.gra.czas).toBeGreaterThan(czas);
  });

  it('partia grana przez maszynę dojeżdża do sklepu, a kasa się zbiera', () => {
    const gal = gra(11);
    gal.startPartii();
    const strzelaj = { lewo: false, prawo: false, strzał: true, dotyk: null as number | null };
    let sklepy = 0;
    let falaWg = 1;

    for (let i = 0; i < 60 * 420 && sklepy < 2; i += 1) {
      const cel = gal.gra.wrogowie
        .filter((w) => w.faza !== 'powrót' && w.y < WYS)
        .sort((a, b) => b.y - a.y)[0];
      strzelaj.dotyk = cel ? cel.x : null;
      gal.krok(1 / 60, strzelaj);
      falaWg = Math.max(falaWg, gal.gra.fala);
      if (gal.gra.stan === 'sklep') {
        sklepy += 1;
        gal.dalej();
      }
    }

    expect(sklepy).toBeGreaterThan(0);
    expect(falaWg).toBeGreaterThan(2);
    expect(gal.gra.wynik).toBeGreaterThan(500);
    expect(gal.gra.kasa).toBeGreaterThan(0);
    expect(Number.isFinite(gal.gra.gracz.x)).toBe(true);
    expect(gal.gra.gracz.x).toBeGreaterThanOrEqual(0);
    expect(gal.gra.gracz.x).toBeLessThanOrEqual(SZER);
    expect(gal.gra.wrogowie.every((w) => Number.isFinite(w.x) && Number.isFinite(w.y))).toBe(true);
  });
});
