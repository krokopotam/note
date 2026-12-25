import { HttpError } from '../domain/errors.js';

const nowIso = () => new Date().toISOString();
const notFound = (kind, id) => new HttpError(404, 'not_found', `${kind} ${id} nie istnieje`);

const PLAYER_SELECT = `
  SELECT p.*, COUNT(g.id) AS game_count
    FROM players p
    LEFT JOIN games g ON g.player_id = p.id
`;

export function listPlayers(db, userId) {
  return db.prepare(`${PLAYER_SELECT} WHERE p.user_id = ? GROUP BY p.id ORDER BY p.name COLLATE NOCASE`).all(userId);
}

export function getPlayer(db, userId, playerId) {
  const player = db.prepare(`${PLAYER_SELECT} WHERE p.user_id = ? AND p.id = ? GROUP BY p.id`).get(userId, playerId);
  if (!player) throw notFound('zawodnik', playerId);
  return player;
}

export function createPlayer(db, userId, input) {
  const stamp = nowIso();
  const info = db.prepare(
    `INSERT INTO players (user_id, name, lichess_nick, rating, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    input.name,
    input.lichess_nick || null,
    input.rating ?? null,
    input.note ?? '',
    stamp,
    stamp,
  );
  return getPlayer(db, userId, info.lastInsertRowid);
}

export function updatePlayer(db, userId, playerId, input) {
  const current = getPlayer(db, userId, playerId);
  db.prepare(
    `UPDATE players SET name = ?, lichess_nick = ?, rating = ?, note = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  ).run(
    input.name ?? current.name,
    input.lichess_nick === undefined ? current.lichess_nick : input.lichess_nick || null,
    input.rating === undefined ? current.rating : input.rating,
    input.note ?? current.note,
    nowIso(),
    playerId,
    userId,
  );
  return getPlayer(db, userId, playerId);
}

export function deletePlayer(db, userId, playerId) {
  const player = getPlayer(db, userId, playerId);
  db.prepare('DELETE FROM players WHERE id = ? AND user_id = ?').run(playerId, userId);
  return { player, deleted_games: player.game_count };
}

const GAME_LIST_FIELDS = `
  g.id, g.player_id, g.white, g.black, g.result, g.date, g.event, g.entry_type,
  g.source, g.external_id, g.start_fen, g.start_at_end, g.board_orientation, g.analysis_status,
  g.external_job_id, g.created_at, g.updated_at, p.name AS player_name
`;

export function listGames(db, userId, playerId) {
  getPlayer(db, userId, playerId);
  return db.prepare(
    `SELECT ${GAME_LIST_FIELDS}
       FROM games g JOIN players p ON p.id = g.player_id
      WHERE p.user_id = ? AND g.player_id = ?
      ORDER BY g.date DESC, g.id DESC`,
  ).all(userId, playerId);
}

export function getGame(db, userId, gameId) {
  const game = db.prepare(
    `SELECT g.*, p.name AS player_name, p.user_id
       FROM games g JOIN players p ON p.id = g.player_id
      WHERE p.user_id = ? AND g.id = ?`,
  ).get(userId, gameId);
  if (!game) throw notFound('partia', gameId);
  return game;
}

export function createGame(db, userId, playerId, input) {
  getPlayer(db, userId, playerId);
  const stamp = nowIso();
  const info = db.prepare(
    `INSERT INTO games (
       player_id, white, black, result, date, event, entry_type, source, external_id,
       pgn, start_fen, start_at_end, board_orientation, note, analysis_status, external_job_id,
       analysis_summary, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    playerId,
    input.white,
    input.black,
    input.result,
    input.date,
    input.event,
    input.entry_type,
    input.source,
    input.external_id || null,
    input.pgn,
    input.start_fen || null,
    input.start_at_end ? 1 : 0,
    input.board_orientation || 'white',
    input.note || '',
    input.analysis_status,
    input.external_job_id || null,
    input.analysis_summary || null,
    stamp,
    stamp,
  );
  return getGame(db, userId, info.lastInsertRowid);
}

export function updateGame(db, userId, gameId, input) {
  const current = getGame(db, userId, gameId);
  const value = (key) => (input[key] === undefined ? current[key] : input[key]);
  db.prepare(
    `UPDATE games SET
       white = ?, black = ?, result = ?, date = ?, event = ?, entry_type = ?, source = ?,
       external_id = ?, pgn = ?, start_fen = ?, start_at_end = ?, board_orientation = ?, note = ?,
       analysis_status = ?, external_job_id = ?, analysis_summary = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    value('white'),
    value('black'),
    value('result'),
    value('date'),
    value('event'),
    value('entry_type'),
    value('source'),
    value('external_id') || null,
    value('pgn'),
    value('start_fen') || null,
    value('start_at_end') ? 1 : 0,
    value('board_orientation') || 'white',
    value('note') || '',
    value('analysis_status'),
    value('external_job_id') || null,
    value('analysis_summary') || null,
    nowIso(),
    gameId,
  );
  return getGame(db, userId, gameId);
}

export function deleteGame(db, userId, gameId) {
  getGame(db, userId, gameId);
  db.prepare(
    `DELETE FROM games WHERE id = ? AND player_id IN (
       SELECT id FROM players WHERE user_id = ?
     )`,
  ).run(gameId, userId);
}
