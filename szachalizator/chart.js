export function expectedFromWdl(wdl) {
  if (!wdl) return null;
  const values = Array.isArray(wdl) ? wdl : [wdl.W, wdl.D, wdl.L];
  const [win, draw, loss] = values.map(Number);
  if (![win, draw, loss].every(Number.isFinite)) return null;
  const total = win + draw + loss;
  if (total <= 0) return null;
  return (win + 0.5 * draw) / total;
}

function engineVariantWinPct(variant) {
  if (Number.isFinite(variant?.score_cp)) return cpToWinPct(variant.score_cp);
  if (Number.isFinite(variant?.mate)) return variant.mate > 0 ? 1 : 0;
  return expectedFromWdl(variant?.wdl);
}

function bestEngineScore(engineResult) {
  let best = null;
  for (const variant of engineResult?.multipv || []) {
    const value = engineVariantWinPct(variant);
    if (value != null && (best == null || value > best)) best = value;
  }
  return best == null ? engineVariantWinPct(engineResult) : best;
}

function whiteFromSideToMove(value, turn) {
  if (!Number.isFinite(value)) return null;
  return turn === 'black' ? 1 - value : value;
}

function afterTurn(ply) {
  if (ply?.position_only) return ply.fen?.split(' ')[1] === 'b' ? 'black' : 'white';
  return ply?.mover === 'white' ? 'black' : 'white';
}

export function stockfishWhiteBefore(ply) {
  if (Number.isFinite(ply?.expected_before)) {
    return ply.mover === 'black' ? 1 - ply.expected_before : ply.expected_before;
  }
  return whiteFromSideToMove(bestEngineScore(ply?.stockfish_before), ply?.mover);
}

export function stockfishWhiteAfter(ply) {
  if (Number.isFinite(ply?.expected_after)) {
    return ply.mover === 'black' ? 1 - ply.expected_after : ply.expected_after;
  }
  return whiteFromSideToMove(bestEngineScore(ply?.stockfish_after), afterTurn(ply));
}

export function lc0WhiteBefore(ply) {
  return whiteFromSideToMove(bestEngineScore(ply?.lc0_before), ply?.mover);
}

export function lc0WhiteAfter(ply) {
  return whiteFromSideToMove(bestEngineScore(ply?.lc0_after), afterTurn(ply));
}

export function maiaWhiteBefore(ply) {
  const value = ply?.maia_before?.white_expected_score;
  return Number.isFinite(value) ? value : null;
}

export function maiaWhiteAfter(ply) {
  const value = ply?.maia_after?.white_expected_score;
  return Number.isFinite(value) ? value : null;
}

// Przewaga w centypionach. Stockfish podaje score_cp z pelna gradacja (nawet
// przy matach), a Maia/Lc0 tylko WDL, wiec dla nich odwracamy p -> cp logarytmicznie.
// Wszystkie wartosci sa z perspektywy bialych; MATE_CP oznacza mat i jest czytany
// w caption jako "mat", a na wykresie clippowany do krawedzi skali.
export const MATE_CP = 30000;
export const CP_PLOT_LIMIT = 1600;

export function expectedToCp(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) return null;
  const p = Math.min(0.9999, Math.max(0.0001, value));
  return Math.round(400 * Math.log(p / (1 - p)));
}

export function cpToWinPct(cp) {
  if (!Number.isFinite(cp)) return null;
  if (cp >= MATE_CP) return 1;
  if (cp <= -MATE_CP) return 0;
  return 1 / (1 + Math.exp(-cp / 400));
}

function sideToMoveCpToWhite(cp, turn) {
  if (!Number.isFinite(cp)) return null;
  return turn === 'black' ? -cp : cp;
}

export function stockfishCpAfter(ply) {
  if (ply?.score_scale === 'cp_logistic_400') return expectedToCp(stockfishWhiteAfter(ply));
  if (ply?.position_only) return expectedToCp(stockfishWhiteAfter(ply));
  const best = ply?.stockfish_after?.multipv?.[0];
  const turn = afterTurn(ply);
  if (best && Number.isFinite(best.score_cp)) return sideToMoveCpToWhite(best.score_cp, turn);
  if (best && Number.isFinite(best.mate) && best.mate !== 0) {
    return sideToMoveCpToWhite(best.mate > 0 ? MATE_CP : -MATE_CP, turn);
  }
  return expectedToCp(stockfishWhiteAfter(ply));
}

// Nieliniowa skala y: asinh-podobna, rozciaga krańce, wiec +400/+1200/+3000 cp
// nie zlewaja sie w jedna linie przy 100% tak jak w skali WDL.
export function cpToPlot(cp) {
  if (!Number.isFinite(cp)) return null;
  const clamped = Math.max(-CP_PLOT_LIMIT, Math.min(CP_PLOT_LIMIT, cp));
  return Math.sign(clamped) * Math.log1p(Math.abs(clamped) / 100);
}

export function plotToCp(value) {
  if (!Number.isFinite(value)) return null;
  return Math.sign(value) * Math.expm1(Math.abs(value)) * 100;
}

// Wspolne przeliczenia dla wykresu i termometru silnikow: cp z perspektywy bialych.
export function chartPointCp(point, key) {
  if (key === 'stockfish' && Number.isFinite(point?.stockfish_cp)) return point.stockfish_cp;
  return expectedToCp(point?.[key]);
}

export function formatCp(cp) {
  if (!Number.isFinite(cp)) return '—';
  if (Math.abs(cp) >= MATE_CP) return cp > 0 ? 'mat białych' : 'mat czarnych';
  const rounded = Math.round(cp);
  return `${rounded > 0 ? '+' : ''}${rounded} cp`;
}

export function moveLabel(ply) {
  if (ply === 0) return 'start';
  return `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'}`;
}

export function buildChartPoints(result) {
  const plies = result?.plies || [];
  if (!plies.length) return [];
  const first = plies.find((ply) => !ply.position_only) || plies[0];
  const initial = result.initial || {};
  const points = [{
    ply: 0,
    san: 'start',
    stockfish: initial.stockfish_white ?? (first ? stockfishWhiteBefore(first) : null),
    stockfish_cp: expectedToCp(initial.stockfish_white ?? (first ? stockfishWhiteBefore(first) : null)),
    maia: initial.maia_white ?? (first ? maiaWhiteBefore(first) : null),
    lc0: initial.lc0_white ?? (first ? lc0WhiteBefore(first) : null),
  }];

  for (const ply of plies) {
    if (ply.position_only) {
      points[0] = {
        ...points[0],
        stockfish: stockfishWhiteAfter(ply) ?? points[0].stockfish,
        stockfish_cp: expectedToCp(stockfishWhiteAfter(ply)) ?? points[0].stockfish_cp,
        maia: maiaWhiteAfter(ply) ?? points[0].maia,
        lc0: lc0WhiteAfter(ply) ?? points[0].lc0,
      };
      continue;
    }
    points.push({
      ply: ply.ply,
      san: ply.san,
      stockfish: stockfishWhiteAfter(ply),
      stockfish_cp: stockfishCpAfter(ply),
      maia: maiaWhiteAfter(ply),
      lc0: lc0WhiteAfter(ply),
    });
  }
  return points;
}
