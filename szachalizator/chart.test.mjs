import assert from 'node:assert/strict';
import test from 'node:test';
import { buildChartPoints, expectedFromWdl, moveLabel } from './chart.js';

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
