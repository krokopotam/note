import { describe, expect, it } from 'vitest';
import { PODKROK, utwórzSymulacja } from './hexagon';
import type { Symulacja } from './hexagon';
import { rngFrom } from '../shared/random';

/**
 * Testy rdzenia: czy fizyka trzyma koła w naczyniu i nie wymyśla energii.
 * Symulacja jest deterministyczna (ziarno), więc pad naraz to pad na zawsze.
 */

const SEKUNDY_PODKROKÓW = 240;

function scena(opcje: { R?: number; liczba?: number; ziarno?: number } = {}): Symulacja {
  const sym = utwórzSymulacja({ rng: rngFrom(opcje.ziarno ?? 7), liczba: opcje.liczba ?? 20 });
  sym.dopasuj(500, 400, opcje.R ?? 320);
  sym.odNowa();
  return sym;
}

/** Pędzi symulację przez `sekund`, pilnując, żeby nic nie wyciekło ani nie oszalało. */
function pędź(
  sym: Symulacja,
  sekund: number,
  coKrok?: (licznik: number) => void,
): { sciana: number; styk: number; najszybsze: number } {
  let sciana = 0;
  let styk = 0;
  let najszybsze = 0;
  for (let i = 0; i < Math.round(sekund * SEKUNDY_PODKROKÓW); i += 1) {
    coKrok?.(i);
    sym.krok(PODKROK);
    const a = sym.audyt();
    sciana = Math.max(sciana, a.sciana);
    styk = Math.max(styk, a.styk);
    expect(a.nan).toBe(false);
    for (const b of sym.stan.kole) najszybsze = Math.max(najszybsze, Math.hypot(b.vx, b.vy));
  }
  return { sciana, styk, najszybsze };
}

describe('Hexagon — fizyka', () => {
  it('trzyma dwadzieścia kół w środku i nie nakłada ich na siebie', () => {
    const sym = scena();
    expect(sym.stan.kole).toHaveLength(20);
    const a = pędź(sym, 20);
    expect(a.sciana).toBeLessThan(0.5);
    expect(a.styk).toBeLessThan(0.5);
  });

  it('nie wypuszcza kół przy ostrym obrotcie, zerowej grawitacji i stu procentach sprężystości', () => {
    const sym = scena({ liczba: 34, ziarno: 11 });
    sym.stan.grawitacja = 0;
    sym.stan.sprezystosc = 1;
    sym.stan.tarcie = 0;
    sym.stan.naczynie.omega = 4;
    const a = pędź(sym, 15);
    expect(a.sciana).toBeLessThan(0.5);
    expect(a.styk).toBeLessThan(0.5);
  });

  it('nie przepuszcza kół przez ścianę, kiedy naczynie kręci się w drugą stronę', () => {
    const sym = scena({ R: 120, ziarno: 3 });
    sym.stan.naczynie.omega = -4;
    sym.stan.grawitacja = 3200;
    const a = pędź(sym, 15);
    expect(a.sciana).toBeLessThan(0.5);
  });

  it('rozpada się w spoczynku i sama się nie rozkręca', () => {
    const sym = scena({ ziarno: 5 });
    sym.stan.sprezystosc = 0.2;
    sym.stan.tarcie = 0.8;
    sym.stan.opor = 0.3;
    sym.stan.naczynie.omega = 0;
    pędź(sym, 30);
    const po = sym.stan.kole.reduce((suma, b) => suma + Math.hypot(b.vx, b.vy), 0) / sym.stan.kole.length;
    expect(po).toBeLessThan(25); // drgający pułap solwera, nie ruch

    const e0 = sym.energia();
    let szczyt = e0;
    for (let i = 0; i < 240 * 20; i += 1) {
      sym.krok(PODKROK);
      szczyt = Math.max(szczyt, sym.energia());
    }
    expect(szczyt).toBeLessThanOrEqual(e0 * 1.1);
  });

  it('uderzenie zachowuje pęd i odbiera energię, jeśli sprężystość mniejsza niż jeden', () => {
    const sym = scena({ liczba: 2, R: 400 });
    const [a, b] = sym.stan.kole;
    sym.stan.grawitacja = 0;
    sym.stan.opor = 0;
    sym.stan.naczynie.omega = 0;
    a.x = 300;
    a.y = 400;
    b.x = 500;
    b.y = 400;
    a.vx = 400;
    a.vy = 0;
    b.vx = -400;
    b.vy = 0;
    sym.stan.sprezystosc = 0.5;

    const pędPrzed = a.m * a.vx + b.m * b.vx;
    const energiaPrzed = a.m * a.vx ** 2 + b.m * b.vx ** 2;

    // Zderzenie poznajemy po tym, że kula odbiła się do tyłu: geometria w tym
    // solwerze jest dociskana do zera, więc „nakładka” bywa już nie widoczna.
    let kontakt = false;
    for (let i = 0; i < 240 && !kontakt; i += 1) {
      sym.krok(PODKROK);
      kontakt = a.vx < 0;
    }
    expect(kontakt).toBe(true);
    expect(Math.abs(a.m * a.vx + b.m * b.vx - pędPrzed)).toBeLessThan(1e-6 * Math.abs(pędPrzed) + 1);
    // sprężystość 0,5: zderzenie czołowe dwóch równych mas oddaje część energii
    expect(a.m * a.vx ** 2 + b.m * b.vx ** 2).toBeLessThan(energiaPrzed * 0.9);
  });

  it('po zmianie rozmiaru okna nadal trzyma koła w nowym naczyniu', () => {
    const sym = scena();
    pędź(sym, 3);
    sym.dopasuj(300, 220, 90);
    expect(sym.stan.naczynie.R).toBe(90);
    const a = pędź(sym, 5);
    expect(a.sciana).toBeLessThan(0.5);
    for (const b of sym.stan.kole) {
      expect(Math.hypot(b.x - 300, b.y - 220)).toBeLessThanOrEqual(90 + 0.5);
    }
  });

  it('palec rozpycha koła, „Rozsyp” też', () => {
    const sym = scena({ ziarno: 9 });
    sym.stan.pauza = true; // bez całkowania widać sam efekt wskazania
    for (const b of sym.stan.kole) {
      b.vx = 0;
      b.vy = 0;
    }
    const cel = sym.stan.kole[0];
    sym.mieszaj({ x: cel.x, y: cel.y }, 12, 8, 130);
    expect(Math.hypot(cel.vx, cel.vy)).toBeGreaterThan(50);

    for (const b of sym.stan.kole) {
      b.vx = 0;
      b.vy = 0;
    }
    sym.rozeslij(1400);
    expect(sym.stan.kole.some((b) => Math.hypot(b.vx, b.vy) > 0)).toBe(true);
  });

  it('ogranicza prędkość, więc impulsy nie rozjeżdżają symulacji', () => {
    const sym = scena({ ziarno: 13 });
    sym.stan.sprezystosc = 1;
    const limit = 6 * sym.stan.naczynie.R;
    for (let i = 0; i < 20; i += 1) sym.rozeslij(40000);
    const a = pędź(sym, 5);
    expect(a.najszybsze).toBeLessThanOrEqual(limit + 1);
    expect(a.sciana).toBeLessThan(0.5);
  });
});
