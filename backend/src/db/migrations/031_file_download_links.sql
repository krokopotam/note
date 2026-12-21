-- Public, time-limited download links for individual files.
--
-- The URL carries a random 256-bit token. Only its SHA-256 hash is stored here,
-- so a database leak does not hand over the links themselves. The file foreign
-- key makes deleting a file (or its resource) revoke every link at once.

CREATE TABLE file_download_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_file_download_links_file ON file_download_links (file_id);
CREATE INDEX idx_file_download_links_expires ON file_download_links (expires_at);
