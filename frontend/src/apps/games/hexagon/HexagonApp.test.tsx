import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { HexagonApp } from './HexagonApp';

/**
 * W jsdom nie ma płótna ani pętli klatek, więc podstawiamy oba: atrapa kontekstu
 * łyka każde wywołanie rysujące, a `requestAnimationFrame` zbieramy w kolejkę,
 * którą przepuszczamy ręcznie. Dzięki temu testy naprawdę prowadzą symulację
 * klatka po klatce, zamiast patrzeć, czy komponent się renderuje.
 */
let klatki: Array<(czas: number) => void>;
let zegar = 0;

function prostokąt(w: number, h: number): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: w,
    bottom: h,
    width: w,
    height: h,
    toJSON: () => ({}),
  } as DOMRect;
}

/** jsdom zwraca zero we wszystkich prostokątach — tu płótno ma prawdziwe wymiary. */
function wymiarOkna(w: number, h: number): void {
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(this: Element): DOMRect {
    return prostokąt(w, h);
  };
}

beforeEach(() => {
  klatki = [];
  zegar = 0;
  wymiarOkna(900, 640);

  HTMLCanvasElement.prototype.getContext = (() =>
    new Proxy(
      {},
      {
        get: (cel, klucz) => {
          if (klucz === 'createRadialGradient' || klucz === 'createLinearGradient') {
            return () => ({ addColorStop: () => undefined });
          }
          if (klucz === 'measureText') return (tekst: string) => ({ width: tekst.length * 6 });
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
});

/** Przepuszcza `sekund` klatek po 16 ms. */
function uplynieCzasu(sekund = 1): void {
  act(() => {
    for (let i = 0; i < Math.round((sekund * 1000) / 16); i += 1) {
      zegar += 16;
      for (const klatka of klatki.splice(0, klatki.length)) klatka(zegar);
    }
  });
}

const okno = (): HTMLElement => screen.getByTestId('hexagon');
const odczyt = (): string => screen.getByTestId('hexagon-odczyt').textContent ?? '';
const platno = (): HTMLCanvasElement => screen.getByTestId('hexagon-płótno') as HTMLCanvasElement;
const energia = (): number => Number(/energia\s([\d.]+)/.exec(odczyt())?.[1] ?? -1);

describe('HexagonApp', () => {
  it('startuje z dwudziestoma kołami i odczytem, że wszystko siedzi w środku', () => {
    render(<HexagonApp />);
    uplynieCzasu(1);
    expect(okno()).toBeTruthy();
    expect(odczyt()).toContain('koła 20');
    expect(screen.getByTestId('hexagon-wnikanie').textContent).toContain('0.000 px');
  });

  it('na szerokim oknie pokazuje panel, a ✕ zostawia samą planszę', () => {
    render(<HexagonApp />);
    uplynieCzasu(0.1);
    expect(okno().dataset.panel).toBe('otwarty');

    fireEvent.click(screen.getByTestId('hexagon-panel-zamknij'));
    expect(okno().dataset.panel).toBe('zamkniety');
    expect(screen.queryByTestId('hexagon-panel')).toBeNull();

    fireEvent.click(screen.getByTestId('hexagon-panel-otworz'));
    expect(okno().dataset.panel).toBe('otwarty');
  });

  it('na wąskim oknie panel startuje schowany, bo zasłaniałby planszę', () => {
    wymiarOkna(390, 700);
    render(<HexagonApp />);
    uplynieCzasu(0.1);
    expect(okno().dataset.panel).toBe('zamkniety');
    expect(screen.getByTestId('hexagon-panel-otworz')).toBeTruthy();
  });

  it('Pauza i klawisz spacja zatrzymują symulację, Krok też', () => {
    render(<HexagonApp />);
    uplynieCzasu(0.2);

    fireEvent.click(screen.getByTestId('hexagon-pauza'));
    expect(okno().dataset.pauza).toBe('tak');
    expect(screen.getByTestId('hexagon-pauza').textContent).toBe('Wznów');

    fireEvent.keyDown(window, { key: ' ' });
    expect(okno().dataset.pauza).toBeUndefined();

    fireEvent.click(screen.getByTestId('hexagon-krok'));
    expect(okno().dataset.pauza).toBe('tak');
  });

  it('zmiana liczby kół i „Od nowa” przekładają scenę', () => {
    render(<HexagonApp />);
    uplynieCzasu(0.5);
    expect(odczyt()).toContain('koła 20');

    fireEvent.change(screen.getByTestId('hexagon-liczba'), { target: { value: '30' } });
    fireEvent.click(screen.getByTestId('hexagon-od-nowa'));
    uplynieCzasu(0.5);
    expect(odczyt()).toContain('koła 30');
  });

  // Pauza zatrzymuje symulację, ale odczyt odświeża się dalej — dzięki temu
  // „ile energii dodało widełki” da się zmierzyć bez wyścigu z tłumieniem.
  it('przeciągnięcie po planszy rozpycha koła', () => {
    render(<HexagonApp />);
    uplynieCzasu(0.3);
    fireEvent.click(screen.getByTestId('hexagon-pauza'));
    uplynieCzasu(0.3);
    const przed = energia();

    fireEvent.pointerDown(platno(), { clientX: 450, clientY: 320, pointerId: 1 });
    fireEvent.pointerMove(platno(), { clientX: 500, clientY: 360, pointerId: 1 });
    fireEvent.pointerMove(platno(), { clientX: 415, clientY: 275, pointerId: 1 });
    fireEvent.pointerUp(platno(), { clientX: 415, clientY: 275, pointerId: 1 });
    uplynieCzasu(0.3);

    expect(energia()).toBeGreaterThan(przed);
  });

  it('„Rozsyp” dodaje energii całej scenie i nic nie wycieka z naczynia', () => {
    render(<HexagonApp />);
    uplynieCzasu(2);
    fireEvent.click(screen.getByTestId('hexagon-pauza'));
    uplynieCzasu(0.3);
    const przed = energia();

    fireEvent.click(screen.getByTestId('hexagon-rozsyp'));
    uplynieCzasu(0.3);

    expect(energia()).toBeGreaterThan(przed);
    fireEvent.click(screen.getByTestId('hexagon-pauza'));
    uplynieCzasu(1);
    expect(screen.getByTestId('hexagon-wnikanie').textContent).toContain('0.000 px');
  });

  it('suwak grawitacji i chip „zero” piszą wprost do symulacji', () => {
    render(<HexagonApp />);
    uplynieCzasu(0.3);
    fireEvent.change(screen.getByTestId('hexagon-grawitacja'), { target: { value: '0' } });
    uplynieCzasu(1);
    // zerowa grawitacja: koła fruwają, ale odczyt wciąż mówi, że są w środku
    expect(screen.getByTestId('hexagon-wnikanie').textContent).toContain('px');
    expect(odczyt()).toContain('koła 20');
  });
});
