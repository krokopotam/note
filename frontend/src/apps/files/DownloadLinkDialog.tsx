import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  FILE_DOWNLOAD_LINK_DEFAULT_MINUTES,
  FILE_DOWNLOAD_LINK_MAX_MINUTES,
} from '@note/shared/manifest';
import type { FileDownloadLink, FileEntry } from '../../api/types';
import { formatStamp } from '../../shared/format';
import { filesApi } from './filesApi';
import styles from './FilesApp.module.css';

/** Create and copy a bearer link which expires on the server. */
export function DownloadLinkDialog({
  file,
  onClose,
}: {
  file: FileEntry;
  onClose: () => void;
}) {
  const [minutes, setMinutes] = useState(String(FILE_DOWNLOAD_LINK_DEFAULT_MINUTES));
  const [link, setLink] = useState<FileDownloadLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const urlInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const absoluteUrl = link ? new URL(link.url, window.location.origin).href : '';

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(minutes);
    if (!Number.isInteger(value) || value < 1 || value > FILE_DOWNLOAD_LINK_MAX_MINUTES) {
      setError(`Podaj od 1 do ${FILE_DOWNLOAD_LINK_MAX_MINUTES} minut.`);
      return;
    }

    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      setLink(await filesApi.createDownloadLink(file.id, value));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się utworzyć linku.');
    } finally {
      setCreating(false);
    }
  };

  const copy = async () => {
    if (!absoluteUrl) return;
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setCopied(true);
      setError(null);
    } catch {
      // Clipboard access can be denied by the browser; the read-only field remains
      // a perfectly usable fallback and is selected for a manual copy.
      urlInput.current?.focus();
      urlInput.current?.select();
      setError('Przeglądarka zablokowała kopiowanie — zaznacz link i skopiuj go ręcznie.');
    }
  };

  return (
    <div className={styles.linkBackdrop} data-testid="download-link-dialog">
      <div className={styles.linkDialog} role="dialog" aria-label="Link do pobrania">
        <div className={styles.linkHead}>
          <h2>Link do pobrania</h2>
          <button type="button" onClick={onClose} aria-label="Zamknij">
            ×
          </button>
        </div>
        <p className={styles.linkFile}>{file.name}</p>

        <form className={styles.linkForm} onSubmit={(event) => void create(event)}>
          <label htmlFor="download-link-minutes">Ważny przez (minuty)</label>
          <input
            id="download-link-minutes"
            type="number"
            min={1}
            max={FILE_DOWNLOAD_LINK_MAX_MINUTES}
            step={1}
            value={minutes}
            disabled={creating}
            onChange={(event) => setMinutes(event.target.value)}
          />
          <button type="submit" disabled={creating}>
            {creating ? 'Tworzenie…' : link ? 'Utwórz nowy link' : 'Utwórz link'}
          </button>
        </form>
        <p className={styles.linkHint}>
          Osoba bez konta NOTE otworzy plik przez ten adres. Po upływie czasu link zwróci 404.
          Domyślnie 60 minut; 1440 minut to doba.
        </p>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {link && (
          <div className={styles.linkResult}>
            <p>Ważny do: {formatStamp(link.expires_at)}</p>
            <label htmlFor="download-link-url">Link do pobrania</label>
            <input
              ref={urlInput}
              id="download-link-url"
              readOnly
              value={absoluteUrl}
              onFocus={(event) => event.currentTarget.select()}
            />
            <div className={styles.linkActions}>
              <button type="button" onClick={() => void copy()}>
                Kopiuj link
              </button>
              {copied && <span role="status">Skopiowano</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
