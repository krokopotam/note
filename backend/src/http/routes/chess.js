import { Router } from 'express';
import {
  ChessGameCreateSchema,
  ChessGamePatchSchema,
  ChessPlayerCreateSchema,
  ChessPlayerPatchSchema,
  ChessSettingsSchema,
  LichessGamesQuerySchema,
  parseOrThrow,
} from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import { createChessAnalysisClient } from '../../domain/chessAnalysis.js';
import { createLichessAuth } from '../../domain/lichessAuth.js';
import { requireChessAdmin, updateChessSettings } from '../../domain/chessAdmin.js';
import { getLichessGame, listLichessGames } from '../../domain/lichess.js';
import {
  createGame,
  createPlayer,
  deleteGame,
  deletePlayer,
  getGame,
  listGames,
  listPlayers,
  updateGame,
  updatePlayer,
} from '../../repos/chess.js';
import { getUser } from '../../repos/users.js';

const route = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function unwrapAnalysisResponse(response) {
  if (response && typeof response.status === 'number' && Object.hasOwn(response, 'data')) {
    return { httpStatus: response.status, data: response.data };
  }
  return { httpStatus: 200, data: response };
}

function idParam(value, label = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw new HttpError(400, 'invalid_id', `nieprawidłowe ${label}`);
  }
  return id;
}

function oauthRedirectUri(req, auth) {
  if (auth.config?.redirectUri) return auth.config.redirectUri;
  return `${req.secure ? 'https' : 'http'}://${req.get('host')}/api/chess/lichess/oauth/callback`;
}

function unwrapAnalysis(response) {
  const envelope = response && typeof response.status === 'number' && Object.hasOwn(response, 'data');
  return { httpStatus: envelope ? response.status : 200, data: envelope ? response.data : response };
}

export function chessRouter(
  db,
  { lichess = {}, analysis = createChessAnalysisClient(), lichessAuth = createLichessAuth(db) } = {},
) {
  const router = Router();
  router.use(requireChessAdmin(db));

  router.get('/session', (req, res) => {
    res.json({ user: getUser(db, req.userId) });
  });

  router.put('/settings', (req, res) => {
    const input = parseOrThrow(ChessSettingsSchema, req.body, 'validation_error');
    res.json({ user: updateChessSettings(db, req.userId, input) });
  });

  // Synchroniczna analiza pozycji dla okna gry (play.html): proxy do serwera analizy,
  // token i adres pozostaja po stronie backendu.
  router.post('/position-analyze', route(async (req, res) => {
    const fen = String(req.body?.fen || '').trim();
    if (!fen || fen.length > 200) {
      throw new HttpError(400, 'invalid_fen', 'wymagany jest prawidłowy FEN');
    }
    const response = await analysis.analyzePosition(fen);
    const { httpStatus, data } = unwrapAnalysisResponse(response);
    res.status(httpStatus).json(data ?? {});
  }));

  router.get('/players', (req, res) => {
    res.json({ items: listPlayers(db, req.userId) });
  });

  router.post('/players', (req, res) => {
    const input = parseOrThrow(ChessPlayerCreateSchema, req.body, 'validation_error');
    res.status(201).json({ player: createPlayer(db, req.userId, input) });
  });

  router.patch('/players/:id', (req, res) => {
    const input = parseOrThrow(ChessPlayerPatchSchema, req.body, 'validation_error');
    res.json({ player: updatePlayer(db, req.userId, idParam(req.params.id, 'zawodnika'), input) });
  });

  router.delete('/players/:id', (req, res) => {
    const result = deletePlayer(db, req.userId, idParam(req.params.id, 'zawodnika'));
    res.json({ deleted_games: result.deleted_games });
  });

  router.get('/players/:id/games', (req, res) => {
    res.json({ items: listGames(db, req.userId, idParam(req.params.id, 'zawodnika')) });
  });

  router.post('/players/:id/games', (req, res) => {
    const input = parseOrThrow(ChessGameCreateSchema, req.body, 'validation_error');
    const playerId = idParam(req.params.id, 'zawodnika');
    res.status(201).json({ game: createGame(db, req.userId, playerId, input) });
  });

  router.get('/games/:id', (req, res) => {
    res.json({ game: getGame(db, req.userId, idParam(req.params.id, 'partii')) });
  });

  router.patch('/games/:id', (req, res) => {
    const input = parseOrThrow(ChessGamePatchSchema, req.body, 'validation_error');
    res.json({ game: updateGame(db, req.userId, idParam(req.params.id, 'partii'), input) });
  });

  router.delete('/games/:id', (req, res) => {
    deleteGame(db, req.userId, idParam(req.params.id, 'partii'));
    res.status(204).end();
  });

  router.get('/lichess/connection', (req, res) => {
    res.json(lichessAuth.status(req.userId));
  });

  router.post('/lichess/oauth/start', (req, res) => {
    res.json(lichessAuth.start(req.userId, oauthRedirectUri(req, lichessAuth)));
  });

  router.get('/lichess/oauth/callback', route(async (req, res) => {
    try {
      await lichessAuth.callback(req.userId, { code: req.query.code, state: req.query.state });
      res.redirect('/szachalizator/?lichess=connected');
    } catch (error) {
      const reason = typeof error.code === 'string' ? error.code : 'unknown';
      res.redirect(`/szachalizator/?lichess=error&reason=${encodeURIComponent(reason)}`);
    }
  }));

  router.delete('/lichess/connection', route(async (req, res) => {
    res.json(await lichessAuth.revoke(req.userId));
  }));

  router.get('/lichess/games', route(async (req, res) => {
    const query = parseOrThrow(LichessGamesQuerySchema, req.query, 'invalid_query');
    const accessToken = lichessAuth.accessToken(req.userId);
    res.json({ items: await listLichessGames(query.nick, query.limit, { ...lichess, accessToken }) });
  }));

  router.get('/lichess/game', route(async (req, res) => {
    const accessToken = lichessAuth.accessToken(req.userId);
    const game = await getLichessGame(req.query.game ?? req.query.id, { ...lichess, accessToken });
    res.json({ game });
  }));

  router.post('/gm-database/upload', route(async (req, res) => {
    const contentType = req.get('content-type') ?? '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      throw new HttpError(415, 'multipart_required', 'oczekiwany jest plik multipart/form-data');
    }
    const response = await analysis.uploadGmDatabase({
      stream: req,
      contentType,
      contentLength: req.get('content-length'),
    });
    const { httpStatus, data } = unwrapAnalysis(response);
    if (httpStatus === 204) return res.status(204).end();
    res.status(httpStatus).json(data ?? { ok: true });
  }));

  return router;
}
