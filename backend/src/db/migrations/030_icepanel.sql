-- NOTE IcePanel: modelowanie architektury C4 — jeden model, wiele widoków.
--
-- Ten sam wzorzec co NOTE Architect (029): projekt należy do konta (`owner_id`),
-- dostęp mają tylko członkowie (`icepanel_members`, role read/edit — owner to
-- kolumna, nie wiersz), a każdy zapis zostawia wiersz w `icepanel_events`, po
-- którym inne okno jedzie znacznikiem `?since=`. Brak członkostwa to nie "403",
-- tylko "404" — API nie potwierdza, że cudzy projekt w ogóle istnieje.
--
-- GŁÓWNA RÓŻNICA względem architect_diagrams: tutaj model architektury jest
-- OSOBNYM dokumentem (`icepanel_model.data`: elementy, relacje, hierarchia —
-- jeden wiersz na projekt), a widoki (`icepanel_views`) przechowują wyłącznie
-- PREZENTACJĘ: fokus, poziom C4, pozycje elementów, przypięte/ukryte elementy.
-- Dzięki temu ten sam obiekt jest widoczny w wielu widokach bez duplikowania,
-- a zmiana jego właściwości (w modelu) jest globalna.
--
-- `icepanel_revisions` trzyma kopie dokumentów PRZED zapisem (model i widoki),
-- `icepanel_events` to log zmian projektu synchronizujący okna.

CREATE TABLE icepanel_projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  -- dolna granica zachowanego logu zmian; poniżej niej klient dostaje `reset`
  log_floor INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_icepanel_projects_owner ON icepanel_projects (owner_id);

-- Kto poza właścicielem widzi projekt. Owner nie potrzebuje wiersza.
CREATE TABLE icepanel_members (
  project_id INTEGER NOT NULL REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('read', 'edit')),
  granted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX idx_icepanel_members_user ON icepanel_members (user_id);

-- Ulubione są ustawieniem jednej osoby, więc mają własną tabelę, nie kolumnę.
CREATE TABLE icepanel_favorites (
  project_id INTEGER NOT NULL REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, user_id)
);

-- Model architektury: JEDEN wiersz na projekt (1:1). Dokument JSON z elementami,
-- relacjami i hierarchią; `rev` pilnuje, żeby dwa okna nie nadpisały się po cichu.
CREATE TABLE icepanel_model (
  project_id INTEGER PRIMARY KEY REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

-- Widoki diagramów: prezentacja modelu (fokus, poziom, układ), nie duplikaty
-- obiektów. `focus_id` i `level` są kolumnami, bo nawigacja i lista widoków
-- muszą je widzieć bez wczytywania treści układu.
CREATE TABLE icepanel_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  focus_id TEXT,
  level TEXT NOT NULL DEFAULT 'c1'
    CHECK (level IN ('landscape', 'c1', 'c2', 'c3', 'c4', 'deployment', 'dynamic')),
  data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_icepanel_views_project ON icepanel_views (project_id);

-- Historia wersji: kopia dokumentu PRZED każdym zapisem (model i widoki).
-- Przycinane do ICEPANEL_REVISIONS_KEEP najświeższych na cel przy zapisie.
CREATE TABLE icepanel_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  target TEXT NOT NULL CHECK (target IN ('model', 'view')),
  target_id INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL,
  saved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_icepanel_revisions_target ON icepanel_revisions (project_id, target, target_id, rev DESC);

-- Log zmian projektu: okna synchronizują się znacznikiem `?since=`. Zdarzenie
-- `model` niesie gotowy model, `view` metadane (czasem z danymi), więc
-- stosowanie zmiany to zero dodatkowych zapytań — jak `architect_events` w 029.
CREATE TABLE icepanel_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES icepanel_projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('model', 'view', 'view_removed', 'project', 'member', 'member_removed')),
  view_id INTEGER,
  payload TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_icepanel_events_cursor ON icepanel_events (project_id, seq);

-- Ikona „IcePanel" na pulpitach założonych wcześniej — ten sam zabieg co dla
-- „Architekt" (029): ikona pod ostatnią inną ikoną i slot na końcu obu pasków,
-- raz, bez duplikatów. Nowe konto dostaje ją z repos/seed.js, bo leży w APPS.

INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
SELECT u.id, 'app', 'IcePanel', 'icepanel', NULL, 0,
       (
         SELECT COALESCE(MAX(d.y), -1) + 1
           FROM desktop_items d
          WHERE d.user_id = u.id AND d.kind = 'app' AND d.parent_id IS NULL
       ),
       '2026-01-01T00:00:00.000Z'
  FROM users u
 WHERE NOT EXISTS (
         SELECT 1 FROM desktop_items d WHERE d.user_id = u.id AND d.app_id = 'icepanel'
       )
   AND EXISTS (SELECT 1 FROM desktop_items d WHERE d.user_id = u.id);

INSERT INTO favorites (user_id, slot, app_id, position)
SELECT u.id, bar.slot, 'icepanel',
       (
         SELECT COALESCE(MAX(f.position), -1) + 1
           FROM favorites f
          WHERE f.user_id = u.id AND f.slot = bar.slot
       )
  FROM users u
 CROSS JOIN (SELECT 'dock' AS slot UNION ALL SELECT 'launcher') AS bar
 WHERE EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = u.id AND f.slot = bar.slot)
   AND NOT EXISTS (
         SELECT 1 FROM favorites f
          WHERE f.user_id = u.id AND f.slot = bar.slot AND f.app_id = 'icepanel'
       );
