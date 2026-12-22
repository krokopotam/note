-- Szachalizator: jeden administrator note, zawodnicy i partie w tej samej bazie SQLite.

CREATE TABLE admin_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lichess_nick TEXT,
  rating INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_players_user ON players (user_id, name);

CREATE TABLE games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  white TEXT NOT NULL,
  black TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT '*' CHECK (result IN ('1-0', '0-1', '1/2-1/2', '*')),
  date TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL DEFAULT '',
  entry_type TEXT NOT NULL DEFAULT 'partia' CHECK (entry_type IN ('partia', 'pozycja')),
  source TEXT NOT NULL DEFAULT 'reczne',
  external_id TEXT,
  pgn TEXT NOT NULL DEFAULT '',
  start_fen TEXT,
  start_at_end INTEGER NOT NULL DEFAULT 0 CHECK (start_at_end IN (0, 1)),
  note TEXT NOT NULL DEFAULT '',
  analysis_status TEXT NOT NULL DEFAULT 'Nieprzeanalizowana',
  external_job_id TEXT,
  analysis_summary TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_games_player ON games (player_id, date DESC, id DESC);
CREATE INDEX idx_games_analysis ON games (analysis_status);

-- Ikona na pulpitach założonych przed migracją. Nowe konta dostają ją z seedu.
INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
SELECT u.id, 'app', 'Szachalizator', 'szachalizator', NULL, 0,
       (
         SELECT COALESCE(MAX(d.y), -1) + 1
           FROM desktop_items d
          WHERE d.user_id = u.id AND d.kind = 'app' AND d.parent_id IS NULL
       ),
       '2026-01-01T00:00:00.000Z'
  FROM users u
 WHERE NOT EXISTS (
         SELECT 1 FROM desktop_items d WHERE d.user_id = u.id AND d.app_id = 'szachalizator'
       )
   AND EXISTS (SELECT 1 FROM desktop_items d WHERE d.user_id = u.id);
