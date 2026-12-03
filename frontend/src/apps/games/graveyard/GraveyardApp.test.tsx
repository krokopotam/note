import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GraveyardApp } from './GraveyardApp';

/**
 * Ramka ma dostać plik stołu jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoność
 * na „ładuję", i że awaria networku daje przycisk, a nie puste okno.
 */
const HTML_STOŁU = [
  '<!DOCTYPE html><html lang="en"><head><title>GRAVEYARD</title></head>',
  '<body><canvas id="ramka"></canvas><script>window.GRAVEYARD = { start: 1 };</script></body></html>',
].join('');

function odpowiedz(tekm: string, ok = true): Response {
  return { ok, status: ok ? 200 : 500, text: async () => tekm } as Response;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GraveyardApp', () => {
  it('pokazuje „ładuję", a potem wstawia stół do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<GraveyardApp />);

    expect(screen.getByTestId('graveyard')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('graveyard-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_STOŁU));
    });

    const ramka = screen.getByTestId('graveyard-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Graveyard — pinball');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('GRAVEYARD');
    expect(screen.getByTestId('graveyard')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('graveyard-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/graveyard-pinball.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_STOŁU));
    vi.stubGlobal('fetch', pobierz);

    render(<GraveyardApp />);

    await waitFor(() => expect(screen.getByTestId('graveyard-blad')).toBeInTheDocument());
    expect(screen.getByTestId('graveyard')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('graveyard-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('graveyard-ponów'));

    await waitFor(() => expect(screen.getByTestId('graveyard-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<GraveyardApp />);

    await waitFor(() => expect(screen.getByTestId('graveyard-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('graveyard-ramka')).toBeNull();
  });

  it('podpowiedź klawiaturowa pojawia się dopiero przy stole', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_STOŁU)));

    render(<GraveyardApp />);
    expect(screen.queryByTestId('graveyard-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('graveyard-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('graveyard-stopka')).toHaveTextContent('spacja wyrzutnia');
  });
});
