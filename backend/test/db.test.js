import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { APPS, GAMES, GAMES_FOLDER, isGame } from '@note/shared';
import { LOCKED_HASH, isLocked } from '../src/domain/passwords.js';
import { migrate, openDb } from '../src/db/index.js';
import { seedUser } from '../src/repos/seed.js';
import { createUser, findByUsername } from '../src/repos/users.js';
import { makeDbOwned } from './helpers.js';

const MIGRATIONS = new URL('../src/db/migrations/', import.meta.url);

const tables = (db) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => row.name)
    .sort();

describe('database bootstrap', () => {
  it('creates every table the API relies on', () => {
    expect(tables(openDb(':memory:'))).toEqual(
      expect.arrayContaining([
        'conversation_members',
        'conversations',
        'desktop_items',
        'favorites',
        'file_resources',
        'file_resource_members',
        'files',
        'file_download_links',
        'message_attachments',
        'messages',
        'notes',
        'notepad_state',
        'notepad_tabs',
        'stickies',
        'workspaces',
        'workspace_members',
        'workspace_images',
        'workspace_blocks',
        'workspace_events',
        'architect_projects',
        'architect_members',
        'architect_favorites',
        'architect_diagrams',
        'architect_revisions',
        'architect_events',
        'architect_shapes',
        'architect_presence',
        'icepanel_projects',
        'icepanel_members',
        'icepanel_favorites',
        'icepanel_model',
        'icepanel_views',
        'icepanel_revisions',
        'icepanel_events',
        'admin_settings',
        'players',
        'games',
        'lichess_oauth_states',
        'lichess_connections',
        'game_analyses',
        'mistake_catalog',
      ]),
    );
  });

  it('keeps a picture with the conversation, not with the person who sent it', () => {
    const db = openDb(':memory:');
    const columns = db.prepare('PRAGMA table_info(message_attachments)').all().map((c) => c.name);

    expect(columns).toEqual(
      expect.arrayContaining(['conversation_id', 'uploader_id', 'stored_name', 'message_id', 'mime', 'size']),
    );
    db.close();
  });

  it('never hands out a number that was already shown to a browser', () => {
    const db = openDb(':memory:');
    const stamp = '2026-01-05T10:00:00.000Z';
    const user = db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run('ala', 'x', stamp).lastInsertRowid;
    const conversation = db.prepare('INSERT INTO conversations (created_at) VALUES (?)').run(stamp).lastInsertRowid;
    db
      .prepare('INSERT INTO conversation_members (conversation_id, user_id, last_read_at, created_at) VALUES (?, ?, ?, ?)')
      .run(conversation, user, stamp, stamp);

    const add = (name) =>
      db
        .prepare(
          'INSERT INTO message_attachments (conversation_id, stored_name, file_name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(conversation, `${name}.uuid`, `${name}.png`, 'image/png', 10, stamp).lastInsertRowid;

    const first = add('pierwsze');
    const second = add('drugie');
    db.prepare('DELETE FROM message_attachments WHERE id = ?').run(second);

    // Rowid would happily give `second` back; a browser holding the old picture
    // under that address would then paint it over the new one.
    expect(add('trzecie')).toBeGreaterThan(second);
    expect(db.prepare('SELECT COUNT(*) n FROM message_attachments').get().n).toBe(2);
    db.close();
  });

  it('rebuilds the tables without losing rows or the disk names', () => {
    // A database frozen at 009, with data and a deleted newest row: opened raw,
    // so the migrations below are the only ones that have ever touched it.
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    const files = fs
      .readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .filter(
        (name) =>
          name !== '010_no_reused_ids.sql' &&
          name !== '011_games.sql' &&
          name !== '012_billiards.sql' &&
          name !== '013_pinball.sql' &&
          name !== '014_arkanoid.sql' &&
          name !== '031_file_download_links.sql',
      );
    files.forEach((name) => {
      db.exec(fs.readFileSync(new URL(name, MIGRATIONS), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(name, 'kiedyś');
    });

    const stamp = '2026-01-05T10:00:00.000Z';
    const user = db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run('ala', 'x', stamp).lastInsertRowid;
    const resource = db.prepare('INSERT INTO file_resources (owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(user, 'zdjęcia', stamp, stamp).lastInsertRowid;
    const put = (name) =>
      db
        .prepare(
          'INSERT INTO files (resource_id, name, stored_name, size, content_type, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(resource, name, `${name}.uuid`, 10, 'image/png', user, stamp).lastInsertRowid;
    put('a');
    const last = put('b');
    db.prepare('DELETE FROM files WHERE id = ?').run(last);

    expect(migrate(db)).toEqual([
      '010_no_reused_ids.sql',
      '011_games.sql',
      '012_billiards.sql',
      '013_pinball.sql',
      '014_arkanoid.sql',
      '031_file_download_links.sql',
    ]);

    const columns = db.prepare('PRAGMA table_info(files)').all().map((c) => c.name);
    expect(columns).toEqual(
      expect.arrayContaining(['resource_id', 'name', 'stored_name', 'size', 'content_type', 'created_by', 'created_at']),
    );
    expect(db.prepare('SELECT name, stored_name FROM files').all()).toEqual([{ name: 'a', stored_name: 'a.uuid' }]);
    expect(put('c')).toBeGreaterThan(last);
    // Index from the old definition still serves the listing query.
    expect(db.prepare('SELECT id FROM files WHERE resource_id = ?').all(resource)).toHaveLength(2);
    db.close();
  });

  it('gives messages a tombstone and groups a title', () => {
    const db = openDb(':memory:');
    const columns = (table) =>
      db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);

    expect(columns('messages')).toContain('deleted_at');
    expect(columns('conversations')).toContain('title');
    db.close();
  });

  it('drops the note history table', () => {
    // Historia notatek została wycofana (migracja 007); migracje wczesniej ją tworzyły,
    // więc sprawdzamy efekt na liscie tabel, nie na pliku migracji.
    expect(tables(openDb(':memory:'))).not.toContain('note_revisions');
  });

  it('creates the folder holding the database file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'note-db-'));
    const target = path.join(dir, 'data', 'note.db');

    openDb(target).close();

    expect(fs.existsSync(target)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('applies each migration exactly once across restarts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'note-db-'));
    const target = path.join(dir, 'note.db');

    const first = openDb(target);
    expect(migrate(first)).toEqual([]);
    first.close();

    const second = openDb(target);
    // Every migration once, and nothing re-runs on the next boot.
    expect(second.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual([
      { version: '001_init.sql' },
      { version: '002_users.sql' },
      { version: '003_files.sql' },
      { version: '004_files_icon.sql' },
      { version: '005_chat.sql' },
      { version: '006_chat_icon.sql' },
      { version: '007_drop_note_revisions.sql' },
      { version: '008_chat_sync.sql' },
      { version: '009_chat_media.sql' },
      { version: '010_no_reused_ids.sql' },
      { version: '011_games.sql' },
      { version: '012_billiards.sql' },
      { version: '013_pinball.sql' },
      { version: '014_arkanoid.sql' },
      { version: '015_translator.sql' },
      { version: '016_hexagon.sql' },
      { version: '017_galaga.sql' },
      { version: '018_graveyard.sql' },
      { version: '019_workspace.sql' },
      { version: '020_chat_hidden.sql' },
      { version: '021_boulder_dash.sql' },
      { version: '022_pipe_mania.sql' },
      { version: '023_hashi.sql' },
      { version: '024_slitherlink.sql' },
      { version: '025_mastermind.sql' },
      { version: '026_unblock_me.sql' },
      { version: '027_flappy_bird.sql' },
      { version: '028_gomoku.sql' },
      { version: '029_architect.sql' },
      { version: '030_icepanel.sql' },
      { version: '031_file_download_links.sql' },
      { version: '032_szachalizator.sql' },
      { version: '033_lichess_oauth.sql' },
      { version: '034_game_analysis.sql' },
      { version: '035_game_board_orientation.sql' },
      { version: '036_neon_dreams.sql' },
    ]);
    second.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('enforces foreign keys', () => {
    const db = openDb(':memory:');
    expect(() =>
      db
        .prepare('INSERT INTO notepad_tabs (user_id, note_id, position) VALUES (1, 12345, 0)')
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });
});

describe('upgrading a database that predates accounts', () => {
  /** Open the *old* schema the way the server had it, with content in it. */
  function legacyDb() {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(fs.readFileSync(new URL('001_init.sql', MIGRATIONS), 'utf8'));
    db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES ('001_init.sql', 'x')").run();

    db.prepare(
      `INSERT INTO notes (id, title, body, created_at, updated_at)
       VALUES (1, 'Start', 'stara notatka', 'a', 'b')`,
    ).run();
    db.prepare(
      `INSERT INTO stickies (id, body, color, pinned, created_at, updated_at)
       VALUES (1, 'stara karteczka', 'yellow', 0, 'a', 'b')`,
    ).run();
    db.prepare(
      `INSERT INTO desktop_items (id, kind, name, app_id, parent_id, x, y, created_at)
       VALUES (1, 'app', 'Kalkulator', 'calculator', NULL, 0, 0, 'a')`,
    ).run();
    db.prepare("INSERT INTO favorites (slot, app_id, position) VALUES ('dock', 'calculator', 0)").run();
    db.prepare('UPDATE notepad_state SET active_note_id = 1 WHERE id = 1').run();
    db.prepare('INSERT INTO notepad_tabs (note_id, position) VALUES (1, 0)').run();
    return db;
  }

  it('hands every existing row to the owner account', () => {
    const db = legacyDb();

    expect(migrate(db)).toEqual([
      '002_users.sql',
      '003_files.sql',
      '004_files_icon.sql',
      '005_chat.sql',
      '006_chat_icon.sql',
      '007_drop_note_revisions.sql',
      '008_chat_sync.sql',
      '009_chat_media.sql',
      '010_no_reused_ids.sql',
      '011_games.sql',
      '012_billiards.sql',
      '013_pinball.sql',
      '014_arkanoid.sql',
      '015_translator.sql',
      '016_hexagon.sql',
      '017_galaga.sql',
      '018_graveyard.sql',
      '019_workspace.sql',
      '020_chat_hidden.sql',
      '021_boulder_dash.sql',
      '022_pipe_mania.sql',
      '023_hashi.sql',
      '024_slitherlink.sql',
      '025_mastermind.sql',
      '026_unblock_me.sql',
      '027_flappy_bird.sql',
      '028_gomoku.sql',
      '029_architect.sql',
      '030_icepanel.sql',
      '031_file_download_links.sql',
      '032_szachalizator.sql',
      '033_lichess_oauth.sql',
      '034_game_analysis.sql',
      '035_game_board_orientation.sql',
      '036_neon_dreams.sql',
    ]);

    const owner = findByUsername(db, 'wincyj');
    expect(owner.id).toBe(1);
    // Nobody knows its password yet — it is claimed with `npm run cli -- set-password`.
    expect(isLocked(owner.password_hash)).toBe(true);

    const count = (sql) => db.prepare(sql).get().n;
    expect(count('SELECT COUNT(*) AS n FROM notes WHERE user_id = 1')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM stickies WHERE user_id = 1')).toBe(1);
    // Two icons today: the legacy one that was claimed, plus Pliki added by 004.
    expect(count("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = 1 AND app_id = 'calculator'")).toBe(1);
    expect(
      count("SELECT COUNT(*) AS n FROM favorites WHERE user_id = 1 AND slot = 'dock' AND app_id = 'calculator'"),
    ).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM notepad_tabs WHERE user_id = 1')).toBe(1);
    expect(db.prepare('SELECT active_note_id FROM notepad_state WHERE user_id = 1').get()).toEqual({
      active_note_id: 1,
    });
  });

  it('gives an old desktop the icons of apps that arrived later', () => {
    const db = legacyDb();

    migrate(db);

    // Without an icon there is no way to open Pliki, Czaty or Tłumacz: the desktop
    // is the only door, and each new one lands under the previous.
    const icons = db
      .prepare("SELECT app_id, name, x, y FROM desktop_items WHERE user_id = 1 AND app_id IN ('files','chat','translator') ORDER BY y")
      .all();
    expect(icons).toEqual([
      { app_id: 'files', name: 'Pliki', x: 0, y: 1 },
      { app_id: 'chat', name: 'Czaty', x: 0, y: 2 },
      { app_id: 'translator', name: 'Tłumacz', x: 0, y: 3 },
    ]);

    const dock = db
      .prepare("SELECT app_id FROM favorites WHERE user_id = 1 AND slot = 'dock' ORDER BY position")
      .all()
      .map((row) => row.app_id);
    // Dokłada też ikonę aplikacji, których konto miało już poukładany pulpit.
    expect(dock).toEqual(['calculator', 'files', 'chat', 'translator', 'workspace', 'architect', 'icepanel']);
  });

  it('does not hand an icon to an account that has no desktop yet', () => {
    const db = legacyDb();
    migrate(db);
    const fresh = createUser(db, { username: 'swiezy', passwordHash: LOCKED_HASH }).id;

    expect(
      db
        .prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id IN ('files','chat')")
        .get(fresh).n,
    ).toBe(0);
  });

  it('deleting an account takes its content, shares and sessions with it', () => {
    const db = legacyDb();
    migrate(db);
    const other = createUser(db, { username: 'drugi', passwordHash: LOCKED_HASH }).id;
    db.prepare(
      `INSERT INTO sessions (user_id, token_hash, created_at, expires_at)
       VALUES (1, 'hash', 'a', 'b')`,
    ).run();
    db.prepare(
      `INSERT INTO file_resources (id, owner_id, name, created_at, updated_at)
       VALUES (1, 1, 'Wrzutki', 'a', 'a')`,
    ).run();
    db.prepare(
      `INSERT INTO file_resource_members (resource_id, user_id, permission, granted_by, created_at)
       VALUES (1, ?, 'read', 1, 'a')`,
    ).run(other);
    db.prepare(
      `INSERT INTO files (id, resource_id, name, stored_name, size, content_type, created_by, created_at)
       VALUES (1, 1, 'a.txt', 'x.txt', 1, 'text/plain', 1, 'a')`,
    ).run();
    // A conversation the two accounts share, with one message from the owner.
    db.prepare(`INSERT INTO conversations (id, pair_key, created_at) VALUES (1, '1:2', 'a')`).run();
    db
      .prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, last_read_at, created_at)
         VALUES (1, 1, 'a', 'a'), (1, ?, 'a', 'a')`,
      )
      .run(other);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, author_id, body, created_at)
       VALUES (1, 1, 1, 'byłem', 'a')`,
    ).run();

    db.prepare('DELETE FROM users WHERE id = 1').run();

    const count = (sql) => db.prepare(sql).get().n;
    expect(count('SELECT COUNT(*) AS n FROM notes')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM stickies')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM desktop_items')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM favorites')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM notepad_tabs')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sessions')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM file_resources')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM files')).toBe(0);
    // The friend's member row pointed at a resource that no longer exists.
    expect(count('SELECT COUNT(*) AS n FROM file_resource_members')).toBe(0);

    // Rozmowa zostaje przy tym, kto został; autorstwo wiadomości gaśnie do NULL.
    expect(count('SELECT COUNT(*) AS n FROM conversation_members')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM messages')).toBe(1);
    expect(db.prepare('SELECT author_id FROM messages WHERE id = 1').get().author_id).toBeNull();
    expect(findByUsername(db, 'drugi')).toBeTruthy();
  });
});

describe('migracja 011 — folder z grami dla starych kont', () => {
  /** Cofa bazę do stanu sprzed obu migracji gier, nie ruszając reszty pulpitu. */
  function pretendNoGamesFolder(db, owner) {
    db.prepare('DELETE FROM desktop_items WHERE user_id = ? AND kind = ?').run(owner, 'folder');
    for (const game of GAMES) {
      db.prepare('DELETE FROM desktop_items WHERE user_id = ? AND app_id = ?').run(owner, game.id);
    }
    db.prepare("DELETE FROM schema_migrations WHERE version = '011_games.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '012_billiards.sql'").run();
    // Młodsze gierki też trzeba zdjąć: inaczej test porównywałby folder z dziś
    // do migracji, która w dniu swojego działania nic o nich nie wiedziała.
    db
      .prepare(
        "DELETE FROM desktop_items WHERE user_id = ? AND app_id IN ('pinball', 'arkanoid', 'hexagon', 'galaga', 'graveyard', 'boulderdash', 'pipemania', 'hashi', 'slitherlink', 'mastermind', 'unblockme', 'flappybird', 'gomoku', 'neondreams')",
      )
      .run(owner);
    db.prepare("DELETE FROM schema_migrations WHERE version = '013_pinball.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '014_arkanoid.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '016_hexagon.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '017_galaga.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '018_graveyard.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '021_boulder_dash.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '022_pipe_mania.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '023_hashi.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '024_slitherlink.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '025_mastermind.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '026_unblock_me.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '027_flappy_bird.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '028_gomoku.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '036_neon_dreams.sql'").run();
  }

  it('adds the folder and every game icon under it', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS.filter((app) => !isGame(app.id)));
    pretendNoGamesFolder(db, owner);

    expect(migrate(db)).toContain('011_games.sql');

    const folder = db
      .prepare("SELECT * FROM desktop_items WHERE user_id = ? AND kind = 'folder' AND name = ?")
      .get(owner, GAMES_FOLDER);
    expect(folder).toBeTruthy();
    expect(
      db
        .prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND parent_id = ?')
        .get(owner, folder.id).n,
    ).toBe(GAMES.length);
  });

  it('lands in a free row, not on top of what the account already had', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS.filter((app) => !isGame(app.id)));
    pretendNoGamesFolder(db, owner);
    const taken = new Set(
      db
        .prepare('SELECT x, y FROM desktop_items WHERE user_id = ? AND parent_id IS NULL')
        .all(owner)
        .map((row) => `${row.x},${row.y}`),
    );

    migrate(db);

    const free = db
      .prepare('SELECT x, y FROM desktop_items WHERE user_id = ? AND kind = ? AND parent_id IS NULL')
      .all(owner, 'folder');
    expect(free).toHaveLength(1);
    expect(taken.has(`${free[0].x},${free[0].y}`)).toBe(false);
  });

  it('leaves an existing games folder alone when run again', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS);
    const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n;
    // Folder jest na miejscu, a migracja udaje niedokończoną.
    db.prepare("DELETE FROM schema_migrations WHERE version = '011_games.sql'").run();

    migrate(db);

    expect(
      db
        .prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND name = 'Gry'")
        .get(owner).n,
    ).toBe(1);
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n,
    ).toBe(before);
  });
});

describe('migracja 012 — bilard w istniejącym folderze', () => {
  const BILLARDS = ['billiard2d', 'billiard3d'];

  const folderId = (db, owner) =>
    db
      .prepare("SELECT id FROM desktop_items WHERE user_id = ? AND kind = 'folder' AND name = 'Gry'")
      .get(owner).id;

  /**
   * Konto z folderem „Gry", ale bez bilardów — tak wyglądało przed tę migrację.
   * Pinball też schodzi: migracje odtwarzają się w kolejności i w stanie z dnia,
   * w którym działały, a wtedy żadnego pinballa w folderze nie było.
   */
  function pretendNoBillards(db, owner) {
    db
      .prepare(
        "DELETE FROM desktop_items WHERE user_id = ? AND app_id IN ('billiard2d', 'billiard3d', 'pinball', 'arkanoid', 'hexagon', 'galaga', 'graveyard', 'boulderdash', 'pipemania', 'hashi', 'slitherlink', 'mastermind', 'unblockme', 'flappybird', 'gomoku', 'neondreams')",
      )
      .run(owner);
    db.prepare("DELETE FROM schema_migrations WHERE version = '012_billiards.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '013_pinball.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '014_arkanoid.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '016_hexagon.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '017_galaga.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '018_graveyard.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '021_boulder_dash.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '022_pipe_mania.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '023_hashi.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '024_slitherlink.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '025_mastermind.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '026_unblock_me.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '027_flappy_bird.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '028_gomoku.sql'").run();
    db.prepare("DELETE FROM schema_migrations WHERE version = '036_neon_dreams.sql'").run();
  }

  it('dokłada dwie gierki do foldera, który już jest', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS);
    pretendNoBillards(db, owner);

    expect(migrate(db)).toContain('012_billiards.sql');

    const inside = db
      .prepare('SELECT app_id FROM desktop_items WHERE user_id = ? AND parent_id = ? ORDER BY id')
      .all(owner, folderId(db, owner))
      .map((row) => row.app_id);
    expect(inside).toEqual(expect.arrayContaining(BILLARDS));
    expect(inside).toEqual(GAMES.map((game) => game.id));
  });

  it('stawia je w wolnych miejscach siatki, nie na sobie', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS);
    pretendNoBillards(db, owner);

    migrate(db);

    const spots = db
      .prepare('SELECT x, y FROM desktop_items WHERE user_id = ? AND parent_id = ?')
      .all(owner, folderId(db, owner))
      .map((row) => `${row.x},${row.y}`);
    expect(new Set(spots).size).toBe(spots.length);
    for (const spot of spots) {
      const [x] = spot.split(',').map(Number);
      expect(x).toBeLessThan(4);
    }
  });

  it('nie dodaje drugiego bilarda, gdy migracja powtórzy się', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS);
    const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n;
    db.prepare("DELETE FROM schema_migrations WHERE version = '012_billiards.sql'").run();

    migrate(db);

    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n).toBe(before);
  });

  it('nie zakłada foldera „Gry" komuś, kto go usunął', () => {
    const { db, owner } = makeDbOwned();
    seedUser(db, owner, APPS);
    db.prepare('DELETE FROM desktop_items WHERE user_id = ? AND kind = ?').run(owner, 'folder');
    pretendNoBillards(db, owner);

    migrate(db);

    expect(
      db
        .prepare("SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND name = 'Gry'")
        .get(owner).n,
    ).toBe(0);
  });
});

/**
 * Migracje dokładające gierkę do foldera, który już stoi. Każda robi to samo i
 * tak samo ją sprawdzam — stąd pętla, a nie trzy kopie tego samego opisu.
 */
const folderGry = (db, owner) =>
  db
    .prepare("SELECT id FROM desktop_items WHERE user_id = ? AND kind = 'folder' AND name = 'Gry'")
    .get(owner).id;

const DOKŁADANE_GRY = [
  { app: 'pinball', wersja: '013_pinball.sql' },
  { app: 'arkanoid', wersja: '014_arkanoid.sql' },
  { app: 'hexagon', wersja: '016_hexagon.sql' },
  { app: 'galaga', wersja: '017_galaga.sql' },
  { app: 'graveyard', wersja: '018_graveyard.sql' },
  { app: 'boulderdash', wersja: '021_boulder_dash.sql' },
  { app: 'pipemania', wersja: '022_pipe_mania.sql' },
  { app: 'hashi', wersja: '023_hashi.sql' },
  { app: 'slitherlink', wersja: '024_slitherlink.sql' },
  { app: 'mastermind', wersja: '025_mastermind.sql' },
  { app: 'unblockme', wersja: '026_unblock_me.sql' },
  { app: 'flappybird', wersja: '027_flappy_bird.sql' },
  { app: 'gomoku', wersja: '028_gomoku.sql' },
  { app: 'neondreams', wersja: '036_neon_dreams.sql' },
];

for (const { app, wersja } of DOKŁADANE_GRY) {
  describe(`migracja ${wersja} — ${app} w istniejącym folderze`, () => {
    /** Konto z folderem „Gry", ale bez tej ikonki — tak wyglądało przed nią. */
    function pretendNo(db, owner) {
      db.prepare('DELETE FROM desktop_items WHERE user_id = ? AND app_id = ?').run(owner, app);
      db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(wersja);
    }

    it(`dokłada ${app} do foldera, który już jest`, () => {
      const { db, owner } = makeDbOwned();
      seedUser(db, owner, APPS);
      pretendNo(db, owner);

      expect(migrate(db)).toContain(wersja);

      const inside = db
        .prepare('SELECT app_id FROM desktop_items WHERE user_id = ? AND parent_id = ? ORDER BY id')
        .all(owner, folderGry(db, owner))
        .map((row) => row.app_id);
      expect(inside).toContain(app);
      // Zbiór, nie kolejność: migracja dokłada ikonkę na końcu, a folder trzyma
      // porządek w siatce (x, y), nie w kolejności wierszy.
      expect([...inside].sort()).toEqual(GAMES.map((game) => game.id).sort());
    });

    it('stawia go w wolnym miejscu siatki, nie na innej ikonice', () => {
      const { db, owner } = makeDbOwned();
      seedUser(db, owner, APPS);
      pretendNo(db, owner);

      migrate(db);

      const spots = db
        .prepare('SELECT x, y FROM desktop_items WHERE user_id = ? AND parent_id = ?')
        .all(owner, folderGry(db, owner))
        .map((row) => `${row.x},${row.y}`);
      expect(new Set(spots).size).toBe(spots.length);
    });

    it('nie dodaje drugiej ikonki, gdy migracja powtórzy się', () => {
      const { db, owner } = makeDbOwned();
      seedUser(db, owner, APPS);
      pretendNo(db, owner);
      migrate(db);
      const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n;
      pretendNo(db, owner);

      migrate(db);

      // Tyle samo, bo przed drugim przejściem ikonkę z foldera zdjęto.
      expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n).toBe(before);
    });

    it('nie zakłada foldera „Gry" komuś, kto go usunął', () => {
      const { db, owner } = makeDbOwned();
      seedUser(db, owner, APPS);
      db.prepare('DELETE FROM desktop_items WHERE user_id = ? AND kind = ?').run(owner, 'folder');
      pretendNo(db, owner);

      migrate(db);

      expect(
        db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ? AND app_id = ?').get(owner, app).n,
      ).toBe(0);
    });
  });
}

describe('seedUser', () => {
  it('places one icon per app, a folder, and fills both favourite slots', () => {
    const { db, owner } = makeDbOwned();
    const work = APPS.filter((app) => !isGame(app.id));

    seedUser(db, owner, APPS);

    const items = db
      .prepare('SELECT * FROM desktop_items WHERE user_id = ? ORDER BY id')
      .all(owner);
    const appIcons = items.filter((item) => item.kind === 'app' && item.parent_id === null);
    expect(appIcons.map((item) => item.app_id)).toEqual(work.map((app) => app.id));
    expect(appIcons.map((item) => item.name)).toEqual(work.map((app) => app.title));
    expect(items.some((item) => item.kind === 'folder')).toBe(true);

    const dock = db
      .prepare(
        "SELECT app_id FROM favorites WHERE user_id = ? AND slot = 'dock' ORDER BY position",
      )
      .all(owner)
      .map((row) => row.app_id);
    expect(dock).toEqual(work.map((app) => app.id));

    // A starter desktop is useless without something to open.
    expect(db.prepare('SELECT COUNT(*) AS n FROM notes WHERE user_id = ?').get(owner).n).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM stickies WHERE user_id = ?').get(owner).n).toBe(1);
  });

  it('puts the games in their own folder, off the bars', () => {
    const { db, owner } = makeDbOwned();

    seedUser(db, owner, APPS);

    const folder = db
      .prepare("SELECT * FROM desktop_items WHERE user_id = ? AND kind = 'folder' AND name = ?")
      .get(owner, GAMES_FOLDER);
    expect(folder).toBeTruthy();

    const inside = db
      .prepare('SELECT app_id FROM desktop_items WHERE user_id = ? AND parent_id = ? ORDER BY id')
      .all(owner, folder.id)
      .map((row) => row.app_id);
    expect(inside).toEqual(GAMES.map((game) => game.id));

    // Nine more icons on the dock would bury the applications it is there for.
    for (const slot of ['dock', 'launcher']) {
      const bar = db
        .prepare('SELECT app_id FROM favorites WHERE user_id = ? AND slot = ?')
        .all(owner, slot)
        .map((row) => row.app_id);
      expect(bar.filter((id) => isGame(id))).toEqual([]);
    }
  });

  it('seeds each account separately, never a second time for the same one', () => {
    const { db, owner } = makeDbOwned();
    const other = createUser(db, { username: 'drugi', passwordHash: LOCKED_HASH }).id;

    seedUser(db, owner, APPS);
    const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items').get().n;

    seedUser(db, other, APPS);
    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items').get().n).toBe(before * 2);
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(other).n,
    ).toBe(before);
  });
});

describe('migracja 019 — Workspace na pulpity założone wcześniej', () => {
  /**
   * Baza zamrożona przed tę migrację: pliki do 018 włącznie i jedno konto z
   * pulpitem — dokładnie to, co migracja zastanie na serwerze. `withIcon` udaje
   * konto założone już dziś, które ikonę dostało z seedu.
   */
  function dbBeforeWorkspace({ withIcon = false } = {}) {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    const files = fs
      .readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith('.sql') && name !== '019_workspace.sql')
      .sort();
    for (const name of files) {
      db.exec(fs.readFileSync(new URL(name, MIGRATIONS), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(name, 'kiedyś');
    }

    const stamp = '2026-01-05T10:00:00.000Z';
    const owner = db
      .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
      .run('ala', 'x', stamp).lastInsertRowid;
    seedUser(db, owner, APPS.filter((app) => withIcon || app.id !== 'workspace'));
    return { db, owner };
  }

  const nextFreeRow = (db, owner) =>
    db
      .prepare(
        "SELECT COALESCE(MAX(y), -1) + 1 AS y FROM desktop_items WHERE user_id = ? AND kind = 'app' AND parent_id IS NULL",
      )
      .get(owner).y;

  const iconsOf = (db, owner) =>
    db
      .prepare("SELECT name, x, y FROM desktop_items WHERE user_id = ? AND app_id = 'workspace'")
      .all(owner);

  const barOf = (db, owner, slot) =>
    db
      .prepare('SELECT app_id FROM favorites WHERE user_id = ? AND slot = ? ORDER BY position')
      .all(owner, slot)
      .map((row) => row.app_id);

  it('gives an old desktop one Workspace icon and a slot on both bars', () => {
    const { db, owner } = dbBeforeWorkspace();
    const wanted = nextFreeRow(db, owner);

    expect(migrate(db)).toEqual(['019_workspace.sql']);

    expect(iconsOf(db, owner)).toEqual([{ name: 'Workspace', x: 0, y: wanted }]);
    for (const slot of ['dock', 'launcher']) {
      const bar = barOf(db, owner, slot);
      expect(bar.filter((id) => id === 'workspace')).toEqual(['workspace']);
      // Na końcu paska, bo kolejność z wczoraj jest tą, którą konto samo wybrało.
      expect(bar[bar.length - 1]).toBe('workspace');
    }
  });

  it('lands under the icons the account already had, never on top of one', () => {
    const { db, owner } = dbBeforeWorkspace();
    const taken = new Set(
      db
        .prepare('SELECT x, y FROM desktop_items WHERE user_id = ? AND parent_id IS NULL')
        .all(owner)
        .map((row) => `${row.x},${row.y}`),
    );

    migrate(db);

    const placed = iconsOf(db, owner)[0];
    expect(taken.has(`${placed.x},${placed.y}`)).toBe(false);
  });

  it('adds nothing for an account that already has the icon', () => {
    // Konto seededowane dziś ma ikonę i oba sloty: strażnik NOT EXISTS nie może
    // dokładac drugiego „Workspace" ani powtarzać go na pasku.
    const { db, owner } = dbBeforeWorkspace({ withIcon: true });
    const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n;

    migrate(db);

    expect(iconsOf(db, owner)).toHaveLength(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n).toBe(
      before,
    );
    for (const slot of ['dock', 'launcher']) {
      expect(barOf(db, owner, slot).filter((id) => id === 'workspace')).toEqual(['workspace']);
    }
  });

  it('runs once: opening the server again changes nothing', () => {
    const { db, owner } = dbBeforeWorkspace();
    migrate(db);
    const before = db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n;

    expect(migrate(db)).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM desktop_items WHERE user_id = ?').get(owner).n).toBe(
      before,
    );
  });

  it('leaves an account with no desktop of its own alone', () => {
    const { db, owner } = dbBeforeWorkspace();
    const fresh = createUser(db, { username: 'swieze', passwordHash: LOCKED_HASH }).id;

    migrate(db);

    expect(iconsOf(db, fresh)).toEqual([]);
    expect(iconsOf(db, owner)).toHaveLength(1);
  });

  it('keeps the shape the document API reads', () => {
    const db = openDb(':memory:');
    const columns = (table) =>
      db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);

    expect(columns('workspaces')).toEqual(
      expect.arrayContaining(['owner_id', 'title', 'conversation_id', 'log_floor', 'created_at', 'updated_at']),
    );
    expect(columns('workspace_blocks')).toEqual(
      expect.arrayContaining(['kind', 'html', 'style', 'align', 'attachment_id', 'position', 'version', 'updated_by']),
    );
    expect(columns('workspace_events')).toEqual(
      expect.arrayContaining(['workspace_id', 'kind', 'block_id', 'payload', 'actor_id', 'created_at']),
    );
    expect(columns('workspace_images')).toEqual(
      expect.arrayContaining(['workspace_id', 'uploaded_by', 'stored_name', 'file_name', 'mime', 'size']),
    );
    db.close();
  });

  it('refuses a paragraph shape or permission nobody invented on the client', () => {
    const db = openDb(':memory:');
    const stamp = '2026-01-05T10:00:00.000Z';
    const user = db
      .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
      .run('ala', 'x', stamp).lastInsertRowid;
    const workspace = db
      .prepare(
        `INSERT INTO workspaces (owner_id, title, conversation_id, log_floor, created_at, updated_at)
         VALUES (?, 'Plan', NULL, 0, ?, ?)`,
      )
      .run(user, stamp, stamp).lastInsertRowid;

    expect(() =>
      db
        .prepare(
          `INSERT INTO workspace_blocks (workspace_id, kind, html, style, align, position, created_at, updated_at)
           VALUES (?, 'text', '', ' tabela', 'left', 1, ?, ?)`,
        )
        .run(workspace, stamp, stamp),
    ).toThrow(/CHECK/);
    expect(() =>
      db
        .prepare(
          `INSERT INTO workspace_members (workspace_id, user_id, permission, granted_by, created_at)
           VALUES (?, ?, 'admin', ?, ?)`,
        )
        .run(workspace, user, user, stamp),
    ).toThrow(/CHECK/);
    db.close();
  });
});
