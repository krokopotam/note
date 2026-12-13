import { useState } from 'react';
import { formatStamp } from '../../shared/format';
import { useArchitect } from './architectStore';
import styles from './Dialogs.module.css';

/**
 * Historia wersji diagramu: ostatnie N zapisów z autorem i rozmiarem.
 * Przywrócenie wersji to też zapis (bieżąca treść chowa się do historii),
 * więc nic nie ginie przez omyłkę.
 */
export function RevisionsDialog() {
  const revisions = useArchitect((state) => state.revisions);
  const diagram = useArchitect((state) => state.diagram);
  const restoreRevision = useArchitect((state) => state.restoreRevision);
  const closeRevisions = useArchitect((state) => state.closeRevisions);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className={styles.backdrop} data-testid="revisions-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Historia wersji">
        <h2>Wersje: {diagram?.name ?? 'diagram'}</h2>
        {revisions.length === 0 && <p className={styles.hint}>Brak zapisanych wersji — historia rusza po pierwszym zapisie.</p>}
        {revisions.length > 0 && (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Wersja</th>
                <th>Zapisana przez</th>
                <th>Data</th>
                <th>Rozmiar</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {revisions.map((revision) => (
                <tr key={revision.id}>
                  <td>v{revision.rev}</td>
                  <td>{revision.saved_by_name ?? '—'}</td>
                  <td>{formatStamp(revision.created_at)}</td>
                  <td>{Math.max(1, Math.round(revision.size / 1024))} kB</td>
                  <td>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={async () => {
                        setBusy(revision.id);
                        setError(null);
                        try {
                          await restoreRevision(revision.id);
                        } catch {
                          setError('Nie udało się przywrócić wersji.');
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      {busy === revision.id ? 'Przywracam…' : 'Przywróć'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error && <p className={styles.error}>{error}</p>}
        <p className={styles.hint}>Serwer trzyma ostatnie 30 wersji każdego diagramu; starsze są przycinane przy zapisie.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.ghost} onClick={closeRevisions}>
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}