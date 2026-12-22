import { Chess } from './vendor/chess.js';
import {
  parsePgn,
  parsePgnCollection,
  parsePositionInput,
  payloadFromParsed,
  pgnUpTo,
} from './pgn.js';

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
};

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

function notify(message, type = '') {
  const box = $('notice');
  box.textContent = message;
  box.className = `notice ${type}`.trim();
  box.hidden = !message;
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
  history.replaceState(null, '', location.pathname);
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

function updateCoordinates() {
  const root = document.querySelector('#board > div');
  root?.classList.remove('hide-notation-cbe71');
  const files = document.querySelectorAll('#board [class*="notation-files"] > div');
  const ranks = document.querySelectorAll('#board [class*="notation-ranks"] > div');
  const fileLabels = state.orientation === 'white' ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
  const rankLabels = state.orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  files.forEach((node, index) => { node.textContent = fileLabels[index]; });
  ranks.forEach((node, index) => { node.textContent = String(rankLabels[index]); });
}

function renderHighlights() {
  const overlay = $('board-highlights');
  clear(overlay);
  if (!state.parsed || state.ply === 0) return;
  const move = state.parsed.moves[state.ply - 1];
  if (!move) return;
  for (const square of [move.from, move.to]) {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    const row = state.orientation === 'white' ? 8 - rank : rank - 1;
    const column = state.orientation === 'white' ? file : 7 - file;
    const highlight = element('div', 'board-highlight');
    highlight.style.gridRow = String(row + 1);
    highlight.style.gridColumn = String(column + 1);
    overlay.append(highlight);
  }
}

function renderMoves() {
  const list = $('moves-list');
  clear(list);
  if (!state.parsed?.moves.length) {
    list.append(element('p', 'muted', 'Brak ruchów — wyświetlona jest pozycja startowa.'));
    return;
  }
  state.parsed.moves.forEach((move, index) => {
    const item = element('div', 'move-item');
    if (index % 2 === 0) item.append(element('span', 'move-number', `${Math.floor(index / 2) + 1}.`));
    const moveButton = button(move.san, () => goToPly(index + 1), `move-button${state.ply === index + 1 ? ' active' : ''}`);
    item.append(moveButton);
    list.append(item);
  });
}

function renderGame() {
  const game = state.game;
  if (!game) return;
  $('game-title').textContent = `${game.white} – ${game.black}`;
  $('game-subtitle').textContent = [game.result, game.date, game.event, game.entry_type, game.source].filter(Boolean).join(' · ');
  $('analysis-status').textContent = game.analysis_status || 'Nieprzeanalizowana';
  $('game-note').value = game.note || '';
  const details = $('game-details');
  clear(details);
  for (const [label, value] of [['Wynik', game.result], ['Data', game.date], ['Event', game.event], ['Typ', game.entry_type], ['Źródło', game.source], ['Status', game.analysis_status]]) {
    details.append(element('dt', '', label), element('dd', '', value || '—'));
  }
  $('current-fen').textContent = currentFen();
  $('move-counter').textContent = `Ruch ${state.ply} z ${state.parsed?.moves.length || 0}`;
  renderMoves();
  renderHighlights();
  updateCoordinates();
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
  state.board.showCoordinates?.();
  updateCoordinates();
}

async function openGame(id) {
  try {
    const data = await api(`/chess/games/${id}`);
    state.game = data.game;
    if (state.game.pgn) state.parsed = parsePgn(state.game.pgn);
    else if (state.game.start_fen) state.parsed = parsePositionInput('', state.game.start_fen);
    else throw new Error('Ten wpis nie ma PGN ani FEN.');
    preparePosition();
    state.ply = state.game.start_at_end ? state.parsed.moves.length : 0;
    showOnly('game');
    showBoard();
    renderGame();
  } catch (error) { notify(error.message, 'error'); }
}

function goToPly(ply) {
  if (!state.parsed) return;
  state.ply = Math.max(0, Math.min(state.parsed.moves.length, ply));
  state.board?.position(currentFen(), false);
  renderGame();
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
  try {
    const data = await api(`/chess/games/${state.game.id}/analyze`, { method: 'POST', body: {} });
    if (data?.game) {
      state.game = data.game;
      renderGame();
      await loadGames();
    }
    const message = data?.analysis?.message || (data?.game?.external_job_id
      ? `Zadanie analizy przyjęte (${data.game.external_job_id}).`
      : 'Serwer analizy przyjął zadanie.');
    notify(message, 'success');
  } catch (error) { notify(error.message, 'error'); }
  finally { control.disabled = false; }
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

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((item) => item.addEventListener('click', async () => {
    if (!state.user) return;
    if (item.dataset.nav === 'players') {
      showOnly('players');
      try { await loadPlayers(); } catch (error) { notify(error.message, 'error'); }
    } else showOnly(item.dataset.nav);
    if (item.dataset.nav === 'settings') $('settings-login').value = state.user.username || '';
  }));
  $('logout-button').addEventListener('click', async () => {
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
  $('edit-game-button').addEventListener('click', () => openGameDialog(state.game));
  $('game-back-button').addEventListener('click', () => { if (state.player) openPlayer(state.player.id); });
  $('flip-board-button').addEventListener('click', () => {
    state.board?.flip();
    state.orientation = state.board?.orientation() || (state.orientation === 'white' ? 'black' : 'white');
    renderHighlights();
    updateCoordinates();
  });
  document.querySelectorAll('[data-nav-move]').forEach((item) => item.addEventListener('click', () => {
    const action = item.dataset.navMove;
    goToPly(action === 'start' ? 0 : action === 'previous' ? state.ply - 1 : action === 'next' ? state.ply + 1 : state.parsed?.moves.length || 0);
  }));
  $('copy-fen-button').addEventListener('click', () => copyText(currentFen(), 'FEN'));
  $('copy-pgn-button').addEventListener('click', () => copyText(state.game?.pgn || '', 'PGN'));
  $('copy-current-pgn-button').addEventListener('click', () => copyText(pgnUpTo(state.parsed, state.ply), 'PGN do ruchu'));
  $('save-note-button').addEventListener('click', saveNote);
  $('analyze-button').addEventListener('click', analyzeGame);
  $('settings-form').addEventListener('submit', saveSettings);
  $('gm-form').addEventListener('submit', uploadGmDatabase);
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
  try {
    const data = await api('/chess/session');
    state.user = data.user;
    showApp();
    handleLichessCallback();
    await loadPlayers();
    await loadLichessConnection();
  } catch (error) {
    showLogin(error.status === 403 ? error.message : '');
    if (error.status !== 401 && error.status !== 403) notify(error.message, 'error');
  }
}

init();
