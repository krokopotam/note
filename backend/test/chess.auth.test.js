import { describe, expect, it } from 'vitest';
import { ensureChessAdmin } from '../src/domain/chessAdmin.js';
import { createLichessAuth } from '../src/domain/lichessAuth.js';
import { makeDb } from './helpers.js';

const response = (body, status = 200, type = 'application/json') => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'content-type': type }),
  text: async () => body,
});

function setup(fetchImpl) {
  const db = makeDb();
  const userId = ensureChessAdmin(db);
  const config = {
    clientId: 'note-test',
    redirectUri: 'https://note.wincyj.pl/api/chess/lichess/oauth/callback',
    encryptionKey: 'a'.repeat(64),
  };
  return { db, userId, auth: createLichessAuth(db, config, fetchImpl), config };
}

describe('Lichess OAuth with PKCE', () => {
  it('exchanges a code, encrypts tokens and supports revoke', async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).endsWith('/api/token') && options.method === 'POST') {
        return response(JSON.stringify({ access_token: 'secret-token', token_type: 'Bearer', expires_in: 3600 }));
      }
      if (String(url).endsWith('/api/account')) {
        return response(JSON.stringify({ username: 'lichess-user' }));
      }
      if (String(url).endsWith('/api/token') && options.method === 'DELETE') {
        return response('', 204);
      }
      throw new Error(`unexpected ${url}`);
    };
    const { db, userId, auth, config } = setup(fetchImpl);
    const { url } = auth.start(userId, config.redirectUri);
    const authorize = new URL(url);
    expect(authorize.origin + authorize.pathname).toBe('https://lichess.org/oauth/authorize');
    expect(authorize.searchParams.get('scope')).toBe('study:read');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorize.searchParams.get('code_challenge')).toBeTruthy();
    const state = authorize.searchParams.get('state');

    const result = await auth.callback(userId, { code: 'code-1', state });
    expect(result).toEqual({ connected: true, username: 'lichess-user' });
    const tokenCall = calls.find((call) => call.url.endsWith('/api/token') && call.options.method === 'POST');
    const body = new URLSearchParams(tokenCall.options.body);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code_verifier').length).toBeGreaterThanOrEqual(43);
    expect(body.get('redirect_uri')).toBe(config.redirectUri);
    expect(auth.accessToken(userId)).toBe('secret-token');
    expect(auth.status(userId)).toMatchObject({ connected: true, username: 'lichess-user', scope: 'study:read' });
    const stored = db.prepare('SELECT access_token_encrypted FROM lichess_connections WHERE user_id = ?').get(userId);
    expect(stored.access_token_encrypted).not.toContain('secret-token');
    await expect(auth.callback(userId, { code: 'code-1', state })).rejects.toMatchObject({ code: 'lichess_oauth_state_invalid' });

    await auth.revoke(userId);
    expect(auth.status(userId).connected).toBe(false);
    expect(calls.some((call) => call.options.method === 'DELETE')).toBe(true);
    db.close();
  });

  it('requires an encryption key instead of storing a plaintext token', () => {
    const db = makeDb();
    const userId = ensureChessAdmin(db);
    const auth = createLichessAuth(db, {
      clientId: 'note-test', redirectUri: 'https://note.wincyj.pl/callback', encryptionKey: '',
    }, async () => response('{}'));
    expect(() => auth.start(userId, 'https://note.wincyj.pl/callback')).toThrow(/LICHESS_TOKEN_ENCRYPTION_KEY/);
    db.close();
  });
});
