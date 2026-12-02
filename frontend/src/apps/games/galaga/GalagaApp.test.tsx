import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { GalagaApp } from './GalagaApp';
import type { WęzełGalagi } from './GalagaApp';
import { SZER } from './logic';

/**
 * W jsdom nie ma płótna ani pętli klatek, więc podstawiamy oba. Rysowanie
 * trafia do atrapy, która łyka wszystko, a klatki przepuszczamy ręcznie —
 * testy naprawdę prowadzą grę, tylko bez światła.
 */
let klatki: Array<(czas: number) => void>;
let zegar = 0;

beforeEach(() => {
  klatki = [];
  zegar = 0;
  // jsdom nie ma układu strony: płótno musi mieć czym mierzyć palec.
  Element.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, left: 0, top: 0, right: SZER, bottom: 800, width: SZER, height: 800, toJSON: () => ({}) }) as DOMRect;
  HTMLCanvasElement.prototype.getContext = (() =>
    new Proxy(
      {},
      {
        get: (cel, klucz) => {
          if (klucz in cel) return (cel as Record<string | symbol, unknown>)[klucz];
          return () => undefined;
        },
        set: (cel, klucz, wartosc) => {
          (cel as Record<string | symbol, unknown>)[klucz] = wartosc;
          return true;
        },
      },
    )) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal('requestAnimationFrame', (cb: (czas: number) => void) => klatki.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function uplynieCzasu(sekund = 1): void {
  act(() => {
    for (let i = 0; i < Math.round((sekund * 1000) / 16); i += 1) {
      zegar += 16;
      for (const klatka of klatki.splice(0, klatki.length)) klatka(zegar);
    }
  });
}

const okno = (): WęzełGalagi => screen.getByTestId('galaga') as WęzełGalagi;
const stan = (): string => okno().dataset.stan ?? '';
const płótno = (): HTMLCanvasElement => screen.getByTestId('galaga-płótno') as HTMLCanvasElement;
const tekst = (testid: string): string => screen.getByTestId(testid).textContent ?? '';
/** Cyfry bez spacji tysiÄ™cznych — `toLocaleString('pl-PL')` wstawia Niedb. */
const cyfry = (testid: string): string => tekst(testid).replace(/\D/g, '');

describe('GalagaApp', () => {
  it('pokazuje ekran tytułowy z szykiem w tle i nic nie liczy poza pokazem', () => {
    render(<GalagaApp />);
    uplynieCzasu(0.2);
    expect(stan()).toBe('tytuł');
    expect(screen.getByTestId('galaga-tytuł')).toBeTruthy();
    expect(cyfry('galaga-wynik')).toBe('0');
    expect(tekst('galaga-fala')).toBe('1');
    expect(tekst('galaga-litery')).toBe('BONUS');
    expect(okno().galaga?.gra.wrogowie.length).toBeGreaterThan(0);
  });

  it('spacja zaczyna partię, a palec na planszy też', () => {
    const przezKlawiaturę = render(<GalagaApp />);
    uplynieCzasu(0.1);
    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.1);
    expect(stan()).toBe('gra');
    przezKlawiaturę.unmount();

    render(<GalagaApp />);
    uplynieCzasu(0.1);
    fireEvent.pointerDown(płótno(), { clientX: 200, clientY: 500, pointerId: 1 });
    uplynieCzasu(0.1);
    expect(stan()).toBe('gra');
  });

  it('palcowa prowadnica: statek jedzie tam, gdzie palec, i strzela sam', () => {
    render(<GalagaApp />);
    fireEvent.pointerDown(płótno(), { clientX: 0, clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(płótno(), { clientX: 300, clientY: 500, pointerId: 1 });
    uplynieCzasu(0.6);
    const gracz = okno().galaga?.gra.gracz;
    expect(gracz).toBeTruthy();
    expect(Math.abs((gracz?.x ?? 0) - 300)).toBeLessThan(20);
    expect(okno().galaga?.gra.pociski.length).toBeGreaterThan(0);

    fireEvent.pointerUp(płótno(), { clientX: 300, clientY: 500, pointerId: 1 });
    const x = gracz?.x;
    uplynieCzasu(0.5);
    expect(gracz?.x).toBe(x); // palec zjechał — statek stoi
  });

  it('klawisze ruchu nie przekręcają strony i prowadzą statek', () => {
    render(<GalagaApp />);
    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.2);
    const gracz = okno().galaga?.gra.gracz;
    const x = gracz?.x ?? 0;
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    uplynieCzasu(0.4);
    expect((gracz?.x ?? 0)).toBeLessThan(x);
    fireEvent.keyUp(window, { key: 'ArrowLeft' });
    const dalej = gracz?.x ?? 0;
    uplynieCzasu(0.4);
    expect(gracz?.x).toBe(dalej);
  });

  it('F włącza autocel, a przy włączonym statek sam trzyma ogień', () => {
    render(<GalagaApp />);
    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.2);
    fireEvent.keyDown(window, { key: 'f' });
    expect(tekst('galaga-stopka')).toContain('autocel włączony');
    const gal = okno().galaga;
    gal?.gra.pociski.splice(0, gal.gra.pociski.length);
    uplynieCzasu(0.5);
    expect(gal?.gra.pociski.length).toBeGreaterThan(0);
  });

  it('P i guzik pauzy zamrażają świat, a Wznów odmraża', () => {
    render(<GalagaApp />);
    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.3);
    fireEvent.keyDown(window, { key: 'p' });
    uplynieCzasu(0.3);
    expect(stan()).toBe('pauza');
    expect(screen.getByTestId('galaga-pauza-zasłona')).toBeTruthy();

    const czas = okno().galaga?.gra.czas;
    uplynieCzasu(0.5);
    expect(okno().galaga?.gra.czas).toBe(czas);

    fireEvent.click(screen.getByTestId('galaga-pauza'));
    uplynieCzasu(0.2);
    expect(stan()).toBe('gra');
    expect(okno().galaga?.gra.czas).toBeGreaterThan(czas ?? 0);
  });

  it('zmiana karty uśpi grę, żeby nikt nie ginął w tle', () => {
    render(<GalagaApp />);
    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.2);
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    uplynieCzasu(0.1);
    expect(stan()).toBe('pauza');
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  });

  it('guzik dźwięku przełącza milczenie i klawisz M też', () => {
    render(<GalagaApp />);
    expect(tekst('galaga-mikrofon')).toBe('Dźwięk');
    fireEvent.click(screen.getByTestId('galaga-mikrofon'));
    expect(tekst('galaga-mikrofon')).toBe('Cisza');
    fireEvent.keyDown(window, { key: 'm' });
    expect(tekst('galaga-mikrofon')).toBe('Dźwięk');
  });

  it('sklep wchodzi warstwą na planszę, kupuje kliknięciem i wypuszcza klawiszem', () => {
    render(<GalagaApp />);
    const gal = okno().galaga;
    if (!gal) throw new Error('widok nie wystawił gry');
    gal.startPartii();
    gal.gra.kasa = 400;
    gal.gra.stan = 'sklep';
    uplynieCzasu(0.2);

    expect(screen.getByTestId('galaga-sklep')).toBeTruthy();
    expect(tekst('galaga-sklep-kasa')).toBe('kasa $400');
    expect(screen.getAllByTestId(/^galaga-sklep-\d$/)).toHaveLength(5);

    fireEvent.click(screen.getByTestId('galaga-sklep-0'));
    uplynieCzasu(0.1);
    expect(gal.gra.gracz.broń).toBe(1);
    expect(tekst('galaga-kasa')).toBe('$280');

    fireEvent.click(screen.getByTestId('galaga-dalej'));
    uplynieCzasu(0.2);
    expect(stan()).toBe('gra');
    expect(screen.queryByTestId('galaga-sklep')).toBeNull();
  });

  it('sklep obsługuje klawiaturę: strzałki wybierają, Enter kupuje, Escape wychodzi', () => {
    render(<GalagaApp />);
    const gal = okno().galaga;
    if (!gal) throw new Error('widok nie wystawił gry');
    gal.startPartii();
    gal.gra.kasa = 300;
    gal.gra.stan = 'sklep';
    uplynieCzasu(0.2);

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(gal.gra.sklep.wybrany).toBe(1);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(gal.gra.sklep.wybrany).toBe(0);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(gal.gra.gracz.broń).toBe(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    uplynieCzasu(0.2);
    expect(stan()).toBe('gra');
  });

  it('po koniec gry pokazuje wynik i zaczyna od nowa', () => {
    render(<GalagaApp />);
    const gal = okno().galaga;
    if (!gal) throw new Error('widok nie wystawił gry');
    gal.startPartii();
    gal.gra.wynik = 12345;
    gal.gra.stan = 'koniec';
    uplynieCzasu(0.3);

    expect(screen.getByTestId('galaga-koniec')).toBeTruthy();
    expect(cyfry('galaga-koniec')).toContain('12345');
    expect(cyfry('galaga-rekord')).toBe('12345');

    fireEvent.keyDown(window, { key: ' ' });
    uplynieCzasu(0.2);
    expect(stan()).toBe('gra');
    expect(gal.gra.wynik).toBe(0);
    expect(cyfry('galaga-wynik')).toBe('0');
  });

  it('płótno ma rozdzielczość arcade i trzyma proporcje', () => {
    render(<GalagaApp />);
    expect(płótno().width).toBe(SZER);
    expect(płótno().height).toBe(800);
  });

  it('pasek pokazuje życia i osłonę, a po trafieniu osłona maleje', () => {
    render(<GalagaApp />);
    expect(screen.getByTestId('galaga-życia').children).toHaveLength(3);
    const zarurowana = screen.getByTestId('galaga-osłona') as HTMLElement;
    expect(zarurowana.style.width).toBe('100%');

    const gal = okno().galaga;
    if (!gal) throw new Error('widok nie wystawił gry');
    gal.gra.gracz.osłona = 40;
    uplynieCzasu(0.2);
    expect((screen.getByTestId('galaga-osłona') as HTMLElement).style.width).toBe('40%');
  });
});
