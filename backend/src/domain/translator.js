/**
 * The translation backend, from the inside of note.
 *
 * Nothing here translates: the models and the OCR live behind the WinCJ
 * Translator service (the one `trans.wincyj.pl` points at). This module is only
 * the doorway — it adds the credentials that service expects, turns its answers
 * and its failures into the shapes the rest of note understands, and never lets
 * a caller point it at an address of somebody else's choosing.
 *
 * Why a doorway at all, instead of letting the browser talk to that service:
 *   * the edge of `trans.wincyj.pl` asks for HTTP Basic auth, and a password in
 *     a page is a password given to everyone,
 *   * the desktop runs on one origin; a second one would need CORS, a second
 *     cookie, and a second thing to break behind nginx.
 */
import { TRANSLATOR_IMAGE_MAX_MB } from '@note/shared';
import { HttpError } from './errors.js';

/** Where the translation service lives when nothing says otherwise. */
export const DEFAULT_TRANSLATOR_URL = 'https://trans.wincyj.pl';

/** A model answers in seconds, a picture takes longer; both are patient by nature. */
export const TRANSLATE_TIMEOUT_MS = 150_000;
export const OCR_TIMEOUT_MS = 200_000;
export const STATUS_TIMEOUT_MS = 6_000;

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{base: string, auth: string | null, maxImageBytes: number, fetchImpl: typeof fetch}}
 */
export function translatorConfig(env = process.env, fetchImpl = globalThis.fetch) {
  const raw = (env.TRANSLATOR_URL ?? DEFAULT_TRANSLATOR_URL).trim().replace(/\/+$/, '');
  const user = (env.TRANSLATOR_USER ?? '').trim();
  const password = env.TRANSLATOR_PASSWORD ?? '';

  return {
    base: raw,
    // A picture bigger than this is refused before it is buffered, so the ceiling
    // has to stay under whatever nginx allows through.
    maxImageBytes: TRANSLATOR_IMAGE_MAX_MB * 1024 * 1024,
    // Only the public edge needs this; on the server the service is reachable
    // over the private network and no credential is sent at all.
    auth: user ? `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}` : null,
    fetchImpl,
  };
}

/** `path` is a literal from this module, never something a client typed. */
function urlOf(config, path) {
  return `${config.base}${path}`;
}

function headersOf(config, extra = {}) {
  return config.auth ? { ...extra, Authorization: config.auth } : extra;
}

/**
 * The shape of a refusal, before its reason is read.
 *
 * The address of whatever failed stays out of the message: a person reading an
 * error does not need our network map, and a visitor does not deserve it.
 *
 * The reason is worth keeping: the translation service writes it in Polish, and
 * „wybierz model wzrokowy" explains a great deal more than our own 502 would. But
 * it is somebody else's text, so it reaches the browser only for the statuses
 * where that service is answering about the request. A 500 out of a broken
 * process, or an error page from a proxy in between, becomes our own sentence and
 * the original goes to the log.
 */
const REFUSAL_SHAPE = {
  400: [400, 'translator_rejected', 'backend tłumaczeń odrzucił zapytanie'],
  401: [502, 'translator_locked', 'backend tłumaczeń żąda logowania — serwer nie ma hasła'],
  403: [502, 'translator_locked', 'backend tłumaczeń nie pozwala nam tłumaczyć'],
  404: [502, 'translator_missing', 'backend tłumaczeń nie zna tego wywołania'],
  413: [413, 'image_too_large', 'zdjęcie jest za duże'],
  415: [415, 'image_unreadable', 'backend tłumaczeń nie rozpoznaje tego obrazu'],
  502: [502, 'model_failed', 'model nie odpowiedział'],
  504: [504, 'model_timeout', 'model nie zmieścił się w czasie'],
};

const REFUSAL_DETAIL_MAX = 300;

/** Read `{ error: "..." }` the way the translation service writes it. */
export async function failureOf(response) {
  const known = REFUSAL_SHAPE[response.status];
  const [status, code, fallback] = known ?? [
    502,
    'translator_failed',
    `backend tłumaczeń odpowiedział ${response.status}`,
  ];

  const body = await response.json().catch(() => null);
  const detail = typeof body?.error === 'string' ? body.error.trim() : '';

  if (!detail) return new HttpError(status, code, fallback);
  if (!known) {
    console.error('[note] translator refused', response.status, detail.slice(0, 500));
    return new HttpError(status, code, fallback);
  }

  return new HttpError(status, code, detail.slice(0, REFUSAL_DETAIL_MAX));
}

/** Connection never opened, DNS died, or the timeout fired. */
const unreachable = () =>
  new HttpError(502, 'translator_unreachable', 'backend tłumaczeń nie odpowiada');

/**
 * One request to the service: our ceiling on time, the caller's say on cancel.
 *
 * Both limits travel as one combined signal, which matters for a streamed answer:
 * the signal is still wired after the headers arrive, so a window that is closed
 * really does stop the model instead of leaving it writing a translation nobody
 * will read.
 *
 * @returns {Promise<Response>} raw response, body unread
 */
async function send(config, path, { method = 'GET', body, headers, timeout = 30_000, signal }) {
  const deadline = AbortSignal.timeout(timeout);
  const overall = signal ? AbortSignal.any([signal, deadline]) : deadline;

  try {
    return await config.fetchImpl(urlOf(config, path), {
      method,
      headers: headersOf(config, headers),
      body,
      signal: overall,
    });
  } catch (cause) {
    if (cause?.name === 'AbortError') {
      throw deadline.aborted
        ? new HttpError(504, 'translator_timeout', 'backend tłumaczeń nie odpowiedział w czasie')
        : unreachable();
    }
    throw unreachable();
  }
}

/** Which models there are, which one is the default, and which ones answer. */
export async function fetchStatus(config) {
  const response = await send(config, '/status', { timeout: STATUS_TIMEOUT_MS });
  if (!response.ok) throw await failureOf(response);
  return response.json();
}

/** "What language is this?" — the service asks a model and answers with a code. */
export async function detectLanguage(config, { text, llm }) {
  const response = await send(config, '/detect-language', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(llm ? { text, llm } : { text }),
    timeout: TRANSLATE_TIMEOUT_MS,
  });
  if (!response.ok) throw await failureOf(response);
  return response.json();
}

/**
 * Bytes of a picture to text.
 *
 * The service takes a picture as `multipart/form-data`, so that is what we build;
 * base64 would put a third more bytes on the wire for a thing that is already the
 * heaviest call in the app.
 */
export async function readImage(config, { bytes, mime, llm, hint }) {
  const { body, contentType } = buildMultipart({
    fields: { llm, hint },
    file: { name: 'image', filename: 'zdjecie.jpg', type: mime, data: bytes },
  });

  const response = await send(config, '/ocr', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
    timeout: OCR_TIMEOUT_MS,
  });
  if (!response.ok) throw await failureOf(response);
  return response.json();
}

/**
 * Start a translation and hand back the raw response.
 *
 * The body is deliberately not read here: a streamed answer has to be poured into
 * the client as it arrives, and buffering it to "simplify" the route would take
 * away the one thing streaming is for.
 */
export async function openTranslation(config, payload, { signal } = {}) {
  return send(config, '/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
    body: JSON.stringify(payload),
    timeout: TRANSLATE_TIMEOUT_MS,
    signal,
  });
}

/**
 * A minimal `multipart/form-data` body: text fields and one file.
 *
 * @param {{fields: Record<string, string | undefined>, file: {
 *   name: string, filename: string, type: string, data: Uint8Array | Buffer }}} spec
 * @returns {{body: Buffer, contentType: string}}
 */
export function buildMultipart({ fields = {}, file }) {
  const boundary = `----note${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  const parts = [];

  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        'utf8',
      ),
    );
  }

  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; ` +
        `filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      'utf8',
    ),
    Buffer.from(file.data),
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  );

  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Is this answer a stream of tokens rather than one JSON object? */
export const isEventStream = (contentType = '') =>
  contentType.toLowerCase().includes('text/event-stream');
