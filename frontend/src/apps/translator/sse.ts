/**
 * Reading the token stream a translation arrives in.
 *
 * The service writes Server-Sent Events: `data: {...}` lines, and `data: [DONE]`
 * when it stops. A chunk from the network is not a message — it can stop in the
 * middle of a line, or carry four — so the pieces have to be cut on the newlines
 * and the remainder kept for the next chunk. That bookkeeping is all of this file,
 * and it is here rather than in the component because it is the one part of the
 * streaming path worth proving without a network, a browser or a model.
 */

/** One event off the wire, in the shapes the service actually sends. */
export type SseEvent =
  | { kind: 'token'; token: string }
  | { kind: 'error'; message: string }
  | { kind: 'done' }
  | { kind: 'ignored' };

/**
 * Cut a buffer into complete lines and the tail that is not a line yet.
 *
 * Only LF counts as a break; a trailing CR is trimmed off, because splitting on
 * CRLF would cut a pair in half whenever the network draws the line there.
 */
export function splitLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n');
  const rest = parts.pop() ?? '';
  return { lines: parts.map((line) => line.replace(/\r$/, '')), rest };
}

/**
 * One `data:` payload into something the window can do.
 *
 * Unknown shapes are ignored rather than trusted: a model that starts answering in
 * a format we do not know is a reason to show nothing, not to show garbage.
 */
export function parseEventData(payload: string): SseEvent {
  const trimmed = payload.trim();
  if (!trimmed) return { kind: 'ignored' };
  if (trimmed === '[DONE]') return { kind: 'done' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { kind: 'ignored' };
  }
  if (!parsed || typeof parsed !== 'object') return { kind: 'ignored' };

  const event = parsed as Record<string, unknown>;

  // The service forwards a refusal as an event, because by then the stream has
  // already started and there is no status code left to answer with.
  if (typeof event.error === 'string' && event.error.length > 0) {
    return { kind: 'error', message: event.error };
  }

  const token = tokenOf(event);
  // An empty token carries nothing; passing it on would repaint the window for it.
  return token ? { kind: 'token', token } : { kind: 'ignored' };
}

/** Pull the words out of whichever shape this event happens to be in. */
function tokenOf(event: Record<string, unknown>): string | null {
  const choices = event.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const choice = choices[0] as { delta?: { content?: unknown }; text?: unknown };
    if (typeof choice?.delta?.content === 'string') return choice.delta.content;
    if (typeof choice?.text === 'string') return choice.text;
  }

  for (const key of ['token', 'text', 'result', 'output']) {
    if (typeof event[key] === 'string') return event[key] as string;
  }
  return null;
}

/**
 * A running reader for one stream.
 *
 * `push` returns the events the caller should act on, in the order they came.
 */
export function createSseReader() {
  let buffer = '';

  return {
    push(chunk: string): SseEvent[] {
      buffer += chunk;
      const { lines, rest } = splitLines(buffer);
      buffer = rest;

      const events: SseEvent[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const event = parseEventData(trimmed.slice(5));
        if (event.kind !== 'ignored') events.push(event);
      }
      return events;
    },
    /** What is left unwritten when the connection ends (a line without its break). */
    rest(): string {
      return buffer;
    },
  };
}
