import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BoulderDashApp } from './BoulderDashApp';

/**
 * Ramka ma dostać plik jaskini jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoność
 * na „ładuję", i że awaria networku daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>BOULDER DASH</title></head>',
  '<body><canvas id="grafika"></canvas><script>window.BD = { start: 1 };</script></body></html>',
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

describe('BoulderDashApp', () => {
  it('pokazuje „ładuję", a potem wstawia jaskinię do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<BoulderDashApp />);

    expect(screen.getByTestId('boulderdash')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('boulderdash-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('boulderdash-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Boulder Dash — jaskinia');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('BOULDER DASH');
    expect(screen.getByTestId('boulderdash')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('boulderdash-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/boulder-dash.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<BoulderDashApp />);

    await waitFor(() => expect(screen.getByTestId('boulderdash-blad')).toBeInTheDocument());
    expect(screen.getByTestId('boulderdash')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('boulderdash-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('boulderdash-ponow'));

    await waitFor(() => expect(screen.getByTestId('boulderdash-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<BoulderDashApp />);

    await waitFor(() => expect(screen.getByTestId('boulderdash-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('boulderdash-ramka')).toBeNull();
  });

  it('podpowiedź sterowania pojawia się dopiero przy jaskini', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_GRY)));

    render(<BoulderDashApp />);
    expect(screen.queryByTestId('boulderdash-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('boulderdash-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('boulderdash-stopka')).toHaveTextContent('strzałki');
  });
});