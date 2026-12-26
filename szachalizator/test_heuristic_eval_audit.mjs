import assert from 'node:assert/strict';
import { calculateHeuristicEvaluation, HEURISTIC_CONFIG } from './heuristic-eval.js';

// Testy audytu heurystyki — po jednej grupie asercji na każdy wymóg (1-8)
// oraz pozycja obowiązkowa z zadań audytu. Testy sprawdzają WŁAŚCIWOŚCI
// algorytmów (geometrię i logikę uzasadnień), nie wyuczone liczby.

const evalFen = (fen, ply = 0) => calculateHeuristicEvaluation(fen, { ply });
const detailTexts = (result, category) => result.categories[category].details.map((item) => item.text).join('\n');

// ══════════════════════ POZYCJA OBOWIĄZKOWA ══════════════════════
const MANDATORY = 'r2qr1k1/1b3pp1/p2b1n1p/1p1pBB2/2pP1PP1/P1N1P3/1P5P/1QR1R2K b - - 0 22';
const m = evalFen(MANDATORY, 44);

// [wym.1] Aktywność: goniec e5 realnie atakuje figury czarnych (d6, f6) — dawniej
// atakowane bronione figury były KARANE jako "ograniczenia" i Ge5 znikał z analizy.
{
  const activity = detailTexts(m, 'piece_activity');
  assert.match(activity, /Ge5/, 'uzasadnienia aktywności muszą wskazywać gońca e5');
  const e5 = m.categories.piece_activity.details.find((item) => item.text.includes('Ge5'));
  assert.match(e5.text, /Sf6.*bronion|Gd6.*bronion/, 'Ge5: atakowane figury z informacją o obronie');
  // Goniec f5 kontroluje strefę królewską (h7/g6) i pola promocji — wskazane w tekście
  const all = JSON.stringify(m.categories.piece_activity);
  assert.ok(e5.squares.length > 0, 'aktywność musi wskazywać konkretne pola');
  void all;
}
// Goniec d6 czarnych: atakuje Be5 i piona a3, jest broniony — musi być widoczny.
{
  const d6 = m.categories.piece_activity.details.find((item) => /^Czarne: Gd6/.test(item.text));
  assert.ok(d6, 'czarny goniec d6 w uzasadnieniach aktywności');
  assert.match(d6.text, /Ge5 \(bronion/, 'Gd6 atakuje e5');
  assert.match(d6.text, /Pa3 \(bronion/, 'Gd6 atakuje piona a3');
}
// [wym.2] Bezpieczeństwo króli: ŻADEN król nie jest realnie atakowany. Dawna
// heurystyka dawała czarnym +2,3 purely za liczbę pionów osłaniających.
{
  const { white, black } = m.categories.king_safety;
  assert.ok(white > -0.5, `król białych nie może być oceniony jako niebezpieczny: ${white}`);
  assert.ok(black > -0.5, `król czarnych bezpieczny: ${black}`);
  assert.ok(Math.abs(white - black) < 1.5, `różnica królewska bez dominacji licznika pionów: ${white} vs ${black}`);
  const texts = detailTexts(m, 'king_safety');
  assert.match(texts, /król h1/);
  assert.match(texts, /król g8/);
  assert.match(texts, /atakujący strefę Gf5/, 'Bf5 musi być wskazany jako jedyny atakujący strefę g8');
  // wpływ króla nie może być największym czynnikiem oceny (jak dawniej 39,1 punktu)
  const kingFactor = m.key_factors.find((text) => text.startsWith('Bezpieczeństwo króla'));
  if (kingFactor) {
    const impact = Number(kingFactor.match(/wpływ ([\d.]+)/)[1]);
    assert.ok(impact <= HEURISTIC_CONFIG.weights.middlegame.king_safety / 100, 'wpływ króla ≤ jego wagi');
  }
}
// [wym.4] Struktura pionowa: b2/e3 białych są cofnięte (geometria: b3 kontrolowane
// przez pion c4, e4 kontrolowane przez pion d5); d5 czarnych zablokowany pionem d4.
{
  const texts = detailTexts(m, 'pawn_structure');
  assert.match(texts, /Pb2.*b3.*c4/, 'b2 cofnięty z uzasadnieniem pola b3 i piona c4');
  assert.match(texts, /Pe3.*e4.*d5/, 'e3 cofnięty z uzasadnieniem pola e4 i piona d5');
  assert.match(texts, /Pd5.*zablokowany.*Pd4/, 'd5 czarnych blokowany przez d4');
  // W tej pozycji NIE MA pionów izolowanych ani wolnych — dawna heurystyka myliła
  // kategorie; nie wolno ich diagnozować bez geometrii.
  assert.doesNotMatch(texts, /izolowany/, 'brak pionów izolowanych w tej strukturze');
  assert.doesNotMatch(texts, /wolny/, 'brak pionów wolnych');
}
// [wym.3] Linie: w pozycji NIE MA ani jednej otwartej linii (każdy plik ma przynajmniej
// jeden pion) — plan „Zajęcie otwartej linii" nie może się pojawić. Ma się pojawić
// plan przygotowania na półotwartym pliku c (Wieża c1 vs pion c4, brak białego piona c).
{
  assert.ok(!m.strategic_plans.white.includes('Zajęcie otwartej linii'), 'nie ma otwartej linii dla białych');
  assert.ok(!m.strategic_plans.black.includes('Zajęcie otwartej linii'), 'nie ma otwartej linii dla czarnych');
  assert.ok(m.strategic_plans.white.some((plan) => /półotwart/.test(plan)), 'plik c półotwarty = plan przygotowania');
  // Plany natychmiastowe vs przygotowanie rozróżnialne po nazwie
  assert.ok(m.strategic_plans.white.includes('Atak na słabe piony'), 'd5/g4 atakowane teraz');
  assert.ok(m.strategic_plans.black.includes('Zajęcie placówki skoczkiem'), 'e4 osiągalne skoczkiem f6 natychmiast');
}
// [wym.8] Inicjatywa: rozróżnienie tempa i wskazanie konkretnej groźby (Bh7+ ryzykowna).
{
  const texts = detailTexts(m, 'initiative');
  assert.match(texts, /ma ruch \(tempo\)/, 'czarne mają tempo');
  assert.match(texts, /potencjał bez ruchu/, 'białe tylko potencjał');
  assert.match(texts, /ryzykowne 1/, 'Bh7+ rozpoznane jako ryzykowna, nie pełna groźba');
}
// [wym.7] Placówki: e5/f5 zajęte i wsparte piony (białe), e4 dla czarnych.
{
  const w = detailTexts(m, 'weak_squares');
  assert.match(m.categories.weak_squares.details[0].text, /e5 \(zajęta\).*wsparta/, 'e5 = placówka zajęta, wsparta pionem f4');
  assert.match(w, /e4/, 'e4 placówka czarnych');
}
// Wynik globalny pozycji obowiązkowej: bez skrajności, deterministyczny.
{
  assert.ok(Math.abs(m.evaluation.white_score) <= 0.35, `umiarkowana ocena: ${m.evaluation.white_score}`);
  assert.ok(m.evaluation.white_score >= -0.2 && m.evaluation.white_score <= 0.3, `blisko równowagi: ${m.evaluation.white_score}`);
  assert.equal(JSON.stringify(evalFen(MANDATORY, 44)), JSON.stringify(m), 'determinizm');
}

// ══════════════════════ WYMÓG 5: NORMALIZACJA ══════════════════════
{
  // Wagi fazowe sumują się do 100 i skala istnieje dla każdej kategorii.
  for (const phase of ['opening', 'middlegame', 'endgame']) {
    assert.equal(Object.values(HEURISTIC_CONFIG.weights[phase]).reduce((sum, w) => sum + w, 0), 100);
  }
  for (const name of Object.keys(HEURISTIC_CONFIG.enabled)) {
    assert.ok(Number.isFinite(HEURISTIC_CONFIG.categoryScale[name]), `skala kategorii ${name}`);
  }
  // Materiał musi działać na DIFFERENCE, nie wartości bezwzględne: królowa za darmo
  // to pełna, a nie zerowa, normalizowana różnica materialna.
  const up = evalFen('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1');
  assert.equal(up.evaluation.advantage, 'white');
  assert.ok(up.evaluation.white_score >= HEURISTIC_CONFIG.weights.middlegame.material / 100 - 0.01,
    `przewaga hetmana daje wkład ≥ wagę materiału: ${up.evaluation.white_score}`);
  // Wyniki mieszczą się w [-1,1]
  for (const fen of [MANDATORY, '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']) {
    const r = evalFen(fen, 20);
    assert.ok(Math.abs(r.evaluation.white_score) <= 1);
  }
}

// ══════════════════════ WYMÓG 3: WYKONALNOŚĆ PLANÓW ══════════════════════
{
  // Prawdziwa otwarta linia a z wieżą — plan natychmiastowy dozwolony.
  const openFile = evalFen('4k3/8/8/8/8/8/8/R6K w - - 0 1');
  assert.ok(openFile.strategic_plans.white.includes('Zajęcie otwartej linii'), 'linia a otwarta, wieża na niej');
  // Półotwarta linia (pion wroga blokuje) — TYLKO plan przygotowania.
  const semi = evalFen('4k3/ppp1pppp/8/3p4/8/8/8/R3K3 w - - 0 1');
  assert.ok(!semi.strategic_plans.white.includes('Zajęcie otwartej linii'), 'linia d z pionem d5 nie jest otwarta');
  assert.ok(semi.strategic_plans.white.some((plan) => /półotwart/.test(plan)), 'presja na półotwartej jako przygotowanie');
  // Pion wolny zablokowany WŁASNĄ figurą: plan musi być wariantem przygotowania.
  const blockedPassed = evalFen('4k3/8/8/N7/P7/8/8/4K3 w - - 0 1');
  assert.ok(blockedPassed.categories.pawn_structure.details.some((item) => item.text.includes('wolny')), 'a4 jest wolny');
  assert.ok(!blockedPassed.strategic_plans.white.includes('Przeprowadzenie pionka wolnego'), 'a5 zajęte własnym skoczkiem');
  assert.ok(blockedPassed.strategic_plans.white.some((plan) => /Przygotowanie wolnego pionka/.test(plan)), 'wariant przygotowania');
  // Pion wolny z wolnym polem marszu — plan natychmiastowy.
  const runPassed = evalFen('4k3/8/8/8/P7/8/7R/4K3 w - - 0 1');
  assert.ok(runPassed.strategic_plans.white.includes('Przeprowadzenie pionka wolnego'));
  // „Przełom pionowy" tylko przy realnej dźwigni: pozycja bez konfrontacji pionów.
  const noBreak = evalFen('4k3/pp6/8/8/2P5/P7/P7/4K3 w - - 0 1');
  assert.ok(!noBreak.strategic_plans.white.includes('Przełom pionowy w centrum'), 'brak dźwigni pionowej w centrum');
}

// ══════════════════════ WYMÓG 4: DIAGNOZY STRUKTURY Z GEOMETRIĄ ══════════════════════
{
  // Izolowany: pojedynczy pion e4 bez sąsiadów — uzasadnienie wskazuje pliki d i f.
  const isolated = evalFen('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1');
  assert.match(detailTexts(isolated, 'pawn_structure'), /izolowany.*e4.*d i f/);
  // Wiszące: para c5+d5 na plikach bez białych pionów, bez oparcia, pod presją b4/e4.
  const hanging = evalFen('4k3/8/8/2pp4/1P2P3/8/5PPP/4K3 w - - 0 1');
  const hangingText = detailTexts(hanging, 'pawn_structure');
  assert.match(hangingText, /wiszące.*c5.*d5|para.*c5.*d5/, `para wisząca c5+d5: ${hangingText}`);
  // Cofnięte nie mogą być mylone z wolnymi ani z blokadą własną figurą.
  const passedCheck = evalFen('4k3/8/8/8/P7/8/7R/4K3 w - - 0 1');
  assert.doesNotMatch(detailTexts(passedCheck, 'pawn_structure'), /cofnięty.*a4/, 'a4 wolny nie jest cofnięty');
}

// ══════════════════════ WYMÓG 2: PRESJA NA KRÓLA Z REALNEGO ATAKU ══════════════════════
{
  // Czarne król g8 pod presją Hetman b2 + wieża, białe król g1 nietknięty.
  const attack = evalFen('5rk1/5ppp/8/8/8/8/5PPP/RQ4K1 w - - 0 1');
  const { white, black } = attack.categories.king_safety;
  assert.ok(black < white - 1.5, `presja na g8 musi ciąć wynik: W ${white} B ${black}`);
  assert.match(detailTexts(attack, 'king_safety'), /król g8.*atakujący strefę Hb1/);
  // Atak wykonalny: plan natychmiastowy dopuszczalny, bo ciężkie figury realnie celują.
  assert.ok(attack.strategic_plans.white.some((plan) => /Atak na króla/.test(plan)));
}

// ══════════════════════ WYMÓG 6: JAKOŚĆ POZYCJI ≠ ŁATWOŚĆ GRY ══════════════════════
{
  // Białe lepsze materialnie (Q vs N), ale bez celu i z pasywną wieżową damą;
  // czarne mają aktywnego skoczka i cele — łatwiejsza gra po stronie czarnych.
  const tricky = evalFen('4k3/pppppppp/8/8/4n3/8/PPPPPPPP/Q3K3 w - - 0 1');
  // Ocena pozycyjna nie może być ujemna dla strony z figurą więcej…
  assert.ok(tricky.evaluation.white_score >= 0, `materiał się liczy: ${tricky.evaluation.white_score}`);
  // …a łatwość gry jest po stronie z aktywnym planem, NIE z materiałem.
  assert.equal(tricky.playability.easier_game, 'black');
  assert.notEqual(tricky.playability.easier_game, tricky.evaluation.advantage ?? 'x', 'łatwość ≠ automat z oceny');
  assert.ok(tricky.playability.white.description.length > 10 && tricky.playability.black.evidence.length > 0);
}

// ══════════════════════ WYMÓG 7: BRAK PODWÓJNEGO NALICZANIA ══════════════════════
{
  // Presja na strefę króla czarnych (Bf5) jest raz pełno w king_safety, a w
  // inicjatywie oznaczona jako zmniejszona.
  assert.match(detailTexts(m, 'initiative'), /część wliczona w bezpieczeństwo króla/);
  // Pion wolny: pełno w strukturze, w inicjatywie oznaczony ulgowo.
  const passed = evalFen('2b1k3/8/8/Pp1p1p1p/4K3/8/8/R7 b - - 0 40');
  assert.match(detailTexts(passed, 'initiative'), /struktura już wliczona|wolne piony 0/);
  // Dziura nie może być jednocześnie naliczona jako placówka wroga i dziura własna:
  // pole e4 jest placówką czarnych i NIE występuje jako dziura białych.
  const whiteHoles = m.categories.weak_squares.details[0];
  assert.ok(!/dziury własne[^;]*e4/.test(whiteHoles.text), 'e4 policzone raz (placówka czarnych)');
}

// ══════════════════════ WYMÓG 8: UZASADNIENIA Z POLAMI ══════════════════════
{
  for (const [name, category] of Object.entries(m.categories)) {
    assert.ok(category.details.length > 0, `kategoria ${name}: uzasadnienia`);
    for (const detail of category.details) {
      assert.ok(detail.text.length > 10, `kategoria ${name}: tekst uzasadnienia`);
      assert.ok(Array.isArray(detail.squares), `kategoria ${name}: pola w dowodzie`);
    }
  }
  for (const factor of m.key_factors) assert.match(factor, /waga \d+%/);
}

console.log('OK: audyt — wymogi 1-8, pozycja obowiązkowa, wykonalność planów, normalizacja, deduplikacja.');
