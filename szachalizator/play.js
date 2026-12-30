import { Chess } from './vendor/chess.js';
import { expectedFromWdl, expectedToCp, cpToPlot, formatCp, CP_PLOT_LIMIT } from './chart.js';

const $ = (id) => document.getElementById(id);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clear(node) {
  node.replaceChildren();
}

const params = new URLSearchParams(location.search);
// Orientacja i kolor gracza dziedziczone z ustawien partii (przekazane z glownego okna).
const orientation = params.get('orientation') === 'black' ? 'black' : 'white';
const playerTurn = orientation === 'white' ? 'w' : 'b';
let thermometerOn = true;

let startFen = params.get('fen') || '';
try {
  startFen = new Chess(startFen).fen();
} catch {
  startFen = new Chess().fen();
}

let game = new Chess(startFen);
const moves = []; // { san, uci, by: 'player' | 'computer' }
let ply = 0;
let board = null;
let analysisSeq = 0;
let computerSeq = 0;
let analysisTimer = null;
let computerTimer = null;
let lastAnalysis = null; // { data, fen } ostatniej analizy — zasila termometr
let boxAnalysisPending = false;
let computerReplyPending = false;

function updateEngineLoading() {
  const loading = boxAnalysisPending || computerReplyPending;
  const label = computerReplyPending ? 'Komputer liczy odpowiedź…' : 'Analizuję pozycję…';
  for (const spinner of document.querySelectorAll('[data-engine-spinner]')) {
    spinner.hidden = !loading;
    spinner.title = label;
    spinner.setAttribute('aria-label', label);
  }
}

function positionAt(index) {
  const replay = new Chess(startFen);
  for (let i = 0; i < index; i += 1) replay.move(moves[i].san);
  return replay;
}

// Boxy odnosza sie do ZAGRANEGO ruchu: silniki analizuja pozycje PRZED ostatnim
// ruchem i pokazuja alternatywy. Dla ply 0 analizujemy bieżącą pozycję.
function analysisTarget() {
  if (ply >= 1) {
    return { fen: positionAt(ply - 1).fen(), played: moves[ply - 1] };
  }
  return { fen: game.fen(), played: null };
}

function renderMoves() {
  const list = $('play-moves');
  clear(list);
  const pendingMove = computerReplyPending && game.turn() !== playerTurn && !game.isGameOver();
  if (!moves.length && !pendingMove) {
    list.append(element('p', 'muted', `Grasz ${orientation === 'white' ? 'białymi' : 'czarnymi'} — komputer odpowiada sam.`));
    return;
  }
  const slots = moves.length + (pendingMove ? 1 : 0);
  for (let index = 0; index < slots; index += 2) {
    const row = element('div', 'play-move-row');
    row.append(element('span', 'move-number', `${Math.floor(index / 2) + 1}.`));
    for (const moveIndex of [index, index + 1]) {
      if (moveIndex >= moves.length) {
        if (pendingMove && moveIndex === moves.length) {
          const pending = element('span', 'play-move-spinner');
          pending.setAttribute('role', 'status');
          pending.setAttribute('aria-label', 'Komputer liczy ruch');
          pending.title = 'Komputer liczy ruch…';
          row.append(pending);
        } else row.append(element('span', 'move-placeholder'));
        continue;
      }
      const move = moves[moveIndex];
      const moveButton = element('button', `play-move-button${ply === moveIndex + 1 ? ' active' : ''}${move.by === 'computer' ? ' computer' : ''}`, move.san);
      moveButton.type = 'button';
      moveButton.title = move.by === 'computer' ? 'Ruch komputera' : 'Twój ruch';
      moveButton.addEventListener('click', () => goTo(moveIndex + 1));
      row.append(moveButton);
    }
    list.append(row);
  }
}

function setMoveLabels(played) {
  const text = played ? `${played.san} · przed ruchem` : 'bieżąca pozycja';
  for (const id of ['play-sf-move', 'play-lc0-move', 'play-maia-move']) {
    $(id).textContent = text;
  }
}

function policyRows(container, policy, played) {
  const entries = Object.entries(policy || {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return;
  const playedIndex = played ? entries.findIndex(([uci]) => uci === played.uci) : -1;
  const rows = entries.slice(0, 3);
  const playedExtra = playedIndex >= rows.length && playedIndex >= 0;
  if (playedExtra) rows.push(entries[playedIndex]);
  const list = element('div', 'engine-policy');
  for (const [uci, probability] of rows) {
    const row = element('div', 'engine-policy-row');
    if (played && uci === played.uci) {
      row.classList.add('played');
      row.title = `Zagrany ruch ${played.san}`;
      if (playedExtra) row.classList.add('played-extra');
    } else {
      row.title = 'Alternatywa komputera';
    }
    const track = element('div', 'engine-prob-track');
    const fill = element('div', 'engine-prob-fill');
    fill.style.width = `${Math.max(0, Math.min(100, probability * 100))}%`;
    track.append(fill);
    row.append(
      element('code', '', uci),
      track,
      element('span', 'engine-prob-value', `${(probability * 100).toFixed(1)}%`),
    );
    list.append(row);
  }
  container.append(list);
  if (played && playedIndex === -1) {
    container.append(element('p', 'muted', `Zagrany ruch ${played.san} ma pomijalne prawdopodobieństwo w policy tego silnika.`));
  }
}

function stockfishScoreLabel(variant, fen) {
  if (!variant) return '—';
  let turn = 'w';
  try { turn = new Chess(fen).turn(); } catch { /* domyślnie białe */ }
  if (variant.mate != null && Number.isFinite(variant.mate) && variant.mate !== 0) {
    const whiteMates = (turn === 'w') === (variant.mate > 0);
    return `${whiteMates ? 'mat białych' : 'mat czarnych'} w ${Math.abs(variant.mate)}`;
  }
  if (Number.isFinite(variant.score_cp)) return formatCp(turn === 'b' ? -variant.score_cp : variant.score_cp);
  return '—';
}

function renderEngines(data, played, fen) {
  const stockfish = $('play-stockfish-content');
  const lc0 = $('play-lc0-content');
  const maia = $('play-maia-content');
  clear(stockfish);
  clear(lc0);
  clear(maia);
  setMoveLabels(played);

  const variants = (data?.stockfish?.multipv || []).slice(0, 3);
  if (!variants.length) {
    stockfish.append(element('p', 'muted', 'Brak wariantów Stockfisha dla tej pozycji.'));
  } else {
    const list = element('div', 'engine-policy');
    let playedShown = false;
    for (const variant of variants) {
      const uci = (variant.pv_uci || [])[0] || null;
      const san = (variant.pv_san || variant.pv_uci || [])[0] || '—';
      const value = stockfishScoreLabel(variant, fen);
      const row = element('div', 'engine-policy-row');
      if (played && uci === played.uci) {
        row.classList.add('played');
        row.title = `Zagrany ruch ${played.san}`;
        playedShown = true;
      } else {
        row.title = 'Alternatywa Stockfisha';
      }
      const code = element('code', '', san);
      code.title = (variant.pv_san || variant.pv_uci || []).join(' ');
      row.append(code, element('span', 'engine-prob-value', value));
      list.append(row);
    }
    stockfish.append(list);
    if (played && !playedShown) {
      stockfish.append(element('p', 'muted', `Zagrany ruch ${played.san} jest poza trzema najlepszymi wariantami Stockfisha.`));
    }
  }

  const lc0Best = data?.lc0?.multipv?.[0];
  const pv = (lc0Best?.pv_san || lc0Best?.pv_uci || []).join(' ');
  if (pv) {
    const line = element('p', 'muted play-pv', pv);
    line.title = pv;
    lc0.append(line);
  }
  policyRows(lc0, data?.lc0?.policy, played);
  if (!pv && !Object.keys(data?.lc0?.policy || {}).length) {
    lc0.append(element('p', 'muted', 'Brak danych Lc0 dla tej pozycji.'));
  }

  const expected = data?.maia?.white_expected_score;
  if (Number.isFinite(expected)) {
    const meta = element('dl', 'engine-meta');
    meta.append(element('dt', '', 'Wynik białych'), element('dd', '', `${(expected * 100).toFixed(1)}%`));
    maia.append(meta);
  }
  policyRows(maia, data?.maia?.policy, played);
  if (!Number.isFinite(expected) && !Object.keys(data?.maia?.policy || {}).length) {
    maia.append(element('p', 'muted', 'Brak danych Mai dla tej pozycji.'));
  }
}

// Termometr: te same paski co w glownym oknie, zasilane ostatnia analiza.
// score_cp i WDL Lc0 sa z perspektywy strony do ruchu w analizowanej pozycji,
// wiec obracamy je na perspektywe bialych; Maia podaje wynik bialych wprost.
function updateThermometer(data, fen) {
  const panel = $('play-thermometer');
  if (!panel) return;
  const turn = new Chess(fen).turn();
  const toWhite = (value) => (turn === 'b' ? -value : value);
  const best = data?.stockfish?.multipv?.[0];
  let stockfishCp = null;
  if (best && Number.isFinite(best.score_cp)) stockfishCp = toWhite(best.score_cp);
  else if (best && Number.isFinite(best.mate) && best.mate !== 0) stockfishCp = toWhite(best.mate > 0 ? 30000 : -30000);
  const lc0Expected = expectedFromWdl(data?.lc0?.multipv?.[0]?.wdl);
  const cps = {
    stockfish: stockfishCp,
    maia: expectedToCp(data?.maia?.white_expected_score),
    lc0: Number.isFinite(lc0Expected) ? expectedToCp(turn === 'b' ? 1 - lc0Expected : lc0Expected) : null,
  };
  panel.hidden = !thermometerOn || !Object.values(cps).some(Number.isFinite);
  const maxPlot = cpToPlot(CP_PLOT_LIMIT);
  for (const track of panel.querySelectorAll('.thermo-track')) {
    const key = track.dataset.engine;
    const cp = cps[key];
    const show = thermometerOn && Number.isFinite(cp);
    track.hidden = !show;
    if (!show) continue;
    const ratio = maxPlot > 0 ? Math.min(1, Math.abs(cpToPlot(cp)) / maxPlot) : 0;
    track.querySelector('.thermo-fill.up').style.height = `${cp > 0 ? ratio * 50 : 0}%`;
    track.querySelector('.thermo-fill.down').style.height = `${cp < 0 ? ratio * 50 : 0}%`;
    track.title = `${key}: ${Number.isFinite(cp) ? `${cp > 0 ? '+' : ''}${Math.round(cp)} cp` : '—'}`;
  }
}

async function fetchAnalysis(fen) {
  const response = await fetch('/api/chess/position-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fen }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || `Serwer odpowiedział HTTP ${response.status}.`);
  return data;
}

async function runAnalysis(seq, target) {
  try {
    const data = await fetchAnalysis(target.fen);
    if (seq !== analysisSeq) return; // pozycja sie zmienila podczas analizy
    lastAnalysis = { data, fen: target.fen };
    renderEngines(data, target.played, target.fen);
    updateThermometer(data, target.fen);
    $('play-status').textContent = '';
  } catch (error) {
    if (seq !== analysisSeq) return;
    $('play-status').textContent = `Analiza niedostępna: ${error.message}`;
  } finally {
    if (seq === analysisSeq) {
      boxAnalysisPending = false;
      updateEngineLoading();
    }
  }
}

function scheduleAnalysis() {
  clearTimeout(analysisTimer);
  const seq = ++analysisSeq;
  const target = analysisTarget();
  boxAnalysisPending = true;
  updateEngineLoading();
  $('play-status').textContent = 'Analizuję pozycję…';
  analysisTimer = setTimeout(() => runAnalysis(seq, target), 350);
}

// Odpowiedz komputera: analiza pozycji PO ruchu gracza (tura komputera) wybiera
// najlepszy ruch Stockfisha. Ten sam wynik zasila potem boxy i termometr, bo opisuje
// pozycje PRZED ruchem komputera.
function scheduleComputerReply() {
  clearTimeout(computerTimer);
  const seq = ++computerSeq;
  if (game.isGameOver() || game.turn() === playerTurn) {
    computerReplyPending = false;
    updateEngineLoading();
    renderMoves();
    return;
  }
  computerReplyPending = true;
  updateEngineLoading();
  renderMoves();
  computerTimer = setTimeout(() => runComputerReply(seq), 500);
}

async function runComputerReply(seq) {
  const fen = game.fen();
  try {
    const data = await fetchAnalysis(fen);
    if (seq !== computerSeq) return;
    if (game.isGameOver() || game.turn() === playerTurn) return; // pozycja sie zmienila
    const bestUci = data?.stockfish?.multipv?.[0]?.pv_uci?.[0];
    if (!bestUci || bestUci.length < 4) {
      $('play-status').textContent = 'Komputer nie znalazł ruchu.';
      return;
    }
    let move;
    try {
      move = game.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] || 'q' });
    } catch {
      $('play-status').textContent = 'Komputer nie znalazł legalnego ruchu.';
      return;
    }
    moves.push({ san: move.san, uci: bestUci, by: 'computer' });
    ply = moves.length;
    board.position(game.fen(), false);
    renderMoves();
    analysisSeq += 1; // uniewaznij oczekujace zapytanie boxow — ten wynik je nadpisze
    boxAnalysisPending = false;
    updateEngineLoading();
    const played = moves[moves.length - 1];
    lastAnalysis = { data, fen };
    renderEngines(data, played, fen);
    updateThermometer(data, fen);
    $('play-status').textContent = '';
  } catch (error) {
    if (seq !== computerSeq) return;
    $('play-status').textContent = `Komputer: ${error.message}`;
  } finally {
    if (seq === computerSeq) {
      computerReplyPending = false;
      updateEngineLoading();
      renderMoves();
    }
  }
}

function goTo(index) {
  ply = Math.max(0, Math.min(moves.length, index));
  game = positionAt(ply);
  board?.position(game.fen(), false);
  if (ply !== moves.length) {
    computerSeq += 1;
    clearTimeout(computerTimer);
    computerReplyPending = false;
    updateEngineLoading();
  }
  renderMoves();
  scheduleAnalysis();
  if (ply === moves.length) scheduleComputerReply();
}

function handleDrop({ source, target } = {}) {
  // chessboard2 v2 wywoluje onDrop z jednym obiektem {source, target, ...};
  // zwrot 'snapback' cofa pionek przy nielegalnym ruchu.
  if (!source || !target || source === target) return 'snapback';
  if (game.turn() !== playerTurn) return 'snapback'; // grasz tylko swoja strona
  let move;
  try {
    move = game.move({ from: source, to: target, promotion: 'q' });
  } catch {
    return 'snapback';
  }
  // Nowy ruch ucina przyszlosc (redo) tak jak w edytorze partii.
  moves.length = ply;
  moves.push({ san: move.san, uci: `${move.from}${move.to}${move.promotion || ''}`, by: 'player' });
  ply = moves.length;
  board.position(game.fen(), false);
  renderMoves();
  scheduleAnalysis();
  scheduleComputerReply();
  return true;
}

function init() {
  board = window.Chessboard2('play-board', {
    position: game.fen(),
    orientation,
    draggable: true,
    mouseDraggable: true,
    onDrop: handleDrop,
  });
  board.hideCoordinates?.();
  renderMoves();
  scheduleAnalysis();
  // Jesli to tura komputera na starcie (gracz gra czarnymi), komputer zaczyna.
  scheduleComputerReply();

  document.querySelectorAll('[data-play-nav]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.playNav;
      if (action === 'start') goTo(0);
      else if (action === 'previous') goTo(ply - 1);
      else if (action === 'next') goTo(ply + 1);
      else goTo(moves.length);
    });
  });
  $('play-toggle-thermometer').addEventListener('change', (event) => {
    thermometerOn = event.target.checked;
    if (lastAnalysis) updateThermometer(lastAnalysis.data, lastAnalysis.fen);
    else $('play-thermometer').hidden = true;
  });
  $('play-close-button').addEventListener('click', () => {
    window.close();
    // Niektore przegladarki blokaja window.close() dla okien nieotwartych skryptem.
    $('play-status').textContent = 'Możesz teraz zamknąć tę kartę — analiza partii w głównym oknie została nietknięta.';
  });
  document.addEventListener('keydown', (event) => {
    if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(ply - 1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); goTo(ply + 1); }
  });
}

init();
