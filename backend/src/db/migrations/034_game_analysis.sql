CREATE TABLE game_analyses (
  game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  job_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  result_json TEXT,
  error TEXT,
  current_ply INTEGER NOT NULL DEFAULT 0,
  total_plies INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE mistake_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  san TEXT,
  error_class TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  primary_tag TEXT NOT NULL,
  wdl_drop REAL,
  pawn_structure_hash TEXT,
  material_signature TEXT,
  game_phase TEXT,
  fingerprint_json TEXT,
  refutation_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (game_id, ply, error_class, primary_tag)
);

CREATE INDEX idx_game_analyses_status ON game_analyses (status, updated_at);
CREATE INDEX idx_mistake_catalog_player ON mistake_catalog (player_id, game_phase, error_class);
CREATE INDEX idx_mistake_catalog_tag ON mistake_catalog (primary_tag, wdl_drop);
