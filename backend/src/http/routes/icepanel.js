/**
 * NOTE IcePanel API: modele C4, widoki, udostępnianie, wersje, synchronizacja.
 *
 * Każda trasa przechodzi przez `requireProject` z repo — rola (owner/edit/read)
 * wychodzi z bazy, nie z żądania, a projekt bez członkostwa jest nieobecny
 * (404), więc API nie potwierdza istnienia cudzych projektów. Walidacja ciał
 * to te same schematy co w `@note/shared`, z których frontend wywiera typy.
 */
import { Router } from 'express';
import {
  IcePanelFavoritePutSchema,
  IcePanelMemberPutSchema,
  IcePanelModelSchema,
  IcePanelProjectCreateSchema,
  IcePanelProjectPatchSchema,
  IcePanelViewCreateSchema,
  IcePanelViewDataSchema,
  IcePanelViewPatchSchema,
  parseOrThrow,
} from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import {
  createProject,
  createView,
  deleteProject,
  deleteView,
  duplicateProject,
  findOrCreateView,
  getView,
  inviteCandidates,
  listChanges,
  listProjects,
  listRevisions,
  listViews,
  patchProject,
  patchView,
  projectDoc,
  requireProject,
  restoreRevision,
  saveModel,
  saveView,
  setFavorite,
  setMember,
} from '../../repos/icepanel.js';

const idOf = (raw, label = 'id') => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'invalid_id', `${label}: ${raw}`);
  return id;
};

/** `?since=` — kursor logu; brak means „nie mam nic, powiedz mi wszystko od nowa". */
function sinceOf(raw) {
  if (raw === undefined) return null;
  const since = Number(raw);
  if (!Number.isInteger(since) || since < 0) throw new HttpError(400, 'invalid_since', `since: ${raw}`);
  return since;
}

function restoreBaseRev(req) {
  const value = req.body?.base_rev;
  if (value === undefined) return null;
  if (!Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'validation_error', 'base_rev musi być liczbą całkowitą');
  }
  return value;
}

function sortOf(raw) {
  const allowed = ['updated_desc', 'updated_asc', 'created_desc', 'created_asc', 'name_asc', 'name_desc'];
  const sort = String(raw ?? 'updated_desc');
  if (!allowed.includes(sort)) throw new HttpError(400, 'invalid_sort', `sort: ${raw}`);
  return sort;
}

function filterOf(raw) {
  const allowed = ['all', 'active', 'archived', 'favorites'];
  const filter = String(raw ?? 'active');
  if (!allowed.includes(filter)) throw new HttpError(400, 'invalid_filter', `filter: ${raw}`);
  return filter;
}

/**
 * @param {import('better-sqlite3').Database} db
 */
export function icepanelRouter(db) {
  const router = Router();

  // --- projekty ----------------------------------------------------------------

  router.get('/projects', (req, res) => {
    res.json(
      listProjects(db, req.userId, {
        q: String(req.query.q ?? ''),
        sort: sortOf(req.query.sort),
        filter: filterOf(req.query.filter),
      }),
    );
  });

  /** Nowy projekt: pusty model + jeden domyślny widok — okno otwiera gotowe. */
  router.post('/projects', (req, res) => {
    const input = parseOrThrow(IcePanelProjectCreateSchema, req.body, 'validation_error');
    res.status(201).json(createProject(db, req.userId, input));
  });

  router.get('/projects/:id', (req, res) => {
    res.json(projectDoc(db, req.userId, idOf(req.params.id, 'projekt')));
  });

  router.patch('/projects/:id', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(IcePanelProjectPatchSchema, req.body, 'validation_error');
    res.json(patchProject(db, req.userId, id, input));
  });

  router.delete('/projects/:id', (req, res) => {
    deleteProject(db, req.userId, idOf(req.params.id, 'projekt'));
    res.status(204).end();
  });

  router.post('/projects/:id/duplicate', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    res.status(201).json(duplicateProject(db, req.userId, id));
  });

  /** Ulubione jest ustawieniem jednej osoby — każdy z dostępem może je zmieniać. */
  router.put('/projects/:id/favorite', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(IcePanelFavoritePutSchema, req.body, 'validation_error');
    res.json(setFavorite(db, req.userId, id, input.favorite));
  });

  // --- ludzie ------------------------------------------------------------------

  /** Konta, które można zaprosić — wszystkie poza pytającym. */
  router.get('/projects/:id/shareable', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    requireProject(db, req.userId, id, { owner: true });
    res.json({ items: inviteCandidates(db, req.userId) });
  });

  /** Zaproszenie, zmiana roli albo odwołanie dostępu. Tylko właściciel. */
  router.put('/projects/:id/members', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(IcePanelMemberPutSchema, req.body, 'validation_error');
    res.json(setMember(db, req.userId, id, input));
  });

  // --- model architektury ---------------------------------------------------------

  /**
   * Zapis modelu: `data` + `base_rev`. Zły numer wersji to 409 `conflict` —
   * middleware zwróci go jako zwyczajny błąd JSON, a okno po nim odświeży
   * projekt i pokaże człowiekowi wybór (nadpisać / wczytać cudzą wersję).
   */
  router.put('/projects/:id/model', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const data = parseOrThrow(IcePanelModelSchema, req.body?.data, 'validation_error');
    const baseRev = Number(req.body?.base_rev);
    if (!Number.isInteger(baseRev) || baseRev < 0) {
      throw new HttpError(400, 'validation_error', 'base_rev musi być liczbą całkowitą');
    }
    res.json(saveModel(db, req.userId, projectId, { data, base_rev: baseRev }));
  });

  router.get('/projects/:id/model/revisions', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    res.json({ items: listRevisions(db, req.userId, projectId, 'model', 0) });
  });

  router.post('/projects/:id/model/revisions/:revisionId/restore', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const revisionId = idOf(req.params.revisionId, 'wersja');
    res.json(restoreRevision(db, req.userId, projectId, revisionId, undefined, restoreBaseRev(req)));
  });

  // --- widoki -----------------------------------------------------------------------

  router.get('/projects/:id/views', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    requireProject(db, req.userId, projectId);
    res.json({ items: listViews(db, projectId) });
  });

  router.post('/projects/:id/views', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(IcePanelViewCreateSchema, req.body, 'validation_error');
    const view = req.body?.find_or_create === true
      ? findOrCreateView(db, req.userId, projectId, input)
      : createView(db, req.userId, projectId, input);
    res.status(201).json(view);
  });

  router.get('/projects/:id/views/:viewId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    res.json(getView(db, req.userId, projectId, viewId));
  });

  router.patch('/projects/:id/views/:viewId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    const input = parseOrThrow(IcePanelViewPatchSchema, req.body, 'validation_error');
    res.json(patchView(db, req.userId, projectId, viewId, input));
  });

  router.delete('/projects/:id/views/:viewId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    deleteView(db, req.userId, projectId, viewId);
    res.status(204).end();
  });

  /** Zapis układu widoku: `data` + `base_rev` (kontrakt jak przy modelu). */
  router.put('/projects/:id/views/:viewId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    const data = parseOrThrow(IcePanelViewDataSchema, req.body?.data, 'validation_error');
    const baseRev = Number(req.body?.base_rev);
    if (!Number.isInteger(baseRev) || baseRev < 0) {
      throw new HttpError(400, 'validation_error', 'base_rev musi być liczbą całkowitą');
    }
    res.json(saveView(db, req.userId, projectId, viewId, { data, base_rev: baseRev }));
  });

  router.get('/projects/:id/views/:viewId/revisions', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    res.json({ items: listRevisions(db, req.userId, projectId, 'view', viewId) });
  });

  router.post('/projects/:id/views/:viewId/revisions/:revisionId/restore', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const viewId = idOf(req.params.viewId, 'widok');
    const revisionId = idOf(req.params.revisionId, 'wersja');
    res.json(restoreRevision(db, req.userId, projectId, revisionId, undefined, restoreBaseRev(req)));
  });

  // --- synchronizacja ------------------------------------------------------------------

  /** `?since=<seq>` — wszystko, co stało się po kursorze klienta. */
  router.get('/projects/:id/changes', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const since = sinceOf(req.query.since);
    res.json(listChanges(db, req.userId, projectId, { since }));
  });

  return router;
}
