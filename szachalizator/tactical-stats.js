import { Chess } from './vendor/chess.js';

export const TACTICAL_METRICS = ['check1', 'hanging', 'attackers', 'discovered', 'forks', 'pinned'];
export const TACTICAL_METRIC_LABELS = {
  check1: 'Szach w 1 ruchu',
  hanging: 'Niedostatecznie broniona figura',
  attackers: 'Figury grożące zbiciem',
  discovered: 'Szach z odsłony',
  forks: 'Widełki',
  pinned: 'Związania i przeciążenia obrońców',
};

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const POLISH_PIECES = { p: 'P', n: 'S', b: 'G', r: 'W', q: 'H', k: 'K' };
const SAN_PIECES = { n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };
const SLIDERS = new Set(['b', 'r', 'q']);
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRECTIONS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const ROOK_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUEEN_DIRECTIONS = [...BISHOP_DIRECTIONS, ...ROOK_DIRECTIONS];

const other = (color) => color === 'w' ? 'b' : 'w';
const fileOf = (square) => square % 8;
const rankOf = (square) => Math.floor(square / 8);
const squareName = (square) => `${'abcdefgh'[fileOf(square)]}${rankOf(square) + 1}`;
const squareIndex = (name) => ('abcdefgh'.indexOf(name[0])) + (Number(name[1]) - 1) * 8;
const inside = (file, rank) => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const valueOf = (piece) => VALUES[piece?.type] || 0;
const pieceText = (piece, square) => `${POLISH_PIECES[piece.type]}${squareName(square)}`;
const sign = (number) => Math.sign(number);
const collinear = (a, b, c) => {
  const abFile = fileOf(b) - fileOf(a);
  const abRank = rankOf(b) - rankOf(a);
  const acFile = fileOf(c) - fileOf(a);
  const acRank = rankOf(c) - rankOf(a);
  return abFile * acRank === abRank * acFile && (abFile !== 0 || abRank !== 0) && (acFile !== 0 || acRank !== 0);
};
const between = (a, b) => {
  const df = sign(fileOf(b) - fileOf(a));
  const dr = sign(rankOf(b) - rankOf(a));
  if ((df !== 0 && dr !== 0 && Math.abs(fileOf(b) - fileOf(a)) !== Math.abs(rankOf(b) - rankOf(a))) ||
      (df === 0 && dr === 0)) return [];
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
  const chess = new Chess(fen);
  const normalized = chess.fen({ forceEnpassantSquare: true });
  const tokens = normalized.split(' ');
  const board = Array(64).fill(null);
  let rank = 7;
  let file = 0;
  for (const char of tokens[0]) {
    if (char === '/') {
      rank -= 1;
      file = 0;
    } else if (/\d/.test(char)) {
      file += Number(char);
    } else {
      board[rank * 8 + file] = { color: char === char.toUpperCase() ? 'w' : 'b', type: char.toLowerCase() };
      file += 1;
    }
  }
  return {
    board,
    turn: tokens[1],
    castling: tokens[2],
    ep: tokens[3] === '-' ? null : squareIndex(tokens[3]),
    fen: normalized,
  };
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
    const steps = piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS;
    for (const [df, dr] of steps) addStep(df, dr);
    return result;
  }
  const directions = piece.type === 'b' ? BISHOP_DIRECTIONS
    : piece.type === 'r' ? ROOK_DIRECTIONS
      : piece.type === 'q' ? QUEEN_DIRECTIONS : KING_STEPS;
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
  const diagonal = df !== 0 && dr !== 0 && Math.abs(df) === Math.abs(dr);
  const straight = (df === 0) !== (dr === 0);
  if ((piece.type === 'b' && !diagonal) || (piece.type === 'r' && !straight) ||
      (piece.type === 'q' && !diagonal && !straight) || (!diagonal && !straight)) return false;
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
        const diagonal = df !== 0 && dr !== 0;
        const straight = df === 0 || dr === 0;
        const matches = piece.color !== color && ((piece.type === 'q') ||
          (piece.type === 'b' && diagonal) || (piece.type === 'r' && straight));
        if (matches) return { king, slider: square, df, dr };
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
    board, ep, attacks: Array(64), filteredAttacks: Array(64), pins: Array(64),
    attackerCache: new Map(), vulnerabilityCache: new Map(),
    kings: { w: kingSquare(board, 'w'), b: kingSquare(board, 'b') },
  };
}

function rawAttacksCached(info, from) {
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

function attacksFor(info, from, respectPins = true) {
  if (respectPins && info.filteredAttacks[from]) return info.filteredAttacks[from];
  const raw = rawAttacksCached(info, from);
  if (!respectPins) return raw;
  const piece = info.board[from];
  const pin = piece ? pinCached(info, from) : null;
  let result = raw;
  if (pin) result = SLIDERS.has(piece.type)
    ? raw.filter((target) => target !== pin.king && collinear(pin.king, from, target))
    : [];
  info.filteredAttacks[from] = result;
  return result;
}

function attackersTo(info, color, target, { respectPins = true, exclude = -1 } = {}) {
  const cached = respectPins && exclude === -1 ? info.attackerCache.get(`${color}:${target}`) : null;
  if (cached) return cached;
  const result = [];
  for (let from = 0; from < 64; from += 1) {
    if (from === exclude || info.board[from]?.color !== color) continue;
    if (attacksFor(info, from, respectPins).includes(target)) result.push(from);
  }
  if (respectPins && exclude === -1) info.attackerCache.set(`${color}:${target}`, result);
  return result;
}

function vulnerability(info, targetColor, target) {
  const cacheKey = `${targetColor}:${target}`;
  if (info.vulnerabilityCache.has(cacheKey)) return info.vulnerabilityCache.get(cacheKey);
  const piece = info.board[target];
  const attackers = attackersTo(info, other(targetColor), target);
  const defenders = attackersTo(info, targetColor, target);
  const weaker = attackers.filter((from) => valueOf(info.board[from]) < valueOf(piece));
  const hanging = defenders.length === 0 && attackers.length > 0;
  const underdefended = defenders.length >= 1 && attackers.length > defenders.length;
  const result = {
    piece,
    attackers,
    defenders,
    weaker,
    hanging,
    underdefended,
    vulnerable: hanging || underdefended || weaker.length > 0,
  };
  info.vulnerabilityCache.set(cacheKey, result);
  return result;
}

function isVulnerable(item) {
  return item.vulnerable;
}

function addPawnMove(moves, color, from, to, captured, ep = false) {
  const promotionRank = color === 'w' ? 7 : 0;
  if (rankOf(to) === promotionRank) {
    for (const promotion of ['q', 'r', 'b', 'n']) {
      moves.push({ color, from, to, piece: 'p', captured, promotion, ep });
    }
  } else moves.push({ color, from, to, piece: 'p', captured, ep });
}

function generatePseudoMoves(board, color, { ep = null, castling = '-' } = {}) {
  const moves = [];
  const direction = color === 'w' ? 8 : -8;
  const startRank = color === 'w' ? 1 : 6;
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (piece?.color !== color) continue;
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
          if (board[capturedPawn]?.color !== color && board[capturedPawn]?.type === 'p') {
            addPawnMove(moves, color, from, to, 'p', true);
          }
        }
      }
      continue;
    }
    if (piece.type === 'n' || piece.type === 'k') {
      const steps = piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS;
      for (const [df, dr] of steps) {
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
    const directions = piece.type === 'b' ? BISHOP_DIRECTIONS
      : piece.type === 'r' ? ROOK_DIRECTIONS : QUEEN_DIRECTIONS;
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
  if (pieceCastlingAllowed(board, color, castling, 'K')) {
    const from = color === 'w' ? 4 : 60;
    moves.push({ color, from, to: from + 2, piece: 'k', captured: null, castle: 'K' });
  }
  if (pieceCastlingAllowed(board, color, castling, 'Q')) {
    const from = color === 'w' ? 4 : 60;
    moves.push({ color, from, to: from - 2, piece: 'k', captured: null, castle: 'Q' });
  }
  return moves;
}

function pieceCastlingAllowed(board, color, castling, side) {
  const home = color === 'w' ? 0 : 7;
  const kingFrom = home * 8 + 4;
  const kingSide = side === 'K';
  const right = color === 'w' ? (kingSide ? 'K' : 'Q') : (kingSide ? 'k' : 'q');
  const rookFrom = home * 8 + (kingSide ? 7 : 0);
  if (!castling.includes(right) || board[kingFrom]?.type !== 'k' || board[kingFrom]?.color !== color ||
      board[rookFrom]?.type !== 'r' || board[rookFrom]?.color !== color) return false;
  const betweenSquares = kingSide ? [kingFrom + 1, kingFrom + 2] : [kingFrom - 1, kingFrom - 2, kingFrom - 3];
  if (betweenSquares.some((square) => board[square])) return false;
  const opponent = other(color);
  if (attackedRaw(board, kingFrom, opponent)) return false;
  const transit = kingSide ? kingFrom + 1 : kingFrom - 1;
  const destination = kingSide ? kingFrom + 2 : kingFrom - 2;
  return !attackedRaw(board, transit, opponent) && !attackedRaw(board, destination, opponent);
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

function nextState(state, move) {
  let castling = state.castling;
  const remove = (rights) => {
    for (const right of rights) castling = castling.replace(right, '');
    if (!castling) castling = '-';
  };
  const piece = state.board[move.from];
  if (piece?.type === 'k') remove(piece.color === 'w' ? 'KQ' : 'kq');
  if (piece?.type === 'r') {
    if (move.from === 0) remove('Q');
    if (move.from === 7) remove('K');
    if (move.from === 56) remove('q');
    if (move.from === 63) remove('k');
  }
  if (move.captured === 'r') {
    if (move.to === 0) remove('Q');
    if (move.to === 7) remove('K');
    if (move.to === 56) remove('q');
    if (move.to === 63) remove('k');
  }
  const ep = piece?.type === 'p' && Math.abs(move.to - move.from) === 16 ? (move.from + move.to) / 2 : null;
  return { board: state.board, castling, ep };
}

function generateLegalMoves(board, color, state) {
  const pseudo = generatePseudoMoves(board, color, state);
  const legal = [];
  for (const move of pseudo) {
    const after = applyMove(board, move);
    const ownKing = kingSquare(after, color);
    if (!attackedRaw(after, ownKing, other(color))) legal.push(move);
  }
  return legal;
}

function sanForMove(board, color, move, legalMoves, after, afterState, check) {
  const suffix = () => {
    if (!check) return '';
    const opponentKing = kingSquare(after, other(color));
    const mate = attackedRaw(after, opponentKing, color) && generateLegalMoves(after, other(color), afterState).length === 0;
    return mate ? '#' : '+';
  };
  if (move.castle) return `${move.castle === 'K' ? 'O-O' : 'O-O-O'}${suffix()}`;
  const piece = board[move.from];
  const capture = Boolean(move.captured || move.ep);
  let disambiguation = '';
  if (piece.type !== 'p') {
    const alternatives = legalMoves.filter((candidate) => candidate.from !== move.from &&
      candidate.to === move.to && candidate.piece === piece.type);
    if (alternatives.length) {
      const sameFile = alternatives.some((candidate) => fileOf(candidate.from) === fileOf(move.from));
      const sameRank = alternatives.some((candidate) => rankOf(candidate.from) === rankOf(move.from));
      if (!sameFile) disambiguation = 'abcdefgh'[fileOf(move.from)];
      else if (!sameRank) disambiguation = String(rankOf(move.from) + 1);
      else disambiguation = squareName(move.from);
    }
  } else if (capture) disambiguation = 'abcdefgh'[fileOf(move.from)];
  const destination = squareName(move.to);
  const promotion = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  return `${SAN_PIECES[piece.type] || ''}${disambiguation}${capture ? 'x' : ''}${destination}${promotion}${suffix()}`;
}

function emptyMetric(value = 0, details = [], extra = {}) {
  return { value, bool: value > 0, details, ...extra };
}

function checkSafety(info, side, checker) {
  const piece = info.board[checker];
  const attackers = attackersTo(info, other(side), checker);
  const defenders = attackersTo(info, side, checker);
  const profitable = attackers.some((from) => valueOf(info.board[from]) < valueOf(piece)) ||
    (defenders.length === 0 && attackers.length > 0);
  return { checker, attackers, defenders, profitable, safe: !profitable };
}

function discoveryPatterns(info, side, legalMoves) {
  const opponentKing = kingSquare(info.board, other(side));
  const patterns = [];
  for (let slider = 0; slider < 64; slider += 1) {
    const piece = info.board[slider];
    if (piece?.color !== side || !SLIDERS.has(piece.type) || opponentKing < 0) continue;
    const df = sign(fileOf(opponentKing) - fileOf(slider));
    const dr = sign(rankOf(opponentKing) - rankOf(slider));
    const diagonal = df !== 0 && dr !== 0 && Math.abs(fileOf(opponentKing) - fileOf(slider)) === Math.abs(rankOf(opponentKing) - rankOf(slider));
    const straight = df === 0 || dr === 0;
    if ((!diagonal && !straight) || (piece.type === 'b' && !diagonal) || (piece.type === 'r' && !straight)) continue;
    const line = between(slider, opponentKing);
    const blockers = line.filter((square) => info.board[square]);
    if (blockers.length !== 1 || info.board[blockers[0]]?.color !== side) continue;
    const blocker = blockers[0];
    const moves = legalMoves.filter((move) => move.from === blocker && !collinear(slider, opponentKing, move.to));
    if (moves.length) patterns.push({ slider, blocker, moves });
  }
  return patterns;
}

function analyzeSide(position, side, info, legalMoves, onMove, mode) {
  const opponent = other(side);
  const ownKing = kingSquare(position.board, side);
  const opponentKing = kingSquare(position.board, opponent);
  const ownInCheck = attackedRaw(position.board, ownKing, opponent);
  const opponentInCheck = attackedRaw(position.board, opponentKing, side);
  const state = { board: position.board, ep: onMove ? position.ep : null, castling: position.castling };
  const patterns = discoveryPatterns(info, side, legalMoves);
  const checkDetails = [];
  const forkDetails = [];
  const riskyForkDetails = [];
  const discoveredDetails = patterns.map((pattern) => ({ ...pattern, examples: [], doubleCheck: false }));

  for (const move of legalMoves) {
    const after = applyMove(position.board, move);
    const afterState = nextState(state, move);
    const nowCheck = attackedRaw(after, opponentKing, side);
    const newCheck = nowCheck && !opponentInCheck;
    const movedAttacks = rawAttacks(after, move.to);
    const attackedPieces = movedAttacks.filter((target) => after[target]?.color === opponent && after[target].type !== 'k');
    const kingTarget = newCheck && movedAttacks.includes(opponentKing);
    const forkCandidate = attackedPieces.length >= 2 || (kingTarget && attackedPieces.length >= 1);
    const needsInfo = newCheck || forkCandidate;
    const afterInfo = needsInfo ? makeInfo(after, afterState.ep) : null;
    let san = null;
    const getSan = () => {
      if (!san) san = sanForMove(position.board, side, move, legalMoves, after, afterState, newCheck);
      return san;
    };

    if (newCheck) {
      const checkers = [];
      for (let from = 0; from < 64; from += 1) {
        if (after[from]?.color === side && rawAttacksCached(afterInfo, from).includes(opponentKing)) checkers.push(from);
      }
      const safety = checkers.map((checker) => checkSafety(afterInfo, side, checker));
      const safe = safety.every((item) => item.safe);
      const mate = generateLegalMoves(after, opponent, afterState).length === 0;
      const checkerText = safety.map((item) => `${squareName(item.checker)} (${item.safe ? 'bezpieczny' : 'do zbicia'})`).join(', ');
      checkDetails.push({
        san: getSan(), from: move.from, to: move.to, checkingSquares: checkers,
        safe, mate, safeCount: safety.filter((item) => item.safe).length,
        text: `${getSan()} — ${checkerText}${mate ? ' (mat)' : ''}`,
        squares: [move.from, move.to, ...checkers], arrows: [{ start: squareName(move.from), end: squareName(move.to) }],
      });
    }

    if (forkCandidate && afterInfo) {
      const movedPiece = after[move.to];
      const targets = attackedPieces.filter((target) => attacksFor(afterInfo, move.to).includes(target));
      if (kingTarget && attacksFor(afterInfo, move.to).includes(opponentKing)) targets.push(opponentKing);
      const valuable = [];
      for (const target of targets) {
        if (target === opponentKing) {
          valuable.push(target);
          continue;
        }
        const item = vulnerability(afterInfo, opponent, target);
        if (isVulnerable(item) || valueOf(after[target]) > valueOf(movedPiece)) valuable.push(target);
      }
      if (valuable.length >= 2) {
        const landingAttackers = attackersTo(afterInfo, opponent, move.to);
        const landingDefenders = attackersTo(afterInfo, side, move.to);
        const risky = landingAttackers.some((from) => valueOf(after[from]) < valueOf(movedPiece)) ||
          (landingAttackers.length > 0 && landingDefenders.length === 0);
        const detail = {
          san: getSan(), from: move.from, to: move.to, targets: valuable, risky,
          text: `${getSan()} → ${valuable.map(squareName).join(', ')}${risky ? ' (ryzykowne)' : ''}`,
          squares: [move.from, move.to, ...valuable], arrows: [{ start: squareName(move.from), end: squareName(move.to) }],
        };
        (risky ? riskyForkDetails : forkDetails).push(detail);
      }
    }

    const pattern = discoveredDetails.find((item) => item.blocker === move.from &&
      !collinear(item.slider, opponentKing, move.to));
    if (pattern && newCheck) {
      const checkers = [];
      for (let from = 0; from < 64; from += 1) {
        if (after[from]?.color === side && rawAttacksCached(afterInfo, from).includes(opponentKing)) checkers.push(from);
      }
      pattern.examples.push({ san: getSan(), from: move.from, to: move.to, doubleCheck: checkers.length >= 2 });
      pattern.doubleCheck ||= checkers.length >= 2;
    }
  }

  const hangingDetails = [];
  const hangingTargetSet = new Set();
  const vulnerableTargetSet = new Set();
  const weakerDetails = [];
  for (let target = 0; target < 64; target += 1) {
    const piece = position.board[target];
    if (piece?.color !== opponent || piece.type === 'k') continue;
    const item = vulnerability(info, opponent, target);
    if (item.hanging || item.underdefended) {
      const status = item.hanging ? 'wisząca' : 'niedostatecznie broniona';
      if (item.hanging) hangingTargetSet.add(target);
      vulnerableTargetSet.add(target);
      hangingDetails.push({
        square: target, piece: piece.type, status, attackers: item.attackers, defenders: item.defenders,
        text: `${pieceText(piece, target)} — ${status}; atakuje: ${item.attackers.map(squareName).join(', ') || 'brak'}; broni: ${item.defenders.map(squareName).join(', ') || 'brak'}`,
        squares: [target],
      });
      if (item.weaker.length) {
        weakerDetails.push({
          square: target, piece: piece.type, attackers: item.weaker, defenders: item.defenders,
          text: `${pieceText(piece, target)} — dodatkowo atak słabszą figurą: ${item.weaker.map((from) => pieceText(position.board[from], from)).join(', ')}`,
          squares: [target, ...item.weaker],
        });
      }
    } else if (item.weaker.length) {
      vulnerableTargetSet.add(target);
      weakerDetails.push({
        square: target, piece: piece.type, attackers: item.weaker, defenders: item.defenders,
        text: `${pieceText(piece, target)} — atak słabszą figurą: ${item.weaker.map((from) => pieceText(position.board[from], from)).join(', ')}`,
        squares: [target, ...item.weaker],
      });
    }
  }

  const attackerDetails = [];
  const attackedTargets = new Set();
  for (let from = 0; from < 64; from += 1) {
    const piece = position.board[from];
    if (piece?.color !== side || piece.type === 'k') continue;
    const targets = [];
    for (let target = 0; target < 64; target += 1) {
      const targetPiece = position.board[target];
      if (targetPiece?.color === opponent && targetPiece.type !== 'k' && attacksFor(info, from).includes(target)) {
        targets.push(target);
        attackedTargets.add(target);
      }
    }
    if (targets.length) {
      attackerDetails.push({
        from, targets, targetCount: targets.length,
        hangingTargets: targets.filter((target) => hangingTargetSet.has(target)),
        capturableTargets: targets,
        vulnerableTargets: targets.filter((target) => vulnerableTargetSet.has(target)),
        text: `${pieceText(piece, from)} → ${targets.map((target) => `${squareName(target)} (do zbicia)`).join(', ')}`,
        squares: [from, ...targets], arrows: targets.map((target) => ({ start: squareName(from), end: squareName(target) })),
      });
    }
  }

  const pinned = new Map();
  const addPinned = (square, reason, geometric = false) => {
    if (!pinned.has(square)) pinned.set(square, { square, piece: position.board[square].type, reasons: [], targets: [], geometric: false });
    const item = pinned.get(square);
    if (!item.reasons.includes(reason)) item.reasons.push(reason);
    if (geometric) item.geometric = true;
  };
  for (let from = 0; from < 64; from += 1) {
    const piece = position.board[from];
    if (piece?.color === side && piece.type !== 'k' && pinCached(info, from)) addPinned(from, 'związana', true);
  }
  for (let defender = 0; defender < 64; defender += 1) {
    const piece = position.board[defender];
    if (piece?.color !== side || piece.type === 'k') continue;
    const defended = [];
    for (let target = 0; target < 64; target += 1) {
      const targetPiece = position.board[target];
      if (targetPiece?.color !== side || targetPiece.type === 'k' || target === defender) continue;
      if (!attacksFor(info, defender).includes(target)) continue;
      const before = vulnerability(info, side, target);
      if (before.attackers.length > 0) defended.push(target);
    }
    if (!defended.length) continue;
    const withoutBoard = position.board.slice();
    withoutBoard[defender] = null;
    const withoutInfo = makeInfo(withoutBoard, state.ep);
    const criticalTargets = [];
    for (const target of defended) {
      const before = vulnerability(info, side, target);
      const after = vulnerability(withoutInfo, side, target);
      const beforeWeakerThreat = before.weaker.length > 0 && before.defenders.length <= before.attackers.length;
      const afterWeakerThreat = after.weaker.length > 0 && after.defenders.length <= after.attackers.length;
      const weakerAfterLoss = !beforeWeakerThreat && afterWeakerThreat && after.defenders.length < before.defenders.length;
      if (isVulnerable(after) || weakerAfterLoss) criticalTargets.push(target);
    }
    if (criticalTargets.length) {
      const reason = criticalTargets.length >= 2
        ? `przeciążona: broni ${criticalTargets.map(squareName).join(' i ')}`
        : `broni ${squareName(criticalTargets[0])}`;
      addPinned(defender, reason);
      pinned.get(defender).targets.push(...criticalTargets);
    }
  }
  const pinnedDetails = [...pinned.values()].map((item) => ({
    ...item,
    text: `${pieceText(position.board[item.square], item.square)} — ${item.reasons.join('; ')}`,
    squares: [item.square, ...item.targets],
  }));

  const discovered = discoveredDetails.filter((item) => item.examples.length).map((item) => ({
    slider: item.slider, blocker: item.blocker, examples: item.examples, doubleCheck: item.doubleCheck,
    text: `${pieceText(position.board[item.slider], item.slider)} / ${pieceText(position.board[item.blocker], item.blocker)} — ${item.examples.map((example) => example.san).join(', ')}${item.doubleCheck ? ' (szach podwójny)' : ''}`,
    squares: [item.slider, item.blocker, ...item.examples.flatMap((example) => [example.from, example.to])],
    arrows: item.examples.map((example) => ({ start: squareName(example.from), end: squareName(example.to) })),
  }));

  const metrics = {
    check1: emptyMetric(checkDetails.length, checkDetails, {
      safeCount: checkDetails.filter((item) => item.safe).length,
      riskyCount: checkDetails.filter((item) => !item.safe).length,
      mateCount: checkDetails.filter((item) => item.mate).length,
    }),
    hanging: emptyMetric(new Set([...hangingDetails, ...weakerDetails].map((item) => item.square)).size, hangingDetails, {
      weakerDetails,
      hangingOnlyCount: hangingDetails.length,
      weakerCount: weakerDetails.length,
    }),
    attackers: emptyMetric(attackerDetails.length, attackerDetails, {
      targetCount: attackedTargets.size,
      capturableCount: attackedTargets.size,
      capturableTargets: [...attackedTargets],
      vulnerableCount: vulnerableTargetSet.size,
      vulnerableTargets: [...vulnerableTargetSet],
      hangingCount: hangingTargetSet.size,
      hangingTargets: [...hangingTargetSet],
    }),
    discovered: emptyMetric(discovered.length, discovered),
    forks: emptyMetric(forkDetails.length, forkDetails, { riskyDetails: riskyForkDetails }),
    pinned: emptyMetric(pinnedDetails.length, pinnedDetails, {
      geometricPinnedSquares: pinnedDetails.filter((item) => item.geometric).map((item) => item.square),
      overloadedSquares: pinnedDetails.filter((item) => !item.geometric).map((item) => item.square),
    }),
  };
  return {
    color: side,
    name: side === 'w' ? 'Białe' : 'Czarne',
    onMove,
    potential: !onMove,
    mode,
    inCheck: ownInCheck,
    ep: state.ep,
    metrics,
    ...metrics,
  };
}

export function calculateTacticalStats(fen) {
  const position = parsePosition(fen);
  const info = makeInfo(position.board, position.ep);
  const turnInCheck = attackedRaw(position.board, kingSquare(position.board, position.turn), other(position.turn));
  const sides = {};
  for (const side of ['w', 'b']) {
    const onMove = side === position.turn;
    const mode = onMove || !turnInCheck ? 'legal' : 'pseudo';
    const state = { board: position.board, ep: onMove ? position.ep : null, castling: position.castling };
    const legalMoves = generateLegalMoves(position.board, side, state);
    sides[side] = analyzeSide(position, side, info, legalMoves, onMove, mode);
  }
  return { fen: position.fen, turn: position.turn, turnInCheck, sides, white: sides.w, black: sides.b };
}

export const computeTacticalStats = calculateTacticalStats;
