import { useState } from 'react';
import { useArchitect } from './architectStore';
import styles from './Dialogs.module.css';

/**
 * Udostępnianie projektu: lista osób z rolami, wyszukiwarka kont NOTE,
 * zapraszanie (Viewer/Editor) i odwoływanie dostępu. Panel jest widoczny dla
 * właściciela — reszta i tak dostaje 403 z backendu, bo kontrola uprawnień
 * mieszka po stronie serwera, a nie w tym oknie.
 */
export function ShareDialog() {
  const project = useArchitect((state) => state.project);
  const members = useArchitect((state) => state.members);
  const people = useArchitect((state) => state.people);
  const invite = useArchitect((state) => state.invite);
  const revoke = useArchitect((state) => state.revoke);
  const closeShare = useArchitect((state) => state.closeShare);

  const [query, setQuery] = useState('');
  const [permission, setPermission] = useState<'read' | 'edit'>('read');
  const [error, setError] = useState<string | null>(null);

  if (!project) return null;
  const isOwner = project.role === 'owner';
  const invited = new Set(members.map((member) => member.user_id));
  const candidates = people.filter(
    (person) => !invited.has(person.id) && person.username.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className={styles.backdrop} data-testid="share-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Udostępnianie projektu">
        <h2>Udostępnianie: {project.name}</h2>

        <h3>Osoby w projekcie</h3>
        <ul className={styles.list}>
          <li>
            <span className={styles.who}>{project.role === 'owner' ? 'Ty' : 'Właściciel'} (właściciel)</span>
            <span className={styles.owner}>pełna kontrola</span>
          </li>
          {members.map((member) => (
            <li key={member.user_id}>
              <span className={styles.who}>{member.username}</span>
              {isOwner ? (
                <>
                  <select
                    value={member.permission}
                    onChange={(event) =>
                      void invite(member.user_id, event.target.value as 'read' | 'edit').catch(() =>
                        setError('Nie udało się zmienić roli.'),
                      )
                    }
                  >
                    <option value="read">Viewer (tylko podgląd)</option>
                    <option value="edit">Editor (może rysować)</option>
                  </select>
                  <button type="button" className={styles.danger} onClick={() => void revoke(member.user_id)}>
                    Odwołaj dostęp
                  </button>
                </>
              ) : (
                <span className={styles.owner}>{member.permission === 'edit' ? 'edycja' : 'podgląd'}</span>
              )}
            </li>
          ))}
        </ul>

        {isOwner && (
          <>
            <h3>Zaproś nowe konto</h3>
            <div className={styles.row}>
              <input
                type="search"
                placeholder="Szukaj konta NOTE…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Szukaj konta"
              />
              <select value={permission} onChange={(event) => setPermission(event.target.value as 'read' | 'edit')}>
                <option value="read">Viewer</option>
                <option value="edit">Editor</option>
              </select>
            </div>
            <ul className={styles.list}>
              {candidates.slice(0, 8).map((person) => (
                <li key={person.id}>
                  <span className={styles.who}>{person.username}</span>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => void invite(person.id, permission).catch(() => setError('Nie udało się zaprosić.'))}
                  >
                    Zaproś
                  </button>
                </li>
              ))}
              {candidates.length === 0 && <li className={styles.hint}>Brak kont pasujących do wyszukiwania.</li>}
            </ul>
          </>
        )}

        {error && <p className={styles.error}>{error}</p>}
        <p className={styles.hint}>
          Dostęp kontroluje serwer: osoba niezaproszona nie otworzy projektu nawet znając jego adres, a rola
          nigdy nie pochodzi z żądania — wychodzi z bazy.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.ghost} onClick={closeShare}>
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}