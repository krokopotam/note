/**
 * Words of a message, with every address in them clickable.
 *
 * The rule of what an address is lives in `links.ts`; this is the one place that
 * turns it into markup, so the chat window and the chat panel of a document paint
 * the same thing. They used to differ: the window linked, the panel of a document
 * printed the letters and a person who tapped an address there did nothing at all.
 *
 * A link opens a new browser tab — the desktop pretends to be a machine on a desk,
 * and somebody who taps an address expects the browser to open it somewhere else,
 * not to lose the conversation they were reading.
 */
import { splitLinks } from './links';

export function MessageLinks({ body, className }: { body: string; className?: string }) {
  return (
    <>
      {splitLinks(body).map((segment, index) =>
        segment.href === null ? (
          <span key={`text-${index}`}>{segment.text}</span>
        ) : (
          <a
            key={`link-${index}`}
            className={className}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {segment.text}
          </a>
        ),
      )}
    </>
  );
}
