/**
 * What a paragraph of a workspace document is allowed to contain.
 *
 * The document is the one place in this app that stores markup written by
 * somebody else and paints it in another person's browser. That is a stored-XSS
 * machine unless the markup is filtered where it is written — not in the browser
 * that will read it — so every paragraph goes through here before it reaches the
 * database, whatever route carried it.
 *
 * Two decisions make the filter small enough to trust:
 *
 * * **Inline only.** A paragraph's shape (`h1`, list item, alignment, quote) is a
 *   column in the database, and the window builds that element itself. So no
 *   block-level tag has any business inside `html`, and the allowlist is a
 *   handful of inline names.
 * * **Styles are named, not parsed loosely.** A `style` attribute survives
 *   property by property, each matched against a plain pattern, which is what
 *   throws away `position:absolute`, `background:url(…)` and everything else that
 *   is a layout or a network trick rather than what the text looks like.
 *
 * `img` is not on the list on purpose: a picture is its own block, its own row,
 * and the `<img>` address is written by the server from that row.
 */
import sanitizeHtml from 'sanitize-html';

/** Inline markup the toolbar can produce — nothing else is worth keeping. */
const ALLOWED_TAGS = [
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'code',
  'mark',
  'br',
  'a',
  'span',
];

/**
 * Every style property a person can pick in the toolbar, with the shape we write
 * for it. Anything else — `position`, `background`, `-webkit-…`, an `expression`
 * or a `url()` — has no match and goes away with the declaration.
 */
/** Hex, `rgb(…)`, or a colour name — the three ways a browser writes a colour. */
const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]{3,20}$/i];

const ALLOWED_STYLES = {
  '*': {
    'font-family': [/^[\w\s,'"-]{1,120}$/],
    'font-size': [/^\d{1,3}(\.\d+)?px$/],
    color: COLOR,
    'background-color': [...COLOR, /^transparent$/],
    'text-decoration': [/^(underline|line-through|none)( underline| line-through)?$/],
    'font-weight': [/^(bold|bolder|\d{3})$/],
    'font-style': [/^italic$/],
    'line-height': [/^\d{1,3}(\.\d+)?$/],
  },
};

/** `href` of a pasted link: a web address, nothing that runs in this origin. */
const ALLOWED_SCHEMES = ['http', 'https', 'mailto'];

const OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  // `style` has to be allowed *and* filtered: naming the properties below is what
  // keeps a `position:absolute` or a `background:url(…)` out, but if the attribute
  // itself is not on the list, no style survives either — including the good ones.
  allowedAttributes: { a: ['href'], '*': ['style'] },
  allowedStyles: ALLOWED_STYLES,
  allowedSchemes: ALLOWED_SCHEMES,
  // A tag we do not know keeps its words and loses its markup: the person who
  // pasted a table does not lose their sentence, and nobody gets their `<object>`.
  disallowedTagsMode: 'discard',
  enforceHtmlBoundary: false,
};

/**
 * The safe form of one paragraph: a fragment of inline HTML, empty when nothing
 * in it was worth keeping.
 *
 * @param {unknown} html
 * @returns {string}
 */
export function sanitizeBlockHtml(html) {
  const text = typeof html === 'string' ? html : '';
  // `&nbsp;` is what a browser leaves behind when a paragraph looks empty; the
  // whitespace a stripped tag left behind is not content either.
  const clean = sanitizeHtml(text, OPTIONS).replace(/^(?:\s|&nbsp;)+/, '').trim();

  // A paragraph of nothing but line breaks is an empty paragraph: storing it as ""
  // is what lets the window say "this one is empty" without parsing anything.
  return /^(?:<br \/>|<br>|\s|&nbsp;)*$/.test(clean) ? '' : clean;
}
