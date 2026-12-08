/**
 * What the toolbar and the keyboard do to a paragraph — with a real DOM, because
 * a paste that is filtered wrong is a security hole, not a failing style.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  caretAtEnd,
  caretAtStart,
  fontFaceStyle,
  fontSizeStyle,
  inlineMarkup,
  insertInlineHtml,
  linkifyElement,
  pastedBlocks,
  pastedImages,
  plainToHtml,
  runCommand,
  splitAtCaret,
  textOffsetOf,
  focusAtTextOffset,
  wrapSelection,
} from './richText';
import { stripTags } from './documentModel';

/** Put one paragraph in the document and select a range of its text. */
function paragraph(html: string): HTMLElement {
  const element = document.createElement('div');
  element.contentEditable = 'true';
  element.innerHTML = html;
  document.body.append(element);
  return element;
}

/** The font and size that actually hang over the first piece of text in `element`. */
function stylesOverText(element: HTMLElement): { fontFamily: string; fontSize: string } {
  const found = { fontFamily: '', fontSize: '' };

  for (let node: HTMLElement | null = firstText(element)?.parentElement ?? null; node !== null && node !== element; node = node.parentElement) {
    found.fontFamily ||= node.style.fontFamily;
    found.fontSize ||= node.style.fontSize;
  }
  return found;
}

/** The first piece of text that has characters in it — wrapping leaves empty ones behind. */
function firstText(node: Node): Text | null {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).data === '' ? null : (node as Text);
  for (const child of Array.from(node.childNodes)) {
    const found = firstText(child);
    if (found !== null) return found;
  }
  return null;
}

/** Select `length` characters starting at `start`, counted in visible characters. */
function selectText(element: HTMLElement, start: number, length: number): void {
  const range = document.createRange();
  range.setStart(element.firstChild as Node, start);
  range.setEnd(element.firstChild as Node, start + length);

  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('pastedBlocks — co zostaje z cudzej strony', () => {
  it('keeps the words and drops the scripts and handlers', () => {
    const blocks = pastedBlocks(
      '<p>uwaga<script>alert(1)</script><b onerror="alert(2)">tresc</b></p>',
    );

    expect(blocks).toEqual([{ html: 'uwaga<b>tresc</b>', style: 'p' }]);
  });

  it('drops the controls a form brings with it', () => {
    const blocks = pastedBlocks('<p>tresc</p><form><button>klik</button><input value="pole"></form>');

    const html = blocks.map((block) => block.html).join('');
    expect(html).not.toContain('klik');
    expect(html).not.toContain('pole');
    expect(html).not.toContain('form');
  });

  it('keeps no image: a picture of a document is its own paragraph, uploaded', () => {
    expect(pastedBlocks('<p>zdjecie<img src="x.png" onerror="alert(1)"></p>')).toEqual([
      { html: 'zdjecie', style: 'p' },
    ]);
  });

  it('turns bullet points into paragraphs of the list shape', () => {
    const blocks = pastedBlocks('<ul><li>pierwszy</li><li>drugi</li></ul><ol><li>raz</li></ol>');

    expect(blocks).toEqual([
      { html: 'pierwszy', style: 'bullet' },
      { html: 'drugi', style: 'bullet' },
      { html: 'raz', style: 'number' },
    ]);
  });

  it('reads headings and quotations as shapes, not as markup in the text', () => {
    const blocks = pastedBlocks('<h1>Tytuł</h1><h3>Podtytuł</h3><blockquote>cytat</blockquote>');

    expect(blocks).toEqual([
      { html: 'Tytuł', style: 'h1' },
      { html: 'Podtytuł', style: 'h3' },
      { html: 'cytat', style: 'quote' },
    ]);
  });

  it('splits lines on a single break and leaves a blank paragraph for two', () => {
    expect(pastedBlocks('raz<br>dwa').map((block) => block.html)).toEqual(['raz', 'dwa']);
    expect(pastedBlocks('raz<br><br>dwa').map((block) => block.html)).toEqual(['raz', '', 'dwa']);
  });

  it('walks into a container that hides paragraphs, instead of copying it whole', () => {
    const blocks = pastedBlocks('<div class="strona"><p>jeden</p><div>dwa</div></div>');

    expect(blocks).toEqual([
      { html: 'jeden', style: 'p' },
      { html: 'dwa', style: 'p' },
    ]);
  });

  it('keeps the marks and the styles the document is allowed to carry', () => {
    const blocks = pastedBlocks(
      '<p><span style="font-family:Georgia;font-size:20px;color:#b0333a">zdanie</span> <u>pod</u> <s>skre</s></p>',
    );

    expect(blocks[0].html).toBe(
      '<span style="font-family: Georgia; font-size: 20px; color: rgb(176, 51, 58);">zdanie</span> <u>pod</u> <s>skre</s>',
    );
  });

  it('drops a style that lays out or reaches out, keeps the words', () => {
    const blocks = pastedBlocks(
      '<span style="position:absolute;background:url(javascript:alert(1))">x</span>',
    );

    expect(blocks[0].html).not.toContain('position');
    expect(blocks[0].html).not.toContain('javascript');
    expect(blocks[0].html).not.toContain('url');
    expect(stripTags(blocks[0].html)).toBe('x');
  });

  it('keeps a link that leads somewhere and drops one that runs', () => {
    expect(pastedBlocks('<a href="https://wincyj.pl">dobre</a>')[0].html).toBe(
      '<a href="https://wincyj.pl">dobre</a>',
    );
    expect(pastedBlocks('<a href="javascript:alert(1)">zle</a>')[0].html).toBe('zle');
  });

  it('answers with one empty paragraph when the clipboard had nothing', () => {
    expect(pastedBlocks('')).toEqual([{ html: '', style: 'p' }]);
  });

  it('reads text out of a node without trusting its markup', () => {
    const host = paragraph('<i>uwaga</i><img src="x" onerror="alert(1)"><script>alert(2)</script>');

    expect(inlineMarkup(host)).toBe('<i>uwaga</i>');
  });
});

describe('plainToHtml — sam tekst ze schowka', () => {
  it('escapes what looks like markup and keeps the line breaks', () => {
    expect(plainToHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(plainToHtml('raz\ndwa')).toBe('raz<br>dwa');
    expect(plainToHtml('a & b')).toBe('a &amp; b');
  });

  it('turns an address into a link, because that is what those letters mean', () => {
    expect(plainToHtml('wejdź na https://wincyj.pl/plan')).toBe(
      'wejdź na <a href="https://wincyj.pl/plan">https://wincyj.pl/plan</a>',
    );
    // Nagie „www.” dostaje schemat, ale na ekranie zostaje to, co ktoś wpisał.
    expect(plainToHtml('www.to.pl/x')).toBe('<a href="https://www.to.pl/x">www.to.pl/x</a>');
  });

  it('leaves the period at the end of the sentence with the sentence', () => {
    expect(plainToHtml('zobacz https://wincyj.pl.')).toBe(
      'zobacz <a href="https://wincyj.pl">https://wincyj.pl</a>.',
    );
  });

  it('linkifies every line of a pasted note', () => {
    expect(plainToHtml('https://a.pl\nzwykłe zdanie\nwww.b.pl')).toBe(
      '<a href="https://a.pl">https://a.pl</a><br>zwykłe zdanie<br><a href="https://www.b.pl">www.b.pl</a>',
    );
  });

  it('does not invent a link out of something that only looks like one', () => {
    expect(plainToHtml('email: ala@example.com')).toBe('email: ala@example.com');
    expect(plainToHtml('procent 100 www')).toBe('procent 100 www');
  });
});

describe('linki we wklejanym HTML-u', () => {
  it('makes a link out of an address that arrived as plain text', () => {
    const blocks = pastedBlocks('<p>sprawozdanie: https://wincyj.pl/raport</p>');

    expect(blocks[0].html).toBe(
      'sprawozdanie: <a href="https://wincyj.pl/raport">https://wincyj.pl/raport</a>',
    );
  });

  it('keeps a link that already was one, with its own address', () => {
    const blocks = pastedBlocks('<p><a href="https://wincyj.pl/oferta">oferta</a> tekst</p>');

    expect(blocks[0].html).toBe('<a href="https://wincyj.pl/oferta">oferta</a> tekst');
  });

  it('never nests a link inside a link', () => {
    const blocks = pastedBlocks('<p><a href="https://wincyj.pl">see https://inna.pl/x</a></p>');
    const html = blocks[0].html;

    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toBe('<a href="https://wincyj.pl">see https://inna.pl/x</a>');
  });

  it('leaves the words of a link that leads nowhere safe', () => {
    const blocks = pastedBlocks('<p><a href="javascript:alert(1)">kliknij</a></p>');

    expect(blocks[0].html).toBe('kliknij');
  });

  it('keeps an address inside other marks, not instead of them', () => {
    const blocks = pastedBlocks('<p><b>link: https://wincyj.pl</b></p>');

    expect(blocks[0].html).toBe('<b>link: <a href="https://wincyj.pl">https://wincyj.pl</a></b>');
  });

  it('makes a link out of an address the clipboard gave as bare text', () => {
    // Chromium oddaje adres z paska adresu jako HTML bez zadnych znacznikow —
    // wlasnie tak trafia tu najczesciej wklejony link.
    expect(pastedBlocks('https://wincyj.pl/plan')).toEqual([
      { html: '<a href="https://wincyj.pl/plan">https://wincyj.pl/plan</a>', style: 'p' },
    ]);
    expect(pastedBlocks('http://192.168.0.1:8080/x')).toEqual([
      { html: '<a href="http://192.168.0.1:8080/x">http://192.168.0.1:8080/x</a>', style: 'p' },
    ]);
  });

  it('links an address standing between words of a bare line', () => {
    expect(pastedBlocks('to jest strona https://a.pl, zobacz wieczorem')).toEqual([
      { html: 'to jest strona <a href="https://a.pl">https://a.pl</a>, zobacz wieczorem', style: 'p' },
    ]);
  });

  it('links an address in every line of a text that came without markup', () => {
    const blocks = pastedBlocks('https://a.pl<br>http://b.pl/x');

    expect(blocks.map((item) => item.html)).toEqual([
      '<a href="https://a.pl">https://a.pl</a>',
      '<a href="http://b.pl/x">http://b.pl/x</a>',
    ]);
  });

  it('escapes the words around a bare address instead of trusting them', () => {
    expect(pastedBlocks('kupon 5% & https://a.pl/x?u=1&v=2')).toEqual([
      {
        html: 'kupon 5% &amp; <a href="https://a.pl/x?u=1&amp;v=2">https://a.pl/x?u=1&amp;v=2</a>',
        style: 'p',
      },
    ]);
  });
});

describe('linkifyElement — adres wpisany palcami w akapit', () => {
  it('makes a link out of an address standing between words', () => {
    const element = paragraph('wejdź na https://wincyj.pl/plan wieczorem');

    expect(linkifyElement(element)).toBe(true);
    expect(element.innerHTML).toBe(
      'wejdź na <a href="https://wincyj.pl/plan">https://wincyj.pl/plan</a> wieczorem',
    );
  });

  it('changes nothing when the paragraph holds no address', () => {
    const element = paragraph('zwykłe zdanie i kropka');

    expect(linkifyElement(element)).toBe(false);
    expect(element.innerHTML).toBe('zwykłe zdanie i kropka');
  });

  it('keeps the marks around the address and leaves the sentence period outside the link', () => {
    const element = paragraph('<b>koniecznie</b> https://wincyj.pl.');

    linkifyElement(element);

    expect(element.innerHTML).toBe('<b>koniecznie</b> <a href="https://wincyj.pl">https://wincyj.pl</a>.');
  });

  it('leaves whatever is selected right now for the toolbar to work on', () => {
    const element = paragraph('zobacz https://wincyj.pl');
    selectText(element, 7, 17);

    // Klikniecie w „B" w pasku rozmywa akapit, ale zaznaczenie zostaje w nim —
    // podmieniony wezel zabrałby adres razem z zaznaczeniem.
    expect(linkifyElement(element)).toBe(false);
    expect(element.innerHTML).toBe('zobacz https://wincyj.pl');
    expect(window.getSelection()?.toString()).toBe('https://wincyj.pl');
  });

  it('never nests a link inside a link and does not need doing twice', () => {
    const element = paragraph('zobacz <a href="https://wincyj.pl">see https://inna.pl/x</a> i tyle');

    linkifyElement(element);

    expect(element.innerHTML).toBe('zobacz <a href="https://wincyj.pl">see https://inna.pl/x</a> i tyle');
    expect(linkifyElement(element)).toBe(false);
  });

  it('leaves an address that is still being typed for what it is', () => {
    const element = paragraph('https://');

    expect(linkifyElement(element)).toBe(false);
    expect(element.innerHTML).toBe('https://');
  });

  it('gives a bare www. an address to go to, keeping the letters on screen', () => {
    const element = paragraph('strona www.to.pl/x');

    linkifyElement(element);

    expect(element.innerHTML).toBe('strona <a href="https://www.to.pl/x">www.to.pl/x</a>');
  });
});

/**
 * Links of a finished row: where they lead and what they carry on screen.
 */
function anchorsOf(html: string): Array<{ href: string; text: string }> {
  const box = document.createElement('div');
  box.innerHTML = html;
  return Array.from(box.querySelectorAll('a')).map((link) => ({
    href: link.getAttribute('href') ?? '',
    text: link.textContent ?? '',
  }));
}

/** Marks a whole piece of text — what the toolbar leaves behind when it is clicked. */
function selectContents(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe('adres pocięty przez schowek — kawałki składają się w jeden link', () => {
  it('joins an address the clipboard cut right after the scheme', () => {
    // Word, PDF i edytory online oddaja jedno zdanie pokawałkowane w <span>y. Zaden
    // z tych kawałkow osobna nie jest adresem, więc bez sklejenia w bazie zostaja
    // litery — i same litery widzi każde inne okno dokumentu.
    const blocks = pastedBlocks('<span>https://</span><span>wincyj.pl/plan</span>');

    expect(anchorsOf(blocks[0].html)).toEqual([
      { href: 'https://wincyj.pl/plan', text: 'https://wincyj.pl/plan' },
    ]);
    expect(stripTags(blocks[0].html)).toBe('https://wincyj.pl/plan');
  });

  it('joins an address cut inside the scheme itself, leaving the words beside it', () => {
    const blocks = pastedBlocks('<p><span>sprawdz htt</span><span>ps://a.</span><span>pl/x i wroc</span></p>');

    expect(anchorsOf(blocks[0].html)).toEqual([{ href: 'https://a.pl/x', text: 'https://a.pl/x' }]);
    expect(stripTags(blocks[0].html)).toBe('sprawdz https://a.pl/x i wroc');
  });

  it('leaves the sentence period outside a joined address', () => {
    const blocks = pastedBlocks('<span>https://</span><span>a.pl.</span>');

    expect(anchorsOf(blocks[0].html)).toEqual([{ href: 'https://a.pl', text: 'https://a.pl' }]);
    expect(stripTags(blocks[0].html)).toBe('https://a.pl.');
  });

  it('does not swallow the next word when the address fitted its own piece', () => {
    // Ten adres widzi juz pierwszy krok — gdyby skladanie patrzyto na caly lancuch,
    // chciwy wzorzec wciagnalby do linku „i wroc”.
    const blocks = pastedBlocks('<p><span>idz do </span><b>https://a.pl</b><span> i wroc</span></p>');

    expect(anchorsOf(blocks[0].html)).toEqual([{ href: 'https://a.pl', text: 'https://a.pl' }]);
    expect(stripTags(blocks[0].html)).toBe('idz do https://a.pl i wroc');
  });

  it('breaks the joining where the clipboard broke the line', () => {
    const blocks = pastedBlocks('<span>https://</span><br><span>a.pl</span>');

    // Dwie linie to dwa akapity — adresu nie ma, bo nikt go tak nie wkleil.
    expect(blocks.map((block) => block.html)).toEqual(['<span>https://</span>', '<span>a.pl</span>']);
  });

  it('stays letters when a space walks in right after the scheme', () => {
    const blocks = pastedBlocks('<span>https://</span><span> a.pl</span>');

    expect(anchorsOf(blocks.map((block) => block.html).join(''))).toEqual([]);
  });

  it('joins an address in a paragraph that already lies on the page', () => {
    const element = paragraph('<span>https://</span><span>wincyj.pl/x</span>');

    expect(linkifyElement(element)).toBe(true);
    expect(anchorsOf(element.innerHTML)).toEqual([
      { href: 'https://wincyj.pl/x', text: 'https://wincyj.pl/x' },
    ]);
    expect(linkifyElement(element)).toBe(false);
  });

  it('never joins through a link that already stands there', () => {
    const element = paragraph('<span>idz na https://</span><a href="https://inna.pl">inna.pl</a>');

    linkifyElement(element);

    // Litery nalezace do cudzego linku nie ida do zadnego skladania.
    expect(anchorsOf(element.innerHTML)).toEqual([{ href: 'https://inna.pl', text: 'inna.pl' }]);
    expect(element.textContent).toBe('idz na https://inna.pl');
  });

  it('leaves an address being joined to the person holding it selected', () => {
    const element = paragraph('<span>https://</span><span>wincyj.pl/x</span>');
    selectContents(element.querySelectorAll('span')[1]);

    expect(linkifyElement(element)).toBe(false);
    expect(window.getSelection()?.toString()).toBe('wincyj.pl/x');
  });

  it('joins an address in a row that goes to the server as a list item', () => {
    const blocks = pastedBlocks('<ul><li><span>https://</span><span>a.pl/x</span></li></ul>');

    expect(anchorsOf(blocks[0].html)).toEqual([{ href: 'https://a.pl/x', text: 'https://a.pl/x' }]);
    expect(blocks[0].style).toBe('bullet');
  });
});

describe('pastedImages — obrazki ze schowka', () => {
  it('takes only the pictures', () => {
    const png = new File(['a'], 'kot.png', { type: 'image/png' });
    const note = new File(['b'], 'notatka.txt', { type: 'text/plain' });

    expect(pastedImages([png, note])).toEqual([png]);
    expect(pastedImages(null)).toEqual([]);
  });
});

describe('insertInlineHtml — wklejenie do edytora', () => {
  it('inserts the safe markup at the caret and keeps it safe', () => {
    const element = paragraph('start');
    selectText(element, 0, 5);

    const ok = insertInlineHtml('<b>grube</b><img src="x" onerror="alert(document.domain)"><i>kursywa</i>');

    expect(ok).toBe(true);
    expect(element.innerHTML).toBe('<b>grube</b><i>kursywa</i>');
  });

  it('refuses when there is nothing to write into', () => {
    window.getSelection()?.removeAllRanges();

    expect(insertInlineHtml('<b>cokolwiek</b>')).toBe(false);
  });
});

describe('rozbijanie i laczenie akapitu', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('cuts a paragraph where the caret sits', () => {
    const element = paragraph('polskie zdanie');
    selectText(element, 7, 0);

    expect(splitAtCaret(element)).toEqual({ before: 'polskie', after: ' zdanie' });
  });

  it('cuts inside a span, so both halves keep the shape', () => {
    const element = paragraph('<b>pogrubione</b>');
    selectText(element.querySelector('b') as HTMLElement, 5, 0);

    const split = splitAtCaret(element);

    expect(split?.before).toBe('<b>pogru</b>');
    expect(split?.after).toBe('<b>bione</b>');
  });

  it('refuses to cut when the caret is somewhere else entirely', () => {
    const element = paragraph('jeden');
    const other = paragraph('dwa');
    selectText(other, 0, 1);

    expect(splitAtCaret(element)).toBeNull();
  });

  it('knows when the caret sits at the very start or the very end', () => {
    const element = paragraph('abc');

    selectText(element, 0, 0);
    expect(caretAtStart(element)).toBe(true);
    expect(caretAtEnd(element)).toBe(false);

    selectText(element, 3, 0);
    expect(caretAtStart(element)).toBe(false);
    expect(caretAtEnd(element)).toBe(true);

    selectText(element, 1, 1);
    expect(caretAtStart(element)).toBe(false);
  });

  it('counts characters before the caret and puts the caret back there', () => {
    const element = paragraph('<b>raz</b> dwa');

    // Caret behind "raz" — three visible characters in front of it.
    const b = element.querySelector('b') as HTMLElement;
    const range = document.createRange();
    range.setStartAfter(b);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    expect(textOffsetOf(element)).toBe(3);

    focusAtTextOffset(element, 5);
    expect(textOffsetOf(element)).toBe(5);
  });
});

/** The signature `document.execCommand` has, so the mock records what was asked. */
type Exec = (command: string, userInterface: boolean, value?: string | null) => boolean;

describe('polecenia paska narzędzi', () => {
  it('asks for style before every command, so the browser writes spans and not <font>', () => {
    const exec = vi.fn<Exec>(() => true);
    document.execCommand = exec as unknown as typeof document.execCommand;

    expect(runCommand('strikeThrough')).toBe(true);

    expect(exec.mock.calls.map((call) => call[0])).toEqual(['styleWithCSS', 'strikeThrough']);
    expect(exec.mock.calls[0][2]).toBe('true');
  });

  it('sends the colour with the command', () => {
    const exec = vi.fn<Exec>(() => true);
    document.execCommand = exec as unknown as typeof document.execCommand;

    runCommand('foreColor', '#b0333a');

    expect(exec.mock.calls[1]).toEqual(['foreColor', false, '#b0333a']);
  });

  it('says no when this browser has no such command, instead of throwing', () => {
    document.execCommand = vi.fn<Exec>(() => {
      throw new Error('not supported');
    }) as unknown as typeof document.execCommand;

    expect(runCommand('bold')).toBe(false);
  });

  it('wraps the selection in a span carrying the chosen font and size', () => {
    const element = paragraph('wyraz w srodku');
    selectText(element, 0, 5);

    expect(wrapSelection(fontFaceStyle('Georgia, serif'))).toBe(true);
    expect(element.innerHTML).toBe(
      '<span style="font-family: Georgia, serif;">wyraz</span> w srodku',
    );

    // Drugie polecenie na tym samym fragmencie: wartosci moga sie zagniezdzic w kazdej
    // kolejnosci, liczy sie to, co faktycznie nad tekstem wisi.
    selectText(element.querySelector('span') as HTMLElement, 0, 5);
    expect(wrapSelection(fontSizeStyle(24))).toBe(true);

    expect(element.textContent).toBe('wyraz w srodku');
    expect(stylesOverText(element)).toEqual({ fontFamily: 'Georgia, serif', fontSize: '24px' });
  });

  it('refuses to wrap nothing, which is what a bare click in a paragraph is', () => {
    const element = paragraph('słowo');
    selectText(element, 2, 0);

    expect(wrapSelection(fontSizeStyle(24))).toBe(false);
    expect(element.innerHTML).toBe('słowo');
  });

  it('survives a selection that crosses an element edge', () => {
    const element = paragraph('<b>pogrubione</b> zwykłe');
    const selection = window.getSelection();
    const range = document.createRange();
    range.setStart(element.querySelector('b') as Node, 0, );
    range.setEnd(element.lastChild as Node, 4);
    selection?.removeAllRanges();
    selection?.addRange(range);

    expect(wrapSelection(fontSizeStyle(32))).toBe(true);
    // The words are still all there, inside a span with the size on it.
    expect(element.textContent).toBe('pogrubione zwykłe');
    expect(element.querySelector('span')?.style.fontSize).toBe('32px');
  });
});
