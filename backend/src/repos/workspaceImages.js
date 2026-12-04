/**
 * Pictures inside a workspace document.
 *
 * The shape is the one the chat attachments already use, on purpose: rows here,
 * bytes on disk under `workspaces/<document id>/`, and the route is the only
 * place that touches both. A picture belongs to the *document*, not to the person
 * who uploaded it — deleting an account leaves the picture in the document and
 * its author becomes „—".
 *
 * A row that no paragraph claims is an upload somebody abandoned (they picked a
 * photo, then closed the window). `pruneStaleImages` sweeps those, exactly like
 * the chat sweeps its own.
 */
import { assertUserId } from '../domain/scope.js';

const nowIso = () => new Date().toISOString();

/** Disk folder of one document's pictures. */
export const storeFolder = (workspaceId) => `workspaces/${workspaceId}`;

/** The address a browser puts in an `<img>`; `v` is the upload moment, for the cache. */
export const imageUrl = (row) =>
  `/api/workspace-images/${row.id}?v=${encodeURIComponent(row.created_at)}`;

export function imageDto(row) {
  return {
    id: row.id,
    url: imageUrl(row),
    file_name: row.file_name,
    mime: row.mime,
    size: row.size,
    created_at: row.created_at,
  };
}

/**
 * A picture that just arrived. It is not in the document yet — a paragraph has
 * to claim it — and it is already readable by everybody who can read the document.
 */
export function createImage(db, userId, workspaceId, { storedName, fileName, mime, size }, now = nowIso()) {
  const me = assertUserId(userId);
  const info = db
    .prepare(
      `INSERT INTO workspace_images
         (workspace_id, uploaded_by, stored_name, file_name, mime, size, created_at)
       VALUES (@workspace, @uploader, @stored, @name, @mime, @size, @created)`,
    )
    .run({
      workspace: workspaceId,
      uploader: me,
      stored: storedName,
      name: fileName,
      mime,
      size,
      created: now,
    });

  return db.prepare('SELECT * FROM workspace_images WHERE id = ?').get(info.lastInsertRowid);
}

/**
 * A picture, but only for somebody who may see the document it lives in.
 *
 * This is the single gate in front of the bytes: the address of a picture says
 * nothing about who may open it, so every read asks the document.
 */
export function getImage(db, userId, id) {
  const me = assertUserId(userId);
  return db
    .prepare(
      `SELECT i.* FROM workspace_images i
        WHERE i.id = @id
          AND (EXISTS (SELECT 1 FROM workspaces w WHERE w.id = i.workspace_id AND w.owner_id = @user)
               OR EXISTS (SELECT 1 FROM workspace_members m
                           WHERE m.workspace_id = i.workspace_id AND m.user_id = @user))`,
    )
    .get({ user: me, id });
}

/**
 * Claim an upload for a paragraph of this document.
 *
 * Three things have to hold at once: the picture is in *this* document, *this*
 * person uploaded it, and no paragraph holds it yet. Without the last one a
 * request could hand the same bytes to a second paragraph, and deleting either
 * paragraph would delete a picture the other still shows.
 */
export function claimImage(db, userId, workspaceId, id) {
  const me = assertUserId(userId);
  const row = db
    .prepare('SELECT * FROM workspace_images WHERE id = ? AND workspace_id = ? AND uploaded_by = ?')
    .get(id, workspaceId, me);
  if (!row) return null;
  const used = db
    .prepare('SELECT 1 AS ok FROM workspace_blocks WHERE attachment_id = ?')
    .get(id);
  return used ? null : row;
}

/** Every picture of a document — what the route deletes from disk with the document. */
export function imagesOfWorkspace(db, workspaceId) {
  return db.prepare('SELECT * FROM workspace_images WHERE workspace_id = ?').all(workspaceId);
}

/**
 * Abandoned uploads: older than the cutoff and claimed by no paragraph.
 *
 * @returns {object[]} the rows that were removed (their files go with them)
 */
export function pruneStaleImages(db, olderThanIso) {
  const rows = db
    .prepare(
      `SELECT i.* FROM workspace_images i
        WHERE i.created_at < @cutoff
          AND NOT EXISTS (SELECT 1 FROM workspace_blocks b WHERE b.attachment_id = i.id)
        ORDER BY i.id ASC`,
    )
    .all({ cutoff: olderThanIso });
  if (rows.length === 0) return [];

  db.prepare(
    `DELETE FROM workspace_images
      WHERE created_at < @cutoff
        AND id NOT IN (SELECT attachment_id FROM workspace_blocks WHERE attachment_id IS NOT NULL)`,
  ).run({ cutoff: olderThanIso });
  return rows;
}
