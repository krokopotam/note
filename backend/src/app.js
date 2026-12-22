import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  ARCHITECT_JSON_MAX_BYTES,
  APPS,
  CHAT_ATTACHMENT_MAX_MB,
  CHESS_JSON_MAX_BYTES,
  ICEPANEL_JSON_MAX_BYTES,
  MAX_UPLOAD_MB,
  WORKSPACE_IMAGE_MAX_MB,
} from '@note/shared';
import { createFileStore } from './files/store.js';
import { ensureChessAdmin } from './domain/chessAdmin.js';
import { createChessAnalysisClient } from './domain/chessAnalysis.js';
import { createLichessAuth } from './domain/lichessAuth.js';
import { accountRouter, authRouter } from './http/routes/auth.js';
import { chessRouter } from './http/routes/chess.js';
import { analysisRouter } from './http/routes/analysis.js';
import { architectRouter } from './http/routes/architect.js';
import { chatRouter } from './http/routes/chat.js';
import { filesRouter, publicFilesRouter } from './http/routes/files.js';
import { icepanelRouter } from './http/routes/icepanel.js';
import { notesRouter } from './http/routes/notes.js';
import { stickiesRouter } from './http/routes/stickies.js';
import { desktopRouter } from './http/routes/desktop.js';
import { translatorRouter } from './http/routes/translator.js';
import { sessionRouter } from './http/routes/session.js';
import { workspaceImagesRouter, workspacesRouter } from './http/routes/workspaces.js';
import { translatorConfig } from './domain/translator.js';
import { authThrottle, requireAuth } from './http/auth.js';
import { errorHandler, notFoundHandler } from './http/middleware.js';
import { purgeExpired } from './repos/sessions.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FILES_DIR = path.resolve(HERE, '..', '..', 'data', 'files');
const CHESS_STATIC_DIR = path.resolve(HERE, '..', '..', 'szachalizator');

/** PGN files are sent one game at a time; keep a slightly larger JSON ceiling. */
const isChessRequest = (req) => /^\/api\/chess(?:\/|$)/.test(req.path);
const isGamesAnalysisRequest = (req) => /^\/api\/games(?:\/|$)/.test(req.path);

/** Raw uploads carry bytes, not JSON — the JSON parser must keep its hands off. */
const isFileUpload = (req) =>
  req.method === 'PUT' && /^\/api\/files\/resources\/\d+\/files\//.test(req.path);

/** A chat picture arrives the same way: raw bytes, streamed to disk. */
const isChatAttachment = (req) =>
  req.method === 'POST' && /^\/api\/chat\/conversations\/\d+\/attachments/.test(req.path);

/** A picture for the translator: raw bytes again, but read into memory for the hop. */
const isTranslatorImage = (req) =>
  req.method === 'POST' && /^\/api\/translator\/ocr/.test(req.path);

/** A picture for a document: raw bytes, streamed to disk like a chat photo. */
const isWorkspaceImage = (req) =>
  req.method === 'POST' && /^\/api\/workspaces\/\d+\/images/.test(req.path);

/**
 * Zapis diagramu w NOTE Architect: ciało to JSON, ale większy niż mb, bo duży
 * diagram (tysiące elementów) waży więcej. Dlatego ma własny parser z sufixem
 * — globalny limit 1 mb zostaje dla reszty API nietknięty.
 */
const isArchitectSave = (req) =>
  req.method === 'PUT' && /^\/api\/architect\/projects\/\d+\/diagrams\/\d+$/.test(req.path);

/**
 * Zapis modelu albo widoku w NOTE IcePanel: to samo co zapis diagramu
 * Architekta — duży dokument JSON z własnym limitem (ICEPANEL_JSON_MAX_BYTES).
 * Trasy zapisu to PUT /model oraz PUT /views/<id>.
 */
const isIcePanelSave = (req) =>
  req.method === 'PUT' && /^\/api\/icepanel\/projects\/\d+\/(model|views\/\d+)$/.test(req.path);

/**
 * Build the HTTP application without starting a listener, so tests can drive the
 * exact object that runs in production (no duplicated wiring to keep in sync).
 *
 * Order matters: health, auth endpoints and expiring public file links are open;
 * /api belongs to an account and requires the session cookie otherwise.
 *
 * @param {{db: import('better-sqlite3').Database, staticDir?: string|null, apps?: typeof APPS,
 *   throttle?: Function, seed?: Function, filesDir?: string, maxUploadBytes?: number,
 *   translator?: Parameters<typeof translatorRouter>[1] extends {config?: infer C} ? C : never,
 *   chessStaticDir?: string, chessAnalysis?: ReturnType<typeof createChessAnalysisClient>,
 *   lichessAuth?: ReturnType<typeof createLichessAuth>, lichess?: object}} options
 * @returns {import('express').Express}
 */
export function createApp({
  db,
  staticDir = null,
  apps = APPS,
  throttle = authThrottle(),
  seed,
  filesDir = DEFAULT_FILES_DIR,
  maxUploadBytes = MAX_UPLOAD_MB * 1024 * 1024,
  maxAttachmentBytes = CHAT_ATTACHMENT_MAX_MB * 1024 * 1024,
  maxWorkspaceImageBytes = WORKSPACE_IMAGE_MAX_MB * 1024 * 1024,
  translator = translatorConfig(),
  chessStaticDir = CHESS_STATIC_DIR,
  chessAnalysis = createChessAnalysisClient(),
  lichessAuth = createLichessAuth(db),
  lichess = {},
}) {
  const fileStore = createFileStore(filesDir);
  const app = express();
  app.disable('x-powered-by');
  // nginx terminates TLS and forwards the protocol/client IP; without this req.secure
  // and req.ip would be wrong, which would break the cookie and the throttle.
  app.set('trust proxy', 1);
  // JSON everywhere, except on the upload route: a JSON file uploaded as bytes must
  // not be parsed into an object before the raw parser sees it.
  app.use(
    express.json({
      limit: '1mb',
      type: (req) =>
        !isFileUpload(req) &&
        !isChatAttachment(req) &&
        !isTranslatorImage(req) &&
        !isWorkspaceImage(req) &&
        !isChessRequest(req) &&
        !isGamesAnalysisRequest(req) &&
        !isArchitectSave(req) &&
        !isIcePanelSave(req),
    }),
  );
  // Duże diagramy i modele: osobny parser z sufixem ARCHITECT_JSON_MAX_BYTES.
  // nginx ma dla tych tras własny `location` z client_max_body_size — bez tego
  // 413 przyszedłby spoza aplikacji i człowiek nie dostałby komunikatu po polsku.
  app.use(express.json({ limit: ARCHITECT_JSON_MAX_BYTES, type: isArchitectSave }));
  app.use(express.json({ limit: ICEPANEL_JSON_MAX_BYTES, type: isIcePanelSave }));
  app.use('/api/chess', express.json({
    limit: CHESS_JSON_MAX_BYTES,
    type: (req) => /^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''),
  }));
  app.use('/api/games', express.json({
    limit: CHESS_JSON_MAX_BYTES,
    type: (req) => /^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''),
  }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth/login', (req, res, next) => {
    if (String(req.body?.username ?? '').trim().toLowerCase() === 'admin') ensureChessAdmin(db);
    next();
  });
  app.use('/api/auth', authRouter(db, { apps, throttle, seed }));

  // Static application files are public; every data endpoint remains behind note's session.
  app.use('/szachalizator', express.static(chessStaticDir, { index: 'index.html' }));

  // Initialize the single portal administrator only when the portal is first used.
  app.use('/api/chess', (req, res, next) => {
    ensureChessAdmin(db);
    next();
  });

  // A valid random token is the only way past the session guard for this route.
  // It lives under /api/files so the existing nginx streaming location also applies.
  app.use('/api/files/public', publicFilesRouter(db, { store: fileStore }));

  // Everything below belongs to somebody.
  app.use('/api', requireAuth(db));
  app.use('/api', accountRouter(db));
  app.use('/api/chat', chatRouter(db, { store: fileStore, maxAttachmentBytes }));
  app.use('/api/files', filesRouter(db, { store: fileStore, maxUploadBytes }));
  app.use('/api/notes', notesRouter(db));
  app.use('/api/stickies', stickiesRouter(db));
  app.use('/api/desktop', desktopRouter(db, { apps }));
  app.use('/api/session', sessionRouter(db));
  app.use('/api/workspaces', workspacesRouter(db, { store: fileStore, maxImageBytes: maxWorkspaceImageBytes }));
  // NOTE Architect: projekty diagramów architektury. Osobny router, te same
  // sesje i te same role co w Workspace; nic wspólnego z resztą API poza nimi.
  app.use('/api/architect', architectRouter(db));
  // NOTE IcePanel: modele C4 (jeden model, wiele widoków). Znowu osobny router,
  // te same sesje, role i wzorzec logu zmian; nic wspólnego z architect poza nimi.
  app.use('/api/icepanel', icepanelRouter(db));
  // A picture of a document is reached by its own address, because that address is
  // what sits in the `<img>` — the membership check happens when it is opened.
  app.use('/api', workspaceImagesRouter(db, { store: fileStore }));
  // Translating is not this process's job: the request goes on to the service that
  // owns the models. Everything about that hop lives in domain/translator.js.
  app.use('/api/translator', translatorRouter(db, { config: translator }));
  app.use('/api/chess', chessRouter(db, { analysis: chessAnalysis, lichessAuth, lichess }));
  app.use('/api', analysisRouter(db, { analysis: chessAnalysis }));

  if (staticDir) {
    // Single process serves the built shell, so deployment is one port and one
    // systemd unit. Unknown paths fall through to index.html because the desktop
    // has no routes of its own, but /api/* must never be swallowed.
    app.use(express.static(staticDir, { index: 'index.html' }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile('index.html', { root: staticDir }));
  }

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  // Sessions are swept when they are touched; this is the backstop for a quiet site.
  purgeExpired(db);

  return app;
}
