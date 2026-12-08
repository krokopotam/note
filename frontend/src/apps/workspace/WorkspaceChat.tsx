import { useEffect, useRef, useState } from 'react';
import { CHAT_POLL_MS, MESSAGE_MAX_LENGTH, PICTURE_PICK_MAX_MB } from '@note/shared/manifest';
// The conversation of a document *is* a chat conversation, so the chat API client
// is reused rather than written out a second time.
import { attachmentUrl, chatApi } from '../chat/chatApi';
import { formatKilo, shrinkPicture } from '../../shared/pictures';
import { formatStamp } from '../../shared/format';
import { MessageLinks } from '../../shared/MessageLinks';
import { usePhone } from '../../shell/viewport';
import styles from './WorkspaceChat.module.css';
import type { Message } from '../../api/types';

/**
 * The conversation of one document.
 *
 * It is an ordinary group from the Czaty app — the same messages, the same five
 * minutes of editing, the same pictures — reached from inside the document it
 * belongs to. Nothing about it is stored twice, which is also why a person who
 * is invited to a document can find the same thread in the chat window.
 *
 * The panel is mounted only while it is rolled out and only while the document
 * has somebody invited, so a private document has no chat to fetch and a rolled
 * up panel asks for nothing at all.
 */
export function WorkspaceChat({
  conversationId,
  visible = true,
  hidden = false,
  onIncoming,
}: {
  conversationId: number;
  /** Whether the person can see this thread right now (a phone may be on the document). */
  visible?: boolean;
  /** Off screen but alive: it still asks for news, it just is not painted. */
  hidden?: boolean;
  /** Somebody wrote while the thread was off screen. */
  onIncoming?: (count: number) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const narrow = usePhone();
  /** Cursor of the last answer; a ref, so a poll never restarts the polling. */
  const watermark = useRef('');
  /** Newest line the person has already been shown; the glow counts above this.
   *  `-1` means „the thread has not been drawn even once yet" — a conversation
   *  that starts empty has 0 as its newest line, and that must not be confused
   *  with „nothing seen so far". */
  const seen = useRef(-1);
  // The polling callback must not be rebuilt every render, and it has to know
  // whether the thread is on screen at the moment an answer lands.
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const incomingRef = useRef(onIncoming);
  incomingRef.current = onIncoming;

  // What the server last answered with goes straight back on the next call, so a
  // poll brings corrections and deletions too, not only new lines.
  useEffect(() => {
    let open = true;
    watermark.current = '';
    seen.current = -1;
    setMessages([]);

    const refresh = async () => {
      try {
        const page = await chatApi.messages(conversationId, watermark.current || undefined);
        if (!open) return;
        if (watermark.current === '') setMessages(page.items);
        else setMessages((current) => merge(current, page.items));
        note(page.items, seen, visibleRef.current, incomingRef.current);
        watermark.current = page.watermark;
        setError(null);
      } catch (caught) {
        if (open) setError(text(caught));
      }
    };

    void refresh();
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, CHAT_POLL_MS);

    return () => {
      open = false;
      window.clearInterval(tick);
    };
  }, [conversationId]);

  // A conversation reads from the bottom.
  useEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length]);

  const submit = async () => {
    const body = draft.trim();
    if ((body === '' && picked === null) || sending) return;

    setSending(true);
    try {
      if (picked !== null) {
        const uploaded = await chatApi.uploadAttachment(conversationId, picked.file);
        const message = await chatApi.send(conversationId, body, [uploaded.id]);
        setMessages((current) => [...current, message]);
        setPicked(null);
      } else {
        const message = await chatApi.send(conversationId, body);
        setMessages((current) => [...current, message]);
      }
      setDraft('');
      setError(null);
    } catch (caught) {
      setError(text(caught));
    } finally {
      setSending(false);
    }
  };

  const pickPicture = async (file: File | null) => {
    if (!file) return;
    if (file.size > PICTURE_PICK_MAX_MB * 1024 * 1024) {
      setError(`${file.name} — ${formatKilo(file.size)} to za dużo, nawet dla zmniejszania`);
      return;
    }
    setPicked({ file: await shrinkPicture(file), name: file.name });
    setError(null);
  };

  return (
    <section
      className={styles.panel}
      data-testid="workspace-chat"
      aria-label="Czat dokumentu"
      hidden={hidden}
    >
      <div className={styles.thread} ref={thread} data-testid="chat-thread">
        {messages.length === 0 && <p className={styles.empty}>Napisz pierwsze zdanie do tych osób.</p>}
        {messages.map((message) =>
          message.deleted ? (
            <p key={message.id} className={`${styles.message} ${styles.gone}`}>
              <b>{message.author_name}</b> <span>wiadomość usunięta</span>
            </p>
          ) : (
            <p key={message.id} className={message.from_me ? `${styles.message} ${styles.mine}` : styles.message}>
              <b>{message.author_name}</b>
              <span className={styles.stamp}>{formatStamp(message.created_at)}</span>
              <span className={styles.body}>
                <MessageLinks body={message.body} className={styles.link} />
              </span>
              {message.attachments.map((attachment) => (
                <img
                  key={attachment.id}
                  className={styles.picture}
                  src={attachmentUrl(attachment)}
                  alt={attachment.file_name}
                />
              ))}
            </p>
          ),
        )}
      </div>

      {error !== null && <p className={styles.error}>{error}</p>}

      {picked !== null && (
        <p className={styles.pending} data-testid="chat-pending">
          {picked.file.name} ({formatKilo(picked.file.size)})
          <button type="button" className={styles.drop} onClick={() => setPicked(null)} aria-label="Rezygnacja z obrazu">
            ×
          </button>
        </p>
      )}

      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className={styles.attach} title="Obraz do wiadomości">
          Obraz
          <input
            type="file"
            accept="image/*"
            className={styles.file}
            data-testid="chat-picture"
            aria-label="Obraz do wiadomości"
            onChange={(event) => {
              void pickPicture(event.target.files?.[0] ?? null);
              event.target.value = '';
            }}
          />
        </label>
        <input
          className={styles.input}
          value={draft}
          placeholder={narrow ? 'Napisz…' : 'Napisz do osób w dokumencie…'}
          aria-label="Wiadomość"
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className={styles.send}
          disabled={sending || (draft.trim() === '' && picked === null)}
          data-testid="chat-send"
        >
          Wyślij
        </button>
      </form>
    </section>
  );
}

interface Picked {
  /** The shrunk bytes, under the name the server will recognise. */
  file: File;
  name: string;
}

/**
 * New lines, corrected lines and tombstones, in one pass.
 *
 * The same rule the chat window follows: the server decides what a change is, the
 * panel only draws it.
 */
function merge(current: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return current;

  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);

  return [...byId.values()].sort((a, b) => a.id - b.id);
}

const text = (error: unknown) => (error instanceof Error ? error.message : 'nie udało się');

/**
 * Light the tab for lines that arrived while nobody was looking at the thread.
 *
 * The first answer after the panel opens only sets the mark — the lines that were
 * already there are not "nowe", they are the past, and the chat window has its own
 * counters for genuinely unread conversations. From then on every poll that brings
 * somebody else's line while the thread is off screen is worth a glow.
 */
function note(
  items: Message[],
  seen: { current: number },
  visible: boolean,
  onIncoming: ((count: number) => void) | undefined,
): void {
  const highest = items.reduce((highest, message) => Math.max(highest, message.id), 0);
  if (seen.current < 0) {
    seen.current = highest;
    return;
  }
  if (highest <= seen.current) return;

  const fresh = items.filter((message) => message.id > seen.current && !message.from_me && !message.deleted).length;
  seen.current = highest;
  if (fresh > 0 && !visible) onIncoming?.(fresh);
}
