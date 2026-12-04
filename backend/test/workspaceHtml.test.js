import { describe, expect, it } from 'vitest';
import { sanitizeBlockHtml } from '../src/domain/workspaceHtml.js';

/**
 * The paragraph filter is the only thing standing between what somebody pasted
 * and what every other member of the document will see painted in their browser.
 * These are not formatting tests — they are the XSS tests.
 */
describe('sanitizeBlockHtml — czego nie wolno', () => {
  it('throws away scripts and their words, and every event handler', () => {
    const dirty =
      '<span>a</span><script>alert(1)</script><b onerror="alert(2)">tresc</b><iframe src="//zly.pl"></iframe>';

    expect(sanitizeBlockHtml(dirty)).toBe('<span>a</span><b>tresc</b>');
  });

  it('keeps no style that lays out or reaches out to the network', () => {
    const dirty =
      '<span style="position:absolute;left:-9999px;background:url(javascript:1);color:red">x</span>';

    expect(sanitizeBlockHtml(dirty)).toBe('<span style="color:red">x</span>');
  });

  it('drops a link that would run in this origin and keeps one that does not', () => {
    // Zostaje samo słowo: link bez adresu donikąd nie prowadzi.
    expect(sanitizeBlockHtml('<a href="javascript:alert(1)">zle</a>')).toBe('<a>zle</a>');
    expect(sanitizeBlockHtml('<a href="https://wincyj.pl">dobre</a>')).toBe(
      '<a href="https://wincyj.pl">dobre</a>',
    );
    expect(sanitizeBlockHtml('<a href="mailto:ala@wincyj.pl">lista</a>')).toBe(
      '<a href="mailto:ala@wincyj.pl">lista</a>',
    );
  });

  it('keeps no images: a picture of a document is its own paragraph and its own address', () => {
    expect(sanitizeBlockHtml('<img src="/api/workspace-images/1">obraz<img src="x.png">')).toBe('obraz');
    expect(sanitizeBlockHtml('<img src="data:image/svg+xml,<svg onload=alert(1)>"></svg>')).toBe('');
  });

  it('keeps no stylesheets, forms or objects', () => {
    expect(sanitizeBlockHtml('<style>body{display:none}</style>tekst')).toBe('tekst');
    expect(sanitizeBlockHtml('<form action="/x"><button>klik</button></form>')).toBe('klik');
    expect(sanitizeBlockHtml('<object data="//zly.pl"></object>słowo')).toBe('słowo');
  });

  it('is not a way to smuggle a tag through an attribute', () => {
    // Atrybut, którego nie da się przeczytać bez sprzeczności, znika w całości —
    // razem z handlerem, a nie tylko z handlerem.
    expect(sanitizeBlockHtml('<span style="color:red&quot; onmouseover=&quot;alert(1)">x</span>')).toBe(
      '<span>x</span>',
    );
    expect(sanitizeBlockHtml('<a href="https://a.pl" title="<img src=x onerror=alert(1)>">tytuł</a>')).toBe(
      '<a href="https://a.pl">tytuł</a>',
    );
  });

  it('answers with nothing for input that was never markup', () => {
    expect(sanitizeBlockHtml('')).toBe('');
    expect(sanitizeBlockHtml('   ')).toBe('');
    expect(sanitizeBlockHtml('<br>')).toBe('');
    expect(sanitizeBlockHtml(undefined)).toBe('');
    expect(sanitizeBlockHtml(null)).toBe('');
    expect(sanitizeBlockHtml(42)).toBe('');
    expect(sanitizeBlockHtml({})).toBe('');
  });
});

describe('sanitizeBlockHtml — co wolno, bo z tego korzysta pasek narzędzi', () => {
  it('keeps the marks the toolbar writes', () => {
    const clean =
      '<b>pogrubienie</b><i>kursywa</i><u>podkreślenie</u><s>skreślenie</s><sup>góra</sup><sub>dół</sub><code>kod</code><mark>zakreślony</mark><br />nowa linia';

    expect(sanitizeBlockHtml(clean)).toBe(clean);
  });

  it('keeps strong and strike as the aliases a paste brings with them', () => {
    expect(sanitizeBlockHtml('<strong>ważne</strong><strike>skreślone</strike>')).toBe(
      '<strong>ważne</strong><strike>skreślone</strike>',
    );
  });

  it('keeps the font, size and colours the toolbar picks', () => {
    const clean =
      '<span style="font-family:Georgia, serif;font-size:20px;color:#b0333a;background-color:#f5e14b">zdanie</span>';

    expect(sanitizeBlockHtml(clean)).toBe(clean);
  });

  it('keeps decoration written as a style, which is how browsers store underline', () => {
    const clean = '<span style="text-decoration:underline">pod</span><span style="text-decoration:line-through">skre</span>';

    expect(sanitizeBlockHtml(clean)).toBe(clean);
  });

  it('keeps ordinary text exactly as it was', () => {
    expect(sanitizeBlockHtml('Zwyczajny akapit ze słowami.')).toBe('Zwyczajny akapit ze słowami.');
  });

  it('flattens a pasted block into the words, which the window puts in a paragraph', () => {
    expect(sanitizeBlockHtml('<h1>Nagłówek</h1><ul><li>punkt</li></ul>')).toBe('Nagłówekpunkt');
  });

  it('is idempotent — saving what the filter returned changes nothing more', () => {
    const dirty = '<p style="color:red">a<script>x</script><b>b</b></p>';
    const once = sanitizeBlockHtml(dirty);

    expect(sanitizeBlockHtml(once)).toBe(once);
  });
});
