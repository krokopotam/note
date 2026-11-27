import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAFE_AREA } from './grid';
import { openApp, openFolder } from './openApp';
import { clearViewportStub, stubScreen } from '../test/viewport';
import { MIN_SIZE, useWindows, windowDefaults } from './windowStore';
import type { DesktopItem } from '../api/types';

beforeEach(() => {
  useWindows.setState(windowDefaults);
});

afterEach(() => {
  clearViewportStub();
});

const folder = (id: number, name = 'Schron'): DesktopItem => ({
  id,
  kind: 'folder',
  name,
  app_id: null,
  parent_id: null,
  x: 0,
  y: 0,
  created_at: '2026-01-01T00:00:00.000Z',
});

describe('window store', () => {
  it('opens an app once: a second open focuses the same window', () => {
    const first = openApp('calculator');
    const second = openApp('calculator');

    expect(second).toBe(first);
    expect(useWindows.getState().windows).toHaveLength(1);
  });

  it('takes the default size from the app manifest', () => {
    stubScreen({ width: 1600, height: 1000 });
    openApp('notepad');
    expect(useWindows.getState().windows[0]).toMatchObject({
      width: 960,
      height: 640,
      title: 'Notatnik',
    });
  });

  it('shrinks a window that would not fit the screen it opens on', () => {
    stubScreen({ width: 900, height: 600 });

    openApp('notepad');

    // Manifest wants 960x640; the screen has less than that to the right and below.
    const win = useWindows.getState().windows[0];
    expect(win.width).toBeLessThan(960);
    expect(win.height).toBeLessThan(640);
    // Every edge stays on screen with air to spare, so the corner is reachable.
    expect(win.x + win.width).toBeLessThan(window.innerWidth);
    expect(win.y + win.height).toBeLessThan(window.innerHeight);
  });

  it('replaces the payload when an open app is opened again', () => {
    openApp('notepad', { payload: { noteId: 1 } });
    openApp('notepad', { payload: { noteId: 2 } });

    const windows = useWindows.getState().windows;
    expect(windows).toHaveLength(1);
    expect(windows[0].payload).toEqual({ noteId: 2 });
  });

  it('gives every folder its own window', () => {
    openFolder(folder(1, 'Biuro'));
    openFolder(folder(2, 'Prywatne'));

    const keys = useWindows.getState().windows.map((win) => win.key);
    expect(keys).toEqual(['folder:1', 'folder:2']);
  });

  it('renames an open folder window when the folder is renamed', () => {
    openFolder(folder(1, 'Stara'));
    openFolder({ ...folder(1), name: 'Nowa' });

    expect(useWindows.getState().windows[0].title).toBe('Nowa');
  });

  it('stacks windows by z and focuses the topmost remaining one after close', () => {
    openApp('calculator');
    openApp('stickies');
    expect(useWindows.getState().focusedKey).toBe('stickies');

    useWindows.getState().close('stickies');
    expect(useWindows.getState().focusedKey).toBe('calculator');

    useWindows.getState().close('calculator');
    expect(useWindows.getState().focusedKey).toBeNull();
  });

  it('un-minimises a window when it is opened again', () => {
    openApp('calculator');
    useWindows.getState().toggleMinimize('calculator');
    expect(useWindows.getState().windows[0].minimized).toBe(true);

    openApp('calculator');
    expect(useWindows.getState().windows[0].minimized).toBe(false);
    expect(useWindows.getState().focusedKey).toBe('calculator');
  });

  it('drops focus to the desktop when the focused window is minimised', () => {
    openApp('calculator');
    useWindows.getState().toggleMinimize('calculator');
    expect(useWindows.getState().focusedKey).toBeNull();
  });

  it('opens inside the safe area, not under the top bar or the launcher', () => {
    openApp('calculator');

    const win = useWindows.getState().windows[0];
    expect(win.x).toBeGreaterThanOrEqual(SAFE_AREA.left);
    expect(win.y).toBeGreaterThanOrEqual(SAFE_AREA.top);
  });

  it('will not let a window be thrown under the shell bars', () => {
    openApp('calculator');

    useWindows.getState().move('calculator', -400, -220);

    expect(useWindows.getState().windows[0]).toMatchObject({
      x: SAFE_AREA.left,
      y: SAFE_AREA.top,
    });
  });

  it('keeps a piece of the title bar on screen when dragged far out', () => {
    openApp('calculator');

    useWindows.getState().move('calculator', 90_000, 90_000);

    const win = useWindows.getState().windows[0];
    expect(win.x).toBeLessThan(window.innerWidth);
    expect(win.y).toBeLessThan(window.innerHeight);
  });

  it('cascades new windows so they do not cover each other exactly', () => {
    openApp('calculator');
    openApp('notepad');

    const [first, second] = useWindows.getState().windows;
    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it('goes home without closing anything: apps keep running behind the bar', () => {
    openApp('calculator');
    openApp('notepad');

    useWindows.getState().goHome();

    expect(useWindows.getState().focusedKey).toBeNull();
    expect(useWindows.getState().windows.every((win) => win.minimized)).toBe(true);

    // Coming back to an app is what the dock button does: same window, still open.
    openApp('calculator');
    expect(useWindows.getState().focusedKey).toBe('calculator');
    expect(useWindows.getState().windows.find((win) => win.key === 'calculator')).toMatchObject({
      minimized: false,
    });
  });

  it('maximises and restores without losing the restored geometry', () => {
    openApp('calculator');
    useWindows.getState().move('calculator', 120, 90);
    useWindows.getState().toggleMaximize('calculator');
    expect(useWindows.getState().windows[0].maximized).toBe(true);

    useWindows.getState().toggleMaximize('calculator');
    expect(useWindows.getState().windows[0]).toMatchObject({ maximized: false, x: 120, y: 90 });
  });

  describe('changing the shape by the bottom-right corner', () => {
    it('grows and shrinks with the drag', () => {
      stubScreen({ width: 1600, height: 1000 });
      openApp('calculator');

      useWindows.getState().resize('calculator', 520, 600);
      expect(useWindows.getState().windows[0]).toMatchObject({ width: 520, height: 600 });

      useWindows.getState().resize('calculator', 400, 500);
      expect(useWindows.getState().windows[0]).toMatchObject({ width: 400, height: 500 });
    });

    it('keeps the top-left corner exactly where the user put it', () => {
      stubScreen({ width: 1600, height: 1000 });
      openApp('calculator');
      useWindows.getState().move('calculator', 200, 150);

      useWindows.getState().resize('calculator', 600, 400);

      expect(useWindows.getState().windows[0]).toMatchObject({ x: 200, y: 150, width: 600, height: 400 });
    });

    it('never shrinks below the minimum — an app has to keep a usable body', () => {
      openApp('calculator');

      useWindows.getState().resize('calculator', 40, 40);

      expect(useWindows.getState().windows[0]).toMatchObject({
        width: MIN_SIZE.width,
        height: MIN_SIZE.height,
      });
    });

    it('never grows past the screen — the corner is the only way back', () => {
      stubScreen({ width: 1000, height: 700 });
      openApp('calculator');
      useWindows.getState().move('calculator', 100, 80);

      useWindows.getState().resize('calculator', 5000, 5000);

      const win = useWindows.getState().windows[0];
      expect(win.x + win.width).toBeLessThanOrEqual(window.innerWidth);
      expect(win.y + win.height).toBeLessThanOrEqual(window.innerHeight);
    });

    it('survives minimise and maximise: the shape is the window\'s, not the screen\'s', () => {
      stubScreen({ width: 1600, height: 1000 });
      openApp('calculator');
      useWindows.getState().resize('calculator', 700, 520);

      useWindows.getState().toggleMinimize('calculator');
      useWindows.getState().toggleMinimize('calculator');
      expect(useWindows.getState().windows[0]).toMatchObject({ width: 700, height: 520 });

      // Maksymalne rozciąga tylko na ekran — przywrócenie wraca do rozmiaru z rogu.
      useWindows.getState().toggleMaximize('calculator');
      useWindows.getState().toggleMaximize('calculator');
      expect(useWindows.getState().windows[0]).toMatchObject({ width: 700, height: 520 });
    });
  });
});
