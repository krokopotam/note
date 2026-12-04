import type {
  WorkspaceAlignment,
  WorkspaceBlock,
  WorkspaceBlockStyle,
  WorkspaceEvent,
} from '../../api/types';

/**
 * The document as data: ordering, grouping into lists, and the one decision that
 * decides whether collaborating feels fair — whose paragraph wins.
 *
 * Everything here is a pure function of blocks and events, so the rules can be
 * read and tested without a browser, a selection or a timer in the room.
 */

/**
 * Is this what an empty paragraph looks like? A browser paints `<br>` into an
 * empty contenteditable and `&nbsp;` into one it thinks is blank, so "empty" is
 * not one string.
 */
/** The paragraph shapes, spelled out because the manifest list is a plain `.js`
 * array and zod can only infer `string` from it. */
const BLOCK_STYLES = ['p', 'h1', 'h2', 'h3', 'quote', 'bullet', 'number'] as const;
const ALIGNMENTS = ['left', 'center', 'right'] as const;

/**
 * A shape that came from the server, checked rather than wished for.
 *
 * The backend will not store anything outside `WORKSPACE_BLOCK_STYLES`, but a
 * window renders what it is given, so an unexpected value falls back to an
 * ordinary paragraph instead of becoming a class name that does not exist.
 */
export function asBlockStyle(value: string): WorkspaceBlockStyle {
  return (BLOCK_STYLES as readonly string[]).includes(value) ? (value as WorkspaceBlockStyle) : 'p';
}

/** …and the same for alignment. */
export function asAlignment(value: string): WorkspaceAlignment {
  return (ALIGNMENTS as readonly string[]).includes(value) ? (value as WorkspaceAlignment) : 'left';
}

export function isEmptyHtml(html: string): boolean {
  return stripTags(html).replace(/&nbsp;/g, ' ').trim() === '';
}

/**
 * The words of a paragraph, without any markup.
 *
 * A `<br>` becomes a newline on the way, which is exactly what the browser counts
 * when it is asked how much text precedes the caret — so the seam of a merged
 * paragraph lands in the right place even when the paragraph above had a break.
 */
export function stripTags(html: string): string {
  return String(html ?? '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '');
}

/** Reading order: position first, the number the server handed out as the tie-break. */
export function sortBlocks(blocks: readonly WorkspaceBlock[]): WorkspaceBlock[] {
  return [...blocks].sort((a, b) => a.position - b.position || a.id - b.id);
}

export function blockById(blocks: readonly WorkspaceBlock[], id: number): WorkspaceBlock | null {
  return blocks.find((block) => block.id === id) ?? null;
}

/** The paragraph a new one goes under: the one we are in, or the last of all. */
export function neighbourId(blocks: readonly WorkspaceBlock[], afterId: number | null): number | null {
  if (afterId !== null) return afterId;
  const ordered = sortBlocks(blocks);
  return ordered.length === 0 ? null : ordered[ordered.length - 1].id;
}

export interface ApplyResult {
  blocks: WorkspaceBlock[];
  /** Paragraphs whose content or place changed — the window repaints exactly these. */
  touched: number[];
  /** The roster changed: re-read the document, because members and chat did too. */
  reload: boolean;
}

/**
 * Fold a page of change log into the paragraphs on screen.
 *
 * `protectedIds` are the paragraphs this person is typing in right now. Their
 * text is never replaced under the cursor — the writer wins their own paragraph,
 * and the other person sees that text on the next poll. That is the whole merge
 * policy of this app, and it is why a document can be edited by two people
 * without an editor on either side having to agree about anything else.
 */
export function applyEvents(
  blocks: readonly WorkspaceBlock[],
  events: readonly WorkspaceEvent[],
  protectedIds: ReadonlySet<number> = new Set<number>(),
): ApplyResult {
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const touched: number[] = [];
  let reload = false;

  for (const event of events) {
    if (event.kind === 'block' && event.block) {
      if (protectedIds.has(event.block.id)) continue;
      byId.set(event.block.id, event.block);
      touched.push(event.block.id);
      continue;
    }

    if (event.kind === 'block_removed') {
      if (event.block_id === null || protectedIds.has(event.block_id)) continue;
      byId.delete(event.block_id);
      continue;
    }

    if (event.kind === 'member' || event.kind === 'member_removed') reload = true;
  }

  return { blocks: sortBlocks([...byId.values()]), touched, reload };
}

/**
 * Should a remote paragraph replace the one on screen?
 *
 * The person typing in it wins; anybody else gets the server's version, which is
 * also how a writer learns what the filter kept of their own text.
 */
export function canApplyRemote(focused: boolean, hasUnsentChanges: boolean): boolean {
  return !(focused && hasUnsentChanges);
}

/** A run of paragraphs that renders together: one list, or one paragraph. */
export type RenderRun =
  | { kind: 'list'; style: 'bullet' | 'number'; blocks: WorkspaceBlock[] }
  | { kind: 'block'; block: WorkspaceBlock };

/**
 * Neighbouring bullet (or numbered) paragraphs become one `<ul>`.
 *
 * A list is not a paragraph that knows HTML; it is several paragraphs of the
 * same shape next to each other, which is what makes "make this a list" one
 * field on one row instead of a document-wide surgery.
 */
export function renderRuns(blocks: readonly WorkspaceBlock[]): RenderRun[] {
  const runs: RenderRun[] = [];

  for (const block of sortBlocks(blocks)) {
    const listStyle = block.kind === 'text' && (block.style === 'bullet' || block.style === 'number')
      ? block.style
      : null;
    const last = runs[runs.length - 1];

    if (listStyle && last && last.kind === 'list' && last.style === listStyle) {
      last.blocks.push(block);
      continue;
    }

    if (listStyle) {
      runs.push({ kind: 'list', style: listStyle, blocks: [block] });
      continue;
    }
    runs.push({ kind: 'block', block });
  }

  return runs;
}

/**
 * What a paragraph gets when Enter is pressed inside this one.
 *
 * A list continues (that is what people mean by pressing Enter twice less often),
 * a heading does not: nobody wants the next sentence to be a heading too.
 */
export function styleForNewBlock(style: WorkspaceBlockStyle): WorkspaceBlockStyle {
  return style === 'bullet' || style === 'number' ? style : 'p';
}

/** Where the toolbar's shape selector shows this paragraph. */
export const STYLE_LABELS: Record<WorkspaceBlockStyle, string> = {
  p: 'Zwykły',
  h1: 'Tytuł',
  h2: 'Nagłówek',
  h3: 'Podtytuł',
  quote: 'Cytat',
  bullet: 'Lista punktowana',
  number: 'Lista numerowana',
};

/** A paragraph to show in a list of documents when there is nothing better. */
export function preview(blocks: readonly WorkspaceBlock[], limit = 80): string {
  const words = blocks
    .map((block) => (block.kind === 'image' ? '[obraz]' : stripTags(block.html)))
    .filter((line) => line.trim() !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (words.length <= limit) return words;
  return `${words.slice(0, limit).trimEnd()}…`;
}
