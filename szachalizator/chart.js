export function expectedFromWdl(wdl) {
  if (!wdl) return null;
  const values = Array.isArray(wdl) ? wdl : [wdl.W, wdl.D, wdl.L];
  const [win, draw, loss] = values.map(Number);
  if (![win, draw, loss].every(Number.isFinite)) return null;
  const total = win + draw + loss;
  if (total <= 0) return null;
  return (win + 0.5 * draw) / total;
}

function bestEngineScore(engineResult) {
  let best = null;
  for (const variant of engineResult?.multipv || []) {
    const value = expectedFromWdl(variant.wdl);
    if (value != null && (best == null || value > best)) best = value;
  }
  return best == null ? expectedFromWdl(engineResult?.wdl) : best;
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
    maia: initial.maia_white ?? (first ? maiaWhiteBefore(first) : null),
    lc0: initial.lc0_white ?? (first ? lc0WhiteBefore(first) : null),
  }];

  for (const ply of plies) {
    if (ply.position_only) {
      points[0] = {
        ...points[0],
        stockfish: stockfishWhiteAfter(ply) ?? points[0].stockfish,
        maia: maiaWhiteAfter(ply) ?? points[0].maia,
        lc0: lc0WhiteAfter(ply) ?? points[0].lc0,
      };
      continue;
    }
    points.push({
      ply: ply.ply,
      san: ply.san,
      stockfish: stockfishWhiteAfter(ply),
      maia: maiaWhiteAfter(ply),
      lc0: lc0WhiteAfter(ply),
    });
  }
  return points;
}
