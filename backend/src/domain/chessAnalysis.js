import http from 'node:http';
import https from 'node:https';
import { HttpError } from './errors.js';

const MAX_UPSTREAM_RESPONSE_BYTES = 16 * 1024 * 1024;

export function chessAnalysisConfig(env = process.env) {
  const configuredTimeout = Number(env.CHESS_ANALYSIS_TIMEOUT_MS ?? 120_000);
  return {
    url: String(env.CHESS_ANALYSIS_URL ?? '').trim().replace(/\/+$/, ''),
    token: String(env.CHESS_ANALYSIS_TOKEN ?? '').trim(),
    timeoutMs: Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 120_000,
    gamePath: String(env.CHESS_ANALYSIS_GAME_PATH || '/jobs/analyze'),
    jobPath: String(env.CHESS_ANALYSIS_JOB_PATH || '/jobs'),
    gmPath: String(env.CHESS_ANALYSIS_GM_PATH || '/api/gm-database/upload'),
    positionPath: String(env.CHESS_ANALYSIS_POSITION_PATH || '/analyze-position'),
  };
}

function responseData(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function upstreamFailure(status, data) {
  const preserved = [400, 404, 409, 413, 422, 429, 504].includes(status);
  return new HttpError(
    preserved ? status : 502,
    'analysis_error',
    data?.error?.message || data?.message || 'serwer analizy odrzucił zadanie',
  );
}

/**
 * Server-only client for the local Stockfish/Lc0/Maia service. JSON jobs use
 * fetch; GM uploads are piped as the original multipart stream so note never
 * buffers or stores the PGN file.
 */
export function createChessAnalysisClient(config = chessAnalysisConfig(), fetchImpl = fetch) {
  function targetFor(path) {
    if (!config.url) {
      throw new HttpError(503, 'analysis_not_configured', 'brak konfiguracji CHESS_ANALYSIS_URL');
    }
    try {
      const target = new URL(path, `${config.url}/`);
      if (!['http:', 'https:'].includes(target.protocol)) throw new Error('protocol');
      return target;
    } catch {
      throw new HttpError(503, 'analysis_not_configured', 'CHESS_ANALYSIS_URL musi być adresem HTTP(S)');
    }
  }

  function headersFor(contentType) {
    const headers = {};
    if (config.token) headers.Authorization = `Bearer ${config.token}`;
    if (contentType) headers['Content-Type'] = contentType;
    return headers;
  }

  async function sendJson(path, body, { method = 'POST' } = {}) {
    const target = targetFor(path);
    let response;
    try {
      response = await fetchImpl(target, {
        method,
        headers: headersFor(method === 'GET' ? null : 'application/json'),
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        throw new HttpError(504, 'analysis_timeout', 'serwer analizy nie odpowiedział w ustalonym czasie');
      }
      throw new HttpError(502, 'analysis_unavailable', 'serwer analizy jest nieosiągalny przez tunel');
    }
    let data;
    try {
      const declaredLength = Number(response.headers?.get?.('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_UPSTREAM_RESPONSE_BYTES) {
        throw new HttpError(502, 'analysis_response_too_large', 'odpowiedź serwera analizy jest zbyt duża');
      }
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_UPSTREAM_RESPONSE_BYTES) {
        throw new HttpError(502, 'analysis_response_too_large', 'odpowiedź serwera analizy jest zbyt duża');
      }
      data = responseData(text);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, 'analysis_unavailable', 'nie udało się odczytać odpowiedzi serwera analizy');
    }
    if (!response.ok) throw upstreamFailure(response.status, data);
    return { status: response.status, data };
  }

  function sendStream(path, { stream, contentType, contentLength }) {
    const target = targetFor(path);
    if (!stream || typeof stream.pipe !== 'function') {
      return Promise.reject(new HttpError(400, 'upload_missing', 'brak strumienia pliku do wysłania'));
    }

    const headers = headersFor(contentType || 'application/octet-stream');
    const length = Number(contentLength);
    if (Number.isFinite(length) && length >= 0) headers['Content-Length'] = String(length);
    const transport = target.protocol === 'https:' ? https : http;

    return new Promise((resolve, reject) => {
      let settled = false;
      let upstream;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        if (upstream) {
          stream.unpipe(upstream);
          stream.resume();
          upstream.destroy();
        }
        if (error instanceof HttpError) {
          reject(error);
        } else if (error?.name === 'TimeoutError' || error?.code === 'ETIMEDOUT') {
          reject(new HttpError(504, 'analysis_timeout', 'serwer analizy nie odpowiedział w ustalonym czasie'));
        } else {
          reject(new HttpError(502, 'analysis_unavailable', 'przesył pliku przez tunel nie powiódł się'));
        }
      };

      try {
        upstream = transport.request(target, { method: 'POST', headers }, (response) => {
          const chunks = [];
          let size = 0;
          response.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_UPSTREAM_RESPONSE_BYTES) {
              response.destroy();
              fail(new HttpError(502, 'analysis_response_too_large', 'odpowiedź serwera analizy jest zbyt duża'));
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () => {
            if (settled) return;
            const data = responseData(Buffer.concat(chunks).toString('utf8'));
            if (response.statusCode >= 200 && response.statusCode < 300) {
              settled = true;
              resolve({ status: response.statusCode, data });
            } else {
              settled = true;
              stream.unpipe(upstream);
              stream.resume();
              reject(upstreamFailure(response.statusCode, data));
            }
          });
          response.on('error', fail);
        });
      } catch (error) {
        fail(error);
        return;
      }

      upstream.setTimeout(config.timeoutMs, () => {
        const error = new Error('upstream timeout');
        error.name = 'TimeoutError';
        upstream.destroy(error);
      });
      upstream.on('error', fail);
      stream.on('error', fail);
      stream.pipe(upstream);
    });
  }

  return {
    startAnalysis(payload) {
      return sendJson(config.gamePath, payload);
    },
    getJob(jobId) {
      return sendJson(`${config.jobPath}/${encodeURIComponent(jobId)}`, undefined, { method: 'GET' });
    },
    cancelJob(jobId) {
      return sendJson(`${config.jobPath}/${encodeURIComponent(jobId)}/cancel`, {});
    },
    analyzeGame(game, options = {}) {
      const entryType = game.entry_type === 'pozycja' ? 'position' : 'game';
      return sendJson(config.gamePath, {
        game_id: game.id,
        pgn: game.pgn,
        start_fen: game.start_fen,
        entry_type: entryType,
        ...options,
      });
    },
    // Synchroniczna analiza jednej pozycji dla okna gry na zywo (nie kolejka jobow).
    analyzePosition(fen, options = {}) {
      return sendJson(config.positionPath, { fen, ...options });
    },
    uploadGmDatabase({ stream, contentType, contentLength } = {}) {
      return sendStream(config.gmPath, { stream, contentType, contentLength });
    },
  };
}
