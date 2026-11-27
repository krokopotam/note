/**
 * The token stream, cut into pieces the way the network hands them over.
 *
 * These tests are the reason the parser is a separate module: the interesting
 * cases are all about where a chunk happens to end, and no browser or model is
 * needed to prove them.
 */
import { describe, expect, it } from 'vitest';
import { createSseReader, parseEventData, splitLines } from './sse';

describe('splitLines', () => {
  it('keeps the tail that is not a line yet', () => {
    expect(splitLines('data: a\n\ndata: b\n')).toEqual({
      lines: ['data: a', '', 'data: b'],
      rest: '',
    });
  });

  it('leaves an unfinished line in rest instead of guessing', () => {
    expect(splitLines('data: a\ndata: br')).toEqual({ lines: ['data: a'], rest: 'data: br' });
  });

  it('drops the carriage return of a CRLF pair', () => {
    expect(splitLines('data: a\r\ndata\r').lines).toEqual(['data: a']);
  });
});

describe('parseEventData', () => {
  it('reads a token in the shape the translator service writes', () => {
    expect(parseEventData('{"token":"Cze"}')).toEqual({ kind: 'token', token: 'Cze' });
  });

  it('reads a token in the OpenAI shape a model may answer with', () => {
    expect(parseEventData('{"choices":[{"delta":{"content":"ść"}}]}')).toEqual({
      kind: 'token',
      token: 'ść',
    });
  });

  it('recognises the end of the stream', () => {
    expect(parseEventData('[DONE]')).toEqual({ kind: 'done' });
  });

  it('recognises a refusal carried inside the stream', () => {
    expect(parseEventData('{"error":"Wybierz model wzrokowy"}')).toEqual({
      kind: 'error',
      message: 'Wybierz model wzrokowy',
    });
  });

  it('ignores what it does not understand, rather than showing it', () => {
    expect(parseEventData('')).toEqual({ kind: 'ignored' });
    expect(parseEventData('not json')).toEqual({ kind: 'ignored' });
    expect(parseEventData('{"usage":{"total":3}}')).toEqual({ kind: 'ignored' });
    expect(parseEventData('null')).toEqual({ kind: 'ignored' });
  });

  it('keeps an empty token out of the way but does not lose a space', () => {
    expect(parseEventData('{"token":""}')).toEqual({ kind: 'ignored' });
    expect(parseEventData('{"token":" "}')).toEqual({ kind: 'token', token: ' ' });
  });
});

describe('createSseReader', () => {
  it('stitches one event split across three chunks', () => {
    const reader = createSseReader();
    expect(reader.push('data: {"tok')).toEqual([]);
    expect(reader.push('en":"a')).toEqual([]);
    expect(reader.push('"}\n\n')).toEqual([{ kind: 'token', token: 'a' }]);
  });

  it('takes several events out of one chunk, in order', () => {
    const reader = createSseReader();
    expect(reader.push('data: {"token":"a"}\n\ndata: {"token":"b"}\n\n')).toEqual([
      { kind: 'token', token: 'a' },
      { kind: 'token', token: 'b' },
    ]);
  });

  it('stops at [DONE] and reports nothing after it', () => {
    const reader = createSseReader();
    expect(reader.push('data: [DONE]\n\ndata: {"token":"po"})')).toEqual([{ kind: 'done' }]);
  });

  it('forgets a line that is not an event at all', () => {
    const reader = createSseReader();
    expect(reader.push(': comment\nevent: ping\n')).toEqual([]);
  });
});
