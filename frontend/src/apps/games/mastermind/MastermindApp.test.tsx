import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MastermindApp } from './MastermindApp';

/**
 * Ramka ma dostać plik gierki jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoności
 * na „odszyfrowuję kod", i że awaria sieci daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>Mastermind — tajny kod</title></head>',
  '<body><div id="plansza"></div><script>window.__mastermind = { Gra: {} };</script></body></html>',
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

describe('MastermindApp', () => {
  it('pokazuje „odszyfrowuję kod", a potem wstawia planszę do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<MastermindApp />);

    expect(screen.getByTestId('mastermind')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('mastermind-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('mastermind-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Mastermind — odgadnij tajny kod');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('Mastermind');
    expect(screen.getByTestId('mastermind')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('mastermind-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/mastermind.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<MastermindApp />);

    await waitFor(() => expect(screen.getByTestId('mastermind-blad')).toBeInTheDocument());
    expect(screen.getByTestId('mastermind')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('mastermind-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('mastermind-ponow'));

    await waitFor(() => expect(screen.getByTestId('mastermind-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<MastermindApp />);

    await waitFor(() => expect(screen.getByTestId('mastermind-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('mastermind-ramka')).toBeNull();
  });

  it('podpowiedź sterowania pojawia się dopiero przy planszy', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_GRY)));

    render(<MastermindApp />);
    expect(screen.queryByTestId('mastermind-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('mastermind-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('mastermind-stopka')).toHaveTextContent('znacznik');
    expect(screen.getByTestId('mastermind-stopka')).toHaveTextContent('kodzie');
  });
});
