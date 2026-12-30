import assert from 'node:assert/strict';
import { calculateHeuristicEvaluation, HEURISTIC_CONFIG } from './heuristic-eval.js';

const fixtures = [
  ['pozycja wyjściowa', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 0],
  ['przestrzeń bez przewagi materiału', 'rnbqkbnr/pppppppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 1', 1],
  ['para gońców', 'r1bqk1nr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKB1R w KQkq - 0 1', 1],
  ['silny skoczek na placówce', '4k3/2p1p3/8/3N4/2P1P3/8/8/4K3 w - - 0 1', 10],
  ['atak na króla', 'r3k3/8/8/7Q/8/8/8/4K3 b - - 0 1', 10],
  ['słaba struktura pionowa', '4k3/pp6/8/8/2P5/P7/P7/4K3 w - - 0 1', 10],
  ['przewaga materiału przy słabej aktywności', '4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1', 10],
  ['silny pion wolny w końcówce', '2b1k3/8/8/Pp1p1p1p/4K3/8/8/R7 b - - 0 40', 40],
  ['inicjatywa przy równym materiale', '3qk3/8/8/3pp3/3PP3/2N5/4n3/3QK3 w - - 0 1', 10],
];
const categoryNames = ['material', 'piece_activity', 'king_safety', 'pawn_structure', 'center_and_space', 'initiative', 'piece_coordination', 'weak_squares', 'endgame_potential'];
const results = [];

for (const [name, fen, ply] of fixtures) {
  const result = calculateHeuristicEvaluation(fen, { ply });
  results.push({ name, fen, result });
  assert.deepEqual(Object.keys(result.categories), categoryNames);
  assert.ok(Number.isFinite(result.evaluation.white_score));
  assert.ok(Math.abs(result.evaluation.black_score + result.evaluation.white_score) < 1e-9);
  assert.ok(result.evaluation.confidence >= 0.5 && result.evaluation.confidence <= 0.95);
  assert.ok(result.playability.white.score >= 0 && result.playability.white.score <= 10);
  assert.ok(result.playability.black.score >= 0 && result.playability.black.score <= 10);
  assert.ok(Array.isArray(result.strategic_plans.white) && Array.isArray(result.strategic_plans.black));
  assert.ok(Array.isArray(result.key_factors));
  assert.ok(result.summary.length > 0);
  for (const category of Object.values(result.categories)) {
    assert.ok(Array.isArray(category.details));
    assert.ok(category.details.every((detail) => typeof detail.text === 'string' && detail.text.length > 0));
  }
  const repeated = calculateHeuristicEvaluation(fen, { ply });
  assert.equal(JSON.stringify(repeated), JSON.stringify(result), `Niedeterministyczny wynik: ${name}`);
  console.log(`\n${name}\nFEN: ${fen}\n${result.summary}\nWynik: białe ${result.evaluation.white_score}, czarne ${result.evaluation.black_score}; łatwiejsza gra: ${result.playability.easier_game}`);
  console.log(`Plany białych: ${result.strategic_plans.white.join(', ') || 'brak'}; czarnych: ${result.strategic_plans.black.join(', ') || 'brak'}`);
}

const [opening, space, bishops, outpost, king, weak, material, passed, initiative] = results.map((item) => item.result);
assert.equal(opening.evaluation.advantage, 'equal');
assert.equal(space.categories.material.white, space.categories.material.black);
assert.ok(space.categories.center_and_space.white > space.categories.center_and_space.black);
assert.equal(bishops.categories.material.white, bishops.categories.material.black);
assert.ok(bishops.categories.endgame_potential.details.some((item) => item.text.includes('Białe') && item.text.includes('para gońców tak')));
assert.ok(bishops.categories.endgame_potential.details.some((item) => item.text.includes('Czarne') && item.text.includes('para gońców nie')));
assert.ok(outpost.categories.weak_squares.details.some((item) => item.text.includes('Białe') && item.text.includes('d5')));
assert.ok(outpost.strategic_plans.white.includes('Zajęcie placówki skoczkiem'));
assert.ok(king.categories.king_safety.details.some((item) => item.text.includes('Czarne') && item.text.includes('szach tak')));
assert.ok(king.strategic_plans.white.includes('Atak na króla'));
assert.ok(weak.categories.pawn_structure.details.some((item) => item.text.includes('Białe') && (item.text.includes('izolowany') || item.text.includes('zdublowany'))));
assert.ok(material.categories.material.white > material.categories.material.black);
assert.equal(material.playability.easier_game, 'black');
assert.equal(passed.evaluation.phase, 'endgame');
assert.ok(passed.categories.endgame_potential.details.some((item) => item.text.includes('Białe') && item.text.includes('piony wolne 1')));
assert.ok(passed.strategic_plans.white.includes('Przeprowadzenie pionka wolnego'));
assert.equal(initiative.categories.material.white, initiative.categories.material.black);
assert.ok(initiative.categories.initiative.details.length >= 2);
for (const phase of ['opening', 'middlegame', 'endgame']) {
  assert.equal(Object.values(HEURISTIC_CONFIG.weights[phase]).reduce((sum, weight) => sum + weight, 0), 100);
}
{
  const passedAgainstWingPawn = calculateHeuristicEvaluation('4k3/8/7p/P7/8/8/8/4K3 w - - 0 1', { ply: 20 });
  assert.ok(passedAgainstWingPawn.categories.pawn_structure.details.some((item) => item.text.includes('Białe') && item.text.includes('pion wolny Pa5')),
    'Pa5 jest wolny mimo czarnego pionu h6 na innym skrzydle');
  assert.ok(passedAgainstWingPawn.categories.endgame_potential.white > passedAgainstWingPawn.categories.endgame_potential.black);
  const mate = calculateHeuristicEvaluation('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { ply: 20 });
  assert.equal(mate.evaluation.mate_in_1, true);
  assert.equal(mate.evaluation.advantage, 'white');
  assert.equal(mate.evaluation.advantage_level, 'decisive');
  const effective = Object.values(mate.categories).reduce((sum, category) => sum + category.weight, 0);
  assert.ok(effective >= 98 && effective <= 102, `efektywne wagi kategorii sumują się do ~100%: ${effective}`);
}
console.log('\nOK: 9 pozycji, 9 kategorii, determinizm, uzasadnienia, plany i wagi faz.');
