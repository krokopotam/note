import { appTitle, AppGlyph } from './registry';
import { badgeCount, useBadges } from './badgeStore';
import { IconBadge, iconLabel } from './IconBadge';
import { useDesktop } from './desktopStore';
import { openApp } from './openApp';
import { usePhone } from './viewport';
import { useWindows } from './windowStore';
import styles from './Dock.module.css';

/**
 * Bottom bar.
 *
 * On a desktop it is the macOS dock: pinned apps, a dot for whatever is running,
 * a number for whatever is waiting inside.
 *
 * On a phone there is no bar at all. A thumb-sized tab bar cost ~60 px of a
 * screen that has the fewest, and everything it offered is already somewhere
 * else: the way out of an app is the arrow in its own header, the way into one
 * is its icon on the desktop (or „Wszystkie aplikacje" under the icons). The
 * band it used to reserve is `--dock-band`, 0 px here — see styles/global.css.
 */
export function Dock() {
  const favorites = useDesktop((state) => state.favorites.dock);
  const windows = useWindows((state) => state.windows);
  const focusedKey = useWindows((state) => state.focusedKey);
  const counts = useBadges((state) => state.counts);
  const phone = usePhone();

  if (phone) return null;

  return (
    <nav className={styles.dock} aria-label="Dock z ulubionymi aplikacjami">
      {favorites.map((appId) => {
        const win = windows.find((candidate) => candidate.appId === appId);
        const title = appTitle(appId);
        const waiting = badgeCount(counts, appId);
        return (
          <button
            key={appId}
            type="button"
            className={styles.item}
            title={title}
            aria-label={iconLabel(title, waiting)}
            onClick={() => openApp(appId)}
            data-testid={`dock-${appId}`}
          >
            <AppGlyph appId={appId} size={46} />
            <IconBadge count={waiting} testId={`dock-${appId}`} />
            <span className={win ? `${styles.dot} ${styles.dotOn}` : styles.dot} />
            {focusedKey === win?.key && <span className={styles.focused} />}
          </button>
        );
      })}
    </nav>
  );
}
