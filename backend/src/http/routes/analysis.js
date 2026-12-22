import { Router } from 'express';
import { ChessAnalysisStartSchema, MistakeListQuerySchema, parseOrThrow } from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import { requireChessAdmin } from '../../domain/chessAdmin.js';
import { getGame } from '../../repos/chess.js';
import { getAnalysis, listMistakes, replaceAnalysis, upsertAnalysis } from '../../repos/analysis.js';

const route = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'invalid_id', 'nieprawidłowe id partii');
  return id;
}

function unwrap(response) {
  return response && typeof response.status === 'number' && Object.hasOwn(response, 'data')
    ? { httpStatus: response.status, data: response.data }
    : { httpStatus: 200, data: response };
}

const ACTIVE_STATUSES = new Set(['queued', 'running', 'loading', 'analyzing', 'cancelling']);

export function analysisRouter(db, { analysis }) {
  const router = Router();
  router.use('/games', requireChessAdmin(db));
  router.use('/mistakes', requireChessAdmin(db));

  router.post('/games/:id/analyze', route(async (req, res) => {
    const game = getGame(db, req.userId, idParam(req.params.id));
    const local = getAnalysis(db, game.id);
    if (local?.job_id && ACTIVE_STATUSES.has(local.status)) {
      return res.status(202).json({ job_id: local.job_id, status: local.status });
    }
    const input = parseOrThrow(ChessAnalysisStartSchema, req.body ?? {}, 'validation_error');
    const response = await analysis.startAnalysis({
      game_id: game.id,
      pgn: game.pgn,
      start_fen: game.start_fen,
      entry_type: game.entry_type === 'pozycja' ? 'position' : 'game',
      ...input,
    });
    const { httpStatus, data } = unwrap(response);
    const jobId = data?.job_id || data?.id;
    if (!jobId) throw new HttpError(502, 'analysis_error', 'serwer analizy nie zwrócił job_id');
    upsertAnalysis(db, game.id, {
      jobId,
      status: data.status || 'queued',
      stage: data.stage || 'queued',
    });
    res.status(202).json({ job_id: jobId, status: data.status || 'queued' });
  }));

  router.get('/games/:id/analysis', route(async (req, res) => {
    const game = getGame(db, req.userId, idParam(req.params.id));
    const local = getAnalysis(db, game.id);
    if (!local) throw new HttpError(404, 'analysis_not_started', 'dla tej partii nie uruchomiono analizy');
    if (local.status === 'completed' && local.result) return res.json(local);
    if (!local.job_id) return res.json(local);
    try {
      const response = await analysis.getJob(local.job_id);
      const { data } = unwrap(response);
      if (data.status === 'completed' && data.result) {
        replaceAnalysis(db, game.id, { ...data.result, job_id: local.job_id });
        return res.json(getAnalysis(db, game.id));
      }
      upsertAnalysis(db, game.id, {
        jobId: local.job_id,
        status: data.status || local.status,
        error: data.error || null,
        currentPly: data.current_ply || 0,
        totalPlies: data.total_plies || 0,
        stage: data.stage || local.stage,
      });
      return res.json(getAnalysis(db, game.id));
    } catch (error) {
      if (local.result) return res.json(local);
      throw error;
    }
  }));

  router.post('/games/:id/analysis/cancel', route(async (req, res) => {
    const game = getGame(db, req.userId, idParam(req.params.id));
    const local = getAnalysis(db, game.id);
    if (!local?.job_id) throw new HttpError(404, 'analysis_not_started', 'nie ma zadania do anulowania');
    if (!ACTIVE_STATUSES.has(local.status)) return res.json(local);
    const response = await analysis.cancelJob(local.job_id);
    const { data } = unwrap(response);
    upsertAnalysis(db, game.id, {
      jobId: local.job_id,
      status: data.status || 'cancelled',
      stage: data.stage || 'cancelled',
      error: data.error || null,
    });
    res.json(getAnalysis(db, game.id));
  }));

  router.get('/mistakes', (req, res) => {
    const filters = parseOrThrow(MistakeListQuerySchema, req.query, 'invalid_query');
    res.json(listMistakes(db, filters, req.userId));
  });

  return router;
}
