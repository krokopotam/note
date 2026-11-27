/**
 * The translator window of the API.
 *
 * The models are not here, and neither is the service that owns them — so the
 * tests stand one up: a tiny HTTP server that answers `/status`, `/translate`
 * (in both flavours), `/detect-language` and `/ocr`, and remembers what it was
 * sent. That is the only honest way to check the two things this route is for:
 * that a stream reaches the browser token by token, and that nothing the client
 * types can make the server call somewhere else.
 */
import http from 'node:http';
import { once } from 'node:events';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeSignedApp, PASSWORD, signInAnother } from './helpers.js';

//** Fail a test that would otherwise hang until the harness gives up. */
function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_resolve, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

/** Wait (briefly) for something an asynchronous peer does. */
async function until(condition, message) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(message);
}

/** Parse `a=1&hint=...` off the multipart body the route built for the service. */
function readMultipart(body, boundary) {
  const parts = {};
  for (const chunk of body.split(`--${boundary}`)) {
    const match = /name="([^"]+)"(?:; filename="([^"]*)")?\r\n/.exec(chunk);
    if (!match) continue;
    const start = chunk.indexOf('\r\n\r\n');
    const value = chunk.slice(start + 4).replace(/\r\n$/, '');
    parts[match[1]] = { value, filename: match[2] ?? null };
  }
  return parts;
}

/** A translation service that behaves the way the real one does. */
async function startFakeService() {
  const seen = [];
  const state = {
    status: { default: 's3', providers: [{ alias: 's1', name: 's1', online: true }] },
    translateMode: 'stream',
    translateStatus: 200,
    translateError: null,
    detect: { language: 'de' },
    ocr: { text: 'PARAGON\nmleko 3,99', chars: 20, llm: 's1', llm_name: 's1' },
    requireAuth: null,
    hang: false,
    hungUp: false,
    keepOpenAfterDone: false,
  };

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    seen.push({ path: req.url, headers: req.headers, body });

    if (state.requireAuth && req.headers.authorization !== state.requireAuth) {
      res.writeHead(401, { 'Content-Type': 'text/html' });
      return res.end('<html>401 Authorization Required</html>');
    }

    const json = (status, payload, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(payload));
    };

    if (req.url === '/status') return json(200, state.status);

    if (req.url === '/detect-language') {
      const sent = JSON.parse(body.toString('utf8'));
      if (!sent.text) return json(400, { error: 'Brak tekstu' });
      return json(200, { ...state.detect, llm: sent.llm ?? 's3', llm_name: 's3' });
    }

    if (req.url.startsWith('/ocr')) {
      const type = req.headers['content-type'] ?? '';
      if (!type.startsWith('multipart/form-data')) {
        return json(415, { error: 'Spodziewałem się multipart' });
      }
      if (state.ocr.error) return json(400, { error: state.ocr.error });
      return json(200, state.ocr);
    }

    if (req.url === '/translate') {
      const sent = JSON.parse(body.toString('utf8'));
      if (!sent.text) return json(400, { error: 'Brak tekstu do przetłumaczenia' });

      if (state.translateStatus !== 200 && state.translateMode !== 'stream') {
        return json(state.translateStatus, { error: state.translateError ?? 'awaria' });
      }

      if (state.translateMode !== 'stream') {
        return json(200, {
          translation: `TLUMACZENIE: ${sent.text}`,
          source: sent.source,
          target: sent.target,
          llm: sent.llm ?? state.status.default,
          llm_name: 's3',
        });
      }

      if (state.translateStatus !== 200) {
        res.writeHead(state.translateStatus, { 'Content-Type': 'text/event-stream' });
        return res.end(`data: ${JSON.stringify({ error: state.translateError })}\n\n`);
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      });

      if (state.hang) {
        // Headers out, then silence: a model that started answering and stopped
        // talking. The window has to be able to leave, and leaving has to reach
        // the service.
        res.flushHeaders();
        res.on('close', () => {
          state.hungUp = true;
        });
        return;
      }

      const words = ['Cze', 'ść ', 'świecie'];
      for (const token of words) {
        res.write(`data: ${JSON.stringify({ token })}\n\n`);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }

      if (state.keepOpenAfterDone) {
        // What the real service does: writes the closing marker and leaves the
        // connection to rot. The proxy must not pass that habit to the browser.
        res.write('data: [DONE]\n\n');
        return;
      }

      res.end('data: [DONE]\n\n');
      return;
    }

    return json(404, { error: 'Not found' });
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();

  return {
    state,
    seen,
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      // A response left hanging keeps its socket open, and `close` would wait
      // for a guest that has already gone out through the window.
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/**
 * The app on a real port, with a cookie for one account.
 *
 * supertest cannot read a response that is still arriving and cannot walk out of
 * one either — and those are exactly the two things worth checking about a stream.
 */
async function openLive({ app }, username = 'ala') {
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  const cookie = login.headers.get('set-cookie');

  return {
    base,
    cookie,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

/** Collect an SSE response the way the window does. */
function readStream(response) {
  const raw = response.text ?? '';
  const tokens = [];
  let error = null;
  let done = false;
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data: ')) continue;
    const payload = trimmed.slice(6).trim();
    if (payload === '[DONE]') {
      done = true;
      continue;
    }
    const parsed = JSON.parse(payload);
    if (parsed.token) tokens.push(parsed.token);
    if (parsed.error) error = parsed.error;
  }
  return { tokens, joined: tokens.join(''), error, done };
}

let service;

beforeEach(async () => {
  service = await startFakeService();
});

afterEach(async () => {
  await service.close();
});

const configAt = (base) => ({ base, auth: null, fetchImpl: globalThis.fetch });

describe('translator proxy', () => {
  /** Signed-in window wired to the fake service. */
  async function withService(overrides = {}) {
    const context = await makeSignedApp({
      translator: { ...configAt(service.base), ...overrides },
    });
    return context;
  }

  it('refuses an anonymous caller before it ever reaches the service', async () => {
    const { app } = await makeSignedApp({ translator: configAt(service.base) });
    const res = await request(app).get('/api/translator/status');
    expect(res.status).toBe(401);
    expect(service.seen).toHaveLength(0);
  });

  it('passes the model list through as it is', async () => {
    const { api } = await withService();
    const res = await api.get('/api/translator/status');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      default: 's3',
      providers: [{ alias: 's1', name: 's1', online: true }],
    });
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('streams a translation token by token, and ends with [DONE]', async () => {
    const context = await withService();
    const live = await openLive(context);

    const response = await fetch(`${live.base}/api/translator/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: live.cookie },
      body: JSON.stringify({ text: 'Hello world', source: '', target: 'pl', stream: true }),
    });

    try {
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      // The header nginx obeys instead of buffering the whole answer to the end.
      expect(response.headers.get('x-accel-buffering')).toBe('no');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const pieces = [];
      let sawTokensBeforeTheEnd = false;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        // Tokens are in this piece, [DONE] is not: proof the answer was cut into
        // pieces on the way, rather than written once at the end.
        if (text.includes('"token"') && !text.includes('[DONE]')) sawTokensBeforeTheEnd = true;
        pieces.push(text);
      }

      const { joined, done } = readStream({ text: pieces.join('') });
      expect(joined).toBe('Cześć świecie');
      expect(done).toBe(true);
      expect(sawTokensBeforeTheEnd).toBe(true);
    } finally {
      await live.close();
    }
  });

  it('closes the window as soon as the stream is over, even if the service does not', async () => {
    service.state.keepOpenAfterDone = true;
    const live = await openLive(await withService());

    try {
      const response = await fetch(`${live.base}/api/translator/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: live.cookie },
        body: JSON.stringify({ text: 'Cześć świecie', source: 'pl', target: 'en', stream: true }),
      });

      // Resolving `read()` to `done` is the whole assertion: without the proxy
      // noticing the marker this hangs until the upstream socket times out.
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let text = '';
      for (;;) {
        const { done, value } = await withTimeout(reader?.read(), 3000, 'stream never ended');
        if (done) break;
        text += decoder.decode(value, { stream: true });
      }

      expect(text).toContain('"token"');
      expect(text).toContain('[DONE]');
    } finally {
      await live.close();
    }
  });

  it('hands a non-streaming answer back as one object', async () => {
    service.state.translateMode = 'json';
    const { api } = await withService();
    const res = await api
      .post('/api/translator/translate')
      .send({ text: 'Dzień dobry', target: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.translation).toBe('TLUMACZENIE: Dzień dobry');
  });

  it('forwards the pair, the hint and the model the window asked for', async () => {
    service.state.translateMode = 'json';
    const { api } = await withService();
    await api
      .post('/api/translator/translate')
      .send({ text: 'Test', source: 'pl', target: 'de', context: 'umowa', llm: 's1' });

    const sent = JSON.parse(service.seen.at(-1).body.toString('utf8'));
    expect(sent).toMatchObject({ text: 'Test', source: 'pl', target: 'de', context: 'umowa', llm: 's1' });
  });

  it('reports a model refusal in Polish, with the reason the model gave', async () => {
    service.state.translateMode = 'json';
    service.state.translateStatus = 400;
    service.state.translateError = 'Nieznany model';
    const { api } = await withService();

    const res = await api.post('/api/translator/translate').send({ text: 'Coś', target: 'en' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'translator_rejected', message: 'Nieznany model' });
  });

  it('does not repeat what a proxy in between writes: our own sentence, its text to the log', async () => {
    service.state.requireAuth = 'never-matches';
    const { api } = await withService();

    const res = await api.post('/api/translator/translate').send({ text: 'Coś', target: 'en' });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('translator_locked');
    expect(res.body.error.message).not.toMatch(/401|html/i);
  });

  it('says so when the service is not there at all', async () => {
    const closed = service.base;
    await service.close();
    const { api } = await makeSignedApp({ translator: configAt(closed) });

    const res = await api.get('/api/translator/status');
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('translator_unreachable');
  });

  it('detects a language', async () => {
    const { api } = await withService();
    const res = await api.post('/api/translator/detect-language').send({ text: 'Guten Tag' });

    expect(res.status).toBe(200);
    expect(res.body.language).toBe('de');
  });

  it('sends a picture to the service as multipart, with the hint beside it', async () => {
    const { api } = await withService();
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

    const res = await api
      .post('/api/translator/ocr?hint=paragon&llm=s1')
      .set('Content-Type', 'image/jpeg')
      .send(bytes);

    expect(res.status).toBe(200);
    expect(res.body.text).toContain('PARAGON');

    const call = service.seen.at(-1);
    const boundary = /boundary=(.+)$/.exec(call.headers['content-type'])[1];
    const parts = readMultipart(call.body.toString('binary'), boundary);

    expect(parts.hint.value).toBe('paragon');
    expect(parts.llm.value).toBe('s1');
    expect(parts.image.filename).toBe('zdjecie.jpg');
    expect(parts.image.value).toBe(bytes.toString('binary'));
  });

  it('refuses a picture over the limit without feeding it to the model', async () => {
    const { api } = await makeSignedApp({ translator: configAt(service.base) });
    const seen = service.seen.length;

    // The ceiling the route was built with; a tight one proves it is enforced here
    // rather than by whoever is downstream.
    const tight = await makeSignedApp({
      username: 'ola',
      translator: { ...configAt(service.base), maxImageBytes: 512 },
    });
    const res = await tight.api
      .post('/api/translator/ocr')
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.alloc(4096, 0x61));

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('image_too_large');
    expect(service.seen).toHaveLength(seen);
  });

  it('keeps a junk language out of the request to the model', async () => {
    const { api } = await withService();
    const res = await api
      .post('/api/translator/translate')
      .send({ text: 'Cos', source: 'http://10.0.0.5:8080', target: 'xx' });

    expect(res.status).toBe(400);
    expect(service.seen.filter((call) => call.path === '/translate')).toHaveLength(0);
  });

  it('stops the model when the window hangs up', async () => {
    service.state.hang = true;
    const live = await openLive(await withService());

    const controller = new AbortController();
    const opened = await fetch(`${live.base}/api/translator/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: live.cookie },
      body: JSON.stringify({ text: 'Bardzo długi tekst', target: 'en', stream: true }),
      signal: controller.signal,
    });

    try {
      expect(opened.status).toBe(200);
      expect(service.state.hungUp).toBe(false);

      controller.abort();
      await until(() => service.state.hungUp, 'model never noticed the window left');
    } finally {
      await live.close();
    }
  });
});

describe('translator settings', () => {
  it('opens with the defaults and keeps what the account chose', async () => {
    const { api } = await makeSignedApp({ translator: configAt(service.base) });

    const fresh = await api.get('/api/translator/settings');
    expect(fresh.body).toEqual({
      source: 'auto',
      target: 'en',
      default_source: 'pl',
      default_target: 'en',
      context: '',
      ocr_auto: true,
    });

    const saved = await api.put('/api/translator/settings').send({
      source: 'pl',
      target: 'de',
      default_source: 'pl',
      default_target: 'de',
      context: 'korespondencja urzędowa',
      ocr_auto: false,
    });
    expect(saved.status).toBe(200);

    const again = await api.get('/api/translator/settings');
    expect(again.body).toMatchObject({ source: 'pl', target: 'de', context: 'korespondencja urzędowa', ocr_auto: false });
  });

  it('does not let one account read another one', async () => {
    const ala = await makeSignedApp({ username: 'ala', translator: configAt(service.base) });
    await ala.api.put('/api/translator/settings').send({ source: 'pl', target: 'de' });

    const ola = await signInAnother(ala, { username: 'ola' });
    const res = await ola.api.get('/api/translator/settings');

    expect(res.body).toMatchObject({ source: 'auto', target: 'en' });
  });

  it('refuses a pair that translates a language onto itself', async () => {
    const { api } = await makeSignedApp({ translator: configAt(service.base) });
    const res = await api.put('/api/translator/settings').send({ source: 'pl', target: 'pl' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });
});
