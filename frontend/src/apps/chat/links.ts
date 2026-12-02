/**
 * Addresses in a message become links the moment the message is drawn.
 *
 * The text itself is never rewritten — a message stays exactly what was typed,
 * and this only decides how it is split for painting. Returning segments rather
 * than markup keeps the rule a plain function a test can read.
 */

export interface Segment {
  text: string;
  /** Absolute address for `<a href>`, or null when this is ordinary text. */
  href: string | null;
}

/** `https://…`, `http://…` and a bare `www.…` — the shapes people actually send. */
const ADDRESS = /https?:\/\/[^\s]+|www\.[^\s]+/i;

/** Punctuation that ends a sentence far more often than it ends an address. */
const TRAILING = /[)\]}>,.;:!?»”"']+$/;

/** Where the browser should go: a bare `www.` still needs a scheme. */
export function hrefFor(address: string): string {
  return /^www\./i.test(address) ? `https://${address}` : address;
}

/** Still an address after the sentence punctuation was cut off its tail? */
const isAddress = (value: string): boolean =>
  /^https?:\/\/\S+$/i.test(value) || /^www\.[^\s.]{2}/i.test(value);

export function splitLinks(text: string): Segment[] {
  const segments: Segment[] = [];
  let rest = text;

  while (rest !== '') {
    const match = ADDRESS.exec(rest);
    if (!match) break;

    // "Wejdź na https://example.com." — the period stays with the sentence.
    const trailing = TRAILING.exec(match[0])?.[0] ?? '';
    const address = trailing ? match[0].slice(0, -trailing.length) : match[0];
    if (!isAddress(address)) {
      segments.push({ text: rest, href: null });
      break;
    }

    if (match.index > 0) segments.push({ text: rest.slice(0, match.index), href: null });
    segments.push({ text: address, href: hrefFor(address) });
    rest = rest.slice(match.index + address.length);
  }

  if (rest !== '') segments.push({ text: rest, href: null });
  return segments;
}
