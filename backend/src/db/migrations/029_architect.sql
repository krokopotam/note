-- NOTE Architect: projekty diagramów architektury systemów IT.
--
-- Ten sam wzorzec co Workspace (019): projekt należy do konta (`owner_id`),
-- dostęp mają tylko członkowie (`architect_members`, role read/edit — owner to
-- kolumna, nie wiersz), a każdy zapis zostawia wiersz w `architect_events`, po
-- którym inne okno jedzie znacznikiem `?since=`. Brak członkostwa to nie "403",
-- tylko "404" — API nie potwierdza, że cudzy projekt w ogóle istnieje.
--
-- Diagram jest JEDNYM dokumentem JSON (`architect_diagrams.data`): węzły,
-- konektory, warstwy i ustawienia widoku zapisują się razem, więc snapshot jest
-- zawsze kompletny, a wersja (`rev`) pilnuje, żeby dwa okna nie nadpisały się
-- po cichu — drugie dostaje 409 i rozwiązuje konflikt jawnie. `architect_revisions`
-- to kopie tych dokumentów (ostatnie N na diagram), z których można przywrócić.
--
-- `architect_shapes` to rozszerzalna biblioteka: własne elementy dodaje się w
-- oknie, a projekt je współdzieli z zaproszonymi. Bez surowego SVG — własny
-- kształt to podstawa geometryczna + kolory + ikona, więc do diagramu nie da się
-- wmasować cudzego skryptu.
--
-- `architect_presence` to puls "kto teraz jest w diagramu" (z kursorem): okno
-- odświeża go pulsem, a lista wygasa sama, bo TTL liczy się przy odczycie.

CREATE TABLE architect_projects (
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

CREATE INDEX idx_architect_projects_owner ON architect_projects (owner_id);

-- Kto poza właścicielem widzi projekt. Owner nie potrzebuje wiersza.
CREATE TABLE architect_members (
  project_id INTEGER NOT NULL REFERENCES architect_projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('read', 'edit')),
  granted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX idx_architect_members_user ON architect_members (user_id);

-- Ulubione są ustawieniem jednej osoby, więc mają własną tabelę, nie kolumnę.
CREATE TABLE architect_favorites (
  project_id INTEGER NOT NULL REFERENCES architect_projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE architect_diagrams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES architect_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  -- pełny diagram jako JSON (ArchitectDiagramDataSchema); zapis całości = jeden
  -- spójny snapshot, odczyt = jeden SELECT
  data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_architect_diagrams_project ON architect_diagrams (project_id);

-- Historia wersji: kopia dokumentu PRZED każdym zapisem. Przycinane do
-- ARCHITECT_REVISIONS_KEEP najświeższych na diagram przy zapisie.
CREATE TABLE architect_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  diagram_id INTEGER NOT NULL REFERENCES architect_diagrams(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL,
  saved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_architect_revisions_diagram ON architect_revisions (diagram_id, rev DESC);

-- Log zmian projektu: okna synchronizują się znacznikiem `?since=`. Zdarzenie
-- `diagram` niesie gotowe dane (payload), więc stosowanie zmiany to zero
-- dodatkowych zapytań — dokładnie jak `workspace_events` w 019.
CREATE TABLE architect_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES architect_projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('diagram', 'diagram_removed', 'project', 'member', 'member_removed', 'shapes')),
  diagram_id INTEGER,
  payload TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_architect_events_cursor ON architect_events (project_id, seq);

-- Własne kształty biblioteki, jeden projekt = jedna pula współdzielona z ludźmi,
-- którym projekt udostępniono.
CREATE TABLE architect_shapes (
  project_id INTEGER NOT NULL REFERENCES architect_projects(id) ON DELETE CASCADE,
  shape_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, shape_id)
);

-- Puls obecności: kto ma który diagram otwarty i gdzie ma kursor. Wiersz wygasa
-- przy odczycie (TTL), więc niczego sprzątać nie trzeba.
CREATE TABLE architect_presence (
  diagram_id INTEGER NOT NULL REFERENCES architect_diagrams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  x REAL,
  y REAL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (diagram_id, user_id)
);

CREATE INDEX idx_architect_presence_diagram ON architect_presence (diagram_id);

-- Ikona „Architekt" na pulpitach założonych wcześniej — ten sam zabieg co dla
-- „Workspace" (019): ikona pod ostatnią inną ikoną i slot na końcu obu pasków,
-- raz, bez duplikatów. Nowe konto dostaje ją z repos/seed.js, bo leży w APPS.

INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
SELECT u.id, 'app', 'Architekt', 'architect', NULL, 0,
       (
         SELECT COALESCE(MAX(d.y), -1) + 1
           FROM desktop_items d
          WHERE d.user_id = u.id AND d.kind = 'app' AND d.parent_id IS NULL
       ),
       '2026-01-01T00:00:00.000Z'
  FROM users u
 WHERE NOT EXISTS (
         SELECT 1 FROM desktop_items d WHERE d.user_id = u.id AND d.app_id = 'architect'
       )
   AND EXISTS (SELECT 1 FROM desktop_items d WHERE d.user_id = u.id);

INSERT INTO favorites (user_id, slot, app_id, position)
SELECT u.id, bar.slot, 'architect',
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
          WHERE f.user_id = u.id AND f.slot = bar.slot AND f.app_id = 'architect'
       );