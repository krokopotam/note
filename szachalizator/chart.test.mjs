import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChartPoints,
  chartPointCp,
  cpToWinPct,
  cpToPlot,
  expectedFromWdl,
  expectedToCp,
  formatCp,
  lc0WhiteAfter,
  moveLabel,
  plotToCp,
  stockfishCpAfter,
} from './chart.js';

test('WDL is converted to a white-perspective chart series', () => {
  assert.equal(expectedFromWdl([500, 250, 250]), 0.625);
  const result = {
    initial: { stockfish_white: 0.5, maia_white: 0.5, lc0_white: 0.5 },
    plies: [
      {
        ply: 1, san: 'e4', mover: 'white', expected_after: 0.6,
        maia_after: { white_expected_score: 0.55 },
        lc0_after: { multipv: [{ wdl: [200, 200, 600] }] },
      },
      {
        ply: 2, san: 'e5', mover: 'black', expected_after: 0.4,
        maia_after: { white_expected_score: 0.45 },
        lc0_after: { multipv: [{ wdl: [800, 100, 100] }] },
      },
    ],
  };
  const points = buildChartPoints(result);
  assert.equal(points.length, 3);
  assert.deepEqual(points.map((point) => point.ply), [0, 1, 2]);
  assert.equal(points[0].stockfish, 0.5);
  assert.equal(points[1].stockfish, 0.6);
  assert.equal(points[2].stockfish, 0.6);
  assert.equal(points[1].maia, 0.55);
  assert.ok(Math.abs(points[1].lc0 - 0.7) < 1e-9);
  assert.equal(points[2].lc0, 0.85);
  assert.deepEqual(points.map((point) => moveLabel(point.ply)), ['start', '1.', '1...']);
});

test('old results can supply initial Maia and Lc0 values from before data', () => {
  const points = buildChartPoints({
    plies: [{
      ply: 1, san: 'e4', mover: 'white', expected_before: 0.5, expected_after: 0.6,
      maia_before: { white_expected_score: 0.52 },
      maia_after: { white_expected_score: 0.55 },
      lc0_before: { multipv: [{ wdl: [500, 250, 250] }] },
      lc0_after: { multipv: [{ wdl: [500, 250, 250] }] },
    }],
  });
  assert.equal(points[0].maia, 0.52);
  assert.equal(points[0].lc0, 0.625);
  assert.equal(points[1].lc0, 0.375);
});

test('move labels distinguish white and black plies', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(moveLabel), ['start', '1.', '1...', '2.', '2...']);
});

test('expectedToCp is symmetric, monotonic and null-safe', () => {
  assert.equal(expectedToCp(0.5), 0);
  assert.equal(expectedToCp(0.75), expectedToCp(0.25) * -1);
  assert.ok(expectedToCp(0.9) > expectedToCp(0.75));
  assert.ok(expectedToCp(0.99) > expectedToCp(0.9));
  assert.equal(expectedToCp(null), null);
  assert.equal(expectedToCp(2), null);
  // Saturacja WDL nie daje Infinity: skrajne p sa clippowane.
  assert.ok(Math.abs(expectedToCp(1)) < 5000);
  assert.ok(Math.abs(expectedToCp(0)) < 5000);
});

test('new analysis results use the same CP to Win% scale as the panel', () => {
  assert.equal(cpToWinPct(0), 0.5);
  assert.ok(Math.abs(cpToWinPct(400) - 1 / (1 + Math.exp(-1))) < 1e-12);
  const ply = {
    ply: 1, san: 'e4', mover: 'white', score_scale: 'cp_logistic_400', expected_after: 0.6,
    stockfish_after: { multipv: [{ score_cp: 999, wdl: [999, 1, 0] }] },
  };
  assert.equal(stockfishCpAfter(ply), expectedToCp(0.6));
});

test('Lc0 uses CP when it is available instead of mixing raw WDL', () => {
  const ply = {
    ply: 1, mover: 'white',
    lc0_after: { multipv: [{ score_cp: 400, wdl: [0, 0, 1000] }] },
  };
  assert.equal(lc0WhiteAfter(ply), cpToWinPct(-400));
});

test('cp plot scale round-trips and expands the extremes', () => {
  for (const cp of [-1600, -800, -200, 0, 200, 800, 1600]) {
    assert.ok(Math.abs(plotToCp(cpToPlot(cp)) - cp) < 1e-6);
  }
  assert.equal(cpToPlot(null), null);
  assert.equal(plotToCp(null), null);
  // Skala log spłaszcza duże wartości względem liniowej, ale je rozróżnia.
  assert.ok(cpToPlot(1600) - cpToPlot(800) < cpToPlot(800) - cpToPlot(0));
  assert.ok(cpToPlot(30000) === cpToPlot(1600)); // mat clippowany do krawędzi
});

test('stockfishCpAfter uses score_cp with the correct white perspective', () => {
  // Po ruchu białych czarne są na ruchu: score_cp +80 dla czarnego = -80 dla białych.
  const afterWhiteMove = {
    ply: 1, san: 'e4', mover: 'white', expected_after: 0.6,
    stockfish_after: { multipv: [{ score_cp: 80, wdl: [600, 200, 200] }] },
  };
  assert.equal(stockfishCpAfter(afterWhiteMove), -80);
  // Po ruchu czarnych białe są na ruchu: score_cp +80 dla białego = +80 dla białych.
  const afterBlackMove = {
    ply: 2, san: 'e5', mover: 'black', expected_after: 0.4,
    stockfish_after: { multipv: [{ score_cp: 80, wdl: [600, 200, 200] }] },
  };
  assert.equal(stockfishCpAfter(afterBlackMove), 80);
  // Mat z perspektywy strony do ruchu też jest obracany.
  const mate = {
    ply: 1, san: 'e4', mover: 'white',
    stockfish_after: { multipv: [{ mate: -4, wdl: [0, 0, 1000] }] },
  };
  assert.equal(stockfishCpAfter(mate), 30000);
  // Brak score_cp/mate: fallback z WDL.
  const fallback = {
    ply: 1, san: 'e4', mover: 'white', expected_after: 0.75,
    stockfish_after: { multipv: [{ wdl: [750, 100, 150] }] },
  };
  assert.equal(stockfishCpAfter(fallback), expectedToCp(0.75));
});

test('chartPointCp and formatCp serve both the chart and the thermometer', () => {
  const point = { stockfish: 0.6, stockfish_cp: 120, maia: 0.55, lc0: null };
  assert.equal(chartPointCp(point, 'stockfish'), 120); // woli score_cp
  assert.equal(chartPointCp(point, 'maia'), expectedToCp(0.55));
  assert.equal(chartPointCp(point, 'lc0'), null);
  assert.equal(chartPointCp({}, 'stockfish'), null);
  assert.equal(formatCp(0), '0 cp');
  assert.equal(formatCp(120), '+120 cp');
  assert.equal(formatCp(-80), '-80 cp');
  assert.equal(formatCp(null), '—');
  assert.equal(formatCp(30000), 'mat białych');
  assert.equal(formatCp(-30000), 'mat czarnych');
});

test('buildChartPoints exposes stockfish_cp for every point', () => {
  const points = buildChartPoints({
    initial: { stockfish_white: 0.5, maia_white: 0.5, lc0_white: 0.5 },
    plies: [
      {
        ply: 1, san: 'e4', mover: 'white', expected_after: 0.6,
        stockfish_after: { multipv: [{ score_cp: -120, wdl: [600, 200, 200] }] },
        maia_after: { white_expected_score: 0.55 },
        lc0_after: { multipv: [{ wdl: [200, 200, 600] }] },
      },
    ],
  });
  assert.equal(points[0].stockfish_cp, 0);
  assert.equal(points[1].stockfish_cp, 120);
  // Pola WDL zostają nietknięte dla kompatybilności.
  assert.equal(points[1].stockfish, 0.6);
});
