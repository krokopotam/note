import { Chess, validateFen } from './vendor/chess.js';

// Uwaga: to metryka intensywności kontaktów/presji (0-100), NIE znakowana ocena
// przewagi. Składowe symetryczne trafiają do obu stron, a wynik nie jest
// porównywany z centypionami silnika.
export const TENSION_CONFIG = Object.freeze({
  values: Object.freeze({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }),
  pawn: Object.freeze({
    central: 3.0,
    wing: 1.5,
    centralFiles: Object.freeze([2, 3, 4, 5]),
    centralRanks: Object.freeze([2, 3, 4, 5]),
    exposure: 0.5,
    capture: 0.25,
  }),
  mutualPiece: 2.5,
  piecePressure: Object.freeze({ base: 1.5, higherTarget: 1.5, lowerTarget: 0.75, pinned: 0.5 }),
  xray: Object.freeze({ major: 2.0, light: 1.0, enemyBlocker: 1.25 }),
  contested: Object.freeze({
    center: 2.0, extended: 1.5, other: 1.0, opponentHalfBonus: 0.5, pressure: 0.4,
    centerSquares: Object.freeze([27, 28, 35, 36]),
    extendedFiles: Object.freeze([2, 3, 4, 5]), extendedRanks: Object.freeze([2, 3, 4, 5]),
  }),
  symmetricShare: 0.5,
  normalization: Object.freeze({
    sideK: 18, totalK: 32, max: 100,
    levels: Object.freeze({ critical: 75, high: 50, medium: 25 }),
  }),
  delta: Object.freeze({ build: 6, maintain: 5 }),
});

export const TENSION_COMPONENT_LABELS = {
  pawns: 'Dźwignie pionowe',
  mutualPieces: 'Wzajemne kontakty figur',
  piecePressure: 'Jednostronna presja figur',
  xray: 'Linie X-ray',
  contested: 'Pola sporne',
};

const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRECTIONS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const ROOK_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUEEN_DIRECTIONS = [...BISHOP_DIRECTIONS, ...ROOK_DIRECTIONS];
const SLIDERS = new Set(['b', 'r', 'q']);
const POLISH_PIECES = { p: 'P', n: 'S', b: 'G', r: 'W', q: 'H', k: 'K' };

const other = (color) => color === 'w' ? 'b' : 'w';
const fileOf = (square) => square % 8;
const rankOf = (square) => Math.floor(square / 8);
const squareName = (square) => `${'abcdefgh'[fileOf(square)]}${rankOf(square) + 1}`;
const squareIndex = (name) => 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;
const inside = (file, rank) => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const sign = (number) => Math.sign(number);
const valueOf = (piece) => TENSION_CONFIG.values[piece?.type] || 0;
const pieceText = (piece, square) => `${POLISH_PIECES[piece.type]}${squareName(square)}`;
const round = (number) => Math.round(number * 100) / 100;
const collinear = (a, b, c) => {
  const abFile = fileOf(b) - fileOf(a);
  const abRank = rankOf(b) - rankOf(a);
  const acFile = fileOf(c) - fileOf(a);
  const acRank = rankOf(c) - rankOf(a);
  return abFile * acRank === abRank * acFile && (abFile || abRank) && (acFile || acRank);
};
const onLine = (a, b, c) => a === c || b === c || collinear(a, b, c);
const between = (a, b) => {
  const df = sign(fileOf(b) - fileOf(a));
  const dr = sign(rankOf(b) - rankOf(a));
  if ((df && dr && Math.abs(fileOf(b) - fileOf(a)) !== Math.abs(rankOf(b) - rankOf(a))) || (!df && !dr)) return [];
  const result = [];
  let file = fileOf(a) + df;
  let rank = rankOf(a) + dr;
  while (file !== fileOf(b) || rank !== rankOf(b)) {
    result.push(rank * 8 + file);
    file += df;
    rank += dr;
  }
  return result;
};

function parsePosition(fen) {
  const inputTokens = String(fen).trim().split(/\s+/);
  let normalized;
  if (inputTokens.length === 6) {
    normalized = inputTokens.join(' ');
    const validation = validateFen(normalized);
    if (!validation.ok) throw new Error(validation.error);
  } else {
    normalized = new Chess(fen).fen({ forceEnpassantSquare: true });
  }
  const tokens = normalized.split(' ');
  const board = Array(64).fill(null);
  let rank = 7;
  let file = 0;
  for (const char of tokens[0]) {
    if (char === '/') {
      rank -= 1;
      file = 0;
    } else if (/\d/.test(char)) file += Number(char);
    else {
      board[rank * 8 + file] = { color: char === char.toUpperCase() ? 'w' : 'b', type: char.toLowerCase() };
      file += 1;
    }
  }
  return { board, turn: tokens[1], castling: tokens[2], ep: tokens[3] === '-' ? null : squareIndex(tokens[3]), fen: normalized };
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
  const addStep = (df, dr) => {
    const targetFile = file + df;
    const targetRank = rank + dr;
    if (inside(targetFile, targetRank)) result.push(targetRank * 8 + targetFile);
  };
  if (piece.type === 'p') {
    const direction = piece.color === 'w' ? 1 : -1;
    addStep(-1, direction);
    addStep(1, direction);
    return result;
  }
  if (piece.type === 'n' || piece.type === 'k') {
    for (const [df, dr] of piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS) addStep(df, dr);
    return result;
  }
  const directions = piece.type === 'b' ? BISHOP_DIRECTIONS : piece.type === 'r' ? ROOK_DIRECTIONS : QUEEN_DIRECTIONS;
  for (const [df, dr] of directions) {
    let targetFile = file + df;
    let targetRank = rank + dr;
    while (inside(targetFile, targetRank)) {
      const target = targetRank * 8 + targetFile;
      result.push(target);
      if (board[target]) break;
      targetFile += df;
      targetRank += dr;
    }
  }
  return result;
}

function attacksSquareRaw(board, from, target) {
  const piece = board[from];
  if (!piece || from === target || target < 0) return false;
  const df = fileOf(target) - fileOf(from);
  const dr = rankOf(target) - rankOf(from);
  if (piece.type === 'p') return dr === (piece.color === 'w' ? 1 : -1) && Math.abs(df) === 1;
  if (piece.type === 'n') return KNIGHT_STEPS.some(([x, y]) => x === df && y === dr);
  if (piece.type === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
  const diagonal = df && dr && Math.abs(df) === Math.abs(dr);
  const straight = (df === 0) !== (dr === 0);
  if ((piece.type === 'b' && !diagonal) || (piece.type === 'r' && !straight) || (piece.type === 'q' && !diagonal && !straight) || (!diagonal && !straight)) return false;
  const stepFile = sign(df);
  const stepRank = sign(dr);
  let file = fileOf(from) + stepFile;
  let rank = rankOf(from) + stepRank;
  while (file !== fileOf(target) || rank !== rankOf(target)) {
    if (board[rank * 8 + file]) return false;
    file += stepFile;
    rank += stepRank;
  }
  return true;
}

function attackedRaw(board, target, byColor) {
  if (target < 0) return false;
  for (let from = 0; from < 64; from += 1) {
    if (board[from]?.color === byColor && attacksSquareRaw(board, from, target)) return true;
  }
  return false;
}

function pinFor(board, color, from, knownKing = -1) {
  const king = knownKing >= 0 ? knownKing : kingSquare(board, color);
  if (king < 0 || from === king || !board[from] || board[from].color !== color) return null;
  for (const [df, dr] of KING_STEPS) {
    let file = fileOf(king) + df;
    let rank = rankOf(king) + dr;
    let found = false;
    while (inside(file, rank)) {
      const square = rank * 8 + file;
      const piece = board[square];
      if (!found) {
        if (square === from) found = true;
        else if (piece) break;
      } else if (piece) {
        const diagonal = df && dr;
        const straight = df === 0 || dr === 0;
        if (piece.color !== color && (piece.type === 'q' || (piece.type === 'b' && diagonal) || (piece.type === 'r' && straight))) return { king, slider: square };
        break;
      }
      file += df;
      rank += dr;
    }
  }
  return null;
}

function makeInfo(board, ep = null) {
  return {
    board, ep, attacks: Array(64), filtered: Array(64), pins: Array(64), attackerCache: new Map(),
    kings: { w: kingSquare(board, 'w'), b: kingSquare(board, 'b') },
  };
}

function rawCached(info, from) {
  if (!info.attacks[from]) info.attacks[from] = rawAttacks(info.board, from);
  return info.attacks[from];
}

function pinCached(info, from) {
  if (info.pins[from] === undefined) {
    const piece = info.board[from];
    info.pins[from] = piece ? pinFor(info.board, piece.color, from, info.kings[piece.color]) : null;
  }
  return info.pins[from];
}

function attacksFor(info, from) {
  if (info.filtered[from]) return info.filtered[from];
  const raw = rawCached(info, from);
  const piece = info.board[from];
  const pin = piece ? pinCached(info, from) : null;
  let result = raw;
  if (pin) result = SLIDERS.has(piece.type) ? raw.filter((target) => target !== pin.king && collinear(pin.king, from, target)) : [];
  info.filtered[from] = result;
  return result;
}

function attackersTo(info, color, target) {
  const key = `${color}:${target}`;
  if (info.attackerCache.has(key)) return info.attackerCache.get(key);
  const result = [];
  for (let from = 0; from < 64; from += 1) {
    if (info.board[from]?.color === color && attacksFor(info, from).includes(target)) result.push(from);
  }
  info.attackerCache.set(key, result);
  return result;
}

function addPawnMove(moves, color, from, to, captured, ep = false) {
  const promotionRank = color === 'w' ? 7 : 0;
  if (rankOf(to) === promotionRank) {
    for (const promotion of ['q', 'r', 'b', 'n']) moves.push({ color, from, to, piece: 'p', captured, promotion, ep });
  } else moves.push({ color, from, to, piece: 'p', captured, ep });
}

function pieceCastlingAllowed(board, color, castling, side) {
  const home = color === 'w' ? 0 : 7;
  const kingFrom = home * 8 + 4;
  const kingSide = side === 'K';
  const right = color === 'w' ? (kingSide ? 'K' : 'Q') : (kingSide ? 'k' : 'q');
  const rookFrom = home * 8 + (kingSide ? 7 : 0);
  if (!castling.includes(right) || board[kingFrom]?.type !== 'k' || board[kingFrom]?.color !== color || board[rookFrom]?.type !== 'r' || board[rookFrom]?.color !== color) return false;
  const betweenSquares = kingSide ? [kingFrom + 1, kingFrom + 2] : [kingFrom - 1, kingFrom - 2, kingFrom - 3];
  if (betweenSquares.some((square) => board[square])) return false;
  const opponent = other(color);
  if (attackedRaw(board, kingFrom, opponent)) return false;
  const transit = kingSide ? kingFrom + 1 : kingFrom - 1;
  const destination = kingSide ? kingFrom + 2 : kingFrom - 2;
  return !attackedRaw(board, transit, opponent) && !attackedRaw(board, destination, opponent);
}

function pseudoMoves(board, color, ep = null, castling = '-', { pawnsOnly = false, fromSquare = -1 } = {}) {
  const moves = [];
  const direction = color === 'w' ? 8 : -8;
  const startRank = color === 'w' ? 1 : 6;
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (piece?.color !== color || (fromSquare >= 0 && from !== fromSquare)) continue;
    if (piece.type === 'p') {
      const one = from + direction;
      if (one >= 0 && one < 64 && !board[one]) {
        addPawnMove(moves, color, from, one, null);
        const two = from + direction * 2;
        if (rankOf(from) === startRank && !board[two]) addPawnMove(moves, color, from, two, null);
      }
      for (const df of [-1, 1]) {
        const file = fileOf(from) + df;
        const rank = rankOf(from) + (color === 'w' ? 1 : -1);
        if (!inside(file, rank)) continue;
        const to = rank * 8 + file;
        const target = board[to];
        if (target && target.color !== color && target.type !== 'k') addPawnMove(moves, color, from, to, target.type);
        else if (!target && to === ep) {
          const capturedPawn = to - direction;
          if (board[capturedPawn]?.color !== color && board[capturedPawn]?.type === 'p') addPawnMove(moves, color, from, to, 'p', true);
        }
      }
      continue;
    }
    if (pawnsOnly) continue;
    if (piece.type === 'n' || piece.type === 'k') {
      for (const [df, dr] of piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS) {
        const file = fileOf(from) + df;
        const rank = rankOf(from) + dr;
        if (!inside(file, rank)) continue;
        const to = rank * 8 + file;
        const target = board[to];
        if (target?.color === color || target?.type === 'k') continue;
        moves.push({ color, from, to, piece: piece.type, captured: target?.type || null });
      }
      continue;
    }
    const directions = piece.type === 'b' ? BISHOP_DIRECTIONS : piece.type === 'r' ? ROOK_DIRECTIONS : QUEEN_DIRECTIONS;
    for (const [df, dr] of directions) {
      let file = fileOf(from) + df;
      let rank = rankOf(from) + dr;
      while (inside(file, rank)) {
        const to = rank * 8 + file;
        const target = board[to];
        if (target?.color === color) break;
        if (target?.type !== 'k') moves.push({ color, from, to, piece: piece.type, captured: target?.type || null });
        if (target) break;
        file += df;
        rank += dr;
      }
    }
  }
  if (!pawnsOnly && pieceCastlingAllowed(board, color, castling, 'K')) {
    const from = color === 'w' ? 4 : 60;
    moves.push({ color, from, to: from + 2, piece: 'k', captured: null, castle: 'K' });
  }
  if (!pawnsOnly && pieceCastlingAllowed(board, color, castling, 'Q')) {
    const from = color === 'w' ? 4 : 60;
    moves.push({ color, from, to: from - 2, piece: 'k', captured: null, castle: 'Q' });
  }
  return moves;
}

function applyMove(board, move) {
  const next = board.slice();
  const piece = next[move.from];
  next[move.from] = null;
  next[move.to] = move.promotion ? { color: piece.color, type: move.promotion } : piece;
  if (move.ep) next[move.to + (piece.color === 'w' ? -8 : 8)] = null;
  if (move.castle) {
    const home = piece.color === 'w' ? 0 : 7;
    const rookFrom = home * 8 + (move.castle === 'K' ? 7 : 0);
    const rookTo = home * 8 + (move.castle === 'K' ? 5 : 3);
    next[rookTo] = next[rookFrom];
    next[rookFrom] = null;
  }
  return next;
}

function legalMoves(board, color, ep = null, castling = '-', options = {}) {
  const result = [];
  for (const move of pseudoMoves(board, color, ep, castling, options)) {
    if (options.fromSquare >= 0 && move.from !== options.fromSquare) continue;
    const after = applyMove(board, move);
    if (!attackedRaw(after, kingSquare(after, color), other(color))) result.push(move);
  }
  return result;
}

function captureDetail(move, board) {
  const piece = board[move.from];
  return {
    from: move.from, to: move.to, ep: Boolean(move.ep), piece: piece.type,
    text: `${pieceText(piece, move.from)} × ${squareName(move.to)}${move.ep ? ' (en passant)' : ''}`,
    squares: [move.from, move.to], arrows: [{ start: squareName(move.from), end: squareName(move.to) }],
  };
}

function centralSquare(square) {
  return TENSION_CONFIG.pawn.centralFiles.includes(fileOf(square)) && TENSION_CONFIG.pawn.centralRanks.includes(rankOf(square));
}

function pawnAnalysis(info, side, moves) {
  const opponent = other(side);
  const pairs = [];
  const whitePawns = [];
  const blackPawns = [];
  for (let square = 0; square < 64; square += 1) {
    if (info.board[square]?.color === 'w' && info.board[square].type === 'p') whitePawns.push(square);
    if (info.board[square]?.color === 'b' && info.board[square].type === 'p') blackPawns.push(square);
  }
  for (const white of whitePawns) {
    for (const black of blackPawns) {
      if (!attacksFor(info, white).includes(black) || !attacksFor(info, black).includes(white)) continue;
      const central = centralSquare(white) || centralSquare(black);
      const weight = central ? TENSION_CONFIG.pawn.central : TENSION_CONFIG.pawn.wing;
      pairs.push({
        white, black, central, weight,
        text: `${pieceText(info.board[white], white)} ↔ ${pieceText(info.board[black], black)} (${central ? 'centralna' : 'skrzydłowa'})`,
        squares: [white, black], arrows: [{ start: squareName(white), end: squareName(black) }, { start: squareName(black), end: squareName(white) }],
      });
    }
  }
  pairs.sort((a, b) => b.weight - a.weight || a.white - b.white || a.black - b.black);
  const involved = new Set();
  for (const pair of pairs) {
    involved.add(side === 'w' ? pair.white : pair.black);
  }
  let defenders = 0;
  let attacked = 0;
  let defendedPawns = 0;
  const defenseDetails = [];
  for (const square of [...involved].sort((a, b) => a - b)) {
    const ownDefenders = attackersTo(info, side, square);
    const enemyAttacks = attackersTo(info, opponent, square);
    defenders += ownDefenders.length;
    attacked += enemyAttacks.length;
    if (ownDefenders.length) defendedPawns += 1;
    defenseDetails.push({
      square, defenders: ownDefenders, attackers: enemyAttacks,
      text: `${pieceText(info.board[square], square)} — broni: ${ownDefenders.map(squareName).join(', ') || 'brak'}; atakuje: ${enemyAttacks.map(squareName).join(', ') || 'brak'}`,
      squares: [square, ...ownDefenders, ...enemyAttacks],
    });
  }
  const captures = moves.filter((move) => move.piece === 'p' && (move.captured || move.ep)).map((move) => captureDetail(move, info.board));
  const enPassant = captures.filter((capture) => capture.ep);
  const exposure = Math.max(0, attacked - defenders) * TENSION_CONFIG.pawn.exposure;
  const capturePressure = captures.length * TENSION_CONFIG.pawn.capture;
  return {
    pairs: pairs.length,
    centralPairs: pairs.filter((pair) => pair.central).length,
    pairWeight: pairs.reduce((sum, pair) => sum + pair.weight, 0),
    involved: involved.size,
    defendedPawns,
    defenders,
    attacked,
    legalCaptures: captures.length,
    enPassantCaptures: enPassant.length,
    exposure: round(exposure),
    capturePressure: round(capturePressure),
    asymmetricRaw: round(exposure + capturePressure),
    pairDetails: pairs,
    defenseDetails,
    captureDetails: captures,
    details: [...pairs, ...captures, ...defenseDetails],
  };
}

function mutualPieceAnalysis(info) {
  const pairs = [];
  const pieces = [];
  for (let square = 0; square < 64; square += 1) {
    const piece = info.board[square];
    if (piece && piece.type !== 'k' && piece.type !== 'p') pieces.push(square);
  }
  for (let index = 0; index < pieces.length; index += 1) {
    const from = pieces[index];
    const piece = info.board[from];
    for (let otherIndex = index + 1; otherIndex < pieces.length; otherIndex += 1) {
      const target = pieces[otherIndex];
      const targetPiece = info.board[target];
      if (!attacksFor(info, from).includes(target) || !attacksFor(info, target).includes(from)) continue;
      pairs.push({
        from, to: target,
        text: `${pieceText(piece, from)} ↔ ${pieceText(targetPiece, target)}`,
        squares: [from, target], arrows: [{ start: squareName(from), end: squareName(target) }, { start: squareName(target), end: squareName(from) }],
      });
    }
  }
  return { pairs, raw: pairs.length * TENSION_CONFIG.mutualPiece };
}

function piecePressureAnalysis(info, side) {
  const opponent = other(side);
  const details = [];
  let weight = 0;
  for (let from = 0; from < 64; from += 1) {
    const piece = info.board[from];
    if (piece?.color !== side || piece.type === 'k') continue;
    const pinned = Boolean(pinCached(info, from));
    for (const target of attacksFor(info, from)) {
      const targetPiece = info.board[target];
      if (targetPiece?.color !== opponent || targetPiece.type === 'k') continue;
      const attackerValue = valueOf(piece);
      const targetValue = valueOf(targetPiece);
      let multiplier = targetValue > attackerValue ? TENSION_CONFIG.piecePressure.higherTarget : targetValue < attackerValue ? TENSION_CONFIG.piecePressure.lowerTarget : 1;
      if (pinned) multiplier *= TENSION_CONFIG.piecePressure.pinned;
      const attackWeight = TENSION_CONFIG.piecePressure.base * multiplier;
      weight += attackWeight;
      details.push({
        from, to: target, weight: round(attackWeight), pinned,
        text: `${pieceText(piece, from)} ⇢ ${pieceText(targetPiece, target)} (${targetValue > attackerValue ? 'cięższy cel' : targetValue < attackerValue ? 'lżejszy cel' : 'równy cel'}${pinned ? ', związany' : ''}; ${round(attackWeight)})`,
        squares: [from, target], arrows: [{ start: squareName(from), end: squareName(target) }],
      });
    }
  }
  details.sort((a, b) => b.weight - a.weight || a.from - b.from || a.to - b.to);
  return { count: details.length, weight: round(weight), raw: round(weight), details };
}

function xrayAnalysis(info, side, getMoves) {
  const opponent = other(side);
  const targets = [];
  for (let target = 0; target < 64; target += 1) {
    const targetPiece = info.board[target];
    if (targetPiece?.color !== opponent) continue;
    const lightTarget = ['p', 'n', 'b'].includes(targetPiece.type);
    if (!['k', 'q', 'r'].includes(targetPiece.type) && !lightTarget) continue;
    if (lightTarget && attackersTo(info, opponent, target).length > 0) continue;
    targets.push({ square: target, piece: targetPiece, major: !lightTarget });
  }
  const details = [];
  let raw = 0;
  for (let slider = 0; slider < 64; slider += 1) {
    const piece = info.board[slider];
    if (piece?.color !== side || !SLIDERS.has(piece.type)) continue;
    for (const target of targets) {
      const df = fileOf(target.square) - fileOf(slider);
      const dr = rankOf(target.square) - rankOf(slider);
      const diagonal = df !== 0 && dr !== 0 && Math.abs(df) === Math.abs(dr);
      const straight = (df === 0) !== (dr === 0);
      if ((!diagonal && !straight) || (piece.type === 'b' && !diagonal) || (piece.type === 'r' && !straight)) continue;
      const line = between(slider, target.square);
      if (!line.length) continue;
      const occupied = line.filter((square) => info.board[square]);
      if (occupied.length !== 1) continue;
      const blocker = occupied[0];
      const ownBlocker = info.board[blocker].color === side;
      if (ownBlocker && !getMoves(blocker).some((move) => !onLine(slider, target.square, move.to))) continue;
      const weight = (target.major ? TENSION_CONFIG.xray.major : TENSION_CONFIG.xray.light) * (ownBlocker ? 1 : TENSION_CONFIG.xray.enemyBlocker);
      raw += weight;
      details.push({
        slider, target: target.square, blocker, ownBlocker, weight: round(weight),
        text: `${pieceText(piece, slider)} ⇢ ${pieceText(target.piece, target.square)} przez ${pieceText(info.board[blocker], blocker)} (${ownBlocker ? 'odsłona' : 'związanie'})`,
        squares: [slider, target.square, blocker], arrows: [{ start: squareName(slider), end: squareName(target.square) }],
      });
    }
  }
  details.sort((a, b) => b.weight - a.weight || a.slider - b.slider || a.target - b.target);
  return { count: details.length, raw: round(raw), details };
}

function contestedAnalysis(info) {
  const attackers = { w: Array.from({ length: 64 }, () => []), b: Array.from({ length: 64 }, () => []) };
  for (let from = 0; from < 64; from += 1) {
    const piece = info.board[from];
    if (!piece || piece.type === 'k') continue;
    for (const target of attacksFor(info, from)) attackers[piece.color][target].push(from);
  }
  const squares = [];
  for (let square = 0; square < 64; square += 1) {
    if (!attackers.w[square].length || !attackers.b[square].length) continue;
    const base = TENSION_CONFIG.contested.centerSquares.includes(square) ? TENSION_CONFIG.contested.center : TENSION_CONFIG.contested.extendedFiles.includes(fileOf(square)) && TENSION_CONFIG.contested.extendedRanks.includes(rankOf(square)) ? TENSION_CONFIG.contested.extended : TENSION_CONFIG.contested.other;
    squares.push({ square, base, attackers });
  }
  return { squares, attackers };
}

function contestedSideAnalysis(info, side, contested) {
  const opponent = other(side);
  let weight = 0;
  let squareWeight = 0;
  const details = [];
  for (const item of contested.squares) {
    const ownAttacks = contested.attackers[side][item.square];
    const enemyAttacks = contested.attackers[opponent][item.square];
    const whiteAttacks = contested.attackers.w[item.square];
    const blackAttacks = contested.attackers.b[item.square];
    const opponentHalf = side === 'w' ? rankOf(item.square) >= 4 : rankOf(item.square) < 4;
    const squareWeightValue = item.base + (opponentHalf ? TENSION_CONFIG.contested.opponentHalfBonus : 0);
    const attackWeight = squareWeightValue * ownAttacks.length;
    weight += attackWeight;
    squareWeight += squareWeightValue;
    details.push({
      square: item.square, base: item.base, weight: round(squareWeightValue), attackWeight: round(attackWeight),
      text: `${squareName(item.square)} (${item.base === TENSION_CONFIG.contested.center ? 'ścisłe centrum' : item.base === TENSION_CONFIG.contested.extended ? 'rozszerzone centrum' : 'pole sporne'}${opponentHalf ? ', połowa przeciwnika +0.5' : ''}) — białe: ${whiteAttacks.map(squareName).join(', ')}; czarne: ${blackAttacks.map(squareName).join(', ')}`,
      squares: [item.square, ...ownAttacks, ...enemyAttacks],
      arrows: [...ownAttacks, ...enemyAttacks].map((from) => ({ start: squareName(from), end: squareName(item.square) })),
    });
  }
  details.sort((a, b) => b.attackWeight - a.attackWeight || a.square - b.square);
  return { count: details.length, weight: round(weight), squareWeight: round(squareWeight), raw: round(weight * TENSION_CONFIG.contested.pressure), details };
}

function levelFor(score) {
  if (score >= TENSION_CONFIG.normalization.levels.critical) return 'Krytyczne';
  if (score >= TENSION_CONFIG.normalization.levels.high) return 'Wysokie';
  if (score >= TENSION_CONFIG.normalization.levels.medium) return 'Średnie';
  return 'Niskie';
}

function normalized(raw, k) {
  const score = Math.max(0, Math.min(TENSION_CONFIG.normalization.max, Math.round(TENSION_CONFIG.normalization.max * (1 - Math.exp(-raw / k)))));
  return { raw: round(raw), score, level: levelFor(score) };
}

const POSITION_CACHE = new Map();

function computePosition(fen) {
  const cached = POSITION_CACHE.get(fen);
  if (cached) return cached;
  const position = parsePosition(fen);
  const info = makeInfo(position.board, position.ep);
  const turnInCheck = attackedRaw(position.board, kingSquare(position.board, position.turn), other(position.turn));
  const pawnMoves = {
    w: legalMoves(position.board, 'w', position.turn === 'w' ? position.ep : null, position.castling, { pawnsOnly: true }),
    b: legalMoves(position.board, 'b', position.turn === 'b' ? position.ep : null, position.castling, { pawnsOnly: true }),
  };
  const moveCache = new Map();
  const getMoves = (side, from) => {
    const key = `${side}:${from}`;
    if (!moveCache.has(key)) {
      moveCache.set(key, legalMoves(position.board, side, side === position.turn ? position.ep : null, position.castling, { fromSquare: from }));
    }
    return moveCache.get(key);
  };
  const pawnPairs = pawnAnalysis(info, 'w', pawnMoves.w);
  const blackPawnPairs = pawnAnalysis(info, 'b', pawnMoves.b);
  const sharedPawnRaw = pawnPairs.pairWeight;
  const mutual = mutualPieceAnalysis(info);
  const sharedMutualRaw = mutual.raw;
  const contested = contestedAnalysis(info);
  const sides = {};
  for (const side of ['w', 'b']) {
    const pawns = side === 'w' ? pawnPairs : blackPawnPairs;
    const ownMutual = new Set();
    for (const pair of mutual.pairs) {
      const piece = info.board[pair.from];
      const target = info.board[pair.to];
      if (piece.color === side) ownMutual.add(pair.from);
      if (target.color === side) ownMutual.add(pair.to);
    }
    const mutualDetails = mutual.pairs.filter((pair) => info.board[pair.from].color === side || info.board[pair.to].color === side);
    const pressure = piecePressureAnalysis(info, side);
    const xray = xrayAnalysis(info, side, (from) => getMoves(side, from));
    const contestedSide = contestedSideAnalysis(info, side, contested);
    const sharedPawnShare = sharedPawnRaw * TENSION_CONFIG.symmetricShare;
    const sharedMutualShare = sharedMutualRaw * TENSION_CONFIG.symmetricShare;
    const components = {
      pawns: { ...pawns, raw: round(sharedPawnShare + pawns.asymmetricRaw), symmetricRaw: round(sharedPawnShare), asymmetricRaw: pawns.asymmetricRaw },
      mutualPieces: { count: ownMutual.size, pairs: mutual.pairs.length, raw: round(sharedMutualShare), symmetricRaw: round(sharedMutualShare), asymmetricRaw: 0, details: mutualDetails },
      piecePressure: pressure,
      xray,
      contested: contestedSide,
    };
    const raw = Object.values(components).reduce((sum, component) => sum + component.raw, 0);
    const normalizedSide = normalized(raw, TENSION_CONFIG.normalization.sideK);
    sides[side] = {
      color: side, name: side === 'w' ? 'Białe' : 'Czarne', onMove: side === position.turn, potential: side !== position.turn,
      mode: side === position.turn || !turnInCheck ? 'legal' : 'pseudo', inCheck: attackedRaw(position.board, kingSquare(position.board, side), other(side)),
      ...normalizedSide, asymmetricRaw: round(pawns.asymmetricRaw + pressure.raw + xray.raw + contestedSide.raw), components,
    };
  }
  const totalRaw = sides.w.raw + sides.b.raw;
  const total = {
    ...normalized(totalRaw, TENSION_CONFIG.normalization.totalK),
    symmetricRaw: round(sharedPawnRaw + sharedMutualRaw),
    asymmetricRaw: round(sides.w.asymmetricRaw + sides.b.asymmetricRaw),
  };
  const result = {
    fen: position.fen, turn: position.turn, turnInCheck, sides, total,
    symmetric: {
      raw: round(sharedPawnRaw + sharedMutualRaw), pawnPairs: pawnPairs.pairs, centralPawnPairs: pawnPairs.centralPairs,
      mutualPieceContacts: mutual.pairs.length, pawnDetails: pawnPairs.pairDetails, mutualPieceDetails: mutual.pairs,
    },
    contestedSquares: contested.squares.map((item) => ({ square: item.square, base: item.base, whiteAttackers: item.attackers.w[item.square], blackAttackers: item.attackers.b[item.square] })),
  };
  if (POSITION_CACHE.size >= 64) POSITION_CACHE.delete(POSITION_CACHE.keys().next().value);
  POSITION_CACHE.set(fen, result);
  return result;
}

function emptyDelta() {
  return { available: false, total: null, white: null, black: null, rawTotal: null, rawWhite: null, rawBlack: null, pawnLevers: null, mutualPieces: null, pawnPairs: null, mutualPieceContacts: null, label: '—' };
}

export function calculateTensionStats(fen, previousFen = null, ply = previousFen ? 1 : 0) {
  if (previousFen && typeof previousFen === 'object') {
    ply = previousFen.ply ?? 1;
    previousFen = previousFen.previousFen ?? null;
  }
  const current = computePosition(fen);
  let delta = emptyDelta();
  if (previousFen && ply > 0) {
    try {
      const previous = computePosition(previousFen);
      const total = current.total.score - previous.total.score;
      const white = current.sides.w.score - previous.sides.w.score;
      const black = current.sides.b.score - previous.sides.b.score;
      const pawnLevers = current.symmetric.pawnPairs - previous.symmetric.pawnPairs;
      const mutualPieces = current.symmetric.mutualPieceContacts - previous.symmetric.mutualPieceContacts;
      const label = total >= TENSION_CONFIG.delta.build ? 'buduje napięcie' : total <= -TENSION_CONFIG.delta.build ? 'rozładowuje napięcie' : 'utrzymuje napięcie';
      delta = {
        available: true, total, white, black,
        rawTotal: round(current.total.raw - previous.total.raw), rawWhite: round(current.sides.w.raw - previous.sides.w.raw), rawBlack: round(current.sides.b.raw - previous.sides.b.raw),
        pawnLevers, mutualPieces, pawnPairs: pawnLevers, mutualPieceContacts: mutualPieces, label, previousFen: previous.fen,
      };
    } catch {
      delta = emptyDelta();
    }
  }
  return { ...current, previousFen: previousFen || null, delta };
}

export const computeTensionStats = calculateTensionStats;
