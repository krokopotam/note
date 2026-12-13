import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GomokuApp } from './GomokuApp';

/**
 * Ramka ma dostać plik gierki jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoności
 * na „mieszam kamienie", i że awaria sieci daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>Gomoku — pięć w linii</title></head>',
  '<body><canvas id="plansza"></canvas><script>window.__gomoku = { LOGIKA: {} };</script></body></html>',
].join('');

function odpowiedz(tekst: string, ok = true): Response {
  return { ok, status: ok ? 200 : 500, text: async () => tekst } as Response;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GomokuApp', () => {
  it('pokazuje „mieszam kamienie", a potem wstawia grę do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<GomokuApp />);

    expect(screen.getByTestId('gomoku')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('gomoku-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('gomoku-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Gomoku — pięć pionków w jednej linii');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('Gomoku');
    expect(screen.getByTestId('gomoku')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('gomoku-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/gomoku.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<GomokuApp />);

    await waitFor(() => expect(screen.getByTestId('gomoku-blad')).toBeInTheDocument());
    expect(screen.getByTestId('gomoku')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('gomoku-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('gomoku-ponow'));

    await waitFor(() => expect(screen.getByTestId('gomoku-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<GomokuApp />);

    await waitFor(() => expect(screen.getByTestId('gomoku-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('gomoku-ramka')).toBeNull();
  });
});