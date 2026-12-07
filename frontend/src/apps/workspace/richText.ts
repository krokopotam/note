/**
 * Everything the toolbar and the keyboard do to a paragraph.
 *
 * Two rules shape this file:
 *
 * * **Nothing untrusted is ever written with `innerHTML`.** A pasted page is read
 *   by the browser's own parser and rebuilt tag by tag with `createElement` and
 *   `createTextNode`, so `<img src=x onerror=…>` cannot run while it is being
 *   looked at. The server filters the same content again on the way in, because a
 *   browser that scrubs is a browser that can be bypassed and a server cannot.
 * * **Marks come from `execCommand`, shape does not.** Bold, underline and
 *   colours are what the browser is good at (it knows where the selection starts
 *   and how to unwrap an overlap). Font, size and colour-of-text are a `span` we
 *   write ourselves, because `execCommand('fontSize')` answers in `xx-large` and
 *   the document stores pixels.
 */

// Adres ma w tym pulpicie jedno miejsce, które decyduje, czym jest adres — tym samym
// rulesem żyje czat, więc dokument nie wymyśla własnego.
import { splitLinks } from '../../shared/links';

/** Inline tags we are willing to keep from a paste. Block tags are the store's business. */
const INLINE_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'SUB',
  'SUP',
  'CODE',
  'MARK',
  'BR',
  'SPAN',
  'A',
]);

/** Never let a paste bring a live thing into the editor. */
const DROPPED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TITLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'FORM',
  'BUTTON',
  'INPUT',
  'IMG',
  'SVG',
  'VIDEO',
  'AUDIO',
  'LINK',
  'META',
]);

/** The same properties the server keeps; anything else is a layout or a network trick. */
const STYLE_PROPERTIES = [
  'font-family',
  'font-size',
  'color',
  'background-color',
  'text-decoration',
  'font-weight',
  'font-style',
  'line-height',
];

const SAFE_HREF = /^(https?:|mailto:)/i;

/**
 * Ask the browser to mark the selection.
 *
 * `styleWithCSS` is set first so the browser writes `<span style=…>` instead of
 * `<font>`: the filter on the server keeps the first and drops the second, and
 * losing half of what somebody typed to a tag from 1996 is not an option.
 *
 * @returns false when this browser (or this test runner) has no such command
 */
export function runCommand(name: string, value: string | null = null): boolean {
  if (typeof document.execCommand !== 'function') return false;
  try {
    document.execCommand('styleWithCSS', false, 'true');
    return document.execCommand(name, false, value ?? '');
  } catch {
    return false;
  }
}

/**
 * Wrap the selection in a span carrying these properties.
 *
 * Used for the font and its size: a person choosing 24 px means 24 px, in every
 * browser, and the document keeps the number rather than a word one browser
 * spells `xx-large` and another renders differently.
 */
export function wrapSelection(style: Record<string, string>): boolean {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;

  const range = selection.getRangeAt(0);
  const span = document.createElement('span');
  for (const [property, value] of Object.entries(style)) span.style.setProperty(property, value);

  try {
    range.surroundContents(span);
  } catch {
    // A selection that starts inside one element and ends inside another cannot be
    // wrapped whole — take what it covers and wrap that instead.
    span.appendChild(range.extractContents());
    range.insertNode(span);
  }

  // The caret follows the words, so the next letters typed keep the chosen shape.
  const after = document.createRange();
  after.selectNodeContents(span);
  after.collapse(false);
  selection.removeAllRanges();
  selection.addRange(after);
  return true;
}

/** The font faces and sizes of the toolbar, written the way the document stores them. */
export const fontFaceStyle = (family: string) => ({ 'font-family': family });
export const fontSizeStyle = (px: number) => ({ 'font-size': `${px}px` });

// --- wklejanie ---------------------------------------------------------------

/**
 * Rebuild the children of `source` as safe inline markup.
 *
 * Tags we keep are copied (with the handful of style properties the document is
 * allowed to carry); tags we do not keep are walked through, so the words of a
 * pasted table survive without the table.
 */
function copyInlineInto(source: Node, target: Node, insideLink = false): void {
  for (const child of Array.from(source.childNodes)) copyNodeInto(child, target, insideLink);
}

/** One node: copied, walked through, or dropped — see the rules on `copyInlineInto`. */
function copyNodeInto(node: Node, target: Node, insideLink = false): void {
  if (node.nodeType === 3) {
    // Copied from a chat or a mail, an address is often still plain text. It
    // becomes a link here, on the way in, so the document shows what it means —
    // and never inside a link that is already there.
    if (!insideLink) {
      appendLinkified(node.textContent ?? '', target);
      return;
    }
    target.appendChild(document.createTextNode(node.textContent ?? ''));
    return;
  }
  if (node.nodeType !== 1) return;

  const element = node as HTMLElement;
  if (DROPPED_TAGS.has(element.tagName)) return;

  if (!INLINE_TAGS.has(element.tagName)) {
    copyInlineInto(element, target);
    return;
  }

  const copy = document.createElement(element.tagName.toLowerCase());

  if (element.tagName === 'A') {
    const href = element.getAttribute('href') ?? '';
    // A link that leads somewhere we do not trust is not a link: its words stay.
    if (!SAFE_HREF.test(href)) {
      copyInlineInto(element, target);
      return;
    }
    copy.setAttribute('href', href);
    // An anchor never nests another anchor, so its words are copied as they are.
    copyInlineInto(element, copy, true);
    target.appendChild(copy);
    return;
  }

  if (element.tagName === 'SPAN') {
    for (const property of STYLE_PROPERTIES) {
      const value = element.style.getPropertyValue(property);
      if (value) copy.style.setProperty(property, value);
    }
  }

  copyInlineInto(element, copy);
  target.appendChild(copy);
}

/** The inline markup of one node, scrubbed — what a paragraph will store. */
export function inlineMarkup(node: Node): string {
  const box = document.createElement('div');
  copyInlineInto(node, box);
  return box.innerHTML;
}

/** Block tags we understand, and the shape they turn into. */
const BLOCK_STYLES: Record<string, 'h1' | 'h2' | 'h3' | 'quote'> = {
  H1: 'h1',
  H2: 'h2',
  H3: 'h3',
  H4: 'h3',
  BLOCKQUOTE: 'quote',
};

export interface PastedBlock {
  html: string;
  style: 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'bullet' | 'number';
}

/**
 * A pasted page becomes paragraphs.
 *
 * Copying three bullet points from anywhere should give three paragraphs of the
 * list shape, not one line with funny characters in it — and an image in the
 * paste is *not* markup in the text: the window uploads it as its own paragraph
 * (see `files`), which is the only place a picture belongs in this document.
 *
 * An address becomes a link whichever shape the clipboard brought it in: wrapped
 * in `<p>`, wrapped in `<span>`, or as the bare text some browsers hand over for
 * an address copied out of the location bar. Every path out of here goes through
 * `appendLinkified` or `copyNodeInto`, so nobody has to guess which one ran — the
 * rows below are what the store sends to the server, and a row that skipped the
 * linkifier stays letters there forever.
 *
 * @param html what the clipboard carried (`text/html`), may be nothing at all
 */
export function pastedBlocks(html: string): PastedBlock[] {
  const blocks: PastedBlock[] = [];
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');
  if (parsed.body) walkPasted(parsed.body, blocks);

  return blocks.length > 0 ? blocks : [{ html: '', style: 'p' }];
}

/** The pictures a clipboard or a drop carries, in the order they came. */
export function pastedImages(files: ArrayLike<File> | null | undefined): File[] {
  return Array.from(files ?? []).filter((file) => file.type.startsWith('image/'));
}

function walkPasted(node: Node, blocks: PastedBlock[]): void {
  let inlineRun = '';

  const flush = () => {
    if (inlineRun === '') return;
    blocks.push({ html: inlineRun, style: 'p' });
    inlineRun = '';
  };

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      // Bare clipboard text — an address among these words is an address, even
      // when the sender wrapped nothing around it.
      inlineRun += linkifiedMarkup(child.textContent ?? '');
      continue;
    }
    if (child.nodeType !== 1) continue;

    const element = child as HTMLElement;

    if (element.tagName === 'UL' || element.tagName === 'OL') {
      flush();
      const style = element.tagName === 'OL' ? 'number' : 'bullet';
      for (const item of Array.from(element.children)) {
        if (item.tagName !== 'LI') continue;
        blocks.push({ html: inlineMarkup(item), style });
      }
      continue;
    }

    const heading = BLOCK_STYLES[element.tagName];
    const isContainer = element.tagName === 'P' || element.tagName === 'DIV';

    if (heading || isContainer) {
      // A paragraph with paragraphs inside it is walked, not copied whole.
      if (isContainer && hasBlockChild(element)) {
        flush();
        walkPasted(element, blocks);
        continue;
      }
      flush();
      const html = inlineMarkup(element);
      blocks.push({ html, style: heading ?? 'p' });
      continue;
    }

    if (element.tagName === 'BR') {
      // A single break ends the line it sits on; two of them are a blank paragraph.
      if (inlineRun !== '') flush();
      else blocks.push({ html: '', style: 'p' });
      continue;
    }

    // Inline run: everything up to the next block makes one paragraph.
    const box = document.createElement('div');
    copyNodeInto(element, box);
    inlineRun += box.innerHTML;
  }

  flush();
}

function hasBlockChild(element: HTMLElement): boolean {
  return Array.from(element.children).some(
    (child) =>
      child.tagName === 'UL' ||
      child.tagName === 'OL' ||
      child.tagName === 'P' ||
      child.tagName === 'DIV' ||
      child.tagName === 'BLOCKQUOTE' ||
      child.tagName in BLOCK_STYLES,
  );
}

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Text into the DOM, with addresses turned into anchors.
 *
 * The rule is the one the chat window already follows (`shared/links.ts`): a bare
 * `www.` gets a scheme, the period at the end of a sentence stays with the
 * sentence. Nodes are built, never parsed from a string, so this stays the same
 * door everything else comes through.
 */
function appendLinkified(text: string, target: Node): void {
  for (const part of splitLinks(text)) {
    if (part.href === null) {
      target.appendChild(document.createTextNode(part.text));
      continue;
    }
    const link = document.createElement('a');
    link.setAttribute('href', part.href);
    link.textContent = part.text;
    target.appendChild(link);
  }
}

/**
 * Plain text as a string of markup, addresses included.
 *
 * Same door as `appendLinkified` — nodes built by the DOM, never parsed from a
 * string — so escaping (`&`, `<`) comes from the browser rather than from us.
 */
function linkifiedMarkup(text: string): string {
  const box = document.createElement('div');
  appendLinkified(text, box);
  return box.innerHTML;
}

/**
 * Addresses in a paragraph that already lies on the page become anchors in place.
 *
 * Wpisany palcami adres znaczy dokładnie tyle co wklejony: `https://` to u ludzi
 * odnośnik, nie litery. Zdanie jest przerabiane tam, gdzie stoi — podmieniane są
 * tylko kawałki czystego tekstu, więc pogrubienie, kolor i krój słów wokół adresu
 * zostają tam, gdzie były. Znaki schowane już w odnośniku są pomijane (odnośnik
 * nie zagnieżdża odnośnika), a pusty `https://` wciąż jest tylko pisaniem, nie
 * stroną — o tym rozstrzyga jedno miejsce, `shared/links.ts`.
 *
 * Wołający bierze na siebie chwilę, w której w akapicie nie ma kursora: `blur` i
 * malowanie wiersza, który przyszedł z serwera. W środku pisania nic tu nie robimy
 * — odnośnik wciśnięty między litery wyniósłby kursor znad zdania. Tego, co
 * człowiek właśnie zaznaczył, też nie ruszamy: kliknięcie w pasek formatowania
 * rozmywa akapit, ale zaznaczenie zostawia w nim, a podmieniony węzeł zabrałby je
 * razem z adresem — zostałby komunikat „Zaznacz tekst w akapicie" zamiast pogrubienia.
 * Adres spod zaznaczenia doczeka się odnośnika przy następnym wyjściu z akapitu.
 *
 * @returns czy coś się zmieniło — akapit bez adresu zostaje nietknięty
 */
export function linkifyElement(element: HTMLElement): boolean {
  // Zebrane przed podmianą: TreeWalker w czasie zamiany węzłów gubi miejsce, w której stał.
  const plain: Text[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node: Node) =>
      node.parentElement?.closest('a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) plain.push(node as Text);

  let changed = false;
  for (const text of plain) {
    if (isSelected(text)) continue;
    if (!splitLinks(text.data).some((part) => part.href !== null)) continue;

    const replacement = document.createDocumentFragment();
    appendLinkified(text.data, replacement);
    text.replaceWith(replacement);
    changed = true;
  }
  return changed;
}

/**
 * Czy ten kawałek tekstu leży w czymś, co człowiek ma zaznaczone w tej chwili?
 *
 * Sama `focus` nic tu nie mówi — po kliknięciu w guzik paska to akapit nadal
 * trzyma zaznaczenie, choć kursor poszedł na zewnątrz. Liczy się zakres.
 */
function isSelected(text: Text): boolean {
  const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
  if (!selection) return false;

  for (let index = 0; index < selection.rangeCount; index += 1) {
    const range = selection.getRangeAt(index);
    if (range.collapsed || typeof range.intersectsNode !== 'function') continue;
    if (range.intersectsNode(text)) return true;
  }
  return false;
}

/** …and the same for a string of HTML the paragraph is built from. */
const anchorHtml = (label: string, href: string): string =>
  `<a href="${escapeText(href)}">${escapeText(label)}</a>`;

// --- kursor i dzielenie akapitu ----------------------------------------------

export interface Split {
  /** What stays in this paragraph. */
  before: string;
  /** What moves to the new one under it. */
  after: string;
}

/**
 * Cut a paragraph where the caret is.
 *
 * Both halves are read as fragments of the same element, so a span that straddles
 * the caret ends up as two spans — which is what the person sees and what the
 * filter will store.
 */
export function splitAtCaret(element: HTMLElement): Split | null {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!element.contains(range.endContainer)) return null;

  const after = range.cloneRange();
  after.selectNodeContents(element);
  after.setStart(range.endContainer, range.endOffset);

  const before = range.cloneRange();
  before.selectNodeContents(element);
  before.setEnd(range.startContainer, range.startOffset);

  return { before: fragmentMarkup(before.cloneContents()), after: fragmentMarkup(after.cloneContents()) };
}

function fragmentMarkup(fragment: DocumentFragment): string {
  const box = document.createElement('div');
  box.appendChild(fragment);
  return box.innerHTML;
}

/** Is the caret at the very beginning of this paragraph (nothing selected)? */
export function caretAtStart(element: HTMLElement): boolean {
  return caretAtEdge(element, 'start');
}

/** …and at the very end? This is what Backspace and Delete watch for. */
export function caretAtEnd(element: HTMLElement): boolean {
  return caretAtEdge(element, 'end');
}

function caretAtEdge(element: HTMLElement, edge: 'start' | 'end'): boolean {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection || selection.rangeCount === 0) return false;

  const range = selection.getRangeAt(0);
  if (!range.collapsed || !element.contains(range.startContainer)) return false;

  const probe = document.createRange();
  probe.selectNodeContents(element);

  try {
    if (edge === 'start') probe.setEnd(range.startContainer, range.startOffset);
    else probe.setStart(range.endContainer, range.endOffset);
  } catch {
    return false;
  }

  return probe.toString() === '';
}

/**
 * Paste safe markup at the caret.
 *
 * The text is read by the browser's parser and rebuilt through the same allowlist
 * as everything else before it is put on the page — so a pasted `<img onerror=…>`
 * never reaches the DOM, where it would run immediately.
 */
export function insertInlineHtml(html: string): boolean {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection || selection.rangeCount === 0) return false;

  const range = selection.getRangeAt(0);
  range.deleteContents();

  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');
  if (!parsed.body) return false;

  const holder = document.createElement('div');
  copyInlineInto(parsed.body, holder);

  const fragment = document.createDocumentFragment();
  while (holder.firstChild) fragment.appendChild(holder.firstChild);

  const last = fragment.lastChild;
  range.insertNode(fragment);

  // The caret goes behind what was pasted, so typing continues after it.
  if (last) {
    const after = document.createRange();
    after.setStartAfter(last);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
  }
  return true;
}

/**
 * Plain clipboard text as markup: lines become breaks, addresses become links.
 *
 * „Nic więcej” znaczy, że z tekstu nie robi się żadna struktura — żaden nagłówek,
 * żadna lista. Adres jest wyjątkiem, bo znaki same mówią, czym są: człowiek, który
 * wkleja `https://…`, wkleja odnośnik, nie litery.
 */
export function plainToHtml(text: string): string {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) =>
      splitLinks(line)
        .map((part) => (part.href === null ? escapeText(part.text) : anchorHtml(part.text, part.href)))
        .join(''),
    )
    .join('<br>');
}

/** Put the caret at the end of a paragraph and give it the focus. */
export function focusEnd(element: HTMLElement): void {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection) return;

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  element.focus();
}

/** …and at its beginning, which is where the caret belongs after a merge. */
export function focusStart(element: HTMLElement): void {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection) return;

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  element.focus();
}

/**
 * Put the caret a given number of characters into a paragraph.
 *
 * This is what makes two paragraphs becoming one feel right: after a merge the
 * caret sits exactly where the cursor was, at the seam, not at the start of the
 * joined sentence. Counted in visible characters, because that is the only
 * measure that survives a paragraph being re-rendered.
 */
export function focusAtTextOffset(element: HTMLElement, offset: number): void {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection) return;

  const range = document.createRange();
  range.selectNodeContents(element);

  let remaining = Math.max(0, offset);
  let placed = false;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node && !placed; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      range.setStart(node, remaining);
      placed = true;
    } else {
      remaining -= length;
    }
  }

  if (!placed) {
    range.selectNodeContents(element);
    range.collapse(false);
  } else {
    range.collapse(true);
  }

  selection.removeAllRanges();
  selection.addRange(range);
  element.focus();
}

/** How many visible characters of a paragraph come before the caret. */
export function textOffsetOf(element: HTMLElement): number {
  const selection = typeof document.getSelection === 'function' ? document.getSelection() : null;
  if (!selection || selection.rangeCount === 0) return 0;

  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer)) return 0;

  const probe = document.createRange();
  probe.selectNodeContents(element);
  try {
    probe.setEnd(range.startContainer, range.startOffset);
  } catch {
    return 0;
  }
  return probe.toString().length;
}

/**
 * The paragraph a toolbar command would act on: the editable element the
 * selection sits in, or none when the selection belongs to something else.
 *
 * The selection is asked rather than `document.activeElement`, because the marked
 * text *is* what the command will change — and because `isContentEditable` is a
 * browser answer that a test environment does not give, which would otherwise put
 * this exact rule outside of the tests.
 */
export function editingElement(): HTMLElement | null {
  const selection = window.getSelection();
  const anchor = selection !== null && selection.rangeCount > 0 ? selection.anchorNode : null;
  if (anchor === null) return null;

  const element = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as HTMLElement) : anchor.parentElement;
  const host = element?.closest('[contenteditable="true"]');
  return host instanceof HTMLElement ? host : null;
}
