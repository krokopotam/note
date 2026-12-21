/** Random public download tokens and their database representation. */
import { createHash, randomBytes } from 'node:crypto';

/** A 256-bit, URL-safe token. The raw value is returned only in the created link. */
export function newDownloadLinkToken() {
  return randomBytes(32).toString('base64url');
}

/** The database stores a hash, never the bearer token itself. */
export function hashDownloadLinkToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/** App-relative public URL; kept under /api/files so nginx streams it like other files. */
export function downloadLinkPath(token) {
  return `/api/files/public/${encodeURIComponent(token)}/download`;
}
