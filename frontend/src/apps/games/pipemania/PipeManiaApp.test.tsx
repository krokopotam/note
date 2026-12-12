import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PipeManiaApp } from './PipeManiaApp';

/**
 * Ramka ma dostać plik gierki jako `srcDoc`, więc testy pilnują trzech rzeczy:
 * że treść rzeczywiście trafia do ramki, że okno nie zostaje w nieskończoność
 * na „ładuję", i że awaria networku daje przycisk, a nie puste okno.
 */
const HTML_GRY = [
  '<!DOCTYPE html><html lang="pl"><head><title>PIPE MANIA</title></head>',
  '<body><canvas id="grafika"></canvas><script>window.__pm = { gra: {} };</script></body></html>',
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

describe('PipeManiaApp', () => {
  it('pokazuje „ładuję", a potem wstawia planszę do ramki', async () => {
    let rozwiaz: (r: Response) => void = () => {};
    const pobieranie = new Promise<Response>((d) => {
      rozwiaz = d;
    });
    const pobierz = vi.fn<(url: string) => Promise<Response>>();
    pobierz.mockImplementation(() => pobieranie);
    vi.stubGlobal('fetch', pobierz);

    const { container } = render(<PipeManiaApp />);

    expect(screen.getByTestId('pipemania')).toHaveAttribute('data-stan', 'ladowanie');
    expect(screen.getByTestId('pipemania-ladowanie')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      rozwiaz(odpowiedz(HTML_GRY));
    });

    const ramka = screen.getByTestId('pipemania-ramka');
    expect(ramka).toBeInTheDocument();
    expect(ramka).toHaveAttribute('title', 'Pipe Mania — układanie rur');
    expect(ramka.getAttribute('srcdoc') ?? ramka.getAttribute('srcDoc')).toContain('PIPE MANIA');
    expect(screen.getByTestId('pipemania')).toHaveAttribute('data-stan', 'gra');
    expect(screen.queryByTestId('pipemania-ladowanie')).toBeNull();
    expect(pobierz).toHaveBeenCalledTimes(1);
    expect(pobierz.mock.calls[0][0]).toBe('/pipe-mania.html');
  });

  it('awaria pobierania daje przycisk, który próbuje jeszcze raz', async () => {
    const pobierz = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(odpowiedz(HTML_GRY));
    vi.stubGlobal('fetch', pobierz);

    render(<PipeManiaApp />);

    await waitFor(() => expect(screen.getByTestId('pipemania-blad')).toBeInTheDocument());
    expect(screen.getByTestId('pipemania')).toHaveAttribute('data-stan', 'blad');
    expect(screen.queryByTestId('pipemania-ramka')).toBeNull();

    fireEvent.click(screen.getByTestId('pipemania-ponow'));

    await waitFor(() => expect(screen.getByTestId('pipemania-ramka')).toBeInTheDocument());
    expect(pobierz).toHaveBeenCalledTimes(2);
  });

  it('kod HTTP 500 to też awaria, nie pusta ramka', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz('', false)));

    render(<PipeManiaApp />);

    await waitFor(() => expect(screen.getByTestId('pipemania-blad')).toBeInTheDocument());
    expect(screen.queryByTestId('pipemania-ramka')).toBeNull();
  });

  it('podpowiedź sterowania pojawia się dopiero przy planszy', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedz(HTML_GRY)));

    render(<PipeManiaApp />);
    expect(screen.queryByTestId('pipemania-stopka')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('pipemania-ramka')).toBeInTheDocument());
    expect(screen.getByTestId('pipemania-stopka')).toHaveTextContent('obraca');
    expect(screen.getByTestId('pipemania-stopka')).toHaveTextContent('przytrzymanie');
  });
});