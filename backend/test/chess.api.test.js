import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ensureChessAdmin } from '../src/domain/chessAdmin.js';
import { verifyPassword } from '../src/domain/passwords.js';
import { makeSignedApp, makeTestApp } from './helpers.js';

const PGN = `[Event "Test"]\n[White "Alicja"]\n[Black "Borys"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0`;

async function makeChessApp(options = {}) {
  const context = makeTestApp(options);
  const agent = request.agent(context.app);
  await agent.get('/api/chess/session');
  const login = await agent.post('/api/auth/login').send({ username: 'admin', password: 'admin' });
  expect(login.status).toBe(200);
  return { ...context, agent, api: agent };
}

async function addPlayer(api, name = 'Alicja') {
  const response = await api.post('/api/chess/players').send({ name, lichess_nick: 'alice', rating: 2100, note: 'notatka' });
  expect(response.status).toBe(201);
  return response.body.player;
}

async function addGame(api, playerId) {
  const response = await api.post(`/api/chess/players/${playerId}/games`).send({
    white: 'Alicja', black: 'Borys', result: '1-0', date: '2026-01-02', event: 'Test',
    entry_type: 'partia', source: 'pgn', pgn: PGN,
  });
  expect(response.status).toBe(201);
  return response.body.game;
}

describe('Szachalizator authentication and settings', () => {
  it('creates one admin with a scrypt hash and reuses note sessions', async () => {
    const { db, app } = makeTestApp();
    const anonymous = request(app);
    expect((await anonymous.get('/api/chess/players')).status).toBe(401);
    const row = db.prepare(
      `SELECT u.id AS user_id, u.username, u.password_hash FROM admin_settings a JOIN users u ON u.id = a.user_id WHERE a.id = 1`,
    ).get();
    expect(row.username).toBe('admin');
    expect(row.password_hash).toMatch(/^scrypt\$/);
    expect(row.password_hash).not.toContain('admin');
    expect(verifyPassword('admin', row.password_hash)).toBe(true);
    expect(db.prepare('SELECT COUNT(*) AS n FROM admin_settings').get().n).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id = 'calculator'").get(row.user_id).n).toBeGreaterThan(0);
    expect(db.prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id = 'szachalizator'").get(row.user_id).n).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(row.user_id).n).toBeGreaterThan(10);
  });

  it('repairs an admin desktop that contains only Szachalizator', () => {
    const { db } = makeTestApp();
    const userId = ensureChessAdmin(db);
    db.prepare('DELETE FROM desktop_items WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM favorites WHERE user_id = ?').run(userId);
    db.prepare(
      `INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
       VALUES (?, 'app', 'Szachalizator', 'szachalizator', NULL, 0, 0, 'x')`,
    ).run(userId);
    for (const slot of ['dock', 'launcher']) {
      db.prepare('INSERT INTO favorites (user_id, slot, app_id, position) VALUES (?, ?, ?, 0)')
        .run(userId, slot, 'szachalizator');
    }

    ensureChessAdmin(db);
    expect(db.prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id = 'calculator'").get(userId).n).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id = 'szachalizator'").get(userId).n).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(userId).n).toBeGreaterThan(10);
    expect(db.prepare("SELECT COUNT(*) AS n FROM favorites WHERE user_id = ? AND app_id = 'calculator'").get(userId).n).toBe(2);
  });

  it('allows the default admin to log in directly through createApp', async () => {
    const { app, db } = makeTestApp();
    const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' });
    expect(response.status).toBe(200);
    expect(response.body.user.username).toBe('admin');
    expect(db.prepare('SELECT COUNT(*) AS n FROM admin_settings').get().n).toBe(1);
  });

  it('rejects a non-admin note account', async () => {
    const { api } = await makeSignedApp();
    const response = await api.get('/api/chess/players');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('chess_admin_required');
  });

  it('changes login and password only after the current password is confirmed', async () => {
    const { agent, db } = await makeChessApp();
    const wrong = await agent.put('/api/chess/settings').send({
      current_password: 'zle', login: 'chessadmin', new_password: 'nowehashlo123', new_password_confirm: 'nowehashlo123',
    });
    expect(wrong.status).toBe(403);
    const mismatch = await agent.put('/api/chess/settings').send({
      current_password: 'admin', login: 'chessadmin', new_password: 'nowehashlo123', new_password_confirm: 'inne',
    });
    expect(mismatch.status).toBe(400);
    const changed = await agent.put('/api/chess/settings').send({
      current_password: 'admin', login: 'chessadmin', new_password: 'nowehashlo123', new_password_confirm: 'nowehashlo123',
    });
    expect(changed.status).toBe(200);
    expect(changed.body.user.username).toBe('chessadmin');
    const stored = db.prepare('SELECT password_hash FROM users WHERE username = ?').get('chessadmin');
    expect(verifyPassword('nowehashlo123', stored.password_hash)).toBe(true);
    const oldLogin = await request(agent.app).post('/api/auth/login').send({ username: 'admin', password: 'admin' });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(agent.app).post('/api/auth/login').send({ username: 'chessadmin', password: 'nowehashlo123' });
    expect(newLogin.status).toBe(200);
    const changedAgain = await agent.put('/api/chess/settings').send({
      current_password: 'nowehashlo123', login: 'chessadmin2', new_password: 'nowehashlo456', new_password_confirm: 'nowehashlo456',
    });
    expect(changedAgain.status).toBe(200);
    expect(changedAgain.body.user.username).toBe('chessadmin2');
  });
});

describe('Szachalizator players and games CRUD', () => {
  it('lists players with game counts and edits them', async () => {
    const { api } = await makeChessApp();
    const player = await addPlayer(api);
    await addGame(api, player.id);
    const list = await api.get('/api/chess/players');
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].game_count).toBe(1);
    const edited = await api.patch(`/api/chess/players/${player.id}`).send({ name: 'Alicja Nowak', rating: 2200 });
    expect(edited.body.player.name).toBe('Alicja Nowak');
    expect(edited.body.player.rating).toBe(2200);
    expect(edited.body.player.lichess_nick).toBe('alice');
  });

  it('stores PGN/FEN fields, edits metadata and deletes games', async () => {
    const { api } = await makeChessApp();
    const player = await addPlayer(api);
    const game = await addGame(api, player.id);
    expect(game.analysis_status).toBe('Nieprzeanalizowana');
    expect(game.pgn).toBe(PGN);
    const detail = await api.get(`/api/chess/games/${game.id}`);
    expect(detail.body.game.white).toBe('Alicja');
    const patched = await api.patch(`/api/chess/games/${game.id}`).send({ note: 'do przeanalizowania', entry_type: 'pozycja', start_at_end: true });
    expect(patched.body.game.note).toBe('do przeanalizowania');
    expect(patched.body.game.entry_type).toBe('pozycja');
    expect(patched.body.game.start_at_end).toBe(1);
    expect((await api.delete(`/api/chess/games/${game.id}`)).status).toBe(204);
    expect((await api.get(`/api/chess/games/${game.id}`)).status).toBe(404);
  });

  it('accepts a FEN-only position and rejects an empty entry', async () => {
    const { api } = await makeChessApp();
    const player = await addPlayer(api);
    const fen = '8/8/8/8/8/8/4K3/4k3 w - - 0 1';
    const created = await api.post(`/api/chess/players/${player.id}/games`).send({
      entry_type: 'pozycja', pgn: '', start_fen: fen, start_at_end: false,
    });
    expect(created.status).toBe(201);
    expect(created.body.game.start_fen).toBe(fen);
    expect(created.body.game.entry_type).toBe('pozycja');
    const empty = await api.post(`/api/chess/players/${player.id}/games`).send({ pgn: '' });
    expect(empty.status).toBe(400);
  });

  it('stores the board orientation per game and validates it', async () => {
    const { api } = await makeChessApp();
    const player = await addPlayer(api);
    const created = await api.post(`/api/chess/players/${player.id}/games`).send({
      white: 'Alicja', black: 'Borys', pgn: PGN, board_orientation: 'black',
    });
    expect(created.status).toBe(201);
    expect(created.body.game.board_orientation).toBe('black');
    const fallback = await addGame(api, player.id);
    expect(fallback.board_orientation).toBe('white');
    const patched = await api.patch(`/api/chess/games/${fallback.id}`).send({ board_orientation: 'black' });
    expect(patched.status).toBe(200);
    expect(patched.body.game.board_orientation).toBe('black');
    const invalid = await api.patch(`/api/chess/games/${fallback.id}`).send({ board_orientation: 'diagonal' });
    expect(invalid.status).toBe(400);
    const detail = await api.get(`/api/chess/games/${fallback.id}`);
    expect(detail.body.game.board_orientation).toBe('black');
    const list = await api.get(`/api/chess/players/${player.id}/games`);
    expect(list.body.items.find((game) => game.id === fallback.id).board_orientation).toBe('black');
  });

  it('reports and cascades the number of games when deleting a player', async () => {
    const { api } = await makeChessApp();
    const player = await addPlayer(api);
    await addGame(api, player.id);
    const response = await api.delete(`/api/chess/players/${player.id}`);
    expect(response.status).toBe(200);
    expect(response.body.deleted_games).toBe(1);
    expect((await api.get(`/api/chess/players/${player.id}/games`)).status).toBe(404);
  });

  it('proxies a synchronous position analysis for the play window', async () => {
    const calls = [];
    const chessAnalysis = {
      analyzePosition: async (fen) => {
        calls.push(fen);
        return {
          status: 200,
          data: {
            fen,
            stockfish: { multipv: [{ score_cp: 25, pv_san: ['e4'] }] },
            lc0: { multipv: [{ wdl: [500, 300, 200] }] },
            maia: { white_expected_score: 0.52 },
          },
        };
      },
    };
    const { api } = await makeChessApp({ chessAnalysis });
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const response = await api.post('/api/chess/position-analyze').send({ fen });
    expect(response.status).toBe(200);
    expect(calls).toEqual([fen]);
    expect(response.body.stockfish.multipv[0].score_cp).toBe(25);
    expect(response.body.maia.white_expected_score).toBe(0.52);
    const missing = await api.post('/api/chess/position-analyze').send({});
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('invalid_fen');
  });

  it('starts a job and polls its progress through the analysis router', async () => {
    const calls = [];
    const chessAnalysis = {
      startAnalysis: async (payload) => {
        calls.push(payload);
        return { status: 202, data: { job_id: 'job-1', status: 'queued' } };
      },
      getJob: async () => ({
        status: 200,
        data: { status: 'running', current_ply: 1, total_plies: 3, stage: 'analyzing' },
      }),
    };
    const { api, db } = await makeChessApp({ chessAnalysis });
    const player = await addPlayer(api);
    const game = await addGame(api, player.id);
    const response = await api.post(`/api/games/${game.id}/analyze`).send({
      preset: 'quick',
      limits: { stockfish: 12345, lc0: 6789 },
      engine_options: { multi_pv: 4, stockfish_threads: 2, stockfish_hash: 64 },
      thresholds: { min_cp_loss: 35, blunder_min_win_pct_drop: 0.07, lc0_consensus_rank: 4 },
    });
    expect(response.status).toBe(202);
    expect(response.body.job_id).toBe('job-1');
    expect(calls).toHaveLength(1);
    expect(calls[0].pgn).toBe(PGN);
    expect(calls[0].entry_type).toBe('game');
    expect(calls[0].preset).toBe('quick');
    expect(calls[0].limits).toEqual({ stockfish: 12345, lc0: 6789 });
    expect(calls[0].engine_options).toEqual({ multi_pv: 4, stockfish_threads: 2, stockfish_hash: 64 });
    expect(calls[0].thresholds).toEqual({ min_cp_loss: 35, blunder_min_win_pct_drop: 0.07, lc0_consensus_rank: 4 });
    expect(db.prepare('SELECT job_id, status FROM game_analyses WHERE game_id = ?').get(game.id)).toMatchObject({ job_id: 'job-1', status: 'queued' });
    expect(db.prepare('SELECT analysis_status, external_job_id FROM games WHERE id = ?').get(game.id)).toMatchObject({ analysis_status: 'W kolejce', external_job_id: 'job-1' });
    const duplicate = await api.post(`/api/games/${game.id}/analyze`).send({ preset: 'deep' });
    expect(duplicate.status).toBe(202);
    expect(duplicate.body.job_id).toBe('job-1');
    expect(calls).toHaveLength(1);
    const progress = await api.get(`/api/games/${game.id}/analysis`);
    expect(progress.body.status).toBe('running');
    expect(progress.body.current_ply).toBe(1);
  });

  it('rejects invalid engine quality parameters', async () => {
    let calls = 0;
    const chessAnalysis = {
      startAnalysis: async () => { calls += 1; return { status: 202, data: { job_id: 'job-x' } }; },
    };
    const { api } = await makeChessApp({ chessAnalysis });
    const player = await addPlayer(api);
    const game = await addGame(api, player.id);
    const response = await api.post(`/api/games/${game.id}/analyze`).send({
      engine_options: { multi_pv: 0 },
    });
    expect(response.status).toBe(400);
    expect(calls).toBe(0);
  });

  it('rejects invalid calibration thresholds', async () => {
    let calls = 0;
    const chessAnalysis = {
      startAnalysis: async () => { calls += 1; return { status: 202, data: { job_id: 'job-x' } }; },
    };
    const { api } = await makeChessApp({ chessAnalysis });
    const player = await addPlayer(api);
    const game = await addGame(api, player.id);
    const response = await api.post(`/api/games/${game.id}/analyze`).send({
      thresholds: { min_cp_loss: -1 },
    });
    expect(response.status).toBe(400);
    expect(calls).toBe(0);
  });

  it('atomically stores a completed result and its mistake catalog rows', async () => {
    const completedResult = {
      meta: {},
      plies: [],
      mistakes: [{
        ply: 1,
        san: 'e4',
        error_class: 'out_of_control',
        wdl_drop: 0.2,
        tags: [{ tag: 'bledna_wymiana', weight: 3, evidence: 'test' }],
        primary_tag: 'bledna_wymiana',
        refutation_metrics: { maia_refutation_prob: 0.5, winning_replies_count: 1 },
        fingerprint: {
          pawn_structure_hash_raw: 'abc',
          material_signature: { white: {} },
          game_phase: 'opening',
          feature_vector: {},
        },
      }],
    };
    const chessAnalysis = {
      startAnalysis: async () => ({ status: 202, data: { job_id: 'job-2', status: 'queued' } }),
      getJob: async () => ({ status: 200, data: { status: 'completed', result: completedResult } }),
    };
    const { api, db } = await makeChessApp({ chessAnalysis });
    const player = await addPlayer(api);
    const game = await addGame(api, player.id);
    await api.post(`/api/games/${game.id}/analyze`).send({});
    const response = await api.get(`/api/games/${game.id}/analysis`);
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('completed');
    expect(response.body.result.mistakes).toHaveLength(1);
    const row = db.prepare('SELECT error_class, primary_tag, ply FROM mistake_catalog WHERE game_id = ?').get(game.id);
    expect(row).toMatchObject({ error_class: 'out_of_control', primary_tag: 'bledna_wymiana', ply: 1 });
    expect(db.prepare('SELECT analysis_status, external_job_id, analysis_summary FROM games WHERE id = ?').get(game.id)).toMatchObject({
      analysis_status: 'Przeanalizowana', external_job_id: 'job-2',
    });
  });

  it('forwards the original multipart stream to the GM service', async () => {
    let received;
    const chessAnalysis = {
      uploadGmDatabase: async ({ stream, contentType, contentLength }) => {
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        received = { body: Buffer.concat(chunks).toString(), contentType, contentLength };
        return { status: 202, data: { job_id: 'gm-1' } };
      },
    };
    const { api } = await makeChessApp({ chessAnalysis });
    const response = await api.post('/api/chess/gm-database/upload').attach('file', Buffer.from(PGN), 'baza.pgn');
    expect(response.status).toBe(202);
    expect(response.body.job_id).toBe('gm-1');
    expect(received.contentType).toContain('multipart/form-data; boundary=');
    expect(Number(received.contentLength)).toBeGreaterThan(0);
    expect(received.body).toContain('baza.pgn');
    expect(received.body).toContain('1. e4 e5');
  });
});

describe('Szachalizator Lichess OAuth routes', () => {
  it('returns connection status and starts OAuth with the configured callback', async () => {
    let started;
    const lichessAuth = {
      config: { redirectUri: 'https://note.wincyj.pl/api/chess/lichess/oauth/callback' },
      status: () => ({ connected: false, configured: true }),
      start: (userId, redirectUri) => {
        started = { userId, redirectUri };
        return { url: 'https://lichess.org/oauth/authorize?state=test' };
      },
      accessToken: () => null,
      revoke: async () => ({ connected: false }),
    };
    const { api } = await makeChessApp({ lichessAuth });
    const status = await api.get('/api/chess/lichess/connection');
    expect(status.body).toEqual({ connected: false, configured: true });
    const start = await api.post('/api/chess/lichess/oauth/start').send({});
    expect(start.status).toBe(200);
    expect(start.body.url).toContain('lichess.org/oauth/authorize');
    expect(started.redirectUri).toBe('https://note.wincyj.pl/api/chess/lichess/oauth/callback');
  });

  it('returns a clear private-study message through the API', async () => {
    const { api } = await makeChessApp({
      lichess: {
        fetchImpl: async () => ({
          ok: false,
          status: 401,
          headers: new Headers({ 'content-type': 'text/plain' }),
          text: async () => 'This study is now private',
        }),
      },
    });
    const response = await api.get('/api/chess/lichess/game?game=https%3A%2F%2Flichess.org%2Fstudy%2FBln86Xkn%2FD3K10BwQ');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('lichess_access_denied');
    expect(response.body.error.message).toContain('Zaloguj się przez Lichess');
  });
});

describe('Szachalizator static application', () => {
  it('serves the vanilla HTML shell without requiring an API session', async () => {
    const { app } = makeTestApp();
    const response = await request(app).get('/szachalizator/index.html');
    expect(response.status).toBe(200);
    expect(response.text).toContain('Szachalizator');
    expect(response.text).toContain('/szachalizator/vendor/chessboard2.min.js');
  });
});
