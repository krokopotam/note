import { create } from 'zustand';
import { TRANSLATOR_AUTO } from '@note/shared/manifest';
import { translatorApi } from './translatorApi';
import { isKnownLanguage, languageLabel, partnerOf, swapPair, wireCode } from './languages';
import { prepareImage } from './image';
import type { TranslatorProvider, TranslatorSettings } from '../../api/types';

/**
 * The translator window's state.
 *
 * Two clocks live in here and neither belongs in React state:
 *   * the *detect* clock — a person typing should not pay for a model call on
 *     every keystroke, so the question is asked 1.5 s after the typing stops,
 *   * the *settings* clock — a language chosen is worth remembering, but not worth
 *     a request per click.
 *
 * A streamed translation is buffered for a moment before it reaches the screen.
 * One token is not worth a render: at the speed a model writes, a long answer
 * would repaint the window hundreds of times for the same three sentences.
 *
 * What is persisted is what the account chose (languages, hint, the picture
 * switch). What is not: the text in the two panes — a translation is a thing you
 * take with you, not a thing you come back to.
 */

const DETECT_MS = 1500;
const SETTINGS_SAVE_MS = 600;
/** How often the window repaints a stream that is still arriving. */
const STREAM_FLUSH_MS = 60;
const MESSAGE_FADE_MS = 4000;

export interface TranslatorMessage {
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface PictureStrip {
  name: string;
  state: 'working' | 'done' | 'failed';
  note: string;
  /** Object URL of the thumbnail, revoked when the strip goes away. */
  thumb: string | null;
}

interface TranslatorStore extends TranslatorSettings {
  sourceText: string;
  targetText: string;

  /** Model chosen by hand; `null` means „whatever the service considers default". */
  llm: string | null;
  /** The model the service itself points at when nobody chooses. */
  defaultLlm: string | null;
  providers: TranslatorProvider[];
  /** False until the first answer about models — an unknown state is not offline. */
  statusLoaded: boolean;

  translating: boolean;
  reading: boolean;
  picture: PictureStrip | null;
  scrollLocked: boolean;
  message: TranslatorMessage | null;

  init: () => Promise<void>;
  refreshStatus: () => Promise<void>;

  setSourceText: (text: string) => void;
  setSource: (code: string) => void;
  setTarget: (code: string) => void;
  setContext: (value: string) => void;
  setLlm: (alias: string | null) => void;
  setDefaultPair: (source: string, target: string) => void;
  applyDefaults: () => void;
  toggleOcrAuto: () => void;
  toggleScrollLock: () => void;

  swap: () => void;
  clear: () => void;
  translate: () => Promise<void>;
  cancel: () => void;
  readPicture: (file: File) => Promise<void>;
  closePicture: () => void;
  dismissMessage: () => void;
}

/** The settings of a window that has not been told anything yet. */
export const translatorSettingsDefaults: TranslatorSettings = {
  source: TRANSLATOR_AUTO,
  target: 'en',
  default_source: 'pl',
  default_target: 'en',
  context: '',
  ocr_auto: true,
};

/** State plus its reset point, so tests can start the window from zero. */
export const translatorDefaults = {
  ...translatorSettingsDefaults,
  sourceText: '',
  targetText: '',
  llm: null as string | null,
  defaultLlm: null as string | null,
  providers: [] as TranslatorProvider[],
  statusLoaded: false,
  translating: false,
  reading: false,
  picture: null as PictureStrip | null,
  scrollLocked: false,
  message: null as TranslatorMessage | null,
};

let detectTimer: ReturnType<typeof setTimeout> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let fadeTimer: ReturnType<typeof setTimeout> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let inflight: AbortController | null = null;

/** Stops every clock and the request in flight. Called when the window closes. */
export function stopTranslator(): void {
  if (detectTimer) clearTimeout(detectTimer);
  if (saveTimer) clearTimeout(saveTimer);
  if (fadeTimer) clearTimeout(fadeTimer);
  if (flushTimer) clearTimeout(flushTimer);
  detectTimer = saveTimer = fadeTimer = flushTimer = null;
  inflight?.abort();
  inflight = null;
  revokeThumb(useTranslator.getState().picture);
}

function revokeThumb(picture: PictureStrip | null): void {
  if (picture?.thumb && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(picture.thumb);
}

/** Text carried by the stream but not yet worth a render. */
let buffer = '';

export const useTranslator = create<TranslatorStore>((set, get) => {
  /** Show something, and let the friendly kinds fade away on their own. */
  const show = (kind: TranslatorMessage['kind'], text: string) => {
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = null;
    if (kind !== 'error') {
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        set({ message: null });
      }, MESSAGE_FADE_MS);
    }
    set({ message: { kind, text } });
  };

  /** Remember what the account chose, once the clicking settles. */
  const remember = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      const { source, target, default_source, default_target, context, ocr_auto } = get();
      try {
        await translatorApi.saveSettings({
          source,
          target,
          default_source,
          default_target,
          context,
          ocr_auto,
        });
      } catch {
        // A setting that did not make it is not worth interrupting a translation
        // for: the next change tries again, and the window works either way.
      }
    }, SETTINGS_SAVE_MS);
  };

  const flushBuffer = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!buffer) return;
    const piece = buffer;
    buffer = '';
    set((state) => ({ targetText: state.targetText + piece }));
  };

  /** Ask the model which language this is, then point the pair at something useful. */
  const detect = async (text: string) => {
    try {
      const answer = await translatorApi.detect(text, get().llm ?? undefined);
      const language = answer.language;
      if (!language || language === 'unknown' || !isKnownLanguage(language)) return;

      const state = get();
      if (language === state.source) return;

      const target = partnerOf(language, state.default_source, state.default_target);
      if (target === language) return;

      set({ source: language, target });
      remember();
      show(
        'success',
        `🌐 Wykryto język: ${languageLabel(language)} → tłumaczę na ${languageLabel(target).toLowerCase()}`,
      );
    } catch {
      // Detection is a convenience; a model that will not answer leaves the choice
      // where the person left it.
    }
  };

  const scheduleDetect = () => {
    if (detectTimer) clearTimeout(detectTimer);
    detectTimer = null;
    const { source, sourceText } = get();
    if (source !== TRANSLATOR_AUTO || sourceText.trim().length <= 3) return;
    detectTimer = setTimeout(() => {
      detectTimer = null;
      const again = get();
      if (again.source === TRANSLATOR_AUTO && again.sourceText.trim().length > 3) {
        void detect(again.sourceText.trim());
      }
    }, DETECT_MS);
  };

  return {
    ...translatorDefaults,

    async init() {
      await Promise.all([get().refreshStatus(), loadSettings(set, show)]);
    },

    async refreshStatus() {
      try {
        const status = await translatorApi.status();
        set({ providers: status.providers, defaultLlm: status.default, statusLoaded: true });
      } catch {
        // No answer about the models is not the same as every model being down:
        // the choice stays as it was and the next poll tries again.
      }
    },

    setSourceText(text) {
      set({ sourceText: text });
      scheduleDetect();
    },

    setSource(code) {
      set({ source: code });
      remember();
      if (code !== TRANSLATOR_AUTO && detectTimer) {
        clearTimeout(detectTimer);
        detectTimer = null;
      }
    },

    setTarget(code) {
      set({ target: code });
      remember();
    },

    setContext(value) {
      set({ context: value });
      remember();
    },

    /** A model is a now-kind of fact, so it is not written to the account. */
    setLlm(alias) {
      set({ llm: alias });
    },

    setDefaultPair(source, target) {
      if (source === target) {
        show('error', 'Para domyślna nie może tłumaczyć języka na ten sam język.');
        return;
      }
      set({ default_source: source, default_target: target });
      remember();
    },

    applyDefaults() {
      const { default_source, default_target } = get();
      set({ source: default_source, target: default_target });
      remember();
      show('info', `Przywrócono parę domyślną: ${languageLabel(default_source)} → ${languageLabel(default_target)}`);
    },

    toggleOcrAuto() {
      set((state) => ({ ocr_auto: !state.ocr_auto }));
      remember();
    },

    toggleScrollLock() {
      set((state) => ({ scrollLocked: !state.scrollLocked }));
    },

    swap() {
      const state = get();
      const pair = swapPair({ source: state.source, target: state.target }, state);
      const text = state.sourceText;

      set({
        ...pair,
        sourceText: state.targetText,
        targetText: text,
      });
      remember();
    },

    clear() {
      if (detectTimer) clearTimeout(detectTimer);
      detectTimer = null;
      get().closePicture();
      set({ sourceText: '', targetText: '' });
    },

    async translate() {
      const state = get();
      const text = state.sourceText.trim();

      // The same button that starts a translation stops one.
      if (state.translating) {
        get().cancel();
        return;
      }
      if (!text) {
        show('error', 'Wpisz tekst do przetłumaczenia.');
        return;
      }
      if (state.source !== TRANSLATOR_AUTO && state.source === state.target) {
        show('error', 'Ten sam język po obu stronach — wybierz inny.');
        return;
      }

      inflight?.abort();
      inflight = new AbortController();
      buffer = '';
      set({ translating: true, targetText: '' });
      show('info', `🔄 Tłumaczenie (${state.llm ?? 'model domyślny'})…`);

      try {
        await translatorApi.translate(
          {
            text,
            source: wireCode(state.source),
            target: state.target,
            context: state.context,
            ...(state.llm ? { llm: state.llm } : {}),
          },
          (fragment) => {
            buffer += fragment;
            if (!flushTimer) {
              flushTimer = setTimeout(() => {
                flushTimer = null;
                flushBuffer();
              }, STREAM_FLUSH_MS);
            }
          },
          inflight.signal,
        );
        flushBuffer();
        show('success', '✅ Gotowe');
      } catch (error) {
        flushBuffer();
        if ((error as Error)?.name === 'AbortError') {
          show('info', 'Anulowano tłumaczenie.');
        } else {
          show('error', (error as Error).message || 'Nie udało się przetłumaczyć.');
        }
      } finally {
        inflight = null;
        set({ translating: false });
      }
    },

    cancel() {
      if (!inflight) return;
      inflight.abort();
      set({ translating: false });
    },

    async readPicture(file) {
      const state = get();
      if (!(file.type || '').startsWith('image/')) {
        show('error', 'To nie jest plik graficzny.');
        return;
      }
      if (state.reading) {
        show('info', 'Chwila — odczytuję już inne zdjęcie.');
        return;
      }

      const thumb =
        typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
      revokeThumb(state.picture);
      set({
        reading: true,
        picture: { name: file.name || 'zdjęcie', state: 'working', note: 'Przygotowywanie zdjęcia…', thumb },
      });

      try {
        const prepared = await prepareImage(file);
        set((current) => ({
          picture: current.picture ? { ...current.picture, note: 'Wysyłam zdjęcie do modelu…' } : null,
        }));

        const answer = await translatorApi.readImage(prepared, {
          hint: state.context,
          llm: state.llm ?? undefined,
        });

        if (!answer.text) throw new Error('Na zdjęciu nie ma tekstu do przepisania.');

        set((current) => ({
          sourceText: current.sourceText ? `${current.sourceText.replace(/\s+$/, '')}\n${answer.text}` : answer.text,
          picture: current.picture
            ? { ...current.picture, state: 'done', note: `Przepisano ${answer.chars} znaków · ${answer.llm_name}` }
            : null,
        }));
        show('success', `📷 Przepisano ${answer.chars} znaków`);

        if (get().ocr_auto) {
          const text = answer.text.trim();
          if (get().source === TRANSLATOR_AUTO && text.length > 3) await detect(text);
          await get().translate();
        }
      } catch (error) {
        const message = (error as Error).message || 'Nie udało się odczytać zdjęcia.';
        set((current) => ({
          picture: current.picture ? { ...current.picture, state: 'failed', note: message } : null,
        }));
        show('error', `📷 ${message}`);
      } finally {
        set({ reading: false });
      }
    },

    closePicture() {
      const picture = get().picture;
      if (!picture) return;
      revokeThumb(picture);
      set({ picture: null });
    },

    dismissMessage() {
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = null;
      set({ message: null });
    },
  };
});

/** The account's settings, once — a window that opens does not start from zero. */
async function loadSettings(
  set: (partial: Partial<TranslatorStore>) => void,
  show: (kind: TranslatorMessage['kind'], text: string) => void,
): Promise<void> {
  try {
    const settings = await translatorApi.settings();
    set(settings);
  } catch (error) {
    show('error', (error as Error).message || 'Nie udało się wczytać ustawień.');
  }
}
