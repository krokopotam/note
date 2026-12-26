import { Chess, validateFen } from './vendor/chess.js';
import { calculateTacticalStats } from './tactical-stats.js';
import { calculateTensionStats, TENSION_CONFIG } from './tension-stats.js';

export const HEURISTIC_CONFIG = Object.freeze({
  values: TENSION_CONFIG.values,
  scoreScale: 200,
  detailsLimit: 4,
  weights: Object.freeze({
    opening: Object.freeze({ material: 20, piece_activity: 15, king_safety: 15, pawn_structure: 12, initiative: 12, piece_coordination: 8, center_and_space: 7, weak_squares: 6, endgame_potential: 5 }),
    middlegame: Object.freeze({ material: 18, piece_activity: 17, king_safety: 17, pawn_structure: 12, initiative: 14, piece_coordination: 8, center_and_space: 7, weak_squares: 5, endgame_potential: 2 }),
    endgame: Object.freeze({ material: 22, piece_activity: 12, king_safety: 8, pawn_structure: 18, initiative: 8, piece_coordination: 5, center_and_space: 5, weak_squares: 4, endgame_potential: 18 }),
  }),
  enabled: Object.freeze({ material: true, piece_activity: true, king_safety: true, pawn_structure: true, center_and_space: true, initiative: true, piece_coordination: true, weak_squares: true, endgame_potential: true }),
});

const VALUES = HEURISTIC_CONFIG.values;
const POLISH = { p: 'P', n: 'S', b: 'G', r: 'W', q: 'H', k: 'K' };
const CENTER = new Set([27, 28, 35, 36]);
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRECTIONS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const ROOK_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUEEN_DIRECTIONS = [...BISHOP_DIRECTIONS, ...ROOK_DIRECTIONS];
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
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value) => {
  const result = Math.round(value * 100) / 100;
  return result === 0 ? 0 : result;
};
const LEVEL_LABELS = { slight: 'lekka', moderate: 'umiarkowana', strong: 'wyraźna', decisive: 'decydująca' };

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
function nonPawnMaterial(ctx) {
  return ctx.board.reduce((sum, piece) => sum + (piece && !['p', 'k'].includes(piece.type) ? valueOf(piece) : 0), 0);
}
function phaseFor(ctx) {
  const nonPawn = nonPawnMaterial(ctx);
  if (nonPawn <= 6 || (nonPawn <= 10 && ctx.ply >= 30)) return 'endgame';
  if (ctx.ply <= 10 || (nonPawn >= 28 && ctx.ply <= 15)) return 'opening';
  return 'middlegame';
}
function pinned(ctx, side) {
  const key = `__pinned_${side}`;
  if (!ctx[key]) ctx[key] = new Set((ctx.tactical.sides[side]?.metrics.pinned.details || []).map((item) => item.square));
  return ctx[key];
}
function attacks(ctx, from) {
  const piece = ctx.board[from];
  return piece && !pinned(ctx, piece.color).has(from) ? rawAttacks(ctx.board, from) : [];
}
function categoryResult(white, black, details) {
  return { white: round(white), black: round(black), details: details.slice(0, HEURISTIC_CONFIG.detailsLimit) };
}
function sideDetails(ctx, side, kind) {
  return pieces(ctx, side).map(({ square, piece }) => ({ square, piece, kind })).slice(0, HEURISTIC_CONFIG.detailsLimit);
}

function analyzeMaterial(ctx) {
  const white = material(ctx, 'w');
  const black = material(ctx, 'b');
  const difference = white - black;
  const details = [
    { text: `Materiał: białe ${white}, czarne ${black}; bilans ${difference >= 0 ? '+' : ''}${difference}.`, squares: [] },
  ];
  if (difference !== 0) details.push({ text: difference > 0 ? 'Białe mają przewagę materialną, ale nie jest to automatycznie lepsza pozycja.' : 'Czarne mają przewagę materialną, ale nie jest to automatycznie lepsza pozycja.', squares: [] });
  return categoryResult(white, black, details);
}

function analyzePieceActivity(ctx) {
  const scores = {};
  const details = { w: [], b: [] };
  for (const side of ['w', 'b']) {
    let total = 0;
    const items = pieces(ctx, side, ['n', 'b', 'r', 'q']);
    for (const { square, piece } of items) {
      const raw = rawAttacks(ctx.board, square);
      const available = raw.filter((target) => ctx.board[target]?.color !== side);
      const safe = available.filter((target) => !attackedRaw(ctx.board, target, other(side)));
      const central = safe.filter((target) => CENTER.has(target)).length;
      const advanced = safe.filter((target) => side === 'w' ? rankOf(target) >= 4 : rankOf(target) <= 3).length;
      const blocked = raw.filter((target) => ctx.board[target]?.color === side).length;
      const restricted = available.length - safe.length;
      const open = ['r', 'q'].includes(piece.type) && !pieces(ctx, side, ['p']).some((pawn) => fileOf(pawn.square) === fileOf(square));
      const cooperation = pieces(ctx, side).filter((otherPiece) => otherPiece.square !== square && rawAttacks(ctx.board, otherPiece.square).includes(square)).length;
      const weakTargets = (ctx.tactical.sides[side]?.metrics.hanging.details || []).filter((item) => ctx.board[item.square]?.color === other(side) && raw.includes(item.square)).length;
      const score = safe.length * 0.35 + central * 0.5 + advanced * 0.25 + (open ? 0.4 : 0) + cooperation * 0.15 + weakTargets * 0.5 - blocked * 0.2 - restricted * 0.15 - (available.length === 0 ? 1 : 0);
      total += score;
      if (items.length <= 8 || score <= 0) details[side].push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: ${pieceText(piece, square)} — bezpieczne pola ${safe.length}, centrum ${central}, współpraca ${cooperation}, ograniczenia ${restricted}.`, squares: [square] });
    }
    scores[side] = total / Math.max(1, items.length);
  }
  return categoryResult(scores.w, scores.b, [...details.w.slice(0, 2), ...details.b.slice(0, 2)]);
}

function analyzeKingSafety(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const king = kingSquare(ctx.board, side);
    if (king < 0) { scores[side] = 0; continue; }
    const home = side === 'w' ? 0 : 7;
    const shieldFiles = fileOf(king) >= 6 ? [5, 6, 7] : fileOf(king) <= 2 ? [0, 1, 2] : [5, 6, 7];
    const shield = pieces(ctx, side, ['p']).filter((item) => shieldFiles.includes(fileOf(item.square)) && (side === 'w' ? rankOf(item.square) > home && rankOf(item.square) <= home + 2 : rankOf(item.square) < home && rankOf(item.square) >= home - 2)).length;
    const zone = [];
    for (let df = -1; df <= 1; df += 1) for (let dr = -1; dr <= 1; dr += 1) {
      const f = fileOf(king) + df;
      const r = rankOf(king) + dr;
      if (inside(f, r)) zone.push(r * 8 + f);
    }
    const attackers = pieces(ctx, other(side)).filter((item) => attacks(ctx, item.square).some((target) => zone.includes(target)));
    const heavy = attackers.filter((item) => ['q', 'r'].includes(item.piece.type)).length;
    const minors = attackers.filter((item) => ['n', 'b'].includes(item.piece.type)).length;
    const defenders = pieces(ctx, side).filter((item) => item.square !== king && rawAttacks(ctx.board, item.square).some((target) => zone.includes(target))).length;
    const realPressure = Math.max(0, attackers.length - defenders);
    const open = shieldFiles.filter((file) => !pieces(ctx, side, ['p']).some((item) => fileOf(item.square) === file)).length;
    const check = attackedRaw(ctx.board, king, other(side));
    scores[side] = shield * 0.8 + defenders * 0.35 - realPressure * 1.2 - heavy * 0.8 - minors * 0.25 - open * 0.35 - (check ? 5 : 0);
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: tarcza ${shield}, obrońcy ${defenders}, realna presja ${realPressure}, ciężkie figury ${heavy}, szach ${check ? 'tak' : 'nie'}.`, squares: [king, ...attackers.map((item) => item.square)] });
  }
  return categoryResult(scores.w, scores.b, details);
}

function pawnStructure(ctx, side) {
  const cacheKey = `__pawnStructure_${side}`;
  if (ctx[cacheKey]) return ctx[cacheKey];
  const pawns = pieces(ctx, side, ['p']);
  const isolated = pawns.filter((item) => !pawns.some((otherPawn) => Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) === 1));
  const doubled = pawns.filter((item) => pawns.filter((otherPawn) => fileOf(otherPawn.square) === fileOf(item.square)).length > 1);
  const backward = pawns.filter((item) => {
    const direction = side === 'w' ? 1 : -1;
    return !pawns.some((otherPawn) => Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) === 1 && (side === 'w' ? rankOf(otherPawn.square) < rankOf(item.square) : rankOf(otherPawn.square) > rankOf(item.square))) && pawns.some((otherPawn) => Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) === 1 && rankOf(otherPawn.square) === rankOf(item.square) + direction);
  });
  const connected = pawns.filter((item) => pawns.some((otherPawn) => otherPawn.square !== item.square && rawAttacks(ctx.board, otherPawn.square).includes(item.square)));
  const free = pawns.filter((item) => {
    const ahead = (otherPawn) => side === 'w' ? rankOf(otherPawn.square) > rankOf(item.square) : rankOf(otherPawn.square) < rankOf(item.square);
    return !pawns.some((otherPawn) => Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) <= 1 && ahead(otherPawn)) && !pieces(ctx, other(side), ['p']).some((otherPawn) => Math.abs(fileOf(otherPawn.square) - fileOf(item.square)) <= 1 && ahead(otherPawn));
  });
  const hanging = new Set((ctx.tactical.sides[other(side)]?.metrics.hanging.details || []).filter((item) => item.piece === 'p' && ctx.board[item.square]?.color === side).map((item) => item.square));
  const holes = [];
  for (let square = 0; square < 64; square += 1) {
    const file = fileOf(square);
    const rank = rankOf(square);
    if (file < 2 || file > 5 || rank < 2 || rank > 5 || ctx.board[square]) continue;
    const canDefend = pawns.some((pawn) => Math.abs(fileOf(pawn.square) - file) === 1 && (side === 'w' ? rankOf(pawn.square) < rank : rankOf(pawn.square) > rank));
    if (!canDefend) holes.push(square);
  }
  const score = connected.length * 0.25 + free.length * 1.2 - isolated.length * 0.8 - doubled.length * 0.7 - backward.length * 0.6 - hanging.size * 0.9 - holes.length * 0.25;
  const details = [
    ...isolated.map((item) => ({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: pion izolowany ${pieceText(item.piece, item.square)}.`, squares: [item.square] })),
    ...doubled.map((item) => ({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: pion zdublowany ${pieceText(item.piece, item.square)}.`, squares: [item.square] })),
    ...backward.map((item) => ({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: pion cofnięty ${pieceText(item.piece, item.square)}.`, squares: [item.square] })),
    ...free.map((item) => ({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: pion wolny ${pieceText(item.piece, item.square)} — trwały atut końcówki.`, squares: [item.square] })),
    ...holes.slice(0, 2).map((square) => ({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: dziura strukturalna ${squareName(square)}.`, squares: [square] })),
  ];
  const result = { score: round(score), details, free, isolated, doubled, backward, connected, hanging: [...hanging], holes };
  ctx[cacheKey] = result;
  return result;
}
function analyzePawnStructure(ctx) {
  const white = pawnStructure(ctx, 'w');
  const black = pawnStructure(ctx, 'b');
  return categoryResult(white.score, black.score, [...white.details.slice(0, 2), ...black.details.slice(0, 2)]);
}

function analyzeCenterAndSpace(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const occupation = pieces(ctx, side, ['p']).filter((item) => CENTER.has(item.square) || (fileOf(item.square) >= 2 && fileOf(item.square) <= 5 && rankOf(item.square) >= 2 && rankOf(item.square) <= 5)).length;
    const centerAttacks = pieces(ctx, side).reduce((sum, item) => sum + attacks(ctx, item.square).filter((target) => CENTER.has(target) && !attackedRaw(ctx.board, target, other(side))).length, 0);
    const controlled = new Set();
    for (const item of pieces(ctx, side)) {
      for (const target of attacks(ctx, item.square)) {
        const opponentHalf = side === 'w' ? rankOf(target) >= 4 : rankOf(target) <= 3;
        if (opponentHalf && ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))) controlled.add(target);
      }
    }
    const centralSpace = [...controlled].filter((square) => fileOf(square) >= 2 && fileOf(square) <= 5).length;
    scores[side] = occupation * 0.5 + centerAttacks * 0.25 + controlled.size * 0.08 + centralSpace * 0.15;
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: okupacja centrum ${occupation}, bezpieczne ataki ${centerAttacks}, przestrzeń ${controlled.size} (centrum ${centralSpace}).`, squares: [...controlled].slice(0, 4) });
  }
  return categoryResult(scores.w, scores.b, details);
}

function analyzeInitiative(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const threats = (ctx.tactical.sides[side]?.metrics.check1.details.length || 0) + (ctx.tactical.sides[side]?.metrics.forks.details.length || 0) + (ctx.tactical.sides[side]?.metrics.discovered.details.length || 0);
    const king = kingSquare(ctx.board, other(side));
    const zone = king >= 0 ? pieces(ctx, side).filter((item) => attacks(ctx, item.square).some((target) => Math.abs(fileOf(target) - fileOf(king)) <= 1 && Math.abs(rankOf(target) - rankOf(king)) <= 1)).length : 0;
    const passed = pawnStructure(ctx, side).free.filter((item) => side === 'w' ? rankOf(item.square) >= 4 : rankOf(item.square) <= 3).length;
    scores[side] = ctx.tension.sides[side].asymmetricRaw * 0.15 + threats * 0.8 + zone * 0.4 + passed * 0.5;
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: groźby ${threats}, presja na króla ${zone}, zaawansowane piony wolne ${passed}, presja pozycyjna ${ctx.tension.sides[side].asymmetricRaw}.`, squares: [] });
  }
  return categoryResult(scores.w, scores.b, details);
}

function analyzeCoordination(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const defended = pieces(ctx, side, ['n', 'b', 'r', 'q']).filter((item) => pieces(ctx, side).some((otherPiece) => otherPiece.square !== item.square && rawAttacks(ctx.board, otherPiece.square).includes(item.square))).length;
    const mutual = (ctx.tension.symmetric.mutualPieceDetails || []).filter((pair) => ctx.board[pair.from]?.color === side || ctx.board[pair.to]?.color === side).length;
    const sharedWeak = (ctx.tactical.sides[side]?.metrics.hanging.details || []).filter((item) => ctx.board[item.square]?.color === other(side)).length;
    const heavyLines = pieces(ctx, side, ['r', 'q']).filter((item) => !pieces(ctx, side, ['p']).some((pawn) => fileOf(pawn.square) === fileOf(item.square))).length;
    scores[side] = defended * 0.2 + mutual * 0.7 + sharedWeak * 0.4 + heavyLines * 0.3;
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: chronione figury ${defended}, kontakty ${mutual}, wspólne cele ${sharedWeak}, ciężkie linie ${heavyLines}.`, squares: [] });
  }
  return categoryResult(scores.w, scores.b, details);
}

function analyzeWeakSquares(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const outposts = [];
    for (const item of pieces(ctx, side, ['n'])) {
      const candidates = [item.square, ...attacks(ctx, item.square)];
      for (const target of candidates) {
        if (ctx.board[target] && target !== item.square) continue;
        const opponentHalf = side === 'w' ? rankOf(target) >= 4 : rankOf(target) <= 3;
        const pawnCanAttack = pieces(ctx, other(side), ['p']).some((pawn) => Math.abs(fileOf(pawn.square) - fileOf(target)) === 1 && (side === 'w' ? rankOf(pawn.square) === rankOf(target) + 1 : rankOf(pawn.square) === rankOf(target) - 1));
        if (opponentHalf && !pawnCanAttack && !attackedRaw(ctx.board, target, other(side))) outposts.push(target);
      }
    }
    const weakTargets = (ctx.tactical.sides[side]?.metrics.hanging.details || []).filter((item) => ctx.board[item.square]?.color === other(side));
    const seventh = pieces(ctx, side, ['r', 'q']).reduce((sum, item) => sum + attacks(ctx, item.square).filter((target) => side === 'w' ? rankOf(target) >= 6 : rankOf(target) <= 1).length, 0);
    scores[side] = [...new Set(outposts)].length * 0.8 + weakTargets.length * 0.5 + seventh * 0.3;
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: placówki skoczków ${[...new Set(outposts)].map(squareName).join(', ') || 'brak'}, słabe cele ${weakTargets.length}, wejścia na 7./2. linię ${seventh}.`, squares: [...new Set(outposts), ...weakTargets.map((item) => item.square)] });
  }
  return categoryResult(scores.w, scores.b, details);
}

function analyzeEndgamePotential(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const structure = pawnStructure(ctx, side);
    const king = kingSquare(ctx.board, side);
    const kingActive = king >= 0 && fileOf(king) >= 2 && fileOf(king) <= 5 && rankOf(king) >= 2 && rankOf(king) <= 5;
    const bishops = pieces(ctx, side, ['b']).length;
    const advanced = structure.free.filter((item) => side === 'w' ? rankOf(item.square) >= 4 : rankOf(item.square) <= 3).length;
    scores[side] = structure.free.length * 1.2 + advanced * 0.8 + (kingActive ? 0.5 : 0) + (bishops >= 2 ? 0.8 : 0) + structure.connected.length * 0.1;
    details.push({ text: `${side === 'w' ? 'Białe' : 'Czarne'}: piony wolne ${structure.free.length}, zaawansowane ${advanced}, aktywny król ${kingActive ? 'tak' : 'nie'}, para gońców ${bishops >= 2 ? 'tak' : 'nie'}.`, squares: structure.free });
  }
  return categoryResult(scores.w, scores.b, details);
}

function strategicPlans(ctx, categories) {
  const plans = { white: [], black: [] };
  for (const side of ['w', 'b']) {
    const name = side === 'w' ? 'white' : 'black';
    const king = kingSquare(ctx.board, other(side));
    const kingPressure = king >= 0 ? pieces(ctx, side).filter((item) => attacks(ctx, item.square).some((target) => Math.abs(fileOf(target) - fileOf(king)) <= 1 && Math.abs(rankOf(target) - rankOf(king)) <= 1)).length : 0;
    const kingDefenders = king >= 0 ? pieces(ctx, other(side)).filter((item) => item.square !== king && rawAttacks(ctx.board, item.square).some((target) => Math.abs(fileOf(target) - fileOf(king)) <= 1 && Math.abs(rankOf(target) - rankOf(king)) <= 1)).length : 0;
    const structure = pawnStructure(ctx, other(side));
    const files = openFilesForPlan(ctx, side);
    const outposts = categories.weak_squares.details.find((item) => item.text.startsWith(side === 'w' ? 'Białe' : 'Czarne'))?.squares || [];
    const passed = pawnStructure(ctx, side).free;
    const space = categories.center_and_space.details.find((item) => item.text.startsWith(side === 'w' ? 'Białe' : 'Czarne'));
    const worst = worstPieceForPlan(ctx, other(side));
    if ((king >= 0 && attackedRaw(ctx.board, king, side)) || (kingPressure >= 2 && kingPressure > kingDefenders)) plans[name].push('Atak na króla');
    const weakSquares = new Set([...structure.isolated, ...structure.doubled, ...structure.backward, ...structure.hanging].map((item) => item.square || item));
    const attacksWeakness = pieces(ctx, side).some((item) => attacks(ctx, item.square).some((target) => weakSquares.has(target)));
    if (attacksWeakness) plans[name].push('Atak na słabe piony');
    if (files.length) plans[name].push('Zajęcie otwartej linii');
    if (outposts.length) plans[name].push('Zajęcie placówki skoczkiem');
    if (passed.length) plans[name].push('Przeprowadzenie pionka wolnego');
    if (categories.center_and_space[side] > categories.center_and_space[other(side)]) plans[name].push('Wykorzystanie przewagi przestrzeni');
    if (worst && worst.moves === 0 && ctx.tension.sides[side].asymmetricRaw > ctx.tension.sides[other(side)].asymmetricRaw) plans[name].push('Ograniczanie aktywności przeciwnika');
    if (centerControlForPlan(ctx, side).score > centerControlForPlan(ctx, other(side)).score) plans[name].push('Przełom pionowy w centrum');
    if (material(ctx, side) - material(ctx, other(side)) >= 2) plans[name].push('Przejście do korzystnej końcówki');
    plans[name] = [...new Set(plans[name])].slice(0, 3);
  }
  return plans;
}
function openFilesForPlan(ctx, side) {
  const result = [];
  for (let file = 0; file < 8; file += 1) {
    const ownPawns = pieces(ctx, side, ['p']).filter((item) => fileOf(item.square) === file).length;
    const heavy = pieces(ctx, side, ['r', 'q']).filter((item) => fileOf(item.square) === file).length;
    if (!ownPawns && heavy) result.push(file);
  }
  return result;
}
function centerControlForPlan(ctx, side) {
  const occupation = pieces(ctx, side, ['p']).filter((item) => CENTER.has(item.square)).length;
  const centerAttacks = pieces(ctx, side).reduce((sum, item) => sum + attacks(ctx, item.square).filter((target) => CENTER.has(target)).length, 0);
  return { score: occupation + centerAttacks };
}
function worstPieceForPlan(ctx, side) {
  const candidates = pieces(ctx, side, ['n', 'b', 'r', 'q']).map((item) => ({ ...item, moves: attacks(ctx, item.square).filter((target) => ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))).length })).sort((a, b) => a.moves - b.moves || a.square - b.square);
  return candidates[0] || null;
}

function playability(ctx, plans, categories) {
  const result = {};
  for (const side of ['w', 'b']) {
    const name = side === 'w' ? 'white' : 'black';
    const ownActivity = categories.piece_activity.details.find((item) => item.text.startsWith(side === 'w' ? 'Białe' : 'Czarne'));
    const king = categories.king_safety.details.find((item) => item.text.startsWith(side === 'w' ? 'Białe' : 'Czarne'));
    const options = pieces(ctx, side, ['n', 'b', 'r', 'q']).reduce((sum, item) => sum + attacks(ctx, item.square).filter((target) => ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))).length, 0);
    const problems = (ctx.tactical.sides[other(side)]?.metrics.hanging.details.length || 0) + (ctx.tension.sides[other(side)].asymmetricRaw > ctx.tension.sides[side].asymmetricRaw ? 2 : 0);
    const blockedHeavy = pieces(ctx, side, ['q', 'r']).filter((item) => rawAttacks(ctx.board, item.square).some((target) => ctx.board[target]?.color === side)).length;
    const naturalPlan = plans[name].length > 0;
    const pressureMatch = king?.text.match(/realna presja (\d+)/);
    const kingPressure = pressureMatch ? Number(pressureMatch[1]) : 0;
    const score = clamp(5 + options * 0.12 + (naturalPlan ? 1 : 0) - problems * 0.35 - kingPressure * 0.1 - blockedHeavy * 0.35, 0, 10);
    const description = score >= 7 ? `${side === 'w' ? 'Białe' : 'Czarne'} mają naturalny plan i wiele bezpiecznych możliwości.` : score >= 4 ? `${side === 'w' ? 'Białe' : 'Czarne'} mogą poprawiać pozycję, ale wymagają ostrożności.` : `${side === 'w' ? 'Białe' : 'Czarne'} muszą przede wszystkim ograniczyć problemy przeciwnika i bronić trwałych słabości.`;
    result[name] = { score: round(score), description };
    if (ownActivity || king) result[name].evidence = [ownActivity?.text, king?.text].filter(Boolean);
  }
  const difference = result.white.score - result.black.score;
  result.easier_game = Math.abs(difference) < 0.5 ? 'equal' : difference > 0 ? 'white' : 'black';
  return result;
}

function aggregate(ctx, categories, phase) {
  const weights = HEURISTIC_CONFIG.weights[phase];
  let raw = 0;
  let activeWeight = 0;
  const factors = [];
  for (const [name, category] of Object.entries(categories)) {
    if (!HEURISTIC_CONFIG.enabled[name]) continue;
    const weight = weights[name] || 0;
    activeWeight += weight;
    const difference = (category.white - category.black) * weight;
    raw += difference;
    factors.push({ name, difference, weight });
  }
  if (activeWeight) raw = raw * (100 / activeWeight);
  const whiteScore = clamp(raw / HEURISTIC_CONFIG.scoreScale, -1, 1);
  const absolute = Math.abs(whiteScore);
  const advantage = absolute < 0.08 ? 'equal' : whiteScore > 0 ? 'white' : 'black';
  const advantageLevel = absolute <= 0.25 ? 'slight' : absolute <= 0.5 ? 'moderate' : absolute <= 0.75 ? 'strong' : 'decisive';
  factors.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  const keyFactors = factors.filter((factor) => Math.abs(factor.difference) > 0.01).slice(0, 4).map((factor) => {
    const names = { material: 'Materiał', piece_activity: 'Aktywność figur', king_safety: 'Bezpieczeństwo króla', pawn_structure: 'Struktura pionowa', center_and_space: 'Centrum i przestrzeń', initiative: 'Inicjatywa', piece_coordination: 'Współpraca figur', weak_squares: 'Słabe pola i placówki', endgame_potential: 'Potencjał końcówki' };
    const leader = factor.difference > 0 ? 'Białe' : 'Czarne';
    return `${names[factor.name]}: przewaga ${leader} (${Math.abs(factor.difference).toFixed(1)}).`;
  });
  return { whiteScore: round(whiteScore), advantage, advantageLevel, keyFactors };
}

export function calculateHeuristicEvaluation(fen, options = {}) {
  const position = parsePosition(fen);
  const ply = options.ply ?? 0;
  const tactical = options.tactical || calculateTacticalStats(fen);
  const tension = options.tension || calculateTensionStats(fen, null, ply);
  const ctx = { ...position, ply, tactical, tension };
  ctx.phase = options.phase || phaseFor(ctx);
  const categories = {
    material: analyzeMaterial(ctx),
    piece_activity: analyzePieceActivity(ctx),
    king_safety: analyzeKingSafety(ctx),
    pawn_structure: analyzePawnStructure(ctx),
    center_and_space: analyzeCenterAndSpace(ctx),
    initiative: analyzeInitiative(ctx),
    piece_coordination: analyzeCoordination(ctx),
    weak_squares: analyzeWeakSquares(ctx),
    endgame_potential: analyzeEndgamePotential(ctx),
  };
  for (const [name, category] of Object.entries(categories)) category.weight = HEURISTIC_CONFIG.weights[ctx.phase][name];
  const aggregated = aggregate(ctx, categories, ctx.phase);
  const plans = strategicPlans(ctx, categories);
  const play = playability(ctx, plans, categories);
  const confidence = round(clamp(0.5 + Object.values(categories).reduce((sum, category) => sum + category.details.length, 0) * 0.015 + Math.abs(aggregated.whiteScore) * 0.2, 0.5, 0.95));
  const advantageLabel = aggregated.advantage === 'equal' ? 'Równowaga' : aggregated.advantage === 'white' ? 'Przewaga białych' : 'Przewaga czarnych';
  const summary = `${advantageLabel} (${LEVEL_LABELS[aggregated.advantageLevel] || aggregated.advantageLevel}). Łatwiejsza gra: ${play.easier_game === 'equal' ? 'oba obozy mają podobne możliwości' : play.easier_game === 'white' ? 'białe' : 'czarne'}.`;
  return {
    evaluation: {
      advantage: aggregated.advantage,
      advantage_level: aggregated.advantageLevel,
      advantage_level_label: LEVEL_LABELS[aggregated.advantageLevel] || aggregated.advantageLevel,
      advantage_label: advantageLabel,
      white_score: aggregated.whiteScore,
      black_score: round(-aggregated.whiteScore),
      confidence,
      phase: ctx.phase,
    },
    playability: play,
    categories,
    strategic_plans: plans,
    key_factors: aggregated.keyFactors,
    summary,
  };
}

export const computeHeuristicEvaluation = calculateHeuristicEvaluation;
