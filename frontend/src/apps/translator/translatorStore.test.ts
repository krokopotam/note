/**
 * The translator window's decisions, without a window.
 *
 * What is checked here is the ordering and the timing: the question about the
 * language only after the typing stops, the settings written once rather than per
 * click, a translation that can be stopped, a picture that comes back as text in
 * the left pane. None of it needs a browser, and all of it is the kind of thing
 * that is silently wrong when somebody moves an `await`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRANSLATOR_AUTO } from '@note/shared/manifest';
import { translatorApi } from './translatorApi';
import { stopTranslator, translatorDefaults, useTranslator } from './translatorStore';
import type { TranslatorSettings } from '../../api/types';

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

const settings = (overrides: Partial<TranslatorSettings> = {}): TranslatorSettings => ({
  source: TRANSLATOR_AUTO,
  target: 'en',
  default_source: 'pl',
  default_target: 'en',
  context: '',
  ocr_auto: true,
  ...overrides,
});

const status = {
  default: 's2',
  providers: [
    { alias: 's1', name: 's1', online: false },
    { alias: 's2', name: 's2', online: true },
  ],
};

const store = () => useTranslator.getState();

beforeEach(() => {
  stopTranslator();
  useTranslator.setState(translatorDefaults);
  vi.clearAllMocks();
  api.status.mockResolvedValue(status);
  api.settings.mockResolvedValue(settings());
  api.saveSettings.mockResolvedValue(settings());
  api.detect.mockResolvedValue({ language: 'de' });
  api.readImage.mockResolvedValue({ text: 'PARAGON\nmleko 3,99', chars: 20, llm_name: 's2' });
});

describe('opening the window', () => {
  it('reads what the account chose and which models answer', async () => {
    await store().init();

    expect(api.settings).toHaveBeenCalled();
    expect(api.status).toHaveBeenCalled();
    expect(store().defaultLlm).toBe('s2');
    expect(store().providers).toEqual(status.providers);
    expect(store().statusLoaded).toBe(true);
  });

  it('does not call every model dead when the probe fails', async () => {
    api.status.mockRejectedValue(new Error('backend tłumaczeń nie odpowiada'));
    await store().init();

    expect(store().statusLoaded).toBe(false);
    expect(store().providers).toEqual([]);
  });
});

describe('translating', () => {
  it('sends the pair, the hint and the model, and shows the answer as it arrives', async () => {
    useTranslator.setState({ source: 'pl', target: 'de', context: 'umowa', llm: 's2' });
    store().setSourceText('Dzień dobry');

    api.translate.mockImplementation(async (_payload, onToken) => {
      onToken('Guten ');
      onToken('Tag');
    });

    await store().translate();

    expect(api.translate).toHaveBeenCalledWith(
      { text: 'Dzień dobry', source: 'pl', target: 'de', context: 'umowa', llm: 's2' },
      expect.any(Function),
      expect.any(AbortSignal),
    );
    expect(store().targetText).toBe('Guten Tag');
    expect(store().translating).toBe(false);
    expect(store().message).toMatchObject({ kind: 'success' });
  });

  it('asks for detection by sending no language at all', async () => {
    useTranslator.setState({ source: TRANSLATOR_AUTO, target: 'en' });
    store().setSourceText('Hello there');
    api.translate.mockImplementation(async (_payload, onToken) => onToken('Cześć'));

    await store().translate();

    expect(api.translate.mock.calls[0][0]).toMatchObject({ source: '' });
  });

  it('refuses to translate Polish into Polish', async () => {
    useTranslator.setState({ source: 'pl', target: 'pl', sourceText: 'coś' });

    await store().translate();

    expect(api.translate).not.toHaveBeenCalled();
    expect(store().message).toMatchObject({ kind: 'error' });
  });

  it('says so when there is nothing to translate', async () => {
    store().setSourceText('   ');
    await store().translate();

    expect(api.translate).not.toHaveBeenCalled();
    expect(store().message).toMatchObject({ kind: 'error', text: 'Wpisz tekst do przetłumaczenia.' });
  });

  it('reports what the model answered instead of a translation', async () => {
    useTranslator.setState({ source: 'pl', target: 'en', sourceText: 'coś' });
    api.translate.mockRejectedValue(new Error('Nieznany model'));

    await store().translate();

    expect(store().message).toMatchObject({ kind: 'error', text: 'Nieznany model' });
    expect(store().translating).toBe(false);
  });

  it('is stopped by the same button that started it', async () => {
    useTranslator.setState({ source: 'pl', target: 'en', sourceText: 'długi tekst' });

    let aborted = false;
    api.translate.mockImplementation(
      (_payload, _onToken, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            aborted = true;
            const error = new Error('Anulowano');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );

    const running = store().translate();
    // The state has to say "translating" before the person can click again.
    await vi.waitFor(() => expect(store().translating).toBe(true));
    await store().translate();
    await running;

    expect(aborted).toBe(true);
    expect(store().translating).toBe(false);
    expect(store().message).toMatchObject({ kind: 'info', text: 'Anulowano tłumaczenie.' });
  });
});

describe('detecting the language', () => {
  it('asks only after the typing stops, and only with detection on', async () => {
    vi.useFakeTimers();
    try {
      useTranslator.setState({ source: TRANSLATOR_AUTO });
      store().setSourceText('Guten Tag');
      store().setSourceText('Guten Tag!');

      expect(api.detect).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1600);

      expect(api.detect).toHaveBeenCalledTimes(1);
      expect(api.detect).toHaveBeenCalledWith('Guten Tag!', undefined);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not ask about a word that is too short to have a language', async () => {
    vi.useFakeTimers();
    try {
      store().setSourceText('go');
      await vi.advanceTimersByTimeAsync(2000);
      expect(api.detect).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('points the pair where the detected language asks for', async () => {
    vi.useFakeTimers();
    try {
      useTranslator.setState({ source: TRANSLATOR_AUTO, target: 'en', default_source: 'pl', default_target: 'en' });
      await store().init();

      store().setSourceText('Guten Tag');
      await vi.advanceTimersByTimeAsync(1600);

      expect(store().source).toBe('de');
      expect(store().target).toBe('pl');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the choice alone when the model cannot tell', async () => {
    api.detect.mockResolvedValue({ language: 'unknown' });
    vi.useFakeTimers();
    try {
      useTranslator.setState({ source: TRANSLATOR_AUTO, target: 'en' });
      await store().init();

      store().setSourceText('123456');
      await vi.advanceTimersByTimeAsync(1600);

      expect(api.detect).toHaveBeenCalled();
      expect(store().source).toBe(TRANSLATOR_AUTO);
      expect(store().target).toBe('en');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('settings of the account', () => {
  it('writes them once, after the clicking settles', async () => {
    vi.useFakeTimers();
    try {
      await store().init();
      store().setSource('pl');
      store().setTarget('de');
      store().setContext('korespondencja');

      expect(api.saveSettings).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(700);

      expect(api.saveSettings).toHaveBeenCalledTimes(1);
      expect(api.saveSettings.mock.calls[0][0]).toMatchObject({
        source: 'pl',
        target: 'de',
        context: 'korespondencja',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the model out of what is remembered', async () => {
    store().setLlm('s1');
    expect(store().llm).toBe('s1');

    vi.useFakeTimers();
    try {
      store().setContext('x');
      await vi.advanceTimersByTimeAsync(700);
    } finally {
      vi.useRealTimers();
    }

    expect(Object.keys(api.saveSettings.mock.calls[0][0])).not.toContain('llm');
  });

  it('refuses a default pair that translates a language onto itself', async () => {
    await store().init();
    store().setDefaultPair('de', 'de');

    expect(store().default_source).toBe('pl');
    expect(store().message).toMatchObject({ kind: 'error' });
  });

  it('brings the default pair back when asked', async () => {
    useTranslator.setState(settings({ source: 'ru', target: 'zh', default_source: 'pl', default_target: 'de' }));

    store().applyDefaults();

    expect(store().source).toBe('pl');
    expect(store().target).toBe('de');
  });
});

describe('swapping and clearing', () => {
  it('exchanges languages and texts together', () => {
    useTranslator.setState({ source: 'pl', target: 'de', sourceText: 'Cześć', targetText: 'Hallo' });

    store().swap();

    expect(store().source).toBe('de');
    expect(store().target).toBe('pl');
    expect(store().sourceText).toBe('Hallo');
    expect(store().targetText).toBe('Cześć');
  });

  it('empties both panes', () => {
    useTranslator.setState({ sourceText: 'a', targetText: 'b' });
    store().clear();

    expect(store().sourceText).toBe('');
    expect(store().targetText).toBe('');
  });
});

describe('a picture read into the left pane', () => {
  const picture = () => new File([new Uint8Array([1, 2, 3])], 'paragon.jpg', { type: 'image/jpeg' });

  it('appends the text it found and translates it when that switch is on', async () => {
    useTranslator.setState(settings({ ocr_auto: true, source: 'pl', target: 'en' }));
    store().setSourceText('nota');
    api.translate.mockImplementation(async (_payload, onToken) => onToken('note'));

    await store().readPicture(picture());

    expect(store().sourceText).toBe('nota\nPARAGON\nmleko 3,99');
    expect(store().picture).toMatchObject({ state: 'done', note: 'Przepisano 20 znaków · s2' });
    expect(api.translate).toHaveBeenCalledTimes(1);
    expect(store().targetText).toBe('note');
    expect(store().reading).toBe(false);
  });

  it('leaves the text alone when auto-translate is off', async () => {
    useTranslator.setState(settings({ ocr_auto: false }));

    await store().readPicture(picture());

    expect(api.translate).not.toHaveBeenCalled();
    expect(store().picture).toMatchObject({ state: 'done' });
  });

  it('asks which language the picture is in before translating it', async () => {
    useTranslator.setState(settings({ source: TRANSLATOR_AUTO, target: 'en', ocr_auto: true }));

    await store().readPicture(picture());

    expect(api.detect).toHaveBeenCalledWith('PARAGON\nmleko 3,99', undefined);
    expect(store().source).toBe('de');
    expect(store().target).toBe('pl');
  });

  it('sends the hint and the model with the picture', async () => {
    useTranslator.setState({ ...settings({ context: 'pismo ręczne' }), llm: 's1' });

    await store().readPicture(picture());

    expect(api.readImage).toHaveBeenCalledWith(expect.anything(), { hint: 'pismo ręczne', llm: 's1' });
  });

  it('shows what the model said when the picture had nothing to read', async () => {
    api.readImage.mockResolvedValue({ text: '', chars: 0, llm_name: 's2' });

    await store().readPicture(picture());

    expect(store().picture).toMatchObject({ state: 'failed', note: 'Na zdjęciu nie ma tekstu do przepisania.' });
    expect(store().message).toMatchObject({ kind: 'error' });
  });

  it('refuses a file that is not a picture', async () => {
    await store().readPicture(new File(['tekst'], 'notatka.txt', { type: 'text/plain' }));

    expect(api.readImage).not.toHaveBeenCalled();
    expect(store().message).toMatchObject({ kind: 'error', text: 'To nie jest plik graficzny.' });
  });

  it('does not start a second reading while the first one runs', async () => {
    let release: () => void = () => {};
    api.readImage.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve({ text: 'raz', chars: 3, llm_name: 's2' });
      }),
    );
    useTranslator.setState({ reading: true });

    await store().readPicture(picture());

    expect(api.readImage).not.toHaveBeenCalled();
    release();
  });
});
