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
const TRAILING = /[)\]}>,.;:!?»”"']/;

/** How many of one character a piece of text holds. */
const count = (value: string, character: string): number => value.split(character).length - 1;

/**
 * Where the address stops and the sentence around it begins.
 *
 * `)` is in that punctuation because a bracket closing the sentence around an
 * address is common, while an address ending in `)` is not — except that an
 * address carries brackets of its own when it points at Wikipedia
 * (`/wiki/Kot_(zwierze)`), and cutting that pair in
 * half hands out a link that no longer leads anywhere. So a closing bracket goes
 * back where it came from whenever the text before it is still holding an open one:
 * a bracket nobody opened ends the sentence, an opened one is part of the address.
 */
function trimTail(candidate: string): string {
  let end = candidate.length;

  while (end > 0 && TRAILING.test(candidate[end - 1])) {
    const before = candidate.slice(0, end - 1);
    if (candidate[end - 1] === ')' && count(before, '(') > count(before, ')')) break;
    end -= 1;
  }

  return candidate.slice(0, end);
}

/** Where the browser should go: a bare `www.` still needs a scheme. */
export function hrefFor(address: string): string {
  return /^www\./i.test(address) ? `https://${address}` : address;
}

/**
 * Still an address after the sentence punctuation was cut off its tail?
 *
 * A bare `www.` needs a host and a suffix — `www.` alone, or `www.x`, is somebody
 * typing, not a page.
 */
const isAddress = (value: string): boolean =>
  /^https?:\/\/\S+$/i.test(value) || /^www\.[^\s/]+\.[a-z]{2,}/i.test(value);

export function splitLinks(text: string): Segment[] {
  const segments: Segment[] = [];
  let rest = text;

  while (rest !== '') {
    const match = ADDRESS.exec(rest);
    if (!match) break;

    // "Wejdź na https://example.com." — the period stays with the sentence.
    const address = trimTail(match[0]);
    if (!isAddress(address)) {
      // Not a page after all. The words up to and including this candidate stay
      // plain and the scan moves past them — leaving `rest` where it was would
      // make the tail below hand the very same words out a second time, and a
      // message like “to strona www.b.pl!” would appear on screen twice.
      const stop = match.index + match[0].length;
      segments.push({ text: rest.slice(0, stop), href: null });
      rest = rest.slice(stop);
      continue;
    }

    if (match.index > 0) segments.push({ text: rest.slice(0, match.index), href: null });
    segments.push({ text: address, href: hrefFor(address) });
    rest = rest.slice(match.index + address.length);
  }

  if (rest !== '') segments.push({ text: rest, href: null });
  return segments;
}
