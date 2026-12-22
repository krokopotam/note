import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { HttpError } from './errors.js';

const AUTHORIZE_URL = 'https://lichess.org/oauth/authorize';
const TOKEN_URL = 'https://lichess.org/api/token';
const ACCOUNT_URL = 'https://lichess.org/api/account';
const STATE_TTL_MS = 10 * 60_000;
const DEFAULT_SCOPE = 'study:read';
const nowIso = () => new Date().toISOString();

export function lichessAuthConfig(env = process.env) {
  return {
    clientId: String(env.LICHESS_CLIENT_ID || 'note-szachalizator').trim(),
    redirectUri: String(env.LICHESS_REDIRECT_URI || '').trim(),
    encryptionKey: String(env.LICHESS_TOKEN_ENCRYPTION_KEY || '').trim(),
  };
}

function keyFor(config) {
  const value = String(config.encryptionKey || '').trim();
  if (!value) {
    throw new HttpError(503, 'lichess_oauth_not_configured', 'brak klucza LICHESS_TOKEN_ENCRYPTION_KEY do zapisu tokena Lichess');
  }
  if (/^[a-f0-9]{64}$/i.test(value)) return Buffer.from(value, 'hex');

  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 32 && decoded.toString('base64').replace(/=+$/, '') === value.replace(/=+$/, '')) {
    return decoded;
  }
  if (value.length < 32) {
    throw new HttpError(503, 'lichess_oauth_not_configured', 'LICHESS_TOKEN_ENCRYPTION_KEY musi mieć co najmniej 32 znaki');
  }
  return createHash('sha256').update(value, 'utf8').digest();
}

function encrypt(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

function decrypt(payload, key) {
  try {
    const [version, ivPart, tagPart, dataPart] = String(payload).split('.');
    if (version !== 'v1' || !ivPart || !tagPart || !dataPart) throw new Error('format');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new HttpError(500, 'lichess_token_decrypt_failed', 'nie udało się odczytać zapisanego tokena Lichess');
  }
}

const stateHash = (state) => createHash('sha256').update(state).digest('hex');

async function responseJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function exchangeCode(fetchImpl, { code, verifier, clientId, redirectUri }) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: redirectUri,
  });
  let response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(502, 'lichess_oauth_unavailable', 'nie udało się połączyć z Lichess podczas logowania');
  }
  const data = await responseJson(response);
  if (!response.ok || !data?.access_token) {
    throw new HttpError(502, 'lichess_oauth_failed', 'Lichess nie przyjął danych logowania — spróbuj ponownie');
  }
  return data;
}

async function fetchUsername(fetchImpl, accessToken) {
  try {
    const response = await fetchImpl(ACCOUNT_URL, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const data = await responseJson(response);
    return typeof data?.username === 'string' ? data.username : null;
  } catch {
    return null;
  }
}

export function createLichessAuth(db, config = lichessAuthConfig(), fetchImpl = fetch) {
  function cleanStates() {
    db.prepare('DELETE FROM lichess_oauth_states WHERE expires_at <= ?').run(nowIso());
  }

  function start(userId, redirectUri) {
    const key = keyFor(config);
    let parsed;
    try {
      parsed = new URL(redirectUri);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol');
    } catch {
      throw new HttpError(503, 'lichess_oauth_not_configured', 'LICHESS_REDIRECT_URI musi być poprawnym adresem HTTP(S)');
    }

    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const stamp = nowIso();
    const expiresAt = new Date(Date.now() + STATE_TTL_MS).toISOString();
    db.transaction(() => {
      cleanStates();
      db.prepare(
        `INSERT INTO lichess_oauth_states (
           state_hash, user_id, code_verifier_encrypted, client_id, redirect_uri, scope, created_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        stateHash(state),
        userId,
        encrypt(verifier, key),
        config.clientId,
        parsed.toString(),
        DEFAULT_SCOPE,
        stamp,
        expiresAt,
      );
    })();

    const url = new URL(AUTHORIZE_URL);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', parsed.toString());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', DEFAULT_SCOPE);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return { url: url.toString() };
  }

  async function callback(userId, { code, state } = {}) {
    if (typeof code !== 'string' || !code || typeof state !== 'string' || !state) {
      throw new HttpError(400, 'lichess_oauth_invalid_callback', 'brak kodu lub stanu logowania Lichess');
    }
    const key = keyFor(config);
    const row = db.prepare(
      `SELECT * FROM lichess_oauth_states
       WHERE state_hash = ? AND user_id = ? AND expires_at > ?`,
    ).get(stateHash(state), userId, nowIso());
    if (!row) {
      throw new HttpError(400, 'lichess_oauth_state_invalid', 'sesja logowania Lichess wygasła lub jest nieprawidłowa');
    }

    // State is single-use, including when the upstream exchange fails.
    db.prepare('DELETE FROM lichess_oauth_states WHERE state_hash = ?').run(row.state_hash);
    const verifier = decrypt(row.code_verifier_encrypted, key);
    const data = await exchangeCode(fetchImpl, {
      code,
      verifier,
      clientId: row.client_id,
      redirectUri: row.redirect_uri,
    });
    const accessToken = data.access_token;
    const username = await fetchUsername(fetchImpl, accessToken);
    const expiresAt = data.expires_in != null && Number.isFinite(Number(data.expires_in))
      ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
      : null;
    const stamp = nowIso();
    db.prepare(
      `INSERT INTO lichess_connections (
         user_id, access_token_encrypted, refresh_token_encrypted, token_type, scope,
         username, expires_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         access_token_encrypted = excluded.access_token_encrypted,
         refresh_token_encrypted = excluded.refresh_token_encrypted,
         token_type = excluded.token_type,
         scope = excluded.scope,
         username = excluded.username,
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`,
    ).run(
      userId,
      encrypt(accessToken, key),
      data.refresh_token ? encrypt(data.refresh_token, key) : null,
      typeof data.token_type === 'string' ? data.token_type : 'Bearer',
      row.scope,
      username,
      expiresAt,
      stamp,
      stamp,
    );
    return { connected: true, username };
  }

  function status(userId) {
    const configured = Boolean(config.encryptionKey);
    if (!configured) return { connected: false, configured };
    const row = db.prepare('SELECT * FROM lichess_connections WHERE user_id = ?').get(userId);
    if (!row) return { connected: false, configured };
    const expired = row.expires_at && row.expires_at <= nowIso();
    return {
      connected: !expired,
      configured,
      username: row.username,
      scope: row.scope,
      expires_at: row.expires_at,
      reason: expired ? 'expired' : null,
    };
  }

  function accessToken(userId) {
    const row = db.prepare('SELECT * FROM lichess_connections WHERE user_id = ?').get(userId);
    if (!row || (row.expires_at && row.expires_at <= nowIso())) return null;
    return decrypt(row.access_token_encrypted, keyFor(config));
  }

  async function revoke(userId) {
    const row = db.prepare('SELECT * FROM lichess_connections WHERE user_id = ?').get(userId);
    if (row) {
      try {
        const token = decrypt(row.access_token_encrypted, keyFor(config));
        await fetchImpl(TOKEN_URL, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // Local disconnect still succeeds when Lichess is offline.
      }
      db.prepare('DELETE FROM lichess_connections WHERE user_id = ?').run(userId);
    }
    return { connected: false };
  }

  return { config, start, callback, status, accessToken, revoke };
}
