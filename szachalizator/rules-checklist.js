import { Chess, validateFen } from './vendor/chess.js';
import { calculateTacticalStats } from './tactical-stats.js';
import { calculateTensionStats, TENSION_CONFIG } from './tension-stats.js';

export const RULE_CONFIG = Object.freeze({
  values: TENSION_CONFIG.values,
  openingPlies: 10,
  endgameNonPawn: 6,
  endgameNonPawnLate: 10,
  lateEndgamePly: 30,
  developmentWarningPawns: 3,
  developmentWarningMinors: 2,
  castlingWarningPly: 8,
  materialAdvantage: 2,
  deltaBuild: 6,
  deltaRelieve: -6,
  mobilityWarning: 1,
  overDefense: 2,
  detailsLimit: 12,
});

export const STATUS_LABELS = Object.freeze({
  ok: 'OK', warning: 'Uwaga', violation: 'Naruszenie', neutral: 'Neutralne', manual: 'Ręczne', no_engine: 'Brak silnika',
});
export const PHASE_LABELS = Object.freeze({ opening: 'Debiut', middlegame: 'Gra środkowa', endgame: 'Końcówka' });
export const RULE_GROUPS = Object.freeze(['Aagaard', 'Silman', 'Nimzowitsch', 'Steinitz', 'Fine', 'Kmoch', 'Praktyczne']);

const VALUES = RULE_CONFIG.values;
const POLISH = { p: 'P', n: 'S', b: 'G', r: 'W', q: 'H', k: 'K' };
const other = (color) => color === 'w' ? 'b' : 'w';
const fileOf = (square) => square % 8;
const rankOf = (square) => Math.floor(square / 8);
const squareName = (square) => `${'abcdefgh'[fileOf(square)]}${rankOf(square) + 1}`;
const squareIndex = (name) => {
  const file = 'abcdefgh'.indexOf(name?.[0]);
  const rank = Number(name?.[1]);
  return file < 0 || rank < 1 || rank > 8 ? -1 : file + (rank - 1) * 8;
};
const inside = (file, rank) => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const valueOf = (piece) => VALUES[piece?.type] || 0;
const pieceText = (piece, square) => `${POLISH[piece.type]}${squareName(square)}`;
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRECTIONS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const ROOK_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUEEN_DIRECTIONS = [...BISHOP_DIRECTIONS, ...ROOK_DIRECTIONS];
const CENTER = new Set([27, 28, 35, 36]);

function parsePosition(fen) {
  const input = String(fen).trim().split(/\s+/);
  let normalized;
  if (input.length === 6) {
    normalized = input.join(' ');
    const validation = validateFen(normalized);
    if (!validation.ok) throw new Error(validation.error);
  } else normalized = new Chess(fen).fen({ forceEnpassantSquare: true });
  const tokens = normalized.split(' ');
  const board = Array(64).fill(null);
  let rank = 7;
  let file = 0;
  for (const char of tokens[0]) {
    if (char === '/') { rank -= 1; file = 0; }
    else if (/\d/.test(char)) file += Number(char);
    else {
      board[rank * 8 + file] = { color: char === char.toUpperCase() ? 'w' : 'b', type: char.toLowerCase() };
      file += 1;
    }
  }
  return { board, turn: tokens[1], ep: tokens[3] === '-' ? null : squareIndex(tokens[3]), fen: normalized };
}

function kingSquare(board, color) {
  for (let square = 0; square < 64; square += 1) {
    const piece = board[square];
    if (piece?.color === color && piece.type === 'k') return square;
  }
  return -1;
}

function rawAttacks(board, from) {
  const piece = board[from];
  if (!piece) return [];
  const result = [];
  const file = fileOf(from);
  const rank = rankOf(from);
  const step = (df, dr) => {
    const f = file + df;
    const r = rank + dr;
    if (inside(f, r)) result.push(r * 8 + f);
  };
  if (piece.type === 'p') {
    const direction = piece.color === 'w' ? 1 : -1;
    step(-1, direction); step(1, direction);
    return result;
  }
  if (piece.type === 'n' || piece.type === 'k') {
    for (const [df, dr] of piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS) step(df, dr);
    return result;
  }
  const directions = piece.type === 'b' ? BISHOP_DIRECTIONS : piece.type === 'r' ? ROOK_DIRECTIONS : QUEEN_DIRECTIONS;
  for (const [df, dr] of directions) {
    let f = file + df;
    let r = rank + dr;
    while (inside(f, r)) {
      const target = r * 8 + f;
      result.push(target);
      if (board[target]) break;
      f += df; r += dr;
    }
  }
  return result;
}

function attackedRaw(board, target, byColor) {
  if (target < 0) return false;
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (piece?.color !== byColor) continue;
    const df = fileOf(target) - fileOf(from);
    const dr = rankOf(target) - rankOf(from);
    if (piece.type === 'p' && dr === (piece.color === 'w' ? 1 : -1) && Math.abs(df) === 1) return true;
    if (piece.type === 'n' && KNIGHT_STEPS.some(([x, y]) => x === df && y === dr)) return true;
    if (piece.type === 'k' && Math.max(Math.abs(df), Math.abs(dr)) === 1) return true;
    if (!['p', 'n', 'k'].includes(piece.type)) {
      const diagonal = df !== 0 && dr !== 0 && Math.abs(df) === Math.abs(dr);
      const straight = (df === 0) !== (dr === 0);
      if ((piece.type === 'b' && diagonal) || (piece.type === 'r' && straight) || (piece.type === 'q' && (diagonal || straight))) {
        const sf = Math.sign(df);
        const sr = Math.sign(dr);
        let f = fileOf(from) + sf;
        let r = rankOf(from) + sr;
        let clear = true;
        while (f !== fileOf(target) || r !== rankOf(target)) {
          if (board[r * 8 + f]) { clear = false; break; }
          f += sf; r += sr;
        }
        if (clear) return true;
      }
    }
  }
  return false;
}

function phaseFor(board, ply) {
  let nonPawn = 0;
  for (const piece of board) if (piece && !['p', 'k'].includes(piece.type)) nonPawn += valueOf(piece);
  if (nonPawn <= RULE_CONFIG.endgameNonPawn || (nonPawn <= RULE_CONFIG.endgameNonPawnLate && ply >= RULE_CONFIG.lateEndgamePly)) return 'endgame';
  if (ply <= RULE_CONFIG.openingPlies || (nonPawn >= 28 && ply <= 15)) return 'opening';
  return 'middlegame';
}

function normalizeMove(move, turn) {
  if (!move) return null;
  if (typeof move === 'string') {
    const uci = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? move : '';
    return { san: move, uci, from: uci.slice(0, 2), to: uci.slice(2, 4), color: other(turn) };
  }
  const san = move.san || move.uci || '';
  const uci = move.uci || `${move.from || ''}${move.to || ''}`;
  return {
    ...move, san, uci, from: move.from || uci.slice(0, 2), to: move.to || uci.slice(2, 4), color: move.color || other(turn),
    pawn: move.piece === 'p' || /^[a-h](?:[1-8]|x)/.test(san),
    capture: Boolean(move.captured) || san.includes('x'), castle: san.includes('O-O'), queen: move.piece === 'q' || san.startsWith('Q'),
  };
}

function prepareContext(ctx) {
  if (ctx?.__rulesPrepared) return ctx;
  const fen = ctx.fen;
  const prevFen = ctx.prevFen || null;
  const ply = ctx.ply ?? ctx.moveHistory?.length ?? 0;
  const position = parsePosition(fen);
  const tactical = ctx.tactical || calculateTacticalStats(fen);
  const tension = ctx.tension || calculateTensionStats(fen, prevFen, ply);
  const historyColors = Array(ply).fill(position.turn);
  if (ply > 0) {
    historyColors[ply - 1] = other(position.turn);
    for (let index = ply - 2; index >= 0; index -= 1) historyColors[index] = other(historyColors[index + 1]);
  }
  const history = (ctx.moveHistory || []).slice(0, ply).map((move, index) => normalizeMove(move, historyColors[index] || position.turn));
  const move = normalizeMove(ctx.move || history[history.length - 1], position.turn);
  const nonPawn = (side) => position.board.reduce((sum, piece) => sum + (piece?.color === side && !['p', 'k'].includes(piece.type) ? valueOf(piece) : 0), 0);
  return {
    ...ctx, __rulesPrepared: true, fen: position.fen, prevFen, ply, board: position.board, turn: position.turn,
    tactical, tension, previousTension: ctx.previousTension || null, move, moveHistory: history,
    phase: phaseFor(position.board, ply), material: { w: nonPawn('w'), b: nonPawn('b') },
  };
}

function result(status, evidence, squares = [], arrows = [], code = '') {
  return {
    status, evidence, code,
    squares: squares.filter((square) => Number.isInteger(square) && square >= 0 && square < 64),
    arrows: arrows.filter((arrow) => /^[a-h][1-8]$/.test(arrow.start) && /^[a-h][1-8]$/.test(arrow.end)),
  };
}
function both(fn) { return { w: fn('w'), b: fn('b') }; }
function neutralBoth(evidence) { return both(() => result('neutral', evidence)); }
function manualBoth(evidence, code = 'manual') { return both(() => result('manual', evidence, [], [], code)); }
function phaseNeutral(phase) { return neutralBoth(`Reguła dotyczy fazy: ${PHASE_LABELS[phase] || phase}.`); }
function sideName(side) { return side === 'w' ? 'Białe' : 'Czarne'; }
function pinnedSquares(ctx, side) {
  const metric = ctx.tactical.sides[side]?.metrics.pinned;
  if (Array.isArray(metric?.geometricPinnedSquares)) return new Set(metric.geometricPinnedSquares);
  return new Set((metric?.details || []).filter((item) => item.geometric).map((item) => item.square));
}
function ruleAttacks(ctx, from) {
  const piece = ctx.board[from];
  if (!piece || pinnedSquares(ctx, piece.color).has(from)) return [];
  return rawAttacks(ctx.board, from);
}
function pieces(ctx, side, types = null) {
  const result = [];
  for (let square = 0; square < 64; square += 1) {
    const piece = ctx.board[square];
    if (piece?.color === side && (!types || types.includes(piece.type))) result.push({ square, piece });
  }
  return result;
}
function material(ctx, side) {
  return ctx.board.reduce((sum, piece) => sum + (piece?.color === side && piece.type !== 'k' ? valueOf(piece) : 0), 0);
}
function pawnStructure(ctx, side) {
  const pawns = pieces(ctx, side, ['p']);
  const isolated = [];
  const doubled = [];
  const backward = [];
  const free = [];
  const hanging = new Set((ctx.tactical.sides[other(side)]?.metrics.hanging.details || []).filter((item) => item.piece === 'p').map((item) => item.square));
  for (const { square } of pawns) {
    const file = fileOf(square);
    const rank = rankOf(square);
    const direction = side === 'w' ? 1 : -1;
    const ownOnFile = pawns.filter((item) => fileOf(item.square) === file).length;
    if (ownOnFile > 1) doubled.push(square);
    if (!pawns.some((item) => Math.abs(fileOf(item.square) - file) === 1)) isolated.push(square);
    const behind = pawns.some((item) => Math.abs(fileOf(item.square) - file) === 1 && (side === 'w' ? rankOf(item.square) < rank : rankOf(item.square) > rank));
    if (!behind && pawns.some((item) => Math.abs(fileOf(item.square) - file) === 1 && rankOf(item.square) === rank + direction)) backward.push(square);
    const ahead = (item) => side === 'w' ? rankOf(item.square) > rank : rankOf(item.square) < rank;
    const ownAhead = pawns.some((item) => Math.abs(fileOf(item.square) - file) <= 1 && ahead(item));
    const enemyAhead = pieces(ctx, other(side), ['p']).some((item) => Math.abs(fileOf(item.square) - file) <= 1 && ahead(item));
    if (!ownAhead && !enemyAhead) free.push(square);
  }
  const details = [...isolated, ...doubled, ...backward, ...free, ...hanging].map((square) => ({
    square, text: `${pieceText(ctx.board[square], square)} — ${isolated.includes(square) ? 'izolowany' : doubled.includes(square) ? 'zdublowany' : backward.includes(square) ? 'cofnięty' : free.includes(square) ? 'wolny' : 'wiszący'}`,
    squares: [square],
  }));
  return { pawns, isolated, doubled, backward, free, hanging: [...hanging], details, weakness: isolated.length + doubled.length + backward.length + hanging.size };
}
function kingCastled(ctx, side) {
  const king = kingSquare(ctx.board, side);
  if (king < 0) return false;
  const home = (side === 'w' ? 0 : 7) * 8;
  if (king === home + 6 || king === home + 2) return true;
  return Boolean(ctx.moveHistory?.some((move) => move.castle && move.color === side));
}
function kingShieldFiles(kingFile) {
  if (kingFile >= 6) return [5, 6, 7];
  if (kingFile <= 2) return [0, 1, 2];
  return [kingFile - 1, kingFile, kingFile + 1];
}
function kingSafety(ctx, side) {
  const king = kingSquare(ctx.board, side);
  if (king < 0) return { score: 0, shield: 0, zoneAttacks: 0, castled: false, details: [] };
  const homeRank = side === 'w' ? 0 : 7;
  const castled = kingCastled(ctx, side);
  const shieldFiles = kingShieldFiles(fileOf(king));
  const shield = pieces(ctx, side, ['p']).filter(({ square }) => shieldFiles.includes(fileOf(square)) && (side === 'w' ? rankOf(square) >= homeRank + 1 && rankOf(square) <= homeRank + 2 : rankOf(square) <= homeRank - 1 && rankOf(square) >= homeRank - 2)).length;
  const zone = [];
  for (let df = -1; df <= 1; df += 1) for (let dr = -1; dr <= 1; dr += 1) {
    const f = fileOf(king) + df;
    const r = rankOf(king) + dr;
    if (inside(f, r)) zone.push(r * 8 + f);
  }
  const zoneAttacks = pieces(ctx, other(side)).filter(({ square }) => ruleAttacks(ctx, square).some((target) => zone.includes(target))).length;
  const openFiles = shieldFiles.filter((file) => !pieces(ctx, side, ['p']).some((item) => fileOf(item.square) === file)).length;
  const score = shield - zoneAttacks * 2 - openFiles + (castled ? 2 : 0);
  return { score, shield, zoneAttacks, castled, openFiles, details: zone.filter((square) => attackedRaw(ctx.board, square, other(side))) };
}
function development(ctx, side) {
  const starts = side === 'w' ? [1, 6, 2, 5] : [57, 62, 58, 61];
  const minors = pieces(ctx, side, ['n', 'b']);
  const developed = minors.filter(({ square }) => !starts.includes(square)).length;
  const queen = pieces(ctx, side, ['q'])[0];
  const queenEarly = Boolean(queen && queen.square !== (side === 'w' ? 3 : 59) && ctx.ply <= 10);
  const king = kingSquare(ctx.board, side);
  return { developed, total: minors.length, queenEarly, castled: kingCastled(ctx, side), king };
}
function mobility(ctx, side, square) {
  if (pinnedSquares(ctx, side).has(square)) return 0;
  const own = ctx.board[square]?.color === side;
  if (!own) return 0;
  return ruleAttacks(ctx, square).filter((target) => ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))).length;
}
function worstPiece(ctx, side) {
  const candidates = pieces(ctx, side, ['n', 'b', 'r', 'q']).map(({ square, piece }) => {
    let penalty = 0;
    if (piece.type === 'n' && (fileOf(square) === 0 || fileOf(square) === 7)) penalty += 2;
    if (piece.type === 'b') {
      const color = (fileOf(square) + rankOf(square)) % 2;
      const sameColorPawns = pieces(ctx, side, ['p']).filter((item) => (fileOf(item.square) + rankOf(item.square)) % 2 === color).length;
      if (sameColorPawns >= 2) penalty += 2;
    }
    if (piece.type === 'r' && rankOf(square) === (side === 'w' ? 0 : 7) && ctx.board[square + (side === 'w' ? 8 : -8)]?.color === side) penalty += 2;
    const moves = mobility(ctx, side, square);
    return { square, piece, moves, penalty, score: moves - penalty };
  }).sort((a, b) => a.score - b.score || a.square - b.square);
  return candidates[0] || null;
}
function space(ctx, side) {
  const opponentHalf = (square) => side === 'w' ? rankOf(square) >= 4 : rankOf(square) < 4;
  const controlled = new Set();
  for (const { square } of pieces(ctx, side)) {
    for (const target of ruleAttacks(ctx, square)) {
      if (opponentHalf(target) && ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))) controlled.add(target);
    }
  }
  const central = [...controlled].filter((square) => fileOf(square) >= 2 && fileOf(square) <= 5);
  return { count: controlled.size, central: central.length, squares: [...controlled].sort((a, b) => b - a).slice(0, RULE_CONFIG.detailsLimit) };
}
function centerControl(ctx, side) {
  const occupation = pieces(ctx, side, ['p']).filter(({ square }) => CENTER.has(square) || (fileOf(square) >= 2 && fileOf(square) <= 5 && rankOf(square) >= 2 && rankOf(square) <= 5)).length;
  const attacks = pieces(ctx, side).reduce((sum, { square }) => sum + ruleAttacks(ctx, square).filter((target) => CENTER.has(target)).length, 0);
  return { occupation, attacks, score: occupation + attacks };
}
function openFiles(ctx, side) {
  const result = [];
  for (let file = 0; file < 8; file += 1) {
    const ownPawns = pieces(ctx, side, ['p']).filter((item) => fileOf(item.square) === file).length;
    const enemyPawns = pieces(ctx, other(side), ['p']).filter((item) => fileOf(item.square) === file).length;
    const ownHeavy = pieces(ctx, side, ['r', 'q']).filter((item) => fileOf(item.square) === file).length;
    const enemyHeavy = pieces(ctx, other(side), ['r', 'q']).filter((item) => fileOf(item.square) === file).length;
    if (!ownPawns && ownHeavy) result.push({ file, type: enemyPawns ? 'półotwarta' : 'otwarta', ownHeavy, enemyHeavy, control: ownHeavy > enemyHeavy });
  }
  return result;
}
function chains(ctx, side) {
  const pawns = pieces(ctx, side, ['p']);
  const result = [];
  for (const { square } of pawns) {
    const direction = side === 'w' ? 1 : -1;
    let current = square;
    const chain = [square];
    for (let step = 0; step < 2; step += 1) {
      const nextFile = fileOf(current) + (fileOf(current) < 7 ? 1 : -1);
      const nextRank = rankOf(current) + (side === 'w' ? 1 : -1);
      if (!inside(nextFile, nextRank)) break;
      const nextSquare = nextRank * 8 + nextFile;
      const next = ctx.board[nextSquare];
      if (next?.color !== side || next.type !== 'p') break;
      current = nextSquare;
      chain.push(current);
    }
    if (chain.length >= 3) result.push({ base: chain[0], tip: chain[chain.length - 1], squares: chain });
  }
  return result;
}
function passedPawns(ctx, side) {
  return pawnStructure(ctx, side).free.map((square) => {
    const direction = side === 'w' ? 8 : -8;
    const ahead = square + direction;
    const blocker = ahead >= 0 && ahead < 64 ? ctx.board[ahead] : null;
    const support = pieces(ctx, side).filter((item) => item.square !== square && ruleAttacks(ctx, item.square).includes(square)).length;
    return { square, blocker: blocker ? ahead : -1, blockerPiece: blocker?.type || null, support, text: `${pieceText(ctx.board[square], square)} — wsparcie: ${support}, blokada: ${blocker ? squareName(ahead) : 'brak'}` };
  });
}
function threats(ctx, side) {
  const metrics = ctx.tactical.sides[other(side)]?.metrics || {};
  const details = [...(metrics.check1?.details || []), ...(metrics.hanging?.details || []), ...(metrics.forks?.details || []), ...(metrics.discovered?.details || [])];
  return { count: details.length, details };
}
function engine(ctx) {
  const analysis = ctx.analysis;
  if (!analysis) return { available: false };
  const stockfish = analysis.stockfish_before || analysis.stockfish_after || analysis.stockfish;
  const available = Boolean(stockfish || analysis.pv || analysis.best_move || analysis.bestmove || analysis.cp_loss != null || analysis.wdl_drop != null || analysis.lc0 || analysis.maia);
  return { available, analysis, bestMove: analysis.best_move || analysis.bestmove || stockfish?.bestmove, pv: analysis.pv || stockfish?.pv || stockfish?.multipv?.[0]?.pv_san, cpLoss: analysis.cp_loss, wdlDrop: analysis.wdl_drop };
}
function noEngine(ctx) { return !engine(ctx).available; }
function engineResult(ctx, fallback) {
  if (noEngine(ctx)) return manualBoth('Brak zapisanej analizy silnikowej dla tego półruchu.', 'no_engine');
  const info = engine(ctx);
  const bad = Number(info.cpLoss) > 100 || Number(info.wdlDrop) > 0.1;
  return both((side) => result(bad ? 'warning' : 'ok', `Analiza: cp_loss=${info.cp_loss ?? '—'}, wdl_drop=${info.wdl_drop ?? '—'}; najlepszy ruch: ${info.bestMove || '—'}.`, [], [], fallback || ''));
}
function sideWeakness(ctx, side) {
  const structure = pawnStructure(ctx, side);
  const king = kingSafety(ctx, side);
  const ownHanging = (ctx.tactical.sides[other(side)]?.metrics.hanging.details || []).filter((item) => ctx.board[item.square]?.color === side);
  return { structure, king, hanging: ownHanging, weak: structure.weakness + ownHanging.length + (king.zoneAttacks > 0 ? 1 : 0) };
}
function previousBoard(ctx) {
  if (!ctx.prevFen) return null;
  try { return parsePosition(ctx.prevFen).board; } catch { return null; }
}
function materialChange(ctx, side) {
  const previous = previousBoard(ctx);
  if (!previous) return 0;
  const value = (board, color) => board.reduce((sum, piece) => sum + (piece?.color === color && piece.type !== 'k' ? valueOf(piece) : 0), 0);
  return value(ctx.board, side) - value(previous, side);
}
function centralPawn(ctx, side) {
  return pieces(ctx, side, ['p']).filter(({ square }) => CENTER.has(square) || [10, 18, 26, 34].includes(square));
}
function moveIsPawn(move) { return Boolean(move?.pawn || move?.piece === 'p' || /^[a-h](?:[1-8]|x)/.test(move?.san || '')); }
function moveIsCapture(move) { return Boolean(move?.capture || move?.captured || move?.san?.includes('x')); }
function kingZone(ctx, side) {
  const king = kingSquare(ctx.board, side);
  if (king < 0) return [];
  const zone = [];
  for (let df = -1; df <= 1; df += 1) for (let dr = -1; dr <= 1; dr += 1) {
    const f = fileOf(king) + df;
    const r = rankOf(king) + dr;
    if (inside(f, r)) zone.push(r * 8 + f);
  }
  return zone;
}
function evaluateMoveKind(ctx, kind) {
  if (!ctx.move && !['openingCenter', 'knightsBefore', 'pawnDevelopment', 'castledEarly', 'queenEarly', 'kingEarly', 'badBishop', 'tarrasch', 'centerPawn', 'endgameMate', 'activeKing', 'lever', 'duet', 'hangingPair', 'isolated', 'backward', 'holes', 'twoWeaknesses', 'attackWeakness', 'doubleAttack', 'engineDefense'].includes(kind)) return neutralBoth('Brak ruchu do oceny.');
  switch (kind) {
    case 'attackJustification': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const target = squareIndex(ctx.move.to);
      const attacks = target >= 0 ? ruleAttacks(ctx, target) : [];
      const aggressive = moveIsPawn(ctx.move) && kingZone(ctx, other(side)).some((square) => attacks.includes(square));
      const advantage = development(ctx, side).developed - development(ctx, other(side)).developed + centerControl(ctx, side).score - centerControl(ctx, other(side)).score + material(ctx, side) - material(ctx, other(side));
      return result(aggressive && advantage < 0 ? 'warning' : 'ok', `Agresywny ruch: ${aggressive ? 'tak' : 'nie'}; bilans rozwoju/centrum/materiału: ${advantage}.`, aggressive ? [squareIndex(ctx.move.to)] : []);
    });
    case 'activity': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const advantage = material(ctx, side) - material(ctx, other(side)) + space(ctx, side).count - space(ctx, other(side)).count;
      const passive = ctx.tension.delta.total < 0 && !moveIsCapture(ctx.move);
      return result(advantage > 0 && passive ? 'warning' : 'ok', `Przewaga: ${advantage}; Δ napięcia: ${ctx.tension.delta.total ?? '—'}; ruch: ${ctx.move.san}.`, []);
    });
    case 'openingCenter': return both((side) => {
      const centralFirst = ctx.moveHistory.slice(0, 2).some((move) => move.color === side && moveIsPawn(move) && [3, 4].includes(fileOf(squareIndex(move.from))));
      const center = centerControl(ctx, side);
      return result(centralFirst || center.occupation > 0 ? 'ok' : 'warning', `Początkowy ruch centralny: ${centralFirst ? 'tak' : 'nie'}; okupacja centrum: ${center.occupation}.`, centralPawn(ctx, side).map((item) => item.square));
    });
    case 'developingThreat': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const developing = development(ctx, side).developed > 0;
      const threat = threats(ctx, side).count > 0;
      return result(developing && threat ? 'ok' : developing ? 'warning' : 'neutral', `Rozwinięcie: ${developing ? 'tak' : 'nie'}; groźba po ruchu: ${threat ? 'tak' : 'nie'} (${ctx.move.san}).`, threats(ctx, side).details.flatMap((item) => item.squares || []));
    });
    case 'knightsBefore': return both((side) => {
      const knights = development(ctx, side);
      const bishops = pieces(ctx, side, ['b']).filter((item) => ![2, 5, 58, 61].includes(item.square)).length;
      const movedKnights = pieces(ctx, side, ['n']).filter((item) => ![1, 6, 57, 62].includes(item.square)).length;
      return result(bishops > 0 && movedKnights === 0 ? 'warning' : 'ok', `Rozwinięte skoczki: ${movedKnights}; gońce: ${bishops}; lekkie łącznie: ${knights.developed}.`, []);
    });
    case 'repeatedPiece': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const previous = ctx.moveHistory.slice(-4, -1).filter((move) => move.color === side && move.from === ctx.move.from && move.to === ctx.move.to);
      return result(previous.length && !moveIsCapture(ctx.move) ? 'warning' : 'ok', `Powtórny ruch tej samej figury: ${previous.length ? 'tak' : 'nie'}; ruch: ${ctx.move.san}.`, [squareIndex(ctx.move.from), squareIndex(ctx.move.to)]);
    });
    case 'pawnDevelopment': return both((side) => {
      if (ctx.phase !== 'opening') return result('neutral', 'Reguła dotyczy debiutu.');
      const pawnMoves = ctx.moveHistory.filter((move) => move.color === side && moveIsPawn(move)).length;
      const undeveloped = pieces(ctx, side, ['n', 'b']).filter((item) => (side === 'w' ? [1, 6, 2, 5] : [57, 62, 58, 61]).includes(item.square)).length;
      return result(pawnMoves >= RULE_CONFIG.developmentWarningPawns && undeveloped >= RULE_CONFIG.developmentWarningMinors ? 'warning' : 'ok', `Ruchy pionami: ${pawnMoves}; nierozwinięte lekkie: ${undeveloped}.`, []);
    });
    case 'queenEarly': return both((side) => {
      const queen = pieces(ctx, side, ['q'])[0];
      const early = queen && ctx.ply <= 10 && ![3, 59].includes(queen.square);
      return result(early && !development(ctx, side).castled ? 'warning' : 'ok', `Hetman: ${queen ? squareName(queen.square) : 'zbity'}; roszada: ${development(ctx, side).castled ? 'tak' : 'nie'}.`, queen ? [queen.square] : []);
    });
    case 'castledEarly': return both((side) => {
      if (ctx.phase !== 'opening') return result('neutral', 'Reguła dotyczy debiutu.');
      const item = development(ctx, side);
      return result(ctx.ply >= RULE_CONFIG.castlingWarningPly && !item.castled ? 'warning' : item.castled ? 'ok' : 'neutral', `Roszada: ${item.castled ? 'wykonana' : 'brak'}; półruch ${ctx.ply}.`, item.king >= 0 ? [item.king] : []);
    });
    case 'centerPawn': return both((side) => {
      const pawns = centralPawn(ctx, side);
      return result(pawns.length ? 'ok' : ctx.ply > 4 ? 'warning' : 'neutral', `Własne piony centralne: ${pawns.map((item) => squareName(item.square)).join(', ') || 'brak'}.`, pawns.map((item) => item.square));
    });
    case 'materialSacrifice': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const change = materialChange(ctx, side);
      if (change < 0 && noEngine(ctx)) return result('warning', `Utrata materiału: ${change}; brak PV do potwierdzenia rekompensaty (no_engine).`, [], [], 'no_engine');
      const info = engine(ctx);
      const compensated = change >= 0 || threats(ctx, side).count > 0 || centerControl(ctx, side).score > centerControl(ctx, other(side)).score;
      return result(compensated ? 'ok' : 'warning', `Zmiana materiału: ${change}; cp_loss=${info.cpLoss ?? '—'}, wdl_drop=${info.wdl_drop ?? '—'}.`, []);
    });
    case 'simplify': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const advantage = material(ctx, side) - material(ctx, other(side));
      return result(advantage >= RULE_CONFIG.materialAdvantage && moveIsCapture(ctx.move) ? 'ok' : advantage >= RULE_CONFIG.materialAdvantage ? 'warning' : 'neutral', `Przewaga materiału: ${advantage}; wymiana: ${moveIsCapture(ctx.move) ? 'tak' : 'nie'}.`, []);
    });
    case 'newWeakness': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const before = previousBoard(ctx);
      if (!before) return result('neutral', 'Brak FEN poprzedniego półruchu.');
      const oldStructure = pawnStructure({ ...ctx, board: before }, side);
      const now = pawnStructure(ctx, side);
      const created = now.isolated.filter((square) => !oldStructure.isolated.includes(square)).concat(now.doubled.filter((square) => !oldStructure.doubled.includes(square)), now.backward.filter((square) => !oldStructure.backward.includes(square)));
      return result(created.length ? 'warning' : 'ok', `Nowe słabości pionowe: ${created.map(squareName).join(', ') || 'brak'}.`, created);
    });
    case 'unblock': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const cramped = space(ctx, side).count < space(ctx, other(side)).count;
      return result(cramped && moveIsCapture(ctx.move) ? 'ok' : cramped ? 'warning' : 'neutral', `Przestrzeń: ${space(ctx, side).count} vs ${space(ctx, other(side)).count}; wymiana: ${moveIsCapture(ctx.move) ? 'tak' : 'nie'}.`, []);
    });
    case 'kingEarly': return both((side) => {
      const king = kingSquare(ctx.board, side);
      const queens = pieces(ctx, 'w', ['q']).length + pieces(ctx, 'b', ['q']).length;
      const out = king >= 0 && rankOf(king) !== (side === 'w' ? 0 : 7);
      return result(queens > 0 && out && ctx.ply > 10 ? 'warning' : 'ok', `Król: ${king >= 0 ? squareName(king) : 'brak'}; hetmany na planszy: ${queens}.`, king >= 0 ? [king] : []);
    });
    case 'doubleAttack': return both((side) => {
      const forks = ctx.tactical.sides[side]?.metrics.forks.details.length || 0;
      const checks = ctx.tactical.sides[side]?.metrics.check1.details.length || 0;
      return result(forks + checks > 0 ? 'ok' : 'neutral', `Widełki: ${forks}; szachy w 1: ${checks}.`, [...(ctx.tactical.sides[side]?.metrics.forks.details || []), ...(ctx.tactical.sides[side]?.metrics.check1.details || [])].flatMap((item) => item.squares || []));
    });
    case 'openLineAttack': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const zone = kingZone(ctx, other(side));
      const attack = ruleAttacks(ctx, squareIndex(ctx.move.to)).some((square) => zone.includes(square));
      const opened = moveIsPawn(ctx.move) || ['b', 'r', 'q'].includes(ctx.move.piece);
      return result(attack && opened ? 'ok' : attack ? 'warning' : 'neutral', `Atak na strefę króla: ${attack ? 'tak' : 'nie'}; otwarcie linii: ${opened ? 'tak' : 'nie'}.`, attack ? zone : []);
    });
    case 'engineDefense': return engineResult(ctx);
    case 'endgameMate': return both((side) => {
      if (ctx.phase !== 'endgame') return result('neutral', 'Reguła dotyczy końcówki.');
      const pawns = pieces(ctx, 'w', ['p']).length + pieces(ctx, 'b', ['p']).length;
      if (pawns) return result('neutral', 'Na planszy są piony; reguła dotyczy braku pionów.');
      const own = material(ctx, side);
      const rival = material(ctx, other(side));
      const insufficient = own <= 3 || (own <= 6 && rival <= 3);
      return result(insufficient ? 'warning' : 'ok', `Materiał niepionowy: ${own} vs ${rival}; ocena możliwości mata.`, []);
    });
    case 'activeKing': return both((side) => {
      if (ctx.phase !== 'endgame') return result('neutral', 'Reguła dotyczy końcówki.');
      const king = kingSquare(ctx.board, side);
      const active = king >= 0 && fileOf(king) >= 2 && fileOf(king) <= 5 && rankOf(king) >= 2 && rankOf(king) <= 5;
      return result(active ? 'ok' : 'warning', `Król: ${king >= 0 ? squareName(king) : 'brak'}; aktywny w centrum: ${active ? 'tak' : 'nie'}.`, king >= 0 ? [king] : []);
    });
    case 'exchangeEndgame': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const advantage = material(ctx, side) - material(ctx, other(side));
      const minors = pieces(ctx, 'w', ['n', 'b', 'r', 'q']).length + pieces(ctx, 'b', ['n', 'b', 'r', 'q']).length;
      return result(advantage >= RULE_CONFIG.materialAdvantage && moveIsCapture(ctx.move) && minors <= 8 ? 'ok' : advantage >= RULE_CONFIG.materialAdvantage ? 'warning' : 'neutral', `Przewaga: ${advantage}; figures na planszy: ${minors}; wymiana: ${moveIsCapture(ctx.move) ? 'tak' : 'nie'}.`, []);
    });
    case 'onePawn': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const ownPawns = pieces(ctx, side, ['p']).length;
      return result(ownPawns === 1 && moveIsCapture(ctx.move) && !moveIsPawn(ctx.move) ? 'ok' : ownPawns === 1 && moveIsPawn(ctx.move) && moveIsCapture(ctx.move) ? 'warning' : 'neutral', `Własne piony: ${ownPawns}; ruch: ${ctx.move.san}.`, []);
    });
    case 'badBishop': return both((side) => {
      const bishops = pieces(ctx, side, ['b']);
      const bad = bishops.filter(({ square }) => pieces(ctx, side, ['p']).filter((pawn) => (fileOf(pawn.square) + rankOf(pawn.square)) % 2 === (fileOf(square) + rankOf(square)) % 2).length >= 3);
      return result(bad.length ? 'warning' : bishops.length ? 'ok' : 'neutral', `Zły goniec (piony własnego koloru): ${bad.map((item) => squareName(item.square)).join(', ') || 'brak'}.`, bad.map((item) => item.square));
    });
    case 'tarrasch': return both((side) => {
      const passed = passedPawns(ctx, side);
      const rooks = pieces(ctx, side, ['r']);
      const behind = passed.filter((pawn) => rooks.some((rook) => fileOf(rook.square) === fileOf(pawn.square) && (side === 'w' ? rankOf(rook.square) < rankOf(pawn.square) : rankOf(rook.square) > rankOf(pawn.square))));
      const ahead = passed.filter((pawn) => rooks.some((rook) => fileOf(rook.square) === fileOf(pawn.square) && (side === 'w' ? rankOf(rook.square) > rankOf(pawn.square) : rankOf(rook.square) < rankOf(pawn.square))));
      return result(ahead.length ? 'warning' : behind.length ? 'ok' : 'neutral', `Wieża za pionem wolnym: ${behind.length}; przed pionem: ${ahead.length}.`, [...behind, ...ahead].map((item) => item.square));
    });
    case 'lever': return both((side) => {
      const item = ctx.tension.sides[side].components.pawns;
      return result(item.pairs === 0 ? 'neutral' : item.attacked > item.defenders ? 'warning' : 'ok', `Dźwignie: ${item.pairs} (centralne ${item.centralPairs}); obrońcy ${item.defenders} vs ataki ${item.attacked}.`, item.pairDetails.flatMap((detail) => detail.squares));
    });
    case 'duet': return both((side) => {
      const pawns = pieces(ctx, side, ['p']);
      const duets = pawns.filter((item) => pawns.some((otherPawn) => otherPawn.square !== item.square && rankOf(otherPawn.square) === rankOf(item.square) && Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) === 1));
      return result(duets.length ? 'ok' : 'neutral', `Aktywne duety pionowe: ${duets.map((item) => squareName(item.square)).join(', ') || 'brak'}.`, duets.map((item) => item.square));
    });
    case 'hangingPair': return both((side) => {
      const pawns = pieces(ctx, side, ['p']);
      const pair = pawns.find((item) => pawns.some((otherPawn) => otherPawn.square !== item.square && rankOf(otherPawn.square) === rankOf(item.square) && Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) === 1 && !pawns.some((support) => Math.abs(fileOf(support.square) - fileOf(item.square)) === 1 && support.square !== otherPawn.square)));
      return result(pair ? 'warning' : 'neutral', pair ? `Nieosłonięty duet przy ${squareName(pair.square)}.` : 'Brak nieosłoniętych duetów.', pair ? [pair.square] : []);
    });
    case 'isolated': return both((side) => {
      const item = pawnStructure(ctx, side);
      const blocked = item.isolated.filter((square) => {
        const ahead = square + (side === 'w' ? 8 : -8);
        return ctx.board[ahead]?.color === other(side);
      });
      return result(item.isolated.length ? 'warning' : 'neutral', `Piony izolowane: ${item.isolated.map(squareName).join(', ') || 'brak'}; zablokowane przez rywala: ${blocked.map(squareName).join(', ') || 'brak'}.`, [...item.isolated, ...blocked]);
    });
    case 'backward': return both((side) => {
      const item = pawnStructure(ctx, side);
      return result(item.backward.length ? 'warning' : 'neutral', `Piony cofnięte: ${item.backward.map(squareName).join(', ') || 'brak'}.`, item.backward);
    });
    case 'holes': return both((side) => {
      const holes = [];
      for (let square = 0; square < 64; square += 1) {
        const file = fileOf(square);
        const rank = rankOf(square);
        if (file < 2 || file > 5 || rank < 2 || rank > 5) continue;
        const canDefend = pieces(ctx, side, ['p']).some((pawn) => Math.abs(fileOf(pawn.square) - file) === 1 && (side === 'w' ? rankOf(pawn.square) < rank : rankOf(pawn.square) > rank));
        if (!canDefend && !ctx.board[square]) holes.push(square);
      }
      return result(holes.length ? 'warning' : 'ok', `Dziury w centrum/strefie: ${holes.map(squareName).join(', ') || 'brak'}.`, holes);
    });
    case 'twoWeaknesses': return both((side) => {
      if (ctx.phase !== 'endgame') return result('neutral', 'Reguła dotyczy końcówki.');
      const rival = pawnStructure(ctx, other(side));
      const wings = [0, 0];
      for (const square of [...rival.isolated, ...rival.doubled, ...rival.backward, ...rival.hanging]) wings[fileOf(square) >= 4 ? 1 : 0] = 1;
      const advantage = material(ctx, side) - material(ctx, other(side));
      return result(advantage > 0 && wings.reduce((a, b) => a + b, 0) >= 2 ? 'ok' : advantage > 0 ? 'warning' : 'neutral', `Słabości na skrzydłach rywala: ${wings.reduce((a, b) => a + b, 0)}; przewaga materiału: ${advantage}.`, [...rival.isolated, ...rival.doubled, ...rival.backward, ...rival.hanging]);
    });
    case 'tensionMove': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const delta = ctx.tension.delta.total;
      const bad = delta != null && delta <= RULE_CONFIG.deltaRelieve && moveIsCapture(ctx.move);
      return result(bad ? 'warning' : 'ok', `Δ napięcia: ${delta ?? '—'}; ruch: ${ctx.move.san}; wymiana: ${moveIsCapture(ctx.move) ? 'tak' : 'nie'}.`, []);
    });
    case 'exchangeRole': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const ownSpace = space(ctx, side).count;
      const rivalSpace = space(ctx, other(side)).count;
      const attacking = ownSpace > rivalSpace;
      return result(attacking && moveIsCapture(ctx.move) ? 'warning' : !attacking && moveIsCapture(ctx.move) ? 'ok' : 'neutral', `Przestrzeń: ${ownSpace} vs ${rivalSpace}; wymiana: ${moveIsCapture(ctx.move) ? 'tak' : 'nie'}.`, []);
    });
    case 'openCenterKing': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const central = moveIsPawn(ctx.move) && fileOf(squareIndex(ctx.move.from)) >= 2 && fileOf(squareIndex(ctx.move.from)) <= 5;
      const unsafe = !development(ctx, side).castled;
      return result(central && unsafe ? 'warning' : 'ok', `Ruch centralny: ${central ? 'tak' : 'nie'}; król bez roszady: ${unsafe ? 'tak' : 'nie'}.`, central ? [squareIndex(ctx.move.from), squareIndex(ctx.move.to)] : []);
    });
    case 'shieldMove': return both((side) => {
      if (ctx.move.color !== side) return result('neutral', 'Ruch wykonała druga strona.');
      const fromFile = fileOf(squareIndex(ctx.move.from));
      const shield = development(ctx, side).castled && ((fromFile >= 5 && fromFile <= 7) || (fromFile <= 2));
      const safety = kingSafety(ctx, side);
      return result(moveIsPawn(ctx.move) && shield && safety.zoneAttacks > 0 ? 'warning' : 'ok', `Ruch tarczy: ${shield && moveIsPawn(ctx.move) ? 'tak' : 'nie'}; ataki w strefie króla: ${safety.zoneAttacks}.`, safety.details);
    });
    case 'attackWeakness': return both((side) => {
      const rival = sideWeakness(ctx, other(side));
      const weakSquares = new Set([...rival.structure.isolated, ...rival.structure.doubled, ...rival.structure.backward, ...rival.structure.hanging, ...rival.hanging.map((item) => item.square)]);
      const attacks = pieces(ctx, side).flatMap((item) => ruleAttacks(ctx, item.square).filter((target) => weakSquares.has(target)).map((target) => ({ from: item.square, to: target })));
      return result(weakSquares.size === 0 ? 'neutral' : attacks.length ? 'ok' : 'warning', `Słabości rywala: ${weakSquares.size}; ataki własne na nie: ${attacks.length}.`, attacks.flatMap((item) => [item.from, item.to]));
    });
    default: return neutralBoth(`Reguła ruchu ${kind} nie dotyczy tej pozycji.`);
  }
}

function evaluateKind(ctx, kind) {
  if (kind.startsWith('move:')) return evaluateMoveKind(ctx, kind.slice(5));
  switch (kind) {
    case 'weaknesses': return both((side) => {
      const item = sideWeakness(ctx, side);
      const bad = item.weak > 0;
      return result(bad ? 'warning' : 'ok', `Słabości pionowe: ${item.structure.weakness}; wiszące figury: ${item.hanging.length}; strefa króla: ${item.king.zoneAttacks}.`, item.structure.details.map((detail) => detail.square), []);
    });
    case 'threats': return both((side) => {
      const item = threats(ctx, side);
      return result(item.count ? 'warning' : 'ok', item.count ? `Aktywne groźby rywala: ${item.details.map((detail) => detail.text).join(' | ')}` : 'Brak bezpośrednich groźb z danych taktycznych.', item.details.flatMap((detail) => detail.squares || []));
    });
    case 'worst': return both((side) => {
      const item = worstPiece(ctx, side);
      if (!item) return result('neutral', 'Brak figur lekkich do oceny.');
      return result(item.score <= RULE_CONFIG.mobilityWarning ? 'warning' : 'ok', `${pieceText(item.piece, item.square)} — mobilność ${item.moves}, kara ${item.penalty}, wynik ${item.score}.`, [item.square]);
    });
    case 'minor': return both((side) => {
      const bishops = pieces(ctx, side, ['b']);
      const bad = bishops.filter(({ square }) => pieces(ctx, side, ['p']).filter((pawn) => (fileOf(pawn.square) + rankOf(pawn.square)) % 2 === (fileOf(square) + rankOf(square)) % 2).length >= 2).length;
      const knights = pieces(ctx, side, ['n']).length;
      const moves = pieces(ctx, side, ['n', 'b']).reduce((sum, { square }) => sum + mobility(ctx, side, square), 0);
      const opponent = other(side);
      const opponentMoves = pieces(ctx, opponent, ['n', 'b']).reduce((sum, { square }) => sum + mobility(ctx, opponent, square), 0);
      return result(bad > 0 || moves < opponentMoves ? 'warning' : 'ok', `Zły goniec: ${bad}; skoczki: ${knights}; mobilność lekka: ${moves} vs ${opponentMoves}.`, bishops.map((item) => item.square));
    });
    case 'bishops': return both((side) => {
      const bishops = pieces(ctx, side, ['b']).length;
      const blocked = pieces(ctx, 'w', ['p']).concat(pieces(ctx, 'b', ['p'])).filter((item) => fileOf(item.square) >= 2 && fileOf(item.square) <= 5 && rankOf(item.square) >= 2 && rankOf(item.square) <= 5).length;
      return result(bishops >= 2 && blocked <= 4 ? 'ok' : bishops >= 2 ? 'warning' : 'neutral', `Gońce: ${bishops}; zablokowane piony w centrum: ${blocked}.`, []);
    });
    case 'structure': return both((side) => {
      const own = pawnStructure(ctx, side);
      const rival = pawnStructure(ctx, other(side));
      return result(own.weakness > rival.weakness ? 'warning' : own.weakness < rival.weakness ? 'ok' : 'neutral', `Słabości: ${own.weakness} vs ${rival.weakness}; wolne piony: ${own.free.length} vs ${rival.free.length}.`, own.details.map((item) => item.square));
    });
    case 'space': return both((side) => {
      const own = space(ctx, side);
      const rival = space(ctx, other(side));
      return result(own.count > rival.count ? 'ok' : own.count < rival.count ? 'warning' : 'neutral', `Bezpieczne pola na połowie rywala: ${own.count} (centrum ${own.central}) vs ${rival.count} (${rival.central}).`, own.squares);
    });
    case 'material': return both((side) => {
      const difference = material(ctx, side) - material(ctx, other(side));
      return result(difference > 0 ? 'ok' : difference < 0 ? 'warning' : 'neutral', `Bilans materiału: ${difference >= 0 ? '+' : ''}${difference} (P=1, N/B=3, R=5, Q=9).`, []);
    });
    case 'keys': return both((side) => {
      const center = centerControl(ctx, side);
      const files = openFiles(ctx, side);
      const rivalCenter = centerControl(ctx, other(side));
      return result(center.score > rivalCenter.score || files.some((item) => item.control) ? 'ok' : 'warning', `Centrum: ${center.score} vs ${rivalCenter.score}; kontrolowane linie: ${files.map((item) => `${'abcdefgh'[item.file]}:${item.type}`).join(', ') || 'brak'}.`, files.flatMap((item) => [squareIndex(`${'abcdefgh'[item.file]}1`), squareIndex(`${'abcdefgh'[item.file]}8`)]));
    });
    case 'development': return both((side) => {
      if (!['opening', 'middlegame'].includes(ctx.phase) || ctx.ply > 20) return result('neutral', 'Ocena rozwoju dotyczy debiutu i wczesnej gry środkowej.');
      const own = development(ctx, side);
      const rival = development(ctx, other(side));
      return result(own.developed > rival.developed || (own.castled && !rival.castled) ? 'ok' : 'warning', `Rozwinięte lekkie: ${own.developed}/${own.total} vs ${rival.developed}/${rival.total}; roszada: ${own.castled ? 'tak' : 'nie'} vs ${rival.castled ? 'tak' : 'nie'}.`, own.king >= 0 ? [own.king] : []);
    });
    case 'king': return both((side) => {
      const own = kingSafety(ctx, side);
      const rival = kingSafety(ctx, other(side));
      return result(own.score > rival.score ? 'ok' : own.score < rival.score ? 'warning' : 'neutral', `Bezpieczeństwo króla: ${own.score} vs ${rival.score}; tarcza ${own.shield}, ataki w strefie ${own.zoneAttacks}, roszada ${own.castled ? 'tak' : 'nie'}.`, own.details);
    });
    case 'initiative': return both((side) => {
      const ownThreats = threats(ctx, side).count;
      const rivalThreats = threats(ctx, other(side)).count;
      const ownPressure = ctx.tension.sides[side].asymmetricRaw;
      const rivalPressure = ctx.tension.sides[other(side)].asymmetricRaw;
      return result(ownThreats + ownPressure > rivalThreats + rivalPressure ? 'ok' : 'warning', `Groźby: ${ownThreats} vs ${rivalThreats}; presja napięcia: ${ownPressure} vs ${rivalPressure}.`, []);
    });
    case 'center': return both((side) => {
      const own = centerControl(ctx, side);
      const rival = centerControl(ctx, other(side));
      return result(own.score > rival.score ? 'ok' : own.score < rival.score ? 'warning' : 'neutral', `Okupacja i ataki w centrum: ${own.occupation}/${own.attacks} vs ${rival.occupation}/${rival.attacks}.`, [27, 28, 35, 36]);
    });
    case 'files': return both((side) => {
      const files = openFiles(ctx, side);
      return result(files.some((item) => item.control) ? 'ok' : files.length ? 'warning' : 'neutral', `Otwarte/półotwarte linie z ciężką figurą: ${files.map((item) => `${'abcdefgh'[item.file]} (${item.type}, kontrola ${item.control ? 'tak' : 'nie'})`).join(', ') || 'brak'}.`, files.flatMap((item) => [squareIndex(`${'abcdefgh'[item.file]}1`), squareIndex(`${'abcdefgh'[item.file]}8`)]));
    });
    case 'seventh': return both((side) => {
      const ranks = side === 'w' ? [6, 7] : [0, 1];
      const rooks = pieces(ctx, side, ['r']).filter((item) => ranks.includes(rankOf(item.square)));
      return result(rooks.length ? 'ok' : 'neutral', rooks.length ? `Wieża na właściwej linii: ${rooks.map((item) => squareName(item.square)).join(', ')}.` : 'Brak wieży na 7./8. lub 2./1. linii.', rooks.map((item) => item.square));
    });
    case 'passed': return both((side) => {
      const passed = passedPawns(ctx, side);
      if (!passed.length) return result('neutral', 'Brak pionów wolnych.');
      const supported = passed.filter((item) => item.support > 0);
      return result(supported.length ? 'ok' : 'warning', `Piony wolne: ${passed.map((item) => item.text).join(' | ')}.`, passed.map((item) => item.square));
    });
    case 'blockPassed': return both((side) => {
      const enemy = passedPawns(ctx, other(side));
      const blocked = enemy.filter((item) => item.blocker >= 0 && ['n', 'k', 'b', 'r', 'q'].includes(item.blockerPiece));
      return result(enemy.length && !blocked.length ? 'warning' : enemy.length ? 'ok' : 'neutral', `Wrogi pion wolny: ${enemy.map((item) => item.text).join(' | ') || 'brak'}; skuteczne blokady: ${blocked.length}.`, blocked.map((item) => item.blocker));
    });
    case 'prophylaxis': return both((side) => {
      const danger = threats(ctx, side).count + Math.max(0, ctx.tension.delta.total || 0);
      return result(danger ? 'warning' : 'ok', `Groźby rywala: ${threats(ctx, side).count}; Δ napięcia: ${ctx.tension.delta.total ?? '—'}.`, threats(ctx, side).details.flatMap((item) => item.squares || []));
    });
    case 'overdefense': return both((side) => {
      const critical = pieces(ctx, side, ['p']).filter(({ square }) => CENTER.has(square)).map((item) => {
        const defenders = pieces(ctx, side).filter((otherPiece) => otherPiece.square !== item.square && rawAttacks(ctx.board, otherPiece.square).includes(item.square)).length;
        const attackers = pieces(ctx, other(side)).filter((otherPiece) => ruleAttacks(ctx, otherPiece.square).includes(item.square)).length;
        return { ...item, defenders, attackers };
      });
      const solid = critical.filter((item) => item.defenders - item.attackers >= RULE_CONFIG.overDefense);
      return result(critical.some((item) => item.defenders < item.attackers) ? 'warning' : solid.length ? 'ok' : 'neutral', `Centralne punkty: ${critical.map((item) => `${squareName(item.square)} (${item.defenders - item.attackers >= 0 ? '+' : ''}${item.defenders - item.attackers})`).join(', ') || 'brak'}.`, solid.map((item) => item.square));
    });
    case 'restrict': return both((side) => {
      const rivalWorst = worstPiece(ctx, other(side));
      return result(rivalWorst && rivalWorst.moves <= 1 ? 'ok' : 'warning', `Najmniej mobilna figura rywala: ${rivalWorst ? `${pieceText(rivalWorst.piece, rivalWorst.square)} (${rivalWorst.moves})` : 'brak'}.`, rivalWorst ? [rivalWorst.square] : []);
    });
    case 'chains': return both((side) => {
      const own = chains(ctx, side);
      const enemy = chains(ctx, other(side));
      const attackedBase = enemy.some((chain) => pieces(ctx, side).some((item) => ruleAttacks(ctx, item.square).includes(chain.base)));
      return result(attackedBase ? 'ok' : own.length || enemy.length ? 'warning' : 'neutral', `Własne łańcuchy: ${own.length}; łańcuchy rywala: ${enemy.length}; atak na podstawę: ${attackedBase ? 'tak' : 'nie'}.`, [...own, ...enemy].flatMap((chain) => chain.squares));
    });
    case 'hanging': return both((side) => {
      const vulnerable = (ctx.tactical.sides[other(side)]?.metrics.hanging.details || []).filter((item) => ctx.board[item.square]?.color === side);
      const hanging = vulnerable.filter((item) => item.status === 'wisząca');
      return result(vulnerable.length ? 'violation' : 'ok', `Własne figury wiszące/niedostatecznie bronione: ${vulnerable.length} (w tym wiszące: ${hanging.length}); ${vulnerable.map((item) => item.text).join(' | ')}`, vulnerable.flatMap((item) => item.squares || []));
    });
    case 'manual': return manualBoth(`Ręczna ocena strategiczna dla ruchu ${ctx.move?.san || '—'}; dane pomocnicze: faza ${PHASE_LABELS[ctx.phase]}.`);
    default: return neutralBoth(`Reguła ${kind} wymaga ręcznej interpretacji lub nie dotyczy tej pozycji.`);
  }
}

const DEFINITIONS = [
  ['AAG-1', 'Aagaard', 'all', 'FEN', 'Słabości w obozach', 'Jakie są aktualne słabości u mnie i u rywala?', 'Sprawdź piony, wiszące figury, dziury i bezpieczeństwo króla.', 'weaknesses'],
  ['AAG-2', 'Aagaard', 'all', 'FEN/SILNIK', 'Pomysł przeciwnika', 'Jaki jest główny pomysł lub groźba przeciwnika i czy ją neutralizuję?', 'Porównaj aktywne groźby z najlepszą linią PV, jeśli jest analiza.', 'threats'],
  ['AAG-3', 'Aagaard', 'all', 'FEN', 'Najgorsza figura', 'Która moja figura stoi najgorzej i jak ją poprawić?', 'Ocenić mobilność i aktywność; wskazać najsłabszą figurę.', 'worst'],
  ['SIL-1', 'Silman', 'all', 'FEN', 'Jakość figur lekkich', 'Kto ma lepszą konfigurację skoczków i gońców?', 'Porównać złe gońce, placówki skoczków i mobilność.', 'minor'],
  ['SIL-2', 'Silman', 'all', 'FEN', 'Para gońców', 'Czy któraś strona ma parę gońców i czy struktura jej sprzyja?', 'Sprawdzić 2B i stopień otwarcia centrum.', 'bishops'],
  ['SIL-3', 'Silman', 'all', 'FEN', 'Struktura pionowa', 'Jakie są różnice w strukturze pionowej?', 'Porównać izolowane, zdublowane, cofnięte, wiszące i wolne piony.', 'structure'],
  ['SIL-4', 'Silman', 'all', 'FEN', 'Przestrzeń', 'Kto ma przewagę przestrzeni?', 'Policzyć bezpieczne pola na połowie przeciwnika, szczególnie c–f.', 'space'],
  ['SIL-5', 'Silman', 'all', 'FEN', 'Materiał', 'Kto ma przewagę materialną i jaki to typ nierównowagi?', 'Użyć P=1, N/B=3, R=5, Q=9 i opisać bilans.', 'material'],
  ['SIL-6', 'Silman', 'all', 'FEN', 'Kluczowe pola i linie', 'Kto kontroluje kluczowe placówki, linie i przekątne?', 'Sprawdzić centrum, otwarte linie i długie przekątne.', 'keys'],
  ['SIL-7', 'Silman', 'all', 'FEN', 'Przewaga w rozwoju', 'Kto szybciej rozwinął figury i zabezpieczył króla?', 'Dopiero w debiucie i wczesnej grze środkowej.', 'development'],
  ['SIL-8', 'Silman', 'all', 'FEN', 'Bezpieczeństwo króla', 'Który król jest bezpieczniejszy?', 'Oceń roszadę, tarczę, otwarte linie i ataki wokół króla.', 'king'],
  ['SIL-9', 'Silman', 'all', 'FEN/RUCH', 'Inicjatywa', 'Kto posiada inicjatywę?', 'Porównać groźby, presję i aktywność figur.', 'initiative'],
  ['NIM-1', 'Nimzowitsch', 'middlegame', 'FEN', 'Walka o centrum', 'Kto skuteczniej kontroluje centrum?', 'Policzyć okupację i ataki na d4/e4/d5/e5.', 'center'],
  ['NIM-2', 'Nimzowitsch', 'middlegame', 'FEN', 'Otwarte i półotwarte linie', 'Czy istnieją otwarte linie i kto kontroluje wieżą?', 'Sprawdzić kolumny bez pionów i ciężkie figury.', 'files'],
  ['NIM-3', 'Nimzowitsch', 'middlegame', 'FEN', 'Wdarcie na 7. lub 8. linię', 'Czy wieża kontroluje lub może bezpiecznie wjechać na 7./8. linię?', 'Dla czarnych chodzi o 2. lub 1. linię.', 'seventh'],
  ['NIM-4', 'Nimzowitsch', 'middlegame', 'FEN/RUCH', 'Przeprowadzanie piona wolnego', 'Czy własny pion wolny jest wspierany i posuwany naprzód?', 'Sprawdzić wsparcie i aktywność pionu.', 'passed'],
  ['NIM-5', 'Nimzowitsch', 'middlegame', 'FEN', 'Blokada piona wolnego', 'Czy wrogi pion wolny jest skutecznie blokowany?', 'Najlepszy jest skoczek lub król, nie figura pod atakiem.', 'blockPassed'],
  ['NIM-6', 'Nimzowitsch', 'middlegame', 'FEN/SILNIK', 'Profilaktyka', 'Czy potrzebny jest ruch zatrzymujący plan rywala?', 'Bez PV użyć groźb i rosnącej presji.', 'prophylaxis'],
  ['NIM-7', 'Nimzowitsch', 'middlegame', 'FEN', 'Nadobrona', 'Czy kluczowe punkty są solidnie nadobronione?', 'Szukać nadwyżki obrońców co najmniej +2.', 'overdefense'],
  ['NIM-8', 'Nimzowitsch', 'middlegame', 'FEN', 'Ograniczanie figur rywala', 'Czy figury przeciwnika mają ograniczoną mobilność?', 'Wykryć uwięzione lub zamknięte figury.', 'restrict'],
  ['NIM-9', 'Nimzowitsch', 'middlegame', 'FEN', 'Gra przeciw łańcuchem pionowym', 'Czy nacisk idzie w podstawę łańcucha?', 'Szukać łańcucha minimum z trzech pionów.', 'chains'],
  ['STE-1', 'Steinitz', 'middlegame', 'FEN/RUCH', 'Uzasadnienie ataku', 'Czy atak ma konkretną przewagę?', 'Bez rozwoju, centrum lub materiału atak jest ryzykowny.', 'move:attackJustification'],
  ['STE-2', 'Steinitz', 'middlegame', 'FEN/RUCH', 'Obowiązek aktywności', 'Czy przy przewadze utrzymuję presję?', 'Pasywne obniżenie napięcia przy przewadze jest uwagą.', 'move:activity'],
  ['STE-3', 'Steinitz', 'middlegame', 'FEN/RĘCZNE', 'Gromadzenie małych przewag', 'Czy kumulowane są trwałe przewagi?', 'Decyzja strategiczna pozostaje ręczna.', 'manual'],
  ['STE-4', 'Steinitz', 'middlegame', 'FEN', 'Atak w najsłabszy punkt', 'Czy nacisk kierowany jest w słabość przeciwnika?', 'Sprawdzić ataki na słabe piony i figury.', 'move:attackWeakness'],
  ['FIN-D1', 'Fine', 'opening', 'FEN/RUCH', 'Początek centralny', 'Czy partię rozpoczęto pionem centralnym lub walką o centrum?', 'Sprawdzić pierwsze ruchy d/e i okupację centrum.', 'move:openingCenter'],
  ['FIN-D2', 'Fine', 'opening', 'RUCH', 'Rozwinięcie z groźbą', 'Czy ruch rozwijający stwarza groźbę lub utrudnia plan rywala?', 'Ocenić rozwinięcie i aktywne groźby.', 'move:developingThreat'],
  ['FIN-D3', 'Fine', 'opening', 'FEN/RUCH', 'Skoczki przed gońcami', 'Czy skoczki wyprowadzono przed gońcami?', 'Odstępstwo wymaga wyraźnego powodu.', 'move:knightsBefore'],
  ['FIN-D4', 'Fine', 'opening', 'RUCH', 'Ponowny ruch figury', 'Czy ta sama rozwinięta figura jest ruszana ponownie bez potrzeby?', 'Unikać straty tempa w debiucie.', 'move:repeatedPiece'],
  ['FIN-D5', 'Fine', 'opening', 'FEN/RUCH', 'Zbyt wiele ruchów pionami', 'Czy ruchy pionami nie hamują rozwoju?', 'Trzy lub więcej ruchów przy dwóch nierozwiniętych figurach to uwaga.', 'move:pawnDevelopment'],
  ['FIN-D6', 'Fine', 'opening', 'FEN/RUCH', 'Hetman zbyt wcześnie', 'Czy hetman nie wyszedł za wcześnie?', 'Sprawdzić tempo i bezpieczeństwo króla.', 'move:queenEarly'],
  ['FIN-D7', 'Fine', 'opening', 'FEN', 'Roszada', 'Czy król wykonał roszadę wystarczająco wcześnie?', 'Po ruchu 8–10 brak roszady jest uwagą.', 'move:castledEarly'],
  ['FIN-D8', 'Fine', 'opening', 'FEN', 'Rozwój i centrum', 'Czy rozwój wspiera walkę o ścisłe centrum?', 'Połączyć rozwinięcie z okupacją i atakami na centrum.', 'center'],
  ['FIN-D9', 'Fine', 'opening', 'FEN', 'Pion w centrum', 'Czy zachowano co najmniej jednego własnego piona w centrum?', 'Sprawdzić d4/e4/d5/e5 oraz c4/c5/f4/f5.', 'move:centerPawn'],
  ['FIN-D10', 'Fine', 'opening', 'FEN/SILNIK', 'Poświęcenie materiału', 'Czy materiał nie został poświęcony bez rekompensaty?', 'Bez PV przy utracie materiału pokaż no_engine.', 'move:materialSacrifice'],
  ['FIN-S1', 'Fine', 'middlegame', 'RĘCZNE', 'Spójny plan', 'Czy ruch wpisuje się w wyraźny, spójny plan?', 'Ocena planu pozostaje ręczna.', 'manual'],
  ['FIN-S2', 'Fine', 'middlegame', 'RUCH/FEN', 'Upraszczanie przy przewadze', 'Czy przy przewadze materialnej upraszczasz pozycję?', 'Szukać wymian, szczególnie hetmanów, przy przewadze +2.', 'move:simplify'],
  ['FIN-S3', 'Fine', 'middlegame', 'RUCH/FEN', 'Nowe słabości pionowe', 'Czy ruch nie tworzy nowego pionu zdublowanego, izolowanego lub cofniętego?', 'Porównać strukturę przed i po ruchu.', 'move:newWeakness'],
  ['FIN-S4', 'Fine', 'middlegame', 'FEN/RUCH', 'Uwolnienie stłoczonej pozycji', 'Czy dążysz do uwolnienia przez wymiany?', 'Przy mniejszej przestrzeni szukać wymian.', 'move:unblock'],
  ['FIN-S5', 'Fine', 'middlegame', 'FEN', 'Król zbyt wcześnie w planszy', 'Czy król nie wyszedł za wcześnie przy obecnych hetmanach?', 'Król na bandzie lub w centrum przy hetmanach wymaga uwagi.', 'move:kingEarly'],
  ['FIN-S6', 'Fine', 'middlegame', 'FEN/SILNIK', 'Motyw podwójnego ataku', 'Czy pojawia się widełki lub szach z atakiem?', 'Użyć danych taktycznych i opcjonalnie PV.', 'move:doubleAttack'],
  ['FIN-S7', 'Fine', 'middlegame', 'FEN', 'Niebronione figury rywala', 'Czy przeciwnik ma figury prowokujące taktykę?', 'Wykorzystać wiszące i niedostatecznie bronione figury.', 'threats'],
  ['FIN-S8', 'Fine', 'middlegame', 'FEN/RUCH', 'Otwarcie linii przy królu', 'Czy atak otwiera linię lub przekątną na króla?', 'Sam ruch figury bez otwarcia linii jest słabszy.', 'move:openLineAttack'],
  ['FIN-S9', 'Fine', 'middlegame', 'FEN', 'Scentralizowana współpraca', 'Czy własne figury są scentralizowane i współpracują?', 'Sprawdzić centrum i wzajemne kontakty.', 'center'],
  ['FIN-S10', 'Fine', 'middlegame', 'SILNIK/RĘCZNE', 'Oszczędna obrona', 'Czy wybrano najbardziej oszczędną obronę?', 'Bez analizy silnikowej zwróć no_engine.', 'move:engineDefense'],
  ['FIN-K1', 'Fine', 'endgame', 'FEN', 'Materiał na mat', 'Czy przy braku pionów materiał wystarcza do wymuszenia mata?', 'Sam skoczek, gońiec lub dwa skoczki to sygnał ostrzeżenia.', 'move:endgameMate'],
  ['FIN-K2', 'Fine', 'endgame', 'FEN', 'Aktywny król', 'Czy król w końcówce jest aktywny?', 'Król powinien działać w centrum, nie na bandzie.', 'move:activeKing'],
  ['FIN-K3', 'Fine', 'endgame', 'FEN/RUCH', 'Popychanie pionów wolnych', 'Czy wolne piony są konsekwentnie popychane naprzód?', 'Sprawdzić wsparcie i kierunek marszu.', 'passed'],
  ['FIN-K4', 'Fine', 'endgame', 'FEN/RUCH', 'Wymiana ostatnich figur', 'Czy przy przewadze opłaca się przejść do końcówki pionowej?', 'Szukać wymiany przy wyraźnej przewadze.', 'move:exchangeEndgame'],
  ['FIN-K5', 'Fine', 'endgame', 'RUCH/FEN', 'Jeden pion i wymiany', 'Czy przy jednym pionie wymieniasz figury, unikając wymiany pionów?', 'Ocenić rodzaj wymiany.', 'move:onePawn'],
  ['FIN-K6', 'Fine', 'endgame', 'FEN', 'Piony koloru gońca', 'Czy piony nie stoją unieruchomione na kolorze własnego gońca?', 'Trzy lub więcej pionów na kolorze gońca to uwaga.', 'move:badBishop'],
  ['FIN-K7', 'Fine', 'endgame', 'FEN', 'Struktura dla gońca lub skoczka', 'Czy struktura sprzyja gońcowi czy skoczkowi?', 'Otwarte centrum faworyzuje gońce, zamknięte skoczki.', 'bishops'],
  ['FIN-K8', 'Fine', 'endgame', 'FEN', 'Wieża na 7. linii', 'Czy wykorzystano lub zneutralizowano wieżę na 7. linii?', 'Dla czarnych chodzi o 2. linię.', 'seventh'],
  ['FIN-K9', 'Fine', 'endgame', 'FEN', 'Wieża za pionem wolnym', 'Czy wieża stoi za pionem wolnym zamiast go blokować?', 'Reguła Tarrascha.', 'move:tarrasch'],
  ['FIN-K10', 'Fine', 'endgame', 'FEN', 'Blokada niebezpiecznego pionu', 'Czy wrogi pion wolny jest blokowany lub kontrolowany?', 'Król lub figura może skutecznie zatrzymać pion.', 'blockPassed'],
  ['KMO-1', 'Kmoch', 'all', 'FEN', 'Dźwignie pionowe', 'Czy są wzajemne kontakty pionowe i która strona lepiej je zabezpiecza?', 'Użyć par i bilansu obrońców z modułu napięcia.', 'lever'],
  ['KMO-2', 'Kmoch', 'all', 'FEN', 'Duety pionowe', 'Czy któraś strona ma aktywny duet dwóch pionów?', 'Piony obok siebie na tym samym rzędzie.', 'duet'],
  ['KMO-3', 'Kmoch', 'all', 'FEN', 'Piony wiszące', 'Czy sąsiednie piony nie mają wsparcia własnych pionów?', 'Szukać nieosłoniętych duetów.', 'hangingPair'],
  ['KMO-4', 'Kmoch', 'all', 'FEN', 'Piony izolowane', 'Czy występują piony izolowane i czy mają zablokowane pole?', 'Sprawdzić izolację i blokadę przez figurę rywala.', 'isolated'],
  ['KMO-5', 'Kmoch', 'all', 'FEN', 'Piony cofnięte', 'Czy występują piony cofnięte na półotwartej linii?', 'Wskazać cofnięte piony i słabe pola.', 'backward'],
  ['KMO-6', 'Kmoch', 'all', 'FEN', 'Piony wolne', 'Czy występują piony wolne lub kandydaci 2 vs 1?', 'Oceń wsparcie i możliwość marszu.', 'passed'],
  ['KMO-7', 'Kmoch', 'all', 'FEN', 'Łańcuchy pionowe', 'Czy występują łańcuchy z minimum trzech pionów?', 'Wskaż podstawę i czubek łańcucha.', 'chains'],
  ['KMO-8', 'Kmoch', 'all', 'FEN', 'Dziury pól jednego koloru', 'Czy ważne pola nie mogą być bronione przez własne piony?', 'Sprawdzić centrum i strefę króla.', 'holes'],
  ['PRA-1', 'Praktyczne', 'all', 'RUCH/SILNIK', 'Utrzymanie napięcia', 'Czy ruch nie rozładowuje przedwcześnie napięcia?', 'Ujemna Δ przy wymianie jest ostrzeżeniem.', 'move:tensionMove'],
  ['PRA-2', 'Praktyczne', 'all', 'RUCH', 'Rola przy wymianach', 'Czy atakujący unika wymian, a broniący ich szuka?', 'Porównać przestrzeń i rolę strony.', 'move:exchangeRole'],
  ['PRA-3', 'Praktyczne', 'all', 'RUCH/FEN', 'Centrum przy królu w środku', 'Czy ruch otwiera centrum przy królu bez roszady?', 'Unikać niepotrzebnego otwarcia linii.', 'move:openCenterKing'],
  ['PRA-4', 'Praktyczne', 'all', 'RUCH/FEN', 'Nie pchaj pionów tarczy', 'Czy po roszadzie ruszono pion tarczy bez groźby?', 'Sprawdzić f/g/h lub a/b/c i bezpieczeństwo króla.', 'move:shieldMove'],
  ['PRA-5', 'Praktyczne', 'all', 'FEN/SILNIK', 'Kontra w centrum', 'Czy przy ataku na skrzydle możliwa jest kontra centralna?', 'Sprawdzić centrum i aktywność własnych pionów.', 'space'],
  ['PRA-6', 'Praktyczne', 'all', 'FEN', 'LPDO — wiszące figury', 'Czy żadna figura nie stoi bez obrony lub z mniejszą ochroną?', 'Użyć wiszących i niedostatecznie bronionych figur.', 'hanging'],
  ['PRA-7', 'Praktyczne', 'all', 'FEN', 'Zasada dwóch słabości', 'Czy strona z przewagą ma dwie oddzielne słabości rywala?', 'W końcówce szukać słabości na obu skrzydłach.', 'move:twoWeaknesses'],
  ['PRA-8', 'Praktyczne', 'all', 'FEN', 'Skoczek na bandzie', 'Czy skoczek nie utknął biernie na a/h zamiast pracować w centrum?', 'Ocenić mobilność i placówki skoczka.', 'worst'],
];

function makeRule([id, group, phase, mode, title, question, hint, kind]) {
  return { id, group, phase, mode, title, question, hint, evaluate(ctx) { return evaluateKind(prepareContext(ctx), kind); } };
}

export const CHESS_RULES = DEFINITIONS.map(makeRule);

export function phaseMatches(rule, phase) {
  if (rule.phase === 'all') return true;
  if (rule.phase === phase) return true;
  return rule.phase === 'middlegame' && phase === 'endgame' && ['Nimzowitsch', 'Steinitz'].includes(rule.group);
}

export function evaluateChessRules(ctx) {
  const prepared = prepareContext(ctx);
  const results = CHESS_RULES.map((rule) => {
    const matches = phaseMatches(rule, prepared.phase);
    let evaluation;
    if (!matches) evaluation = phaseNeutral(rule.phase);
    else {
      try { evaluation = rule.evaluate(prepared); }
      catch (error) { evaluation = manualBoth(`Nie udało się automatycznie ocenić reguły: ${error.message}`, 'error'); }
    }
    const { evaluate, ...meta } = rule;
    return { ...meta, ...evaluation, phaseMatches: matches };
  });
  const summary = { violations: 0, warnings: 0, ok: 0, manual: 0, neutral: 0, auto: 0, issues: 0 };
  for (const item of results) {
    let issue = false;
    for (const side of ['w', 'b']) {
      const status = item[side]?.status;
      if (status === 'violation') { summary.violations += 1; issue = true; }
      else if (status === 'warning') { summary.warnings += 1; issue = true; }
      else if (status === 'ok') summary.ok += 1;
      else if (status === 'manual') summary.manual += 1;
      else summary.neutral += 1;
      if (status !== 'manual') summary.auto += 1;
    }
    if (issue) summary.issues += 1;
  }
  return { fen: prepared.fen, prevFen: prepared.prevFen, ply: prepared.ply, turn: prepared.turn, phase: prepared.phase, phaseLabel: PHASE_LABELS[prepared.phase], results, byId: Object.fromEntries(results.map((item) => [item.id, item])), summary };
}
