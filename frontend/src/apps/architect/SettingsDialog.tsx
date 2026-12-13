import { useState } from 'react';
import { ARCHITECT_GRID_SIZES } from '@note/shared/manifest';
import { formatStamp } from '../../shared/format';
import { useArchitect } from './architectStore';
import { ARCHITECT_THEMES, type ArchitectTheme } from './theme';
import { TEMPLATES } from './templates';
import styles from './Dialogs.module.css';

/**
 * Ustawienia projektu i widoku: nazwa, opis, lista diagramów (nowy z szablonu,
 * zmiana nazwy, usuwanie), siatka, przyciąganie, motyw i minimapa.
 */
export function SettingsDialog() {
  const project = useArchitect((state) => state.project);
  const diagrams = useArchitect((state) => state.diagrams);
  const data = useArchitect((state) => state.data);
  const diagramId = useArchitect((state) => state.diagramId);
  const patchProject = useArchitect((state) => state.patchProject);
  const createDiagram = useArchitect((state) => state.createDiagram);
  const renameDiagram = useArchitect((state) => state.renameDiagram);
  const removeDiagram = useArchitect((state) => state.removeDiagram);
  const openDiagram = useArchitect((state) => state.openDiagram);
  const setSettingsOpen = useArchitect((state) => state.setSettingsOpen);
  const theme = useArchitect((state) => state.theme);
  const setTheme = useArchitect((state) => state.setTheme);

  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [newDiagram, setNewDiagram] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!project || !data) return null;
  const readOnly = project.role === 'read';

  const setView = (patch: Partial<import('../../api/types').ArchitectDiagramData['view']>) => {
    const commit = useArchitect.getState().commit;
    commit({ ...data, view: { ...data.view, ...patch } });
  };

  return (
    <div className={styles.backdrop} data-testid="settings-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Ustawienia projektu">
        <h2>Ustawienia: {project.name}</h2>

        <h3>Projekt</h3>
        <label className={styles.fieldLabel}>
          Nazwa
          <input value={name} disabled={readOnly} onChange={(event) => setName(event.target.value)} maxLength={200} />
        </label>
        <label className={styles.fieldLabel}>
          Opis
          <textarea rows={2} value={description} disabled={readOnly} onChange={(event) => setDescription(event.target.value)} maxLength={2000} />
        </label>
        {!readOnly && (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={async () => {
                try {
                  await patchProject({ name: name.trim() || project.name, description: description.trim() });
                } catch {
                  setError('Nie udało się zapisać ustawień projektu.');
                }
              }}
            >
              Zapisz projekt
            </button>
          </div>
        )}

        <h3>Diagramy ({diagrams.length})</h3>
        <ul className={styles.list}>
          {diagrams.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`${styles.diagramName} ${item.id === diagramId ? styles.diagramNameActive : ''}`}
                onClick={() => void openDiagram(item.id)}
              >
                {item.name} {item.id === diagramId ? '· otwarty' : ''}
              </button>
              <span className={styles.owner}>v{item.rev} · {formatStamp(item.updated_at)}</span>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    className={styles.danger}
                    onClick={() => {
                      const next = window.prompt('Nowa nazwa diagramu:', item.name);
                      if (next !== null && next.trim() !== '') void renameDiagram(item.id, next.trim());
                    }}
                  >
                    Zmień nazwę
                  </button>
                  {diagrams.length > 1 && (
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={() => {
                        if (window.confirm(`Usunąć diagram „${item.name}"? Tej operacji nie cofniesz.`)) {
                          void removeDiagram(item.id);
                        }
                      }}
                    >
                      Usuń
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        {!readOnly && (
          <div className={styles.row}>
            <input
              placeholder="Nazwa nowego diagramu…"
              value={newDiagram}
              maxLength={200}
              onChange={(event) => setNewDiagram(event.target.value)}
            />
            <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} aria-label="Szablon">
              <option value="">— pusty —</option>
              {TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={styles.primary}
              onClick={async () => {
                try {
                  await createDiagram(newDiagram, '', templateId || undefined);
                  setNewDiagram('');
                } catch {
                  setError('Nie udało się utworzyć diagramu.');
                }
              }}
            >
              Dodaj
            </button>
          </div>
        )}

        <h3>Widok</h3>
        <div className={styles.row}>
          <label className={styles.check}>
            <input type="checkbox" checked={data.view.grid} onChange={(event) => setView({ grid: event.target.checked })} />
            Siatka
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={data.view.snap} onChange={(event) => setView({ snap: event.target.checked })} />
            Przyciąganie do siatki
          </label>
          <label className={styles.check}>
            Motyw
            <select value={theme} onChange={(event) => setTheme(event.target.value as ArchitectTheme)}>
              {ARCHITECT_THEMES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.check}>
            Siatka co
            <select value={data.view.grid_size} onChange={(event) => setView({ grid_size: Number(event.target.value) })}>
              {ARCHITECT_GRID_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.ghost} onClick={() => setSettingsOpen(false)}>
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}