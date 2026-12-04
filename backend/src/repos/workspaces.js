/**
 * Workspaces: the documents, the people in them, and the log of what changed.
 *
 * Three rules, all of them already in force elsewhere in this API:
 *
 * 1. **Membership is the only way in.** A document somebody else forgot to share
 *    is not forbidden, it is *absent* — 404, so the API never confirms that a
 *    stranger's document exists.
 * 2. **A role is never taken from the request.** It is derived here from the row
 *    (`owner_id`, `permission`), so nobody grants themselves `edit` by sending a
 *    field. `domain/access.js` decides what each role means.
 * 3. **Every write leaves a line in the log.** That log is how a change reaches
 *    another window in about two seconds without a single socket: the other
 *    window asks "what happened after sequence N" and gets the finished block,
 *    not a hint that something might have changed.
 *
 * Inviting somebody also opens (or grows) the conversation that belongs to the
 * document — the chat is a plain group from the chat app, so nothing here has to
 * invent messages, unread counters or pictures a second time.
 */
import { WORKSPACE_DEFAULT_TITLE, WORKSPACE_MEMBERS_MAX, WORKSPACE_EVENT_LOG_KEEP } from '@note/shared';
import { roleFor } from '../domain/access.js';
import { HttpError } from '../domain/errors.js';
import { assertUserId } from '../domain/scope.js';
import { addToGroup, createGroup } from './chat.js';
import { imagesOfWorkspace } from './workspaceImages.js';

const nowIso = () => new Date().toISOString();

/** One document as the asking person sees them, in a single query. */
const WORKSPACE_SELECT = `
  SELECT w.id, w.title, w.owner_id, w.conversation_id, w.log_floor, w.created_at, w.updated_at,
         m.permission,
         (SELECT COUNT(*) FROM workspace_members x WHERE x.workspace_id = w.id) + 1 AS member_count,
         (SELECT group_concat(name, ', ') FROM (
            SELECT u.username AS name FROM workspace_members y
              JOIN users u ON u.id = y.user_id
             WHERE y.workspace_id = w.id
             ORDER BY u.username COLLATE NOCASE
         )) AS member_names
    FROM workspaces w
    LEFT JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = @user`;

function shape(row, userId) {
  const role = roleFor(row.owner_id === userId, row.permission);
  if (!role) return null;
  return {
    id: row.id,
    title: row.title,
    role,
    member_count: row.member_count,
    member_names: (row.member_names ?? '').split(', ').filter(Boolean),
    conversation_id: row.conversation_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Documents of mine plus everything shared in, newest change first. */
export function listWorkspaces(db, userId) {
  const me = assertUserId(userId);
  const rows = db
    .prepare(
      `${WORKSPACE_SELECT}
        WHERE w.owner_id = @user OR m.user_id IS NOT NULL
        ORDER BY w.updated_at DESC, w.id DESC`,
    )
    .all({ user: me });

  return { items: rows.map((row) => shape(row, me)).filter((item) => item !== null) };
}

/** One document, or null when this person may not see it. */
export function getWorkspace(db, userId, workspaceId) {
  const me = assertUserId(userId);
  const row = db.prepare(`${WORKSPACE_SELECT} WHERE w.id = @id`).get({ user: me, id: workspaceId });
  return row ? shape(row, me) : null;
}

/** The raw row, for the few places that need `log_floor` or `owner_id`. */
export function workspaceRow(db, workspaceId) {
  return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(workspaceId);
}

/**
 * The gate every workspace route walks through.
 *
 * `edit` is what typing needs; `owner` is what sharing and destroying need. A
 * missing document is 404 even when the caller merely lacks a right — telling
 * them it exists but is closed would be a leak of a different kind.
 *
 * @returns {object} the workspace DTO, so the route can answer with it
 */
export function requireWorkspace(db, userId, workspaceId, { edit = false, owner = false } = {}) {
  const workspace = getWorkspace(db, userId, workspaceId);
  if (!workspace) throw new HttpError(404, 'not_found', 'dokument nie istnieje');
  if (owner && workspace.role !== 'owner') {
    throw new HttpError(403, 'not_owner', 'tylko właściciel zmienia udostępnianie i nazwę');
  }
  if (edit && workspace.role === 'read') {
    throw new HttpError(403, 'not_editable', 'ten dokument masz tylko do czytania');
  }
  return workspace;
}

/** A document is a document only with a page in it: one empty paragraph. */
export function createWorkspace(db, userId, { title = '', now = nowIso() } = {}) {
  const me = assertUserId(userId);
  const name = title.trim() || WORKSPACE_DEFAULT_TITLE;

  const id = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO workspaces (owner_id, title, conversation_id, log_floor, created_at, updated_at)
         VALUES (@owner, @title, NULL, 0, @created, @updated)`,
      )
      .run({ owner: me, title: name, created: now, updated: now });

    db.prepare(
      `INSERT INTO workspace_blocks
         (workspace_id, kind, html, style, align, attachment_id, position, version, updated_by, created_at, updated_at)
       VALUES (@workspace, 'text', '', 'p', 'left', NULL, 1, 1, @owner, @created, @updated)`,
    ).run({ workspace: lastInsertRowid, owner: me, created: now, updated: now });

    return lastInsertRowid;
  })();

  return getWorkspace(db, me, id);
}

/**
 * Owner only. The conversation carries the same name as the document, because
 * that is the name people look for in the Czaty window.
 */
export function renameWorkspace(db, userId, workspaceId, title, now = nowIso()) {
  const workspace = requireWorkspace(db, userId, workspaceId, { owner: true });

  db.transaction(() => {
    db.prepare('UPDATE workspaces SET title = @title, updated_at = @updated WHERE id = @id').run({
      id: workspaceId,
      title: title.trim(),
      updated: now,
    });
    if (workspace.conversation_id !== null) {
      db.prepare('UPDATE conversations SET title = @title WHERE id = @id').run({
        id: workspace.conversation_id,
        title: title.trim(),
      });
    }
  })();

  const updated = getWorkspace(db, userId, workspaceId);
  logEvent(db, { workspaceId, kind: 'title', actorId: userId, now, workspace: updated });
  return updated;
}

/**
 * Documents owned by an account, asked BEFORE it is deleted: the rows go with the
 * account, and the CLI needs to know which folders on disk to sweep after it.
 */
export function ownedWorkspaceIds(db, userId) {
  return db
    .prepare('SELECT id FROM workspaces WHERE owner_id = ?')
    .all(assertUserId(userId))
    .map((row) => row.id);
}

/**
 * Owner only. Returns the picture rows: the route deletes the bytes, and a
 * repository has no business knowing that a filesystem exists.
 */
export function deleteWorkspace(db, userId, workspaceId) {
  requireWorkspace(db, userId, workspaceId, { owner: true });
  const images = imagesOfWorkspace(db, workspaceId);
  db.prepare('DELETE FROM workspaces WHERE id = ?').run(workspaceId);
  return images;
}

// --- ludzie ------------------------------------------------------------------

/** Who is invited (the owner is never a member of their own document). */
export function listMembers(db, workspaceId) {
  return db
    .prepare(
      `SELECT m.user_id, u.username, m.permission
         FROM workspace_members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ?
        ORDER BY u.username COLLATE NOCASE ASC`,
    )
    .all(workspaceId);
}

/** Accounts that could be invited — everybody but the asking person. */
export function inviteCandidates(db, userId) {
  return db
    .prepare('SELECT id, username FROM users WHERE id <> ? ORDER BY username COLLATE NOCASE ASC')
    .all(assertUserId(userId));
}

/**
 * Invite, re-grant or revoke.
 *
 * The first invitation opens the conversation this document talks in; the next
 * ones add people to it. Revoking takes them out of that conversation as well —
 * a person who no longer sees the document has no business reading what is said
 * about it.
 */
export function setMember(db, userId, workspaceId, { user_id: targetId, permission }, now = nowIso()) {
  const workspace = requireWorkspace(db, userId, workspaceId, { owner: true });
  if (targetId === userId) {
    throw new HttpError(400, 'self_invite', 'własny dokument masz zawsze pełny dostęp');
  }
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)) {
    throw new HttpError(404, 'not_found', `konto ${targetId} nie istnieje`);
  }

  const already = listMembers(db, workspaceId);
  if (permission !== null && already.length >= WORKSPACE_MEMBERS_MAX && !already.some((m) => m.user_id === targetId)) {
    throw new HttpError(409, 'too_many_members', `dokument pomieści ${WORKSPACE_MEMBERS_MAX} osób`);
  }

  const kind = db.transaction(() => {
    if (permission === null) {
      db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').run(
        workspaceId,
        targetId,
      );
      if (workspace.conversation_id !== null) {
        db.prepare(
          'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
        ).run(workspace.conversation_id, targetId);
      }
      touchWorkspace(db, workspaceId, now);
      return 'member_removed';
    }

    db.prepare(
      `INSERT INTO workspace_members (workspace_id, user_id, permission, granted_by, created_at)
       VALUES (@workspace, @user, @permission, @granted, @created)
       ON CONFLICT(workspace_id, user_id) DO UPDATE SET permission = excluded.permission`,
    ).run({ workspace: workspaceId, user: targetId, permission, granted: userId, created: now });

    const conversationId = ensureConversation(db, userId, workspace, targetId, now);
    db.prepare('UPDATE workspaces SET conversation_id = ? WHERE id = ?').run(conversationId, workspaceId);

    touchWorkspace(db, workspaceId, now);
    return 'member';
  })();

  const updated = getWorkspace(db, userId, workspaceId);
  logEvent(db, { workspaceId, kind, actorId: userId, now, workspace: updated });

  return { workspace: updated, members: listMembers(db, workspaceId) };
}

/** Any write moves the document to the top of the list. */
export function touchWorkspace(db, workspaceId, now) {
  db.prepare('UPDATE workspaces SET updated_at = ? WHERE id = ?').run(now, workspaceId);
}

/**
 * The conversation of this document, created when it is first needed.
 *
 * A group, never a 1:1 thread: the document may grow to more people later, and a
 * pair thread cannot grow (its `pair_key` would start lying about it).
 */
function ensureConversation(db, userId, workspace, targetId, now) {
  if (workspace.conversation_id !== null) {
    const added = addToGroup(db, userId, workspace.conversation_id, targetId, now);
    if (added && added.conversation) return workspace.conversation_id;
    throw new HttpError(409, 'conversation_unavailable', 'nie dało się dopisać osoby do rozmowy');
  }

  const group = createGroup(db, userId, { title: workspace.title, memberIds: [targetId] }, now);
  if (!group) throw new HttpError(409, 'conversation_unavailable', 'nie dało się założyć rozmowy');
  return group.id;
}

// --- log zmian ---------------------------------------------------------------

/**
 * One line of what happened, carrying the finished payload.
 *
 * The window that polls gets a whole block (or a whole workspace row) per line,
 * so applying a change costs no further requests. Writing the same snapshot the
 * reader sees is also what keeps the two of them from drifting apart.
 *
 * @param {{workspaceId: number, kind: string, actorId: number, now?: string,
 *   blockId?: number|null, block?: object|null, workspace?: object|null}} input
 */
export function logEvent(db, { workspaceId, kind, actorId, now = nowIso(), blockId = null, block = null, workspace = null }) {
  const payload = kind === 'block' ? block : kind === 'block_removed' ? {} : workspace;
  const info = db
    .prepare(
      `INSERT INTO workspace_events (workspace_id, kind, block_id, payload, actor_id, created_at)
       VALUES (@workspace, @kind, @block, @payload, @actor, @created)`,
    )
    .run({
      workspace: workspaceId,
      kind,
      block: blockId,
      payload: JSON.stringify(payload ?? {}),
      actor: actorId,
      created: now,
    });

  pruneEventLog(db, workspaceId);
  return info.lastInsertRowid;
}

/**
 * Keep the last `WORKSPACE_EVENT_LOG_KEEP` lines of a document.
 *
 * A window whose cursor fell below the cut is not left behind by accident: the
 * number of what was deleted is stored in `log_floor`, and `listChanges` reports
 * `reset` for anything older than it.
 */
function pruneEventLog(db, workspaceId) {
  const { cut } = db
    .prepare('SELECT MAX(seq) - ? AS cut FROM workspace_events WHERE workspace_id = ?')
    .get(WORKSPACE_EVENT_LOG_KEEP, workspaceId);
  if (cut === null || cut <= 0) return;

  const { changes } = db
    .prepare('DELETE FROM workspace_events WHERE workspace_id = ? AND seq <= ?')
    .run(workspaceId, cut);
  if (changes > 0) {
    db.prepare('UPDATE workspaces SET log_floor = MAX(log_floor, ?) WHERE id = ?').run(cut, workspaceId);
  }
}

/** Where the log of this document stands right now — the cursor to send back. */
export function currentWatermark(db, workspaceId) {
  const row = db
    .prepare('SELECT MAX(seq) AS seq FROM workspace_events WHERE workspace_id = ?')
    .get(workspaceId);
  return row?.seq ?? 0;
}

/**
 * What happened after the caller's cursor.
 *
 * `since` below the kept log means the window has a hole in what it was told —
 * it answers with `reset: true` and the window re-reads the document. Everything
 * else is applied line by line.
 *
 * @param {{since: number|null}} options
 */
export function listChanges(db, userId, workspaceId, { since }) {
  const workspace = requireWorkspace(db, userId, workspaceId);
  const row = workspaceRow(db, workspaceId);
  const watermark = currentWatermark(db, workspaceId);

  if (since === null) return { events: [], watermark, reset: true, workspace };
  if (since < row.log_floor) return { events: [], watermark, reset: true, workspace };

  const rows = db
    .prepare(
      `SELECT e.seq, e.kind, e.payload, e.created_at, COALESCE(u.username, '—') AS actor_name
         FROM workspace_events e
         LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.workspace_id = @workspace AND e.seq > @since
        ORDER BY e.seq ASC
        LIMIT 200`,
    )
    .all({ workspace: workspaceId, since });

  return {
    events: rows.map((event) => {
      const payload = parsePayload(event.payload);
      return {
        seq: event.seq,
        kind: event.kind,
        block_id: event.block_id,
        block: event.kind === 'block' ? payload : null,
        workspace: event.kind === 'block' || event.kind === 'block_removed' ? null : payload,
        actor_name: event.actor_name,
        created_at: event.created_at,
      };
    }),
    watermark,
    reset: false,
    workspace,
  };
}

/** A payload we cannot read is a bug, not a reason to break a window: it is skipped. */
function parsePayload(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
