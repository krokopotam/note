import { useEffect, useState } from 'react';
import { useIcePanel } from './icepanelStore';
import { ICEPANEL_TEMPLATES } from './templates';
import styles from './ProjectsHome.module.css';

/**
 * Ekran startowy IcePanel: lista projektów (moje + udostępnione), szukajka,
 * filtry i zakładanie nowego — z szablonem C4, który tworzy PRAWDZIWE obiekty
 * modelu (elementy, relacje, widoki), a nie płaski rysunek.
 */
export function ProjectsHome() {
  const status = useIcePanel((state) => state.status);
  const error = useIcePanel((state) => state.error);
  const projects = useIcePanel((state) => state.projects);
  const listLoaded = useIcePanel((state) => state.listLoaded);
  const query = useIcePanel((state) => state.query);
  const filter = useIcePanel((state) => state.filter);
  const newProjectOpen = useIcePanel((state) => state.newProjectOpen);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('');

  useEffect(() => {
    if (newProjectOpen) {
      setName('');
      setDescription('');
      setTemplateId('');
    }
  }, [newProjectOpen]);

  if (status === 'loading' && !listLoaded) return <div className={styles.loading}>Wczytywanie projektów…</div>;
  if (status === 'error' && projects.length === 0) {
    // Chwilowa awaria sieci nie może być wyrokiem: człowiek dostaje powtórkę.
    return (
      <div className={styles.loading} data-testid="projects-error">
        <p>{error}</p>
        <button type="button" className={styles.primary} onClick={() => void useIcePanel.getState().init()}>
          Spróbuj ponownie
        </button>
      </div>
    );
  }

  return (
    <div className={styles.home} data-testid="projects-home">
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>NOTE IcePanel</h1>
          <p className={styles.subtitle}>
            Modelowanie architektury C4: jeden model systemu, wiele widoków — od kontekstu po kod.
          </p>
        </div>
        <button
          type="button"
          className={styles.primary}
          onClick={() => useIcePanel.getState().setNewProjectOpen(true)}
        >
          Nowy projekt
        </button>
      </header>

      <div className={styles.controls}>
        <input
          type="search"
          className={styles.search}
          placeholder="Szukaj projektów…"
          value={query}
          onChange={(event) => useIcePanel.getState().setQuery(event.target.value)}
          aria-label="Szukaj projektów"
        />
        <div className={styles.filters}>
          {(
            [
              ['active', 'Aktywne'],
              ['archived', 'Archiwum'],
              ['favorites', 'Ulubione'],
              ['all', 'Wszystkie'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? styles.filterActive : styles.filter}
              onClick={() => useIcePanel.getState().setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {projects.length === 0 ? (
        <p className={styles.empty}>
          {query.trim() !== ''
            ? 'Żaden projekt nie pasuje.'
            : 'Nie masz jeszcze projektów. Załóż pierwszy — pusty model albo z szablonu C4.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {projects.map((project) => (
            <li key={project.id} className={styles.item}>
              <button
                type="button"
                className={styles.itemMain}
                onClick={() => void useIcePanel.getState().openProject(project.id)}
              >
                <span className={styles.itemName}>
                  {project.favorite && <span title="Ulubione">★ </span>}
                  {project.name}
                  {project.archived && <span className={styles.badge}>archiwum</span>}
                </span>
                <span className={styles.itemMeta}>
                  {project.view_count} widoków · {project.member_count === 1 ? 'tylko ty' : `${project.member_count} osób`} ·{' '}
                  {project.role === 'owner' ? 'właściciel' : project.role === 'edit' ? 'editor' : 'podgląd'}
                </span>
                {project.description !== '' && <span className={styles.itemDesc}>{project.description}</span>}
              </button>
              <div className={styles.itemActions}>
                <button
                  type="button"
                  title={project.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
                  onClick={() => void useIcePanel.getState().toggleFavorite(project.id)}
                >
                  {project.favorite ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  title="Duplikuj projekt"
                  onClick={() => void useIcePanel.getState().duplicateProject(project.id)}
                >
                  ⧉
                </button>
                {project.role === 'owner' && (
                  <button
                    type="button"
                    className={styles.danger}
                    title="Usuń projekt"
                    onClick={() => {
                      if (window.confirm(`Usunąć projekt „${project.name}"? Tej operacji nie da się cofnąć.`)) {
                        void useIcePanel.getState().removeProject(project.id);
                      }
                    }}
                  >
                    🗑
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {newProjectOpen && (
        <div className={styles.overlay} data-testid="new-project-dialog">
          <div className={styles.dialog} role="dialog" aria-label="Nowy projekt">
            <h2>Nowy projekt</h2>
            <label className={styles.field}>
              <span>Nazwa</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="np. Architektura sklepu"
                autoFocus
              />
            </label>
            <label className={styles.field}>
              <span>Opis</span>
              <textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Szablon C4 (opcjonalnie)</span>
              <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                <option value="">— pusty model —</option>
                {ICEPANEL_TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
            {templateId !== '' && (
              <p className={styles.templateHint}>
                {ICEPANEL_TEMPLATES.find((template) => template.id === templateId)?.description}
              </p>
            )}
            <div className={styles.dialogActions}>
              <button type="button" onClick={() => useIcePanel.getState().setNewProjectOpen(false)}>
                Anuluj
              </button>
              <button
                type="button"
                className={styles.primary}
                onClick={() => void useIcePanel.getState().createProject(name, description, templateId || undefined)}
              >
                Utwórz projekt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
