import { describe, expect, it } from 'vitest';
import { LOCKED_HASH } from '../src/domain/passwords.js';
import { createUser } from '../src/repos/users.js';
import { createGame, createPlayer } from '../src/repos/chess.js';
import { listMistakes, replaceAnalysis } from '../src/repos/analysis.js';
import { makeDb } from './helpers.js';

function gameFor(db, userId, name) {
  const player = createPlayer(db, userId, { name, lichess_nick: null, rating: null, note: '' });
  return createGame(db, userId, player.id, {
    white: 'A', black: 'B', result: '*', date: '', event: '', entry_type: 'partia',
    source: 'pgn', pgn: '1. e4 *', start_fen: null, start_at_end: false, note: '',
    analysis_status: 'Nieprzeanalizowana',
  });
}

describe('analysis repository ownership', () => {
  it('returns catalog rows only for the requested note account', () => {
    const db = makeDb();
    const owner = createUser(db, { username: 'wlasciciel', passwordHash: LOCKED_HASH }).id;
    const other = createUser(db, { username: 'inny', passwordHash: LOCKED_HASH }).id;
    const game = gameFor(db, owner, 'Wlasciciel');
    gameFor(db, other, 'Inny');
    replaceAnalysis(db, game.id, {
      job_id: 'job-1', plies: [],
      mistakes: [{
        ply: 1, san: 'e4', error_class: 'out_of_control', wdl_drop: 0.2,
        tags: [], primary_tag: 'inny_blad_pozycyjny', refutation_metrics: {}, fingerprint: {},
      }],
    });

    expect(listMistakes(db, {}, owner).total).toBe(1);
    expect(listMistakes(db, {}, other).total).toBe(0);
    expect(listMistakes(db, { player_id: game.player_id }, other).total).toBe(0);
    expect(db.prepare('SELECT analysis_status FROM games WHERE id = ?').get(game.id).analysis_status)
      .toBe('Przeanalizowana');
  });
});
