import { Chess, DEFAULT_POSITION } from './vendor/chess.js';

const TAG = /^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]/;
const RESULT = /(?:^|\s)(?:1-0|0-1|1\/2-1\/2|\*)\s*$/;

export function splitPgnGames(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const chunks = [];
  let current = [];
  let hasMoves = false;
  let previous = '';

  const flush = () => {
    if (current.some((line) => line.trim())) chunks.push(current.join('\n').trim());
    current = [];
    hasMoves = false;
  };

  for (const line of lines) {
    const tag = line.match(TAG);
    const startsGame = tag?.[1].toLowerCase() === 'event' && current.length > 0 && hasMoves;
    const followsResult = tag && RESULT.test(previous) && hasMoves;
    if (startsGame || followsResult) flush();
    current.push(line);
    if (!tag && line.trim()) hasMoves = true;
    if (line.trim()) previous = line.trim();
  }
  flush();
  return chunks;
}

export function parsePgnCollection(text) {
  const games = [];
  const errors = [];
  splitPgnGames(text).forEach((pgn, index) => {
    try {
      const game = new Chess();
      game.loadPgn(pgn);
      const moves = game.history({ verbose: true });
      const finalFen = game.fen();
      while (game.undo()) { /* rewind to the position declared by the PGN */ }
      const startFen = game.fen();
      const headers = game.getHeaders();
      games.push({
        pgn,
        headers,
        moves,
        startFen,
        finalFen,
        explicitFen: fenTag(pgn),
      });
    } catch {
      errors.push({ index: index + 1, message: 'nieprawidłowy PGN lub ruch — sprawdź zapis' });
    }
  });
  return { games, errors };
}

export function parsePgn(text) {
  const { games, errors } = parsePgnCollection(text);
  if (errors.length) throw new Error(`Partia ${errors[0].index}: ${errors[0].message}`);
  if (games.length !== 1) throw new Error(games.length ? 'Wklej jedną partię, nie kilka.' : 'PGN jest pusty.');
  return games[0];
}

export function fenTag(pgn) {
  const match = String(pgn ?? '').match(/^\s*\[FEN\s+"([^"]+)"\]/im);
  return match?.[1] || null;
}

function isFen(value) {
  try {
    new Chess(String(value).trim());
    return true;
  } catch {
    return false;
  }
}

export function parsePositionInput(text, fen = '') {
  const source = String(text ?? '').trim();
  const startFen = String(fen ?? '').trim();
  if (startFen) {
    if (!isFen(startFen)) throw new Error('FEN jest nieprawidłowy.');
    if (!source) return parsedFenOnly(startFen);
    if (fenTag(source)) return parsePgn(source);
    const withFen = `[FEN "${startFen}"]\n[SetUp "1"]\n\n${source}`;
    return parsePgn(withFen);
  }
  if (isFen(source)) return parsedFenOnly(source);
  const parsed = parsePgn(source);
  if (!parsed.moves.length && !parsed.explicitFen) throw new Error('Fragment PGN nie zawiera ruchów ani FEN.');
  return parsed;
}

function parsedFenOnly(fen) {
  const game = new Chess(fen);
  return {
    pgn: '',
    headers: {},
    moves: [],
    startFen: game.fen(),
    finalFen: game.fen(),
    explicitFen: fen,
  };
}

function header(headers, key, fallback = '') {
  const value = headers?.[key];
  return value && value !== '?' && !/^\?+\.+\?+$/.test(value) ? value : fallback;
}

export function payloadFromParsed(parsed, { entryType = 'partia', source = 'reczne', ...overrides } = {}) {
  const headers = parsed.headers || {};
  const explicitFen = parsed.explicitFen || fenTag(parsed.pgn);
  const result = ['1-0', '0-1', '1/2-1/2', '*'].includes(headers.Result) ? headers.Result : '*';
  const rawDate = header(headers, 'Date');
  const date = /\d/.test(rawDate) ? rawDate : '';
  return {
    white: overrides.white ?? header(headers, 'White', '?'),
    black: overrides.black ?? header(headers, 'Black', '?'),
    result: overrides.result ?? result,
    date: overrides.date ?? date,
    event: overrides.event ?? header(headers, 'Event'),
    entry_type: entryType,
    source,
    external_id: overrides.external_id ?? null,
    pgn: parsed.pgn || '',
    start_fen: explicitFen || (parsed.startFen !== DEFAULT_POSITION ? parsed.startFen : null),
    start_at_end: entryType === 'pozycja' && !explicitFen && parsed.moves.length > 0,
    board_orientation: overrides.board_orientation ?? 'white',
    note: overrides.note ?? '',
    analysis_status: overrides.analysis_status ?? 'Nieprzeanalizowana',
  };
}

export function pgnUpTo(parsed, ply) {
  const game = new Chess(parsed.startFen);
  for (const headerName of ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result']) {
    const value = parsed.headers?.[headerName];
    if (value) game.setHeader(headerName, value);
  }
  if (parsed.explicitFen) {
    game.setHeader('SetUp', '1');
    game.setHeader('FEN', parsed.explicitFen);
  }
  const moves = parsed.moves.slice(0, Math.max(0, ply));
  for (const move of moves) game.move(move.san);
  game.setHeader('Result', ply >= parsed.moves.length ? parsed.headers?.Result || '*' : '*');
  return game.pgn();
}

export function fullPgn(parsed, savedPgn = '') {
  if (savedPgn) return savedPgn;
  if (!parsed) return '';
  return pgnUpTo(parsed, parsed.moves.length);
}
