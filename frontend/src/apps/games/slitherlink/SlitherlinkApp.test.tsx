import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SlitherlinkApp } from './SlitherlinkApp';

/**
 * Ramka ma dostać plik gierki jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoności
 * na „składam pętlę", i że awaria sieci daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>Slitherlink — pętla</title></head>',
  '<body><svg id="plansza"></svg><script>window.__slitherlink = { Gra: {} };</script></body></html>',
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

describe('SlitherlinkApp', () => {
  it('pokazuje „składam pętlę", a potem wstawia planszę do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<SlitherlinkApp />);

    expect(screen.getByTestId('slitherlink')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('slitherlink-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('slitherlink-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Slitherlink — jedna zamknięta pętla');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('Slitherlink');
    expect(screen.getByTestId('slitherlink')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('slitherlink-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/slitherlink.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<SlitherlinkApp />);

    await waitFor(() => expect(screen.getByTestId('slitherlink-blad')).toBeInTheDocument());
    expect(screen.getByTestId('slitherlink')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('slitherlink-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('slitherlink-ponow'));

    await waitFor(() => expect(screen.getByTestId('slitherlink-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<SlitherlinkApp />);

    await waitFor(() => expect(screen.getByTestId('slitherlink-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('slitherlink-ramka')).toBeNull();
  });

  it('podpowiedź sterowania pojawia się dopiero przy planszy', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_GRY)));

    render(<SlitherlinkApp />);
    expect(screen.queryByTestId('slitherlink-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('slitherlink-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('slitherlink-stopka')).toHaveTextContent('krzyżyk');
    expect(screen.getByTestId('slitherlink-stopka')).toHaveTextContent('pętli');
  });
});