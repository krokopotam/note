/**
 * The paragraphs of a workspace document.
 *
 * A document is a list of paragraphs rather than one big text field, and that
 * choice is what makes two people typing at once survivable without a merge
 * engine: the paragraph is the unit of concurrency. Two people writing in
 * different paragraphs never touch each other's rows; two people writing in the
 * *same* one are resolved by the last write, and the document stays whole either
 * way.
 *
 * Every write here does three things in one transaction: changes the row, bumps
 * its `version`, and puts the finished paragraph into the change log. That last
 * step is why another window can show the change in about two seconds — its poll
 * comes back holding the paragraph, not merely news that something happened.
 */
import { WORKSPACE_BLOCKS_MAX } from '@note/shared';
import { HttpError } from '../domain/errors.js';
import { sanitizeBlockHtml } from '../domain/workspaceHtml.js';
import { assertUserId } from '../domain/scope.js';
import { claimImage } from './workspaceImages.js';
import { logEvent, requireWorkspace, touchWorkspace } from './workspaces.js';

const nowIso = () => new Date().toISOString();

const BLOCK_SELECT = `
  SELECT b.*, i.id AS image_id, i.file_name AS image_name, i.mime AS image_mime,
         i.size AS image_size, i.created_at AS image_created_at,
         COALESCE(u.username, '—') AS updated_by_name
    FROM workspace_blocks b
    LEFT JOIN workspace_images i ON i.id = b.attachment_id
    LEFT JOIN users u ON u.id = b.updated_by`;

/** Row → DTO. `image` is built by hand so its address comes from its own row. */
export function shapeBlock(row) {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    kind: row.kind,
    html: row.html,
    style: row.style,
    align: row.align,
    position: row.position,
    version: row.version,
    image:
      row.image_id === null
        ? null
        : {
            id: row.image_id,
            url: `/api/workspace-images/${row.image_id}?v=${encodeURIComponent(row.image_created_at)}`,
            file_name: row.image_name,
            mime: row.image_mime,
            size: row.image_size,
            created_at: row.image_created_at,
          },
    updated_at: row.updated_at,
    updated_by: row.updated_by,
    updated_by_name: row.updated_by_name,
  };
}

/** Paragraphs in reading order. */
export function listBlocks(db, workspaceId) {
  return db
    .prepare(`${BLOCK_SELECT} WHERE b.workspace_id = ? ORDER BY b.position ASC, b.id ASC`)
    .all(workspaceId)
    .map(shapeBlock);
}

function blockRow(db, workspaceId, blockId) {
  return db
    .prepare('SELECT * FROM workspace_blocks WHERE id = ? AND workspace_id = ?')
    .get(blockId, workspaceId);
}

/** One paragraph as a DTO, or null. */
export function getBlock(db, workspaceId, blockId) {
  const row = db
    .prepare(`${BLOCK_SELECT} WHERE b.id = ? AND b.workspace_id = ?`)
    .get(blockId, workspaceId);
  return row ? shapeBlock(row) : null;
}

/**
 * A new paragraph under `after` (null = at the end).
 *
 * The client never sends a position: numbers between neighbours are the server's
 * business, including what to do when there is no room left between two of them.
 *
 * An `image` paragraph is built from an upload this person made into this
 * document and which no paragraph holds yet — and its `html` stays empty: the
 * `<img>` is assembled by the window from `image`, so there is nothing here for a
 * forged address to hide in.
 */
export function createBlock(db, userId, workspaceId, input, now = nowIso()) {
  const me = assertUserId(userId);
  requireWorkspace(db, me, workspaceId, { edit: true });

  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM workspace_blocks WHERE workspace_id = ?')
    .get(workspaceId);
  if (n >= WORKSPACE_BLOCKS_MAX) {
    throw new HttpError(409, 'too_many_blocks', `dokument pomieści ${WORKSPACE_BLOCKS_MAX} akapitów`);
  }

  let html = '';
  let attachmentId = null;
  if (input.kind === 'image') {
    const image = claimImage(db, me, workspaceId, input.attachment_id);
    if (!image) {
      throw new HttpError(400, 'invalid_attachment', 'zdjęcie nie należy do tego dokumentu');
    }
    attachmentId = image.id;
  } else {
    html = sanitizeBlockHtml(input.html);
  }

  return db.transaction(() => {
    const position = positionFor(db, me, workspaceId, input.after, now);

    const info = db
      .prepare(
        `INSERT INTO workspace_blocks
           (workspace_id, kind, html, style, align, attachment_id, position, version, updated_by, created_at, updated_at)
         VALUES (@workspace, @kind, @html, @style, @align, @attachment, @position, 1, @who, @created, @updated)`,
      )
      .run({
        workspace: workspaceId,
        kind: input.kind,
        html,
        style: input.style,
        align: input.align,
        attachment: attachmentId,
        position,
        who: me,
        created: now,
        updated: now,
      });

    touchWorkspace(db, workspaceId, now);
    const block = getBlock(db, workspaceId, info.lastInsertRowid);
    logEvent(db, { workspaceId, kind: 'block', actorId: me, now, blockId: block.id, block });
    return block;
  })();
}

/**
 * What typing costs: one request per pause, one line in the log per paragraph that
 * really changed.
 *
 * A paragraph whose sanitized form is what the row already holds is skipped —
 * no version bump, no event. Without that rule every save would echo to every
 * other window as a change nobody made.
 */
export function patchBlocks(db, userId, workspaceId, items, now = nowIso()) {
  const me = assertUserId(userId);
  requireWorkspace(db, me, workspaceId, { edit: true });

  const changed = [];

  db.transaction(() => {
    for (const item of items) {
      const row = blockRow(db, workspaceId, item.id);
      if (!row) throw new HttpError(404, 'not_found', 'akapit nie istnieje');
      if (row.kind !== 'text' && item.html !== undefined) {
        throw new HttpError(400, 'image_block', 'akapit z obrazem nie ma tekstu do poprawienia');
      }

      const html = item.html === undefined ? row.html : sanitizeBlockHtml(item.html);
      const style = item.style ?? row.style;
      const align = item.align ?? row.align;
      if (html === row.html && style === row.style && align === row.align) continue;

      db.prepare(
        `UPDATE workspace_blocks
            SET html = @html, style = @style, align = @align, version = version + 1,
                updated_by = @who, updated_at = @updated
          WHERE id = @id`,
      ).run({ id: item.id, html, style, align, who: me, updated: now });

      const block = getBlock(db, workspaceId, item.id);
      changed.push(block);
      logEvent(db, { workspaceId, kind: 'block', actorId: me, now, blockId: block.id, block });
    }

    if (changed.length > 0) touchWorkspace(db, workspaceId, now);
  })();

  return changed;
}

/**
 * Remove a paragraph.
 *
 * A document without a single paragraph would be a page nobody can type on, so
 * removing the last one leaves an empty one in its place — and the person who
 * deleted it is told about both lines by the log.
 *
 * @returns {{block: object, image: object|null}|null} null when there was nothing
 *   of theirs to remove; `image` carries the rows the route must delete from disk
 */
export function deleteBlock(db, userId, workspaceId, blockId, now = nowIso()) {
  const me = assertUserId(userId);
  requireWorkspace(db, me, workspaceId, { edit: true });
  const row = blockRow(db, workspaceId, blockId);
  if (!row) return null;

  const image = row.attachment_id === null ? null : db.prepare('SELECT * FROM workspace_images WHERE id = ?').get(row.attachment_id);

  return db.transaction(() => {
    db.prepare('DELETE FROM workspace_blocks WHERE id = ?').run(blockId);
    if (image) db.prepare('DELETE FROM workspace_images WHERE id = ?').run(image.id);
    logEvent(db, { workspaceId, kind: 'block_removed', actorId: me, now, blockId });

    let replacement = null;
    if (remainingBlocks(db, workspaceId) === 0) {
      const info = db
        .prepare(
          `INSERT INTO workspace_blocks
             (workspace_id, kind, html, style, align, attachment_id, position, version, updated_by, created_at, updated_at)
           VALUES (@workspace, 'text', '', 'p', 'left', NULL, 1, 1, @who, @created, @updated)`,
        )
        .run({ workspace: workspaceId, who: me, created: now, updated: now });
      replacement = getBlock(db, workspaceId, info.lastInsertRowid);
      logEvent(db, {
        workspaceId,
        kind: 'block',
        actorId: me,
        now,
        blockId: replacement.id,
        block: replacement,
      });
    }

    touchWorkspace(db, workspaceId, now);
    return { block: { id: blockId }, image: image ?? null, replacement };
  })();
}

function remainingBlocks(db, workspaceId) {
  return db.prepare('SELECT COUNT(*) AS n FROM workspace_blocks WHERE workspace_id = ?').get(workspaceId).n;
}

// --- kolejność ---------------------------------------------------------------

/**
 * The position for a paragraph inserted under `after`.
 *
 * Between two neighbours there is usually room for their average, and inserting
 * in the middle of a document is then one UPDATE. When the two numbers are as
 * close as a double gets, the whole document is numbered 1..n instead — once per
 * a hundred insertions in the same spot, and every paragraph that moved goes into
 * the log as an ordinary `block` event, so no window needs to know a renumbering
 * ever happened.
 *
 * @returns {number} the position to insert at
 */
function positionFor(db, userId, workspaceId, afterId, now) {
  const previous =
    afterId === null
      ? db
          .prepare(
            'SELECT * FROM workspace_blocks WHERE workspace_id = ? ORDER BY position DESC, id DESC LIMIT 1',
          )
          .get(workspaceId)
      : blockRow(db, workspaceId, afterId);

  if (!previous) throw new HttpError(404, 'not_found', 'akapit, pod którym, nie istnieje');

  const next = db
    .prepare(
      'SELECT * FROM workspace_blocks WHERE workspace_id = ? AND position > ? ORDER BY position ASC LIMIT 1',
    )
    .get(workspaceId, previous.position);

  if (!next) return previous.position + 1;

  const middle = (previous.position + next.position) / 2;
  if (middle > previous.position && middle < next.position) return middle;

  renumber(db, userId, workspaceId, now);
  return positionFor(db, userId, workspaceId, afterId, now);
}

/** Number the document 1..n and log every paragraph that had to move. */
function renumber(db, userId, workspaceId, now) {
  const rows = db
    .prepare('SELECT id, position FROM workspace_blocks WHERE workspace_id = ? ORDER BY position ASC, id ASC')
    .all(workspaceId);

  rows.forEach((row, index) => {
    const wanted = index + 1;
    if (row.position === wanted) return;
    db.prepare('UPDATE workspace_blocks SET position = ? WHERE id = ?').run(wanted, row.id);
    logEvent(db, {
      workspaceId,
      kind: 'block',
      actorId: userId,
      now,
      blockId: row.id,
      block: getBlock(db, workspaceId, row.id),
    });
  });
}
