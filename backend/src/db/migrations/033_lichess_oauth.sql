-- Lichess OAuth: krótkotrwałe stany PKCE i zaszyfrowane tokeny dostępu.

CREATE TABLE lichess_oauth_states (
  state_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_verifier_encrypted TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'study:read',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_lichess_oauth_states_user ON lichess_oauth_states (user_id, expires_at);
CREATE INDEX idx_lichess_oauth_states_expiry ON lichess_oauth_states (expires_at);

CREATE TABLE lichess_connections (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT,
  token_type TEXT NOT NULL DEFAULT 'Bearer',
  scope TEXT NOT NULL DEFAULT 'study:read',
  username TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
