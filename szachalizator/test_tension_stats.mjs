import assert from 'node:assert/strict';
import { calculateTensionStats, TENSION_CONFIG } from './tension-stats.js';

const quietFen = '4k3/8/8/3p4/3P4/8/8/4K3 w - - 0 1';
const sharpFen = '4k3/q7/8/3pp3/3PP3/N1N5/4n3/R3K3 w - - 0 1';
const exchangeFen = '4k3/q7/8/3pP3/4P3/N1N5/4n3/R3K3 b - - 0 1';
const checkPinFen = '4r2k/8/8/8/8/8/4R3/r3K3 w - - 0 1';

function printStats(label, stats) {
  console.log(`\n${label}\nFEN: ${stats.fen}`);
  for (const side of ['w', 'b']) {
    const item = stats.sides[side];
    const components = Object.entries(item.components).map(([key, value]) => `${key}:raw=${value.raw},n=${value.count ?? value.pairs ?? 0}`).join(' | ');
    console.log(`${item.name}: score=${item.score}/100 (${item.level}), raw=${item.raw}; ${components}`);
  }
  console.log(`Łącznie: score=${stats.total.score}/100 (${stats.total.level}), raw=${stats.total.raw}`);
  console.log(`Symetryczne: dźwignie=${stats.symmetric.pawnPairs} (centralne=${stats.symmetric.centralPawnPairs}), kontakty figur=${stats.symmetric.mutualPieceContacts}`);
  if (stats.delta.available) console.log(`Δ: total=${stats.delta.total}, białe=${stats.delta.white}, czarne=${stats.delta.black}, dźwignie=${stats.delta.pawnLevers}, kontakty=${stats.delta.mutualPieces} — ${stats.delta.label}`);
  else console.log('Δ: —');
}

const quiet = calculateTensionStats(quietFen);
assert.equal(quiet.total.level, 'Niskie');
assert.ok(quiet.total.score <= 24);
printStats('1. spokojna, zablokowana pozycja', quiet);

const sharp = calculateTensionStats(sharpFen);
assert.ok(sharp.total.score >= 50);
assert.ok(['Wysokie', 'Krytyczne'].includes(sharp.total.level));
assert.ok(Math.abs(sharp.sides.w.score - sharp.sides.b.score) >= 3);
assert.ok(sharp.symmetric.pawnPairs >= 2);
assert.ok(sharp.symmetric.centralPawnPairs >= 2);
assert.ok(sharp.symmetric.mutualPieceContacts >= 1);
assert.ok(sharp.sides.w.components.xray.count >= 1);
assert.ok(sharp.sides.b.components.xray.count >= 1);
printStats('2. ostra gra środkowa', sharp);
for (const side of ['w', 'b']) {
  for (const detail of sharp.sides[side].components.contested.details) {
    const shared = sharp.contestedSquares.find((item) => item.square === detail.square);
    const names = (squares) => squares.map((square) => `${'abcdefgh'[square % 8]}${Math.floor(square / 8) + 1}`).join(', ');
    assert.ok(detail.text.includes(`białe: ${names(shared.whiteAttackers)}`));
    assert.ok(detail.text.includes(`czarne: ${names(shared.blackAttackers)}`));
  }
}

const beforeExchange = calculateTensionStats(sharpFen);
const afterExchange = calculateTensionStats(exchangeFen, beforeExchange.fen, 1);
assert.equal(afterExchange.delta.available, true);
assert.ok(afterExchange.delta.total <= -6);
assert.equal(afterExchange.delta.label, 'rozładowuje napięcie');
assert.ok(afterExchange.delta.pawnLevers < 0);
assert.ok(afterExchange.delta.rawTotal < 0);
printStats('3a. przed wymianą', beforeExchange);
printStats('3b. po wymianie rozładowującej centrum', afterExchange);

const checkPin = calculateTensionStats(checkPinFen);
assert.equal(checkPin.turnInCheck, true);
assert.equal(checkPin.sides.w.inCheck, true);
assert.equal(checkPin.sides.w.mode, 'legal');
assert.equal(checkPin.sides.b.mode, 'pseudo');
assert.equal(checkPin.sides.w.components.pawns.legalCaptures, 0);
const pinnedAttacks = checkPin.sides.w.components.piecePressure.details.filter((item) => item.from === 12);
assert.ok(pinnedAttacks.every((item) => Math.floor(item.to / 8) >= 0 && item.to % 8 === 4));
printStats('4. szach i absolutnie związana figura', checkPin);

const legalEp = calculateTensionStats('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
assert.equal(legalEp.sides.w.components.pawns.enPassantCaptures, 1);
assert.equal(legalEp.sides.b.components.pawns.enPassantCaptures, 0);
const pinnedEp = calculateTensionStats('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
assert.equal(pinnedEp.sides.w.components.pawns.enPassantCaptures, 0);
assert.equal(pinnedEp.sides.w.components.pawns.legalCaptures, 0);
const noHistory = calculateTensionStats(quietFen, sharpFen, 0);
assert.equal(noHistory.delta.available, false);
assert.equal(noHistory.delta.label, '—');
assert.ok(TENSION_CONFIG.normalization.sideK > 0);
assert.ok(TENSION_CONFIG.normalization.totalK > 0);
const quietQueenUp = calculateTensionStats('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1');
assert.equal(quietQueenUp.total.score, 0, 'napięcie mierzy kontakty, nie przewagę materialną');
console.log('\nDodatkowe reguły: en passant, pin, brak historii i konfiguracja: OK');
console.log('OK: 4 pozycje napięcia, Δ wymiany i przypadki brzegowe.');
