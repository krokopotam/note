import { useRef, useState } from 'react';
import { architectApi } from './architectApi';
import { normalizeData } from './model';
import { buildSvg, downloadBlob, parseProjectJson, printSvg, projectToJson, svgToPngBlob } from './exporters';
import { useArchitect } from './architectStore';
import styles from './Dialogs.module.css';

/**
 * Eksport i import: PNG (skala 1×/2×/3×), SVG, JSON diagramu i JSON całego
 * projektu. Import wita się z walidacją — plik bez poznanego kształtu zostaje
 * odrzucony komunikatem, nie „jakoś się wczyta".
 */
export function ExportDialog() {
  const data = useArchitect((state) => state.data);
  const diagram = useArchitect((state) => state.diagram);
  const project = useArchitect((state) => state.project);
  const diagrams = useArchitect((state) => state.diagrams);
  const setExportOpen = useArchitect((state) => state.setExportOpen);
  const createProject = useArchitect((state) => state.createProject);

  const [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!data || !diagram) return null;
  const slug = (diagram.name || 'diagram').replace(/[^a-z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+/gi, '-').toLowerCase();

  const doPng = async () => {
    setBusy(true);
    setError(null);
    try {
      const svg = buildSvg(data, { background: '#ffffff' });
      const blob = await svgToPngBlob(svg, scale);
      if (!blob) {
        setError('Przeglądarka nie pozwoliła zrasteryzować obrazu.');
      } else {
        downloadBlob(blob, `${slug}.png`);
      }
    } finally {
      setBusy(false);
    }
  };

  const doSvg = () => {
    const svg = buildSvg(data, { background: '#ffffff' });
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}.svg`);
  };

  const doJson = () => {
    const json = projectToJson({ name: diagram.name, description: diagram.description, diagrams: [{ name: diagram.name, description: diagram.description, data }] });
    downloadBlob(new Blob([json], { type: 'application/json' }), `${slug}.json`);
  };

  const doProjectJson = async () => {
    // Eksport CAŁEGO projektu: każdy diagram dociągany po kolei (dane bywają ciężkie).
    setBusy(true);
    setError(null);
    try {
      const collected = [];
      for (const item of diagrams) {
        const detail = await architectApi.diagram(project!.id, item.id);
        collected.push({ name: detail.diagram.name, description: detail.diagram.description, data: detail.data });
      }
      const json = projectToJson({ name: project!.name, description: project!.description, diagrams: collected });
      downloadBlob(new Blob([json], { type: 'application/json' }), `${(project!.name || 'projekt').replace(/\s+/g, '-')}.json`);
    } catch {
      setError('Nie udało się zebrać diagramów projektu.');
    } finally {
      setBusy(false);
    }
  };

  const doPrint = () => {
    const svg = buildSvg(data, { background: '#ffffff' });
    if (!printSvg(svg)) setError('Przeglądarka zablokowała nowe okno — zezwól na wyskakujące okna dla druku.');
  };

  const onImportFile = async (file: File) => {
    setError(null);
    const text = await file.text();
    const parsed = parseProjectJson(text);
    if (!parsed) {
      setError('To nie jest plik projektu NOTE Architect (oczekiwano formatu note-architect-project).');
      return;
    }
    const first = parsed.diagrams[0];
    const normalized = first ? normalizeData(first.data) : null;
    if (first && !normalized) {
      setError('Diagram w pliku ma nieobsługiwany format wersji.');
      return;
    }
    try {
      await createProject(parsed.name, parsed.description);
      // Szablony/import wchodzą jako treść pierwszego diagramu nowego projektu.
      if (first && normalized) {
        const state = useArchitect.getState();
        state.commit(normalized);
      }
      setExportOpen(false);
    } catch {
      setError('Nie udało się zaimportować projektu.');
    }
  };

  return (
    <div className={styles.backdrop} data-testid="export-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Eksport i import">
        <h2>Eksport: {diagram.name}</h2>

        <h3>Obraz</h3>
        <div className={styles.row}>
          <select value={scale} onChange={(event) => setScale(Number(event.target.value))} aria-label="Skala PNG">
            <option value={1}>PNG 1×</option>
            <option value={2}>PNG 2×</option>
            <option value={3}>PNG 3×</option>
          </select>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void doPng()}>
            Pobierz PNG
          </button>
          <button type="button" className={styles.ghost} onClick={doSvg}>
            Pobierz SVG
          </button>
        </div>

        <h3>Dane</h3>
        <div className={styles.row}>
          <button type="button" className={styles.ghost} onClick={doJson}>
            JSON diagramu
          </button>
          <button type="button" className={styles.ghost} disabled={busy} onClick={() => void doProjectJson()}>
            JSON całego projektu
          </button>
        </div>

        <h3>Druk</h3>
        <div className={styles.row}>
          <button type="button" className={styles.ghost} onClick={doPrint}>
            Drukuj diagram (A4/A3 w oknie druku)
          </button>
        </div>

        <h3>Import</h3>
        <div className={styles.row}>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onImportFile(file);
              event.target.value = '';
            }}
          />
          <button type="button" className={styles.ghost} onClick={() => fileRef.current?.click()}>
            Wczytaj projekt z pliku JSON…
          </button>
        </div>
        <p className={styles.hint}>Import tworzy nowy projekt z diagramami z pliku — istniejące projekty zostają nietknięte.</p>

        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.ghost} onClick={() => setExportOpen(false)}>
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}