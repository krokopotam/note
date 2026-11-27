import { errorFrom, queryString, reportStatus, request, uploadRaw } from '../../api/client';
import { createSseReader } from './sse';
import type { TranslatorSettings, TranslatorStatus } from '../../api/types';

/**
 * Every call the translator window makes.
 *
 * Components never call fetch themselves, with one reason: a translation arrives
 * piece by piece, and reading pieces is not something `request` was built for.
 * That is the only place here reaching past the shared client, and it still reports
 * failures the shared way.
 */

export interface TranslatePayload {
  text: string;
  /** '' means „detect it" — the service takes no code at all in that case. */
  source: string;
  target: string;
  context: string;
  llm?: string;
}

export const translatorApi = {
  /** Which models there are, which one is the default, which answer right now. */
  status: () => request<TranslatorStatus>('/translator/status'),

  settings: () => request<TranslatorSettings>('/translator/settings'),

  saveSettings: (settings: TranslatorSettings) =>
    request<TranslatorSettings>('/translator/settings', { method: 'PUT', body: settings }),

  /** „What language is this?" — a code, or `unknown` when the model gives up. */
  detect: (text: string, llm?: string) =>
    request<{ language: string }>('/translator/detect-language', {
      method: 'POST',
      body: { text, ...(llm ? { llm } : {}) },
    }),

  /**
   * Read the text off a picture.
   *
   * The bytes go out as they are — a picture does not become JSON on the way to a
   * model — and the hint travels in the query, where a short sentence is at home.
   */
  readImage: (file: Blob, options: { hint?: string; llm?: string } = {}) =>
    uploadRaw<{ text: string; chars: number; llm_name: string }>(
      `/translator/ocr${queryString({ hint: options.hint, llm: options.llm })}`,
      file as File,
    ),

  /**
   * Translate, handing every finished fragment to `onToken` as it arrives.
   *
   * The service answers either with one JSON object or with a stream; both end up
   * as calls to `onToken`, so the window does not have to care which one it got.
   * A stream also carries its own errors — by the time one is known the status
   * code was already sent — so an event saying `error` becomes an exception here.
   */
  translate: async (
    payload: TranslatePayload,
    onToken: (fragment: string) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const response = await fetch('/api/translator/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, stream: true }),
      signal,
    });
    reportStatus(response.status);

    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('text/event-stream')) {
      if (!response.ok) throw await errorFrom(response);
      const data = (await response.json()) as { translation?: string };
      if (data.translation) onToken(data.translation);
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    const sse = createSseReader();

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      for (const event of sse.push(decoder.decode(value, { stream: true }))) {
        if (event.kind === 'token') onToken(event.token);
        if (event.kind === 'error') {
          // The service leaves its side of the stream standing; let go of ours.
          reader.cancel().catch(() => {});
          throw new Error(event.message);
        }
        if (event.kind === 'done') {
          reader.cancel().catch(() => {});
          return;
        }
      }
    }
  },
};
