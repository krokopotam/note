import { TRANSLATOR_AUTO } from '@note/shared';
import { assertUserId } from '../domain/scope.js';

/**
 * Translator settings of one account.
 *
 * Which languages to open with, which pair „domyślna" restores, what hint goes
 * along with every request, whether a read picture is translated at once. One row
 * per account, replaced whole — the window owns the values, the database only
 * keeps them until the next visit on another device.
 *
 * The model alias is not stored: which machine is awake changes through the day,
 * and a remembered choice would be a lie by tomorrow. `status` answers that now.
 */

/** The settings of an account that never opened the window yet. */
export const DEFAULT_SETTINGS = {
  source: TRANSLATOR_AUTO,
  target: 'en',
  default_source: 'pl',
  default_target: 'en',
  context: '',
  ocr_auto: true,
};

const SELECT = `SELECT source, target, default_source, default_target, context, ocr_auto
                  FROM translator_settings WHERE user_id = ?`;

/** @returns {typeof DEFAULT_SETTINGS} */
export function getSettings(db, userId) {
  const row = db.prepare(SELECT).get(assertUserId(userId));
  if (!row) return { ...DEFAULT_SETTINGS };
  return { ...row, ocr_auto: row.ocr_auto === 1 };
}

/**
 * Replace the settings of one account and hand back what is stored.
 * @param {typeof DEFAULT_SETTINGS} settings - already validated
 */
export function putSettings(db, userId, settings) {
  const owner = assertUserId(userId);
  const stamp = new Date().toISOString();

  db.prepare(
    `INSERT INTO translator_settings
       (user_id, source, target, default_source, default_target, context, ocr_auto, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       source = excluded.source,
       target = excluded.target,
       default_source = excluded.default_source,
       default_target = excluded.default_target,
       context = excluded.context,
       ocr_auto = excluded.ocr_auto,
       updated_at = excluded.updated_at`,
  ).run(
    owner,
    settings.source,
    settings.target,
    settings.default_source,
    settings.default_target,
    settings.context,
    settings.ocr_auto ? 1 : 0,
    stamp,
  );

  return getSettings(db, owner);
}
