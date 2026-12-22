import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SzachalizatorApp } from './SzachalizatorApp';

const response = (text: string, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => text }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe('SzachalizatorApp', () => {
  it('wczytuje samodzielny HTML do ramki note', async () => {
    const fetchMock = vi.fn(async () => response('<!doctype html><title>Szachalizator</title>'));
    vi.stubGlobal('fetch', fetchMock);
    render(<SzachalizatorApp />);
    const frame = await screen.findByTestId('szachalizator-ramka');
    expect(frame.getAttribute('srcdoc')).toContain('Szachalizator');
    expect(fetchMock).toHaveBeenCalledWith('/szachalizator/index.html');
  });

  it('oferuje ponowienie po błędzie HTTP', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response('portal'));
    vi.stubGlobal('fetch', fetchMock);
    render(<SzachalizatorApp />);
    await waitFor(() => expect(screen.getByText('Nie udało się wczytać portalu.')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Spróbuj jeszcze raz'));
    await screen.findByTestId('szachalizator-ramka');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
