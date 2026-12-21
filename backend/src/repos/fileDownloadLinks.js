import { canEdit, roleFor } from '../domain/access.js';
import { isExpired } from '../domain/tokens.js';

/**
 * Create a link only for someone who may edit the file's resource. A reader may
 * download inside NOTE, but may not turn that access into a public link.
 */
export function createFileDownloadLink(
  db,
  userId,
  fileId,
  { tokenHash, createdAt, expiresAt },
) {
  const access = db
    .prepare(
      `SELECT f.id, r.owner_id, m.permission
         FROM files f
         JOIN file_resources r ON r.id = f.resource_id
         LEFT JOIN file_resource_members m
           ON m.resource_id = r.id AND m.user_id = @userId
        WHERE f.id = @fileId`,
    )
    .get({ userId, fileId });

  if (!access) return { error: 'not_found' };
  const role = roleFor(access.owner_id === userId, access.permission);
  if (!role) return { error: 'not_found' };
  if (!canEdit(role)) return { error: 'permission' };

  const result = db
    .prepare(
      `INSERT INTO file_download_links
         (file_id, token_hash, created_by, created_at, expires_at)
       VALUES (@fileId, @tokenHash, @userId, @createdAt, @expiresAt)`,
    )
    .run({ fileId, tokenHash, userId, createdAt, expiresAt });

  return {
    link: {
      id: Number(result.lastInsertRowid),
      file_id: fileId,
      created_at: createdAt,
      expires_at: expiresAt,
    },
  };
}

/**
 * Resolve a public link at request time. Invalid, unknown and expired tokens all
 * have the same result, so the endpoint never confirms which case occurred.
 */
export function findValidFileDownloadLink(db, tokenHash, now = new Date()) {
  const row = db
    .prepare(
      `SELECT l.id, l.file_id, l.expires_at,
              f.resource_id, f.name, f.stored_name, f.size, f.content_type
         FROM file_download_links l
         JOIN files f ON f.id = l.file_id
        WHERE l.token_hash = ?`,
    )
    .get(tokenHash);

  if (!row || !Number.isFinite(Date.parse(row.expires_at)) || isExpired(row.expires_at, now)) {
    return null;
  }
  return row;
}
