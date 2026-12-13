/**
 * NOTE Architect API: projekty, diagramy, udostępnianie, wersje, synchronizacja.
 *
 * Każda trasa przechodzi przez `requireProject` z repo — rola (owner/edit/read)
 * wychodzi z bazy, nie z żądania, a projekt bez członkostwa jest nieobecny
 * (404), więc API nie potwierdza istnienia cudzych projektów. Walidacja ciał
 * to te same schematy co w `@note/shared`, z których frontend wywiera typy.
 */
import { Router } from 'express';
import {
  ArchitectDiagramCreateSchema,
  ArchitectDiagramPatchSchema,
  ArchitectDiagramSaveSchema,
  ArchitectFavoritePutSchema,
  ArchitectMemberPutSchema,
  ArchitectProjectCreateSchema,
  ArchitectProjectPatchSchema,
  ArchitectShapesPutSchema,
  parseOrThrow,
} from '@note/shared';
import { HttpError } from '../../domain/errors.js';
import {
  createDiagram,
  createProject,
  deleteDiagram,
  deleteProject,
  duplicateProject,
  getDiagram,
  inviteCandidates,
  listChanges,
  listDiagrams,
  listProjects,
  listRevisions,
  listShapes,
  patchDiagram,
  patchProject,
  projectDoc,
  putShapes,
  requireProject,
  restoreRevision,
  saveDiagram,
  setFavorite,
  setMember,
  touchPresence,
} from '../../repos/architect.js';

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
export function architectRouter(db) {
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

  /** Nowy projekt, od razu z pierwszym (pustym) diagramem — okno otwiera gotowe. */
  router.post('/projects', (req, res) => {
    const input = parseOrThrow(ArchitectProjectCreateSchema, req.body, 'validation_error');
    res.status(201).json(createProject(db, req.userId, input));
  });

  router.get('/projects/:id', (req, res) => {
    res.json(projectDoc(db, req.userId, idOf(req.params.id, 'projekt')));
  });

  router.patch('/projects/:id', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(ArchitectProjectPatchSchema, req.body, 'validation_error');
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
    const input = parseOrThrow(ArchitectFavoritePutSchema, req.body, 'validation_error');
    res.json(setFavorite(db, req.userId, id, input.favorite));
  });

  // --- ludzie ------------------------------------------------------------------

  /** Konta, które można zaprosić — wszystkie poza pytającym. */
  router.get('/projects/:id/shareable', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    requireProject(db, req.userId, id);
    res.json({ items: inviteCandidates(db, req.userId) });
  });

  /** Zaproszenie, zmiana roli albo odwołanie dostępu. Tylko właściciel. */
  router.put('/projects/:id/members', (req, res) => {
    const id = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(ArchitectMemberPutSchema, req.body, 'validation_error');
    res.json(setMember(db, req.userId, id, input));
  });

  // --- diagramy -----------------------------------------------------------------

  router.get('/projects/:id/diagrams', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    requireProject(db, req.userId, projectId);
    res.json({ items: listDiagrams(db, projectId) });
  });

  router.post('/projects/:id/diagrams', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(ArchitectDiagramCreateSchema, req.body, 'validation_error');
    res.status(201).json(createDiagram(db, req.userId, projectId, input));
  });

  router.get('/projects/:id/diagrams/:diagramId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    res.json(getDiagram(db, req.userId, projectId, diagramId));
  });

  router.patch('/projects/:id/diagrams/:diagramId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    const input = parseOrThrow(ArchitectDiagramPatchSchema, req.body, 'validation_error');
    res.json(patchDiagram(db, req.userId, projectId, diagramId, input));
  });

  router.delete('/projects/:id/diagrams/:diagramId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    deleteDiagram(db, req.userId, projectId, diagramId);
    res.status(204).end();
  });

  /**
   * Zapis diagramu: `data` + `base_rev`. Zły numer wersji to 409 `conflict` —
   * middleware zwróci go jako zwyczajny błąd JSON, a okno po nim odświeża
   * diagram i pokaże człowiekowi wybór (nadpisać / wczytać cudzą wersję).
   */
  router.put('/projects/:id/diagrams/:diagramId', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    const input = parseOrThrow(ArchitectDiagramSaveSchema, req.body, 'validation_error');
    res.json(saveDiagram(db, req.userId, projectId, diagramId, input));
  });

  // --- wersje -------------------------------------------------------------------

  router.get('/projects/:id/diagrams/:diagramId/revisions', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    res.json({ items: listRevisions(db, req.userId, projectId, diagramId) });
  });

  /** Przywrócenie wersji = nowy zapis starą treścią; nic nie ginie po drodze. */
  router.post('/projects/:id/diagrams/:diagramId/revisions/:revisionId/restore', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    const revisionId = idOf(req.params.revisionId, 'wersja');
    res.json(restoreRevision(db, req.userId, projectId, diagramId, revisionId));
  });

  // --- synchronizacja i obecność ---------------------------------------------------

  /** `?since=<seq>` — wszystko, co stało się po kursorze klienta. */
  router.get('/projects/:id/changes', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const since = sinceOf(req.query.since);
    res.json(listChanges(db, req.userId, projectId, { since }));
  });

  /** Puls obecności z kursorem w układzie diagramu; 204, bo odpowiedzi nie ma. */
  router.put('/projects/:id/diagrams/:diagramId/presence', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const diagramId = idOf(req.params.diagramId, 'diagram');
    requireProject(db, req.userId, projectId);
    const body = req.body ?? {};
    const x = body.x === null || body.x === undefined ? null : Number(body.x);
    const y = body.y === null || body.y === undefined ? null : Number(body.y);
    if ((x !== null && !Number.isFinite(x)) || (y !== null && !Number.isFinite(y))) {
      throw new HttpError(400, 'invalid_cursor', 'kursor musi być liczbą albo null');
    }
    touchPresence(db, req.userId, diagramId, { x, y });
    res.status(204).end();
  });

  // --- własna biblioteka kształtów ----------------------------------------------

  router.get('/projects/:id/shapes', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    requireProject(db, req.userId, projectId);
    res.json({ items: listShapes(db, projectId) });
  });

  router.put('/projects/:id/shapes', (req, res) => {
    const projectId = idOf(req.params.id, 'projekt');
    const input = parseOrThrow(ArchitectShapesPutSchema, req.body, 'validation_error');
    res.json(putShapes(db, req.userId, projectId, input.shapes));
  });

  return router;
}