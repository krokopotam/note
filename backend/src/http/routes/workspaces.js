/**
 * Workspace API: shared documents, the people in them, their paragraphs, their
 * pictures, and the log that carries a change from one window to another.
 *
 * No websockets, same as the chat: a window posts what it changed and asks every
 * couple of seconds what else happened. One process, one port, nothing to keep
 * between requests — which is also what makes the whole thing restartable at any
 * moment, mid-sentence if it has to be.
 */
import { Router } from 'express';
import {
  WORKSPACE_IMAGE_MAX_MB,
  WorkspaceBlockCreateSchema,
  WorkspaceBlocksPatchSchema,
  WorkspaceCreateSchema,
  WorkspaceMemberPutSchema,
  WorkspacePatchSchema,
  parseOrThrow,
} from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import { imageMime } from '../../domain/media.js';
import { createImage, getImage, storeFolder } from '../../repos/workspaceImages.js';
import { createBlock, deleteBlock, listBlocks, patchBlocks } from '../../repos/workspaceDoc.js';
import {
  createWorkspace,
  currentWatermark,
  deleteWorkspace,
  getWorkspace,
  inviteCandidates,
  listChanges,
  listMembers,
  listWorkspaces,
  renameWorkspace,
  requireWorkspace,
  setMember,
} from '../../repos/workspaces.js';

const tooLarge = () => new HttpError(413, 'file_too_large', 'zdjęcie jest za duże');

/** Name worth showing under a picture — never a path, never a disk name. */
function displayName(raw) {
  const base = String(raw ?? '').split(/[\\/]+/).pop().trim();
  return (base || 'obraz').slice(0, 120);
}

const idOf = (raw, label = 'id') => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'invalid_id', `${label}: ${raw}`);
  return id;
};

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{store?: ReturnType<typeof import('../../files/store.js').createFileStore>,
 *   maxImageBytes?: number}} options
 */
export function workspacesRouter(db, { store = null, maxImageBytes = WORKSPACE_IMAGE_MAX_MB * 1024 * 1024 } = {}) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json(listWorkspaces(db, req.userId));
  });

  /** A new document, opened at once — the answer is what the window needs to edit. */
  router.post('/', (req, res) => {
    const input = parseOrThrow(WorkspaceCreateSchema, req.body, 'validation_error');
    const workspace = createWorkspace(db, req.userId, { title: input.title });
    res.status(201).json(documentOf(db, req.userId, workspace.id));
  });

  router.get('/:id', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    requireWorkspace(db, req.userId, id);
    res.json(documentOf(db, req.userId, id));
  });

  router.patch('/:id', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const input = parseOrThrow(WorkspacePatchSchema, req.body, 'validation_error');
    res.json(renameWorkspace(db, req.userId, id, input.title));
  });

  router.delete('/:id', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const images = deleteWorkspace(db, req.userId, id);
    // The rows are gone with their paragraphs; the bytes are the disk's business.
    for (const image of images) store?.remove(storeFolder(id), image.stored_name);
    store?.removeResource(storeFolder(id));
    res.status(204).end();
  });

  // --- ludzie ----------------------------------------------------------------

  router.get('/:id/people', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    requireWorkspace(db, req.userId, id);
    res.json({ items: inviteCandidates(db, req.userId) });
  });

  /** Invite, re-grant (`read`/`edit`) or revoke (`permission: null`). Owner only. */
  router.put('/:id/members', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const input = parseOrThrow(WorkspaceMemberPutSchema, req.body, 'validation_error');
    res.json(setMember(db, req.userId, id, input));
  });

  // --- zmiany ----------------------------------------------------------------

  /**
   * `?since=<sequence>` — everything that happened after the caller's cursor,
   * each line carrying the finished paragraph. `reset: true` says the cursor fell
   * out of the kept log and the document should be read again from the top.
   */
  router.get('/:id/changes', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const since = sinceOf(req.query.since);
    res.json(listChanges(db, req.userId, id, { since }));
  });

  // --- akapity ---------------------------------------------------------------

  router.post('/:id/blocks', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const input = parseOrThrow(WorkspaceBlockCreateSchema, req.body, 'validation_error');
    res.status(201).json(createBlock(db, req.userId, id, input));
  });

  /**
   * What typing sends: the paragraphs whose text or shape changed, in one request
   * per pause rather than one per keystroke.
   *
   * The answer is the sanitized form of each paragraph, so the writer learns what
   * everybody else will see and can stop thinking they wrote something else.
   */
  router.patch('/:id/blocks', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const input = parseOrThrow(WorkspaceBlocksPatchSchema, req.body, 'validation_error');
    res.json({ blocks: patchBlocks(db, req.userId, id, input.items) });
  });

  router.delete('/:id/blocks/:blockId', (req, res) => {
    const id = idOf(req.params.id, 'dokument');
    const result = deleteBlock(db, req.userId, id, idOf(req.params.blockId, 'akapit'));
    if (!result) throw new HttpError(404, 'not_found', 'akapit nie istnieje');
    if (result.image) store?.remove(storeFolder(id), result.image.stored_name);
    res.status(204).end();
  });

  // --- obrazy ----------------------------------------------------------------

  /**
   * A picture for the document: raw bytes piped straight to disk, counted chunk by
   * chunk, so an eight-megabyte photo costs disk and not RAM. Whether the caller
   * may write here is decided before a single byte is written.
   */
  router.post('/:id/images', (req, res) => {
    const workspaceId = idOf(req.params.id, 'dokument');
    if (!store) throw new HttpError(500, 'storage_missing', 'brak miejsca na pliki');
    requireWorkspace(db, req.userId, workspaceId, { edit: true });

    const name = displayName(req.query.name);
    const picture = imageMime(name, req.get('content-type'));
    if (!picture) {
      throw new HttpError(415, 'not_an_image', 'do dokumentu trafiają tylko obrazki');
    }

    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxImageBytes) throw tooLarge();

    const folder = storeFolder(workspaceId);
    const reply = (status, code, message) => {
      if (!res.headersSent) res.status(status).json({ error: { code, message } });
    };

    const target = store.createWrite(folder, name);
    let received = 0;
    let settled = false;

    /** One answer per request, and never a half-written file left behind. */
    const fail = (status, code, message) => {
      if (settled) return;
      settled = true;
      store.remove(folder, target.storedName);
      req.destroy();
      reply(status, code, message);
    };

    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxImageBytes) {
        fail(413, 'file_too_large', `obraz może mieć do ${WORKSPACE_IMAGE_MAX_MB} MB`);
      }
    });
    req.on('aborted', () => fail(400, 'upload_interrupted', 'wysyłanie przerwane'));
    req.on('error', () => fail(400, 'upload_interrupted', 'wysyłanie przerwane'));
    target.stream.on('error', () => fail(500, 'write_failed', 'nie udało się zapisać obrazu'));

    target.stream.on('close', () => {
      if (settled) return;
      settled = true;

      if (received === 0) {
        store.remove(folder, target.storedName);
        return reply(400, 'empty_upload', 'obraz jest pusty — nic nie przyszło');
      }

      const size = store.sizeOf(folder, target.storedName) ?? received;
      const row = createImage(db, req.userId, workspaceId, {
        storedName: target.storedName,
        fileName: name,
        mime: picture.mime,
        size,
      });

      res.status(201).json({
        id: row.id,
        url: `/api/workspace-images/${row.id}?v=${encodeURIComponent(row.created_at)}`,
        file_name: row.file_name,
        mime: row.mime,
        size: row.size,
        created_at: row.created_at,
      });
    });

    req.pipe(target.stream);
  });

  return router;
}

/**
 * The bytes of a picture, reached by address.
 *
 * The address says nothing about who may open it, so the row lookup is scoped to
 * the people who see the document: for anybody else the picture does not exist.
 */
export function workspaceImagesRouter(db, { store = null } = {}) {
  const router = Router();

  router.get('/workspace-images/:id', (req, res) => {
    if (!store) throw new HttpError(500, 'storage_missing', 'brak miejsca na pliki');
    const row = getImage(db, req.userId, idOf(req.params.id, 'obraz'));
    if (!row) throw new HttpError(404, 'not_found', 'obraz nie istnieje');

    const stream = store.read(storeFolder(row.workspace_id), row.stored_name);
    if (!stream) throw new HttpError(410, 'file_missing', 'obrazu nie ma już na dysku');

    res.setHeader('Content-Type', row.mime);
    res.setHeader('Content-Length', String(row.size));
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.file_name)}`);
    // Private, and the `?v=` in the address is what stops a recycled id from
    // painting yesterday's picture in today's document.
    res.setHeader('Cache-Control', 'private, max-age=3600');
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });

  return router;
}

/** The document a window opens: what it is, what is in it, who is in it, where the log stands. */
function documentOf(db, userId, workspaceId) {
  const workspace = getWorkspace(db, userId, workspaceId);
  return {
    workspace,
    blocks: listBlocks(db, workspaceId),
    members: listMembers(db, workspaceId),
    watermark: currentWatermark(db, workspaceId),
  };
}

/** `?since=<sequence>`; absent means „I have nothing yet, tell me to read it all". */
function sinceOf(raw) {
  if (raw === undefined) return null;
  const since = Number(raw);
  if (!Number.isInteger(since) || since < 0) throw new HttpError(400, 'invalid_since', `since: ${raw}`);
  return since;
}
