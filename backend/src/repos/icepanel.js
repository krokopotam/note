/**
 * NOTE IcePanel: modele architektury C4, widoki, ludzie, wersje i log zmian.
 *
 * Te same trzy reguły co w NOTE Architect (repos/architect.js):
 *
 * 1. **Członkostwo jest jedyną drogą dostępu.** Projekt, do którego nikt nie
 *    zaprosił, nie jest „zabroniony" — jest *nieobecny*: 404, więc API nigdy
 *    nie potwierdza, że cudzy projekt w ogóle istnieje.
 * 2. **Rola nigdy nie pochodzi z żądania.** Wychodzi stąd z wierszy
 *    (`owner_id`, `permission`) przez `domain/access.js`.
 * 3. **Każdy zapis zostawia wiersz w logu.** Log (`icepanel_events`) przenosi
 *    zmianę do innego okna w ~2,5 s bez gniazda: okno pyta „co stało się po
 *    numerze N" i dostaje gotowe dane.
 *
 * RÓŻNICA względem Architekta — i sedno tej aplikacji: model architektury żyje
 * jako JEDEN dokument na projekt (`icepanel_model.data`: elementy, relacje,
 * hierarchia), a widoki (`icepanel_views`) przechowują wyłącznie PREZENTACJĘ
 * (fokus, poziom C4, pozycje elementów). Ten sam obiekt jest więc widoczny w
 * wielu widokach bez duplikowania, a zmiana jego właściwości jest globalna.
 *
 * Zapis modelu i widoku wymaga numeru wersji (`base_rev`) — gdy ktoś zdążył
 * zapisać wcześniej, odpowiedź to 409 `conflict`. Przed każdym zapisem starsza
 * treść ląduje w `icepanel_revisions` (ostatnie N na cel).
 */
import {
  ICEPANEL_DEFAULT_PROJECT_NAME,
  ICEPANEL_DEFAULT_VIEW_NAME,
  ICEPANEL_DESCRIPTION_MAX,
  ICEPANEL_EVENT_DATA_MAX_BYTES,
  ICEPANEL_EVENT_LOG_KEEP,
  ICEPANEL_MEMBERS_MAX,
  ICEPANEL_MODEL_MAX_BYTES,
  ICEPANEL_NAME_MAX,
  ICEPANEL_PERMISSIONS,
  ICEPANEL_PROJECTS_MAX,
  ICEPANEL_REVISIONS_KEEP,
  ICEPANEL_VIEW_MAX_BYTES,
  ICEPANEL_VIEWS_PER_PROJECT_MAX,
} from '@note/shared';
import { roleFor } from '../domain/access.js';
import { HttpError } from '../domain/errors.js';
import { assertUserId } from '../domain/scope.js';

const nowIso = () => new Date().toISOString();

/** Pusty model: zero elementów, zero relacji — tak zaczyna się każdy projekt. */
export const EMPTY_MODEL = { format: 1, elements: [], relations: [] };

/** Pusty układ widoku: brak fokusu (krajobraz), siatka włączona. */
export const EMPTY_VIEW_DATA = {
  format: 1,
  focus_id: null,
  level: 'c1',
  pinned: [],
  hidden: [],
  layout: {},
  view: { grid: true, snap: true, grid_size: 20 },
};

/**
 * Projekt tak, jak widzi go pytająca osoba: jej rola, jej ulubione, liczba
 * widoków i osób. Jedno zapytanie, tak samo jak w Workspace i Architect.
 */
const PROJECT_SELECT = `
  SELECT p.id, p.owner_id, p.name, p.description, p.archived, p.log_floor, p.created_at, p.updated_at,
         m.permission,
         (f.project_id IS NOT NULL) AS favorite,
         (SELECT COUNT(*) FROM icepanel_members x WHERE x.project_id = p.id) + 1 AS member_count,
         (SELECT COUNT(*) FROM icepanel_views d WHERE d.project_id = p.id) AS view_count,
         (SELECT group_concat(name, ', ') FROM (
            SELECT u.username AS name FROM icepanel_members y
              JOIN users u ON u.id = y.user_id
             WHERE y.project_id = p.id
             ORDER BY u.username COLLATE NOCASE
         )) AS member_names
    FROM icepanel_projects p
    LEFT JOIN icepanel_members m ON m.project_id = p.id AND m.user_id = @user
    LEFT JOIN icepanel_favorites f ON f.project_id = p.id AND f.user_id = @user`;

function shape(row, userId) {
  const role = roleFor(row.owner_id === userId, row.permission);
  if (!role) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    role,
    favorite: Boolean(row.favorite),
    archived: Boolean(row.archived),
    member_count: row.member_count,
    member_names: (row.member_names ?? '').split(', ').filter(Boolean),
    view_count: row.view_count,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// --- projekty ------------------------------------------------------------------

/**
 * Moje projekty plus wszystko udostępnione, z wyszukiwarką, filtrem i sortem.
 * Archiwum domyślnie odpada — ale nie z listy „archived", bo tam szuka się
 * wyłącznie tego, co schowano.
 */
export function listProjects(db, userId, { q = '', sort = 'updated_desc', filter = 'active' } = {}) {
  const me = assertUserId(userId);
  const needle = `%${String(q).trim().toLowerCase()}%`;

  const where = ['(p.owner_id = @user OR m.user_id IS NOT NULL)'];
  const params = { user: me, needle };
  if (filter === 'active') where.push('p.archived = 0');
  else if (filter === 'archived') where.push('p.archived = 1');
  else if (filter === 'favorites') where.push('f.project_id IS NOT NULL');
  if (String(q).trim() !== '') {
    where.push('(lower(p.name) LIKE @needle OR lower(p.description) LIKE @needle)');
  }

  const order = {
    updated_desc: 'p.updated_at DESC, p.id DESC',
    updated_asc: 'p.updated_at ASC, p.id ASC',
    created_desc: 'p.created_at DESC, p.id DESC',
    created_asc: 'p.created_at ASC, p.id ASC',
    name_asc: 'p.name COLLATE NOCASE ASC, p.id ASC',
    name_desc: 'p.name COLLATE NOCASE DESC, p.id DESC',
  }[sort];
  if (!order) throw new HttpError(400, 'invalid_sort', `sort: ${sort}`);

  const rows = db
    .prepare(`${PROJECT_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order}`)
    .all(params);

  return { items: rows.map((row) => shape(row, me)).filter((item) => item !== null) };
}

/** Jeden projekt, albo null, gdy ta osoba go nie widzi. */
export function getProject(db, userId, projectId) {
  const me = assertUserId(userId);
  const row = db.prepare(`${PROJECT_SELECT} WHERE p.id = @id`).get({ user: me, id: projectId });
  return row ? shape(row, me) : null;
}

/** Surowy wiersz — tam, gdzie potrzebny jest `log_floor` albo `owner_id`. */
export function projectRow(db, projectId) {
  return db.prepare('SELECT * FROM icepanel_projects WHERE id = ?').get(projectId);
}

/**
 * Bramka, którą przechodzi każda trasa projektu.
 *
 * `edit` czego wymaga edycja modelu; `owner` udostępnianie i niszczenie. Brak
 * projektu to 404 nawet wtedy, gdy człowiekowi tylko brakuje prawa.
 */
export function requireProject(db, userId, projectId, { edit = false, owner = false } = {}) {
  const project = getProject(db, userId, projectId);
  if (!project) throw new HttpError(404, 'not_found', 'projekt nie istnieje');
  if (owner && project.role !== 'owner') {
    throw new HttpError(403, 'not_owner', 'tylko właściciel zarządza uprawnieniami i usuwa projekt');
  }
  if (edit && project.role === 'read') {
    throw new HttpError(403, 'not_editable', 'ten projekt masz tylko do przeglądania');
  }
  return project;
}

/**
 * Nowy projekt: model (pusty) + jeden domyślny widok, bo projekt bez widoku to
 * szafka bez półek. Zwraca całość, którą okno potrzebuje do pracy.
 */
export function createProject(db, userId, { name = '', description = '' } = {}, now = nowIso()) {
  const me = assertUserId(userId);
  const count = db.prepare('SELECT COUNT(*) AS n FROM icepanel_projects WHERE owner_id = ?').get(me).n;
  if (count >= ICEPANEL_PROJECTS_MAX) {
    throw new HttpError(409, 'too_many_projects', `konto pomieści ${ICEPANEL_PROJECTS_MAX} projektów`);
  }

  const projectName = name.trim().slice(0, ICEPANEL_NAME_MAX) || ICEPANEL_DEFAULT_PROJECT_NAME;
  const descriptionText = description.trim().slice(0, ICEPANEL_DESCRIPTION_MAX);
  const modelJson = JSON.stringify(EMPTY_MODEL);

  const id = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO icepanel_projects (owner_id, name, description, archived, log_floor, created_at, updated_at)
         VALUES (@owner, @name, @description, 0, 0, @created, @updated)`,
      )
      .run({ owner: me, name: projectName, description: descriptionText, created: now, updated: now });

    db.prepare(
      'INSERT INTO icepanel_model (project_id, data, rev, updated_by, updated_at) VALUES (?, ?, 1, ?, ?)',
    ).run(lastInsertRowid, modelJson, me, now);

    db.prepare(
      `INSERT INTO icepanel_views (project_id, name, description, focus_id, level, data, rev, created_by, updated_by, created_at, updated_at)
       VALUES (@project, @name, '', NULL, 'c1', @data, 1, @user, @user, @created, @updated)`,
    ).run({
      project: lastInsertRowid,
      name: ICEPANEL_DEFAULT_VIEW_NAME,
      data: JSON.stringify(EMPTY_VIEW_DATA),
      user: me,
      created: now,
      updated: now,
    });

    return lastInsertRowid;
  })();

  return projectDoc(db, me, id);
}

/** Zmiana nazwy/opisu (edit+) albo archiwum (tylko owner). */
export function patchProject(db, userId, projectId, patch, now = nowIso()) {
  const project = requireProject(db, userId, projectId, { edit: true });
  if (patch.archived !== undefined && patch.archived !== project.archived) {
    if (project.role !== 'owner') {
      throw new HttpError(403, 'not_owner', 'archiwum i przywracanie projektu należy do właściciela');
    }
    db.prepare('UPDATE icepanel_projects SET archived = ? WHERE id = ?').run(patch.archived ? 1 : 0, projectId);
  }
  if (patch.name !== undefined) {
    db.prepare('UPDATE icepanel_projects SET name = ? WHERE id = ?').run(patch.name.trim().slice(0, ICEPANEL_NAME_MAX), projectId);
  }
  if (patch.description !== undefined) {
    db.prepare('UPDATE icepanel_projects SET description = ? WHERE id = ?').run(patch.description.trim().slice(0, ICEPANEL_DESCRIPTION_MAX), projectId);
  }
  touchProject(db, projectId, now);

  const updated = getProject(db, userId, projectId);
  logEvent(db, { projectId, kind: 'project', actorId: userId, now, payload: { project: updated } });
  return updated;
}

/** Tylko właściciel. Wiersze zjadają kaskady (model, widoki, wersje, log, członkowie). */
export function deleteProject(db, userId, projectId) {
  requireProject(db, userId, projectId, { owner: true });
  db.prepare('DELETE FROM icepanel_projects WHERE id = ?').run(projectId);
}

/**
 * Duplikat projektu dla proszącego: nazwa z dopiskiem, model i widoki w kopii,
 * BEZ członkostwa, wersji i ulubionych — kopia należy do nowej osoby.
 */
export function duplicateProject(db, userId, projectId, now = nowIso()) {
  const source = requireProject(db, userId, projectId);
  const me = assertUserId(userId);
  const count = db.prepare('SELECT COUNT(*) AS n FROM icepanel_projects WHERE owner_id = ?').get(me).n;
  if (count >= ICEPANEL_PROJECTS_MAX) {
    throw new HttpError(409, 'too_many_projects', `konto pomieści ${ICEPANEL_PROJECTS_MAX} projektów`);
  }

  const name = `${source.name} (kopia)`.slice(0, ICEPANEL_NAME_MAX);
  const newId = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO icepanel_projects (owner_id, name, description, archived, log_floor, created_at, updated_at)
         VALUES (@owner, @name, @description, 0, 0, @created, @updated)`,
      )
      .run({ owner: me, name, description: source.description, created: now, updated: now });

    const model = db.prepare('SELECT data FROM icepanel_model WHERE project_id = ?').get(projectId);
    db.prepare(
      'INSERT INTO icepanel_model (project_id, data, rev, updated_by, updated_at) VALUES (?, ?, 1, ?, ?)',
    ).run(lastInsertRowid, model?.data ?? JSON.stringify(EMPTY_MODEL), me, now);

    const views = db
      .prepare('SELECT name, description, focus_id, level, data FROM icepanel_views WHERE project_id = ? ORDER BY id')
      .all(projectId);
    const insert = db.prepare(
      `INSERT INTO icepanel_views (project_id, name, description, focus_id, level, data, rev, created_by, updated_by, created_at, updated_at)
       VALUES (@project, @name, @description, @focus, @level, @data, 1, @user, @user, @created, @updated)`,
    );
    for (const view of views) {
      insert.run({
        project: lastInsertRowid,
        name: view.name,
        description: view.description,
        focus: view.focus_id,
        level: view.level,
        data: view.data,
        user: me,
        created: now,
        updated: now,
      });
    }

    return lastInsertRowid;
  })();

  return projectDoc(db, me, newId);
}

/** Ulubione: ustawienie jednej osoby, więc żyje w osobnej tabeli. */
export function setFavorite(db, userId, projectId, favorite, now = nowIso()) {
  requireProject(db, userId, projectId);
  if (favorite) {
    db.prepare('INSERT OR IGNORE INTO icepanel_favorites (project_id, user_id) VALUES (?, ?)').run(projectId, userId);
  } else {
    db.prepare('DELETE FROM icepanel_favorites WHERE project_id = ? AND user_id = ?').run(projectId, userId);
  }
  touchProject(db, projectId, now);
  return getProject(db, userId, projectId);
}

/**
 * Projekt otwarty w oknie: metadane, widoki, ludzie, watermark i — serce tej
 * aplikacji — cały model architektury z numerem wersji.
 */
export function projectDoc(db, userId, projectId) {
  const project = requireProject(db, userId, projectId);
  const model = db.prepare('SELECT data, rev FROM icepanel_model WHERE project_id = ?').get(projectId);
  return {
    project,
    views: listViews(db, projectId),
    members: listMembers(db, projectId),
    model: { data: parseData(model?.data), rev: model?.rev ?? 1 },
    watermark: currentWatermark(db, projectId),
  };
}

function touchProject(db, projectId, now) {
  db.prepare('UPDATE icepanel_projects SET updated_at = ? WHERE id = ?').run(now, projectId);
}

// --- model architektury ---------------------------------------------------------

/**
 * Zapis modelu z kontrolą wersji — dokładnie ten sam kontrakt co zapis widoku
 * u Architekta: `base_rev` inny niż aktualny to 409 `conflict`, a przy zgodności
 * starsza treść leci do wersji, nowa do modelu, rev w górę i wiersz w logu.
 */
export function saveModel(db, userId, projectId, { data, base_rev: baseRev }, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const row = db.prepare('SELECT rev, data FROM icepanel_model WHERE project_id = ?').get(projectId);
  if (!row) throw new HttpError(404, 'not_found', 'model nie istnieje');

  if (row.rev !== baseRev) {
    throw new HttpError(
      409,
      'conflict',
      `model zmienił się w międzyczasie (wersja ${row.rev} zamiast ${baseRev}) — odśwież i decyduj, czy nadpisować`,
    );
  }

  const dataJson = JSON.stringify(data);
  const size = Buffer.byteLength(dataJson, 'utf8');
  if (size > ICEPANEL_MODEL_MAX_BYTES) {
    throw new HttpError(413, 'model_too_large', `model jest za duży (limit ${Math.floor(ICEPANEL_MODEL_MAX_BYTES / 1000)} kB)`);
  }

  db.transaction(() => {
    db.prepare(
      `INSERT INTO icepanel_revisions (project_id, target, target_id, rev, data, saved_by, created_at)
       VALUES (?, 'model', 0, ?, ?, ?, ?)`,
    ).run(projectId, row.rev, row.data, userId, now);

    db.prepare(
      'UPDATE icepanel_model SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE project_id = ?',
    ).run(dataJson, userId, now, projectId);

    pruneRevisions(db, projectId, 'model', 0);
    touchProject(db, projectId, now);
  })();

  const fresh = db.prepare('SELECT rev, updated_at FROM icepanel_model WHERE project_id = ?').get(projectId);
  logEvent(db, {
    projectId,
    kind: 'model',
    actorId: userId,
    now,
    payload: {
      // Duży model nie pojedzie w logu — okno dociągnie projekt samo po metadanych.
      model: size <= ICEPANEL_EVENT_DATA_MAX_BYTES ? data : null,
      model_rev: fresh.rev,
      includeModel: size <= ICEPANEL_EVENT_DATA_MAX_BYTES,
    },
  });

  return { rev: fresh.rev, updated_at: fresh.updated_at };
}

// --- widoki -----------------------------------------------------------------------

const VIEW_SELECT = `
  SELECT v.id, v.project_id, v.name, v.description, v.focus_id, v.level, v.rev, v.created_at, v.updated_at,
         COALESCE(u.username, '—') AS updated_by_name
    FROM icepanel_views v
    LEFT JOIN users u ON u.id = v.updated_by`;

function viewDto(row) {
  return {
    id: row.id,
    project_id: row.project_id,
    name: row.name,
    description: row.description,
    focus_id: row.focus_id,
    level: row.level,
    rev: row.rev,
    created_at: row.created_at,
    updated_at: row.updated_at,
    updated_by_name: row.updated_by_name ?? null,
  };
}

export function listViews(db, projectId) {
  return db
    .prepare(`${VIEW_SELECT} WHERE v.project_id = ? ORDER BY v.id ASC`)
    .all(projectId)
    .map(viewDto);
}

/** Widok z danymi układu — to, co potrzebuje edytor. */
export function getView(db, userId, projectId, viewId) {
  requireProject(db, userId, projectId);
  const row = db.prepare(`${VIEW_SELECT} WHERE v.id = ? AND v.project_id = ?`).get(viewId, projectId);
  if (!row) throw new HttpError(404, 'not_found', 'widok nie istnieje');
  const raw = db.prepare('SELECT data FROM icepanel_views WHERE id = ?').get(viewId);
  return { view: viewDto(row), data: parseViewData(raw.data, row) };
}

/**
 * Nowy widok: fokus i poziom to kolumny (nawigacja potrzebuje ich bez treści
 * układu), a `data` starting z lustrzanym fokusem i pustym układem.
 */
export function createView(db, userId, projectId, { name = '', description = '', focus_id: focusId = null, level = 'c1' } = {}, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const count = db.prepare('SELECT COUNT(*) AS n FROM icepanel_views WHERE project_id = ?').get(projectId).n;
  if (count >= ICEPANEL_VIEWS_PER_PROJECT_MAX) {
    throw new HttpError(409, 'too_many_views', `projekt pomieści ${ICEPANEL_VIEWS_PER_PROJECT_MAX} widoków`);
  }

  const viewName = name.trim().slice(0, ICEPANEL_NAME_MAX) || `${ICEPANEL_DEFAULT_VIEW_NAME} ${count + 1}`;
  const data = { ...EMPTY_VIEW_DATA, focus_id: focusId, level };

  const id = db.transaction(() => {
    const { lastInsertRowid } = db.prepare(
      `INSERT INTO icepanel_views (project_id, name, description, focus_id, level, data, rev, created_by, updated_by, created_at, updated_at)
       VALUES (@project, @name, @description, @focus, @level, @data, 1, @user, @user, @created, @updated)`,
    ).run({
      project: projectId,
      name: viewName,
      description: description.trim().slice(0, ICEPANEL_DESCRIPTION_MAX),
      focus: focusId,
      level,
      data: JSON.stringify(data),
      user: userId,
      created: now,
      updated: now,
    });
    touchProject(db, projectId, now);
    return lastInsertRowid;
  })();

  const detail = getView(db, userId, projectId, id);
  logEvent(db, {
    projectId,
    kind: 'view',
    viewId: id,
    actorId: userId,
    now,
    payload: { view: detail.view, data: detail.data, includeData: true },
  });
  return detail;
}

/**
 * Navigation find-or-create. The check and insert run synchronously in the
 * single Node process, so two navigation requests cannot both create a view.
 * Explicit view creation keeps its old, non-idempotent behavior.
 */
export function findOrCreateView(db, userId, projectId, input, now = nowIso()) {
  const project = requireProject(db, userId, projectId);
  const focusId = input.focus_id ?? null;
  const existing = db
    .prepare(
      `SELECT id FROM icepanel_views
        WHERE project_id = ? AND level = ? AND focus_id IS ?
        LIMIT 1`,
    )
    .get(projectId, input.level, focusId);
  if (existing) return getView(db, userId, projectId, existing.id);
  if (project.role === 'read') {
    throw new HttpError(403, 'not_editable', 'nie można utworzyć widoku w trybie tylko do odczytu');
  }
  return createView(db, userId, projectId, input, now);
}

export function patchView(db, userId, projectId, viewId, patch, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const detail = getView(db, userId, projectId, viewId);
  if (patch.name !== undefined) {
    db.prepare('UPDATE icepanel_views SET name = ? WHERE id = ?').run(patch.name.trim().slice(0, ICEPANEL_NAME_MAX), viewId);
  }
  if (patch.description !== undefined) {
    db.prepare('UPDATE icepanel_views SET description = ? WHERE id = ?').run(patch.description.trim().slice(0, ICEPANEL_DESCRIPTION_MAX), viewId);
  }
  if (patch.focus_id !== undefined || patch.level !== undefined) {
    const focus = patch.focus_id !== undefined ? patch.focus_id : detail.view.focus_id;
    const level = patch.level !== undefined ? patch.level : detail.view.level;
    db.prepare('UPDATE icepanel_views SET focus_id = ?, level = ? WHERE id = ?').run(focus, level, viewId);
    // Kolumny i dokument układu zostają zgodne: fokus/level w data to lustro.
    const data = { ...parseViewData(detailData(db, viewId), detail.view), focus_id: focus, level };
    db.prepare('UPDATE icepanel_views SET data = ? WHERE id = ?').run(JSON.stringify(data), viewId);
  }
  touchProject(db, projectId, now);

  const updated = getView(db, userId, projectId, viewId);
  logEvent(db, {
    projectId,
    kind: 'view',
    viewId,
    actorId: userId,
    now,
    payload: { view: updated.view, data: updated.data, includeData: true },
  });
  return updated;
}

/** Usunięcie widoku: wersje zjadają kaskady. */
export function deleteView(db, userId, projectId, viewId, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const detail = getView(db, userId, projectId, viewId);
  db.prepare('DELETE FROM icepanel_views WHERE id = ?').run(viewId);
  touchProject(db, projectId, now);
  logEvent(db, {
    projectId,
    kind: 'view_removed',
    viewId,
    actorId: userId,
    now,
    payload: { view: detail.view },
  });
}

function detailData(db, viewId) {
  return db.prepare('SELECT data FROM icepanel_views WHERE id = ?').get(viewId)?.data ?? '{}';
}

/**
 * Zapis układu widoku z kontrolą wersji (kontrakt jak `saveModel`).
 */
export function saveView(db, userId, projectId, viewId, { data, base_rev: baseRev }, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const row = db
    .prepare('SELECT rev, data FROM icepanel_views WHERE id = ? AND project_id = ?')
    .get(viewId, projectId);
  if (!row) throw new HttpError(404, 'not_found', 'widok nie istnieje');

  if (row.rev !== baseRev) {
    throw new HttpError(
      409,
      'conflict',
      `widok zmienił się w międzyczasie (wersja ${row.rev} zamiast ${baseRev}) — odśwież i decyduj, czy nadpisować`,
    );
  }

  const dataJson = JSON.stringify(data);
  const size = Buffer.byteLength(dataJson, 'utf8');
  if (size > ICEPANEL_VIEW_MAX_BYTES) {
    throw new HttpError(413, 'view_too_large', `widok jest za duży (limit ${Math.floor(ICEPANEL_VIEW_MAX_BYTES / 1000)} kB)`);
  }

  db.transaction(() => {
    db.prepare(
      `INSERT INTO icepanel_revisions (project_id, target, target_id, rev, data, saved_by, created_at)
       VALUES (?, 'view', ?, ?, ?, ?, ?)`,
    ).run(projectId, viewId, row.rev, row.data, userId, now);

    db.prepare(
      'UPDATE icepanel_views SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE id = ?',
    ).run(dataJson, userId, now, viewId);

    pruneRevisions(db, projectId, 'view', viewId);
    touchProject(db, projectId, now);
  })();

  const detail = getView(db, userId, projectId, viewId);
  logEvent(db, {
    projectId,
    kind: 'view',
    viewId,
    actorId: userId,
    now,
    payload: {
      view: detail.view,
      data: size <= ICEPANEL_EVENT_DATA_MAX_BYTES ? detail.data : null,
      includeData: size <= ICEPANEL_EVENT_DATA_MAX_BYTES,
    },
  });

  return { rev: detail.view.rev, updated_at: detail.view.updated_at };
}

// --- wersje ------------------------------------------------------------------------

export function listRevisions(db, userId, projectId, target, targetId = 0) {
  requireProject(db, userId, projectId);
  return db
    .prepare(
      `SELECT r.id, r.rev, LENGTH(r.data) AS size, COALESCE(u.username, '—') AS saved_by_name, r.created_at
         FROM icepanel_revisions r
         LEFT JOIN users u ON u.id = r.saved_by
        WHERE r.project_id = ? AND r.target = ? AND r.target_id = ?
        ORDER BY r.rev DESC`,
    )
    .all(projectId, target, targetId)
    .map((row) => ({ id: row.id, rev: row.rev, size: row.size, saved_by_name: row.saved_by_name ?? null, created_at: row.created_at }));
}

/**
 * Przywrócenie wersji: kopia starej treści staje się nową wersją (edycja +).
 * Dla modelu i dla widoku ten sam kod — różni je wyłącznie `target`.
 */
export function restoreRevision(db, userId, projectId, revisionId, now = nowIso(), baseRev = null) {
  requireProject(db, userId, projectId, { edit: true });
  const revision = db
    .prepare('SELECT id, target, target_id, rev, data FROM icepanel_revisions WHERE id = ? AND project_id = ?')
    .get(revisionId, projectId);
  if (!revision) throw new HttpError(404, 'not_found', 'wersja nie istnieje');

  const assertBaseRev = (currentRev) => {
    // Older API clients may omit base_rev. The current frontend always sends
    // it, which makes restore obey the same optimistic-locking rule as save.
    if (baseRev !== null && baseRev !== undefined && currentRev !== baseRev) {
      throw new HttpError(
        409,
        'conflict',
        `dokument zmienił się w międzyczasie (wersja ${currentRev} zamiast ${baseRev})`,
      );
    }
  };

  if (revision.target === 'model') {
    const current = db.prepare('SELECT rev, data FROM icepanel_model WHERE project_id = ?').get(projectId);
    if (!current) throw new HttpError(404, 'not_found', 'model nie istnieje');
    assertBaseRev(current.rev);
    db.transaction(() => {
      db.prepare(
        `INSERT INTO icepanel_revisions (project_id, target, target_id, rev, data, saved_by, created_at)
         VALUES (?, 'model', 0, ?, ?, ?, ?)`,
      ).run(projectId, current.rev, current.data, userId, now);
      db.prepare('UPDATE icepanel_model SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE project_id = ?').run(
        revision.data,
        userId,
        now,
        projectId,
      );
      pruneRevisions(db, projectId, 'model', 0);
      touchProject(db, projectId, now);
    })();
    const fresh = db.prepare('SELECT rev, updated_at FROM icepanel_model WHERE project_id = ?').get(projectId);
    logEvent(db, {
      projectId,
      kind: 'model',
      actorId: userId,
      now,
      payload: { model: parseData(revision.data), model_rev: fresh.rev, includeModel: true },
    });
    return { rev: fresh.rev, updated_at: fresh.updated_at };
  }

  const viewRow = db
    .prepare('SELECT rev, data FROM icepanel_views WHERE id = ? AND project_id = ?')
    .get(revision.target_id, projectId);
  if (!viewRow) throw new HttpError(404, 'not_found', 'widok nie istnieje');
  assertBaseRev(viewRow.rev);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO icepanel_revisions (project_id, target, target_id, rev, data, saved_by, created_at)
       VALUES (?, 'view', ?, ?, ?, ?, ?)`,
    ).run(projectId, revision.target_id, viewRow.rev, viewRow.data, userId, now);
    db.prepare('UPDATE icepanel_views SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE id = ?').run(
      revision.data,
      userId,
        now,
      revision.target_id,
    );
    pruneRevisions(db, projectId, 'view', revision.target_id);
    touchProject(db, projectId, now);
  })();
  const detail = getView(db, userId, projectId, revision.target_id);
  logEvent(db, {
    projectId,
    kind: 'view',
    viewId: revision.target_id,
    actorId: userId,
    now,
    payload: { view: detail.view, data: detail.data, includeData: true },
  });
  return { rev: detail.view.rev, updated_at: detail.view.updated_at };
}

/** Ostatnie `ICEPANEL_REVISIONS_KEEP` wersji na cel (model = jeden cel na projekt). */
function pruneRevisions(db, projectId, target, targetId) {
  db.prepare(
    `DELETE FROM icepanel_revisions
      WHERE project_id = ? AND target = ? AND target_id = ? AND id NOT IN (
        SELECT id FROM icepanel_revisions WHERE project_id = ? AND target = ? AND target_id = ? ORDER BY rev DESC LIMIT ?
      )`,
  ).run(projectId, target, targetId, projectId, target, targetId, ICEPANEL_REVISIONS_KEEP);
}

// --- ludzie ---------------------------------------------------------------------------

export function listMembers(db, projectId) {
  return db
    .prepare(
      `SELECT m.user_id, u.username, m.permission
         FROM icepanel_members m JOIN users u ON u.id = m.user_id
        WHERE m.project_id = ?
        ORDER BY u.username COLLATE NOCASE ASC`,
    )
    .all(projectId);
}

/** Konta, które można zaprosić — wszystkie poza pytającym. */
export function inviteCandidates(db, userId) {
  return db
    .prepare('SELECT id, username FROM users WHERE id <> ? ORDER BY username COLLATE NOCASE ASC')
    .all(assertUserId(userId));
}

/**
 * Zaproszenie, zmiana roli (`read`/`edit`) albo odwołanie dostępu (`null`).
 * Tylko właściciel; rola nigdy nie pochodzi z ciała żądania poza tym jawnym
 * `permission`.
 */
export function setMember(db, userId, projectId, { user_id: targetId, permission }, now = nowIso()) {
  const project = requireProject(db, userId, projectId, { owner: true });
  if (targetId === userId) {
    throw new HttpError(400, 'self_invite', 'własny projekt masz zawsze w pełni');
  }
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)) {
    throw new HttpError(404, 'not_found', `konto ${targetId} nie istnieje`);
  }

  const already = listMembers(db, projectId);
  if (
    permission !== null &&
    already.length >= ICEPANEL_MEMBERS_MAX &&
    !already.some((member) => member.user_id === targetId)
  ) {
    throw new HttpError(409, 'too_many_members', `projekt pomieści ${ICEPANEL_MEMBERS_MAX} osób`);
  }

  const kind = db.transaction(() => {
    if (permission === null) {
      db.prepare('DELETE FROM icepanel_members WHERE project_id = ? AND user_id = ?').run(projectId, targetId);
      touchProject(db, projectId, now);
      return 'member_removed';
    }
    if (!ICEPANEL_PERMISSIONS.includes(permission)) {
      throw new HttpError(400, 'invalid_permission', `rola: ${permission}`);
    }
    db.prepare(
      `INSERT INTO icepanel_members (project_id, user_id, permission, granted_by, created_at)
       VALUES (@project, @user, @permission, @granted, @created)
       ON CONFLICT(project_id, user_id) DO UPDATE SET permission = excluded.permission`,
    ).run({ project: projectId, user: targetId, permission, granted: userId, created: now });
    touchProject(db, projectId, now);
    return 'member';
  })();

  const member = permission === null ? null : { user_id: targetId, username: usernameOf(db, targetId), permission };
  logEvent(db, {
    projectId,
    kind,
    actorId: userId,
    now,
    payload: kind === 'member' ? { member } : { member: { user_id: targetId, username: usernameOf(db, targetId), permission: null } },
  });

  return { project: getProject(db, userId, projectId), members: listMembers(db, projectId) };
}

function usernameOf(db, userId) {
  return db.prepare('SELECT username FROM users WHERE id = ?').get(userId)?.username ?? '—';
}

// --- log zmian ------------------------------------------------------------------------

export function logEvent(db, { projectId, kind, actorId, now = nowIso(), viewId = null, payload }) {
  const info = db
    .prepare(
      `INSERT INTO icepanel_events (project_id, kind, view_id, payload, actor_id, created_at)
       VALUES (@project, @kind, @view, @payload, @actor, @created)`,
    )
    .run({
      project: projectId,
      kind,
      view: viewId,
      payload: JSON.stringify(payload ?? {}),
      actor: actorId,
      created: now,
    });

  pruneEventLog(db, projectId);
  return info.lastInsertRowid;
}

/**
 * Zachowaj ostatnie `ICEPANEL_EVENT_LOG_KEEP` wierszy projektu. Okno, którego
 * kursor spadł poniżej cięcia, dostaje `reset: true` i czyta projekt od nowa.
 */
function pruneEventLog(db, projectId) {
  const { cut } = db
    .prepare('SELECT MAX(seq) - ? AS cut FROM icepanel_events WHERE project_id = ?')
    .get(ICEPANEL_EVENT_LOG_KEEP, projectId);
  if (cut === null || cut <= 0) return;

  const { changes } = db
    .prepare('DELETE FROM icepanel_events WHERE project_id = ? AND seq <= ?')
    .run(projectId, cut);
  if (changes > 0) {
    db.prepare('UPDATE icepanel_projects SET log_floor = MAX(log_floor, ?) WHERE id = ?').run(cut, projectId);
  }
}

export function currentWatermark(db, projectId) {
  const row = db.prepare('SELECT MAX(seq) AS seq FROM icepanel_events WHERE project_id = ?').get(projectId);
  return row?.seq ?? 0;
}

/**
 * Co stało się po kursorze klienta. `since` poniżej zachowanego logu znaczy,
 * że okno ma dziurę w tym, co mu powiedziano — odpowiada `reset: true`.
 */
export function listChanges(db, userId, projectId, { since }) {
  const project = requireProject(db, userId, projectId);
  const row = projectRow(db, projectId);
  const watermark = currentWatermark(db, projectId);

  if (since === null || since < row.log_floor) {
    return { events: [], watermark, reset: true, project };
  }

  const rows = db
    .prepare(
      `SELECT e.seq, e.kind, e.view_id, e.payload, e.created_at, COALESCE(u.username, '—') AS actor_name
         FROM icepanel_events e
         LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.project_id = @project AND e.seq > @since
        ORDER BY e.seq ASC
        LIMIT 200`,
    )
    .all({ project: projectId, since });

  // The cursor must advance only through rows actually returned. Using the
  // current MAX(seq) here skips everything after the 200-row page (and any
  // event inserted while the query was in flight).
  const nextWatermark = rows.length > 0 ? rows[rows.length - 1].seq : watermark;

  return {
    events: rows.map((event) => {
      const payload = parsePayload(event.payload) ?? {};
      return {
        seq: event.seq,
        kind: event.kind,
        view_id: event.view_id,
        model: payload.model ?? null,
        model_rev: payload.model_rev ?? null,
        view: payload.view ?? null,
        data: payload.data ?? null,
        project: payload.project ?? null,
        member: payload.member ?? null,
        actor_name: event.actor_name,
        created_at: event.created_at,
      };
    }),
    watermark: nextWatermark,
    reset: false,
    project,
  };
}

/** Wiersz, którego nie da się odczytać, to bug, nie powód do rwania oknu: pomijamy. */
function parsePayload(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseData(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : EMPTY_MODEL;
  } catch {
    return EMPTY_MODEL;
  }
}

function parseViewData(text, row) {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') throw new Error('pusty');
    // Kolumna wygrywa z dokumentem: fokus/level w data to tylko lustro.
    return { ...EMPTY_VIEW_DATA, ...parsed, focus_id: row.focus_id, level: row.level };
  } catch {
    return { ...EMPTY_VIEW_DATA, focus_id: row?.focus_id ?? null, level: row?.level ?? 'c1' };
  }
}
