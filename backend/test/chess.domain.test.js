import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createChessAnalysisClient, chessAnalysisConfig } from '../src/domain/chessAnalysis.js';
import { getLichessGame, listLichessGames, parseLichessGameId, parseLichessTarget } from '../src/domain/lichess.js';

const response = (body, status = 200, type = 'application/x-ndjson') => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'content-type': type }),
  text: async () => body,
});

describe('Lichess backend client', () => {
  it('accepts a bare id and a lichess.org URL, but rejects other hosts', () => {
    expect(parseLichessGameId('abcd1234')).toBe('abcd1234');
    expect(parseLichessGameId('https://lichess.org/abcd1234/black')).toBe('abcd1234');
    expect(() => parseLichessGameId('https://example.com/abcd1234')).toThrow(/lichess.org/);
  });

  it('reads NDJSON games and maps players, result and PGN', async () => {
    const game = {
      id: 'abcd1234', createdAt: '2026-01-02T10:00:00Z', winner: 'white',
      opening: { name: 'Sicilian' }, pgn: '[Event "Lichess"]\n\n1. e4 *',
      players: { white: { user: { name: 'Alicja' } }, black: { user: { username: 'borys' } } },
    };
    const items = await listLichessGames('alicja', 10, {
      fetchImpl: async () => response(JSON.stringify(game)),
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'abcd1234', white: 'Alicja', black: 'borys', result: '1-0', event: 'Sicilian', pgn: game.pgn });
  });

  it('returns an empty list and translates rate limits', async () => {
    expect(await listLichessGames('nikt', 10, { fetchImpl: async () => response('') })).toEqual([]);
    await expect(listLichessGames('alicja', 10, { fetchImpl: async () => response('limit', 429) })).rejects.toMatchObject({ status: 429, code: 'lichess_rate_limit' });
  });

  it('reads a study chapter through the official PGN endpoint with OAuth', async () => {
    const input = 'https://lichess.org/study/Bln86Xkn/D3K10BwQ';
    expect(parseLichessTarget(input)).toMatchObject({ kind: 'study', studyId: 'Bln86Xkn', chapterId: 'D3K10BwQ' });
    let captured;
    const result = await getLichessGame(input, {
      accessToken: 'oauth-secret',
      fetchImpl: async (url, options) => {
        captured = { url: String(url), options };
        return response('[Event "Studium"]\n\n1. e4 e5 *', 200, 'application/x-chess-pgn');
      },
    });
    expect(captured.url).toBe('https://lichess.org/api/study/Bln86Xkn/D3K10BwQ.pgn');
    expect(captured.options.headers.Authorization).toBe('Bearer oauth-secret');
    expect(result).toMatchObject({ id: 'Bln86Xkn/D3K10BwQ', kind: 'study', pgn: '[Event "Studium"]\n\n1. e4 e5 *' });
  });

  it('explains that a private study requires Lichess login', async () => {
    await expect(getLichessGame('https://lichess.org/study/Bln86Xkn/D3K10BwQ', {
      fetchImpl: async () => response('private', 401, 'text/plain'),
    })).rejects.toMatchObject({ status: 401, code: 'lichess_access_denied', message: /prywatne studium/ });
  });

  it('exports one game as PGN through the backend', async () => {
    const result = await getLichessGame('abcd1234', { fetchImpl: async () => response('1. e4 *', 200, 'application/x-chess-pgn') });
    expect(result).toEqual({ id: 'abcd1234', pgn: '1. e4 *' });
  });
});

describe('local analysis tunnel client', () => {
  it('keeps URL and bearer token on the server and sends a game job', async () => {
    let captured;
    const client = createChessAnalysisClient(
      chessAnalysisConfig({ CHESS_ANALYSIS_URL: 'http://10.8.0.100:8080/', CHESS_ANALYSIS_TOKEN: 'tajne' }),
      async (url, options) => {
        captured = { url: String(url), options };
        return response('{"job_id":"job-1"}', 200, 'application/json');
      },
    );
    const result = await client.analyzeGame({ id: 7, pgn: '1. e4 *', start_fen: null, entry_type: 'partia' });
    expect(result.status).toBe(200);
    expect(result.data.job_id).toBe('job-1');
    expect(captured.url).toBe('http://10.8.0.100:8080/jobs/analyze');
    expect(captured.options.headers.Authorization).toBe('Bearer tajne');
    expect(JSON.parse(captured.options.body).game_id).toBe(7);
  });

  it('pipes the original multipart body without buffering it in the client', async () => {
    let received;
    const server = createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        received = {
          body: Buffer.concat(chunks),
          headers: req.headers,
        };
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ job_id: 'gm-1' }));
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const { port } = server.address();
      const client = createChessAnalysisClient(chessAnalysisConfig({
        CHESS_ANALYSIS_URL: `http://127.0.0.1:${port}`,
        CHESS_ANALYSIS_TOKEN: 'tajne',
      }));
      const body = Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="baza.pgn"\r\n\r\n1. e4 e5\r\n--boundary--\r\n');
      const result = await client.uploadGmDatabase({
        stream: Readable.from([body]),
        contentType: 'multipart/form-data; boundary=boundary',
        contentLength: body.length,
      });
      expect(result.status).toBe(202);
      expect(result.data.job_id).toBe('gm-1');
      expect(received.body.equals(body)).toBe(true);
      expect(received.headers.authorization).toBe('Bearer tajne');
      expect(received.headers['content-type']).toBe('multipart/form-data; boundary=boundary');
      expect(Number(received.headers['content-length'])).toBe(body.length);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('accepts analysis responses above the old 1 MB limit', async () => {
    const client = createChessAnalysisClient(
      chessAnalysisConfig({ CHESS_ANALYSIS_URL: 'http://127.0.0.1:8113' }),
      async () => response(JSON.stringify({ job_id: 'job-large', padding: 'x'.repeat(1_100_000) }), 200, 'application/json'),
    );
    const result = await client.getJob('job-large');
    expect(result.data.padding.length).toBeGreaterThan(1_000_000);
  });

  it('rejects a declared oversized response without reading its body', async () => {
    let read = false;
    const client = createChessAnalysisClient(
      chessAnalysisConfig({ CHESS_ANALYSIS_URL: 'http://127.0.0.1:8113' }),
      async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': String(16 * 1024 * 1024 + 1) }),
        text: async () => { read = true; return ''; },
      }),
    );
    await expect(client.getJob('job-large')).rejects.toMatchObject({ code: 'analysis_response_too_large' });
    expect(read).toBe(false);
  });

  it('fails clearly when no tunnel address is configured', async () => {
    const client = createChessAnalysisClient(chessAnalysisConfig({}), async () => response('{}'));
    await expect(client.analyzeGame({ id: 1 })).rejects.toMatchObject({ status: 503, code: 'analysis_not_configured' });
  });
});
