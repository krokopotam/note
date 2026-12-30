import assert from 'node:assert/strict';
import { calculateTacticalStats, TACTICAL_METRICS } from './tactical-stats.js';

const fixtures = [
  {
    name: 'szach w 1 ruchu',
    fen: '4k3/8/8/8/8/8/7R/K7 w - - 0 1',
    side: 'w', metric: 'check1',
    verify: (metric) => {
      assert.ok(metric.value >= 1);
      assert.ok(metric.details.some((item) => item.san === 'Re2+'));
      assert.ok(metric.details.every((item) => item.checkingSquares.length > 0));
    },
  },
  {
    name: 'niedostatecznie broniona figura',
    fen: '3rk3/8/8/3q4/8/2N1N3/8/K7 w - - 0 1',
    side: 'w', metric: 'hanging',
    verify: (metric) => {
      assert.equal(metric.value, 1);
      assert.equal(metric.details[0].status, 'niedostatecznie broniona');
      assert.equal(metric.details[0].attackers.length, 2);
      assert.equal(metric.details[0].defenders.length, 1);
    },
  },
  {
    name: 'unikalne figury grożące zbiciem',
    fen: '4k3/8/8/3q4/R6r/2N5/8/K7 w - - 0 1',
    side: 'w', metric: 'attackers',
    verify: (metric) => {
      assert.equal(metric.value, 2);
      assert.equal(metric.targetCount, 2);
      assert.equal(metric.hangingCount, 2);
      assert.equal(metric.hangingTargets.length, 2);
      assert.equal(metric.capturableCount, 2);
      assert.equal(metric.capturableTargets.length, 2);
      assert.equal(metric.vulnerableCount, 2);
      assert.equal(metric.vulnerableTargets.length, 2);
      assert.ok(metric.details.every((item) => item.hangingTargets.length === item.targets.length));
      assert.ok(metric.details.every((item) => item.capturableTargets.length === item.targets.length));
      assert.ok(metric.details.some((item) => item.text.startsWith('Sc3')));
      assert.ok(metric.details.some((item) => item.text.startsWith('Wa4')));
    },
  },
  {
    name: 'szach z odsłony',
    fen: '4k3/8/8/8/8/8/4N3/K3R3 w - - 0 1',
    side: 'w', metric: 'discovered',
    verify: (metric) => {
      assert.equal(metric.value, 1);
      assert.ok(metric.details[0].examples.length >= 1);
      assert.ok(metric.details[0].examples.every((item) => /[+#]$/.test(item.san)));
    },
  },
  {
    name: 'widełki',
    fen: '4k3/1q6/8/8/4N3/8/8/K7 w - - 0 1',
    side: 'w', metric: 'forks',
    verify: (metric) => {
      assert.ok(metric.value >= 1);
      const fork = metric.details.find((item) => item.san === 'Nd6+');
      assert.ok(fork);
      assert.deepEqual(fork.targets.map((square) => `${'abcdefgh'[square % 8]}${Math.floor(square / 8) + 1}`).sort(), ['b7', 'e8']);
      assert.equal(fork.risky, false);
    },
  },
  {
    name: 'uwiązana figura',
    fen: 'k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1',
    side: 'w', metric: 'pinned',
    verify: (metric) => {
      assert.ok(metric.value >= 1);
      assert.ok(metric.details.some((item) => item.reasons.includes('związana')));
    },
  },
];

for (const fixture of fixtures) {
  const stats = calculateTacticalStats(fixture.fen);
  fixture.verify(stats.sides[fixture.side].metrics[fixture.metric]);
  console.log(`\n${fixture.name}\nFEN: ${fixture.fen}`);
  for (const side of ['w', 'b']) {
    const sideStats = stats.sides[side];
    const values = TACTICAL_METRICS.map((key) => `${key}=${sideStats.metrics[key].value}`).join(' ');
    console.log(`${sideStats.name} (${sideStats.onMove ? 'na ruchu' : 'potencjalne'}, ${sideStats.mode === 'legal' ? 'legalne' : 'pseudo-legalne'}): ${values}`);
  }
  const detected = stats.sides[fixture.side].metrics[fixture.metric];
  console.log(`Wykryto (${fixture.metric}): ${detected.details.map((item) => item.text).join(' | ')}`);
}

const underdefendedAttack = calculateTacticalStats(fixtures[1].fen);
assert.equal(underdefendedAttack.sides.w.metrics.attackers.targetCount, 1);
assert.equal(underdefendedAttack.sides.w.metrics.attackers.hangingCount, 0);
assert.deepEqual(underdefendedAttack.sides.w.metrics.attackers.hangingTargets, []);
assert.equal(underdefendedAttack.sides.w.metrics.attackers.capturableCount, 1);
assert.equal(underdefendedAttack.sides.w.metrics.attackers.capturableTargets.length, 1);
assert.equal(underdefendedAttack.sides.w.metrics.attackers.vulnerableCount, 1);

const defendedAttack = calculateTacticalStats('3rk3/8/8/3q4/8/2N5/8/K7 w - - 0 1');
assert.equal(defendedAttack.sides.w.metrics.attackers.targetCount, 1);
assert.equal(defendedAttack.sides.w.metrics.attackers.capturableCount, 1);
assert.equal(defendedAttack.sides.w.metrics.attackers.vulnerableCount, 1, 'skoczek bijący bronioną hetman jest opłacalny wartościowo');
assert.equal(defendedAttack.sides.w.metrics.attackers.hangingCount, 0);
assert.ok(defendedAttack.sides.w.metrics.hanging.weakerDetails.length >= 1);

const mateInOne = calculateTacticalStats('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
assert.ok(mateInOne.sides.w.metrics.check1.details.some((item) => item.san === 'Ra8#' && item.mate));
assert.equal(mateInOne.sides.w.metrics.check1.mateCount, 1);

const safeCheck = calculateTacticalStats('4k3/8/8/8/8/8/r6R/7K w - - 0 1');
assert.equal(safeCheck.sides.w.metrics.check1.details.find((item) => item.san === 'Re2+').safe, false);
assert.equal(safeCheck.sides.w.metrics.check1.details.find((item) => item.san === 'Rh8+').safe, true);

const promotion = calculateTacticalStats('4k3/6P1/8/8/8/8/8/K7 w - - 0 1');
assert.deepEqual(promotion.sides.w.metrics.check1.details.map((item) => item.san), ['g8=Q+', 'g8=R+']);

const doubleCheck = calculateTacticalStats('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1');
assert.equal(doubleCheck.sides.w.metrics.discovered.details[0].doubleCheck, true);

const criticalDefender = calculateTacticalStats('7k/8/8/1p6/Q7/2N5/8/R6K w - - 0 1');
const overloaded = criticalDefender.sides.w.metrics.pinned.details.find((item) => item.reasons.some((reason) => reason.startsWith('broni a4')));
assert.ok(overloaded);
assert.equal(overloaded.geometric, false, 'przeciążony obrońca nie jest prawdziwym związaniem');
assert.ok(!criticalDefender.sides.w.metrics.pinned.geometricPinnedSquares.includes(overloaded.square));
assert.ok(criticalDefender.sides.w.metrics.pinned.overloadedSquares.includes(overloaded.square));
assert.ok(criticalDefender.sides.b.metrics.hanging.weakerDetails.length > 0);

const riskyFork = calculateTacticalStats('4k3/1qp5/8/8/4N3/8/8/K7 w - - 0 1');
assert.equal(riskyFork.sides.w.metrics.forks.value, 0);
assert.ok(riskyFork.sides.w.metrics.forks.riskyDetails.some((item) => item.san === 'Nd6+' && item.risky));
console.log('\ndodatkowe reguły: bezpieczny/ryzykowny szach, promocja, podwójny szach, obrońca i ryzykowne widełki: OK');

const edgeFen = '4r2k/r7/8/8/8/8/R7/4K3 w - - 0 1';
const edge = calculateTacticalStats(edgeFen);
assert.equal(edge.turnInCheck, true);
assert.equal(edge.sides.w.inCheck, true);
assert.equal(edge.sides.w.onMove, true);
assert.equal(edge.sides.b.onMove, false);
assert.equal(edge.sides.b.mode, 'pseudo');
assert.equal(edge.sides.b.ep, null);
assert.ok(edge.sides.b.metrics.hanging.value >= 1);
assert.ok(edge.sides.b.metrics.attackers.value >= 1);
for (const side of ['w', 'b']) {
  for (const key of TACTICAL_METRICS) assert.ok(Number.isInteger(edge.sides[side].metrics[key].value));
}
console.log(`\nprzypadek brzegowy: strona na ruchu w szachu\nFEN: ${edgeFen}`);
for (const side of ['w', 'b']) {
  const sideStats = edge.sides[side];
  const values = TACTICAL_METRICS.map((key) => `${key}=${sideStats.metrics[key].value}`).join(' ');
  console.log(`${sideStats.name} (${sideStats.onMove ? 'na ruchu' : 'potencjalne'}, ${sideStats.mode === 'legal' ? 'legalne' : 'pseudo-legalne'}): ${values}`);
}
console.log('Obsługa szacha: bez wyjątku; en passant strony potencjalnej: zerowane.');

const epFen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
const epStats = calculateTacticalStats(epFen);
assert.equal(epStats.sides.w.ep, 43);
assert.equal(epStats.sides.b.ep, null);

const controlFen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
const control = calculateTacticalStats(controlFen);
for (const side of ['w', 'b']) {
  for (const key of TACTICAL_METRICS) assert.equal(control.sides[side].metrics[key].value, 0);
}
console.log(`\nkontrola bez groźb: ${controlFen}`);
console.log('OK: 6 metryk, oba kolory, en passant, szach i brak fałszywych trafień.');
