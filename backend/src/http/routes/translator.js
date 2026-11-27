/**
 * Translator API: the desktop's window onto the translation service.
 *
 * Four calls out, three answers back: which models there are, a translation
 * (token by token, the way the service writes it), a language question and a
 * picture read into text. Plus the settings of the account, which are the only
 * thing here that note stores itself.
 *
 * The window never learns an address of a model or of the service: it names a
 * model by alias and this route decides where that goes. That is what keeps the
 * credentials on the server and the desktop on one origin.
 */
import { Readable } from 'node:stream';
import { Router } from 'express';
import {
  TRANSLATOR_IMAGE_MAX_MB,
  TranslatorDetectSchema,
  TranslatorRequestSchema,
  TranslatorSettingsSchema,
  parseOrThrow,
} from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import {
  detectLanguage,
  fetchStatus,
  isEventStream,
  failureOf,
  openTranslation,
  readImage,
  translatorConfig,
} from '../../domain/translator.js';
import { getSettings, putSettings } from '../../repos/translator.js';

const IMAGE_TOO_LARGE = (limit) =>
  new HttpError(
    413,
    'image_too_large',
    `zdjęcie jest za duże (limit ${Math.round(limit / (1024 * 1024))} MB)`,
  );

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{config?: ReturnType<typeof translatorConfig>}} options
 */
export function translatorRouter(db, { config = translatorConfig() } = {}) {
  const limit = config.maxImageBytes ?? TRANSLATOR_IMAGE_MAX_MB * 1024 * 1024;
  const router = Router();

  /**
   * Which models there are, which one is the default, which answer right now.
   * Read-only and cheap enough to ask every twenty seconds.
   */
  router.get(
    '/status',
    route(async (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(await fetchStatus(config));
    }),
  );

  /**
   * Translate.
   *
   * The service answers either with one JSON object or with a stream of tokens;
   * both are passed through as they came, so the window reads one format and
   * sees the first words while the model is still writing. Closing the window
   * cancels the request upstream instead of leaving a generation running.
   */
  router.post(
    '/translate',
    route(async (req, res) => {
      const payload = parseOrThrow(TranslatorRequestSchema, req.body, 'validation_error');
      const controller = new AbortController();
      // `req` says "close" the moment its body has been read, which for a parsed
      // JSON request is before we start — so the window leaving is watched on the
      // response, and only when it stopped short of the end.
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });

      const upstream = await openTranslation(config, payload, { signal: controller.signal });

      const contentType = upstream.headers.get('content-type') ?? '';
      // A stream carries its errors as events, so it is forwarded whatever the
      // status says; a plain refusal is turned into our own error body.
      if (!upstream.ok && !isEventStream(contentType)) throw await failureOf(upstream);

      res.status(upstream.status);
      res.set('Content-Type', contentType || 'application/json');
      res.set('Cache-Control', 'no-cache, no-transform');
      // nginx listens to this one header: without it a streamed answer would be
      // buffered and the window would show everything at the end, at once.
      res.set('X-Accel-Buffering', 'no');
      res.flushHeaders();

      if (!upstream.body) return res.end();

      pipeStream(res, Readable.fromWeb(/** @type {any} */ (upstream.body)));
    }),
  );

  /** "What language is this?" — the window asks before translating auto-detected text. */
  router.post(
    '/detect-language',
    route(async (req, res) => {
      const { text, llm } = parseOrThrow(TranslatorDetectSchema, req.body, 'validation_error');
      res.json(await detectLanguage(config, { text, llm }));
    }),
  );

  /**
   * Read the text off a picture.
   *
   * The bytes come in raw (`?hint=` carries the optional tip), because a picture
   * does not become JSON on the way to a model. They are held in memory only for
   * the hop and passed on as `multipart/form-data`.
   */
  router.post(
    '/ocr',
    route(async (req, res) => {
      const bytes = await readBytes(req, limit);
      if (!bytes || bytes.length === 0) {
        throw new HttpError(400, 'image_missing', 'nie ma tu zdjęcia do odczytania');
      }

      const mime = (req.get('content-type') ?? 'application/octet-stream').split(';')[0].trim();
      const hint = String(req.query.hint ?? '').trim().slice(0, 500);
      const llm = typeof req.query.llm === 'string' ? req.query.llm.trim() : undefined;

      res.json(await readImage(config, { bytes, mime, llm, hint }));
    }),
  );

  /** What the window opens with next time. */
  router.get('/settings', (req, res) => {
    res.json(getSettings(db, req.userId));
  });

  router.put('/settings', (req, res) => {
    const settings = parseOrThrow(TranslatorSettingsSchema, req.body, 'validation_error');
    res.json(putSettings(db, req.userId, settings));
  });

  return router;
}

/**
 * Pour the answer into the window and stop when the answer says it is over.
 *
 * The translation service writes `data: [DONE]` and then leaves the connection
 * standing — a browser stops reading and nobody notices, but a proxy that only
 * forwards bytes would keep this response, and the socket behind it, open for
 * minutes after the last word was shown. So the two ways a stream ends are
 * watched for on the way through, and the response is closed from our side.
 *
 * Only the beginning of an event counts, so translated text that happens to
 * contain the word cannot end a live translation: `[DONE]` and `{"error":` are
 * the service's own sentences, not the model's.
 */
const STREAM_END = /(?:^|\n)data:\s*(?:\[DONE\]|\{\s*"error"\s*:)/;

function pipeStream(res, source) {
  let tail = '';
  let finished = false;

  const close = () => {
    finished = true;
    if (!res.writableEnded) res.end();
    source.destroy();
  };

  source.on('data', (chunk) => {
    if (res.writableEnded || finished) return;
    res.write(chunk);

    const text = chunk.toString('utf8');
    // Long enough to hold one event start, short enough to scan on every chunk.
    tail = (tail + text).slice(-64);
    if (STREAM_END.test(text) || STREAM_END.test(tail)) close();
  });
  source.on('end', () => {
    if (!res.writableEnded) res.end();
  });
  source.on('error', () => res.destroy());
}

/**
 * Let a handler be `async`: express 4 does not await it, so a rejected promise
 * would hang the request and surface as an unhandled rejection instead of an
 * error the client is told about.
 */
const route = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

/**
 * Collect a request body with a hard ceiling.
 *
 * `req.pipe(res)`-style streaming would not help here: the picture has to reach
 * the model as one whole, and a translation service cannot be fed by halves.
 */
function readBytes(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.get('content-length') ?? 0);
    if (Number.isFinite(declared) && declared > limit) return reject(IMAGE_TOO_LARGE(limit));

    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(IMAGE_TOO_LARGE(limit));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
