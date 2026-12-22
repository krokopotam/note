import { APPS, GAMES_FOLDER, isGame } from '@note/shared';
import { HttpError } from './errors.js';
import { hashPassword, isLocked, verifyPassword } from './passwords.js';
import { createItem } from '../repos/desktop.js';
import { seedUser } from '../repos/seed.js';
import { createUser, findByUsername, getUser, getUserWithSecret, setPassword } from '../repos/users.js';

const nowIso = () => new Date().toISOString();

function ensureChessIcon(db, userId) {
  const stamp = nowIso();
  db.prepare(
    `INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
     SELECT ?, 'app', 'Szachalizator', 'szachalizator', NULL, 0, 0, ?
     WHERE NOT EXISTS (
       SELECT 1 FROM desktop_items WHERE user_id = ? AND app_id = 'szachalizator'
     )`,
  ).run(userId, stamp, userId);

  for (const slot of ['dock', 'launcher']) {
    db.prepare(
      `INSERT INTO favorites (user_id, slot, app_id, position)
       SELECT ?, ?, 'szachalizator', COALESCE((
         SELECT MAX(position) + 1 FROM favorites WHERE user_id = ? AND slot = ?
       ), 0)
       WHERE NOT EXISTS (
         SELECT 1 FROM favorites WHERE user_id = ? AND slot = ? AND app_id = 'szachalizator'
       )`,
    ).run(userId, slot, userId, slot, userId, slot);
  }
}

function ensureFullDesktop(db, userId) {
  const stamp = nowIso();
  const items = db.prepare('SELECT * FROM desktop_items WHERE user_id = ?').all(userId);
  const hasApp = (appId) => items.some((item) => item.app_id === appId);
  const work = APPS.filter((app) => !isGame(app.id));
  const games = APPS.filter((app) => isGame(app.id));

  if (!items.some((item) => item.kind === 'folder' && item.name === 'Schron')) {
    items.push(createItem(db, userId, { kind: 'folder', name: 'Schron', x: 3, y: 0, now: stamp }));
  }
  let gamesFolder = items.find((item) => item.kind === 'folder' && item.name === GAMES_FOLDER);
  if (games.length > 0 && !gamesFolder) {
    gamesFolder = createItem(db, userId, { kind: 'folder', name: GAMES_FOLDER, x: 3, y: 1, now: stamp });
    items.push(gamesFolder);
  }

  let nextRootY = db.prepare(
    `SELECT COALESCE(MAX(y), -1) + 1 AS y FROM desktop_items
     WHERE user_id = ? AND parent_id IS NULL`,
  ).get(userId).y;
  for (const app of work) {
    if (hasApp(app.id)) continue;
    items.push(createItem(db, userId, {
      kind: 'app', name: app.title, app_id: app.id, x: 0, y: nextRootY++, now: stamp,
    }));
  }
  for (const game of games) {
    if (hasApp(game.id)) continue;
    const slot = db.prepare(
      `SELECT COALESCE(MAX(y * 4 + x), -1) + 1 AS slot FROM desktop_items
       WHERE user_id = ? AND parent_id = ?`,
    ).get(userId, gamesFolder.id).slot;
    items.push(createItem(db, userId, {
      kind: 'app', name: game.title, app_id: game.id, parent_id: gamesFolder.id,
      x: slot % 4, y: Math.floor(slot / 4), now: stamp,
    }));
  }

  for (const slot of ['dock', 'launcher']) {
    const favorites = db.prepare('SELECT app_id, position FROM favorites WHERE user_id = ? AND slot = ?').all(userId, slot);
    const present = new Set(favorites.map((row) => row.app_id));
    let position = favorites.reduce((max, row) => Math.max(max, row.position + 1), 0);
    for (const app of work) {
      if (!hasApp(app.id) || present.has(app.id)) continue;
      db.prepare('INSERT INTO favorites (user_id, slot, app_id, position) VALUES (?, ?, ?, ?)')
        .run(userId, slot, app.id, position++);
      present.add(app.id);
    }
  }
}

function repairBrokenAdminDesktop(db, userId) {
  const items = db.prepare('SELECT app_id FROM desktop_items WHERE user_id = ?').all(userId);
  if (items.length === 1 && items[0].app_id === 'szachalizator') ensureFullDesktop(db, userId);
}

/**
 * The portal has one administrator, backed by a normal note account so the
 * existing login throttle, scrypt hashes and HttpOnly session cookie are reused.
 * Startup and lazy createApp wiring share this idempotent initialization.
 */
export function ensureChessAdmin(db) {
  return db.transaction(() => {
    const configured = db.prepare('SELECT user_id FROM admin_settings WHERE id = 1').get();
    if (configured) {
      repairBrokenAdminDesktop(db, configured.user_id);
      return configured.user_id;
    }

    let account = findByUsername(db, 'admin');
    if (!account) {
      account = createUser(db, { username: 'admin', passwordHash: hashPassword('admin') });
      seedUser(db, account.id, APPS);
    } else if (isLocked(account.password_hash)) {
      setPassword(db, account.id, hashPassword('admin'));
      account = findByUsername(db, 'admin');
    }

    const stamp = nowIso();
    db.prepare(
      `INSERT INTO admin_settings (id, user_id, created_at, updated_at)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    ).run(account.id, stamp, stamp);
    ensureChessIcon(db, account.id);
    repairBrokenAdminDesktop(db, account.id);
    return db.prepare('SELECT user_id FROM admin_settings WHERE id = 1').get().user_id;
  })();
}

export function requireChessAdmin(db) {
  return function chessAdminMiddleware(req, res, next) {
    const configured = db.prepare('SELECT user_id FROM admin_settings WHERE id = 1').get();
    if (!configured || configured.user_id !== req.userId) {
      next(new HttpError(403, 'chess_admin_required', 'to konto note nie jest administratorem Szachalizatora'));
      return;
    }
    next();
  };
}

export function updateChessSettings(db, userId, input) {
  const account = getUserWithSecret(db, userId);
  const configured = db.prepare('SELECT user_id FROM admin_settings WHERE id = 1').get();
  if (!account || !configured || configured.user_id !== userId || account.id !== userId) {
    throw new HttpError(403, 'chess_admin_required', 'nie masz uprawnień administratora');
  }
  if (!verifyPassword(input.current_password, account.password_hash)) {
    throw new HttpError(403, 'invalid_current_password', 'aktualne hasło jest nieprawidłowe');
  }

  try {
    db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?').run(
      input.login,
      hashPassword(input.new_password),
      userId,
    );
  } catch (error) {
    if (String(error.message).includes('users.username')) {
      throw new HttpError(409, 'username_taken', `konto ${input.login} już istnieje`);
    }
    throw error;
  }
  db.prepare('UPDATE admin_settings SET updated_at = ? WHERE id = 1').run(nowIso());
  return getUser(db, userId);
}
