-- Workspace: dokument pisany razem i jego obrazy.
--
-- Dokument NIE jest jednym wielkim polem tekstowym. Jest listą bloków (akapit =
-- blok), bo bloki są jednostką współdzielenia: dwie osoby piszące w różnych
-- akapitach nie wchodzą sobie w drogę, a serwer nie musi scalać znaków. Kto
-- napisze w tym samym akapicie w tej samej sekundzie — tego wygrywa ostatni
-- zapis, ale dokument nigdy nie jest częściowo nadpisany.
--
-- `html` bloku to tekst PRZEFILTROWANY na serwerze (domain/workspaceHtml.js):
-- biała lista tagów i stylów, bez `img`. Obraz jest osobnym blokiem z osobną
-- tabelą, a adres `<img>` buduje serwer — więc zapisany dokument nie ma jak
-- wpuścić niczyjego skryptu ani cudzego zdjęcia.
--
-- Kolejność trzymamy w `position` (liczba ułamkowa): wstawienie akapitu między
-- dwa istniejące to jedna operacja, bez przepisania połowy dokumentu. Kiedy
-- dziura między sąsiadami się wyczerpie, serwer numeruje całość od nowa — a to
-- zwykłe zdarzenia `block` z nowym `position`, więc okno nie zna osobnego rodzaju
-- na przebudowę kolejności.
--
-- `workspace_events` to log zmian, po którym okno jedzie znacznikiem `?since=`.
-- Wiersz niesie gotowy payload (JSON bloku albo workspace), więc odpytanie to
-- jedna kwerenda i żadnego dopraszać nie trzeba. `workspaces.log_floor` mówi,
-- do którego numeru log już został wycięty — poniżej niego okno dostaje `reset`
-- i czyta dokument od nowa. `block_id` celowo bez obcego klucza: paragraf
-- zwykle dawno zniknął, kiedy zdarzenie jest czytane.

CREATE TABLE workspaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  -- rozmowa tego dokumentu; NULL dopóki nikt nie jest zaproszony (czat nie ma
  -- o czym rozmawiać, więc panelu nie ma)
  conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL,
  log_floor INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_workspaces_owner ON workspaces (owner_id);

-- Kto poza właścicielem widzi dokument. Właściciel nie potrzebuje wiersza.
CREATE TABLE workspace_members (
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('read', 'edit')),
  granted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX idx_workspace_members_user ON workspace_members (user_id);

-- Obrazy w dokumencie. Bajty leżą w data/files/workspaces/<id dokumentu>/, a ten
-- wiersz jest jedynym źródłem prawdy o nazwie dla człowieka. `uploaded_by` nie
-- jest właścicielem obrazu: należy do dokumentu, więc usunięcie konta zostawia
-- zdjęcie w dokumencie (autor zostaje „—").
CREATE TABLE workspace_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  stored_name TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_workspace_images_workspace ON workspace_images (workspace_id, created_at DESC);

CREATE TABLE workspace_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'image')),
  -- fragment HTML dla 'text'; pusty dla 'image' (ten ma `attachment_id`)
  html TEXT NOT NULL DEFAULT '',
  -- kształt akapitu NIE mieszka w HTML-u: React sam buduje element (h1, li, …),
  -- więc filtr HTML-u potrzebuje białej listy znaczników ŚCIŚLE Inline, a listy
  -- trzymamy jako sąsiadujące ze sobą akapity tego samego rodzaju
  style TEXT NOT NULL DEFAULT 'p'
    CHECK (style IN ('p', 'h1', 'h2', 'h3', 'quote', 'bullet', 'number')),
  align TEXT NOT NULL DEFAULT 'left'
    CHECK (align IN ('left', 'center', 'right')),
  attachment_id INTEGER REFERENCES workspace_images(id) ON DELETE CASCADE,
  position REAL NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_workspace_blocks_order ON workspace_blocks (workspace_id, position);
CREATE INDEX idx_workspace_blocks_image ON workspace_blocks (attachment_id);

CREATE TABLE workspace_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('block', 'block_removed', 'title', 'member', 'member_removed')),
  block_id INTEGER,
  payload TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_workspace_events_cursor ON workspace_events (workspace_id, seq);

-- Ikona „Workspace" na pulpity założone wcześniej — ten sam zabieg co dla
-- „Czaty" (006) i „Tłumacz" (015): ikona pod ostatnią inną ikoną i slot na końcu
-- obu pasków, raz, bez duplikatów. Nowe konto dostaje ją z repos/seed.js, który
-- czyta APPS. Konta bez własnych ikon (zakładane CLI) są pomijane.

INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
SELECT u.id, 'app', 'Workspace', 'workspace', NULL, 0,
       (
         SELECT COALESCE(MAX(d.y), -1) + 1
           FROM desktop_items d
          WHERE d.user_id = u.id AND d.kind = 'app' AND d.parent_id IS NULL
       ),
       '2026-01-01T00:00:00.000Z'
  FROM users u
 WHERE NOT EXISTS (
         SELECT 1 FROM desktop_items d WHERE d.user_id = u.id AND d.app_id = 'workspace'
       )
   AND EXISTS (SELECT 1 FROM desktop_items d WHERE d.user_id = u.id);

INSERT INTO favorites (user_id, slot, app_id, position)
SELECT u.id, bar.slot, 'workspace',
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
          WHERE f.user_id = u.id AND f.slot = bar.slot AND f.app_id = 'workspace'
       );
