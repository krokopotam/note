import { HttpError } from './errors.js';
import { hashPassword, isLocked, verifyPassword } from './passwords.js';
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

/**
 * The portal has one administrator, backed by a normal note account so the
 * existing login throttle, scrypt hashes and HttpOnly session cookie are reused.
 * Startup and lazy createApp wiring share this idempotent initialization.
 */
export function ensureChessAdmin(db) {
  return db.transaction(() => {
    const configured = db.prepare('SELECT user_id FROM admin_settings WHERE id = 1').get();
    if (configured) return configured.user_id;

    let account = findByUsername(db, 'admin');
    if (!account) {
      account = createUser(db, { username: 'admin', passwordHash: hashPassword('admin') });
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
