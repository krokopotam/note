/**
 * The translator window, driven like a person: type, translate, swap, read a
 * picture, stop a translation that is taking too long.
 *
 * The API is a mock — the window is not what proves that a model answers. What is
 * proved here is that the window asks for the right thing at the right moment and
 * says something a person can read when it does not work.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translatorApi } from './translatorApi';
import { TranslatorApp } from './TranslatorApp';
import { stopTranslator, translatorDefaults, useTranslator } from './translatorStore';

vi.mock('./translatorApi', () => ({
  translatorApi: {
    status: vi.fn(),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    detect: vi.fn(),
    readImage: vi.fn(),
    translate: vi.fn(),
  },
}));

const api = vi.mocked(translatorApi);

const renderWindow = (payload: Record<string, unknown> = {}) =>
  render(<TranslatorApp windowKey="translator" appId="translator" payload={payload} />);

const source = () => screen.getByPlaceholderText(/Wpisz tekst do przetłumaczenia/) as HTMLTextAreaElement;
const result = () => screen.getByRole('textbox', { name: 'Tłumaczenie' }) as HTMLTextAreaElement;

const picture = (name: string, type: string) =>
  new File([new Uint8Array([1, 2, 3])], name, { type });

/** The two hidden inputs behind „Wybierz zdjęcie" and „Zrób zdjęcie". */
const fileInput = (container: HTMLElement, index: number) =>
  container.querySelectorAll('input[type="file"]')[index] as HTMLInputElement;

beforeEach(() => {
  stopTranslator();
  useTranslator.setState(translatorDefaults);
  vi.clearAllMocks();

  api.status.mockResolvedValue({
    default: 's2',
    providers: [
      { alias: 's1', name: 's1', online: false },
      { alias: 's2', name: 's2', online: true },
    ],
  });
  api.settings.mockResolvedValue({
    source: 'pl',
    target: 'en',
    default_source: 'pl',
    default_target: 'en',
    context: '',
    ocr_auto: true,
  });
  api.saveSettings.mockResolvedValue({
    source: 'pl',
    target: 'en',
    default_source: 'pl',
    default_target: 'en',
    context: '',
    ocr_auto: true,
  });
  api.translate.mockResolvedValue(undefined);
  api.readImage.mockResolvedValue({ text: 'PARAGON', chars: 7, llm_name: 's2' });
});

afterEach(() => {
  stopTranslator();
});

describe('opening', () => {
  it('shows the models the service offered and marks the one that answers', async () => {
    renderWindow();

    const model = await screen.findByLabelText('Model');
    expect(model).toHaveDisplayValue('s2');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toContain('s1');
  });

  it('restores the pair the account chose', async () => {
    api.settings.mockResolvedValue({
      source: 'de',
      target: 'pl',
      default_source: 'pl',
      default_target: 'en',
      context: 'umowa',
      ocr_auto: false,
    });

    renderWindow();

    await waitFor(() => expect(screen.getByLabelText('Język źródłowy')).toHaveDisplayValue('Niemiecki'));
    expect(screen.getByLabelText('Język docelowy')).toHaveDisplayValue('Polski');
    expect(screen.getByLabelText('Kontekst tłumaczenia')).toHaveValue('umowa');
    expect(screen.getByLabelText('Auto-tłumaczenie po odczycie zdjęcia')).toHaveAttribute('aria-pressed', 'false');
  });

  it('takes the text it was opened with', async () => {
    renderWindow({ text: 'tekst z notatki' });

    await waitFor(() => expect(source().value).toBe('tekst z notatki'));
  });
});

describe('translating', () => {
  it('asks for the pair on screen and shows the answer', async () => {
    api.translate.mockImplementation(async (_payload, onToken) => {
      onToken('Hello ');
      onToken('world');
    });
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.type(source(), 'Dzień dobry');
    await userEvent.click(screen.getByRole('button', { name: 'Tłumacz' }));

    await waitFor(() => expect(result().value).toBe('Hello world'));
    expect(api.translate).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Dzień dobry', source: 'pl', target: 'en' }),
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it('sends the hint typed above the panes', async () => {
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.type(screen.getByLabelText('Kontekst tłumaczenia'), 'umowa prawna');
    await userEvent.type(source(), 'tekst');
    await userEvent.click(screen.getByRole('button', { name: 'Tłumacz' }));

    expect(api.translate.mock.calls[0][0]).toMatchObject({ context: 'umowa prawna' });
  });

  it('is cancelled from the same button, which says so while it runs', async () => {
    api.translate.mockImplementation(
      (_payload, _onToken, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            const error = new Error('Anulowano');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.type(source(), 'długi tekst');
    await userEvent.click(screen.getByRole('button', { name: 'Tłumacz' }));

    const cancel = await screen.findByRole('button', { name: 'Anuluj…' });
    await userEvent.click(cancel);

    expect(await screen.findByRole('status')).toHaveTextContent('Anulowano tłumaczenie.');
  });

  it('translates with Ctrl+Enter', async () => {
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.type(source(), 'skrót');
    fireEvent.keyDown(source(), { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(api.translate).toHaveBeenCalled());
  });

  it('does not ask for a translation of an empty pane', async () => {
    renderWindow();
    await screen.findByLabelText('Model');

    expect(screen.getByRole('button', { name: 'Tłumacz' })).toBeDisabled();
    expect(api.translate).not.toHaveBeenCalled();
  });

  it('shows what the model answered when it answered with a complaint', async () => {
    api.translate.mockRejectedValue(new Error('Model nie odpowiedział'));
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.type(source(), 'cos');
    await userEvent.click(screen.getByRole('button', { name: 'Tłumacz' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Model nie odpowiedział');
  });
});

describe('languages', () => {
  it('swaps the two languages and the two texts with them', async () => {
    api.settings.mockResolvedValue({
      source: 'pl',
      target: 'de',
      default_source: 'pl',
      default_target: 'en',
      context: '',
      ocr_auto: true,
    });
    renderWindow();
    await waitFor(() => expect(screen.getByLabelText('Język źródłowy')).toHaveDisplayValue('Polski'));

    await userEvent.type(source(), 'Cześć');
    // The result pane is read-only, so a person gets text into it by translating.
    useTranslator.setState({ targetText: 'Hallo' });

    await userEvent.click(screen.getByRole('button', { name: 'Zamień języki i teksty' }));

    expect(screen.getByLabelText('Język źródłowy')).toHaveDisplayValue('Niemiecki');
    expect(screen.getByLabelText('Język docelowy')).toHaveDisplayValue('Polski');
    expect(source().value).toBe('Hallo');
    expect(result().value).toBe('Cześć');
  });

  it('remembers the pair as the default when asked', async () => {
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.selectOptions(screen.getByLabelText('Język źródłowy'), 'de');
    await userEvent.selectOptions(screen.getByLabelText('Język docelowy'), 'it');
    await userEvent.click(screen.getByRole('button', { name: '⭐ Domyślne' }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalled());
    const saved = api.saveSettings.mock.calls.at(-1)?.[0];
    expect(saved).toMatchObject({ default_source: 'de', default_target: 'it' });
  });

  it('brings the saved pair back', async () => {
    api.settings.mockResolvedValue({
      source: 'pl',
      target: 'en',
      default_source: 'pl',
      default_target: 'de',
      context: '',
      ocr_auto: true,
    });
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.selectOptions(screen.getByLabelText('Język docelowy'), 'zh');
    await userEvent.click(screen.getByRole('button', { name: '↩️ Przywróć' }));

    expect(screen.getByLabelText('Język docelowy')).toHaveDisplayValue('Niemiecki');
  });
});

describe('a picture', () => {
  it('sends a dropped photo and puts the text it found in the left pane', async () => {
    const { container } = renderWindow();
    await screen.findByLabelText('Model');

    fireEvent.drop(container.querySelector('[data-testid="pane-source"]')!, {
      dataTransfer: { types: ['Files'], files: [picture('paragon.jpg', 'image/jpeg')] },
    });

    await waitFor(() => expect(api.readImage).toHaveBeenCalled());
    await waitFor(() => expect(source().value).toBe('PARAGON'));
    expect(screen.getByText('paragon.jpg')).toBeInTheDocument();
  });

  it('sends the picture chosen with the gallery button', async () => {
    const { container } = renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.click(screen.getByRole('button', { name: 'Wybierz zdjęcie' }));
    fireEvent.change(fileInput(container, 0), { target: { files: [picture('foto.png', 'image/png')] } });

    await waitFor(() => expect(api.readImage).toHaveBeenCalled());
  });

  it('does not send a file that is not a picture', async () => {
    const { container } = renderWindow();
    await screen.findByLabelText('Model');

    fireEvent.change(fileInput(container, 0), { target: { files: [picture('notatka.txt', 'text/plain')] } });

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('To nie jest plik graficzny.'));
    expect(api.readImage).not.toHaveBeenCalled();
  });
});

describe('result tools', () => {
  it('copies the translation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    useTranslator.setState({ targetText: 'Hello' });
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.click(screen.getByRole('button', { name: 'Kopiuj tłumaczenie' }));

    expect(writeText).toHaveBeenCalledWith('Hello');
  });

  it('clears both panes', async () => {
    useTranslator.setState({ sourceText: 'a', targetText: 'b' });
    renderWindow();
    await screen.findByLabelText('Model');

    await userEvent.click(screen.getByRole('button', { name: 'Wyczyść pola' }));

    expect(source().value).toBe('');
    expect(result().value).toBe('');
  });
});
