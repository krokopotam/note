/**
 * The document as data: ordering, lists, and the decision about whose version of a
 * paragraph is the one on screen.
 */
import { describe, expect, it } from 'vitest';
import {
  applyEvents,
  asAlignment,
  asBlockStyle,
  blockById,
  canApplyRemote,
  isEmptyHtml,
  neighbourId,
  preview,
  renderRuns,
  sortBlocks,
  stripTags,
  styleForNewBlock,
} from './documentModel';
import type { WorkspaceBlock, WorkspaceEvent } from '../../api/types';

const block = (id: number, overrides: Partial<WorkspaceBlock> = {}): WorkspaceBlock => ({
  id,
  workspace_id: 1,
  kind: 'text',
  html: `akapit ${id}`,
  style: 'p',
  align: 'left',
  position: id,
  version: 1,
  image: null,
  updated_at: '2026-01-05T10:00:00.000Z',
  updated_by: 3,
  updated_by_name: 'ola',
  ...overrides,
});

const event = (overrides: Partial<WorkspaceEvent> = {}): WorkspaceEvent => ({
  seq: 1,
  kind: 'block',
  block_id: null,
  block: null,
  workspace: null,
  actor_name: 'ola',
  created_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

describe('kolejność akapitów', () => {
  it('reads the document by position, not by the order rows arrived in', () => {
    const ordered = sortBlocks([block(3, { position: 3 }), block(1, { position: 1 }), block(2, { position: 2 })]);

    expect(ordered.map((item) => item.id)).toEqual([1, 2, 3]);
  });

  it('breaks a tie between identical positions by the number the server handed out', () => {
    const ordered = sortBlocks([block(9, { position: 2 }), block(4, { position: 2 })]);

    expect(ordered.map((item) => item.id)).toEqual([4, 9]);
  });

  it('inserts under the paragraph it was told about, or at the end of all', () => {
    const blocks = [block(1), block(2), block(3)];

    expect(neighbourId(blocks, 2)).toBe(2);
    expect(neighbourId(blocks, null)).toBe(3);
    expect(neighbourId([], null)).toBeNull();
    expect(blockById(blocks, 7)).toBeNull();
  });
});

describe('stosowanie logu zmian', () => {
  it('replaces the text of a paragraph with what the server said', () => {
    const result = applyEvents([block(1)], [
      event({ seq: 4, block_id: 1, block: block(1, { html: '<b>poprawione</b>', version: 2 }) }),
    ]);

    expect(result.blocks[0].html).toBe('<b>poprawione</b>');
    expect(result.blocks[0].version).toBe(2);
    expect(result.touched).toEqual([1]);
    expect(result.reload).toBe(false);
  });

  it('adds a paragraph somebody else wrote, in its place', () => {
    const result = applyEvents([block(1, { position: 1 }), block(3, { position: 3 })], [
      event({ seq: 5, block_id: 2, block: block(2, { position: 2, html: 'w środku' }) }),
    ]);

    expect(result.blocks.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(result.blocks[1].html).toBe('w środku');
  });

  it('removes a paragraph that was removed', () => {
    const result = applyEvents([block(1), block(2)], [event({ seq: 6, kind: 'block_removed', block_id: 1 })]);

    expect(result.blocks.map((item) => item.id)).toEqual([2]);
  });

  it('never touches the paragraph the person is typing in', () => {
    const blocks = [block(1, { html: 'moje zdanie w toku' }), block(2)];

    const result = applyEvents(
      blocks,
      [
        event({ seq: 7, block_id: 1, block: block(1, { html: 'ktoś mnie nadpisał' }) }),
        event({ seq: 8, block_id: 2, block: block(2, { html: 'tego wolno' }) }),
      ],
      new Set([1]),
    );

    expect(result.blocks[0].html).toBe('moje zdanie w toku');
    expect(result.blocks[1].html).toBe('tego wolno');
    expect(result.touched).toEqual([2]);
  });

  it('keeps a removal too, when the paragraph in question is not protected', () => {
    const result = applyEvents([block(1)], [event({ kind: 'block_removed', block_id: 1 })], new Set([2]));

    expect(result.blocks).toEqual([]);
  });

  it('asks for a fresh read when the roster changed, and only then', () => {
    expect(applyEvents([], [event({ kind: 'member' })]).reload).toBe(true);
    expect(applyEvents([], [event({ kind: 'member_removed' })]).reload).toBe(true);
    expect(applyEvents([], [event({ kind: 'title', workspace: null })]).reload).toBe(false);
    expect(applyEvents([], [event({ kind: 'block_removed', block_id: 4 })]).reload).toBe(false);
  });

  it('survives an empty page and an event without a payload', () => {
    expect(applyEvents([block(1)], []).blocks).toHaveLength(1);
    expect(applyEvents([block(1)], [event({ kind: 'block', block: null, block_id: null })]).blocks).toHaveLength(1);
  });
});

describe('która wersja akapitu trafia na ekran', () => {
  it('leaves a paragraph alone only while somebody is typing in it', () => {
    expect(canApplyRemote(true, true)).toBe(false);
    expect(canApplyRemote(true, false)).toBe(true);
    expect(canApplyRemote(false, true)).toBe(true);
    expect(canApplyRemote(false, false)).toBe(true);
  });
});

describe('listy jako sąsiedztwo, nie jako znacznik', () => {
  it('wraps neighbouring paragraphs of the same list shape in one run', () => {
    const runs = renderRuns([
      block(1),
      block(2, { style: 'bullet' }),
      block(3, { style: 'bullet' }),
      block(4, { style: 'number' }),
      block(5, { style: 'bullet' }),
    ]);

    // Punktowana → numerowana → punktowana: trzy biegi, bo listy nie nachodzą na siebie.
    expect(runs.map((run) => (run.kind === 'list' ? `list:${run.style}` : 'block'))).toEqual([
      'block',
      'list:bullet',
      'list:number',
      'list:bullet',
    ]);
    if (runs[1].kind === 'list') expect(runs[1].blocks.map((item) => item.id)).toEqual([2, 3]);
  });

  it('never puts a picture inside a list', () => {
    const runs = renderRuns([
      block(1, { style: 'bullet' }),
      block(2, { kind: 'image', style: 'bullet' }),
    ]);

    expect(runs.map((run) => run.kind)).toEqual(['list', 'block']);
  });

  it('continues a list after Enter and does not continue a heading', () => {
    expect(styleForNewBlock('bullet')).toBe('bullet');
    expect(styleForNewBlock('number')).toBe('number');
    expect(styleForNewBlock('h1')).toBe('p');
    expect(styleForNewBlock('quote')).toBe('p');
  });
});

describe('kształt akapitu, który przyszedł z serwera', () => {
  it('accepts the shapes the API knows and falls back to an ordinary paragraph', () => {
    expect(asBlockStyle('h2')).toBe('h2');
    expect(asBlockStyle('bullet')).toBe('bullet');
    expect(asBlockStyle('tabela')).toBe('p');
    expect(asBlockStyle('')).toBe('p');
    expect(asAlignment('center')).toBe('center');
    expect(asAlignment('do_srodka')).toBe('left');
  });
});

describe('pusty akapit i zapowiedź dokumentu', () => {
  it('recognises every way a browser writes „nothing here”', () => {
    expect(isEmptyHtml('')).toBe(true);
    expect(isEmptyHtml('   ')).toBe(true);
    expect(isEmptyHtml('<br>')).toBe(true);
    expect(isEmptyHtml('<br />')).toBe(true);
    expect(isEmptyHtml('&nbsp;')).toBe(true);
    expect(isEmptyHtml('<b> </b>')).toBe(true);
    expect(isEmptyHtml('<b>słowo</b>')).toBe(false);
  });

  it('strips markup down to the words, counting a break as a newline', () => {
    // Nowline, nie spacja: tyle samo znaków liczy przeglądarka pytana o miejsce kursora.
    expect(stripTags('<b>raz</b> dwa<br>trzy')).toBe('raz dwa\ntrzy');
    expect(stripTags('<br />')).toBe('\n');
  });

  it('describes a document by its first words and its pictures', () => {
    const blocks = [
      block(1, { html: '<b>Plan</b> na poniedziałek' }),
      block(2, { kind: 'image', html: '' }),
      block(3, { html: '' }),
    ];

    expect(preview(blocks)).toBe('Plan na poniedziałek [obraz]');
  });

  it('folds the breaks of a preview into one line', () => {
    expect(preview([block(1, { html: 'raz<br>dwa' })])).toBe('raz dwa');
  });

  it('cuts a long preview at a word, with a sign that there is more', () => {
    const long = block(1, { html: 'słowo '.repeat(40) });

    expect(preview([long], 30)).toBe('słowo słowo słowo słowo słowo…');
  });
});
