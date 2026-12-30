import { Chess, validateFen } from './vendor/chess.js';
import { calculateTacticalStats } from './tactical-stats.js';
import { calculateTensionStats, TENSION_CONFIG } from './tension-stats.js';

// [I.etap wym.5] categoryScale: typowa maksymalna "znacząca" różnica w surowych
// punktach danej kategorii. Przed agregacją różnica białe-czarne jest normalizowana
// do [-1,1] przez clamp(diff/scale, -1, 1).
// [II.etap wym.1] MATERIAŁ JEST WYODRĘBNIONY od sumy pozycyjnej:
//   white_score = clamp(matComponent * materialInfluence + posComponent * positionalInfluence)
//   matComponent = d / (|d| + saturationK)   (nieliniowa saturacja: K=4;
//  1 pion = 0.20, lekka figura = 0.43, wieża = 0.56, hetman = 0.69 —
//   przewaga materialna nigdy nie znika, ale nasycenie pozwala dominacji
//   pozycyjnej ją skompensować).
// Wszystkie wielkości to ogólne własności fizyczne kategorii, NIE dopasowanie do
// pojedynczej pozycji testowej.
// Uwaga: zamrożone są tablice wewnętrzne; sam obiekt pozostaje otwarty, żeby
// wywołujący mógł przełączyć np. activityModel do analiz porównawczych.
export const HEURISTIC_CONFIG = {
  values: TENSION_CONFIG.values,
  scoreScale: 200, // pole zachowane dla zgodności; agregacja używa modelu material+position
  detailsLimit: 4,
  weights: Object.freeze({
    opening: Object.freeze({ material: 20, piece_activity: 15, king_safety: 15, pawn_structure: 12, initiative: 12, piece_coordination: 8, center_and_space: 7, weak_squares: 6, endgame_potential: 5 }),
    middlegame: Object.freeze({ material: 18, piece_activity: 17, king_safety: 17, pawn_structure: 12, initiative: 14, piece_coordination: 8, center_and_space: 7, weak_squares: 5, endgame_potential: 2 }),
    endgame: Object.freeze({ material: 22, piece_activity: 12, king_safety: 8, pawn_structure: 18, initiative: 8, piece_coordination: 5, center_and_space: 5, weak_squares: 4, endgame_potential: 18 }),
  }),
  enabled: Object.freeze({ material: true, piece_activity: true, king_safety: true, pawn_structure: true, center_and_space: true, initiative: true, piece_coordination: true, weak_squares: true, endgame_potential: true }),
  categoryScale: Object.freeze({ material: 4, piece_activity: 1.6, king_safety: 3, pawn_structure: 2, center_and_space: 2, initiative: 2, piece_coordination: 2, weak_squares: 1.5, endgame_potential: 2 }),
  // [II.etap wym.1] model materiału: saturacja + wpływy dwóch składowych wyniku.
  materialModel: Object.freeze({ saturationK: 4, materialInfluence: 0.6, positionalInfluence: 0.4 }),
  // [II.etap wym.5] płynne mieszanie faz (gęstość materiału niebędącego pionami,
  // 62 = pełny zestaw obu stron). Faza NIE zależy skokowo od progu.
  phaseBlend: Object.freeze({ endgameOnset: 0.42, endgameFull: 0.15, openingOnset: 0.78, endgameLabel: 0.45, plyFade: 30 }),
  // [II.etap wym.2] model agregacji aktywności: 'weighted' (średnia ważona wartością
  // figury — wybrany), 'sum' (suma surowa), 'logsum' (suma z logarytmicznym
  // ograniczeniem kolejnych figur). Porównanie w testach kalibracyjnych.
  activityModel: 'weighted',
};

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
const fileLetter = (file) => 'abcdefgh'[file];
const squareIndex = (name) => {
  const file = 'abcdefgh'.indexOf(name?.[0]);
  const rank = Number(name?.[1]);
  return file < 0 || rank < 1 || rank > 8 ? -1 : file + (rank - 1) * 8;
};
const inside = (file, rank) => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const valueOf = (piece) => VALUES[piece?.type] || 0;
const pieceText = (piece, square) => `${POLISH[piece.type]}${squareName(square)}`;
const sideLabel = (side) => side === 'w' ? 'Białe' : 'Czarne';
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value) => {
  const result = Math.round(value * 100) / 100;
  return result === 0 ? 0 : result;
};
const LEVEL_LABELS = { slight: 'lekka', moderate: 'umiarkowana', strong: 'wyraźna', decisive: 'decydująca' };
// Wagi atakującego/broniącego w strefie króla [I.etap wym.2]: figura lekka znaczy mniej niż ciężka.
const ZONE_ATTACK_WEIGHT = { p: 0.3, n: 0.6, b: 0.6, r: 0.9, q: 1.5 };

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

// [II.etap wym.5] PŁYNNE mieszanie faz zamiast progów. Gęstość = materiał niebędący
// pionami / 62. Cechy:
//  • mało figur = ciężar wag końcowych rośnie płynnie, bez skoku przy progu;
//  • rzadka pozycja z hetmanami nadal ma wagę środkową (król nie jest bezpieczny);
//  • aktywny król w centrum i brak wież przesuwają mix w stronę końcówki;
//  • ply (numer ruchu) jest tylko KONTEKSTEM: płynnie tłumi składnik debiutowy,
//    nigdy go nie wyznacza. Przy ply=0 faza wynika wyłącznie z pozycji.
function phaseMix(ctx) {
  if (ctx.__phaseMix) return ctx.__phaseMix;
  const density = clamp(nonPawnMaterial(ctx) / 62, 0, 1);
  const pb = HEURISTIC_CONFIG.phaseBlend;
  let endgameT = clamp((pb.endgameOnset - density) / (pb.endgameOnset - pb.endgameFull), 0, 1);
  let openingT = clamp((density - pb.openingOnset) / (1 - pb.openingOnset), 0, 1);
  for (const color of ['w', 'b']) {
    const king = kingSquare(ctx.board, color);
    if (king >= 0 && fileOf(king) >= 2 && fileOf(king) <= 5 && rankOf(king) >= 2 && rankOf(king) <= 5) {
      endgameT = clamp(endgameT + 0.08, 0, 1);
    }
  }
  const rooks = pieces(ctx, 'w', ['r']).length + pieces(ctx, 'b', ['r']).length;
  if (rooks <= 1) endgameT = clamp(endgameT + 0.12, 0, 1);
  if (ctx.ply > 10) openingT *= clamp(1 - (ctx.ply - 10) / pb.plyFade, 0.25, 1);
  const midT = Math.max(0, 1 - openingT - endgameT);
  const total = openingT + midT + endgameT || 1;
  const mix = { density: round(density), opening: round(openingT / total), middlegame: round(midT / total), endgame: round(endgameT / total) };
  mix.label = endgameT >= pb.endgameLabel ? 'endgame'
    : mix.opening >= mix.middlegame && mix.opening >= mix.endgame ? 'opening' : 'middlegame';
  ctx.__phaseMix = mix;
  return mix;
}

// [II.etap wym.5] wektor wag = wypukła kombinacja trzech zamrożonych tabel fazowych.
function blendedWeights(ctx) {
  if (ctx.__weights) return ctx.__weights;
  const mix = ctx.__phaseMix;
  const out = {};
  for (const name of Object.keys(HEURISTIC_CONFIG.weights.middlegame)) {
    out[name] = mix.opening * HEURISTIC_CONFIG.weights.opening[name]
      + mix.middlegame * HEURISTIC_CONFIG.weights.middlegame[name]
      + mix.endgame * HEURISTIC_CONFIG.weights.endgame[name];
  }
  ctx.__weights = out;
  return out;
}

// [I.etap BUG FIX] Prawdziwe uwiązania geometryczne (król–figura–slider). Figury
// PRZECIĄŻONE nie są tu traktowane jako związane.
function pinMap(ctx) {
  if (ctx.__pins) return ctx.__pins;
  const pins = new Map();
  for (const color of ['w', 'b']) {
    const king = kingSquare(ctx.board, color);
    if (king < 0) continue;
    for (const [df, dr] of KING_STEPS) {
      let f = fileOf(king) + df;
      let r = rankOf(king) + dr;
      let first = -1;
      while (inside(f, r)) {
        const square = r * 8 + f;
        const piece = ctx.board[square];
        if (piece) {
          if (first < 0) {
            if (piece.color === color && piece.type !== 'k') first = square;
            else break;
          } else {
            if (piece.color !== color) {
              const diagonal = df !== 0 && dr !== 0;
              const straight = df === 0 || dr === 0;
              if (piece.type === 'q' || (piece.type === 'b' && diagonal) || (piece.type === 'r' && straight)) {
                pins.set(first, { king, df, dr });
              }
            }
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  ctx.__pins = pins;
  return pins;
}

function attacks(ctx, from) {
  const piece = ctx.board[from];
  if (!piece) return [];
  const raw = rawAttacks(ctx.board, from);
  const pin = pinMap(ctx).get(from);
  if (!pin) return raw;
  if (!['b', 'r', 'q'].includes(piece.type)) return [];
  return raw.filter((target) => {
    const df = fileOf(target) - fileOf(from);
    const dr = rankOf(target) - rankOf(from);
    if (pin.df === 0) return df === 0;
    if (pin.dr === 0) return dr === 0;
    return Math.abs(df) === Math.abs(dr);
  });
}

// Mapa pól atakowanych przez stronę (z uwzględnieniem wiązań). Uint8Array dla szybkości.
function attackMap(ctx, color) {
  if (ctx[`__amap_${color}`]) return ctx[`__amap_${color}`];
  const map = new Uint8Array(64);
  for (const { square } of pieces(ctx, color)) {
    for (const target of attacks(ctx, square)) map[target] = 1;
  }
  ctx[`__amap_${color}`] = map;
  return map;
}

function attackersList(ctx, color, target, options = {}) {
  if (target < 0) return [];
  const key = `__att_${color}:${target}:${options.pawnsOnly ? 'p' : 'x'}`;
  if (!ctx[key]) {
    ctx[key] = pieces(ctx, color, options.pawnsOnly ? ['p'] : null)
      .filter((item) => attacks(ctx, item.square).includes(target))
      .map((item) => item.square);
  }
  return ctx[key];
}

function pawnAttackerSquares(ctx, color, square) {
  const dir = color === 'w' ? 1 : -1;
  const file = fileOf(square);
  const rank = rankOf(square);
  const result = [];
  for (const df of [-1, 1]) {
    const f = file + df;
    if (!inside(f, rank)) continue;
    if (ctx.board[(rank - dir) * 8 + f]?.type === 'p' && ctx.board[(rank - dir) * 8 + f].color === color) { result.push((rank - dir) * 8 + f); continue; }
    if (inside(f, rank - 2 * dir) && !ctx.board[(rank - dir) * 8 + f] &&
      ctx.board[(rank - 2 * dir) * 8 + f]?.type === 'p' && ctx.board[(rank - 2 * dir) * 8 + f].color === color) result.push((rank - 2 * dir) * 8 + f);
  }
  return result;
}

function pawnThreatsSquare(ctx, color, square) {
  const dir = color === 'w' ? 1 : -1;
  const file = fileOf(square);
  const rank = rankOf(square);
  const hits = { now: false, afterAdvance: false };
  for (const df of [-1, 1]) {
    const f = file + df;
    if (!inside(f, rank)) continue;
    const attackerNow = ctx.board[(rank - dir) * 8 + f];
    if (attackerNow?.type === 'p' && attackerNow.color === color) { hits.now = true; continue; }
    if (inside(f, rank - 2 * dir) && !ctx.board[(rank - dir) * 8 + f]) {
      const attackerLater = ctx.board[(rank - 2 * dir) * 8 + f];
      if (attackerLater?.type === 'p' && attackerLater.color === color) hits.afterAdvance = true;
    }
  }
  return hits;
}

function kingZone(ctx, color) {
  if (ctx[`__zone_${color}`]) return ctx[`__zone_${color}`];
  const king = kingSquare(ctx.board, color);
  const zone = new Set();
  if (king >= 0) {
    for (const [df, dr] of KING_STEPS) {
      const f = fileOf(king) + df;
      const r = rankOf(king) + dr;
      if (inside(f, r)) zone.add(r * 8 + f);
    }
  }
  ctx[`__zone_${color}`] = zone;
  return zone;
}

// [I.etap wym.7] Rejestr przypisań: pierwszy dział oceniający dane zjawisko dostaje
// pełną wagę; kolejne wzmianki o TYM SAMYM osłabieniu są ułamkowe.
function claim(ctx, key) {
  if (!ctx.__claims) ctx.__claims = new Set();
  if (ctx.__claims.has(key)) return false;
  ctx.__claims.add(key);
  return true;
}

const claimed = (ctx, key, full, reduced) => claim(ctx, key) ? full : reduced;

// ── Osiągalność pól [II.etap wym.3] ─────────────────────────────────────────
// Bez przeglądu wariantów, ale poprawnie geometrycznie (poprzednia wersja używała
// attacks(ctx, PUSTE pole) — zawsze [] — więc "dojazd manewrem" nigdy nie działał).
//
// Poziomy (półruchy RUCHAMI WŁASNYCH FIGUR, przy założeniu biernego wroga —
// statyczna aproksymacja, bez taktyki):
//   1 = figura atakuje pole już teraz (bezpośrednio),
//   2 = po jednym manewrze (2 ruchy do zajęcia),
//   3 = po dwóch manewrach,
//  -1 = praktycznie nieosiągalne (w zasięgu >3 ruchów albo droga zablokowana).
// BFS ląduje wyłącznie na polach WOLNYCH — własne i wrogie figury blokują trasy.
function knightReachMap(ctx, side) {
  const key = `__knreach_${side}`;
  if (ctx[key]) return ctx[key];
  const map = new Int8Array(64).fill(-1);
  let frontier = pieces(ctx, side, ['n']).map((item) => item.square);
  for (const square of frontier) map[square] = 0;
  let level = 0;
  while (frontier.length && level < 3) {
    level += 1;
    const next = [];
    for (const from of frontier) {
      const f0 = fileOf(from);
      const r0 = rankOf(from);
      for (const [df, dr] of KNIGHT_STEPS) {
        const f = f0 + df;
        const r = r0 + dr;
        if (!inside(f, r)) continue;
        const target = r * 8 + f;
        if (ctx.board[target] || map[target] >= 0) continue;
        map[target] = level;
        next.push(target);
      }
    }
    frontier = next;
  }
  ctx[key] = map;
  return map;
}

// Czy strona może REALNIE obsadzić pole figurą (skoczek po mapie osiągalności albo
// każda figura atakująca je bezpośrednio) bez oddawania jej w ciemno:
// safeEntry = pole nie atakowane pionem wroga oraz (nie atakowane figurą wroga
// ALBO bronione przez własną figurę).
function entryInfo(ctx, side, square) {
  const opp = other(side);
  const reach = knightReachMap(ctx, side)[square];
  const direct = attackMap(ctx, side)[square] === 1;
  const level = direct ? 1 : reach > 0 ? reach : reach === 0 ? 0 : -1;
  const attackedByPiece = attackedRaw(ctx.board, square, opp);
  const defended = attackedRaw(ctx.board, square, side);
  return { level, safe: !pawnThreatsSquare(ctx, opp, square).now && (!attackedByPiece || defended) };
}

// Osiągalność LINII (pliku) dla ciężkiej figury — do planów. Poziomy:
//   0 = ciężka figura już stoi na pliku, 1 = wchodzi natychmiast,
//   2 = wymaga uprzedniego ruchu własnego piona z pliku (przygotowanie),
//   3 = plik zablokowany własnym pionem + pion wroga do zbicia,
//  -1 = nieosiągalne (brak ciężkiej figury albo trasa trwale zablokowana).
function rookLineLevel(ctx, side, file) {
  const heavies = pieces(ctx, side, ['r', 'q']);
  if (!heavies.length) return -1;
  const ownPawns = pieces(ctx, side, ['p']).filter((item) => fileOf(item.square) === file);
  const oppPawns = pieces(ctx, other(side), ['p']).filter((item) => fileOf(item.square) === file);
  if (ownPawns.length) {
    const dir = side === 'w' ? 1 : -1;
    const canAdvance = ownPawns.every((pawn) => {
      const r = rankOf(pawn.square);
      return inside(file, r + dir) && !ctx.board[(r + dir) * 8 + file];
    });
    if (!canAdvance) return -1; // pion zablokowany — linii nie da się otworzyć figurą
    return oppPawns.length ? 3 : 2;
  }
  if (heavies.some((item) => fileOf(item.square) === file)) return 0;
  const reach = heavies.some((item) => attacks(ctx, item.square).some((target) => fileOf(target) === file && !ctx.board[target]));
  return reach ? 1 : -1;
}

function categoryResult(white, black, details) {
  return { white: round(white), black: round(black), details: details.slice(0, HEURISTIC_CONFIG.detailsLimit) };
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

// [I.etap wym.1,7,8 + II.etap wym.2] Aktywność figur: RZECZYWISTE atrybuty
// (atakowane figury z broniami, jakość pól, otwarcie linii, blokady, szturchanie
// pionem, przewaga ataku) PLUS [II.etap]:
//  • współpraca: figura broniona przez własną figurę +0.12 (trudniej ją wygnać);
//  • POTENCJAŁ poprawy: bezpieczne pola, z których figura zwiększyłaby zasięg
//    (pola wroga bez kontaktu) dają mały bonus rozwojowy;
//  • agregacja STRONY = średnia ważona wartością figury ('weighted'): jeden
//    zdominowany hetman porusza całą stronę, a strona z MNIEJSZĄ liczbą figur nie
//    jest karana za sam brak figur (model 'sum' karał, 'logsum' ignorował wartość).
function analyzePieceActivity(ctx) {
  const maps = { w: attackMap(ctx, 'w'), b: attackMap(ctx, 'b') };
  const scores = {};
  const details = { w: [], b: [] };
  for (const side of ['w', 'b']) {
    const opp = other(side);
    const zone = kingZone(ctx, opp);
    const items = pieces(ctx, side, ['n', 'b', 'r', 'q']);
    const rows = [];
    for (const { square, piece } of items) {
      const targets = attacks(ctx, square).filter((target) => ctx.board[target]?.color !== side);
      let score = 0;
      const parts = [];
      let attacksFigures = 0;
      for (const target of targets) {
        const targetPiece = ctx.board[target];
        if (!targetPiece) continue;
        attacksFigures += 1;
        const defenders = attackersList(ctx, opp, target).length;
        const full = defenders === 0
          ? 0.5 + Math.min(0.8, valueOf(targetPiece) * 0.08)
          : valueOf(targetPiece) >= valueOf(piece) ? 0.25 : 0.1;
        score += claimed(ctx, `target:${target}`, full, full * 0.3);
        parts.push(`${pieceText(targetPiece, target)}${defenders === 0 ? ' (niebroniona)' : ` (broniona x${defenders})`}`);
      }
      let quality = 0;
      let safeEmpty = 0;
      let centerFields = 0;
      let zoneFields = 0;
      let enemyHalfFields = 0;
      for (const target of targets) {
        if (ctx.board[target] || maps[opp][target]) continue;
        safeEmpty += 1;
        let q = 0.1;
        if (CENTER.has(target)) { q += 0.12; centerFields += 1; }
        const enemyHalf = side === 'w' ? rankOf(target) >= 4 : rankOf(target) <= 3;
        if (enemyHalf) { q += 0.08; enemyHalfFields += 1; }
        if (zone.has(target)) { q += 0.15; zoneFields += 1; }
        quality += q;
      }
      score += Math.min(quality, 3);
      // [II.etap] POTENCJAŁ POPRAWY: bezpieczne pola na połowie wroga bez figurek
      // wroga = gotowe przyczółki; figura, która ma dokąd iść, rośnie z tempem.
      if (enemyHalfFields >= 2) {
        score += Math.min(0.15, 0.04 * enemyHalfFields);
        parts.push(`potencjał marszu (${enemyHalfFields} bezpiecznych przyczółków)`);
      }
      if (['r', 'q'].includes(piece.type)) {
        const file = fileOf(square);
        const ownPawnCount = pieces(ctx, side, ['p']).filter((pawn) => fileOf(pawn.square) === file).length;
        const oppPawnCount = pieces(ctx, opp, ['p']).filter((pawn) => fileOf(pawn.square) === file).length;
        if (!ownPawnCount && !oppPawnCount) { score += 0.5; parts.push(`linia ${fileLetter(file)} otwarta`); }
        else if (!ownPawnCount && oppPawnCount) { score += 0.25; parts.push(`linia ${fileLetter(file)} półotwarta`); }
      }
      const pawnAttackers = attackersList(ctx, opp, square, { pawnsOnly: true });
      if (pawnAttackers.length) {
        score -= pawnAttackers.length * 0.6;
        parts.push(`szturchana przez pion ${pawnAttackers.map(squareName).join(',')}`);
      }
      const ownAttackers = attackersList(ctx, opp, square);
      const ownDefenders = attackersList(ctx, side, square).filter((from) => from !== square);
      const overrun = Math.max(0, ownAttackers.length - ownDefenders.length);
      if (overrun > 0) {
        score -= overrun * 0.35;
        parts.push(`przewaga ataku wroga ${ownAttackers.length}:${ownDefenders.length}`);
      }
      // [II.etap wym.2] współpraca: figura zabezpieczona przez inną własną figurę
      if (ownDefenders.length) {
        score += 0.12;
        parts.push(`wsparta przez ${ownDefenders.map(squareName).slice(0, 2).join(',')}`);
      }
      if (['b', 'r', 'q'].includes(piece.type)) {
        const blocked = rawAttacks(ctx.board, square).filter((target) => ctx.board[target]?.color === side).length;
        score -= Math.min(blocked, 3) * 0.15;
        if (blocked) parts.push(`blokada własna x${Math.min(blocked, 3)}`);
      }
      if (attacksFigures === 0 && safeEmpty === 0) score -= 1;
      rows.push({ square, piece, score, text: `${sideLabel(side)}: ${pieceText(piece, square)} — ${parts.length ? parts.join('; ') : 'brak kontaktu z wrogiem'}; bezpieczne pola ${safeEmpty} (centrum ${centerFields}, połowa wroga ${enemyHalfFields}, strefa królewska ${zoneFields}).` });
    }
    // [II.etap wym.2] porównywalne modele agregacji (kalibrowane testami):
    const model = HEURISTIC_CONFIG.activityModel;
    if (model === 'sum') {
      scores[side] = rows.reduce((sum, row) => sum + row.score, 0);
    } else if (model === 'logsum') {
      const sorted = rows.map((row) => row.score).sort((a, b) => b - a);
      scores[side] = sorted.reduce((sum, value, index) => sum + value / Math.log(2 + index), 0);
    } else {
      let weightSum = 0;
      let valueSum = 0;
      for (const row of rows) {
        const weight = valueOf(row.piece);
        weightSum += weight;
        valueSum += row.score * weight;
      }
      scores[side] = weightSum ? valueSum / weightSum : 0;
    }
    rows.sort((a, b) => b.score - a.score || a.square - b.square);
    details[side] = rows.slice(0, 2).map((row) => ({ text: row.text, squares: [row.square] }));
  }
  return categoryResult(scores.w, scores.b, [...details.w, ...details.b]);
}

// [I.etap wym.2,7,8 + II.etap wym.4] Bezpieczeństwo króla: bazowa presja (tarcza,
// atakujący zważeni, lewary, otwarte pliki, ekspozycja strefy, realny szach) ORAZ
// DYNAMIKA ataku bez pełnego przeglądu — z poziomami zagrożenia:
//   «bezpośredni»  — szach lub waga atakujących ≥ 1.8 i przewaga nad broniami;
//   «przygotowanie» — realne motywy: poświęcenie rozbijające tarczę (figura lekka
//      bije piona osłony bronionego TYLKO przez króla, przy ≥2 atakujących),
//      usunięcie/przeciążenie jedynego obrońcy (bronie ≥2 pól strefy i jest atakowany),
//      placówka wroga w strefie króla, motyw mateczny od linii/szachownicy;
//   «potencjalny»  — lewary pionowe / otwarte pliki bez wsparcia figurą;
//   «bezpieczny»   — nic powyżej.
// Motywy bramkowane wagą atakujących ≥ 0.9 — NIE każde teoretyczne bicie jest
// zagrożeniem (np. Bxf7 jednym gońcem bez wsparcia niePenalizowany).
function analyzeKingSafety(ctx) {
  const scores = {};
  const details = [];
  const danger = {};
  for (const side of ['w', 'b']) {
    const king = kingSquare(ctx.board, side);
    if (king < 0) { scores[side] = 0; danger[side] = 'brak króla'; continue; }
    const opp = other(side);
    const dir = side === 'w' ? 1 : -1;
    const kingFile = fileOf(king);
    const kingRank = rankOf(king);
    const shieldFiles = [kingFile - 1, kingFile, kingFile + 1].filter((file) => file >= 0 && file < 8);
    const shieldPawns = pieces(ctx, side, ['p']).filter((pawn) => {
      const f = fileOf(pawn.square);
      const dr = rankOf(pawn.square) - kingRank;
      return shieldFiles.includes(f) && dr * dir >= 1 && dr * dir <= 2;
    });
    const missingFiles = shieldFiles.filter((file) => !shieldPawns.some((pawn) => fileOf(pawn.square) === file));
    const zone = kingZone(ctx, side);
    const attackers = pieces(ctx, opp)
      .filter((item) => item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => zone.has(target)));
    let attWeight = 0;
    for (const item of attackers) {
      attWeight += ZONE_ATTACK_WEIGHT[item.piece.type];
      claim(ctx, `kingpressure:${side}:${item.square}`);
    }
    const combo = attackers.some((item) => item.piece.type === 'q') && attackers.some((item) => ['n', 'b'].includes(item.piece.type)) ? 0.6 : 0;
    const defenders = pieces(ctx, side)
      .filter((item) => item.square !== king && item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => zone.has(target)));
    const defWeight = Math.min(defenders.reduce((sum, item) => sum + ZONE_ATTACK_WEIGHT[item.piece.type] * 0.5, 0), 2);
    const levers = [];
    for (const pawn of pieces(ctx, opp, ['p'])) {
      const captures = rawAttacks(ctx.board, pawn.square).filter((target) => {
        const f = fileOf(target);
        if (!shieldFiles.includes(f)) return false;
        const piece = ctx.board[target];
        return piece?.color === side && piece.type === 'p' && Math.abs(rankOf(target) - kingRank) <= 2;
      });
      if (captures.length) levers.push({ pawn: pawn.square, targets: captures });
    }
    const openShieldFiles = [];
    let openHeavy = 0;
    for (const file of shieldFiles) {
      if (pieces(ctx, side, ['p']).some((pawn) => fileOf(pawn.square) === file)) continue;
      openShieldFiles.push(file);
      const heavyPressure = pieces(ctx, opp, ['r', 'q']).some((item) => fileOf(item.square) === file ||
        attacks(ctx, item.square).some((target) => fileOf(target) === file));
      if (heavyPressure) openHeavy += 1;
    }
    const exposed = [...zone].filter((target) => !ctx.board[target] && attackedRaw(ctx.board, target, opp) && !attackedRaw(ctx.board, target, side));
    const checkers = attackersList(ctx, opp, king);
    const check = checkers.length > 0;
    const checkPenalty = checkers.length >= 2 ? 5 : check ? 3.5 : 0;

    // ── DYNAMIKA [II.etap wym.4] ──
    const motifs = [];
    let dynamicPenalty = 0;
    let direct = check;
    // (0) motyw mateczny (szachownica) — NIE wymaga bieżących atakujących w strefie:
    // jego istotą jest GOTOWA inwazja ciężkiej figury na linię króla:
    // król na ostatniej linii, własne piony zamurowujące 2. linię, brak ucieczki
    // do przodu, wroga ciężka figura ma wejście linią bez pionów (poziom 0/1).
    const backRank = side === 'w' ? 0 : 7;
    if (kingRank === backRank) {
      const blockedForward = [kingFile - 1, kingFile, kingFile + 1].filter((file) => file >= 0 && file < 8)
        .every((file) => ctx.board[(backRank + dir) * 8 + file]?.color === side);
      const pawnsLocked = pieces(ctx, side, ['p']).filter((pawn) => rankOf(pawn.square) === backRank + dir && Math.abs(fileOf(pawn.square) - kingFile) <= 1).length;
      const rankInvasion = pieces(ctx, opp, ['r', 'q']).length > 0 &&
        filesInfo(ctx).some((item) => item.wPawns === 0 && item.bPawns === 0 &&
          rookLineLevel(ctx, opp, item.file) >= 0 && rookLineLevel(ctx, opp, item.file) <= 1);
      if (pawnsLocked >= 2 && blockedForward && rankInvasion) {
        motifs.push('motyw mateczny od linii (szachownica): inwazja ciężkiej figury na linię króla przy zamurowanych pionach');
        dynamicPenalty += 0.5;
      }
    }
    if (attWeight >= 0.9) {
      // (a) poświęcenie rozbijające tarczę: figura lekka/wieża atakuje piona osłony,
      // którego jedyną obroną jest król, a sił ataku jest ≥ 2 (poświęcenie ma z kim
      // wchodzić — jeden goniec sam nie jest motywem)
      if (attackers.length >= 2) {
        for (const shield of shieldPawns) {
          const guardians = attackersList(ctx, side, shield.square).filter((from) => from !== shield.square && ctx.board[from].type !== 'k');
          if (guardians.length) continue;
          const sacrist = attackers.find((item) => ['n', 'b', 'r'].includes(item.piece.type) && attacks(ctx, item.square).includes(shield.square));
          if (!sacrist) continue;
          motifs.push(`motyw poświęcenia ${pieceText(sacrist.piece, sacrist.square)}×${squareName(shield.square)} (tarczę chroni tylko król)`);
          dynamicPenalty += 0.7;
        }
      }
      // (b) obrońca przeciążony / usuwalny: broni ≥2 pól strefy i sam jest atakowany
      for (const defender of defenders) {
        const guardedZone = [...zone].filter((target) => attacks(ctx, defender.square).includes(target));
        const attackersOnDefender = attackersList(ctx, opp, defender.square);
        if (guardedZone.length >= 2 && attackersOnDefender.length >= 1) {
          const defendersOfDefender = attackersList(ctx, side, defender.square).filter((from) => from !== defender.square).length;
          if (attackersOnDefender.length > defendersOfDefender || attackersOnDefender.length >= 2) {
            motifs.push(`przeciążony/usuwalny obrońca ${pieceText(defender.piece, defender.square)} (broni ${guardedZone.map(squareName).join(',')}, atakowany x${attackersOnDefender.length})`);
            dynamicPenalty += 0.4;
          }
        }
      }
      // (c) placówka wroga w strefie króla (skoczek dochodzi w ≤2 ruchy, bezpiecznie)
      const reachMap = knightReachMap(ctx, opp);
      for (const square of zone) {
        if (ctx.board[square]) continue;
        const level = reachMap[square];
        if (level >= 1 && level <= 2 && entryInfo(ctx, opp, square).safe) {
          motifs.push(`placówka skoczka przy królu: ${squareName(square)} (dojście ${level === 1 ? 'natychmiastowe' : '1 manewr'})`);
          dynamicPenalty += level === 1 ? 0.3 : 0.15;
        }
      }
      // (e) bezpośrednia masa: waga atakujących przytłacza bronie
      if (attWeight >= 1.8 && attWeight > defWeight * 2) {
        direct = true;
        motifs.push(`bezpośrednia przewaga sił w strefie ${attWeight.toFixed(1)}:${defWeight.toFixed(1)}`);
        dynamicPenalty += 0.6;
      }
    }
    dynamicPenalty = Math.min(dynamicPenalty, 2.2);
    danger[side] = direct ? 'bezpośredni'
      : motifs.length ? 'przygotowanie'
        : (levers.length || openHeavy) ? 'potencjalny' : 'bezpieczny';

    scores[side] = shieldPawns.length * 0.35 + defWeight - attWeight * 1.25 - combo -
      Math.min(missingFiles.length, 2) * 0.45 - openShieldFiles.length * 0.35 - openHeavy * 0.5 -
      Math.min(levers.length, 4) * 0.3 - Math.min(exposed.length, 6) * 0.15 - checkPenalty - dynamicPenalty;
    details.push({
      text: `${sideLabel(side)}: król ${squareName(king)}; tarcza ${shieldPawns.length}` +
        `${missingFiles.length ? ` (luki: ${missingFiles.map(fileLetter).join(',')})` : ''}; atakujący strefę ${attackers.length ? attackers.map((item) => pieceText(item.piece, item.square)).join(',') : 'brak'} (waga ${attWeight.toFixed(1)}); ` +
        `broniący ${defenders.length ? defenders.map((item) => pieceText(item.piece, item.square)).join(',') : 'brak'}; lewary pionowe ${levers.length ? levers.map((lever) => `${squareName(lever.pawn)}×${lever.targets.map(squareName).join('/')}`).join(' ') : 'brak'}; ` +
        `otwarte pliki osłony ${openShieldFiles.map(fileLetter).join(',') || 'brak'}; szach ${check ? 'tak' : 'nie'}${check ? ` (${checkers.map((from) => pieceText(ctx.board[from], from)).join(',')})` : ''};` +
        `${motifs.length ? ` zagrożenie: ${motifs.join('; ')}` : ' bez bezpośrednich motywów ataku'}`,
      squares: [king, ...attackers.map((item) => item.square)],
    });
  }
  const result = categoryResult(scores.w, scores.b, details);
  // poziomy zagrożenia [II.etap wym.4] — pole dodatkowe, format bazowy zachowany
  result.danger = { white: danger.w, black: danger.b };
  return result;
}

// [I.etap wym.4,7,8] Struktura pionowa z geometrią uzasadnienia (bez zmian logiki
// z I etapu): izolowane, zdublowane, cofnięte, wolne, wiszące, osłabione biciem.
function pawnStructure(ctx, side) {
  const cacheKey = `__pawnStructure_${side}`;
  if (ctx[cacheKey]) return ctx[cacheKey];
  const opp = other(side);
  const dir = side === 'w' ? 1 : -1;
  const pawns = pieces(ctx, side, ['p']);
  const details = [];
  const weaknesses = new Set();
  const addWeak = (square) => { claim(ctx, `pawnweak:${square}`); weaknesses.add(square); };

  const filePawns = (file, ofSide = side) => pawns.filter((pawn) => ofSide === side && fileOf(pawn.square) === file);
  const oppPawns = pieces(ctx, opp, ['p']);
  const oppFilePawns = (file) => oppPawns.filter((pawn) => fileOf(pawn.square) === file);

  const isPassed = (pawn) => {
    const file = fileOf(pawn.square);
    const rank = rankOf(pawn.square);
    for (let f = file - 1; f <= file + 1; f += 1) {
      if (f < 0 || f > 7) continue;
      if (oppPawns.some((other) => fileOf(other.square) === f &&
        (side === 'w' ? rankOf(other.square) > rank : rankOf(other.square) < rank))) return false;
    }
    return true;
  };

  const isolated = pawns.filter((pawn) => {
    const file = fileOf(pawn.square);
    return ![file - 1, file + 1].some((f) => f >= 0 && f <= 7 && filePawns(f).length);
  });
  for (const pawn of isolated) {
    const file = fileOf(pawn.square);
    const neighbors = [file - 1, file + 1].filter((f) => f >= 0 && f <= 7).map(fileLetter);
    details.push({ text: `${sideLabel(side)}: pion izolowany ${pieceText(pawn.piece, pawn.square)} — brak własnych pionów na plik${neighbors.length === 1 ? 'u' : 'ach'} ${neighbors.join(' i ')}, nie może być broniony pionem.`, squares: [pawn.square] });
    addWeak(pawn.square);
  }

  const doubled = [];
  let doubledExtra = 0;
  for (let file = 0; file < 8; file += 1) {
    const list = filePawns(file).sort((a, b) => rankOf(a.square) - rankOf(b.square));
    if (list.length < 2) continue;
    doubled.push(...list);
    doubledExtra += list.length - 1;
    details.push({ text: `${sideLabel(side)}: pion zdublowany ${list.slice(1).map((pawn) => pieceText(pawn.piece, pawn.square)).join(', ')} na pliku ${fileLetter(file)} — za ${list.map((pawn) => squareName(pawn.square)).join(' i ')}; blokują wzajemnie marsz i nie bronią się pionowo.`, squares: list.map((pawn) => pawn.square) });
    for (const pawn of list.slice(1)) addWeak(pawn.square);
  }

  const backward = [];
  for (const pawn of pawns) {
    if (isPassed(pawn)) continue;
    const file = fileOf(pawn.square);
    const rank = rankOf(pawn.square);
    const supportedByPawn = [file - 1, file + 1].some((f) => f >= 0 && f <= 7 &&
      pawns.some((other) => fileOf(other.square) === f && rankOf(other.square) === rank - dir));
    if (supportedByPawn) continue;
    if (!inside(file, rank + dir)) continue;
    const ahead = (rank + dir) * 8 + file;
    const aheadPiece = ctx.board[ahead];
    const pawnThreat = pawnThreatsSquare(ctx, opp, ahead);
    if (aheadPiece) {
      if (aheadPiece.color === side) continue;
      if (aheadPiece.type !== 'p') continue;
      backward.push({ ...pawn, reason: `zablokowany przez ${pieceText(aheadPiece, ahead)}, brak pionowego wsparcia na plikach ${[fileLetter(file - 1), fileLetter(file + 1)].filter((_, index) => file - 1 + index >= 0 && file - 1 + index <= 7).join(' i ')} w rzędzie ${rank - dir + 1}` });
    } else if (pawnThreat.now || pawnThreat.afterAdvance) {
      const blockers = pawnAttackerSquares(ctx, opp, ahead);
      backward.push({ ...pawn, reason: `pole marszu ${squareName(ahead)} kontrolowane przez pion wroga ${blockers.map(squareName).join(', ') || '?'}, brak pionowego wsparcia` });
    }
  }
  for (const pawn of backward) {
    details.push({ text: `${sideLabel(side)}: pion cofnięty ${pieceText(pawn.piece, pawn.square)} — ${pawn.reason}.`, squares: [pawn.square] });
    addWeak(pawn.square);
  }

  const hangingPair = [];
  for (const pawn of pawns) {
    const file = fileOf(pawn.square);
    const df = 1;
    const partner = pawns.find((other) => fileOf(other.square) === file + df &&
      Math.abs(rankOf(other.square) - rankOf(pawn.square)) <= 1 && other.square !== pawn.square);
    if (!partner) continue;
    if (isPassed(pawn) || isPassed(partner)) continue;
    const files = [file, file + df];
    if (file + df > 7) continue;
    if (files.some((f) => oppFilePawns(f).length)) continue;
    const pairSquares = new Set([pawn.square, partner.square]);
    const hasSupport = [pawn, partner].some((member) => {
      const mf = fileOf(member.square);
      const mr = rankOf(member.square);
      return [mf - 1, mf + 1].some((f) => f >= 0 && f <= 7 &&
        pawns.some((other) => !pairSquares.has(other.square) && fileOf(other.square) === f && rankOf(other.square) === mr - dir));
    });
    if (hasSupport) continue;
    const pressed = [pawn.square, partner.square].some((square) => attackersList(ctx, opp, square).length > 0) ||
      pieces(ctx, opp, ['r', 'q']).some((item) => files.includes(fileOf(item.square)) ||
        attacks(ctx, item.square).some((target) => files.includes(fileOf(target)) && Math.abs(rankOf(target) - rankOf(pawn.square)) <= 2));
    if (!pressed) continue;
    hangingPair.push(pawn.square, partner.square);
    details.push({ text: `${sideLabel(side)}: piony wiszące (para zawieszona) ${squareName(pawn.square)} i ${squareName(partner.square)} — pliki ${files.map(fileLetter).join(' i ')} bez pionów wroga: otwarte dla wież, brak pionowego oparcia z tyłu, realna presja wroga.`, squares: [pawn.square, partner.square] });
    addWeak(pawn.square); addWeak(partner.square);
  }

  const weakByPawn = [];
  for (const pawn of pawns) {
    if (isPassed(pawn)) continue;
    const hits = pawnThreatsSquare(ctx, opp, pawn.square);
    if (!hits.now) continue;
    const file = fileOf(pawn.square);
    const rank = rankOf(pawn.square);
    const defended = [file - 1, file + 1].some((f) => f >= 0 && f <= 7 &&
      pawns.some((other) => fileOf(other.square) === f && rankOf(other.square) === rank - dir));
    if (defended) continue;
    weakByPawn.push(pawn.square);
    details.push({ text: `${sideLabel(side)}: pion osłabiony ${pieceText(pawn.piece, pawn.square)} — zaawansowany bez pionów sąsiednich, atakowany pionem wroga, brak pionowej obrony.`, squares: [pawn.square] });
    addWeak(pawn.square);
  }

  const connected = pawns.filter((pawn) => pawns.some((other) => other.square !== pawn.square &&
    rawAttacks(ctx.board, other.square).includes(pawn.square)));
  const free = pawns.filter(isPassed);
  for (const pawn of free) {
    claim(ctx, `dynpassed:${pawn.square}`);
    const passedFiles = [...new Set([fileLetter(Math.max(0, fileOf(pawn.square) - 1)), fileLetter(fileOf(pawn.square)), fileLetter(Math.min(7, fileOf(pawn.square) + 1))])];
    details.push({ text: `${sideLabel(side)}: pion wolny ${pieceText(pawn.piece, pawn.square)} — brak pionów wroga na plikach ${passedFiles.join(', ')} przed nim; trwały atut końcówki.`, squares: [pawn.square] });
  }

  const score = connected.length * 0.2 + free.length * 1.15 - isolated.length * 0.7 - doubledExtra * 0.6 -
    backward.length * 0.5 - hangingPair.length * 0.55 - weakByPawn.length * 0.35;
  const result = { score: round(score), details, free, isolated, doubled, backward, connected, hanging: [...new Set(hangingPair)], weakByPawn, weaknesses, holes: [] };
  ctx[cacheKey] = result;
  return result;
}
function analyzePawnStructure(ctx) {
  const white = pawnStructure(ctx, 'w');
  const black = pawnStructure(ctx, 'b');
  return categoryResult(white.score, black.score, [...white.details.slice(0, 2), ...black.details.slice(0, 2)]);
}

// [I.etap wym.8] Centrum i przestrzeń: sporne vs bezpieczna (bez zmian logiki).
function analyzeCenterAndSpace(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const opp = other(side);
    const occupation = pieces(ctx, side, ['p']).filter((item) => CENTER.has(item.square) || (fileOf(item.square) >= 2 && fileOf(item.square) <= 5 && rankOf(item.square) >= 2 && rankOf(item.square) <= 5)).length;
    const contestedCenter = [...CENTER].filter((target) => attackedRaw(ctx.board, target, side) && attackedRaw(ctx.board, target, opp));
    const centerAttacks = pieces(ctx, side).reduce((sum, item) => sum + attacks(ctx, item.square).filter((target) => contestedCenter.includes(target)).length, 0);
    const controlled = new Set();
    for (const item of pieces(ctx, side)) {
      for (const target of attacks(ctx, item.square)) {
        const enemyHalf = side === 'w' ? rankOf(target) >= 4 : rankOf(target) <= 3;
        if (enemyHalf && ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, opp)) controlled.add(target);
      }
    }
    const centralSpace = [...controlled].filter((square) => fileOf(square) >= 2 && fileOf(square) <= 5).length;
    scores[side] = occupation * 0.5 + Math.min(centerAttacks, 8) * 0.15 + controlled.size * 0.08 + centralSpace * 0.12;
    details.push({ text: `${sideLabel(side)}: okupacja centrum ${occupation}, ataki na sporne centrum ${Math.min(centerAttacks, 8)}, bezpieczna przestrzeń na połowie wroga ${controlled.size} (centralna ${centralSpace}).`, squares: [...controlled].slice(0, 4) });
  }
  return categoryResult(scores.w, scores.b, details);
}

// [I.etap wym.1,7,8] Inicjatywa: konkretne groźby z claim-ami (bez zmian logiki;
// tempo = ruch, NIE numer ruchu — numer ruchu nie wyznacza inicjatywy [II.etap]).
function analyzeInitiative(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const opp = other(side);
    const metrics = ctx.tactical.sides[side]?.metrics || {};
    const checkDetails = metrics.check1?.details || [];
    const safeChecks = checkDetails.filter((item) => item.safe);
    const riskyChecks = checkDetails.filter((item) => !item.safe);
    const forks = metrics.forks?.details || [];
    const riskyForks = metrics.forks?.riskyDetails || [];
    const discovered = metrics.discovered?.details || [];
    const doubleCheck = discovered.some((item) => item.doubleCheck) ? 0.4 : 0;
    const vulnerable = [...new Set(metrics.attackers?.vulnerableTargets || [])];
    let vulnerableScore = 0;
    for (const target of vulnerable) vulnerableScore += claimed(ctx, `target:${target}`, 0.45, 0.15);
    const oppZone = kingZone(ctx, opp);
    const zonePieces = pieces(ctx, side).filter((item) => attacks(ctx, item.square).some((target) => oppZone.has(target)));
    let zoneScore = 0;
    for (const item of zonePieces) zoneScore += claimed(ctx, `kingpressure:${opp}:${item.square}`, 0.4, 0.15);
    const advancedPassed = pawnStructure(ctx, side).free.filter((item) => side === 'w' ? rankOf(item.square) >= 4 : rankOf(item.square) <= 3);
    let passedScore = 0;
    for (const item of advancedPassed) passedScore += claimed(ctx, `dynpassed:${item.square}`, 0.35, 0.1);
    const tempo = ctx.turn === side ? 1 : 0.6;
    const raw = safeChecks.length * 0.9 + riskyChecks.length * 0.2 + forks.length * 0.8 + riskyForks.length * 0.2 +
      discovered.length * 0.7 + doubleCheck + vulnerableScore + zoneScore + passedScore;
    const asym = Math.min(ctx.tension.sides[side]?.asymmetricRaw || 0, 24) * 0.06;
    scores[side] = tempo * raw + asym;
    const threatSamples = [...safeChecks, ...forks].slice(0, 2).map((item) => item.san).filter(Boolean);
    details.push({ text: `${sideLabel(side)}: ${tempo === 1 ? 'ma ruch (tempo)' : 'potencjał bez ruchu'}; bezpieczne szachy ${safeChecks.length}${threatSamples.length ? ` (${threatSamples.join(', ')})` : ''}, ryzykowne ${riskyChecks.length}, widełki ${forks.length}, odsłony ${discovered.length}; cele: słabe figury wroga ${vulnerable.length}, presja strefy króla ${zonePieces.length}${zoneScore < zonePieces.length * 0.4 ? ' (część wliczona w bezpieczeństwo króla)' : ''}, wolne piony ${advancedPassed.length}${passedScore < advancedPassed.length * 0.35 ? ' (struktura już wliczona)' : ''}.`, squares: [...vulnerable, ...zonePieces.map((item) => item.square)].slice(0, 6) });
  }
  return categoryResult(scores.w, scores.b, details);
}

// [I.etap wym.7] Współpraca figur: czysta geometria (bez zmian logiki).
function analyzeCoordination(ctx) {
  const scores = {};
  const details = [];
  for (const side of ['w', 'b']) {
    const opp = other(side);
    const own = pieces(ctx, side, ['n', 'b', 'r', 'q']);
    const guarded = own.filter((item) => attackersList(ctx, side, item.square).some((from) => from !== item.square));
    const underdefended = own.filter((item) => {
      const attackers = attackersList(ctx, opp, item.square);
      const defenders = attackersList(ctx, side, item.square).filter((from) => from !== item.square);
      return attackers.length > defenders.length;
    });
    const heavy = pieces(ctx, side, ['r', 'q']);
    let batteries = 0;
    const batterySquares = [];
    for (let i = 0; i < heavy.length; i += 1) {
      for (let j = i + 1; j < heavy.length; j += 1) {
        const a = heavy[i].square;
        const b = heavy[j].square;
        const sameFile = fileOf(a) === fileOf(b);
        const sameRank = rankOf(a) === rankOf(b);
        if (!sameFile && !sameRank) continue;
        const stepF = Math.sign(fileOf(b) - fileOf(a));
        const stepR = Math.sign(rankOf(b) - rankOf(a));
        let f = fileOf(a) + stepF;
        let r = rankOf(a) + stepR;
        let clear = true;
        while (f !== fileOf(b) || r !== rankOf(b)) {
          if (ctx.board[r * 8 + f]) { clear = false; break; }
          f += stepF; r += stepR;
        }
        if (clear) { batteries += 1; batterySquares.push([a, b].map(squareName).join('-')); }
      }
    }
    const targets = new Map();
    for (const item of own) {
      for (const target of attacks(ctx, item.square)) {
        if (ctx.board[target]?.color === side) continue;
        targets.set(target, (targets.get(target) || 0) + 1);
      }
    }
    const shared = [...targets.entries()].filter(([, count]) => count >= 2);
    scores[side] = Math.min(guarded.length, 8) * 0.22 + Math.min(shared.length, 4) * 0.35 + Math.min(batteries, 3) * 0.5 - underdefended.length * 0.35;
    details.push({ text: `${sideLabel(side)}: figury bronione wzajemnie ${guarded.length ? guarded.map((item) => squareName(item.square)).join(',') : 'brak'}; baterie ${batteries ? batterySquares.join(', ') : 'brak'}; wspólne cele ${shared.length}${shared.length ? ` (np. ${shared.slice(0, 2).map(([square]) => squareName(square)).join(', ')})` : ''}; niedobronione ${underdefended.length ? underdefended.map((item) => squareName(item.square)).join(',') : 'brak'}.`, squares: [...shared.slice(0, 2).map(([square]) => square), ...batterySquares.flatMap((pair) => pair.split('-').map(squareIndex))] });
  }
  return categoryResult(scores.w, scores.b, details);
}

// [II.etap wym.3] Placówki z PRAWIDŁOWĄ OSIĄGALNOŚCIĄ (BFS po ruchach skoczka,
// poprz. wersja używała attacks() na pustych polach → manewry nigdy nie działały):
//  poziom 1 = skoczek atakuje pole natychmiast; 2 = 1 manewr; 3 = 2 manewry;
//  safeEntry = pole nie zbite pionem i nie oddawane figurem w ciemno.
// Placówka niebezpieczna (safeEntry=false) ma wartość zredukowaną — "teoretycznie
// atrakcyjne, praktycznie nieosiągalne".
function outpostsFor(ctx, side) {
  if (ctx[`__outposts_${side}`]) return ctx[`__outposts_${side}`];
  const opp = other(side);
  const reachMap = knightReachMap(ctx, side);
  const immediate = [];
  const prep = [];
  for (let square = 0; square < 64; square += 1) {
    const piece = ctx.board[square];
    const occupiedByOwnMinor = piece?.color === side && ['n', 'b'].includes(piece.type);
    if (piece && !occupiedByOwnMinor) continue;
    const enemyHalf = side === 'w' ? rankOf(square) >= 4 : rankOf(square) <= 3;
    if (!enemyHalf) continue;
    const threat = pawnThreatsSquare(ctx, opp, square);
    if (threat.now) continue;
    const evictable = threat.afterAdvance;
    const supported = attackersList(ctx, side, square, { pawnsOnly: true }).length > 0;
    // osiągalność PLACÓWKI wyłącznie po ruchach skoczka (mapa BFS); atak króla/piona
    // to nie obsadzenie placówki
    const entry = entryInfo(ctx, side, square);
    const knightLevel = reachMap[square];
    const reach = occupiedByOwnMinor ? 0 : knightLevel >= 1 ? knightLevel : -1;
    if (!occupiedByOwnMinor && (reach < 1 || reach > 3)) continue; // nieosiągalna
    let value = occupiedByOwnMinor ? 0.9 : reach === 1 ? 0.7 : reach === 2 ? 0.4 : 0.25;
    if (evictable) value *= 0.6;
    if (supported) value += 0.15;
    if (!entry.safe) value *= 0.5;
    const item = { square, value, occupied: occupiedByOwnMinor, occupiedType: occupiedByOwnMinor ? piece.type : null, evictable, supported, reach, safe: entry.safe };
    if (occupiedByOwnMinor || reach === 1) immediate.push(item);
    else prep.push(item);
  }
  const result = { occupied: immediate.filter((item) => item.occupied), immediate, prep, all: [...immediate, ...prep].map((item) => item.square) };
  ctx[`__outposts_${side}`] = result;
  return result;
}

// [I.etap wym.4,8 + II.etap wym.3] Dziura = pole we własnej połowie bez praw
// pionowych NA ZAWSZE, nieatakowane przez własną figurę (inaczej tylko tymczasowo
// słabe), z realnym dojazdem lekkiej figury wroga (skoczek BFS ≤ 2 lub goniec
// bezpośrednio). Placówki wroga nie są liczone drugi raz.
function analyzeWeakSquares(ctx) {
  const scores = {};
  const details = [];
  const outposts = { w: outpostsFor(ctx, 'w'), b: outpostsFor(ctx, 'b') };
  for (const side of ['w', 'b']) {
    const opp = other(side);
    // [II.etap kalibracja] na otwartej planszy każdy przysiólek bywa "placówką";
    // jedna figura zajmie najwyżej kilka krawędziowych pól — punktujemy i opisujemy
    // TOP 3 według wartości (najważniejsze plany), nie pełną enumerację pól.
    const top = [...outposts[side].immediate, ...outposts[side].prep]
      .sort((a, b) => b.value - a.value || a.square - b.square).slice(0, 3);
    const topImmediate = top.filter((item) => outposts[side].immediate.includes(item));
    const topPrep = top.filter((item) => outposts[side].prep.includes(item));
    const outpostSum = top.reduce((sum, item) => sum + item.value, 0);
    const enemyOutpostSet = new Set(outposts[opp].all);
    const oppKnightReach = knightReachMap(ctx, opp);
    const oppBishops = pieces(ctx, opp, ['b']);
    const holes = [];
    for (let square = 0; square < 64; square += 1) {
      if (ctx.board[square] || enemyOutpostSet.has(square)) continue;
      const ownHalf = side === 'w' ? rankOf(square) <= 3 : rankOf(square) >= 4;
      if (!ownHalf || fileOf(square) < 1 || fileOf(square) > 6) continue;
      const pawnDef = pawnThreatsSquare(ctx, side, square);
      if (pawnDef.now || pawnDef.afterAdvance) continue;
      if (attackedRaw(ctx.board, square, side)) continue; // bronione figurą — nie dziura
      const knightReach = oppKnightReach[square];
      const reachable = (knightReach >= 1 && knightReach <= 2) ||
        oppBishops.some((item) => attacks(ctx, item.square).includes(square));
      if (!reachable) continue;
      holes.push({ square, reach: (knightReach >= 1 && knightReach <= 2) ? knightReach : 1 });
    }
    const seventh = pieces(ctx, side, ['r', 'q']).reduce((sum, item) => sum + attacks(ctx, item.square)
      .filter((target) => (side === 'w' ? rankOf(target) >= 6 : rankOf(target) <= 1) && (!ctx.board[target] || ctx.board[target].type === 'p')).length, 0);
    scores[side] = outpostSum - Math.min(holes.length, 3) * 0.35 + Math.min(seventh, 3) * 0.25;
    const describe = (label, list) => list.length ? `${label}: ${list.map((item) => `${squareName(item.square)}${item.occupied ? ' (zajęta)' : ` (dojazd ${item.reach === 1 ? 'natychmiast' : `${item.reach - 1} manewr${item.reach - 1 > 1 ? 'y' : ''}`})`}${item.evictable ? ' wypędzalna pionem' : ''}${item.supported ? ' wsparta pionem' : ''}${item.safe ? '' : ' NIEBEZPIECZNA'}`).join(', ')}` : '';
    details.push({ text: `${sideLabel(side)}: placówki ${[describe('natychmiastowe', topImmediate), describe('wymagają przygotowania', topPrep)].filter(Boolean).join('; ') || 'brak'}; dziury własne ${holes.length ? `${holes.map((item) => squareName(item.square)).join(', ')} (piony nigdy ich nie obronią)` : 'brak'}; wejścia na 7./2. linię ${seventh}.`, squares: [...top.map((item) => item.square), ...holes.map((item) => item.square)].slice(0, 8) });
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
    scores[side] = structure.free.length * 0.6 + advanced * 0.6 + (kingActive ? 0.5 : 0) + (bishops >= 2 ? 0.8 : 0) + structure.connected.length * 0.1;
    details.push({ text: `${sideLabel(side)}: piony wolne ${structure.free.length}, zaawansowane ${advanced}, aktywny król ${kingActive ? 'tak' : 'nie'}, para gońców ${bishops >= 2 ? 'tak' : 'nie'}.`, squares: structure.free.map((item) => item.square) });
  }
  return categoryResult(scores.w, scores.b, details);
}

// ── Plany strategiczne [I.etap wym.3,8 + II.etap wym.3] ──────────────────────
// Wykonalność mierzona POZIOMAMI OSIĄGALNOŚCI (linia: rookLineLevel; placówki:
// reach skoczka), nie tekstem ani zgadywanką.
function filesInfo(ctx) {
  if (ctx.__files) return ctx.__files;
  const files = [];
  for (let file = 0; file < 8; file += 1) {
    const wPawns = pieces(ctx, 'w', ['p']).filter((item) => fileOf(item.square) === file).length;
    const bPawns = pieces(ctx, 'b', ['p']).filter((item) => fileOf(item.square) === file).length;
    files.push({ file, wPawns, bPawns });
  }
  ctx.__files = files;
  return files;
}

function pawnBreaks(ctx, side) {
  const breaks = [];
  const opp = other(side);
  const dir = side === 'w' ? 1 : -1;
  for (const pawn of pieces(ctx, side, ['p'])) {
    const f = fileOf(pawn.square);
    const r = rankOf(pawn.square);
    if (!inside(f, r + dir)) continue;
    const ahead = (r + dir) * 8 + f;
    if (ctx.board[ahead]) continue;
    const levered = pawnThreatsSquare(ctx, opp, ahead).now;
    // przełom = bicie otwierające linię LUB atak PIONA wroga (tworzy słabość);
    // kopnięcie FIGURY pionem to tempo, nie plan przełomu [II.etap kalibracja]
    const hitsPawn = [-1, 1].some((df) => inside(f + df, r + 2 * dir) &&
      ctx.board[(r + 2 * dir) * 8 + f + df]?.color === opp && ctx.board[(r + 2 * dir) * 8 + f + df]?.type === 'p');
    const supported = attackersList(ctx, side, ahead).length > 0;
    if ((levered || hitsPawn) && supported) breaks.push({ from: pawn.square, to: ahead, center: f >= 2 && f <= 5, levered });
  }
  return breaks;
}

function strategicPlans(ctx, categories) {
  const plans = { white: [], black: [] };
  const centerScale = HEURISTIC_CONFIG.categoryScale.center_and_space;
  for (const side of ['w', 'b']) {
    const name = side === 'w' ? 'white' : 'black';
    const opp = other(side);
    const immediate = [];
    const prep = [];
    // ── król ──
    const king = kingSquare(ctx.board, opp);
    if (king >= 0) {
      const attackers = pieces(ctx, side).filter((item) => item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => kingZone(ctx, opp).has(target)));
      const attWeight = attackers.reduce((sum, item) => sum + ZONE_ATTACK_WEIGHT[item.piece.type], 0);
      const defenders = pieces(ctx, opp).filter((item) => item.square !== king && item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => kingZone(ctx, opp).has(target)));
      const defWeight = defenders.reduce((sum, item) => sum + ZONE_ATTACK_WEIGHT[item.piece.type] * 0.5, 0);
      const direct = attackersList(ctx, side, king).length > 0;
      if (direct || (attWeight >= 1.2 && attWeight > defWeight)) {
        immediate.push('Atak na króla');
      } else if (attackers.length >= 1 && attWeight >= 0.5) {
        const kingFile = fileOf(king);
        const shieldFiles = [kingFile - 1, kingFile, kingFile + 1].filter((file) => file >= 0 && file < 8);
        const hasLever = pieces(ctx, side, ['p']).some((pawn) => rawAttacks(ctx.board, pawn.square).some((target) =>
          shieldFiles.includes(fileOf(target)) && Math.abs(rankOf(target) - rankOf(king)) <= 2 &&
          ctx.board[target]?.color === opp && ctx.board[target]?.type === 'p'));
        const openNearKing = shieldFiles.some((file) => !pieces(ctx, opp, ['p']).some((pawn) => fileOf(pawn.square) === file) &&
          rookLineLevel(ctx, side, file) >= 0 && rookLineLevel(ctx, side, file) <= 1);
        if (hasLever || openNearKing) prep.push('Przygotowanie ataku na króla');
      }
    }
    // ── słabe piony wroga: atakowane TERAZ ──
    const structure = pawnStructure(ctx, opp);
    const weakSet = new Set([...structure.isolated, ...structure.doubled, ...structure.backward].map((item) => item.square));
    for (const square of structure.hanging) weakSet.add(square);
    for (const square of structure.weakByPawn) weakSet.add(square);
    const attacksWeakness = pieces(ctx, side).some((item) => attacks(ctx, item.square).some((target) => weakSet.has(target) && ctx.board[target]?.color === opp && ctx.board[target]?.type === 'p'));
    if (attacksWeakness) immediate.push('Atak na słabe piony');
    // ── linie [II.etap wym.3]: otwarta = poziom 0/1 (figura już stoi / wchodzi);
    // otwarcie wymaga ruchu własnego piona = przygotowanie; półotwarta = presja ──
    const info = filesInfo(ctx);
    const ownPawnsKey = side === 'w' ? 'wPawns' : 'bPawns';
    const oppPawnsKey = side === 'w' ? 'bPawns' : 'wPawns';
    const openNow = [];
    const openPrep = [];
    for (const item of info) {
      if (item[ownPawnsKey] === 0 && item[oppPawnsKey] === 0) {
        const level = rookLineLevel(ctx, side, item.file);
        if (level >= 0 && level <= 1) openNow.push(item.file);
      } else if (item[ownPawnsKey] > 0 && item[oppPawnsKey] === 0) {
        // własny pion na linii bez pionów wroga: otwarcie PO jego marszu = przygotowanie
        if (rookLineLevel(ctx, side, item.file) === 2) openPrep.push(item.file);
      }
    }
    if (openNow.length) immediate.push('Zajęcie otwartej linii');
    if (openPrep.length) prep.push(`Przygotowanie otwarcia linii (${openPrep.map((file) => fileLetter(file)).join(',')})`);
    const semiFiles = info.filter((item) => (side === 'w' ? item.wPawns === 0 && item.bPawns > 0 : item.bPawns === 0 && item.wPawns > 0));
    const usableSemi = semiFiles.filter((item) => rookLineLevel(ctx, side, item.file) >= 0 && rookLineLevel(ctx, side, item.file) <= 1 &&
      pieces(ctx, opp, ['p']).some((pawn) => fileOf(pawn.square) === item.file));
    if (usableSemi.length) prep.push(`Przygotowanie presji na półotwartej linii (${usableSemi.map((item) => fileLetter(item.file)).join(',')})`);
    // ── placówki [II.etap wym.3]: plan wg realnego poziomu osiągalności ──
    const outposts = outpostsFor(ctx, side);
    const knightPlayable = outposts.immediate.some((item) => (item.occupied && item.occupiedType === 'n') ||
      (!item.occupied && item.reach === 1 && item.safe));
    if (knightPlayable) immediate.push('Zajęcie placówki skoczkiem');
    else if (outposts.immediate.some((item) => !item.occupied) || outposts.prep.some((item) => item.safe)) prep.push('Marsz skoczka na placówkę');
    // ── piony wolne: plan tylko gdy pion RZECZYWIŚCIE może ruszyć ──
    const ownPassed = pawnStructure(ctx, side).free;
    const runnable = ownPassed.filter((item) => {
      const f = fileOf(item.square);
      const r = rankOf(item.square);
      return inside(f, r + (side === 'w' ? 1 : -1)) && !ctx.board[(r + (side === 'w' ? 1 : -1)) * 8 + f];
    });
    if (runnable.length) immediate.push('Przeprowadzenie pionka wolnego');
    else if (ownPassed.length) prep.push('Przygotowanie wolnego pionka');
    // ── przestrzeń ──
    const spaceDiff = (categories.center_and_space.white - categories.center_and_space.black) * (side === 'w' ? 1 : -1);
    if (spaceDiff > centerScale * 0.3) immediate.push('Wykorzystanie przewagi przestrzeni');
    // ── przełom pionowy ──
    const breaks = pawnBreaks(ctx, side);
    if (breaks.some((item) => item.center)) immediate.push('Przełom pionowy w centrum');
    else if (breaks.length) prep.push(`Przygotowanie przełomu pionowego na skrzydle (${squareName(breaks[0].to)})`);
    // ── końcówka ──
    const ownStructure = pawnStructure(ctx, side);
    if (material(ctx, side) - material(ctx, opp) >= 2 && ownStructure.weaknesses.size === 0) immediate.push('Przejście do korzystnej końcówki');
    // ── ograniczanie: najgorsza figura wroga ZAMUROWANA ──
    const worst = worstPieceForPlan(ctx, opp);
    if (worst && worst.moves === 0 && ctx.tension.sides[side].asymmetricRaw > ctx.tension.sides[opp].asymmetricRaw) immediate.push('Ograniczanie aktywności przeciwnika');
    // max 4: natychmiastowe pierwszeństwo, ale przygotowania nie mogą znikać
    // pod naporem listy planów natychmiastowych
    plans[name] = [...new Set([...immediate, ...prep])].slice(0, 4);
  }
  return plans;
}
function worstPieceForPlan(ctx, side) {
  const candidates = pieces(ctx, side, ['n', 'b', 'r', 'q']).map((item) => ({ ...item, moves: attacks(ctx, item.square).filter((target) => ctx.board[target]?.color !== side && !attackedRaw(ctx.board, target, other(side))).length })).sort((a, b) => a.moves - b.moves || a.square - b.square);
  return candidates[0] || null;
}

// [I.etap wym.6 + II.etap wym.6] Łatwość gry = TRZY rozdzielone składowe, każda
// raportowana osobno (format pól score/description/evidence zachowany):
//  • plan_findability — ile realnych, natychmiastowych lub półnatychmiastowych planów
//    i aktywnych celów strona ma ("co robić");
//  • defense_difficulty — jak trudna jest obrona: własne słabości, figury pod
//    przewagą ataku, odsłonięty król, groźby wroga, masa atakujących przy królu;
//  • pressure — wywierana presja: waga figur przy wrogim królu, cele wroga,
//   • wolne piony w marszu, tempo (kolejność RUCHU — nie numer ruchu!).
// score = 5 + plan_findability + 0.6*pressure − defense_difficulty + swoboda(≤1).
// Strona z przewagą obiektywną, ale trudną obroną, ma wyższą ocenę i niższą łatwość.
function playability(ctx, plans, categories) {
  const result = {};
  for (const side of ['w', 'b']) {
    const name = side === 'w' ? 'white' : 'black';
    const opp = other(side);
    const oppMap = attackMap(ctx, opp);
    let options = 0;
    for (const item of pieces(ctx, side, ['n', 'b', 'r', 'q'])) {
      for (const target of attacks(ctx, item.square)) {
        if (ctx.board[target]?.color === side) continue;
        if (oppMap[target] && !ctx.board[target]) continue;
        options += 1;
      }
    }
    const sidePlans = plans[name];
    const immediatePlans = sidePlans.filter((plan) => !/Przygotowanie|Marsz/.test(plan));
    const prepPlans = sidePlans.filter((plan) => /Przygotowanie|Marsz/.test(plan));
    const activeTargets = ctx.tactical.sides[side]?.metrics.attackers?.targetCount || 0;
    const planFindability = clamp(immediatePlans.length * 0.6 + prepPlans.length * 0.25 + Math.min(activeTargets, 4) * 0.2, 0, 2);

    const structure = pawnStructure(ctx, side);
    const vulnerableOwn = new Set(ctx.tactical.sides[opp]?.metrics.attackers?.vulnerableTargets || []).size;
    const ownKingScore = side === 'w' ? categories.king_safety.white : categories.king_safety.black;
    const kingRisk = Math.max(0, 1.1 - ownKingScore) * 0.5;
    const oppMetrics = ctx.tactical.sides[opp]?.metrics;
    const opponentThreats = (oppMetrics?.check1?.details.filter((item) => item.safe).length || 0) + (oppMetrics?.forks?.details.length || 0);
    const oppZoneWeight = pieces(ctx, opp).reduce((sum, item) =>
      item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => kingZone(ctx, side).has(target))
        ? sum + ZONE_ATTACK_WEIGHT[item.piece.type] : sum, 0);
    const defenseDifficulty = clamp(Math.min(structure.weaknesses.size, 4) * 0.35 + vulnerableOwn * 0.45 +
      kingRisk + opponentThreats * 0.35 + oppZoneWeight / 2, 0, 3.5);

    const ownZoneWeight = pieces(ctx, side).reduce((sum, item) =>
      item.piece.type !== 'k' && attacks(ctx, item.square).some((target) => kingZone(ctx, opp).has(target))
        ? sum + ZONE_ATTACK_WEIGHT[item.piece.type] : sum, 0);
    const enemyVulnerable = new Set(ctx.tactical.sides[side]?.metrics.attackers?.vulnerableTargets || []).size;
    const runners = structure.free.filter((item) => {
      const r = rankOf(item.square) + (side === 'w' ? 1 : -1);
      return inside(fileOf(item.square), r) && !ctx.board[r * 8 + fileOf(item.square)];
    }).length;
    const tempo = ctx.turn === side ? 0.4 : 0;
    const pressure = clamp(ownZoneWeight / 1.5 + enemyVulnerable * 0.3 + runners * 0.35 + tempo, 0, 2);

    // swoboda wyboru: strona z trzema pożytecznymi ruchami gra OBIEKTYWNIE CIĘŻEJ,
    // nawet gdy obiektywnie jest lepsza (model: 0.1/ruch, nasycenie 1.5)
    const score = clamp(5 + planFindability + pressure * 0.6 - defenseDifficulty + Math.min(options * 0.1, 1.5), 0, 10);
    const description = score >= 7 ? `${sideLabel(side)} mają naturalny plan i wiele bezpiecznych możliwości.`
      : score >= 4 ? `${sideLabel(side)} mogą poprawiać pozycję, ale wymagają ostrożności.`
        : `${sideLabel(side)} muszą przede wszystkim ograniczyć problemy przeciwnika i bronić trwałych słabości.`;
    result[name] = {
      score: round(score),
      description,
      plan_findability: round(planFindability),
      defense_difficulty: round(defenseDifficulty),
      pressure: round(pressure),
      evidence: [
        `${sideLabel(side)}: plany natychmiastowe ${immediatePlans.length}, przygotowania ${prepPlans.length}, cele ${activeTargets}; obrona: słabe piony ${structure.weaknesses.size}, figury pod presją ${vulnerableOwn}, ryzyko króla ${kingRisk.toFixed(2)}, presja wroga przy królu ${oppZoneWeight.toFixed(1)}; presja własna: strefa wroga ${ownZoneWeight.toFixed(1)}, wolne piony w marszu ${runners}, tempo ${tempo ? 'tak' : 'nie'}.`,
      ],
    };
  }
  const difference = result.white.score - result.black.score;
  result.easier_game = Math.abs(difference) < 0.5 ? 'equal' : difference > 0 ? 'white' : 'black';
  return result;
}

// [II.etap wym.1] Agregacja ROZDZIELNA: materiał (nieliniowa saturacja, własny
// wpływ 0.6) + sformalizowana dominacja pozycyjna (ważone normami kategorie,
// wpływ 0.4). Kategoria 'material' nie wchodzi już do sumy pozycyjnej — jej waga
// fazowa pozostaje w tablicy wag TYLKO jako informacja procentowa w UI.
// Rozróżnienie trzech rodzajów przewagi raportuje evaluation.advantage_profile:
//   material  — nasycona różnica materiału,
//   quality   — jakość figur (aktywność, placówki, współdziałanie),
//   positional— reszta dominacji pozycyjnej.
function aggregate(ctx, categories) {
  const weights = blendedWeights(ctx);
  const model = HEURISTIC_CONFIG.materialModel;
  let posSum = 0;
  let posWeight = 0;
  const norms = {};
  const contribs = [];
  for (const [name, category] of Object.entries(categories)) {
    if (!HEURISTIC_CONFIG.enabled[name] || name === 'material') continue;
    const weight = weights[name] || 0;
    posWeight += weight;
    const scale = HEURISTIC_CONFIG.categoryScale[name] || 3;
    const norm = clamp((category.white - category.black) / scale, -1, 1);
    norms[name] = norm;
    posSum += norm * weight;
  }
  const posComponent = posWeight ? clamp(posSum / posWeight, -1, 1) : 0;
  for (const [name] of Object.entries(categories)) {
    if (name === 'material') continue;
    const effectiveWeight = ((weights[name] || 0) / (posWeight || 1)) * model.positionalInfluence;
    contribs.push({ name, contribution: (norms[name] || 0) * effectiveWeight, weightPct: effectiveWeight * 100 });
  }
  const matDiff = material(ctx, 'w') - material(ctx, 'b');
  const matComponent = clamp(matDiff / (Math.abs(matDiff) + model.saturationK), -1, 1);
  contribs.push({ name: 'material', contribution: matComponent * model.materialInfluence, weightPct: model.materialInfluence * 100 });
  const whiteScore = clamp(matComponent * model.materialInfluence + posComponent * model.positionalInfluence, -1, 1);
  const absolute = Math.abs(whiteScore);
  const advantage = absolute < 0.08 ? 'equal' : whiteScore > 0 ? 'white' : 'black';
  const advantageLevel = absolute <= 0.20 ? 'slight' : absolute <= 0.42 ? 'moderate' : absolute <= 0.62 ? 'strong' : 'decisive';
  contribs.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  const keyFactors = contribs.filter((factor) => Math.abs(factor.contribution) > 0.01).slice(0, 4).map((factor) => {
    const names = { material: 'Materiał', piece_activity: 'Aktywność figur', king_safety: 'Bezpieczeństwo króla', pawn_structure: 'Struktura pionowa', center_and_space: 'Centrum i przestrzeń', initiative: 'Inicjatywa', piece_coordination: 'Współpraca figur', weak_squares: 'Słabe pola i placówki', endgame_potential: 'Potencjał końcówki' };
    const leader = factor.contribution > 0 ? 'Białe' : 'Czarne';
    return `${names[factor.name]}: przewaga ${leader} (wpływ ${Math.abs(factor.contribution).toFixed(2)}, waga ${Math.round(factor.weightPct)}%).`;
  });
  const quality = clamp(((norms.piece_activity || 0) + (norms.weak_squares || 0) + (norms.piece_coordination || 0)) / 3, -1, 1);
  return { whiteScore: round(whiteScore), advantage, advantageLevel, keyFactors, materialComponent: round(matComponent), positionalComponent: round(posComponent), qualityComponent: round(quality), materialDiff: matDiff };
}

export function calculateHeuristicEvaluation(fen, options = {}) {
  const position = parsePosition(fen);
  const ply = options.ply ?? 0;
  const tactical = options.tactical || calculateTacticalStats(fen);
  const tension = options.tension || calculateTensionStats(fen, null, ply);
  const ctx = { ...position, ply, tactical, tension };
  if (options.phase && HEURISTIC_CONFIG.weights[options.phase]) {
    // wymuszenie fazy przez wywołującego: czysty mix jednoznakowy
    ctx.__phaseMix = { density: 0, opening: options.phase === 'opening' ? 1 : 0, middlegame: options.phase === 'middlegame' ? 1 : 0, endgame: options.phase === 'endgame' ? 1 : 0, label: options.phase };
  } else {
    phaseMix(ctx);
  }
  ctx.phase = ctx.__phaseMix.label;
  const weights = blendedWeights(ctx);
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
  const aggregated = aggregate(ctx, categories);
  let posWeightTotal = 0;
  for (const name of Object.keys(categories)) if (name !== 'material') posWeightTotal += weights[name] || 0;
  for (const [name, category] of Object.entries(categories)) {
    const effective = name === 'material'
      ? HEURISTIC_CONFIG.materialModel.materialInfluence
      : ((weights[name] || 0) / (posWeightTotal || 1)) * HEURISTIC_CONFIG.materialModel.positionalInfluence;
    category.weight = Math.round(effective * 100);
  }
  const mateSide = ['w', 'b'].find((side) => side === position.turn &&
    (tactical.sides?.[side]?.metrics?.check1?.details || []).some((item) => item.mate));
  if (mateSide) {
    aggregated.advantage = mateSide === 'w' ? 'white' : 'black';
    aggregated.advantageLevel = 'decisive';
    aggregated.whiteScore = round(mateSide === 'w' ? 0.95 : -0.95);
    aggregated.keyFactors = [
      `Mat w 1 ruchu: przewaga ${mateSide === 'w' ? 'Białe' : 'Czarne'} (wpływ 1.00, waga 100%).`,
      ...aggregated.keyFactors,
    ].slice(0, 4);
  }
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
      mate_in_1: Boolean(mateSide),
      white_score: aggregated.whiteScore,
      black_score: round(-aggregated.whiteScore),
      confidence,
      phase: ctx.phase,
      // [II.etap] rozróżnienie rodzajów przewagi + skład fazowy (dane dodatkowe)
      material_balance: aggregated.materialDiff,
      positional_score: aggregated.positionalComponent,
      advantage_profile: {
        material: aggregated.materialComponent,
        quality: aggregated.qualityComponent,
        positional: aggregated.positionalComponent,
      },
      phase_mix: { opening: ctx.__phaseMix.opening, middlegame: ctx.__phaseMix.middlegame, endgame: ctx.__phaseMix.endgame },
    },
    playability: play,
    categories,
    strategic_plans: plans,
    key_factors: aggregated.keyFactors,
    summary,
  };
}

export const computeHeuristicEvaluation = calculateHeuristicEvaluation;
