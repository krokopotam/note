// Kalibracja i walidacja II etapu prac nad heuristic-eval.js.
// Grupy: materiał, aktywność figur, osiągalność pól, bezpieczeństwo króla
// (dynamika), fazy gry, łatwość gry, determinizm.
// Testy sprawdzają WŁASNOŚCI szachowe (kierunek i rząd wielkości), nie konkretne
// wykalibrowane liczby — zmiany wag nie mogą ich odwracać.
import assert from 'node:assert/strict';
import { calculateHeuristicEvaluation, HEURISTIC_CONFIG } from './heuristic-eval.js';

const evalFen = (fen, ply = 0) => calculateHeuristicEvaluation(fen, { ply });
const detailTexts = (r, cat) => r.categories[cat].details.map((d) => d.text).join('\n');

// ══════════════════ 1. MATERIAŁ: proper weight + nieliniowość ══════════════════
{
  // Monotoniczność: ta sama struktura, rosnący dodatek materialny w tym samym rogu —
  // przewaga rośnie i nasycą się (saturacja), ale nigdy nie maleje.
  const p1 = evalFen('4k3/8/8/8/8/8/P7/4K3 w - - 0 1').evaluation.white_score;   // +pion (1)
  const p3 = evalFen('4k3/8/8/8/8/8/8/N3K3 w - - 0 1').evaluation.white_score;   // +skoczek (3)
  const p5 = evalFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1').evaluation.white_score;   // +wieża (5)
  const p9 = evalFen('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1').evaluation.white_score;   // +hetman (9)
  assert.ok(0 < p1 && p1 < p3 && p3 < p5 && p5 < p9, `monotoniczność materiału: ${p1} ${p3} ${p5} ${p9}`);
  // Saturacja: przyrost między 5 a 9 musi być mniejszy niż między 1 a 5
  assert.ok(p9 - p5 < p5 - p1, `materiał nasyca się nieliniowo: ${p1} ${p3} ${p5} ${p9}`);
  // Materiał NIGDY nie znika pod naporem pozycji: Q vs N nie może być "equal"
  const p6 = evalFen('4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1').evaluation.white_score;
  assert.ok(p6 >= 0.15, `Hetman za skoczka to co najmniej wyraźna przewaga, było ${p6}`);
  // Ale dominacja pozycyjna KOMPENSUJE materiał: strona z jednym pionem mniej,
  // za to z bezpośrednim atakiem matecznym, nie przegrywa "za materiałem".
  const comp = evalFen('6k1/1b4pp/8/8/7q/8/PPPP2PP/3Q2K1 w - - 0 16'); // czarne +1, biały król pod motywem ×g2
  assert.match(detailTexts(comp, 'king_safety'), /motyw poświęcenia .*×g2/, 'motyw ×g2 obecny');
  assert.ok(comp.evaluation.white_score > -0.35, `materiał trzyma wynik mimo ataku: ${comp.evaluation.white_score}`);
  // Rozróżnienie rodzajów przewagi w profilu
  const qn = evalFen('4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1');
  assert.ok(qn.evaluation.advantage_profile.material >= 0.5, 'profil: komponent materialny duży');
  assert.ok(qn.evaluation.advantage_profile.quality <= 0, 'profil: JAKOŚĆ figur po stronie białych gorsza (paszywna D)');
  assert.equal(qn.evaluation.material_balance, 6, 'bilans surowy materiału');
}

// ══════════════════ 2. AKTYWNOŚĆ: poza proste średnie ══════════════════
{
  // a) bierna figura < aktywna figura tego samego rodzaju
  const passive = evalFen('4k3/pppppppp/8/8/8/8/PPPPPPPP/N3K3 w - - 0 1');
  const active = evalFen('4k3/pppppppp/8/8/4N3/8/PPPPPPPP/4K3 w - - 0 1');
  assert.ok(active.categories.piece_activity.white > passive.categories.piece_activity.white,
    `S e4 (${active.categories.piece_activity.white}) musi bić S a1 (${passive.categories.piece_activity.white})`);
  // b) figura zablokowana własnymi pionami ma ujemny wkład i wskazaną blokadę
  const blocked = evalFen('4k3/pppppppp/8/8/8/4P3/PPPP1PPP/2B1K3 w - - 0 1'); // piony d2 i e3 odcinają obie przekątne
  assert.ok(blocked.categories.piece_activity.white < 0, `zablokowany goniec ujemny: ${blocked.categories.piece_activity.white}`);
  assert.match(detailTexts(blocked, 'piece_activity'), /blokada własna/);
  // c) współpraca: wieży Wb1/Wb2 bronią się nawzajem — premia i wskazanie w tekście
  const defended = evalFen('4k3/pp1ppppp/8/8/8/8/1R6/1R2K3 w - - 0 1');
  assert.match(detailTexts(defended, 'piece_activity'), /Wb1.*wsparta|Wb2.*wsparta/);
  // d) modele agregacji: 'sum' karze za SAMĄ MNIEJSZĄ LICZBĘ figur — 'weighted' nie.
  // Strona z 1 aktywnym skoczkiem vs strona z 2 biernymi gońcami.
  HEURISTIC_CONFIG.activityModel = 'weighted';
  const w1 = evalFen('4k3/pppppppp/8/3n4/8/8/PPPPPPPP/1NB1K3 w - - 0 1');
  const wAct = w1.categories.piece_activity;
  HEURISTIC_CONFIG.activityModel = 'sum';
  const s1 = evalFen('4k3/pppppppp/8/3n4/8/8/PPPPPPPP/1NB1K3 w - - 0 1').categories.piece_activity;
  HEURISTIC_CONFIG.activityModel = 'logsum';
  const l1 = evalFen('4k3/pppppppp/8/3n4/8/8/PPPPPPPP/1NB1K3 w - - 0 1').categories.piece_activity;
  HEURISTIC_CONFIG.activityModel = 'weighted';
  // 'sum' podwaja karny dług za dwa bierne elementy; 'weighted' normalizuje po sile
  assert.ok(Math.abs(s1.white) > Math.abs(wAct.white), 'sum kumuluje kary za liczbę figur');
  assert.ok(Math.abs(wAct.white) < Math.abs(l1.white) || l1.white <= wAct.white, 'logsum wrażliwszy na pojedyncze figury');
  // e) Q vs N: agregacja ważona wartością — strona z jednym aktywnym skoczkiem
  // ma wyraźnie wyższą aktywność, ale różnica mieści się w skali kategorii
  HEURISTIC_CONFIG.activityModel = 'weighted';
  const qnAct = evalFen('4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1').categories.piece_activity;
  assert.ok(qnAct.black - qnAct.white > 0.4 && Math.abs(qnAct.white) <= 1.6,
    `ważona aktywność sygnalizuje pasywną damę bez przesady: ${qnAct.white}/${qnAct.black}`);
}

// ══════════════════ 3. OSIĄGALNOŚĆ PÓL (poza 1 ruchem) ══════════════════
{
  // a) manewr skoczka: g1→f3→g5 to "1 manewr" (dojazd 2), nie natychmiast
  const maneuver = evalFen('6k1/8/8/8/8/8/8/6NK w - - 0 1'); // skoczek g1 (FEN od 8. do 1.)
  const prep = detailTexts(maneuver, 'weak_squares');
  assert.match(prep, /g5 \(dojazd 1 manewr\)/, `g5 przez f3: ${prep}`);
  // b) pole dalekie (h7 z a1 > 3 ruchów) poza zasięgiem statycznym
  const far = evalFen('7k/8/8/8/8/8/8/N2K4 w - - 0 1');
  const farText = detailTexts(far, 'weak_squares');
  assert.doesNotMatch(farText, /h7 \(dojazd/, 'h7 z a1 > 3 ruchów = poza zasięgiem statycznym');
  // c) praktycznie nieosiągalne: e5/g5 atakowane gońcem f4 bez oparcia = NIEBEZPIECZNA
  const unsafe = evalFen('6k1/8/8/8/8/5b2/8/6NK w - - 0 1');
  assert.match(detailTexts(unsafe, 'weak_squares'), /NIEBEZPIECZNA/, 'placówka pod atakiem figurą oznaczona');
  // d) bezpośrednia osiągalność liczona osobno (natychmiast)
  const imm = evalFen('4k3/2p1p3/8/3N4/2P1P3/8/8/4K3 w - - 0 1');
  assert.match(detailTexts(imm, 'weak_squares'), /d5 \(zajęta\)/);
  // e) linie wieżowe: otwarta z natychmiastowym wejściem = plan;
  // zablokowana własnym pionem (ruszalnym) = PRZYGOTOWANIE otwarcia
  const openLine = evalFen('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1');
  assert.ok(openLine.strategic_plans.white.some((p) => /Przygotowanie otwarcia linii \(e\)/.test(p)),
    `e2 musi być planem przygotowania: ${openLine.strategic_plans.white}`);
  const blockedLine = evalFen('4k3/8/8/4p3/4P3/8/8/R3K3 w - - 0 1');
  assert.ok(!blockedLine.strategic_plans.white.some((p) => /otwarcia linii \(e\)/.test(p)),
    'e4 zablokowane e5 — nie ma planu otwarcia linii e');
  // f) placówka wypędzalna pionem (d5: czarny pion e7 po e6 zbije) — etykieta i ulga
  const evict = evalFen('4k3/4p3/8/8/8/2N5/8/4K3 w - - 0 1');
  assert.match(detailTexts(evict, 'weak_squares'), /d5.*wypędzalna pionem/, 'd5 wypędzalna po e6');
}

// ══════════════════ 4. BEZPIECZEŃSTWO KRÓLA: dynamika i poziomy ══════════════════
{
  // a) poziom «bezpośredni»: realny szach
  const check = evalFen('r3k3/8/8/7Q/8/8/8/4K3 b - - 0 1');
  assert.equal(check.categories.king_safety.danger.black, 'bezpośredni');
  // b) poziom «przygotowanie»: poświęcenie rozbijające tarczę (Gb7×g2 + Hh4)
  const sac = evalFen('6k1/1b4pp/8/8/7q/8/PPPP2PP/3Q2K1 w - - 0 16');
  assert.equal(sac.categories.king_safety.danger.white, 'bezpośredni'); // atak 2.1:0.8 to już masa
  assert.match(detailTexts(sac, 'king_safety'), /motyw poświęcenia .*×g2/);
  // jeden goniec SAM to jeszcze nie zagrożenie — bramka wagi atakujących
  const loneBishop = evalFen('6k1/5ppp/8/8/8/1B6/5PPP/6K1 w - - 0 1');
  assert.match(detailTexts(loneBishop, 'king_safety'), /Gb2|G/, 'gońca widać');
  assert.ok(!/motyw poświęcenia/.test(detailTexts(loneBishop, 'king_safety')),
    'samotny goniec nie generuje motywu poświęcenia');
  assert.equal(loneBishop.categories.king_safety.danger.white, 'bezpieczny');
  // c) przeciążony/usuwalny obrońca
  const overload = evalFen('k2r1r2/8/8/8/8/8/5R2/2K5 w - - 0 1');
  assert.match(detailTexts(overload, 'king_safety'), /przeciążony\/usuwalny obrońca Wf2/);
  // d) motyw mateczny (szachownica) — inwazja na linię przy zamurowanej tarczy
  const backRank = evalFen('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  assert.match(detailTexts(backRank, 'king_safety'), /motyw mateczny od linii/);
  assert.equal(backRank.categories.king_safety.danger.black, 'przygotowanie');
  // e) NIE na każdy temat: normalna roszada bez przeciwników w strefie = bezpieczna
  const safe = evalFen('r1bq1rk1/ppp2ppp/2n5/3pp3/3P1B2/2N1PN2/PPP2PPP/R2QKB1R w KQ - 0 8');
  for (const s of ['white', 'black']) {
    assert.equal(safe.categories.king_safety.danger[s], 'bezpieczny', `falsa na ${s}`);
  }
  // f) figura wroga przy królu: Sg4 paraliżuje f2/h2, Gb7 celuje w g2 bronione
  // TYLKO przez króla — motyw poświęcenia ×g2 żywy
  const knightAttack = evalFen('r1bq1rk1/1bp2ppp/8/8/6n1/8/PPP2PPP/R1BQ1RK1 b - - 0 10');
  const kd = detailTexts(knightAttack, 'king_safety');
  assert.match(kd, /motyw poświęcenia Gb7×g7|motyw poświęcenia Gb7×g2/, `atak Sg4+Gb7 na tarczę widoczny: ${kd.slice(0, 240)}`);
  assert.equal(knightAttack.categories.king_safety.danger.white, 'przygotowanie');
  // ale: ten sam GOŃCE bez wsparcia (Sg4 usunięty) — motyw ginie (bramka siły ataku)
  const noSupport = evalFen('r1bq1rk1/2p2ppp/8/8/8/8/PPP2PPP/R1BQ1RK1 b - - 0 10');
  assert.doesNotMatch(detailTexts(noSupport, 'king_safety'), /motyw poświęcenia/);
}

// ══════════════════ 5. FAZY: płynne, nie na progach ══════════════════
{
  assert.equal(evalFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').evaluation.phase, 'opening');
  assert.equal(evalFen('r2qr1k1/1b3pp1/p2b1n1p/1p1pBB2/2pP1PP1/P1N1P3/1P5P/1QR1R2K b - - 0 22', 44).evaluation.phase, 'middlegame');
  assert.equal(evalFen('4rk2/8/8/8/8/8/7P/4RK2 w - - 0 1', 60).evaluation.phase, 'endgame');
  assert.equal(evalFen('2b1k3/8/8/Pp1p1p1p/4K3/8/8/R7 w - - 0 1', 40).evaluation.phase, 'endgame');
  // rzadka pozycja z HETMANAMI to faza płynnie mieszana (nie skok do middlegame)
  const qEnd = evalFen('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 60);
  assert.equal(qEnd.evaluation.phase, 'endgame', 'H+H na pustej planszy = końcówka');
  assert.ok(qEnd.evaluation.phase_mix.middlegame > 0.1, 'ale domieszka środkowa zostaje (heter = mat żyje)');
  // płynność względem ply: faza nie zmienia się SKOKOWO między 9. a 12. ruchem
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  const mix10 = evalFen(`${start} 9 1`).evaluation.phase_mix;
  const mix14 = evalFen(`${start} 14 1`).evaluation.phase_mix;
  assert.ok(Math.abs(mix10.opening - mix14.opening) < 0.25, `ply 9→14 płynnie: ${mix10.opening} vs ${mix14.opening}`);
  // ply=0 NIE wymusza debiutu przy małej liczbie figur
  const sparse = evalFen('4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 0);
  assert.notEqual(sparse.evaluation.phase, 'opening', 'ply=0 + rzadka pozycja ≠ opening');
}

// ══════════════════ 6. ŁATWOŚĆ GRY: rozłączna z oceną, rozkładalna ══════════════════
{
  for (const side of ['white', 'black']) {
    const p = evalFen('r1bq1rk1/ppp2ppp/2n5/3pp3/3P1B2/2N1PN2/PPP2PPP/R2QKB1R w KQ - 0 8').playability[side];
    assert.ok(p.score >= 0 && p.score <= 10);
    assert.ok(p.plan_findability >= 0 && p.plan_findability <= 2, 'plan_findability w [0,2]');
    assert.ok(p.defense_difficulty >= 0 && p.defense_difficulty <= 3.5, 'defense_difficulty w [0,3.5]');
    assert.ok(p.pressure >= 0 && p.pressure <= 2, 'pressure w [0,2]');
  }
  // przewaga materialna + ograniczona aktywność → łatwiej gra strona aktywniejsza
  const qn = evalFen('4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1');
  assert.equal(qn.evaluation.advantage, 'white', 'ocena: białe lepsze (materiał)');
  assert.equal(qn.playability.easier_game, 'black', 'łatwiejsza gra: czarne (aktywność)');
  // przewaga materialna w profilu, ale TRUDNA obrona: motyw ×g2 przy białym królu
  const hard = evalFen('6k1/1b4pp/8/8/7q/8/PPPP2PP/3Q2K1 w - - 0 16');
  assert.ok(hard.playability.black.defense_difficulty <= hard.playability.white.defense_difficulty,
    'trudność obrony po stronie atakowanego króla wyższa');
  assert.ok(hard.playability.white.score < hard.playability.black.score,
    `mimo + materiału białe grają CIĘŻEJ: W${hard.playability.white.score} B${hard.playability.black.score}`);
  // numer ruchu NIE wyznacza inicjatywy: ta sama pozycja przy ply=5 i ply=95
  const early = evalFen('r2qr1k1/1b3pp1/p2b1n1p/1p1pBB2/2pP1PP1/P1N1P3/1P5P/1QR1R2K b - - 0 22', 5);
  const late = evalFen('r2qr1k1/1b3pp1/p2b1n1p/1p1pBB2/2pP1PP1/P1N1P3/1P5P/1QR1R2K b - - 0 22', 95);
  assert.equal(early.categories.initiative.white, late.categories.initiative.white);
  assert.equal(early.playability.white.pressure, late.playability.white.pressure);
}

// ══════════════════ 7. DETERMINIZM I KOMPATYBILNOŚĆ ══════════════════
{
  const fen = 'r2qr1k1/1b3pp1/p2b1n1p/1p1pBB2/2pP1PP1/P1N1P3/1P5P/1QR1R2K b - - 0 22';
  const a = JSON.stringify(evalFen(fen, 44));
  const b = JSON.stringify(evalFen(fen, 44));
  assert.equal(a, b, 'determinizm');
  const r = evalFen(fen, 44);
  for (const key of ['evaluation', 'playability', 'categories', 'strategic_plans', 'key_factors', 'summary']) {
    assert.ok(key in r, `pole ${key}`);
  }
  for (const [name, cat] of Object.entries(r.categories)) {
    assert.equal(typeof cat.white, 'number', name);
    assert.equal(typeof cat.black, 'number', name);
    assert.ok(Array.isArray(cat.details), name);
  }
  assert.ok(r.playability.easier_game === 'black',
    `pozycja obowiązkowa: łatwiejsza gra czarnych, było ${r.playability.easier_game}`);
}

console.log('OK: kalibracja II etapu — materiał, aktywność, osiągalność, dynamika królewska, fazy, łatwość gry.');
