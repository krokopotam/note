import { HttpError } from '../domain/errors.js';

const nowIso = () => new Date().toISOString();

const STATUS_LABELS = {
  queued: 'W kolejce',
  loading: 'Ładowanie silników',
  running: 'Analizowanie',
  analyzing: 'Analizowanie',
  cancelling: 'Anulowanie',
  completed: 'Przeanalizowana',
  failed: 'Błąd analizy',
  cancelled: 'Anulowana',
};

export function analysisStatusLabel(status) {
  return STATUS_LABELS[status] || status || 'Nieprzeanalizowana';
}

function analysisSummary(input) {
  if (input.result) {
    return JSON.stringify({
      plies: input.result.plies?.length || 0,
      mistakes: input.result.mistakes?.length || 0,
    });
  }
  return input.error ? String(input.error).slice(0, 10_000) : null;
}

export function upsertAnalysis(db, gameId, input) {
  const stamp = nowIso();
  const status = input.status || 'queued';
  db.prepare(
    `INSERT INTO game_analyses (
       game_id, job_id, status, result_json, error, current_ply, total_plies,
       stage, created_at, updated_at, completed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(game_id) DO UPDATE SET
       job_id = excluded.job_id,
       status = excluded.status,
       result_json = excluded.result_json,
       error = excluded.error,
       current_ply = excluded.current_ply,
       total_plies = excluded.total_plies,
       stage = excluded.stage,
       updated_at = excluded.updated_at,
       completed_at = excluded.completed_at`,
  ).run(
    gameId,
    input.jobId || null,
    status,
    input.result ? JSON.stringify(input.result) : null,
    input.error || null,
    input.currentPly || 0,
    input.totalPlies || 0,
    input.stage || 'queued',
    stamp,
    stamp,
    status === 'completed' ? stamp : null,
  );
  db.prepare(
    `UPDATE games
        SET analysis_status = ?, external_job_id = ?, analysis_summary = ?
      WHERE id = ?`,
  ).run(analysisStatusLabel(status), input.jobId || null, analysisSummary(input), gameId);
  return getAnalysis(db, gameId);
}

export function getAnalysis(db, gameId) {
  const row = db.prepare('SELECT * FROM game_analyses WHERE game_id = ?').get(gameId);
  if (!row) return null;
  return {
    ...row,
    result: row.result_json ? JSON.parse(row.result_json) : null,
    result_json: undefined,
  };
}

export function replaceAnalysis(db, gameId, result) {
  const game = db.prepare(
    `SELECT g.id, g.player_id FROM games g WHERE g.id = ?`,
  ).get(gameId);
  if (!game) throw new HttpError(404, 'not_found', `partia ${gameId} nie istnieje`);
  const stamp = nowIso();
  db.transaction(() => {
    db.prepare('DELETE FROM mistake_catalog WHERE game_id = ?').run(gameId);
    upsertAnalysis(db, gameId, {
      jobId: result.job_id || null,
      status: 'completed',
      result,
      currentPly: result.meta?.total_plies || result.plies?.length || 0,
      totalPlies: result.plies?.length || 0,
      stage: 'completed',
    });
    const insert = db.prepare(
      `INSERT INTO mistake_catalog (
         game_id, player_id, ply, san, error_class, tags_json, primary_tag,
         wdl_drop, pawn_structure_hash, material_signature, game_phase,
         fingerprint_json, refutation_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const mistake of result.mistakes || []) {
      const fingerprint = mistake.fingerprint || {};
      insert.run(
        gameId,
        game.player_id,
        mistake.ply,
        mistake.san || null,
        mistake.error_class,
        JSON.stringify(mistake.tags || []),
        mistake.primary_tag || mistake.tags?.[0]?.tag || 'inny_blad_pozycyjny',
        mistake.wdl_drop ?? null,
        fingerprint.pawn_structure_hash_raw || null,
        JSON.stringify(fingerprint.material_signature || {}),
        fingerprint.game_phase || null,
        JSON.stringify(fingerprint),
        JSON.stringify(mistake.refutation_metrics || {}),
        stamp,
        stamp,
      );
    }
  })();
  return getAnalysis(db, gameId);
}

const SORTS = {
  wdl_drop_desc: 'm.wdl_drop DESC, m.id DESC',
  wdl_drop_asc: 'm.wdl_drop ASC, m.id DESC',
  ply_asc: 'm.game_id ASC, m.ply ASC, m.id ASC',
  ply_desc: 'm.game_id DESC, m.ply DESC, m.id DESC',
  created_desc: 'm.created_at DESC, m.id DESC',
};

export function listMistakes(db, filters = {}, userId = null) {
  const where = [];
  const params = [];
  if (userId !== null && userId !== undefined) {
    where.push('p.user_id = ?');
    params.push(userId);
  }
  if (filters.player_id) {
    where.push('m.player_id = ?');
    params.push(filters.player_id);
  }
  if (filters.game_id) {
    where.push('m.game_id = ?');
    params.push(filters.game_id);
  }
  if (filters.error_class) {
    where.push('m.error_class = ?');
    params.push(filters.error_class);
  }
  if (filters.phase) {
    where.push('m.game_phase = ?');
    params.push(filters.phase);
  }
  if (filters.tag) {
    where.push('(m.primary_tag = ? OR m.tags_json LIKE ?)');
    params.push(filters.tag, `%"tag":"${filters.tag}"%`);
  }
  if (filters.min_wdl_drop !== undefined && filters.min_wdl_drop !== null && filters.min_wdl_drop !== '') {
    where.push('m.wdl_drop >= ?');
    params.push(Number(filters.min_wdl_drop));
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sort = SORTS[filters.sort] || SORTS.wdl_drop_desc;
  const limit = Math.max(1, Math.min(200, Number(filters.limit) || 50));
  const offset = Math.max(0, Number(filters.offset) || 0);
  const from = `FROM mistake_catalog m
     JOIN games g ON g.id = m.game_id
     JOIN players p ON p.id = m.player_id`;
  const total = db.prepare(`SELECT COUNT(*) AS n ${from} ${clause}`).get(...params).n;
  const items = db.prepare(
    `SELECT m.*, g.white, g.black, p.name AS player_name
     ${from}
     ${clause}
     ORDER BY ${sort}
     LIMIT ? OFFSET ?`,
  ).all(...params, limit, offset);
  return {
    items: items.map((item) => ({
      ...item,
      tags: item.tags_json ? JSON.parse(item.tags_json) : [],
      fingerprint: item.fingerprint_json ? JSON.parse(item.fingerprint_json) : null,
      refutation_metrics: item.refutation_json ? JSON.parse(item.refutation_json) : null,
      tags_json: undefined,
      fingerprint_json: undefined,
      refutation_json: undefined,
    })),
    total,
    limit,
    offset,
  };
}
