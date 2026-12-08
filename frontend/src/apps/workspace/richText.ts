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
 *
 * Adres ma w tym pliku **jedne drzwi**: kawałki wklejonego tekstu zbierają się do
 * jednego węzła, a `linkifyElement` przechodzi po nim na końcu — zawsze, niezależnie
 * od tego, którą ścieżką paste do nas trafił.
 */

// Adres ma w tym pulpicie jedno miejsce, które decyduje, czym jest adres — tym samym
// rulesem żyje czat, więc dokument nie wymyśla własnego.
import { splitLinks, type Segment } from '../../shared/links';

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
 *
 * Litery są tu tylko przekładane — adresu nie rozstrzyga to miejsce. `https://`
 * bywa pocięte przez schowek na dwa `<span>`y i żaden kawałek osobna nie jest
 * adresem; decyzję podejmuje `linkifyElement`, raz, na zbudowanym już akapicie.
 */
function copyInlineInto(source: Node, target: Node): void {
  for (const child of Array.from(source.childNodes)) copyNodeInto(child, target);
}

/** One node: copied, walked through, or dropped — see the rules on `copyInlineInto`. */
function copyNodeInto(node: Node, target: Node): void {
  if (node.nodeType === 3) {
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
    copyInlineInto(element, copy);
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

/**
 * The inline markup of one node, scrubbed and with its addresses linked.
 *
 * To jest jedno z drzwi, przez które wklejony adres zmienia się w odnośnik: `li`,
 * nagłówek i akapit idą do bazy dokładnie stąd.
 */
export function inlineMarkup(node: Node): string {
  const box = document.createElement('div');
  copyInlineInto(node, box);
  linkifyElement(box);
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
 * in `<p>`, wrapped in `<span>`, cut into several `<span>`y przez edytor, z którego
 * je skopiowano, or as the bare text some browsers hand over for an address copied
 * out of the location bar. Każdy wiersz, który stąd wychodzi, jest przeglądarką
 * przejrzany przez `linkifyElement` — więc żaden nie musi zgadywać, którą drogą szedł.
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
  // Biegnący wiersz jest węzłem, nie stringiem: adres sklejony z kilku kawałków
  // widać dopiero wtedy, kiedy wszystkie leżą obok siebie w jednym drzewie.
  let run = document.createElement('div');

  const flush = () => {
    if (run.innerHTML !== '') {
      linkifyElement(run);
      blocks.push({ html: run.innerHTML, style: 'p' });
    }
    run = document.createElement('div');
  };

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      // Bare clipboard text — an address among these words is an address, even
      // when the sender wrapped nothing around it.
      run.appendChild(document.createTextNode(child.textContent ?? ''));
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
      blocks.push({ html: inlineMarkup(element), style: heading ?? 'p' });
      continue;
    }

    if (element.tagName === 'BR') {
      // A single break ends the line it sits on; two of them are a blank paragraph.
      if (run.innerHTML !== '') flush();
      else blocks.push({ html: '', style: 'p' });
      continue;
    }

    // Inline run: everything up to the next block makes one paragraph.
    copyNodeInto(element, run);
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

// --- adres w odnośnik --------------------------------------------------------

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
 * Addresses in a paragraph that already lies on the page become anchors in place.
 *
 * Wpisany palcami adres znaczy dokładnie tyle co wklejony: `https://` to u ludzi
 * odnośnik, nie litery. Zdanie jest przerabiane tam, gdzie stoi — podmieniane są
 * tylko kawałki czystego tekstu, więc pogrubienie, kolor i krój słów wokół adresu
 * zostają tam, gdzie były. Znaki schowane już w odnośniku są pomijane (odnośnik
 * nie zagnieżdża odnośnika), a pusty `https://` wciąż jest tylko pisaniem, nie
 * stroną — o tym rozstrzyga jedno miejsce, `shared/links.ts`.
 *
 * Dwa kroki, bo adres gubi się na dwa sposoby:
 *
 * 1. `linkifyRuns` — adres mieszczący się w jednym kawałku tekstu (to było tu
 *    od początku).
 * 2. `stitchRuns` — adres pocięty przez schowek na kilka kawałków; patrz komentarz
 *    przy tej funkcji.
 *
 * Wołający bierze na siebie chwilę, w której w akapicie nie ma kursora: `blur`
 * i malowanie wiersza, który przyszedł z serwera. W środku pisania nic tu nie robimy
 * — odnośnik wciśnięty między litery wyniósłby kursor znad zdania. Tego, co
 * człowiek właśnie zaznaczył, też nie ruszamy: kliknięcie w pasek formatowania
 * rozmywa akapit, ale zaznaczenie zostawia w nim, a podmieniony węzeł zabrałby je
 * razem z adresem — zostałby komunikat „Zaznacz tekst w akapicie" zamiast pogrubienia.
 * Adres spod zaznaczenia doczeka się odnośnika przy następnym wyjściu z akapitu.
 *
 * @returns czy coś się zmieniło — akapit bez adresu zostaje nietknięty
 */
export function linkifyElement(element: HTMLElement): boolean {
  const linked = linkifyRuns(element);

  // Sklejenie jednego adresu kończy kawałek łańcucha, w którym mógł stać następny,
  // więc powtarzamy, aż przestanie się sklejać. Każdy sukces zabiera jeden
  // `https://` do środka odnośnika, więc pętla ma koniec.
  let stitched = false;
  while (stitchRuns(element)) stitched = true;

  return linked || stitched;
}

/**
 * Adresy siedzące w całości w jednym kawałku tekstu.
 *
 * Zebrane przed podmianą: TreeWalker w czasie zamiany węzłów gubi miejsce, w której stał.
 */
function linkifyRuns(element: HTMLElement): boolean {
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
 * Adres, który urwał się na końcu kawałka tekstu.
 *
 * Sam urwany adres (`https://a.`) i każdy początek schematu: schowek Worda, PDF-a
 * czy edytora online łamie zdanie także w połowie słowa, więc `htt` + `ps://a.pl`
 * to dla człowieka jeden adres, nie dwa kawałki.
 */
const CUT_ADDRESS = /(https?:\/\/\S*|https?:\/|https?:|https|http|htt|ht|h)$/i;

/** Kawałek tekstu, w którym splitLinks widzi adres — `href` jest wtedy adresem. */
const isLink = (part: Segment): part is Segment & { href: string } => part.href !== null;

/** Kawałki, z których składa się podejrzany adres po sklejeniu. */
interface Piece {
  node: Text;
  /** Where the candidate starts inside this node. */
  from: number;
  /** How many characters this node lends to the candidate. */
  chars: number;
}

/**
 * Adres pocięty przez schowek skleja się w jeden odnośnik.
 *
 * Word, PDF i edytory online oddają jedno zdanie pokawałkowane w `<span>`y:
 * `https://` siedzi w jednym, `example.com` w następnym. Żaden z tych kawałków
 * osobna nie jest adresem, więc krok pierwszy ich nie widzi — a bez tego wierszu
 * w bazie zostają litery i tak samo litery widzi każde inne okno. Tu liczy się to,
 * co kawałki mówią razem: kiedy tekst **kończy się** w środku adresu, a sąsiad
 * niesie jego dalszą część, znaki po obu stronach granicy są jednym adresem.
 *
 * Sklejamy tylko wtedy, gdy lewa strona naprawdę urywa się w adresie. Akapit
 * `idź do <b>https://a.pl</b>i wróć` ma adres cały w swoim węźle — krok pierwszy
 * już go wziął, więc tu nic nie wchłoni następnego słowa.
 *
 * @returns czy sklejenie cokolwiek zmieniło (jedno na wywołanie)
 */
function stitchRuns(element: HTMLElement): boolean {
  for (const chain of textChains(element)) {
    if (chain.length < 2) continue;

    for (let index = 0; index + 1 < chain.length; index += 1) {
      const head = chain[index];
      const cut = CUT_ADDRESS.exec(head.data);
      if (cut === null) continue;

      if (stitch(chain, index, cut.index, cut[0].length)) return true;
    }
  }

  return false;
}

/**
 * Bierze `headChars` znaków od `from` w `chain[index]` i tyle sąsiadów, ile mieści
 * się przed pierwszą białą spacją, a z tego, co wyjdzie, robi jeden odnośnik.
 */
function stitch(chain: Text[], index: number, from: number, headChars: number): boolean {
  const pieces: Piece[] = [{ node: chain[index], from, chars: headChars }];
  let candidate = chain[index].data.slice(from, from + headChars);

  for (const follower of chain.slice(index + 1)) {
    const stop = follower.data.search(/\s/);
    const chars = stop === -1 ? follower.data.length : stop;
    if (chars === 0) break;

    pieces.push({ node: follower, from: 0, chars });
    candidate += follower.data.slice(0, chars);
    if (stop !== -1) break;
  }

  const address = splitLinks(candidate).find(isLink);
  if (address === undefined) return false;
  // Adres ma zaczynać się dokładnie tam, gdzie urwał się lewy kawałek. `…h` +
  // `https://a.pl` daje kandydata, w którym strona zaczyna się kawałek dalej —
  // tam nic nie skleiliśmy, tylko złożyliśmy dwa zdania obok siebie.
  if (!candidate.startsWith(address.text)) return false;
  // Człowiek trzyma to w zaznaczeniu — odnośnik zabrałby mu adres spod paska.
  if (pieces.some((piece) => isSelected(piece.node))) return false;

  // Z kandydata bierzemy tyle, ile naprawdę jest adresem — kropka zdania zostaje
  // tam, gdzie stała.
  const moved: Text[] = [];
  let needed = address.text.length;
  for (const piece of pieces) {
    if (needed <= 0) break;
    const chars = Math.min(needed, piece.chars);
    moved.push(cutOut(piece.node, piece.from, chars));
    needed -= chars;
  }

  const link = document.createElement('a');
  link.setAttribute('href', address.href);
  chain[index].after(link);
  for (const text of moved) link.appendChild(text);
  for (const piece of pieces) if (piece.node.data === '') piece.node.remove();

  return true;
}

/** Wycina `chars` znaków z `node` poczawszy od `from` i oddaje je jako własny węzeł. */
function cutOut(node: Text, from: number, chars: number): Text {
  const text = document.createTextNode(node.data.slice(from, from + chars));
  node.deleteData(from, chars);
  return text;
}

/**
 * Kawałki tekstu idące jeden za drugim, pogrupowane w łańcuchy.
 *
 * Sąsiadami są te węzły, między którymi w zdaniu nie ma nic: ani znaku, ani `<br>`
 * (to łamie wiersz, więc i zdanie), ani słowa zamkniętego w odnośniku — jego litery
 * należą do swojego linku i sklejać ich z niczym nie wolno.
 */
function textChains(element: HTMLElement): Text[][] {
  const chains: Text[][] = [];
  let chain: Text[] = [];

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node: Node) =>
      node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'A'
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as HTMLElement).tagName === 'BR') chain = [];
      continue;
    }

    const text = node as Text;
    if (text.data === '') continue;

    if (chain.length === 0) {
      chain = [text];
      chains.push(chain);
    } else {
      chain.push(text);
    }
  }

  return chains;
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
 * never reaches the DOM, where it would run immediately. Its addresses are linked
 * before the fragment touches the document, which is the last moment nobody is
 * holding a caret inside it yet.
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
  linkifyElement(holder);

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
/** …and the same for a string of HTML the paragraph is built from. */
const anchorHtml = (label: string, href: string): string =>
  `<a href="${escapeText(href)}">${escapeText(label)}</a>`;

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
