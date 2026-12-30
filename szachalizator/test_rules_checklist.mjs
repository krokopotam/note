import assert from 'node:assert/strict';
import { CHESS_RULES, evaluateChessRules, STATUS_LABELS } from './rules-checklist.js';
import { calculateTacticalStats } from './tactical-stats.js';
import { calculateTensionStats } from './tension-stats.js';

const openingFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sharpFen = '4k3/q7/8/3pp3/3PP3/N1N5/4n3/R3K3 w - - 0 1';
const exchangeFen = '4k3/q7/8/3pP3/4P3/N1N5/4n3/R3K3 b - - 0 1';
const endgameFen = '2b1k3/8/8/Pp1p1p1p/4K3/8/8/R7 b - - 0 40';
const previousEndgameFen = '2b1k3/8/8/1p1p1p1p/P3K3/8/8/R7 w - - 0 39';
const checkFen = '4r2k/8/8/8/8/8/4R3/r3K3 w - - 0 1';

function context(fen, { prevFen = null, ply = 0, move = null, history = [] } = {}) {
  return {
    fen, prevFen, ply, move, moveHistory: history, analysis: null,
    tactical: calculateTacticalStats(fen),
    tension: calculateTensionStats(fen, prevFen, ply),
  };
}
function show(label, stats, ids) {
  console.log(`\n${label}\nFEN: ${stats.fen}\nFaza: ${stats.phaseLabel}; naruszenia=${stats.summary.violations}, uwagi=${stats.summary.warnings}, OK=${stats.summary.ok}, ręczne/brak silnika=${stats.summary.manual}`);
  for (const id of ids) {
    const item = stats.byId[id];
    console.log(`${id}: Białe=${item.w.status}${item.w.code ? `/${item.w.code}` : ''} — ${item.w.evidence} | Czarne=${item.b.status}${item.b.code ? `/${item.b.code}` : ''} — ${item.b.evidence}`);
  }
}

assert.equal(CHESS_RULES.length, 71);
assert.equal(new Set(CHESS_RULES.map((rule) => rule.id)).size, 71);
for (const rule of CHESS_RULES) {
  assert.ok(rule.id && rule.group && rule.phase && rule.mode && rule.title && rule.question && rule.hint);
  assert.equal(typeof rule.evaluate, 'function');
}

const opening = evaluateChessRules(context(openingFen));
assert.equal(opening.phase, 'opening');
show('1. debiut', opening, ['AAG-1', 'FIN-D1', 'FIN-D7', 'FIN-S10']);

const sharpMove = { san: 'g4', uci: 'g2g4', from: 'g2', to: 'g4', piece: 'p', color: 'w' };
const sharp = evaluateChessRules(context(sharpFen, { ply: 12, move: sharpMove, history: [sharpMove] }));
assert.equal(sharp.phase, 'middlegame');
assert.equal(sharp.byId['FIN-S10'].w.status, 'manual');
assert.equal(sharp.byId['FIN-S10'].w.code, 'no_engine');
assert.equal(sharp.byId['FIN-S10'].b.code, 'no_engine');
show('2. ostra gra środkowa', sharp, ['AAG-1', 'NIM-1', 'PRA-6', 'FIN-S10']);

const exchangeMove = { san: 'dxe5', uci: 'd4e5', from: 'd4', to: 'e5', piece: 'p', color: 'w', captured: 'p' };
const exchange = evaluateChessRules(context(exchangeFen, { prevFen: sharpFen, ply: 1, move: exchangeMove, history: [exchangeMove] }));
assert.ok(exchange.byId['PRA-1'].w.status === 'warning');
assert.ok(exchange.byId['PRA-1'].w.evidence.includes('-14'));
show('3. ruch rozładowujący napięcie', exchange, ['PRA-1', 'STE-2', 'FIN-D10']);

const endMove = { san: 'a5', uci: 'a4a5', from: 'a4', to: 'a5', piece: 'p', color: 'w' };
const endgame = evaluateChessRules(context(endgameFen, { prevFen: previousEndgameFen, ply: 40, move: endMove, history: [endMove] }));
assert.equal(endgame.phase, 'endgame');
assert.equal(endgame.byId['FIN-K2'].w.status, 'ok');
assert.equal(endgame.byId['FIN-K6'].b.status, 'warning');
assert.equal(endgame.byId['FIN-K9'].w.status, 'ok');
show('4. końcówka z pionem wolnym', endgame, ['FIN-K2', 'FIN-K6', 'FIN-K9', 'FIN-K3']);

const check = evaluateChessRules(context(checkFen, { ply: 8 }));
assert.equal(check.turn, 'w');
assert.ok(check.results.every((item) => ['w', 'b'].every((side) => item[side] && Object.hasOwn(STATUS_LABELS, item[side].status) && typeof item[side].evidence === 'string')));
show('5. pozycja z szachem', check, ['AAG-1', 'PRA-6']);

for (const stats of [opening, sharp, exchange, endgame, check]) {
  assert.equal(stats.results.length, 71);
  for (const item of stats.results) {
    for (const side of ['w', 'b']) {
      assert.ok(Object.hasOwn(STATUS_LABELS, item[side].status), `${item.id}/${side}: ${item[side].status}`);
      assert.ok(item[side].evidence.length > 0, `${item.id}/${side}: brak evidence`);
    }
  }
}
{
  const shieldFen = '4k3/8/8/8/8/8/3PPP2/4K3 w - - 0 1';
  const shield = evaluateChessRules(context(shieldFen, { ply: 20 }));
  assert.match(shield.byId['SIL-8'].w.evidence, /tarcza 3/, 'tarcza króla na e1 liczy piony d2/e2/f2');
  const movedKingFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1KNR w - - 0 10';
  const movedKing = evaluateChessRules(context(movedKingFen, { ply: 10 }));
  assert.equal(movedKing.byId['FIN-D7'].w.status, 'warning', 'król na f1 bez historii roszady nie jest uznany za zroszowanego');
  assert.match(movedKing.byId['FIN-D7'].w.evidence, /Roszada: brak/);
  const passedFen = '4k3/8/7p/P7/8/8/8/4K3 w - - 0 1';
  const passed = evaluateChessRules(context(passedFen, { ply: 20 }));
  assert.match(passed.byId['NIM-4'].w.evidence, /Pa5/);
}
console.log('\nOK: 71 reguł, 4 główne pozycje + szach, statusy, evidence, no_engine i Δ.');
