import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UnblockMeApp } from './UnblockMeApp';

/**
 * Ramka ma dostać plik gierki jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoności
 * na „układam planszę", i że awaria sieci daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>Unblock Me — czerwony klocek</title></head>',
  '<body><div id="siatka"></div><script>window.__unblockme = { LOGIKA: {} };</script></body></html>',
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

describe('UnblockMeApp', () => {
  it('pokazuje „układam planszę", a potem wstawia planszę do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<UnblockMeApp />);

    expect(screen.getByTestId('unblockme')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('unblockme-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('unblockme-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Unblock Me — uwolnij czerwony klocek');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('Unblock Me');
    expect(screen.getByTestId('unblockme')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('unblockme-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/unblock-me.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<UnblockMeApp />);

    await waitFor(() => expect(screen.getByTestId('unblockme-blad')).toBeInTheDocument());
    expect(screen.getByTestId('unblockme')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('unblockme-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('unblockme-ponow'));

    await waitFor(() => expect(screen.getByTestId('unblockme-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<UnblockMeApp />);

    await waitFor(() => expect(screen.getByTestId('unblockme-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('unblockme-ramka')).toBeNull();
  });

  it('podpowiedź sterowania pojawia się dopiero przy planszy', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_GRY)));

    render(<UnblockMeApp />);
    expect(screen.queryByTestId('unblockme-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('unblockme-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('unblockme-stopka')).toHaveTextContent('czerwony');
    expect(screen.getByTestId('unblockme-stopka')).toHaveTextContent('ruch');
  });
});