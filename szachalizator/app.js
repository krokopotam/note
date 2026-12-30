import { Chess } from './vendor/chess.js';
import { calculateTacticalStats, TACTICAL_METRIC_LABELS } from './tactical-stats.js';
import { calculateTensionStats, TENSION_COMPONENT_LABELS } from './tension-stats.js';
import { evaluateChessRules, RULE_GROUPS, PHASE_LABELS as RULE_PHASE_LABELS, STATUS_LABELS, phaseMatches } from './rules-checklist.js';
import { calculateHeuristicEvaluation } from './heuristic-eval.js';
import {
  parsePgn,
  parsePgnCollection,
  parsePositionInput,
  payloadFromParsed,
  fullPgn,
  pgnUpTo,
} from './pgn.js';
import {
  buildChartPoints,
  cpToWinPct,
  expectedFromWdl,
  moveLabel,
  cpToPlot,
  plotToCp,
  chartPointCp,
  formatCp,
  CP_PLOT_LIMIT,
} from './chart.js';

const $ = (id) => document.getElementById(id);
const state = {
  user: null,
  view: 'players',
  players: [],
  player: null,
  games: [],
  game: null,
  parsed: null,
  fens: [],
  ply: 0,
  board: null,
  orientation: 'white',
  fileGames: [],
  lichessGame: null,
  analysisResult: null,
  analysisJobId: null,
  analysisStatus: '',
  analysisPoll: null,
  analysisMistakes: new Map(),
  analysisLayers: { maia: false, lc0: false },
  thermometer: true,
  analysisChart: null,
  analysisChartObserver: null,
  gameTab: 'board',
  chartVisible: true,
  boardTab: 'eval',
  lastMoveArrow: true,
  bestMoveArrow: true,
  tacticalStats: null,
  tacticalSelection: null,
  tensionStats: null,
  tensionSelection: null,
  rulesStats: null,
  rulesSelection: null,
  rulesManualNotes: {},
  heuristicStats: null,
};

const ERROR_CLASS_LABELS = {
  ok: 'OK',
  inaccuracy: 'niedokładność',
  mistake: 'błąd',
  blunder: 'gruby błąd',
  out_of_control: 'utrata kontroli',
  risky_trap: 'ryzykowna pułapka',
  unclear_mistake: 'niejednoznaczny błąd',
};
const TAG_LABELS = {
  oslabienie_krola: 'osłabienie króla',
  przeoczenie_taktyki: 'przeoczenie taktyki',
  oddanie_inicjatywy: 'oddanie inicjatywy',
  bledna_wymiana: 'błędna wymiana',
  zbyt_szybka_wymiana: 'zbyt szybka wymiana',
  pogorszenie_struktury: 'pogorszenie struktury',
  inny_blad_pozycyjny: 'inny błąd pozycyjny',
  inaccuracy: 'niedokładność',
  mistake: 'błąd',
  blunder: 'gruby błąd',
  ok: 'OK',
};
const PHASE_LABELS = { opening: 'debiut', middlegame: 'środkowa gra', endgame: 'koncówka' };

function errorLabel(value) {
  return ERROR_CLASS_LABELS[value] || value || '—';
}

function tagLabel(value) {
  return TAG_LABELS[value] || value || '—';
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '—';
}

function variantWinPct(variant) {
  if (Number.isFinite(variant?.score_cp)) return cpToWinPct(variant.score_cp);
  if (Number.isFinite(variant?.mate)) return variant.mate > 0 ? 1 : 0;
  return expectedFromWdl(variant?.wdl);
}

function variantScoreWhiteLabel(variant, fen) {
  if (!variant) return '—';
  const turn = String(fen || '').trim().split(/\s+/)[1] === 'b' ? 'black' : 'white';
  if (variant.mate != null && Number.isFinite(variant.mate) && variant.mate !== 0) {
    const whiteMates = (turn === 'white') === (variant.mate > 0);
    return `${whiteMates ? 'mat białych' : 'mat czarnych'} w ${Math.abs(variant.mate)}`;
  }
  if (Number.isFinite(variant.score_cp)) return formatCp(turn === 'black' ? -variant.score_cp : variant.score_cp);
  return '—';
}

function sanPv(fen, moves) {
  const result = [];
  try {
    const board = new Chess(fen);
    for (const uci of moves || []) {
      try {
        const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        result.push(move.san);
      } catch {
        result.push(uci);
        break;
      }
    }
  } catch {
    return (moves || []).slice();
  }
  return result;
}

function sanMove(fen, uci) {
  return sanPv(fen, [uci])[0] || uci;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, onClick, className = 'button small') {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function clear(node) {
  node.replaceChildren();
}

let noticeTimer = null;

function dismissNotice() {
  clearTimeout(noticeTimer);
  noticeTimer = null;
  $('notice').hidden = true;
}

function notify(message, type = '') {
  const box = $('notice');
  clearTimeout(noticeTimer);
  if (!message) {
    box.hidden = true;
    return;
  }
  $('notice-message').textContent = message;
  box.className = `notice ${type}`.trim();
  box.hidden = false;
  noticeTimer = setTimeout(dismissNotice, 5000);
}

function replaceHistory(url) {
  // srcdoc iframes have an about:srcdoc origin and reject History API URLs.
  if (!['http:', 'https:'].includes(location.protocol)) return;
  try {
    history.replaceState(null, '', url);
  } catch {
    // Embedded previews must keep working even when history is restricted.
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    if (body instanceof FormData) options.body = body;
    else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    const error = new Error('Nie udało się połączyć z backendem note.');
    error.status = 0;
    throw error;
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Serwer odpowiedział HTTP ${response.status}.`);
    error.status = response.status;
    error.code = data?.error?.code;
    if (response.status === 401 && path !== '/auth/login') showLogin();
    throw error;
  }
  return data;
}

function showOnly(name) {
  state.view = name;
  for (const section of document.querySelectorAll('main > section')) section.hidden = true;
  $('login-view').hidden = true;
  const target = $(`${name}-view`);
  if (target) target.hidden = false;
  $('logout-button').hidden = false;
  document.querySelectorAll('[data-nav]').forEach((item) => {
    item.classList.toggle('active', item.dataset.nav === (name === 'game' || name === 'player' ? 'players' : name));
  });
}

function showLogin(message = '') {
  state.user = null;
  for (const section of document.querySelectorAll('main > section')) section.hidden = true;
  $('login-view').hidden = false;
  $('logout-button').hidden = true;
  document.querySelectorAll('[data-nav]').forEach((item) => item.classList.remove('active'));
  if (message) notify(message, 'error');
}

function showApp() {
  showOnly('players');
}

function showGameTab(name) {
  state.gameTab = name;
  document.querySelectorAll('[data-game-tab]').forEach((button) => {
    const active = button.dataset.gameTab === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-game-tab-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.gameTabPanel !== name;
  });
  if (name === 'engines') renderEngineAnalysis();
}

function showBoardTab(name) {
  state.boardTab = name;
  document.querySelectorAll('[data-board-tab]').forEach((button) => {
    const active = button.dataset.boardTab === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-board-tab-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.boardTabPanel !== name;
  });
  if (name === 'heuristic') renderHeuristicEvaluation();
}

const PV_BOARD_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><defs><clipPath id="pv-board-clip"><rect x="2.6" y="2.6" width="18.8" height="18.8" rx="2.6"/></clipPath></defs><g clip-path="url(#pv-board-clip)"><path fill="currentColor" d="M2.6 2.6h4.7v4.7H2.6zM12 2.6h4.7v4.7H12zM7.3 7.3h4.7v4.7H7.3zM16.7 7.3h4.7v4.7h-4.7zM2.6 12h4.7v4.7H2.6zM12 12h4.7v4.7H12zM7.3 16.7h4.7v4.7H7.3zM16.7 16.7h4.7v4.7h-4.7z"/></g><rect x="2.6" y="2.6" width="18.8" height="18.8" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';

let pvTrace = null;

function openPvTrace(label, fen, moves) {
  pvTrace?.board?.destroy?.();
  pvTrace = { label, fen, moves, index: 0, board: null };
  $('pv-dialog-title').textContent = `Wariant PV — ${label}`;
  $('pv-dialog-line').textContent = moves.join(' ') || '—';
  const dialog = $('pv-dialog');
  if (!dialog.open) dialog.showModal();
  renderPvTrace();
}

function renderPvTrace() {
  const trace = pvTrace;
  if (!trace) return;
  const game = new Chess(trace.fen);
  for (let index = 0; index < trace.index; index += 1) {
    try {
      game.move(trace.moves[index]);
    } catch {
      break;
    }
  }
  if (!trace.board) {
    // Mala szachownica PV podaza za orientacja glownej planszy (ustawienie partii
    // albo tymczasowy flip klawiszem F), a nie zawsze bialymi na dole.
    trace.board = window.Chessboard2('pv-board', {
      position: game.fen(),
      orientation: state.orientation || 'white',
      draggable: false,
    });
    trace.board.hideCoordinates?.();
  } else {
    trace.board.position(game.fen(), false);
  }
  // Biezaca pozycja wariantu — okno gry startuje od niej po kliknieciu ikony komputera.
  pvTrace.currentFen = game.fen();
  const total = trace.moves.length;
  $('pv-dialog-move').textContent = trace.index === 0
    ? `Pozycja startowa wariantu · ${total} ${total === 1 ? 'półruch' : total < 5 ? 'półruchy' : 'półruchów'}`
    : `Półruch ${trace.index} z ${total}: ${trace.moves[trace.index - 1]}`;
}

function pvRow(label, fen, moves) {
  const row = element('div', 'engine-pv-row');
  const text = (moves || []).join(' ') || '—';
  const code = element('code', 'engine-pv', text);
  code.title = text;
  const open = element('button', 'pv-board-button');
  open.type = 'button';
  open.title = 'Prześledź wariant na szachownicy';
  open.setAttribute('aria-label', 'Prześledź wariant na szachownicy');
  open.innerHTML = PV_BOARD_ICON;
  open.addEventListener('click', () => openPvTrace(label, fen, moves || []));
  row.append(code, open);
  return row;
}

function engineViewForPly(plyNumber) {
  const plies = state.analysisResult?.plies || [];
  const current = plies.find((item) => item.ply === plyNumber);
  const playedUci = plyNumber >= 1 ? state.parsed?.moves?.[plyNumber - 1]?.uci || null : null;
  if (current?.position_only) {
    return { stockfish: current.stockfish, lc0: current.lc0, maia: current.maia, fen: current.fen, playedUci: null };
  }
  if (current?.stockfish_before) {
    return {
      stockfish: current.stockfish_before,
      lc0: current.lc0_before,
      maia: current.maia_before,
      fen: current.fen_before,
      playedUci,
    };
  }
  const previous = plies.find((item) => item.ply === plyNumber - 1);
  if (previous) {
    return {
      stockfish: previous.stockfish_after,
      lc0: previous.lc0_after,
      maia: previous.maia_after,
      fen: previous.fen_after,
      playedUci,
    };
  }
  if (plyNumber <= 1) {
    const first = current || plies.find((item) => item.ply === 1);
    if (first?.stockfish_before) {
      return {
        stockfish: first.stockfish_before,
        lc0: first.lc0_before,
        maia: first.maia_before,
        fen: first.fen_before,
        playedUci,
      };
    }
  }
  return null;
}

function renderEngineAnalysis() {
  const lichess = $('lichess-analysis-content');
  const lc0 = $('lc0-analysis-content');
  const maia = $('maia-analysis-content');
  const stockfish = $('top-stockfish-content');
  const grid = $('engine-analysis-grid');
  const workbench = document.querySelector('.ply-workbench');
  const plyPanel = $('ply-engine-panel');
  if (!lichess || !lc0 || !maia || !stockfish || !grid) return;
  clear(lichess);
  clear(lc0);
  clear(maia);
  clear(stockfish);
  const game = state.game;
  if (!game) return;
  const ply = state.analysisResult?.plies?.find((item) => item.ply === state.ply);
  const view = state.analysisResult ? engineViewForPly(state.ply) : null;
  const missingViewHint = 'Brak analizy pozycji przed tym ruchem. Uruchom analizę ponownie, aby zobaczyć alternatywy.';
  grid.hidden = !state.analysisResult;
  if (workbench) workbench.hidden = !state.analysisResult;
  if (plyPanel) plyPanel.hidden = !ply;
  const percent = (value) => Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '—';
  const addMeta = (container, rows) => {
    const list = element('dl', 'engine-meta');
    for (const [label, value] of rows) list.append(element('dt', '', label), element('dd', '', String(value)));
    container.append(list);
  };

  const playedMove = state.parsed?.moves?.[state.ply - 1] || null;
  const moveText = playedMove
    ? `${moveLabel(state.ply)} ${playedMove.san}`
    : ply?.san ? `${moveLabel(state.ply)} ${ply.san}` : 'pozycja';
  const positionLabel = playedMove ? 'przed ruchem' : 'bieżąca pozycja';
  const boxTitle = playedMove
    ? 'Oceny i alternatywy przed ruchem'
    : 'Oceny i alternatywy dla bieżącej pozycji';
  for (const id of ['stockfish-move', 'lc0-move', 'maia-move']) {
    $(id).textContent = moveText;
    $(id).title = boxTitle;
  }
  if (!view) {
    stockfish.append(element('p', 'empty', missingViewHint));
  } else {
    const engine = view.stockfish || {};
    const best = engine.multipv?.[0];
    const score = variantScoreWhiteLabel(best, view.fen);
    const pvMoves = best?.pv_san || sanPv(view.fen, best?.pv_uci || []);
    stockfish.append(pvRow('Stockfish', view.fen, pvMoves));
    addMeta(stockfish, [
      ['Pozycja', positionLabel],
      ['Wynik (białe)', score],
      ['Win% (na ruchu)', formatPercent(variantWinPct(best))],
    ]);
    const variants = (engine.multipv || []).slice(0, 3);
    if (variants.length) {
      const list = element('div', 'engine-policy');
      let playedShown = false;
      for (const variant of variants) {
        const uci = (variant.pv_uci || [])[0] || null;
        const move = (variant.pv_san || sanPv(view.fen, variant.pv_uci || []))[0] || '—';
        const row = element('div', 'engine-policy-row');
        const track = element('div', 'engine-prob-track');
        const fill = element('div', 'engine-prob-fill');
        const expected = variantWinPct(variant);
        fill.style.width = `${expected == null ? 0 : Math.max(0, Math.min(100, expected * 100))}%`;
        track.append(fill);
        const value = variantScoreWhiteLabel(variant, view.fen);
        row.append(element('code', '', move), track, element('span', 'engine-prob-value', value));
        if (uci && uci === view.playedUci) {
          row.classList.add('played');
          row.title = 'Ten wariant to ruch zagrany w partii';
          playedShown = true;
        } else {
          row.title = 'Alternatywa Stockfisha dla pozycji przed zgranym ruchem';
        }
        list.append(row);
      }
      stockfish.append(list);
      if (view.playedUci && !playedShown) {
        stockfish.append(element('p', 'muted', 'Zagrany ruch jest poza trzema najlepszymi wariantami Stockfisha.'));
      }
    }
  }

  addMeta(lichess, [
    ['Źródło', game.source || '—'],
    ['Identyfikator', game.external_id || '—'],
    ['Typ', game.entry_type || '—'],
    ['PGN', game.pgn ? `${game.pgn.length} znaków` : 'brak'],
  ]);
  if (game.external_id) {
    const id = String(game.external_id);
    const link = element('a', 'engine-link', 'Otwórz w Lichess');
    link.href = id.startsWith('http') ? id : `https://lichess.org/${id}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    lichess.append(link);
  }
  lichess.append(element('p', 'muted', 'Lichess dostarcza PGN. Oceny Stockfisha, Lc0 i Mai są widoczne po lewej stronie szachownicy.'));

  const renderEngine = (container, engine, kind) => {
    if (!view) {
      container.append(element('p', 'empty', missingViewHint));
      return;
    }
    if (kind === 'lc0') {
      const best = engine?.multipv?.[0];
      const pvMoves = best?.pv_san || sanPv(view.fen, best?.pv_uci || []);
      if (pvMoves.length) container.append(pvRow('Lc0', view.fen, pvMoves));
      addMeta(container, [
        ['Pozycja', positionLabel],
        ['Win% (na ruchu)', formatPercent(variantWinPct(best))],
      ]);
    } else {
      addMeta(container, [
        ['Pozycja', positionLabel],
        ['Wynik białych (model)', percent(engine?.white_expected_score)],
      ]);
    }
    const entries = Object.entries(engine?.policy || {}).sort((a, b) => b[1] - a[1]);
    if (!entries.length) {
      container.append(element('p', 'muted', 'Brak danych policy dla tej pozycji.'));
      return;
    }
    const rows = entries.slice(0, 3);
    const playedIndex = view.playedUci ? entries.findIndex(([uci]) => uci === view.playedUci) : -1;
    const playedExtra = playedIndex >= rows.length;
    if (playedExtra) rows.push(entries[playedIndex]);
    const list = element('div', 'engine-policy');
    for (const [uci, probability] of rows) {
      const row = element('div', 'engine-policy-row');
      if (uci === view.playedUci) {
        row.classList.add('played');
        row.title = 'Ruch zagrany w partii';
        if (playedExtra) row.classList.add('played-extra');
      } else {
        row.title = 'Alternatywa w pozycji przed zgranym ruchem';
      }
      const track = element('div', 'engine-prob-track');
      const fill = element('div', 'engine-prob-fill');
      fill.style.width = `${Math.max(0, Math.min(100, probability * 100))}%`;
      track.append(fill);
      row.append(element('code', '', sanMove(view.fen, uci)), track, element('span', 'engine-prob-value', percent(probability)));
      list.append(row);
    }
    container.append(list);
    if (view.playedUci && playedIndex === -1) {
      container.append(element('p', 'muted', 'Zagrany ruch ma pomijalne prawdopodobieństwo w policy tego silnika.'));
    }
  };
  renderEngine(lc0, view?.lc0, 'lc0');
  renderEngine(maia, view?.maia, 'maia');
}

function playerCard(player) {
  const card = element('article', 'list-card');
  const main = element('div', 'card-main');
  const title = button(player.name, () => openPlayer(player.id), 'card-title-button');
  main.append(title);
  const details = [player.lichess_nick ? `Lichess: ${player.lichess_nick}` : '', player.rating ? `ranking: ${player.rating}` : '', `${player.game_count} wpisów`].filter(Boolean);
  main.append(element('p', '', details.join(' · ')));
  if (player.note) main.append(element('p', '', player.note));
  card.append(main);
  const actions = element('div', 'actions');
  actions.append(
    button('Edytuj', () => openPlayerDialog(player)),
    button('Usuń', () => removePlayer(player)),
  );
  card.append(actions);
  return card;
}

async function loadPlayers() {
  const data = await api('/chess/players');
  state.players = data.items;
  clear($('players-list'));
  if (!state.players.length) {
    $('players-list').append(element('div', 'empty', 'Nie ma jeszcze zawodników. Dodaj pierwszego.'));
    return;
  }
  for (const player of state.players) $('players-list').append(playerCard(player));
}

async function openPlayer(id) {
  const player = state.players.find((item) => item.id === id);
  if (!player) return;
  try {
    state.player = player;
    $('player-title').textContent = player.name;
    $('player-subtitle').textContent = [player.lichess_nick ? `Lichess: ${player.lichess_nick}` : '', player.rating ? `ranking: ${player.rating}` : '', player.note].filter(Boolean).join(' · ');
    showOnly('player');
    await loadGames();
  } catch (error) { notify(error.message, 'error'); }
}

async function loadGames() {
  if (!state.player) return;
  const data = await api(`/chess/players/${state.player.id}/games`);
  state.games = data.items;
  clear($('games-list'));
  if (!state.games.length) {
    $('games-list').append(element('div', 'empty', 'Ten zawodnik nie ma jeszcze partii ani pozycji.'));
    return;
  }
  for (const game of state.games) {
    const card = element('article', 'list-card');
    const main = element('div', 'card-main');
    main.append(button(`${game.white} – ${game.black}`, () => openGame(game.id), 'card-title-button'));
    main.append(element('p', '', [game.result, game.date, game.event, game.entry_type, game.source, game.analysis_status].filter(Boolean).join(' · ')));
    card.append(main);
    const actions = element('div', 'actions');
    actions.append(button('Edytuj', () => openGameDialog(game)), button('Usuń', () => removeGame(game)));
    card.append(actions);
    $('games-list').append(card);
  }
}

async function removePlayer(player) {
  const message = `Usunąć ${player.name}? Usuniętych zostanie ${player.game_count} powiązanych wpisów.`;
  if (!window.confirm(message)) return;
  try {
    await api(`/chess/players/${player.id}`, { method: 'DELETE' });
    notify(`Usunięto zawodnika i ${player.game_count} wpisów.`, 'success');
    await loadPlayers();
    showOnly('players');
  } catch (error) { notify(error.message, 'error'); }
}

async function removeGame(game) {
  if (!window.confirm(`Usunąć partię ${game.white} – ${game.black}?`)) return;
  try {
    await api(`/chess/games/${game.id}`, { method: 'DELETE' });
    notify('Partia została usunięta.', 'success');
    await loadGames();
  } catch (error) { notify(error.message, 'error'); }
}

function openPlayerDialog(player = null) {
  $('player-form').reset();
  $('player-id').value = player?.id ?? '';
  $('player-dialog-title').textContent = player ? 'Edytuj zawodnika' : 'Dodaj zawodnika';
  $('player-name').value = player?.name ?? '';
  $('player-lichess-nick').value = player?.lichess_nick ?? '';
  $('player-rating').value = player?.rating ?? '';
  $('player-note').value = player?.note ?? '';
  $('player-dialog').showModal();
}

function gameFormValues() {
  return {
    white: $('game-white').value.trim(),
    black: $('game-black').value.trim(),
    result: $('game-result').value,
    date: $('game-date').value,
    event: $('game-event').value.trim(),
    source: $('game-source').value.trim() || 'reczne',
    entryType: $('game-entry-type').value,
    boardOrientation: $('game-board-orientation').value === 'black' ? 'black' : 'white',
    note: $('game-note-input').value,
  };
}

function fillGameForm(game) {
  $('game-white').value = game.white ?? '';
  $('game-black').value = game.black ?? '';
  $('game-result').value = game.result ?? '*';
  $('game-date').value = game.date ?? '';
  $('game-event').value = game.event ?? '';
  $('game-source').value = game.source ?? 'reczne';
  $('game-entry-type').value = game.entry_type ?? 'partia';
  $('game-board-orientation').value = game.board_orientation === 'black' ? 'black' : 'white';
  $('game-pgn').value = game.pgn ?? '';
  $('game-start-fen').value = game.start_fen ?? '';
  $('game-note-input').value = game.note ?? '';
  $('game-result').dataset.touched = 'true';
}

function updateModePanels() {
  const editing = Boolean($('game-id').value);
  const mode = $('game-mode').value;
  $('game-mode-label').hidden = editing;
  document.querySelectorAll('[data-mode-panel]').forEach((panel) => {
    panel.hidden = editing || panel.dataset.modePanel !== mode;
  });
  $('game-pgn').closest('label').hidden = !editing && mode === 'file';
  $('game-fen-label').hidden = !editing && mode !== 'position';
  $('game-save-button').hidden = !editing && mode === 'file';
  if (!editing) $('game-entry-type').value = mode === 'position' ? 'pozycja' : 'partia';
}

async function openGameDialog(game = null) {
  if (game && game.pgn === undefined) {
    try {
      const data = await api(`/chess/games/${game.id}`);
      game = data.game;
      state.game = game;
    } catch (error) {
      notify(error.message, 'error');
      return;
    }
  }
  $('game-form').reset();
  $('game-id').value = game?.id ?? '';
  $('game-dialog-title').textContent = game ? 'Edytuj partię lub pozycję' : 'Dodaj wpis';
  $('game-mode').value = 'lichess';
  $('lichess-results').replaceChildren();
  $('pgn-file-games').replaceChildren();
  $('pgn-file-summary').textContent = '';
  $('pgn-file-import-button').hidden = true;
  state.fileGames = [];
  state.lichessGame = null;
  if (game) fillGameForm(game);
  else {
    $('game-source').value = 'reczne';
    $('game-entry-type').value = 'partia';
    $('game-board-orientation').value = 'white';
    $('game-result').dataset.touched = 'false';
  }
  updateModePanels();
  loadLichessConnection();
  $('game-dialog').showModal();
}

function parsedFromForm() {
  const values = gameFormValues();
  const pgn = $('game-pgn').value.trim();
  const fen = $('game-start-fen').value.trim();
  if (values.entryType === 'pozycja' || !pgn) return parsePositionInput(pgn, fen);
  return parsePgn(pgn);
}

async function saveGame(event) {
  event.preventDefault();
  if (!state.player) return;
  const editing = Boolean($('game-id').value);
  if (!editing && $('game-mode').value === 'file') return;
  try {
    const parsed = parsedFromForm();
    const values = gameFormValues();
    const mode = $('game-mode').value;
    const source = editing ? state.game?.source || values.source : mode === 'lichess' ? 'lichess' : mode === 'file' ? 'pgn' : 'reczne';
    const payload = payloadFromParsed(parsed, {
      entryType: values.entryType,
      source,
      white: values.white || undefined,
      black: values.black || undefined,
      result: $('game-result').dataset.touched === 'true' ? values.result : undefined,
      date: values.date || undefined,
      event: values.event || undefined,
      note: values.note,
      external_id: state.lichessGame?.id ?? null,
      board_orientation: values.boardOrientation,
      analysis_status: editing ? state.game?.analysis_status : 'Nieprzeanalizowana',
    });
    const path = editing ? `/chess/games/${state.game.id}` : `/chess/players/${state.player.id}/games`;
    const data = await api(path, { method: editing ? 'PATCH' : 'POST', body: payload });
    state.game = data.game;
    $('game-dialog').close();
    notify(editing ? 'Zapisano zmiany.' : 'Dodano wpis.', 'success');
    await loadGames();
    if (editing) await openGame(state.game.id);
  } catch (error) { notify(error.message, 'error'); }
}

function fillFromParsed(parsed, { id = null, source = 'lichess' } = {}) {
  const payload = payloadFromParsed(parsed, { entryType: 'partia', source, external_id: id });
  $('game-white').value = payload.white;
  $('game-black').value = payload.black;
  $('game-result').value = payload.result;
  $('game-result').dataset.touched = 'true';
  $('game-date').value = payload.date;
  $('game-event').value = payload.event;
  $('game-source').value = source;
  $('game-entry-type').value = 'partia';
  $('game-pgn').value = parsed.pgn;
  $('game-start-fen').value = payload.start_fen ?? '';
  state.lichessGame = id ? { id } : null;
}

async function fetchLichessGame() {
  const input = $('lichess-game-input').value.trim();
  if (!input) return notify('Wklej link albo ID partii Lichess.', 'error');
  try {
    const data = await api(`/chess/lichess/game?game=${encodeURIComponent(input)}`);
    fillFromParsed(parsePgn(data.game.pgn), { id: data.game.id });
    notify('Pobrano partię. Sprawdź metadane i zapisz.', 'success');
  } catch (error) { notify(error.message, 'error'); }
}

async function fetchLichessRecent() {
  const nick = $('lichess-nick-input').value.trim() || state.player?.lichess_nick || '';
  if (!nick) return notify('Podaj nick na Lichess.', 'error');
  try {
    const data = await api(`/chess/lichess/games?nick=${encodeURIComponent(nick)}&limit=10`);
    clear($('lichess-results'));
    if (!data.items.length) {
      $('lichess-results').append(element('p', 'muted', 'Lichess nie zwrócił partii dla tego nicku.'));
      return;
    }
    for (const game of data.items) {
      const item = element('div', 'select-item');
      item.append(button(`${game.white} – ${game.black} (${game.result})`, () => {
        try {
          fillFromParsed(parsePgn(game.pgn), { id: game.id });
          notify('Wybrano partię z Lichess.', 'success');
        } catch (error) { notify(error.message, 'error'); }
      }, 'button small'));
      item.append(element('small', '', [game.date, game.event].filter(Boolean).join(' · ')));
      $('lichess-results').append(item);
    }
  } catch (error) { notify(error.message, 'error'); }
}

function renderLichessConnection(status) {
  const label = $('lichess-connection-status');
  const oauth = $('lichess-oauth-button');
  const disconnect = $('lichess-disconnect-button');
  if (status.connected) {
    label.textContent = `Połączono z Lichess${status.username ? ` (${status.username})` : ''}.`;
    oauth.hidden = true;
    disconnect.hidden = false;
    return;
  }
  label.textContent = status.configured === false
    ? 'Logowanie Lichess wymaga konfiguracji backendu.'
    : status.reason === 'expired'
      ? 'Sesja Lichess wygasła — zaloguj się ponownie.'
      : 'Niepołączono z Lichess — prywatne studia wymagają logowania.';
  oauth.hidden = false;
  oauth.disabled = status.configured === false;
  disconnect.hidden = true;
}

async function loadLichessConnection() {
  try {
    const status = await api('/chess/lichess/connection');
    renderLichessConnection(status);
    return status;
  } catch (error) {
    $('lichess-connection-status').textContent = error.message;
    notify(error.message, 'error');
    return null;
  }
}

async function startLichessOAuth() {
  try {
    const data = await api('/chess/lichess/oauth/start', { method: 'POST', body: {} });
    const popup = window.open(data.url, '_blank');
    if (popup) popup.opener = null;
    else notify('Zezwól przeglądarce na otwarcie nowej karty logowania Lichess.', 'error');
  } catch (error) { notify(error.message, 'error'); }
}

async function disconnectLichess() {
  try {
    await api('/chess/lichess/connection', { method: 'DELETE' });
    renderLichessConnection({ connected: false, configured: true });
    notify('Rozłączono konto Lichess.', 'success');
  } catch (error) { notify(error.message, 'error'); }
}

function handleLichessCallback() {
  const params = new URLSearchParams(location.search);
  const result = params.get('lichess');
  if (!result) return;
  const reason = params.get('reason');
  const messages = {
    lichess_oauth_not_configured: 'Logowanie Lichess wymaga konfiguracji klucza szyfrowania na backendzie.',
    lichess_oauth_state_invalid: 'Sesja logowania Lichess wygasła — spróbuj ponownie.',
    lichess_oauth_failed: 'Lichess nie przyjął logowania — spróbuj ponownie.',
  };
  notify(
    result === 'connected'
      ? 'Połączono konto Lichess. Możesz pobierać prywatne udostępnione studia.'
      : messages[reason] || 'Logowanie Lichess nie powiodło się — spróbuj ponownie.',
    result === 'connected' ? 'success' : 'error',
  );
  replaceHistory(location.pathname);
}

function readPgnFile() {
  const file = $('pgn-file').files[0];
  if (!file) return notify('Wybierz plik .pgn.', 'error');
  if (file.size > 10_000_000) return notify('Plik jest za duży (limit 10 MB).', 'error');
  file.text().then((text) => {
    const result = parsePgnCollection(text);
    state.fileGames = result.games.map((parsed, index) => ({ parsed, selected: true, index }));
    clear($('pgn-file-games'));
    $('pgn-file-summary').textContent = `Znaleziono ${result.games.length} poprawnych i ${result.errors.length} niepoprawnych wpisów.`;
    for (const error of result.errors) $('pgn-file-games').append(element('p', 'muted', `Błąd w partii ${error.index}: ${error.message}`));
    state.fileGames.forEach((entry, index) => {
      const item = element('label', 'select-item');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      checkbox.addEventListener('change', () => { entry.selected = checkbox.checked; });
      const text = element('span', '', `${entry.parsed.headers.White || '?'} – ${entry.parsed.headers.Black || '?'} (${entry.parsed.headers.Result || '*'})`);
      text.append(element('small', '', `Wpis ${index + 1}`));
      item.append(checkbox, text);
      $('pgn-file-games').append(item);
    });
    $('pgn-file-import-button').hidden = state.fileGames.length === 0;
  }).catch((error) => notify(error.message, 'error'));
}

async function importSelectedPgn() {
  const selected = state.fileGames.filter((entry) => entry.selected);
  if (!selected.length) return notify('Zaznacz co najmniej jedną partię.', 'error');
  const importButton = $('pgn-file-import-button');
  importButton.disabled = true;
  let imported = 0;
  try {
    for (const entry of selected) {
      const payload = payloadFromParsed(entry.parsed, { entryType: 'partia', source: 'pgn' });
      await api(`/chess/players/${state.player.id}/games`, { method: 'POST', body: payload });
      imported += 1;
    }
    notify(`Zaimportowano ${imported} partii.`, 'success');
    $('game-dialog').close();
    await loadGames();
  } catch (error) {
    notify(`Zaimportowano ${imported} z ${selected.length} partii: ${error.message}`, 'error');
    await loadGames();
  } finally {
    importButton.disabled = false;
  }
}

function currentFen() {
  return state.fens[state.ply] || state.parsed?.startFen || '';
}

function tacticalDetailsFor(side, metricName) {
  const metric = state.tacticalStats?.sides?.[side]?.metrics?.[metricName];
  if (!metric) return [];
  const result = metric.details.map((detail) => ({ detail, prefix: '' }));
  for (const detail of metric.weakerDetails || []) result.push({ detail, prefix: 'Dodatkowo: ' });
  for (const detail of metric.riskyDetails || []) result.push({ detail, prefix: 'Ryzykowne: ' });
  return result;
}

function tacticalCellText(metricName, metric) {
  if (metricName === 'check1') return metric.value ? `Tak (${metric.value})` : 'Nie';
  if (metricName === 'attackers' && metric.targetCount > 0) return `${metric.value} · do zbicia: ${metric.capturableCount}`;
  return metric.value ? String(metric.value) : '0';
}

function renderTacticalStats(fen) {
  const panel = $('tactical-stats');
  if (!panel) return;
  state.tacticalSelection = null;
  clear($('tactical-stats-details'));
  $('tactical-stats-details').hidden = true;
  let stats;
  try {
    stats = calculateTacticalStats(fen);
    state.tacticalStats = stats;
  } catch (error) {
    state.tacticalStats = null;
    $('tactical-stats-status').textContent = 'Nieprawidłowy FEN';
    $('tactical-stats-edge').hidden = true;
    for (const side of ['w', 'b']) {
      const marker = $(side === 'w' ? 'tactical-white-turn' : 'tactical-black-turn');
      marker.textContent = '';
      marker.classList.remove('potential');
    }
    for (const cell of panel.querySelectorAll('.tactical-cell')) {
      cell.disabled = true;
      cell.textContent = '—';
      cell.className = 'tactical-cell';
    }
    return;
  }
  $('tactical-stats-status').textContent = `${stats.turn === 'w' ? 'Białe' : 'Czarne'} na ruchu`;
  for (const side of ['w', 'b']) {
    const marker = $(side === 'w' ? 'tactical-white-turn' : 'tactical-black-turn');
    const sideStats = stats.sides[side];
    marker.textContent = sideStats.onMove ? 'na ruchu' : 'potencjalne';
    if (sideStats.inCheck) marker.textContent += ' · szach';
    marker.classList.toggle('potential', !sideStats.onMove);
  }
  const edge = $('tactical-stats-edge');
  edge.hidden = !stats.turnInCheck;
  edge.textContent = stats.turnInCheck
    ? 'Strona na ruchu jest w szachu. Dla strony przeciwnej użyto ataków geometrycznych/pseudo-legalnych; jej groźby są potencjalne.'
    : '';
  for (const cell of panel.querySelectorAll('.tactical-cell')) {
    const side = cell.dataset.tacticalSide;
    const metricName = cell.dataset.tacticalMetric;
    const metric = stats.sides[side].metrics[metricName];
    const hasDetails = metric.value > 0 || (metric.weakerDetails?.length || 0) > 0 || (metric.riskyDetails?.length || 0) > 0;
    const text = tacticalCellText(metricName, metric);
    cell.disabled = !hasDetails;
    cell.textContent = text;
    cell.className = `tactical-cell${metric.value > 0 ? ' positive' : ''}${stats.sides[side].onMove ? '' : ' potential'}`;
    const sideName = stats.sides[side].name;
    cell.setAttribute('aria-label', `${sideName}, ${TACTICAL_METRIC_LABELS[metricName]}: ${text}`);
    const previews = tacticalDetailsFor(side, metricName).slice(0, 3).map((item) => item.prefix + item.detail.text);
    if (metricName === 'attackers') previews.unshift(`Do zbicia: ${metric.capturableCount} · zagrożone: ${metric.vulnerableCount}`);
    cell.title = previews.length ? previews.join('\n') : `${sideName}: ${text}`;
  }
}

function clearTacticalDetails(refresh = true) {
  state.tacticalSelection = null;
  const details = $('tactical-stats-details');
  clear(details);
  details.hidden = true;
  if (refresh) updateBoardAnnotations();
}

function showTacticalDetails(side, metricName, locked = false) {
  const sideStats = state.tacticalStats?.sides?.[side];
  const metric = sideStats?.metrics?.[metricName];
  if (!metric) return;
  const items = tacticalDetailsFor(side, metricName);
  if (!items.length) return;
  state.tacticalSelection = { side, metric: metricName, locked };
  const container = $('tactical-stats-details');
  clear(container);
  const title = `${sideStats.name} · ${TACTICAL_METRIC_LABELS[metricName]} (${sideStats.onMove ? 'na ruchu' : 'potencjalne'})`;
  container.append(element('p', 'tactical-details-heading', title));
  const list = element('ul');
  for (const item of items.slice(0, 8)) list.append(element('li', '', item.prefix + item.detail.text));
  container.append(list);
  if (items.length > 8) container.append(element('p', 'muted', `… i ${items.length - 8} kolejnych.`));
  if (metricName === 'attackers') container.append(element('p', 'muted', `Do zbicia (zaatakowane figury): ${metric.capturableCount} · zagrożone: ${metric.vulnerableCount} · w tym wiszące: ${metric.hangingCount}`));
  if (metricName === 'check1') container.append(element('p', 'muted', `Bezpieczne: ${metric.safeCount}; do zbicia/ryzykowne: ${metric.riskyCount}`));
  container.hidden = false;
  updateBoardAnnotations();
}

function tacticalSquareName(square) {
  return `${'abcdefgh'[square % 8]}${Math.floor(square / 8) + 1}`;
}

function updateTacticalBoardAnnotations() {
  if (!state.board) return;
  state.board.clearCircles?.();
  const groups = [
    {
      selection: state.tacticalSelection, key: 'metric', stats: state.tacticalStats,
      getItems: (side, key) => tacticalDetailsFor(side, key).map((item) => item.detail),
      activeColor: '#7fb3ff', potentialColor: '#9ba9bc',
    },
    {
      selection: state.tensionSelection, key: 'component', stats: state.tensionStats,
      getItems: tensionDetailsFor, activeColor: '#f6ad55', potentialColor: '#b6c5d8',
    },
    {
      selection: state.rulesSelection, key: 'id', stats: state.rulesStats, color: '#c4a2e8',
      getItems: (side, key) => {
        const rule = state.rulesStats?.byId?.[key];
        return rule ? [rule.w, rule.b].filter(Boolean) : [];
      },
    },
  ];
  const circles = new Map();
  const arrows = new Map();
  for (const group of groups) {
    const selection = group.selection;
    if (!selection) continue;
    const key = selection[group.key];
    const color = group.color || (group.stats?.sides?.[selection.side]?.onMove ? group.activeColor : group.potentialColor);
    for (const item of group.getItems(selection.side, key).slice(0, 4)) {
      for (const square of item.squares || []) {
        const name = tacticalSquareName(square);
        circles.set(`${color}:${name}`, { square: name, color, opacity: 0.35 });
      }
      for (const arrow of item.arrows || []) arrows.set(`${color}:${arrow.start}:${arrow.end}`, { ...arrow, color, size: 'small', opacity: 0.65 });
    }
  }
  for (const circle of circles.values()) state.board.addCircle?.(circle);
  for (const arrow of [...arrows.values()].slice(0, 12)) state.board.addArrow?.(arrow);
}

function updateBoardAnnotations() {
  updateLastMoveArrow();
  updateTacticalBoardAnnotations();
}

function bindTacticalStatsEvents() {
  const panel = $('tactical-stats');
  if (!panel) return;
  const cellFrom = (event) => event.target.closest?.('.tactical-cell');
  panel.addEventListener('click', (event) => {
    const cell = cellFrom(event);
    if (!cell || cell.disabled) return;
    const side = cell.dataset.tacticalSide;
    const metric = cell.dataset.tacticalMetric;
    const current = state.tacticalSelection;
    if (current?.locked && current.side === side && current.metric === metric) clearTacticalDetails();
    else showTacticalDetails(side, metric, true);
  });
  panel.addEventListener('mouseover', (event) => {
    const cell = cellFrom(event);
    if (!cell || cell.disabled || state.tacticalSelection?.locked) return;
    showTacticalDetails(cell.dataset.tacticalSide, cell.dataset.tacticalMetric);
  });
  panel.addEventListener('mouseleave', () => {
    if (!state.tacticalSelection?.locked) clearTacticalDetails();
  });
  panel.addEventListener('focusin', (event) => {
    const cell = cellFrom(event);
    if (!cell || cell.disabled || state.tacticalSelection?.locked) return;
    showTacticalDetails(cell.dataset.tacticalSide, cell.dataset.tacticalMetric);
  });
  panel.addEventListener('focusout', () => {
    if (!state.tacticalSelection?.locked) clearTacticalDetails();
  });
}

function tensionDetailsFor(side, componentName) {
  return state.tensionStats?.sides?.[side]?.components?.[componentName]?.details || [];
}

function tensionCellText(componentName, component) {
  if (componentName === 'pawns') return `${component.centralPairs}/${component.pairs} · ${component.legalCaptures} bić`;
  if (componentName === 'mutualPieces') return String(component.count);
  if (componentName === 'piecePressure') return `${component.count} · ${component.weight.toFixed(1)}`;
  if (componentName === 'contested') return component.weight.toFixed(1);
  return String(component.count || 0);
}

function renderTensionStats(fen, previousFen, ply) {
  const panel = $('tension-stats');
  if (!panel) return;
  state.tensionSelection = null;
  clear($('tension-stats-details'));
  $('tension-stats-details').hidden = true;
  let stats;
  try {
    stats = calculateTensionStats(fen, previousFen, ply);
    state.tensionStats = stats;
  } catch {
    state.tensionStats = null;
    $('tension-stats-status').textContent = 'Nieprawidłowy FEN';
    for (const id of ['tension-white-score', 'tension-black-score', 'tension-total-score']) $(id).textContent = '—';
    for (const id of ['tension-white-level', 'tension-black-level', 'tension-total-level']) $(id).textContent = '';
    for (const id of ['tension-white-bar', 'tension-black-bar']) $(id).style.width = '0%';
    $('tension-delta').textContent = 'Δ —';
    $('tension-delta').className = 'tension-delta';
    for (const side of ['w', 'b']) {
      const marker = $(side === 'w' ? 'tension-white-turn' : 'tension-black-turn');
      marker.textContent = '';
      marker.classList.remove('potential');
    }
    for (const cell of panel.querySelectorAll('.tension-cell')) {
      cell.disabled = true;
      cell.textContent = '—';
      cell.className = 'tension-cell';
    }
    return;
  }
  $('tension-stats-status').textContent = `${stats.turn === 'w' ? 'Białe' : 'Czarne'} na ruchu`;
  for (const side of ['w', 'b']) {
    const item = stats.sides[side];
    const prefix = side === 'w' ? 'white' : 'black';
    $(`tension-${prefix}-score`).textContent = `${item.score}/100`;
    $(`tension-${prefix}-level`).textContent = item.level;
    $(`tension-${prefix}-bar`).style.width = `${item.score}%`;
    const marker = $(`tension-${prefix}-turn`);
    marker.textContent = item.onMove ? 'na ruchu' : 'potencjalne';
    if (item.inCheck) marker.textContent += ' · szach';
    marker.classList.toggle('potential', !item.onMove);
  }
  $('tension-total-score').textContent = `${stats.total.score}/100`;
  $('tension-total-level').textContent = stats.total.level;
  const delta = stats.delta;
  const deltaNode = $('tension-delta');
  if (!delta.available) {
    deltaNode.textContent = 'Δ —';
    deltaNode.className = 'tension-delta';
  } else {
    const arrow = delta.total > 0 ? '↑' : delta.total < 0 ? '↓' : '→';
    const sign = delta.total > 0 ? '+' : '';
    deltaNode.textContent = `Δ ${arrow} ${sign}${delta.total} · ${delta.label}`;
    deltaNode.className = `tension-delta ${delta.label === 'buduje napięcie' ? 'build' : delta.label === 'rozładowuje napięcie' ? 'relieve' : 'maintain'}`;
  }
  for (const cell of panel.querySelectorAll('.tension-cell')) {
    const side = cell.dataset.tensionSide;
    const componentName = cell.dataset.tensionComponent;
    const component = stats.sides[side].components[componentName];
    const hasDetails = component.raw > 0 || (component.details?.length || 0) > 0;
    const text = tensionCellText(componentName, component);
    cell.disabled = !hasDetails;
    cell.textContent = text;
    cell.className = `tension-cell${component.raw > 0 ? ' positive' : ''}${stats.sides[side].onMove ? '' : ' potential'}`;
    cell.setAttribute('aria-label', `${stats.sides[side].name}, ${TENSION_COMPONENT_LABELS[componentName]}: ${text}`);
    const previews = tensionDetailsFor(side, componentName).slice(0, 3).map((item) => item.text);
    cell.title = previews.length ? previews.join('\n') : `${stats.sides[side].name}: ${text}`;
  }
}

function clearTensionDetails(refresh = true) {
  state.tensionSelection = null;
  const details = $('tension-stats-details');
  clear(details);
  details.hidden = true;
  if (refresh) updateBoardAnnotations();
}

function showTensionDetails(side, componentName, locked = false) {
  const sideStats = state.tensionStats?.sides?.[side];
  const component = sideStats?.components?.[componentName];
  if (!component) return;
  const items = tensionDetailsFor(side, componentName);
  if (!items.length) return;
  state.tensionSelection = { side, component: componentName, locked };
  const container = $('tension-stats-details');
  clear(container);
  const title = `${sideStats.name} · ${TENSION_COMPONENT_LABELS[componentName]} (${sideStats.onMove ? 'na ruchu' : 'potencjalne'})`;
  container.append(element('p', 'tactical-details-heading', title));
  const list = element('ul');
  for (const item of items.slice(0, 8)) list.append(element('li', '', item.text));
  container.append(list);
  if (items.length > 8) container.append(element('p', 'muted', `… i ${items.length - 8} kolejnych.`));
  if (componentName === 'pawns') container.append(element('p', 'muted', `Obrona: ${component.defendedPawns}/${component.involved}; obrońcy: ${component.defenders}; ataki: ${component.attacked}; legalne bicia: ${component.legalCaptures} (w tym en passant: ${component.enPassantCaptures})`));
  if (componentName === 'contested') container.append(element('p', 'muted', `Pola sporne: ${component.count}; waga ataków: ${component.weight}; waga pól: ${component.squareWeight}`));
  container.hidden = false;
  updateBoardAnnotations();
}

function bindTensionStatsEvents() {
  const panel = $('tension-stats');
  if (!panel) return;
  const cellFrom = (event) => event.target.closest?.('.tension-cell');
  panel.addEventListener('click', (event) => {
    const cell = cellFrom(event);
    if (cell) {
      if (cell.disabled) return;
      const side = cell.dataset.tensionSide;
      const component = cell.dataset.tensionComponent;
      const current = state.tensionSelection;
      if (current?.locked && current.side === side && current.component === component) clearTensionDetails();
      else showTensionDetails(side, component, true);
      return;
    }
    const row = event.target.closest?.('tr[data-tension-component]');
    if (row && event.target.closest?.('th') && state.tensionStats) showTensionDetails(state.tensionStats.turn, row.dataset.tensionComponent, true);
  });
  panel.addEventListener('mouseover', (event) => {
    const cell = cellFrom(event);
    if (!cell || cell.disabled || state.tensionSelection?.locked) return;
    showTensionDetails(cell.dataset.tensionSide, cell.dataset.tensionComponent);
  });
  panel.addEventListener('mouseleave', () => {
    if (!state.tensionSelection?.locked) clearTensionDetails();
  });
  panel.addEventListener('focusin', (event) => {
    const cell = cellFrom(event);
    if (!cell || cell.disabled || state.tensionSelection?.locked) return;
    showTensionDetails(cell.dataset.tensionSide, cell.dataset.tensionComponent);
  });
  panel.addEventListener('focusout', () => {
    if (!state.tensionSelection?.locked) clearTensionDetails();
  });
}

function rulesContext() {
  return {
    fen: currentFen(),
    prevFen: state.ply > 0 ? state.fens[state.ply - 1] : null,
    ply: state.ply,
    move: state.parsed?.moves?.[state.ply - 1] || null,
    moveHistory: state.parsed?.moves?.slice(0, state.ply) || [],
    tactical: state.tacticalStats,
    tension: state.tensionStats,
    analysis: state.analysisResult?.plies?.find((item) => item.ply === state.ply) || null,
    gameId: state.game?.id,
  };
}

function ruleStatusText(item) {
  if (item.code === 'no_engine') return 'Ręczne / no_engine';
  if (item.code === 'error') return 'Błąd oceny';
  return STATUS_LABELS[item.status] || item.status;
}
function rulePhaseText(phase) { return RULE_PHASE_LABELS[phase] || 'Wszystkie fazy'; }
function normalizeRulesText(value) { return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function rulesStorageKey() { return `szachalizator_rules_${state.game?.id || 'local'}_${state.ply}`; }
function loadRulesNotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(rulesStorageKey()) || '{}');
    state.rulesManualNotes = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { state.rulesManualNotes = {}; }
}
function manualNoteKey(ruleId, side) { return `${ruleId}:${side}`; }
function getManualNote(ruleId, side) { return state.rulesManualNotes[manualNoteKey(ruleId, side)] || ''; }
function setManualNote(ruleId, side, status) {
  const key = manualNoteKey(ruleId, side);
  const notes = { ...state.rulesManualNotes };
  if (notes[key] === status) delete notes[key];
  else notes[key] = status;
  state.rulesManualNotes = notes;
  try { localStorage.setItem(rulesStorageKey(), JSON.stringify(notes)); } catch { /* magazyn przeglądarki może być niedostępny */ }
  renderRulesDetails();
}
function rulesIssue(rule) { return [rule.w, rule.b].some((item) => ['warning', 'violation'].includes(item.status)); }
function renderRulesList() {
  const stats = state.rulesStats;
  const list = $('rules-list');
  if (!list) return;
  clear(list);
  if (!stats) return;
  $('rules-summary').textContent = `Naruszenia: ${stats.summary.violations} · Uwagi: ${stats.summary.warnings} · OK: ${stats.summary.ok} · Ręczne / brak silnika: ${stats.summary.manual}`;
  $('rules-phase-badge').textContent = stats.phaseLabel;
  const group = $('rules-group-filter').value;
  const phase = $('rules-phase-filter').value;
  const status = $('rules-status-filter').value;
  const mode = $('rules-mode-filter').value;
  const query = normalizeRulesText($('rules-search').value);
  const filtered = stats.results.filter((rule) => {
    if (group !== 'all' && rule.group !== group) return false;
    if (phase === 'matching' && !phaseMatches(rule, stats.phase)) return false;
    if (status === 'issues' && !rulesIssue(rule)) return false;
    if (status === 'auto' && (rule.w.status === 'manual' || rule.b.status === 'manual')) return false;
    if (mode === 'fen' && !rule.mode.includes('FEN')) return false;
    if (mode === 'move' && !rule.mode.includes('RUCH')) return false;
    if (mode === 'engine' && !rule.mode.includes('SILNIK')) return false;
    if (mode === 'manual' && !rule.mode.includes('RĘCZNE')) return false;
    if (query && !normalizeRulesText(`${rule.id} ${rule.group} ${rule.title} ${rule.question} ${rule.hint} ${rule.mode}`).includes(query)) return false;
    return true;
  });
  if (!filtered.length) {
    list.append(element('div', 'rules-empty', 'Brak pytań pasujących do filtrów.'));
    return;
  }
  for (const groupName of RULE_GROUPS) {
    const groupResults = filtered.filter((rule) => rule.group === groupName);
    if (!groupResults.length) continue;
    const details = element('details', 'rules-group');
    details.open = groupResults.some(rulesIssue);
    const summary = element('summary', 'rules-group-summary');
    summary.append(element('span', '', groupName), element('span', 'muted', `${groupResults.length} pytań`));
    details.append(summary);
    const table = element('table', 'rules-table');
    const head = element('thead');
    const headRow = element('tr');
    for (const side of ['w', 'b']) {
      const th = element('th', '', side === 'w' ? 'Białe ' : 'Czarne ');
      th.append(element('span', 'tactical-turn', stats.sides?.[side]?.onMove || stats.turn === side ? 'na ruchu' : 'potencjalne'));
      headRow.append(th);
      if (side === 'w') headRow.append(element('th', '', 'Pytanie'));
    }
    head.append(headRow);
    table.append(head);
    const body = element('tbody');
    for (const rule of groupResults) {
      const row = element('tr', 'rules-row');
      row.dataset.ruleId = rule.id;
      row.tabIndex = 0;
      const choose = () => selectRule(rule.id);
      row.addEventListener('click', choose);
      row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
      for (const side of ['w', 'b']) {
        const item = rule[side];
        const cell = element('td');
        const status = element('button', `rules-status status-${item.status}`, ruleStatusText(item));
        status.type = 'button';
        status.title = item.evidence;
        status.addEventListener('click', (event) => { event.stopPropagation(); selectRule(rule.id); });
        cell.append(status);
        row.append(cell);
        if (side === 'w') {
          const question = element('th');
          question.append(element('div', 'rules-question-title', rule.title));
          question.append(element('div', 'rules-question-text', rule.question));
          const badges = element('div', 'rules-badges');
          badges.append(element('span', 'rules-badge', rule.id), element('span', 'rules-badge', rulePhaseText(rule.phase)), element('span', 'rules-badge', rule.mode));
          question.append(badges);
          row.append(question);
        }
      }
      body.append(row);
    }
    table.append(body);
    details.append(table);
    list.append(details);
  }
}
function renderRulesDetails() {
  const container = $('rules-details');
  const rule = state.rulesStats?.byId?.[state.rulesSelection?.id];
  if (!container || !rule) { if (container) container.hidden = true; return; }
  clear(container);
  container.append(element('p', 'tactical-details-heading', `${rule.id} · ${rule.title}`));
  for (const side of ['w', 'b']) {
    const item = rule[side];
    const row = element('div', 'rules-evidence');
    row.append(element('strong', '', `${side === 'w' ? 'Białe' : 'Czarne'}: ${ruleStatusText(item)}`), element('p', '', item.evidence));
    container.append(row);
  }
  container.append(element('p', 'rules-hint', `Podpowiedź: ${rule.hint}`));
  const manualSides = ['w', 'b'].filter((side) => rule[side].status === 'manual');
  if (manualSides.length) {
    const actions = element('div', 'rules-manual-actions');
    for (const side of manualSides) {
      const note = getManualNote(rule.id, side);
      actions.append(element('span', 'muted', `${side === 'w' ? 'Białe' : 'Czarne'}: ${note ? `notatka ${STATUS_LABELS[note]}` : 'brak notatki'}`));
      actions.append(button('OK', () => setManualNote(rule.id, side, 'ok'), 'button small'));
      actions.append(button('Uwaga', () => setManualNote(rule.id, side, 'warning'), 'button small'));
    }
    container.append(actions);
  }
  container.hidden = false;
  updateBoardAnnotations();
}
function selectRule(id) {
  state.rulesSelection = { id, locked: true };
  renderRulesDetails();
}
function clearRulesDetails(refresh = true) {
  state.rulesSelection = null;
  const details = $('rules-details');
  clear(details);
  details.hidden = true;
  if (refresh) updateBoardAnnotations();
}
function renderRules() {
  if (!$('rules-list')) return;
  state.rulesSelection = null;
  clear($('rules-details'));
  $('rules-details').hidden = true;
  loadRulesNotes();
  try {
    state.rulesStats = evaluateChessRules(rulesContext());
  } catch (error) {
    state.rulesStats = null;
    clear($('rules-list'));
    $('rules-list').append(element('div', 'rules-empty', `Nie udało się ocenić reguł: ${error.message}`));
    $('rules-summary').textContent = '';
    $('rules-phase-badge').textContent = '';
    return;
  }
  renderRulesList();
}
function bindRulesEvents() {
  for (const id of ['rules-group-filter', 'rules-phase-filter', 'rules-status-filter', 'rules-mode-filter']) $(id).addEventListener('change', renderRulesList);
  $('rules-search').addEventListener('input', renderRulesList);
}

const HEURISTIC_CATEGORY_LABELS = {
  material: 'Materiał', piece_activity: 'Aktywność figur', king_safety: 'Bezpieczeństwo króla',
  pawn_structure: 'Struktura pionowa', center_and_space: 'Centrum i przestrzeń', initiative: 'Inicjatywa',
  piece_coordination: 'Współpraca figur', weak_squares: 'Słabe pola i placówki', endgame_potential: 'Potencjał końcówki',
};
function heuristicNumber(value) { return Number(value || 0).toFixed(2).replace('.', ','); }
function renderHeuristicEvaluation() {
  const summary = $('heuristic-summary');
  if (!summary) return;
  try {
    const stats = calculateHeuristicEvaluation(currentFen(), {
      tactical: state.tacticalStats,
      tension: state.tensionStats,
      ply: state.ply,
    });
    state.heuristicStats = stats;
    clear(summary);
    summary.append(element('div', 'heuristic-verdict', stats.evaluation.advantage_label));
    summary.append(element('div', 'heuristic-score', `Wynik: białe ${heuristicNumber(stats.evaluation.white_score)} · czarne ${heuristicNumber(stats.evaluation.black_score)}`));
    summary.append(element('div', 'heuristic-meta', `${RULE_PHASE_LABELS[stats.evaluation.phase] || stats.evaluation.phase} · pewność ${Math.round(stats.evaluation.confidence * 100)}%`));
    const playability = $('heuristic-playability');
    clear(playability);
    for (const side of ['white', 'black']) {
      const item = stats.playability[side];
      const card = element('article', 'heuristic-play-card');
      card.append(element('h3', '', side === 'white' ? 'Białe' : 'Czarne'));
      card.append(element('strong', '', `${heuristicNumber(item.score)}/10`));
      card.append(element('p', '', item.description));
      if (stats.playability.easier_game === side) card.append(element('span', 'heuristic-easier', 'Łatwiejsza gra'));
      playability.append(card);
    }
    if (stats.playability.easier_game === 'equal') playability.append(element('span', 'heuristic-easier', 'Podobna łatwość gry'));
    const categories = $('heuristic-categories');
    clear(categories);
    for (const [name, category] of Object.entries(stats.categories)) {
      const card = element('article', 'heuristic-category');
      card.append(element('h3', '', HEURISTIC_CATEGORY_LABELS[name] || name));
      card.append(element('div', 'heuristic-category-score', `Białe ${heuristicNumber(category.white)} · Czarne ${heuristicNumber(category.black)}`));
      card.append(element('div', 'heuristic-category-weight', `waga ${category.weight}%`));
      const list = element('ul');
      for (const detail of category.details.slice(0, 3)) list.append(element('li', '', detail.text));
      card.append(list);
      categories.append(card);
    }
    const plans = $('heuristic-plans');
    clear(plans);
    for (const side of ['white', 'black']) {
      const block = element('div');
      block.append(element('h3', '', side === 'white' ? 'Białe' : 'Czarne'));
      const list = element('ul', 'heuristic-plans');
      const items = stats.strategic_plans[side];
      if (items.length) for (const plan of items) list.append(element('li', '', plan));
      else list.append(element('li', '', 'Brak wyraźnego planu wynikającego z pozycji.'));
      block.append(list);
      plans.append(block);
    }
    const factors = $('heuristic-factors');
    clear(factors);
    const list = element('ul', 'heuristic-factors');
    if (stats.key_factors.length) for (const factor of stats.key_factors) list.append(element('li', '', factor));
    else list.append(element('li', '', 'Brak dominującego czynnika — pozycja jest zrównoważona.'));
    factors.append(list);
  } catch (error) {
    state.heuristicStats = null;
    clear(summary);
    summary.append(element('div', 'heuristic-empty', `Nie udało się ocenić pozycji: ${error.message}`));
    for (const id of ['heuristic-playability', 'heuristic-categories', 'heuristic-plans', 'heuristic-factors']) clear($(id));
  }
}

function currentFullPgn() {
  return fullPgn(state.parsed, state.game?.pgn || '');
}

let boardResizeTimer = null;

function resizeBoard() {
  state.board?.resize?.();
  syncMovesHeight();
}

function scheduleBoardResize() {
  clearTimeout(boardResizeTimer);
  boardResizeTimer = setTimeout(resizeBoard, 60);
}

function syncMovesHeight() {
  const board = $('board-wrap');
  const column = document.querySelector('.moves-column');
  const list = document.querySelector('.moves-list');
  if (!board || !column || !list) return;
  const chrome = column.offsetHeight - list.offsetHeight;
  list.style.maxHeight = `${Math.max(220, board.offsetHeight - chrome)}px`;
}

function renderMoves() {
  const list = $('moves-list');
  clear(list);
  if (!state.parsed?.moves.length) {
    list.append(element('p', 'muted', 'Brak ruchów — wyświetlona jest pozycja startowa.'));
    return;
  }
  for (let index = 0; index < state.parsed.moves.length; index += 2) {
    const row = element('div', 'move-row');
    row.append(element('span', 'move-number', `${Math.floor(index / 2) + 1}.`));
    for (const moveIndex of [index, index + 1]) {
      if (moveIndex >= state.parsed.moves.length) {
        row.append(element('span', 'move-placeholder'));
        continue;
      }
      const move = state.parsed.moves[moveIndex];
      const mistake = state.analysisMistakes.get(moveIndex + 1);
      const classes = `move-button${state.ply === moveIndex + 1 ? ' active' : ''}${mistake ? ` mistake-${mistake.error_class}` : ''}${mistake?.candidate === 'inaccuracy' ? ' mistake-inaccuracy' : ''}`;
      const moveButton = button(move.san, () => goToPly(moveIndex + 1), classes);
      if (mistake) moveButton.title = `${errorLabel(mistake.error_class)}: ${tagLabel(mistake.primary_tag)}`;
      row.append(moveButton);
    }
    list.append(row);
  }
  const active = list.querySelector('.move-button.active');
  if (active) {
    const activeRect = active.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (activeRect.top < listRect.top) list.scrollTop += activeRect.top - listRect.top;
    else if (activeRect.bottom > listRect.bottom) list.scrollTop += activeRect.bottom - listRect.bottom;
  }
}

function showAnalysisDetails(plyNumber) {
  const container = $('analysis-details-content');
  clear(container);
  const result = state.analysisResult;
  if (!result) {
    $('analysis-details').hidden = true;
    return;
  }
  const ply = result.plies?.find((item) => item.ply === plyNumber);
  if (!ply) {
    $('analysis-details').hidden = true;
    return;
  }
  $('analysis-details').hidden = false;
  const beforeValue = Number.isFinite(ply.win_pct_before) ? ply.win_pct_before : ply.expected_before;
  const afterValue = Number.isFinite(ply.win_pct_after) ? ply.win_pct_after : ply.expected_after;
  const drop = Number.isFinite(ply.win_pct_drop) ? ply.win_pct_drop : ply.wdl_drop;
  const rawDrop = Number.isFinite(ply.raw_wdl_drop) ? ply.raw_wdl_drop : null;
  const list = element('dl', 'analysis-detail-grid');
  const rows = [
    ['Półruch', ply.san || 'pozycja'],
    ['Pozycja', ply.ply ? 'przed ruchem → po ruchu' : 'bieżąca pozycja'],
    ['Win%', `${formatPercent(beforeValue)} → ${formatPercent(afterValue)}`],
    ['Spadek Win% / klasa', (drop == null ? '—' : `${(drop * 100).toFixed(1)} pp`) + ' · ' + errorLabel(ply.error_class || ply.candidate)],
    ['Strata CP', Number.isFinite(ply.cp_loss) ? `${Math.round(ply.cp_loss)} cp` : '—'],
    ['Surowe WDL (diagnostyka)', rawDrop == null ? '—' : `${(rawDrop * 100).toFixed(1)} pp`],
  ];
  for (const [label, value] of rows) list.append(element('dt', '', label), element('dd', '', String(value)));
  container.append(list);

  const metrics = ply.refutation_metrics || {};
  const metricsList = element('dl', 'analysis-detail-grid');
  metricsList.append(
    element('dt', '', 'Refutacja po ruchu'),
    element('dd', '', `${formatPercent(metrics.maia_refutation_prob)} · ${metrics.winning_replies_count ?? 0} odp.`),
    element('dt', '', 'Maia zagranego ruchu'),
    element('dd', '', formatPercent(ply.maia_played_prob)),
    element('dt', '', 'Lc0 zagranego ruchu'),
    element('dd', '', ply.lc0_policy_rank ? `#${ply.lc0_policy_rank} · ${formatPercent(ply.lc0_played_prob)}` : '—'),
  );
  container.append(metricsList);

  const mistake = state.analysisMistakes.get(plyNumber);
  if (mistake?.tags?.length) {
    container.append(element('h3', '', 'Tagi i uzasadnienie'));
    const tags = element('div', 'analysis-tags');
    for (const tag of mistake.tags.slice(0, 2)) {
      const item = element('div', 'analysis-tag');
      item.append(element('strong', '', tagLabel(tag.tag)), element('span', '', tag.evidence || ''));
      tags.append(item);
    }
    container.append(tags);
  }
  const bestLine = ply.stockfish_after?.multipv?.[0]?.pv_san || ply.stockfish_after?.multipv?.[0]?.pv_uci || [];
  if (bestLine.length) {
    const line = element('p', 'refutation-line', `Linia refutacji po ruchu: ${bestLine.join(' ')}`);
    line.title = line.textContent;
    container.append(line);
  }
}

function renderWdlChart(result) {
  const panel = $('analysis-wdl-chart');
  const container = $('analysis-wdl-plot');
  const caption = $('analysis-chart-caption');
  if (state.analysisChart) {
    state.analysisChart.destroy();
    state.analysisChart = null;
  }
  if (state.analysisChartObserver) {
    state.analysisChartObserver.disconnect();
    state.analysisChartObserver = null;
  }
  clear(container);

  const points = buildChartPoints(result);
  const shouldShow = state.chartVisible && points.length > 0;
  panel.hidden = !shouldShow;
  $('analysis-chart-empty').hidden = shouldShow;
  if (!shouldShow) {
    caption.textContent = '';
    return;
  }
  if (!window.uPlot) {
    caption.textContent = 'Nie udało się załadować biblioteki uPlot.';
    panel.hidden = false;
    return;
  }

  const currentIndex = points.findIndex((point) => point.ply === state.ply);
  const current = currentIndex >= 0 ? points[currentIndex] : null;
  const engineLabels = { stockfish: 'Stockfish', maia: 'Maia', lc0: 'Lc0' };
  // Wykres dziala w centypionach z perspektywy bialych: Stockfish daje score_cp,
  // Maia/Lc0 przechodza z WDL przez expectedToCp. Oś y ma skale log, wiec duze
  // przewagi nie zlewaja sie w 100%.
  const cpOf = chartPointCp;
  const PLOT_MAX = cpToPlot(CP_PLOT_LIMIT);
  const CP_TICKS = [-1600, -800, -400, -200, 0, 200, 400, 800, 1600];
  if (current) {
    const visible = [
      'stockfish',
      ...(state.analysisLayers.maia ? ['maia'] : []),
      ...(state.analysisLayers.lc0 ? ['lc0'] : []),
    ];
    const moveName = current.san && current.san !== 'start' ? ` ${current.san}` : '';
    const currentPly = result.plies?.find((item) => item.ply === current.ply);
    const beforeValue = Number.isFinite(currentPly?.win_pct_before) ? currentPly.win_pct_before : currentPly?.expected_before;
    const afterValue = Number.isFinite(currentPly?.win_pct_after) ? currentPly.win_pct_after : currentPly?.expected_after;
    const phase = current.ply > 0 ? 'po ruchu' : 'pozycja startowa';
    caption.textContent = `Aktywny: ${moveLabel(current.ply)}${moveName} (${phase}) · ${visible
      .map((key) => `${engineLabels[key]} ${formatCp(cpOf(current, key))}`)
      .join(' · ')} · Win%: ${formatPercent(beforeValue)} przed ruchem → ${formatPercent(afterValue)} po ruchu · skala CP→Win%: 1/(1+exp(-cp/400))`;
  } else {
    caption.textContent = `Aktywny półruch ${state.ply} — poza wynikiem analizy`;
  }
  for (const key of ['stockfish', 'maia', 'lc0']) {
    const legend = document.querySelector(`[data-legend="${key}"]`);
    if (legend) legend.hidden = key !== 'stockfish' && !state.analysisLayers[key];
  }

  const data = [
    points.map((point) => point.ply),
    points.map((point) => cpToPlot(cpOf(point, 'stockfish'))),
    points.map((point) => cpToPlot(cpOf(point, 'maia'))),
    points.map((point) => cpToPlot(cpOf(point, 'lc0'))),
  ];
  const activePoints = (color) => ({
    show: true,
    filter: (self, seriesIdx) => {
      const value = data[seriesIdx]?.[currentIndex];
      return Number.isFinite(value) ? [currentIndex] : [];
    },
    size: 7,
    width: 2,
    stroke: '#ffffff',
    fill: color,
  });
  const seriesValue = (self, raw) => raw == null ? '' : formatCp(plotToCp(raw));
  const stride = Math.max(1, Math.ceil(points.length / 8));
  const tickPlies = points
    .filter((point, index) => index === 0 || index === points.length - 1 || index % stride === 0 || point.ply === state.ply)
    .map((point) => point.ply);
  const ratio = window.devicePixelRatio || 1;
  const plugin = {
    hooks: {
      drawClear: (chart) => {
        if (!current) return;
        const ctx = chart.ctx;
        const { left, top, width, height } = chart.bbox;
        const x = chart.valToPos(current.ply, 'x', true);
        ctx.save();
        ctx.fillStyle = 'rgba(127, 179, 255, 0.09)';
        ctx.fillRect(x - 8 * ratio, top, 16 * ratio, height);
        ctx.restore();
      },
      drawAxes: (chart) => {
        const ctx = chart.ctx;
        const { left, width } = chart.bbox;
        const y = chart.valToPos(0, 'y', true);
        ctx.save();
        ctx.strokeStyle = '#8291a7';
        ctx.lineWidth = 1.2 * ratio;
        ctx.setLineDash([5 * ratio, 4 * ratio]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + width, y);
        ctx.stroke();
        ctx.restore();
      },
    },
  };
  const options = {
    width: Math.max(320, Math.floor(container.clientWidth || 800)),
    height: 160,
    scales: {
      x: { min: 0, max: Math.max(1, points.length - 1), auto: false },
      y: { min: -PLOT_MAX, max: PLOT_MAX, auto: false },
    },
    series: [
      {},
      { label: 'Stockfish', stroke: '#7fb3ff', width: 1.5, value: seriesValue, points: activePoints('#7fb3ff') },
      {
        label: 'Maia', stroke: '#f6ad55', width: 1.5, dash: [6, 4], value: seriesValue,
        show: state.analysisLayers.maia, points: activePoints('#f6ad55'),
      },
      {
        label: 'Lc0', stroke: '#68d391', width: 1.5, dash: [6, 4], value: seriesValue,
        show: state.analysisLayers.lc0, points: activePoints('#68d391'),
      },
    ],
    axes: [
      {
        side: 2, scale: 'x', size: 38, space: 60,
        splits: (self, axisIdx, min, max) => tickPlies.filter((ply) => ply >= min && ply <= max),
        values: (self, splits) => splits.map((ply) => moveLabel(ply)),
        grid: { show: true, stroke: '#273245', width: 1 },
        ticks: { show: false }, stroke: '#9ba9bc', font: '11px system-ui, sans-serif',
      },
      {
        side: 3, scale: 'y', size: 52, space: 40,
        splits: () => CP_TICKS.map(cpToPlot),
        values: (self, splits) => splits.map((value) => {
          const cp = plotToCp(value) || 0;
          const p = 1 / (1 + Math.exp(-cp / 400));
          return `${Math.round(p * 100)}%`;
        }),
        grid: { show: true, stroke: '#344154', width: 1 },
        ticks: { show: false }, stroke: '#9ba9bc', font: '11px system-ui, sans-serif',
      },
      {
        side: 1, scale: 'y', size: 76, space: 40,
        splits: () => CP_TICKS.map(cpToPlot),
        values: (self, splits) => splits.map((value) => {
          const cp = Math.round(plotToCp(value) || 0);
          return cp === 0 ? '0 · równa' : `${cp > 0 ? '+' : ''}${cp} cp`;
        }),
        grid: { show: false }, ticks: { show: false },
        stroke: '#9ba9bc', font: '11px system-ui, sans-serif',
      },
    ],
    legend: { show: false },
    cursor: {
      show: true, x: true, y: false, points: { show: false },
      drag: { x: false, y: false },
    },
    plugins: [plugin],
  };
  const chart = new window.uPlot(options, data, container);
  state.analysisChart = chart;
  container.addEventListener('click', (event) => {
    const rect = chart.over.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < 0 || x > rect.width) return;
    const index = chart.valToIdx(chart.posToVal(x, 'x'));
    if (points[index]) goToPly(points[index].ply);
  }, true);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => {
      const width = Math.max(320, Math.floor(container.clientWidth));
      if (width > 0 && chart.width !== width) chart.setSize({ width, height: 160 });
    });
    observer.observe(container);
    state.analysisChartObserver = observer;
  }
}

function renderAnalysis(result) {
  state.analysisResult = result;
  state.analysisMistakes = new Map();
  for (const mistake of result.mistakes || []) {
    state.analysisMistakes.set(mistake.ply, { ...mistake, candidate: mistake.candidate || mistake.severity || 'mistake' });
  }
  for (const ply of result.plies || []) {
    if (ply.candidate === 'inaccuracy' && !state.analysisMistakes.has(ply.ply)) {
      state.analysisMistakes.set(ply.ply, { ...ply, error_class: 'inaccuracy', candidate: 'inaccuracy', primary_tag: 'inaccuracy' });
    }
  }
  renderMoves();
  const hasCurrent = result.plies?.some((ply) => ply.ply === state.ply);
  const target = hasCurrent
    ? state.ply
    : result.mistakes?.[0]?.ply ?? result.plies?.[0]?.ply ?? state.ply;
  if (target !== state.ply) {
    state.ply = target;
    state.board?.position(currentFen(), false);
    renderGame();
  }
  renderWdlChart(result);
  showAnalysisDetails(state.ply);
  renderEngineAnalysis();
  updateChartToggle();
  updateThermometer();
  updateBoardAnnotations();
}

function updateAnalysisProgress(local) {
  state.analysisStatus = local.status;
  const total = local.total_plies || state.analysisResult?.plies?.length || 0;
  const current = local.current_ply || 0;
  $('analysis-status').textContent = local.status || 'Nieprzeanalizowana';
  const active = ['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(local.status);
  const statusText = local.error || (total ? `${current} / ${total}` : local.status || '');
  $('analysis-job-status').textContent = statusText;
  $('analysis-job-strip').hidden = !active && !local.error;
  $('analysis-progress').value = local.status === 'completed' ? 100 : total ? Math.min(100, (current / total) * 100) : 0;
  $('cancel-analysis-button').hidden = !active;
  $('analyze-button').disabled = active;
  if (local.result) renderAnalysis(local.result);
}

async function pollAnalysis() {
  if (!state.game || !state.analysisJobId) return;
  try {
    const local = await api(`/games/${state.game.id}/analysis`);
    updateAnalysisProgress(local);
    if (['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(local.status)) {
      state.analysisPoll = setTimeout(pollAnalysis, 1000);
    }
  } catch (error) {
    notify(error.message, 'error');
  }
}

async function cancelAnalysis() {
  if (!state.game || !state.analysisJobId) return;
  try {
    const local = await api(`/games/${state.game.id}/analysis/cancel`, { method: 'POST', body: {} });
    updateAnalysisProgress(local);
    if (['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(local.status)) {
      state.analysisPoll = setTimeout(pollAnalysis, 1000);
    }
  } catch (error) { notify(error.message, 'error'); }
}

function updateThermometer() {
  const panel = $('board-thermometer');
  if (!panel) return;
  const points = state.analysisResult ? buildChartPoints(state.analysisResult) : [];
  const point = points.find((item) => item.ply === state.ply);
  const engines = [
    'stockfish',
    ...(state.analysisLayers.maia ? ['maia'] : []),
    ...(state.analysisLayers.lc0 ? ['lc0'] : []),
  ];
  // Termometr pokazuje tylko silniki włączone w „Ocenie pozycji” i tylko gdy opcja
  // w Opcjach planszy jest włączona; bez analizy/aktywnego półruchu panel jest schowany.
  const visible = state.thermometer && point
    ? engines.filter((key) => Number.isFinite(chartPointCp(point, key)))
    : [];
  panel.hidden = visible.length === 0;
  const maxPlot = cpToPlot(CP_PLOT_LIMIT);
  for (const track of panel.querySelectorAll('.thermo-track')) {
    const key = track.dataset.engine;
    const show = visible.includes(key);
    track.hidden = !show;
    if (!show) continue;
    const cp = chartPointCp(point, key);
    const ratio = maxPlot > 0 ? Math.min(1, Math.abs(cpToPlot(cp)) / maxPlot) : 0;
    track.querySelector('.thermo-fill.up').style.height = `${cp > 0 ? ratio * 50 : 0}%`;
    track.querySelector('.thermo-fill.down').style.height = `${cp < 0 ? ratio * 50 : 0}%`;
    const label = key === 'stockfish' ? 'Stockfish' : key === 'maia' ? 'Maia' : 'Lc0';
    track.title = `${label}: ${formatCp(cp)}`;
  }
  resizeBoard();
}

function updateLastMoveArrow() {
  const board = state.board;
  if (!board) return;
  board.clearArrows();
  if (state.ply < 1 || !state.parsed?.moves.length) return;
  const move = state.parsed.moves[state.ply - 1];
  if (!move?.from || !move?.to) return;
  if (state.lastMoveArrow) {
    board.addArrow({ start: move.from, end: move.to, color: '#f6ad55', size: 'small', opacity: 0.4 });
  }
  if (!state.bestMoveArrow || !state.analysisResult) return;
  const current = state.analysisResult.plies?.find((item) => item.ply === state.ply);
  const previous = state.analysisResult.plies?.find((item) => item.ply === state.ply - 1);
  const before = current?.stockfish_before || previous?.stockfish_after;
  const bestUci = before?.multipv?.[0]?.pv_uci?.[0] || (before?.bestmove !== '(none)' ? before?.bestmove : null);
  if (!bestUci || bestUci === move.uci || bestUci.length < 4) return;
  board.addArrow({ start: bestUci.slice(0, 2), end: bestUci.slice(2, 4), color: '#7fb3ff', size: 'small', opacity: 0.4 });
}

function updateChartToggle() {
  const button = $('toggle-analysis-chart-button');
  if (!button) return;
  button.textContent = state.chartVisible ? 'Ukryj wykres' : 'Wykres oceny';
  button.disabled = !state.analysisResult;
}

function renderGame() {
  const game = state.game;
  if (!game) return;
  $('game-title').textContent = `${game.white} – ${game.black}`;
  $('game-subtitle').textContent = [game.result, game.date, game.event, game.entry_type, game.source].filter(Boolean).join(' · ');
  const analysisStatus = state.analysisResult
    ? state.analysisStatus || 'Przeanalizowana'
    : game.analysis_status || 'Nieprzeanalizowana';
  $('analysis-status').textContent = analysisStatus;
  $('analyze-button').disabled = ['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(state.analysisStatus);
  updateChartToggle();
  $('game-note').value = game.note || '';
  const details = $('game-details');
  clear(details);
  for (const [label, value] of [['Wynik', game.result], ['Data', game.date], ['Event', game.event], ['Typ', game.entry_type], ['Źródło', game.source], ['Status', analysisStatus]]) {
    details.append(element('dt', '', label), element('dd', '', value || '—'));
  }
  $('current-fen').textContent = currentFen();
  $('current-pgn').value = currentFullPgn();
  $('move-counter').textContent = `Ruch ${state.ply} z ${state.parsed?.moves.length || 0}`;
  renderMoves();
  syncMovesHeight();
  renderEngineAnalysis();
  updateThermometer();
  renderTacticalStats(currentFen());
  renderTensionStats(currentFen(), state.ply > 0 ? state.fens[state.ply - 1] : null, state.ply);
  renderRules();
  if (state.boardTab === 'heuristic') renderHeuristicEvaluation();
  updateBoardAnnotations();
}

function preparePosition() {
  if (!state.parsed) return;
  const game = new Chess(state.parsed.startFen);
  state.fens = [game.fen()];
  for (const move of state.parsed.moves) {
    game.move(move.san);
    state.fens.push(game.fen());
  }
}

function showBoard() {
  if (state.board?.destroy) state.board.destroy();
  state.board = window.Chessboard2('board', {
    position: currentFen(),
    orientation: state.orientation,
    draggable: false,
  });
  state.board.hideCoordinates?.();
  resizeBoard();
}

async function openGame(id, requestedPly = null) {
  try {
    clearTimeout(state.analysisPoll);
    state.analysisJobId = null;
    state.analysisResult = null;
    state.analysisStatus = '';
    state.chartVisible = true;
    state.analysisMistakes.clear();
    const data = await api(`/chess/games/${id}`);
    state.game = data.game;
    state.orientation = data.game.board_orientation === 'black' ? 'black' : 'white';
    state.player = state.players.find((player) => player.id === data.game.player_id) || state.player;
    if (state.game.pgn) state.parsed = parsePgn(state.game.pgn);
    else if (state.game.start_fen) state.parsed = parsePositionInput('', state.game.start_fen);
    else throw new Error('Ten wpis nie ma PGN ani FEN.');
    preparePosition();
    const requested = Number.isInteger(requestedPly) ? requestedPly : null;
    state.ply = requested ?? (state.game.start_at_end ? state.parsed.moves.length : 0);
    showOnly('game');
    showGameTab('board');
    showBoardTab('eval');
    showBoard();
    renderGame();
    if (['http:', 'https:'].includes(location.protocol)) {
      const url = new URL(location.href);
      url.searchParams.set('game', String(id));
      if (requested != null) url.searchParams.set('ply', String(requested));
      else url.searchParams.delete('ply');
      replaceHistory(url);
    }
    try {
      const local = await api(`/games/${id}/analysis`);
      state.analysisJobId = local.job_id;
      updateAnalysisProgress(local);
      if (['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(local.status)) {
        state.analysisPoll = setTimeout(pollAnalysis, 1000);
      }
    } catch (error) {
      if (error.status !== 404) notify(error.message, 'error');
    }
  } catch (error) { notify(error.message, 'error'); }
}

function goToPly(ply) {
  if (!state.parsed) return;
  state.ply = Math.max(0, Math.min(state.parsed.moves.length, ply));
  state.board?.position(currentFen(), false);
  renderGame();
  if (state.analysisResult) {
    renderWdlChart(state.analysisResult);
    showAnalysisDetails(state.ply);
  }
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    notify(`${label} skopiowano.`, 'success');
  } catch {
    notify('Przeglądarka zablokowała schowek — zaznacz tekst ręcznie.', 'error');
  }
}

async function saveNote() {
  if (!state.game) return;
  try {
    const data = await api(`/chess/games/${state.game.id}`, { method: 'PATCH', body: { note: $('game-note').value } });
    state.game = data.game;
    notify('Notatka zapisana.', 'success');
    await loadGames();
  } catch (error) { notify(error.message, 'error'); }
}

async function analyzeGame() {
  if (!state.game) return;
  const control = $('analyze-button');
  control.disabled = true;
  clearTimeout(state.analysisPoll);
  state.analysisResult = null;
  state.analysisStatus = '';
  state.analysisMistakes.clear();
  updateChartToggle();
  renderMoves();
  $('analysis-wdl-chart').hidden = true;
  $('analysis-chart-empty').hidden = false;
  $('analysis-details').hidden = true;
  const valueOrNull = (id) => $(id).value === '' ? null : Number($(id).value);
  const limits = {};
  for (const [id, key] of [['analysis-stockfish-nodes', 'stockfish'], ['analysis-lc0-nodes', 'lc0']]) {
    if ($(id).value !== '') limits[key] = Number($(id).value);
  }
  const engineOptions = {};
  for (const [id, key] of [
    ['analysis-multipv', 'multi_pv'],
    ['analysis-stockfish-threads', 'stockfish_threads'],
    ['analysis-stockfish-hash', 'stockfish_hash'],
  ]) {
    if ($(id).value !== '') engineOptions[key] = Number($(id).value);
  }
  try {
    const data = await api(`/games/${state.game.id}/analyze`, {
      method: 'POST',
      body: {
        preset: $('analysis-preset').value,
        white_elo: valueOrNull('analysis-white-elo'),
        black_elo: valueOrNull('analysis-black-elo'),
        limits,
        engine_options: engineOptions,
      },
    });
    state.analysisJobId = data.job_id;
    updateAnalysisProgress({ status: data.status, current_ply: 0, total_plies: state.parsed?.moves.length || 0 });
    notify(`Zadanie analizy przyjęte (${data.job_id}).`, 'success');
    await pollAnalysis();
  } catch (error) { notify(error.message, 'error'); }
  finally {
    control.disabled = ['queued', 'running', 'loading', 'analyzing', 'cancelling'].includes(state.analysisStatus);
  }
}

async function saveSettings(event) {
  event.preventDefault();
  try {
    const data = await api('/chess/settings', {
      method: 'PUT',
      body: {
        current_password: $('settings-current-password').value,
        login: $('settings-login').value,
        new_password: $('settings-new-password').value,
        new_password_confirm: $('settings-new-password-confirm').value,
      },
    });
    state.user = data.user;
    $('settings-form').reset();
    notify('Ustawienia administratora zapisane.', 'success');
  } catch (error) { notify(error.message, 'error'); }
}

async function uploadGmDatabase(event) {
  event.preventDefault();
  const file = $('gm-file').files[0];
  if (!file) return notify('Wybierz plik .pgn.', 'error');
  const form = new FormData();
  form.append('file', file, file.name);
  try {
    const data = await api('/chess/gm-database/upload', { method: 'POST', body: form });
    const message = data?.message || (data?.job_id
      ? `Baza GM została przyjęta do indeksowania (${data.job_id}).`
      : 'Plik GM został przekazany do serwera analizy.');
    $('gm-form').reset();
    notify(message, 'success');
  } catch (error) { notify(error.message, 'error'); }
}

async function loadMistakes() {
  const params = new URLSearchParams();
  const fields = {
    'filter-error-class': 'error_class',
    'filter-tag': 'tag',
    'filter-phase': 'phase',
    'filter-min-drop': 'min_wdl_drop',
    'filter-sort': 'sort',
  };
  for (const [id, key] of Object.entries(fields)) {
    const value = $(id).value.trim();
    if (value) params.set(key, value);
  }
  const data = await api(`/mistakes?${params.toString()}`);
  const list = $('mistakes-list');
  clear(list);
  if (!data.items.length) {
    list.append(element('div', 'empty', 'Brak błędów dla wybranych filtrów.'));
    return;
  }
  for (const item of data.items) {
    const card = element('article', 'list-card');
    const main = element('div', 'card-main');
    main.append(button(`${item.white} – ${item.black} · półruch ${item.ply} (${item.san || '—'})`, () => openGame(item.game_id, item.ply), 'card-title-button'));
    main.append(element('p', '', `${errorLabel(item.error_class)} · ${tagLabel(item.primary_tag)} · spadek Win% ${item.wdl_drop == null ? '—' : `${(item.wdl_drop * 100).toFixed(1)} pp`} · ${PHASE_LABELS[item.game_phase] || item.game_phase || '—'} · ${item.player_name}`));
    card.append(main);
    list.append(card);
  }
}

function bindEvents() {
  bindTacticalStatsEvents();
  bindTensionStatsEvents();
  bindRulesEvents();
  document.querySelectorAll('[data-nav]').forEach((item) => item.addEventListener('click', async () => {
    if (!state.user) return;
    if (item.dataset.nav === 'players') {
      showOnly('players');
      try { await loadPlayers(); } catch (error) { notify(error.message, 'error'); }
    } else if (item.dataset.nav === 'mistakes') {
      showOnly('mistakes');
      try { await loadMistakes(); } catch (error) { notify(error.message, 'error'); }
    } else showOnly(item.dataset.nav);
    if (item.dataset.nav === 'settings') $('settings-login').value = state.user.username || '';
  }));
  document.querySelectorAll('[data-game-tab]').forEach((button) => {
    button.addEventListener('click', () => showGameTab(button.dataset.gameTab));
  });
  document.querySelectorAll('[data-board-tab]').forEach((button) => {
    button.addEventListener('click', () => showBoardTab(button.dataset.boardTab));
  });
  $('toggle-last-move-arrow').addEventListener('change', (event) => {
    state.lastMoveArrow = event.target.checked;
    updateBoardAnnotations();
  });
  $('toggle-best-move-arrow').addEventListener('change', (event) => {
    state.bestMoveArrow = event.target.checked;
    updateBoardAnnotations();
  });
  $('logout-button').addEventListener('click', async () => {
    clearTimeout(state.analysisPoll);
    state.analysisJobId = null;
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* already logged out */ }
    state.user = null;
    showLogin();
  });
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/auth/login', {
        method: 'POST',
        body: { username: $('login-username').value, password: $('login-password').value },
      });
      const session = await api('/chess/session');
      state.user = session.user;
      notify('Zalogowano.', 'success');
      showApp();
      await loadPlayers();
    } catch (error) { notify(error.message, 'error'); }
  });
  $('add-player-button').addEventListener('click', () => openPlayerDialog());
  $('player-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = $('player-id').value;
    const body = {
      name: $('player-name').value,
      lichess_nick: $('player-lichess-nick').value.trim() || null,
      rating: $('player-rating').value === '' ? null : Number($('player-rating').value),
      note: $('player-note').value,
    };
    try {
      await api(id ? `/chess/players/${id}` : '/chess/players', { method: id ? 'PATCH' : 'POST', body });
      $('player-dialog').close();
      notify('Zawodnik zapisany.', 'success');
      await loadPlayers();
    } catch (error) { notify(error.message, 'error'); }
  });
  $('edit-player-button').addEventListener('click', () => openPlayerDialog(state.player));
  $('delete-player-button').addEventListener('click', () => removePlayer(state.player));
  document.querySelector('[data-back="players"]').addEventListener('click', () => { showOnly('players'); loadPlayers().catch((error) => notify(error.message, 'error')); });
  $('add-game-button').addEventListener('click', () => openGameDialog());
  $('game-mode').addEventListener('change', updateModePanels);
  $('game-result').addEventListener('change', () => { $('game-result').dataset.touched = 'true'; });
  $('game-form').addEventListener('submit', saveGame);
  $('lichess-fetch-button').addEventListener('click', fetchLichessGame);
  $('lichess-recent-button').addEventListener('click', fetchLichessRecent);
  $('lichess-oauth-button').addEventListener('click', startLichessOAuth);
  $('lichess-disconnect-button').addEventListener('click', disconnectLichess);
  $('pgn-file-read-button').addEventListener('click', readPgnFile);
  $('pgn-file-import-button').addEventListener('click', importSelectedPgn);
  document.querySelectorAll('[data-close]').forEach((item) => item.addEventListener('click', () => $(item.dataset.close).close()));
  $('notice-close').addEventListener('click', dismissNotice);
  $('open-play-button').addEventListener('click', () => {
    // Nowe okno gry startuje od biezacej pozycji glownej planszy i dziedziczy
    // orientacje (a wiec kolor gracza) z ustawien partii.
    window.open(`/szachalizator/play.html?fen=${encodeURIComponent(currentFen())}&orientation=${state.orientation}`, '_blank');
  });
  $('open-pv-play-button').addEventListener('click', () => {
    if (!pvTrace?.currentFen) return;
    window.open(`/szachalizator/play.html?fen=${encodeURIComponent(pvTrace.currentFen)}&orientation=${state.orientation}`, '_blank');
  });
  document.querySelectorAll('[data-pv-nav]').forEach((item) => item.addEventListener('click', () => {
    if (!pvTrace) return;
    const action = item.dataset.pvNav;
    const max = pvTrace.moves.length;
    pvTrace.index = action === 'start' ? 0
      : action === 'previous' ? Math.max(0, pvTrace.index - 1)
      : action === 'next' ? Math.min(max, pvTrace.index + 1)
      : max;
    renderPvTrace();
  }));
  $('edit-game-button').addEventListener('click', () => openGameDialog(state.game));
  $('game-back-button').addEventListener('click', () => { if (state.player) openPlayer(state.player.id); });
  $('flip-board-button').addEventListener('click', () => {
    state.board?.flip();
    state.orientation = state.board?.orientation() || (state.orientation === 'white' ? 'black' : 'white');
    // Mala szachownica PV podaza za glowna plansza, takze po odwroceniu.
    if (pvTrace?.board) pvTrace.board.flip();
    updateBoardAnnotations();
  });
  document.querySelectorAll('[data-nav-move]').forEach((item) => item.addEventListener('click', () => {
    const action = item.dataset.navMove;
    goToPly(action === 'start' ? 0 : action === 'previous' ? state.ply - 1 : action === 'next' ? state.ply + 1 : state.parsed?.moves.length || 0);
  }));
  $('copy-fen-button').addEventListener('click', () => copyText(currentFen(), 'FEN'));
  $('copy-full-pgn-button').addEventListener('click', () => copyText(currentFullPgn(), 'Cały PGN'));
  $('copy-pgn-button').addEventListener('click', () => copyText(currentFullPgn(), 'PGN'));
  $('copy-current-pgn-button').addEventListener('click', () => copyText(pgnUpTo(state.parsed, state.ply), 'PGN do ruchu'));
  $('save-note-button').addEventListener('click', saveNote);
  $('analyze-button').addEventListener('click', analyzeGame);
  $('toggle-analysis-chart-button').addEventListener('click', () => {
    if (!state.analysisResult) {
      notify('Najpierw uruchom analizę.', 'error');
      return;
    }
    state.chartVisible = !state.chartVisible;
    renderWdlChart(state.analysisResult);
    updateChartToggle();
  });
  for (const [id, key] of [['analysis-toggle-maia', 'maia'], ['analysis-toggle-lc0', 'lc0']]) {
    $(id).addEventListener('change', (event) => {
      state.analysisLayers[key] = event.target.checked;
      if (state.analysisResult) renderWdlChart(state.analysisResult);
      updateThermometer();
    });
  }
  $('toggle-thermometer').addEventListener('change', (event) => {
    state.thermometer = event.target.checked;
    updateThermometer();
  });
  $('settings-form').addEventListener('submit', saveSettings);
  $('gm-form').addEventListener('submit', uploadGmDatabase);
  $('mistakes-filters').addEventListener('submit', (event) => {
    event.preventDefault();
    loadMistakes().catch((error) => notify(error.message, 'error'));
  });
  $('cancel-analysis-button').addEventListener('click', cancelAnalysis);
  document.addEventListener('keydown', (event) => {
    if (state.view !== 'game' || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || document.querySelector('dialog[open]')) return;
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      $('flip-board-button').click();
    } else if (event.key === 'ArrowLeft') { event.preventDefault(); goToPly(state.ply - 1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); goToPly(state.ply + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); goToPly(0); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); goToPly(state.parsed?.moves.length || 0); }
  });
}

async function init() {
  bindEvents();
  const boardWrap = $('board-wrap');
  if (boardWrap && 'ResizeObserver' in window) {
    new ResizeObserver(scheduleBoardResize).observe(boardWrap);
  }
  window.addEventListener('resize', scheduleBoardResize);
  try {
    const data = await api('/chess/session');
    state.user = data.user;
    showApp();
    handleLichessCallback();
    await loadPlayers();
    const params = new URLSearchParams(location.search);
    const gameId = Number(params.get('game'));
    if (gameId) {
      await openGame(gameId, params.has('ply') ? Number(params.get('ply')) : null);
    }
    await loadLichessConnection();
  } catch (error) {
    showLogin(error.status === 403 ? error.message : '');
    if (error.status !== 401 && error.status !== 403) notify(error.message, 'error');
  }
}

init();
