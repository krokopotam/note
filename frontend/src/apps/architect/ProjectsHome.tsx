import { useState } from 'react';
import { useContextMenu } from '../../shell/contextMenuStore';
import { formatStamp } from '../../shared/format';
import { useArchitect } from './architectStore';
import { TEMPLATES } from './templates';
import styles from './ProjectsHome.module.css';

/**
 * Ekran startowy: siatka projektów z wyszukiwarką, sortem i filtrem. Nowy
 * projekt może od razu wznieść z szablonu (Three-Tier, mikroserwisy, C4…).
 */
export function ProjectsHome() {
  const projects = useArchitect((state) => state.projects);
  const status = useArchitect((state) => state.status);
  const error = useArchitect((state) => state.error);
  const query = useArchitect((state) => state.query);
  const sort = useArchitect((state) => state.sort);
  const filter = useArchitect((state) => state.filter);
  const newProjectOpen = useArchitect((state) => state.newProjectOpen);
  const setQuery = useArchitect((state) => state.setQuery);
  const setSort = useArchitect((state) => state.setSort);
  const setFilter = useArchitect((state) => state.setFilter);
  const setNewProjectOpen = useArchitect((state) => state.setNewProjectOpen);
  const openProject = useArchitect((state) => state.openProject);
  const removeProject = useArchitect((state) => state.removeProject);
  const duplicateProject = useArchitect((state) => state.duplicateProject);
  const toggleFavorite = useArchitect((state) => state.toggleFavorite);
  const patchProject = useArchitect((state) => state.patchProject);

  return (
    <div className={styles.home} data-testid="projects-home">
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>NOTE Architect</h1>
          <p className={styles.subtitle}>Projektowanie architektury systemów IT</p>
        </div>
        <button type="button" className={styles.primary} onClick={() => setNewProjectOpen(true)}>
          + Nowy projekt
        </button>
      </header>

      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          placeholder="Szukaj projektów…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Szukaj projektów"
        />
        <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sortowanie">
          <option value="updated_desc">Ostatnio zmienione</option>
          <option value="updated_asc">Najdawniej zmienione</option>
          <option value="created_desc">Nowo utworzone</option>
          <option value="name_asc">Nazwa A→Z</option>
          <option value="name_desc">Nazwa Z→A</option>
        </select>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filtr">
          <option value="active">Aktywne</option>
          <option value="favorites">Ulubione</option>
          <option value="archived">Archiwalne</option>
          <option value="all">Wszystkie</option>
        </select>
      </div>

      {status === 'error' && <p className={styles.error}>{error}</p>}

      {status === 'ready' && projects.length === 0 && (
        <div className={styles.empty}>
          <p>{query === '' ? 'Nie masz jeszcze żadnego projektu.' : 'Nic nie pasuje do wyszukiwania.'}</p>
          <button type="button" className={styles.primary} onClick={() => setNewProjectOpen(true)}>
            Załóż pierwszy projekt
          </button>
        </div>
      )}

      <div className={styles.grid}>
        {projects.map((project) => (
          <article
            key={project.id}
            className={styles.card}
            data-project-id={project.id}
            onDoubleClick={() => void openProject(project.id)}
            onContextMenu={(event) => {
              event.preventDefault();
              useContextMenu.getState().open(event.clientX, event.clientY, [
                { id: 'open', label: 'Otwórz', run: () => void openProject(project.id) },
                { id: 'fav', label: project.favorite ? 'Usuń z ulubionych' : 'Ulubione', run: () => void toggleFavorite(project.id) },
                {
                  id: 'rename',
                  label: 'Zmień nazwę…',
                  run: () => {
                    const name = window.prompt('Nazwa projektu:', project.name);
                    if (name !== null && name.trim() !== '') void patchProject({ name: name.trim() });
                  },
                },
                { id: 'dup', label: 'Duplikuj', run: () => void duplicateProject(project.id) },
                {
                  id: 'archive',
                  label: project.archived ? 'Przywróć' : 'Archiwizuj',
                  run: () => void patchProject({ archived: !project.archived }),
                },
                {
                  id: 'delete',
                  label: 'Usuń',
                  danger: true,
                  run: () => {
                    if (window.confirm(`Usunąć projekt „${project.name}" wraz z wszystkimi diagramami?`)) {
                      void removeProject(project.id);
                    }
                  },
                },
              ]);
            }}
          >
            <div className={styles.cardHead}>
              <button type="button" className={styles.cardTitle} onClick={() => void openProject(project.id)}>
                {project.name}
              </button>
              <button
                type="button"
                className={styles.star}
                onClick={() => void toggleFavorite(project.id)}
                title={project.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
              >
                {project.favorite ? '★' : '☆'}
              </button>
            </div>
            {project.description !== '' && <p className={styles.cardDesc}>{project.description}</p>}
            <div className={styles.cardMeta}>
              <span>{project.diagram_count} diagramów</span>
              <span>·</span>
              <span>
                {project.member_count === 1 ? 'tylko Ty' : `${project.member_count} osób`}
              </span>
              {project.role !== 'owner' && <span className={styles.role}>{project.role === 'edit' ? 'edycja' : 'podgląd'}</span>}
              {project.archived && <span className={styles.archived}>archiwalny</span>}
            </div>
            <div className={styles.cardDate}>Zmieniono {formatStamp(project.updated_at)}</div>
          </article>
        ))}
      </div>

      {newProjectOpen && <NewProjectDialog />}
    </div>
  );
}

/** Dialog nowego projektu: nazwa, opis i opcjonalny szablon startowy. */
function NewProjectDialog() {
  const createProject = useArchitect((state) => state.createProject);
  const setNewProjectOpen = useArchitect((state) => state.setNewProjectOpen);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    try {
      await createProject(name, description, templateId || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się założyć projektu.');
      setBusy(false);
    }
  };

  return (
    <div className={styles.backdrop} data-testid="new-project-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Nowy projekt">
        <h2>Nowy projekt</h2>
        <label>
          Nazwa
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} autoFocus placeholder="np. Architektura sklepu" />
        </label>
        <label>
          Opis
          <textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} />
        </label>
        <label>
          Szablon startowy (opcjonalnie)
          <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            <option value="">— pusty diagram —</option>
            {TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>
                {template.label}
              </option>
            ))}
          </select>
        </label>
        {TEMPLATES.find((template) => template.id === templateId) && (
          <p className={styles.templateDesc}>{TEMPLATES.find((template) => template.id === templateId)!.description}</p>
        )}
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" onClick={() => setNewProjectOpen(false)} disabled={busy}>
            Anuluj
          </button>
          <button type="button" className={styles.primary} onClick={() => void submit()} disabled={busy}>
            {busy ? 'Zakładam…' : 'Utwórz projekt'}
          </button>
        </div>
      </div>
    </div>
  );
}

