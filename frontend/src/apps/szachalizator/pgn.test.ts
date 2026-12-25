import { describe, expect, it } from 'vitest';
import { fullPgn, parsePgnCollection, parsePositionInput, payloadFromParsed, pgnUpTo, splitPgnGames } from '../../../../szachalizator/pgn.js';

const TWO_GAMES = `[Event "Pierwsza"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0\n\n[Event "Druga"]\n[White "C"]\n[Black "D"]\n[Result "0-1"]\n\n1. d4 d5 0-1`;

describe('Szachalizator PGN', () => {
  it('dzieli plik wielopartiowy i zachowuje metadane oraz ruchy', () => {
    expect(splitPgnGames(TWO_GAMES)).toHaveLength(2);
    const result = parsePgnCollection(TWO_GAMES);
    expect(result.errors).toEqual([]);
    expect(result.games).toHaveLength(2);
    expect(result.games[0].headers.White).toBe('A');
    expect(result.games[0].moves.map((move: { san: string }) => move.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(result.games[1].moves).toHaveLength(2);
    expect(payloadFromParsed(result.games[0]).date).toBe('');
  });

  it('raportuje niepoprawną partię bez utraty pozostałych', () => {
    const result = parsePgnCollection(`${TWO_GAMES}\n\n[Event "Zła"]\n\n1. e5 e4`);
    expect(result.games).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
  });

  it('oznacza zwykły fragment pozycji jako start od końca z historią ruchów', () => {
    const parsed = parsePositionInput('1. e4 e5 2. Nf3', '');
    const payload = payloadFromParsed(parsed, { entryType: 'pozycja' });
    expect(payload.start_at_end).toBe(true);
    expect(payload.start_fen).toBeNull();
    expect(parsed.moves).toHaveLength(3);
    expect(parsed.finalFen).not.toBe(parsed.startFen);
  });

  it('wczytuje FEN i odtwarza PGN tylko do wybranego ruchu', () => {
    const parsed = parsePgnCollection(TWO_GAMES).games[0];
    const partial = pgnUpTo(parsed, 2);
    expect(partial).toContain('1. e4 e5');
    expect(partial).toContain('[Result "*"]');
    expect(partial).not.toContain('Nf3');
    const fen = parsePositionInput('8/8/8/8/8/8/4K3/4k3 w - - 0 1', '');
    expect(fen.moves).toHaveLength(0);
    expect(payloadFromParsed(fen, { entryType: 'pozycja' }).start_fen).toBe(fen.startFen);
  });

  it('kopiuje pełny PGN, także gdy zapisany wpis ma tylko FEN', () => {
    const parsed = parsePgnCollection(TWO_GAMES).games[0];
    expect(fullPgn(parsed, parsed.pgn)).toBe(parsed.pgn);
    const generated = fullPgn(parsed);
    expect(generated).toContain('1. e4 e5 2. Nf3 1-0');
    expect(generated).toContain('[Result "1-0"]');

    const fen = parsePositionInput('8/8/8/8/8/8/4K3/4k3 w - - 0 1', '');
    const fenPgn = fullPgn(fen);
    expect(fenPgn).toContain('[SetUp "1"]');
    expect(fenPgn).toContain(`[FEN "${fen.startFen}"]`);
    expect(fenPgn).toContain('[Result "*"]');
  });
});
