import { useEffect } from 'react';
import { ARCHITECT_POLL_MS } from '@note/shared/manifest';
import { useArchitect, flushArchitectSave, ARCHITECT_SYNC } from './architectStore';
import { Canvas } from './Canvas';
import { ExportDialog } from './ExportDialog';
import { LayersPanel } from './LayersPanel';
import { LibraryPanel } from './LibraryPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsHome } from './ProjectsHome';
import { RevisionsDialog } from './RevisionsDialog';
import { SettingsDialog } from './SettingsDialog';
import { ShareDialog } from './ShareDialog';
import { copySelection, pasteClipboard } from './clipboard';
import {
  deleteEdges,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  moveNodes,
  snapValue,
  ungroupNodes,
} from './model';
import type { AppProps } from '../../shell/registry';
import styles from './ArchitectApp.module.css';

/**
 * NOTE Architect — okno aplikacji: pasek górny, biblioteka z lewej, obszar
 * roboczy na środku, inspektor z prawej. Ten plik tylko tłumaczy kliknięcia i
 * skróty klawiszowe na akcje store'u; cała reszta (model, geometria, historia,
 * synchronizacja) ma własne moduły i własne testy.
 *
 * Zegarów tutaj nie ma: polling i puls obecności odpalają efekty komponentu,
 * więc zamknięcie okna zatrzymuje ruch bez wiedzy store'u.
 */
export function ArchitectApp(_props: AppProps) {
  const status = useArchitect((state) => state.status);
  const error = useArchitect((state) => state.error);
  const project = useArchitect((state) => state.project);
  const diagram = useArchitect((state) => state.diagram);
  const diagrams = useArchitect((state) => state.diagrams);
  const saveState = useArchitect((state) => state.saveState);
  const saveError = useArchitect((state) => state.saveError);
  const conflict = useArchitect((state) => state.conflict);
  const remoteWhileDirty = useArchitect((state) => state.remoteWhileDirty);
  const draft = useArchitect((state) => state.draft);
  const selection = useArchitect((state) => state.selection);
  const edgeSelection = useArchitect((state) => state.edgeSelection);
  const tool = useArchitect((state) => state.tool);
  const canUndo = useArchitect((state) => state.canUndo);
  const canRedo = useArchitect((state) => state.canRedo);
  const presence = useArchitect((state) => state.presence);
  const theme = useArchitect((state) => state.theme);
  const shareOpen = useArchitect((state) => state.shareOpen);
  const revisionsOpen = useArchitect((state) => state.revisionsOpen);
  const exportOpen = useArchitect((state) => state.exportOpen);
  const settingsOpen = useArchitect((state) => state.settingsOpen);

  useEffect(() => {
    void useArchitect.getState().init();
    return flushArchitectSave;
  }, []);

  // Synchronizacja: pytanie o zmiany co ~2,5 s i puls obecności — jak w
  // Workspace, bez gniazda. Zakładka w tle nie pyta wcale.
  useEffect(() => {
    if (!project) return undefined;
    const poll = () => {
      if (document.visibilityState === 'visible') void useArchitect.getState().poll();
    };
    const interval = setInterval(poll, ARCHITECT_POLL_MS);
    const presenceInterval = setInterval(() => {
      if (document.visibilityState === 'visible') void useArchitect.getState().pingPresence();
    }, ARCHITECT_SYNC.presenceMs);
    poll();
    return () => {
      clearInterval(interval);
      clearInterval(presenceInterval);
    };
  }, [project]);

  // Skróty klawiszowe — tylko gdy fokus nie stoi w polu tekstowym.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      const state = useArchitect.getState();
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const readOnlyNow = state.project?.role === 'read';

      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        state.undo();
        return;
      }
      if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        state.redo();
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        void state.saveNow();
        return;
      }
      if (mod && key === 'c') {
        copySelection();
        return;
      }
      if (mod && key === 'v') {
        pasteClipboard();
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        if (state.data && state.selection.length > 0 && !readOnlyNow) {
          const result = duplicateNodes(state.data, state.selection);
          state.commit(result.data);
          state.setSelection(result.newIds);
        }
        return;
      }
      if (mod && key === 'a') {
        event.preventDefault();
        if (state.data) state.setSelection(state.data.nodes.filter((node) => !node.hidden).map((node) => node.id));
        return;
      }
      if (mod && key === 'g' && !event.shiftKey) {
        event.preventDefault();
        if (state.data && state.selection.length >= 2 && !readOnlyNow) {
          const result = groupNodes(state.data, state.selection);
          if (result.containerId) {
            state.commit(result.data);
            state.setSelection([result.containerId]);
          }
        }
        return;
      }
      if (mod && key === 'g' && event.shiftKey) {
        event.preventDefault();
        if (state.data && !readOnlyNow) {
          let next = state.data;
          for (const id of state.selection) {
            const node = next.nodes.find((item) => item.id === id);
            if (node?.container) next = ungroupNodes(next, node.id);
          }
          state.commit(next);
          state.setSelection([]);
        }
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !readOnlyNow) {
        if (state.selection.length > 0 && state.data) {
          event.preventDefault();
          state.commit(deleteNodes(state.data, state.selection));
          state.setSelection([]);
        } else if (state.edgeSelection.length > 0 && state.data) {
          event.preventDefault();
          state.commit(deleteEdges(state.data, state.edgeSelection));
          state.setEdgeSelection([]);
        }
        return;
      }
      if (event.key === 'Escape') {
        state.clearSelection();
        return;
      }
      if (event.key === '0') {
        state.requestFitView();
        return;
      }
      if ((event.key === '=' || event.key === '+') && state.data) {
        state.setViewport({ ...state.viewport, zoom: Math.min(4, state.viewport.zoom * 1.2) });
        return;
      }
      if (event.key === '-' && state.data) {
        state.setViewport({ ...state.viewport, zoom: Math.max(0.1, state.viewport.zoom / 1.2) });
        return;
      }
      if (event.key.startsWith('Arrow') && state.data && state.selection.length > 0 && !readOnlyNow) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        let next = moveNodes(state.data, state.selection, dx, dy);
        if (next.view.snap) {
          next = {
            ...next,
            nodes: next.nodes.map((node) =>
              state.selection.includes(node.id) || (node.parent_id && state.selection.includes(node.parent_id))
                ? { ...node, x: snapValue(node.x, next.view.grid_size, true), y: snapValue(node.y, next.view.grid_size, true) }
                : node,
            ),
          };
        }
        state.commit(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const readOnly = project?.role === 'read';
  const others = presence.filter((person) => person.diagram_id === diagram?.id).length;

  return (
    <div className={styles.app} data-theme={theme}>
      {status === 'loading' && !project && <div className={styles.loading}>Wczytywanie projektów…</div>}
      {status === 'error' && !project && <div className={styles.loading}>{error}</div>}

      {project ? (
        <>
          <header className={styles.topBar} data-testid="architect-topbar">
            <button type="button" className={styles.back} onClick={() => useArchitect.getState().closeProject()} title="Wróć do projektów">
              ‹ Projekty
            </button>
            <div className={styles.titleBlock}>
              <span className={styles.appName}>NOTE Architect</span>
              <button
                type="button"
                className={styles.projectName}
                title="Ustawienia projektu"
                onClick={() => useArchitect.getState().setSettingsOpen(true)}
              >
                {project.name}
              </button>
            </div>

            <select
              className={styles.diagramSelect}
              value={diagram?.id ?? ''}
              onChange={(event) => void useArchitect.getState().openDiagram(Number(event.target.value))}
              aria-label="Diagram"
            >
              {diagrams.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {!readOnly && (
              <button
                type="button"
                className={styles.iconButton}
                title="Nowy diagram (w ustawieniach projektu)"
                onClick={() => useArchitect.getState().setSettingsOpen(true)}
              >
                +
              </button>
            )}

            <span className={`${styles.saveState} ${styles[saveState]}`} data-testid="save-state">
              {saveState === 'saved' && '✓ Zapisano'}
              {saveState === 'dirty' && '● niezapisane zmiany'}
              {saveState === 'saving' && '… zapisywanie'}
              {saveState === 'conflict' && '⚠ konflikt wersji'}
              {saveState === 'error' && '⚠ błąd zapisu'}
            </span>

            <div className={styles.spacer} />

            <button type="button" className={styles.iconButton} disabled={!canUndo} onClick={() => useArchitect.getState().undo()} title="Cofnij (Ctrl+Z)">
              ↶
            </button>
            <button type="button" className={styles.iconButton} disabled={!canRedo} onClick={() => useArchitect.getState().redo()} title="Ponów (Ctrl+Y)">
              ↷
            </button>
            <button type="button" className={styles.iconButton} onClick={() => void useArchitect.getState().saveNow()} title="Zapisz (Ctrl+S)">
              💾
            </button>
            <button type="button" className={styles.iconButton} onClick={() => void useArchitect.getState().openShare()} title="Udostępnij projekt">
              📣
            </button>
            <button type="button" className={styles.iconButton} onClick={() => useArchitect.getState().setExportOpen(true)} title="Eksportuj diagram">
              ⤓
            </button>
            <button type="button" className={styles.iconButton} onClick={() => useArchitect.getState().openRevisions()} title="Historia wersji">
              🕘
            </button>
            <button type="button" className={styles.iconButton} onClick={() => useArchitect.getState().setSettingsOpen(true)} title="Ustawienia projektu">
              ⚙
            </button>

            {others > 0 && (
              <span className={styles.presence} title="Osoby w tym diagramie">
                👥 {others}
              </span>
            )}
          </header>

          {(conflict || remoteWhileDirty || saveError !== null || draft !== null) && (
            <div className={styles.banners} data-testid="banners">
              {conflict && (
                <div className={styles.bannerWarn}>
                  Ktoś zapisał nowszą wersję tego diagramu.{' '}
                  <button type="button" onClick={() => void useArchitect.getState().resolveConflict('overwrite')}>
                    Nadpisz moją wersję
                  </button>{' '}
                  <button type="button" onClick={() => void useArchitect.getState().resolveConflict('theirs')}>
                    Wczytaj ich wersję
                  </button>
                </div>
              )}
              {remoteWhileDirty && !conflict && (
                <div className={styles.bannerWarn}>
                  Ktoś zapisał zmiany, a Twoje wciąż czekają w kolejce — zapisz się, a przy konflikcie decyduj jawnie.
                </div>
              )}
              {saveError !== null && <div className={styles.bannerError}>{saveError}</div>}
              {draft !== null && (
                <div className={styles.bannerInfo}>
                  Znaleziono niezapisane zmiany z poprzedniej sesji.{' '}
                  <button type="button" onClick={() => useArchitect.getState().recoverDraft()}>
                    Odzyskaj
                  </button>{' '}
                  <button type="button" onClick={() => useArchitect.getState().discardDraft()}>
                    Odrzuć
                  </button>
                </div>
              )}
            </div>
          )}

          <div className={styles.body}>
            {!readOnly && <LibraryPanel readOnly={false} />}
            <main className={styles.center}>
              <div className={styles.toolbar}>
                {(
                  [
                    ['select', 'Zaznaczanie', '⬚'],
                    ['pan', 'Przesuwanie widoku (spacja)', '✋'],
                    ['connect', 'Łączenie elementów', '↝'],
                  ] as const
                ).map(([value, label, glyph]) => (
                  <button
                    key={value}
                    type="button"
                    className={`${styles.toolButton} ${tool === value ? styles.toolActive : ''}`}
                    disabled={readOnly && value !== 'select'}
                    onClick={() => useArchitect.getState().setTool(value)}
                    title={label}
                  >
                    {glyph}
                  </button>
                ))}
                <span className={styles.toolHint}>
                  {tool === 'connect'
                    ? 'Złap punkt przy krawędzi elementu i przeciągnij na sąsiada.'
                    : 'Przeciągnij element z biblioteki; dwuklik edytuje tekst.'}
                </span>
                {selection.length > 0 && <span className={styles.selectionInfo}>zaznaczonych: {selection.length}</span>}
                {edgeSelection.length > 0 && <span className={styles.selectionInfo}>konektorów: {edgeSelection.length}</span>}
              </div>
              <Canvas readOnly={Boolean(readOnly)} />
              <LayersPanel readOnly={Boolean(readOnly)} />
            </main>
            <PropertiesPanel readOnly={Boolean(readOnly)} />
          </div>

          {shareOpen && <ShareDialog />}
          {revisionsOpen && <RevisionsDialog />}
          {exportOpen && <ExportDialog />}
          {settingsOpen && <SettingsDialog />}
        </>
      ) : (
        <ProjectsHome />
      )}
    </div>
  );
}