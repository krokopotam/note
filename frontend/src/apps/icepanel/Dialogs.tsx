import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useIcePanel } from './icepanelStore';
import { buildHtml, buildMarkdown, downloadTextFile, parseProjectImport, projectExport } from './documentation';
import { dependentsOf, dependenciesOf, KIND_LABELS, orphansOf, communicationPath } from './model';
import styles from './Dialogs.module.css';

/**
 * Dialogi okna IcePanel: udostępnianie (role jak w Workspace/Architekt),
 * eksport dokumentacji (Markdown + druk/PDF + JSON), historia wersji (model
 * i widok) oraz ustawienia projektu z listą widoków.
 */

function Overlay({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId: string }) {
  return (
    <div className={styles.overlay} data-testid={testId}>
      <div className={styles.dialog} role="dialog" aria-label={title}>
        <header className={styles.header}>
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Zamknij">
            ×
          </button>
        </header>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
}

// --- udostępnianie ----------------------------------------------------------------------------

export function ShareDialog() {
  const project = useIcePanel((state) => state.project);
  const members = useIcePanel((state) => state.members);
  const people = useIcePanel((state) => state.people);
  const [selected, setSelected] = useState('');
  const [permission, setPermission] = useState<'read' | 'edit'>('read');

  if (!project) return null;
  const memberIds = new Set(members.map((member) => member.user_id));
  const candidates = people.filter((person) => !memberIds.has(person.id));

  return (
    <Overlay title={`Udostępnianie — ${project.name}`} onClose={() => useIcePanel.getState().closeShare()} testId="share-dialog">
      <p className={styles.hint}>
        Zaproszone konto otworzy projekt ze swoją rolą. Rola wychodzi z bazy — nikt nie nada sobie jej ciałem
        żądania.
      </p>

      <table className={styles.table}>
        <thead>
          <tr>
            <th>Konto</th>
            <th>Rola</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{project.member_names[0] ?? 'ty (właściciel)'}</td>
            <td>właściciel</td>
          </tr>
          {members.map((member) => (
            <tr key={member.user_id}>
              <td>{member.username}</td>
              <td>
                {member.permission === 'edit' ? 'Editor' : 'Viewer'}{' '}
                {project.role === 'owner' && (
                  <button type="button" onClick={() => void useIcePanel.getState().revoke(member.user_id)}>
                    odwołaj
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {project.role === 'owner' && (
        <div className={styles.inviteRow}>
          <select value={selected} onChange={(event) => setSelected(event.target.value)} aria-label="Konto do zaproszenia">
            <option value="">— wybierz konto —</option>
            {candidates.map((person) => (
              <option key={person.id} value={person.id}>
                {person.username}
              </option>
            ))}
          </select>
          <select value={permission} onChange={(event) => setPermission(event.target.value as 'read' | 'edit')} aria-label="Rola">
            <option value="read">Viewer (tylko odczyt)</option>
            <option value="edit">Editor (może modelować)</option>
          </select>
          <button
            type="button"
            disabled={selected === ''}
            onClick={() => {
              void useIcePanel.getState().invite(Number(selected), permission);
              setSelected('');
            }}
          >
            Zaproś
          </button>
        </div>
      )}
    </Overlay>
  );
}

// --- eksport i dokumentacja -------------------------------------------------------------------------

export function ExportDialog() {
  const model = useIcePanel((state) => state.model);
  const project = useIcePanel((state) => state.project);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);

  if (!model || !project) return null;
  const readOnly = project.role === 'read';

  const close = () => useIcePanel.getState().setExportOpen(false);
  const markdown = buildMarkdown(model, project.name, project.description);

  const printPdf = () => {
    const html = buildHtml(model, project.name, project.description);
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = 'none';
    document.body.appendChild(frame);
    frame.contentDocument?.write(html);
    frame.contentDocument?.close();
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  };

  const onImportFile = async (file: File) => {
    if (readOnly) return;
    setImportError(null);
    const raw = await file.text();
    const parsed = parseProjectImport(raw);
    if (!parsed) {
      setImportError('To nie jest plik eksportu NOTE IcePanel.');
      return;
    }
    useIcePanel.getState().commitModel(parsed.model);
    close();
  };

  return (
    <Overlay title="Eksport i dokumentacja" onClose={close} testId="export-dialog">
      <p className={styles.hint}>
        Dokumentacja powstaje z modelu w chwili eksportu — model pozostaje jedynym źródłem prawdy.
      </p>
      <div className={styles.buttonRow}>
        <button
          type="button"
          onClick={() => downloadTextFile(`${slug(project.name)} — dokumentacja.md`, markdown)}
        >
          Pobierz Markdown
        </button>
        <button type="button" onClick={printPdf}>
          Drukuj / zapisz PDF
        </button>
        <button
          type="button"
          onClick={() => downloadTextFile(`${slug(project.name)} — model.json`, projectExport(model, project.name), 'application/json')}
        >
          Pobierz model (JSON)
        </button>
        {!readOnly && (
          <>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Wczytaj model (JSON)…
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              data-testid="import-file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onImportFile(file);
                event.target.value = '';
              }}
            />
          </>
        )}
      </div>
      {importError !== null && <p className={styles.error}>{importError}</p>}
      <details className={styles.preview}>
        <summary>Podgląd dokumentacji</summary>
        <pre>{markdown}</pre>
      </details>
    </Overlay>
  );
}

// --- historia wersji ---------------------------------------------------------------------------------

export function RevisionsDialog() {
  const revisions = useIcePanel((state) => state.revisions);
  const target = useIcePanel((state) => state.revisionsTarget);
  const project = useIcePanel((state) => state.project);
  const readOnly = project?.role === 'read';

  return (
    <Overlay
      title={target === 'model' ? 'Historia wersji modelu' : 'Historia wersji widoku'}
      onClose={() => useIcePanel.getState().closeRevisions()}
      testId="revisions-dialog"
    >
      {revisions.length === 0 ? (
        <p className={styles.hint}>Brak zapisanych wersji — historia rośnie przy każdym zapisie.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Wersja</th>
              <th>Rozmiar</th>
              <th>Zapisana przez</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {revisions.map((revision) => (
              <tr key={revision.id}>
                <td>{revision.rev}</td>
                <td>{Math.max(1, Math.round(revision.size / 1024))} kB</td>
                <td>{revision.saved_by_name ?? '—'}</td>
                <td>
                  {!readOnly && (
                    <button type="button" onClick={() => void useIcePanel.getState().restoreRevision(revision.id)}>
                      Przywróć
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Overlay>
  );
}

// --- ustawienia projektu -------------------------------------------------------------------------------

export function SettingsDialog() {
  const project = useIcePanel((state) => state.project);
  const views = useIcePanel((state) => state.views);
  const model = useIcePanel((state) => state.model);
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [newViewName, setNewViewName] = useState('');

  if (!project) return null;
  const readOnly = project.role === 'read';

  return (
    <Overlay title="Ustawienia projektu" onClose={() => useIcePanel.getState().setSettingsOpen(false)} testId="settings-dialog">
      <label className={styles.field}>
        <span>Nazwa projektu</span>
        <input value={name} disabled={readOnly} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Opis</span>
        <textarea rows={3} value={description} disabled={readOnly} onChange={(event) => setDescription(event.target.value)} />
      </label>
      {!readOnly && (
        <button
          type="button"
          onClick={() => {
            void useIcePanel.getState().patchProject({ name, description });
            useIcePanel.getState().setSettingsOpen(false);
          }}
        >
          Zapisz projekt
        </button>
      )}
      {!readOnly && project.role === 'owner' && (
        <button
          type="button"
          className={styles.danger}
          onClick={() => {
            void useIcePanel.getState().patchProject({ archived: !project.archived });
            useIcePanel.getState().setSettingsOpen(false);
          }}
        >
          {project.archived ? 'Przywróć z archiwum' : 'Archiwizuj projekt'}
        </button>
      )}

      <h3 className={styles.section}>Widoki ({views.length})</h3>
      <ul className={styles.viewList}>
        {views.map((view) => (
          <li key={view.id}>
            <button
              type="button"
              className={styles.viewLink}
              onClick={() => {
                void useIcePanel.getState().openView(view.id);
                useIcePanel.getState().setSettingsOpen(false);
              }}
            >
              {view.name}
            </button>
            <span className={styles.viewMeta}>{view.level}</span>
            {!readOnly && (
              <button
                type="button"
                className={styles.danger}
                title="Usuń widok"
                onClick={() => void useIcePanel.getState().removeView(view.id)}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className={styles.inviteRow}>
          <input
            value={newViewName}
            placeholder="Nazwa nowego widoku"
            aria-label="Nazwa nowego widoku"
            onChange={(event) => setNewViewName(event.target.value)}
          />
          <button
            type="button"
            onClick={() => {
              if (newViewName.trim() === '') return;
              void useIcePanel.getState().createView(newViewName.trim());
              setNewViewName('');
              useIcePanel.getState().setSettingsOpen(false);
            }}
          >
            Utwórz widok
          </button>
        </div>
      )}

      <h3 className={styles.section}>Model</h3>
      <p className={styles.hint}>
        Elementów: {model?.elements.length ?? 0} · relacji: {model?.relations.length ?? 0}
      </p>
      <div className={styles.buttonRow}>
        <button type="button" onClick={() => void useIcePanel.getState().openRevisions('model')}>
          Historia wersji modelu
        </button>
        <button type="button" onClick={() => void useIcePanel.getState().openRevisions('view')}>
          Historia wersji widoku
        </button>
      </div>
    </Overlay>
  );
}

// --- dependency explorer ----------------------------------------------------------------------------------

export function DependenciesDialog() {
  const model = useIcePanel((state) => state.model);
  const selection = useIcePanel((state) => state.selection);
  const view = useIcePanel((state) => state.view);
  const [focusId, setFocusId] = useState(selection[0] ?? view?.focus_id ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [path, setPath] = useState<string[] | null>(null);

  if (!model) return null;
  const nameOf = (id: string) => model.elements.find((element) => element.id === id)?.name ?? id;
  const focus = model.elements.find((element) => element.id === focusId);

  const out = focus ? dependenciesOf(model, focus.id) : [];
  const inRel = focus ? dependentsOf(model, focus.id) : [];
  const orphans = orphansOf(model);

  return (
    <Overlay title="Dependency Explorer" onClose={() => useIcePanel.getState().setDependenciesOpen(false)} testId="dependencies-dialog">
      <label className={styles.field}>
        <span>Badany element</span>
        <select value={focusId} onChange={(event) => setFocusId(event.target.value)}>
          <option value="">— wybierz —</option>
          {model.elements.map((element) => (
            <option key={element.id} value={element.id}>
              {element.name || element.id} ({KIND_LABELS[element.kind] ?? element.kind})
            </option>
          ))}
        </select>
      </label>

      {focus && (
        <>
          <h3 className={styles.section}>Od czego zależy ({out.length})</h3>
          {out.length === 0 ? (
            <p className={styles.hint}>Ten element nie wysyła nic do innych.</p>
          ) : (
            <ul className={styles.depList}>
              {out.map((relation) => (
                <li key={relation.id}>
                  → {nameOf(relation.to)} <span className={styles.viewMeta}>({relation.type})</span>
                </li>
              ))}
            </ul>
          )}

          <h3 className={styles.section}>Kto korzysta z niego ({inRel.length})</h3>
          {inRel.length === 0 ? (
            <p className={styles.hint}>Nikt nie deklaruje zależności od tego elementu.</p>
          ) : (
            <ul className={styles.depList}>
              {inRel.map((relation) => (
                <li key={relation.id}>
                  ← {nameOf(relation.from)} <span className={styles.viewMeta}>({relation.type})</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <h3 className={styles.section}>Ścieżka komunikacji</h3>
      <div className={styles.inviteRow}>
        <select value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Od">
          <option value="">od…</option>
          {model.elements.map((element) => (
            <option key={element.id} value={element.id}>
              {element.name || element.id}
            </option>
          ))}
        </select>
        <select value={to} onChange={(event) => setTo(event.target.value)} aria-label="Do">
          <option value="">do…</option>
          {model.elements.map((element) => (
            <option key={element.id} value={element.id}>
              {element.name || element.id}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={from === '' || to === ''}
          onClick={() => setPath(communicationPath(model, from, to))}
        >
          Znajdź
        </button>
      </div>
      {path !== null && (
        <p className={styles.hint} data-testid="dependency-path">
          {path.length === 0
            ? 'Brak połączenia.'
            : path.map((id, index) => (
                <span key={id}>
                  {index > 0 && ' → '}
                  {nameOf(id)}
                </span>
              ))}
        </p>
      )}

      <h3 className={styles.section}>Elementy osierocone ({orphans.length})</h3>
      {orphans.length === 0 ? (
        <p className={styles.hint}>Każdy element ma co najmniej jedną relację.</p>
      ) : (
        <ul className={styles.depList}>
          {orphans.map((element) => (
            <li key={element.id}>{element.name || element.id}</li>
          ))}
        </ul>
      )}
    </Overlay>
  );
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replaceAll('ą', 'a')
      .replaceAll('ć', 'c')
      .replaceAll('ę', 'e')
      .replaceAll('ł', 'l')
      .replaceAll('ń', 'n')
      .replaceAll('ó', 'o')
      .replaceAll('ś', 's')
      .replaceAll('ź', 'z')
      .replaceAll('ż', 'z')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'model'
  );
}
