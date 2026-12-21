import { useEffect } from 'react';
import { flushIcePanelSave, ICEPANEL_SYNC, useIcePanel } from './icepanelStore';
import { Canvas } from './Canvas';
import { DependenciesDialog, ExportDialog, RevisionsDialog, SettingsDialog, ShareDialog } from './Dialogs';
import { Explorer } from './Explorer';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsHome } from './ProjectsHome';
import { breadcrumbPath, LEVEL_LABELS, validateModel } from './model';
import type { AppProps } from '../../shell/registry';
import styles from './IcePanelApp.module.css';

/**
 * NOTE IcePanel — okno aplikacji: górny pasek z okruszkami nawigacji C4,
 * eksplorator architektury z lewej, płótno widoku na środku, inspektor
 * właściwości z prawej. Ten plik tylko tłumaczy kliknięcia i skróty na akcje
 * store'u; model, wywód widoku i synchronizacja mają własne moduły.
 *
 * Zegarów tutaj nie ma: polling zmian odpala efekt komponentu, więc zamknięcie
 * okna zatrzymuje ruch bez wiedzy store'u.
 */
export function IcePanelApp(_props: AppProps) {
  const status = useIcePanel((state) => state.status);
  const error = useIcePanel((state) => state.error);
  const project = useIcePanel((state) => state.project);
  const view = useIcePanel((state) => state.view);
  const model = useIcePanel((state) => state.model);
  const saveStates = useIcePanel((state) => `${state.modelSaveState}|${state.viewSaveState}`);
  const modelConflict = useIcePanel((state) => state.modelConflict);
  const viewConflict = useIcePanel((state) => state.viewConflict);
  const navigationError = useIcePanel((state) => state.navigationError);
  const canUndo = useIcePanel((state) => state.canUndo);
  const canRedo = useIcePanel((state) => state.canRedo);
  const tool = useIcePanel((state) => state.tool);
  const navStack = useIcePanel((state) => state.navStack);
  const shareOpen = useIcePanel((state) => state.shareOpen);
  const exportOpen = useIcePanel((state) => state.exportOpen);
  const settingsOpen = useIcePanel((state) => state.settingsOpen);
  const dependenciesOpen = useIcePanel((state) => state.dependenciesOpen);
  const revisionsOpen = useIcePanel((state) => state.revisionsOpen);

  useEffect(() => {
    void useIcePanel.getState().init();
    return flushIcePanelSave;
  }, []);

  // Synchronizacja: pytanie o zmiany co ~2,5 s — jak w Workspace i Architect,
  // bez gniazda. Zakładka w tle nie pyta wcale.
  useEffect(() => {
    if (!project) return undefined;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void useIcePanel.getState().poll();
    }, ICEPANEL_SYNC.pollMs);
    void useIcePanel.getState().poll();
    return () => clearInterval(interval);
  }, [project]);

  // Skróty klawiszowe — tylko gdy fokus nie stoi w polu tekstowym.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      const state = useIcePanel.getState();
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const readOnlyNow = state.project?.role === 'read';
      if (readOnlyNow && mod && (key === 'z' || key === 'y' || key === 's')) return;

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
        void state.saveModelNow();
        void state.saveViewNow();
        return;
      }
      if (mod && key === 'a') {
        event.preventDefault();
        if (state.model) state.setSelection(state.model.elements.map((element) => element.id));
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !readOnlyNow) {
        if (state.selection.length > 0) {
          event.preventDefault();
          state.removeElements(state.selection);
        } else if (state.relationSelection !== null) {
          event.preventDefault();
          state.removeRelationFromModel(state.relationSelection);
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
      if ((event.key === '=' || event.key === '+') && state.model) {
        state.setViewport({ ...state.viewport, zoom: Math.min(3, state.viewport.zoom * 1.2) });
        return;
      }
      if (event.key === '-' && state.model) {
        state.setViewport({ ...state.viewport, zoom: Math.max(0.15, state.viewport.zoom / 1.2) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const readOnly = project?.role === 'read';
  const issues = model ? validateModel(model) : [];
  const crumbs = model && view ? breadcrumbPath(model, view.focus_id) : [];

  return (
    <div className={styles.app} data-testid="icepanel-app">
      {status === 'loading' && !project && <div className={styles.loading}>Wczytywanie projektów…</div>}
      {status === 'error' && !project && <div className={styles.loading}>{error}</div>}

      {project ? (
        <>
          <header className={styles.topBar} data-testid="icepanel-topbar">
            <button
              type="button"
              className={styles.back}
              onClick={() => void useIcePanel.getState().closeProject()}
              title="Wróć do projektów"
            >
              ‹ Projekty
            </button>
            <div className={styles.titleBlock}>
              <span className={styles.appName}>NOTE IcePanel</span>
              <button
                type="button"
                className={styles.projectName}
                title="Ustawienia projektu"
                onClick={() => useIcePanel.getState().setSettingsOpen(true)}
              >
                {project.name}
              </button>
            </div>

            <nav className={styles.crumbs} aria-label="Okruszki C4" data-testid="breadcrumbs">
              <button type="button" onClick={() => void useIcePanel.getState().openBreadcrumb(null)}>
                Krajobraz
              </button>
              {crumbs.map((crumb) => (
                <span key={crumb.id} className={styles.crumb}>
                  <span className={styles.crumbSep}>/</span>
                  <button type="button" onClick={() => void useIcePanel.getState().openBreadcrumb(crumb.id)}>
                    {crumb.name || crumb.id}
                  </button>
                </span>
              ))}
            </nav>

            {view && (
              <span className={styles.levelBadge} data-testid="level-badge">
                {LEVEL_LABELS[view.level] ?? view.level}
              </span>
            )}

            <span className={`${styles.saveState} ${styles[saveStates.split('|')[0]]}`} data-testid="save-state">
              <span title="Model">
                {saveStates.split('|')[0] === 'saved' && '✓'}
                {saveStates.split('|')[0] === 'dirty' && '●'}
                {saveStates.split('|')[0] === 'saving' && '…'}
                {saveStates.split('|')[0] === 'conflict' && '⚠'}
                {saveStates.split('|')[0] === 'error' && '⚠'}
              </span>
              <span title="Widok">
                {saveStates.split('|')[1] === 'saved' && '✓'}
                {saveStates.split('|')[1] === 'dirty' && '●'}
                {saveStates.split('|')[1] === 'saving' && '…'}
                {saveStates.split('|')[1] === 'conflict' && '⚠'}
                {saveStates.split('|')[1] === 'error' && '⚠'}
              </span>
            </span>

            <div className={styles.spacer} />

            {issues.length > 0 && (
              <span className={styles.issueBadge} title={`${issues.length} uwag walidacji C4`}>
                ⚠ {issues.length}
              </span>
            )}
            <button
              type="button"
              className={styles.iconButton}
              disabled={Boolean(readOnly) || !canUndo}
              onClick={() => useIcePanel.getState().undo()}
              title="Cofnij (Ctrl+Z)"
            >
              ↶
            </button>
            <button
              type="button"
              className={styles.iconButton}
              disabled={Boolean(readOnly) || !canRedo}
              onClick={() => useIcePanel.getState().redo()}
              title="Ponów (Ctrl+Y)"
            >
              ↷
            </button>
            <button
              type="button"
              className={styles.iconButton}
              disabled={Boolean(readOnly)}
              onClick={() => {
                void useIcePanel.getState().saveModelNow();
                void useIcePanel.getState().saveViewNow();
              }}
              title="Zapisz (Ctrl+S)"
            >
              💾
            </button>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => useIcePanel.getState().setDependenciesOpen(true)}
              title="Dependency Explorer"
            >
              🕸
            </button>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => useIcePanel.getState().openExport()}
              title="Eksport i dokumentacja"
            >
              ⤓
            </button>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => void useIcePanel.getState().openShare()}
              title="Udostępnij projekt"
            >
              📣
            </button>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => useIcePanel.getState().setSettingsOpen(true)}
              title="Ustawienia projektu"
            >
              ⚙
            </button>
          </header>

          {navigationError && (
            <div className={styles.banners} data-testid="navigation-error">
              <div className={styles.bannerWarn}>{navigationError}</div>
            </div>
          )}

          {(modelConflict || viewConflict) && (
            <div className={styles.banners} data-testid="banners">
              {modelConflict && (
                <div className={styles.bannerWarn}>
                  Ktoś zapisał nowszą wersję modelu.{' '}
                  {!readOnly && (
                    <button type="button" onClick={() => void useIcePanel.getState().resolveModelConflict('overwrite')}>
                      Nadpisz modelem
                    </button>
                  )}{' '}
                  <button type="button" onClick={() => void useIcePanel.getState().resolveModelConflict('theirs')}>
                    Wczytaj ich model
                  </button>
                </div>
              )}
              {viewConflict && (
                <div className={styles.bannerWarn}>
                  Ktoś zapisał nowszą wersję widoku.{' '}
                  {!readOnly && (
                    <button type="button" onClick={() => void useIcePanel.getState().resolveViewConflict('overwrite')}>
                      Nadpisz widokiem
                    </button>
                  )}{' '}
                  <button type="button" onClick={() => void useIcePanel.getState().resolveViewConflict('theirs')}>
                    Wczytaj ich widok
                  </button>
                </div>
              )}
            </div>
          )}

          <div className={styles.body}>
            {!readOnly && <Explorer readOnly={false} />}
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
                    className={tool === value ? styles.toolActive : styles.toolButton}
                    disabled={readOnly && value !== 'select'}
                    onClick={() => useIcePanel.getState().setTool(value)}
                    title={label}
                  >
                    {glyph}
                  </button>
                ))}
                <span className={styles.toolHint}>
                  {tool === 'connect'
                    ? 'Przeciągnij z elementu na element, żeby utworzyć relację.'
                    : 'Dwuklik w element zagłębia się w jego architekturę C4.'}
                </span>
                <div className={styles.spacer} />
                <button
                  type="button"
                  className={styles.toolButton}
                  onClick={() => useIcePanel.getState().requestFitView()}
                  title="Dopasuj widok (0)"
                >
                  ⤢
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    className={styles.toolButton}
                    onClick={() => useIcePanel.getState().autoArrange()}
                    title="Rozmieść automatycznie"
                  >
                    ✦
                  </button>
                )}
                {view && (
                  <button
                    type="button"
                    className={styles.toolButton}
                    onClick={() => void useIcePanel.getState().goUp()}
                    title="Poziom wyżej"
                  >
                    ⬉
                  </button>
                )}
                {navStack.length > 0 && (
                  <button
                    type="button"
                    className={styles.toolButton}
                    onClick={() => void useIcePanel.getState().goBack()}
                    title="Wróć"
                  >
                    ←
                  </button>
                )}
              </div>
              <Canvas readOnly={Boolean(readOnly)} />
            </main>
            <PropertiesPanel readOnly={Boolean(readOnly)} />
          </div>

          {shareOpen && <ShareDialog />}
          {exportOpen && <ExportDialog />}
          {settingsOpen && <SettingsDialog />}
          {dependenciesOpen && <DependenciesDialog />}
          {revisionsOpen && <RevisionsDialog />}
        </>
      ) : (
        <ProjectsHome />
      )}
    </div>
  );
}
