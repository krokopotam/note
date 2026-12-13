/**
 * NOTE Architect: projekty, diagramy, ludzie, wersje i log zmian.
 *
 * Te same trzy reguły co w Workspace (repos/workspaces.js), tylko dla diagramów:
 *
 * 1. **Członkostwo jest jedyną drogą dostępu.** Projekt, do którego nikt nie
 *    zaprosił, nie jest „zabroniony" — jest *nieobecny*: 404, więc API nigdy
 *    nie potwierdza, że cudzy projekt w ogóle istnieje.
 * 2. **Rola nigdy nie pochodzi z żądania.** Wychodzi stąd z wierszy
 *    (`owner_id`, `permission`) przez `domain/access.js`, więc nikt nie nada
 *    sobie `edit`, wysyłając pole w ciele.
 * 3. **Każdy zapis zostawia wiersz w logu.** Log (`architect_events`) jest tym,
 *    co przenosi zmianę do innego okna w ~2,5 s bez gniazda: okno pyta „co
 *    stało się po numerze N" i dostaje gotowe dane, a nie poszlakę.
 *
 * Diagram żyje jako JEDEN dokument JSON w `architect_diagrams.data`. Zapis
 * wymaga numeru wersji (`base_rev`), na którym osoba pracowała — gdy ktoś
 * zdążył zapisać wcześniej, odpowiedź to 409 `conflict`, a nie ciche
 * nadpisanie. Przed każdym zapisem starsza treść ląduje w `architect_revisions`
 * (ostatnie N na diagram), więc każdej wersji można przywrócić.
 */
import {
  ARCHITECT_DEFAULT_DIAGRAM_NAME,
  ARCHITECT_DEFAULT_PROJECT_NAME,
  ARCHITECT_DESCRIPTION_MAX,
  ARCHITECT_DIAGRAMS_PER_PROJECT_MAX,
  ARCHITECT_DIAGRAM_MAX_BYTES,
  ARCHITECT_EVENT_DATA_MAX_BYTES,
  ARCHITECT_EVENT_LOG_KEEP,
  ARCHITECT_MEMBERS_MAX,
  ARCHITECT_NAME_MAX,
  ARCHITECT_PERMISSIONS,
  ARCHITECT_PRESENCE_TTL_MS,
  ARCHITECT_PROJECTS_MAX,
  ARCHITECT_REVISIONS_KEEP,
} from '@note/shared';
import { roleFor } from '../domain/access.js';
import { HttpError } from '../domain/errors.js';
import { assertUserId } from '../domain/scope.js';

const nowIso = () => new Date().toISOString();

/** Pusty diagram: jedna warstwa „Domyślna", zero elementów. */
const EMPTY_DATA = { format: 1, nodes: [], edges: [], layers: [{ id: 'default', name: 'Domyślna', visible: true, locked: false }], view: { grid: true, snap: true, grid_size: 20 } };

/**
 * Projekt tak, jak widzi go pytająca osoba: jej rola, jej ulubione, liczba
 * diagramów i osób. Jedno zapytanie, tak samo jak w Workspace.
 */
const PROJECT_SELECT = `
  SELECT p.id, p.owner_id, p.name, p.description, p.archived, p.log_floor, p.created_at, p.updated_at,
         m.permission,
         (f.project_id IS NOT NULL) AS favorite,
         (SELECT COUNT(*) FROM architect_members x WHERE x.project_id = p.id) + 1 AS member_count,
         (SELECT COUNT(*) FROM architect_diagrams d WHERE d.project_id = p.id) AS diagram_count,
         (SELECT group_concat(name, ', ') FROM (
            SELECT u.username AS name FROM architect_members y
              JOIN users u ON u.id = y.user_id
             WHERE y.project_id = p.id
             ORDER BY u.username COLLATE NOCASE
         )) AS member_names
    FROM architect_projects p
    LEFT JOIN architect_members m ON m.project_id = p.id AND m.user_id = @user
    LEFT JOIN architect_favorites f ON f.project_id = p.id AND f.user_id = @user`;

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
    diagram_count: row.diagram_count,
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
  return db.prepare('SELECT * FROM architect_projects WHERE id = ?').get(projectId);
}

/**
 * Bramka, którą przechodzi każda trasa projektu.
 *
 * `edit` czego wymaga rysowanie; `owner` udostępnianie i niszczenie. Brak
 * projektu to 404 nawet wtedy, gdy człowiekowi tylko brakuje prawa —
 * powiadomienie „istnieje, ale zamknięty" byłoby przeciekiem innego rodzaju.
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
 * Nowy projekt: jeden, od razu otwarty na pierwszym (pustym) diagramie, bo
 * projekt bez diagramu to szafka bez półek. Zwraca całość, którą okno
 * potrzebuje do pracy — bez drugiego żądania.
 */
export function createProject(db, userId, { name = '', description = '' } = {}, now = nowIso()) {
  const me = assertUserId(userId);
  const count = db.prepare('SELECT COUNT(*) AS n FROM architect_projects WHERE owner_id = ?').get(me).n;
  if (count >= ARCHITECT_PROJECTS_MAX) {
    throw new HttpError(409, 'too_many_projects', `konto pomieści ${ARCHITECT_PROJECTS_MAX} projektów`);
  }

  const projectName = name.trim().slice(0, ARCHITECT_NAME_MAX) || ARCHITECT_DEFAULT_PROJECT_NAME;
  const descriptionText = description.trim().slice(0, ARCHITECT_DESCRIPTION_MAX);
  const dataJson = JSON.stringify(EMPTY_DATA);

  const id = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO architect_projects (owner_id, name, description, archived, log_floor, created_at, updated_at)
         VALUES (@owner, @name, @description, 0, 0, @created, @updated)`,
      )
      .run({ owner: me, name: projectName, description: descriptionText, created: now, updated: now });

    db.prepare(
      `INSERT INTO architect_diagrams (project_id, name, description, data, rev, created_by, updated_by, created_at, updated_at)
       VALUES (@project, @name, '', @data, 1, @user, @user, @created, @updated)`,
    ).run({ project: lastInsertRowid, name: ARCHITECT_DEFAULT_DIAGRAM_NAME, data: dataJson, user: me, created: now, updated: now });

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
    db.prepare('UPDATE architect_projects SET archived = ? WHERE id = ?').run(patch.archived ? 1 : 0, projectId);
  }
  if (patch.name !== undefined) {
    db.prepare('UPDATE architect_projects SET name = ? WHERE id = ?').run(patch.name.trim().slice(0, ARCHITECT_NAME_MAX), projectId);
  }
  if (patch.description !== undefined) {
    db.prepare('UPDATE architect_projects SET description = ? WHERE id = ?').run(patch.description.trim().slice(0, ARCHITECT_DESCRIPTION_MAX), projectId);
  }
  touchProject(db, projectId, now);

  const updated = getProject(db, userId, projectId);
  logEvent(db, { projectId, kind: 'project', actorId: userId, now, payload: { project: updated } });
  return updated;
}

/** Tylko właściciel. Wiersze zjadają kaskady (diagramy, wersje, log, członkowie). */
export function deleteProject(db, userId, projectId) {
  requireProject(db, userId, projectId, { owner: true });
  db.prepare('DELETE FROM architect_projects WHERE id = ?').run(projectId);
  // Wiersze obecności i logów znikają kaskadowo razem z projektem
  // (foreign keys są włączone), więc nic więcej do sprzątania nie ma.
}

/**
 * Duplikat projektu dla proszącego: nazwa z dopiskiem, diagramy i własne
 * kształty w kopii, BEZ członkostwa i bez ulubionych — kopia należy do nowej
 * osoby i to ona decyduje, komu ją pokaże.
 */
export function duplicateProject(db, userId, projectId, now = nowIso()) {
  const source = requireProject(db, userId, projectId);
  const me = assertUserId(userId);
  const count = db.prepare('SELECT COUNT(*) AS n FROM architect_projects WHERE owner_id = ?').get(me).n;
  if (count >= ARCHITECT_PROJECTS_MAX) {
    throw new HttpError(409, 'too_many_projects', `konto pomieści ${ARCHITECT_PROJECTS_MAX} projektów`);
  }

  const name = `${source.name} (kopia)`.slice(0, ARCHITECT_NAME_MAX);
  const newId = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO architect_projects (owner_id, name, description, archived, log_floor, created_at, updated_at)
         VALUES (@owner, @name, @description, 0, 0, @created, @updated)`,
      )
      .run({ owner: me, name, description: source.description, created: now, updated: now });

    const diagrams = db
      .prepare('SELECT name, description, data FROM architect_diagrams WHERE project_id = ? ORDER BY id')
      .all(projectId);
    const insert = db.prepare(
      `INSERT INTO architect_diagrams (project_id, name, description, data, rev, created_by, updated_by, created_at, updated_at)
       VALUES (@project, @name, @description, @data, 1, @user, @user, @created, @updated)`,
    );
    for (const diagram of diagrams) {
      insert.run({ project: lastInsertRowid, name: diagram.name, description: diagram.description, data: diagram.data, user: me, created: now, updated: now });
    }

    const shapes = listShapeRows(db, projectId);
    const insertShape = db.prepare(
      'INSERT INTO architect_shapes (project_id, shape_id, payload, updated_at) VALUES (?, ?, ?, ?)',
    );
    for (const shape of shapes) insertShape.run(lastInsertRowid, shape.shape_id, shape.payload, now);

    return lastInsertRowid;
  })();

  return projectDoc(db, me, newId);
}

/** Ulubione: ustawienie jednej osoby, więc żyje w osobnej tabeli. */
export function setFavorite(db, userId, projectId, favorite, now = nowIso()) {
  requireProject(db, userId, projectId);
  if (favorite) {
    db.prepare('INSERT OR IGNORE INTO architect_favorites (project_id, user_id) VALUES (?, ?)').run(projectId, userId);
  } else {
    db.prepare('DELETE FROM architect_favorites WHERE project_id = ? AND user_id = ?').run(projectId, userId);
  }
  touchProject(db, projectId, now);
  return getProject(db, userId, projectId);
}

/** Projekt otwarty w oknie: metadane, diagramy, ludzie, kształty, watermark. */
export function projectDoc(db, userId, projectId) {
  const project = requireProject(db, userId, projectId);
  return {
    project,
    diagrams: listDiagrams(db, projectId),
    members: listMembers(db, projectId),
    shapes: listShapes(db, projectId),
    watermark: currentWatermark(db, projectId),
  };
}

function touchProject(db, projectId, now) {
  db.prepare('UPDATE architect_projects SET updated_at = ? WHERE id = ?').run(now, projectId);
}

// --- diagramy ------------------------------------------------------------------

const DIAGRAM_SELECT = `
  SELECT d.id, d.project_id, d.name, d.description, d.rev, d.created_at, d.updated_at,
         COALESCE(u.username, '—') AS updated_by_name
    FROM architect_diagrams d
    LEFT JOIN users u ON u.id = d.updated_by`;

function diagramDto(row) {
  return {
    id: row.id,
    project_id: row.project_id,
    name: row.name,
    description: row.description,
    rev: row.rev,
    created_at: row.created_at,
    updated_at: row.updated_at,
    updated_by_name: row.updated_by_name ?? null,
  };
}

export function listDiagrams(db, projectId) {
  return db
    .prepare(`${DIAGRAM_SELECT} WHERE d.project_id = ? ORDER BY d.id ASC`)
    .all(projectId)
    .map(diagramDto);
}

/** Diagram z danymi — to, co potrzebuje edytor. */
export function getDiagram(db, userId, projectId, diagramId) {
  requireProject(db, userId, projectId, { edit: false });
  const row = db
    .prepare(`${DIAGRAM_SELECT} WHERE d.id = ? AND d.project_id = ?`)
    .get(diagramId, projectId);
  if (!row) throw new HttpError(404, 'not_found', 'diagram nie istnieje');
  const raw = db.prepare('SELECT data FROM architect_diagrams WHERE id = ?').get(diagramId);
  return { diagram: diagramDto(row), data: parseData(raw.data) };
}

/**
 * Nowy diagram w projekcie. Szablon lives we frontendzie (kod + testy), więc
 * tu liczy się tylko nazwa i opis — puste dane są jednym placeholdrem.
 */
export function createDiagram(db, userId, projectId, { name = '', description = '' } = {}, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const count = db.prepare('SELECT COUNT(*) AS n FROM architect_diagrams WHERE project_id = ?').get(projectId).n;
  if (count >= ARCHITECT_DIAGRAMS_PER_PROJECT_MAX) {
    throw new HttpError(409, 'too_many_diagrams', `projekt pomieści ${ARCHITECT_DIAGRAMS_PER_PROJECT_MAX} diagramów`);
  }

  const diagramName = name.trim().slice(0, ARCHITECT_NAME_MAX) || `${ARCHITECT_DEFAULT_DIAGRAM_NAME} ${count + 1}`;
  const dataJson = JSON.stringify(EMPTY_DATA);

  const id = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO architect_diagrams (project_id, name, description, data, rev, created_by, updated_by, created_at, updated_at)
         VALUES (@project, @name, @description, @data, 1, @user, @user, @created, @updated)`,
      )
      .run({
        project: projectId,
        name: diagramName,
        description: description.trim().slice(0, ARCHITECT_DESCRIPTION_MAX),
        data: dataJson,
        user: userId,
        created: now,
        updated: now,
      });
    touchProject(db, projectId, now);
    return lastInsertRowid;
  })();

  const detail = getDiagram(db, userId, projectId, id);
  logEvent(db, {
    projectId,
    kind: 'diagram',
    diagramId: id,
    actorId: userId,
    now,
    payload: { diagram: detail.diagram, data: detail.data, includeData: true },
  });
  return detail;
}

export function patchDiagram(db, userId, projectId, diagramId, patch, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const detail = getDiagram(db, userId, projectId, diagramId);
  if (patch.name !== undefined) {
    db.prepare('UPDATE architect_diagrams SET name = ? WHERE id = ?').run(patch.name.trim().slice(0, ARCHITECT_NAME_MAX), diagramId);
  }
  if (patch.description !== undefined) {
    db.prepare('UPDATE architect_diagrams SET description = ? WHERE id = ?').run(patch.description.trim().slice(0, ARCHITECT_DESCRIPTION_MAX), diagramId);
  }
  touchProject(db, projectId, now);

  const updated = getDiagram(db, userId, projectId, diagramId);
  logEvent(db, {
    projectId,
    kind: 'diagram',
    diagramId,
    actorId: userId,
    now,
    payload: { diagram: updated.diagram, data: updated.data, includeData: true },
  });
  return updated;
}

/** Usunięcie diagramu: wersje i obecność zjadają kaskady. */
export function deleteDiagram(db, userId, projectId, diagramId, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const detail = getDiagram(db, userId, projectId, diagramId);
  db.prepare('DELETE FROM architect_diagrams WHERE id = ?').run(diagramId);
  touchProject(db, projectId, now);
  logEvent(db, {
    projectId,
    kind: 'diagram_removed',
    diagramId,
    actorId: userId,
    now,
    payload: { diagram: detail.diagram },
  });
}

/**
 * Zapis diagramu z kontrolą wersji.
 *
 * `base_rev` to numer wersji, na której pracowała osoba. Inny niż aktualny → 409
 * `conflict`: okno musi rozwiązać konflikt jawnie ( nadpisać / wczytać cudzą
 * wersję), a nie się o niego potknąć. Przy zgodności: starsza treść do
 * `architect_revisions`, nowa do `architect_diagrams`, rev w górę, wiersz w
 * logu — w jednej transakcji, bo połowa zapisu to gorsza praca niż brak zapisu.
 */
export function saveDiagram(db, userId, projectId, diagramId, { data, base_rev: baseRev }, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const row = db
    .prepare('SELECT rev, data FROM architect_diagrams WHERE id = ? AND project_id = ?')
    .get(diagramId, projectId);
  if (!row) throw new HttpError(404, 'not_found', 'diagram nie istnieje');

  if (row.rev !== baseRev) {
    throw new HttpError(
      409,
      'conflict',
      `diagram zmienił się w międzyczasie (wersja ${row.rev} zamiast ${baseRev}) — odśwież i decyduj, czy nadpisować`,
    );
  }

  const dataJson = JSON.stringify(data);
  const size = Buffer.byteLength(dataJson, 'utf8');
  if (size > ARCHITECT_DIAGRAM_MAX_BYTES) {
    throw new HttpError(413, 'diagram_too_large', `diagram jest za duży (limit ${Math.floor(ARCHITECT_DIAGRAM_MAX_BYTES / 1000)} kB)`);
  }

  db.transaction(() => {
    db.prepare(
      'INSERT INTO architect_revisions (diagram_id, rev, data, saved_by, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(diagramId, row.rev, row.data, userId, now);

    db.prepare(
      'UPDATE architect_diagrams SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE id = ?',
    ).run(dataJson, userId, now, diagramId);

    pruneRevisions(db, diagramId);
    touchProject(db, projectId, now);
  })();

  const detail = getDiagram(db, userId, projectId, diagramId);
  logEvent(db, {
    projectId,
    kind: 'diagram',
    diagramId,
    actorId: userId,
    now,
    payload: {
      diagram: detail.diagram,
      // Duży diagram nie pojedzie w logu — okno dociągnie go samo po metadanych.
      data: size <= ARCHITECT_EVENT_DATA_MAX_BYTES ? detail.data : null,
      includeData: size <= ARCHITECT_EVENT_DATA_MAX_BYTES,
    },
  });

  return { rev: detail.diagram.rev, updated_at: detail.diagram.updated_at };
}

/** Przywrócenie wersji: kopia starej treści staje się nową wersją (edycja +). */
export function restoreRevision(db, userId, projectId, diagramId, revisionId, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  const revision = db
    .prepare('SELECT id, rev, data FROM architect_revisions WHERE id = ? AND diagram_id = ?')
    .get(revisionId, diagramId);
  if (!revision) throw new HttpError(404, 'not_found', 'wersja nie istnieje');

  const current = db
    .prepare('SELECT rev, data FROM architect_diagrams WHERE id = ? AND project_id = ?')
    .get(diagramId, projectId);
  if (!current) throw new HttpError(404, 'not_found', 'diagram nie istnieje');

  db.transaction(() => {
    db.prepare(
      'INSERT INTO architect_revisions (diagram_id, rev, data, saved_by, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(diagramId, current.rev, current.data, userId, now);
    db.prepare('UPDATE architect_diagrams SET data = ?, rev = rev + 1, updated_by = ?, updated_at = ? WHERE id = ?').run(
      revision.data,
      userId,
      now,
      diagramId,
    );
    pruneRevisions(db, diagramId);
    touchProject(db, projectId, now);
  })();

  const detail = getDiagram(db, userId, projectId, diagramId);
  logEvent(db, {
    projectId,
    kind: 'diagram',
    diagramId,
    actorId: userId,
    now,
    payload: { diagram: detail.diagram, data: detail.data, includeData: true },
  });
  return { rev: detail.diagram.rev, updated_at: detail.diagram.updated_at };
}

export function listRevisions(db, userId, projectId, diagramId) {
  requireProject(db, userId, projectId);
  return db
    .prepare(
      `SELECT r.id, r.rev, LENGTH(r.data) AS size, COALESCE(u.username, '—') AS saved_by_name, r.created_at
         FROM architect_revisions r
         LEFT JOIN users u ON u.id = r.saved_by
        WHERE r.diagram_id = ?
        ORDER BY r.rev DESC`,
    )
    .all(diagramId)
    .map((row) => ({ id: row.id, rev: row.rev, size: row.size, saved_by_name: row.saved_by_name ?? null, created_at: row.created_at }));
}

/** Ostatnie `ARCHITECT_REVISIONS_KEEP` wersji na diagram. */
function pruneRevisions(db, diagramId) {
  db.prepare(
    `DELETE FROM architect_revisions
      WHERE diagram_id = ? AND id NOT IN (
        SELECT id FROM architect_revisions WHERE diagram_id = ? ORDER BY rev DESC LIMIT ?
      )`,
  ).run(diagramId, diagramId, ARCHITECT_REVISIONS_KEEP);
}

// --- ludzie ------------------------------------------------------------------

export function listMembers(db, projectId) {
  return db
    .prepare(
      `SELECT m.user_id, u.username, m.permission
         FROM architect_members m JOIN users u ON u.id = m.user_id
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
 * `permission`, i to ten parametr, a nie inne pole, decyduje o wierszu.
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
    already.length >= ARCHITECT_MEMBERS_MAX &&
    !already.some((member) => member.user_id === targetId)
  ) {
    throw new HttpError(409, 'too_many_members', `projekt pomieści ${ARCHITECT_MEMBERS_MAX} osób`);
  }

  const kind = db.transaction(() => {
    if (permission === null) {
      db.prepare('DELETE FROM architect_members WHERE project_id = ? AND user_id = ?').run(projectId, targetId);
      touchProject(db, projectId, now);
      return 'member_removed';
    }
    if (!ARCHITECT_PERMISSIONS.includes(permission)) {
      throw new HttpError(400, 'invalid_permission', `rola: ${permission}`);
    }
    db.prepare(
      `INSERT INTO architect_members (project_id, user_id, permission, granted_by, created_at)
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

// --- własne kształty biblioteki ----------------------------------------------

function listShapeRows(db, projectId) {
  return db
    .prepare('SELECT shape_id, payload FROM architect_shapes WHERE project_id = ? ORDER BY shape_id')
    .all(projectId);
}

export function listShapes(db, projectId) {
  return listShapeRows(db, projectId)
    .map((row) => parsePayload(row.payload))
    .filter((shape) => shape !== null);
}

/**
 * Własne kształty projektu zapisywane w całości: pula ma ~200 elementów,
 * więc jedna transakcja „usuń i wstaw" jest tańsza i prostsza niż scalanie,
 * a okno i tak wysyła pełną listę po każdej zmianie.
 */
export function putShapes(db, userId, projectId, shapes, now = nowIso()) {
  requireProject(db, userId, projectId, { edit: true });
  db.transaction(() => {
    db.prepare('DELETE FROM architect_shapes WHERE project_id = ?').run(projectId);
    const insert = db.prepare(
      'INSERT INTO architect_shapes (project_id, shape_id, payload, updated_at) VALUES (?, ?, ?, ?)',
    );
    for (const shape of shapes) {
      insert.run(projectId, shape.id, JSON.stringify(shape), now);
    }
  })();
  touchProject(db, projectId, now);
  logEvent(db, { projectId, kind: 'shapes', actorId: userId, now, payload: { shapes: listShapes(db, projectId) } });
  return { items: listShapes(db, projectId) };
}

// --- log zmian ----------------------------------------------------------------

export function logEvent(db, { projectId, kind, actorId, now = nowIso(), diagramId = null, payload }) {
  const info = db
    .prepare(
      `INSERT INTO architect_events (project_id, kind, diagram_id, payload, actor_id, created_at)
       VALUES (@project, @kind, @diagram, @payload, @actor, @created)`,
    )
    .run({
      project: projectId,
      kind,
      diagram: diagramId,
      payload: JSON.stringify(payload ?? {}),
      actor: actorId,
      created: now,
    });

  pruneEventLog(db, projectId);
  return info.lastInsertRowid;
}

/**
 * Zachowaj ostatnie `ARCHITECT_EVENT_LOG_KEEP` wierszy projektu. Okno, którego
 * kursor spadł poniżej cięcia, nie zostaje w tyle po cichu: dolna granica leży
 * w `log_floor`, a `listChanges` odpowiada `reset: true` dla wszystkiego, co
 * starsze.
 */
function pruneEventLog(db, projectId) {
  const { cut } = db
    .prepare('SELECT MAX(seq) - ? AS cut FROM architect_events WHERE project_id = ?')
    .get(ARCHITECT_EVENT_LOG_KEEP, projectId);
  if (cut === null || cut <= 0) return;

  const { changes } = db
    .prepare('DELETE FROM architect_events WHERE project_id = ? AND seq <= ?')
    .run(projectId, cut);
  if (changes > 0) {
    db.prepare('UPDATE architect_projects SET log_floor = MAX(log_floor, ?) WHERE id = ?').run(cut, projectId);
  }
}

export function currentWatermark(db, projectId) {
  const row = db.prepare('SELECT MAX(seq) AS seq FROM architect_events WHERE project_id = ?').get(projectId);
  return row?.seq ?? 0;
}

/**
 * Co stało się po kursorze klienta. `since` poniżej zachowanego logu znaczy,
 * że okno ma dziurę w tym, co mu powiedziano — odpowiada `reset: true` i czyta
 * projekt od nowa. Reszta stosowana jest wiersz po wierszu, a każde zdarzenie
 * niesie gotowy payload (metadane diagramu, czasem jego dane).
 */
export function listChanges(db, userId, projectId, { since }, now = nowIso()) {
  const project = requireProject(db, userId, projectId);
  const row = projectRow(db, projectId);
  const watermark = currentWatermark(db, projectId);

  if (since === null || since < row.log_floor) {
    return { events: [], watermark, reset: true, project, presence: listPresence(db, projectId, now) };
  }

  const rows = db
    .prepare(
      `SELECT e.seq, e.kind, e.diagram_id, e.payload, e.created_at, COALESCE(u.username, '—') AS actor_name
         FROM architect_events e
         LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.project_id = @project AND e.seq > @since
        ORDER BY e.seq ASC
        LIMIT 200`,
    )
    .all({ project: projectId, since });

  return {
    events: rows.map((event) => {
      const payload = parsePayload(event.payload) ?? {};
      return {
        seq: event.seq,
        kind: event.kind,
        diagram_id: event.diagram_id,
        diagram: payload.diagram ?? null,
        data: payload.data ?? null,
        project: payload.project ?? null,
        member: payload.member ?? null,
        actor_name: event.actor_name,
        created_at: event.created_at,
      };
    }),
    watermark,
    reset: false,
    project,
    presence: listPresence(db, projectId, now),
  };
}

// --- obecność ------------------------------------------------------------------

/** Puls „jestem w tym diagramu" — z kursorem w układzie diagramu, może być null. */
export function touchPresence(db, userId, diagramId, { x = null, y = null } = {}, now = nowIso()) {
  requireProject(db, userId, projectOfDiagram(db, diagramId));
  db.prepare(
    `INSERT INTO architect_presence (diagram_id, user_id, x, y, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(diagram_id, user_id) DO UPDATE SET x = excluded.x, y = excluded.y, updated_at = excluded.updated_at`,
  ).run(diagramId, userId, x, y, now);
}

function projectOfDiagram(db, diagramId) {
  const row = db.prepare('SELECT project_id FROM architect_diagrams WHERE id = ?').get(diagramId);
  if (!row) throw new HttpError(404, 'not_found', 'diagram nie istnieje');
  return row.project_id;
}

/** Kto jest w projekcie TERAZ: puls świeższy niż TTL, z nazwą konta. */
export function listPresence(db, projectId, now = nowIso()) {
  const cutoff = new Date(new Date(now).getTime() - ARCHITECT_PRESENCE_TTL_MS).toISOString();
  return db
    .prepare(
      `SELECT p.user_id, u.username, p.diagram_id, p.x, p.y, p.updated_at
         FROM architect_presence p
         JOIN users u ON u.id = p.user_id
         JOIN architect_diagrams d ON d.id = p.diagram_id
        WHERE d.project_id = ? AND p.updated_at > ?
        ORDER BY u.username COLLATE NOCASE ASC`,
    )
    .all(projectId, cutoff)
    .map((row) => ({
      user_id: row.user_id,
      username: row.username,
      diagram_id: row.diagram_id,
      x: row.x,
      y: row.y,
      updated_at: row.updated_at,
    }));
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
    return parsed && typeof parsed === 'object' ? parsed : EMPTY_DATA;
  } catch {
    return EMPTY_DATA;
  }
}