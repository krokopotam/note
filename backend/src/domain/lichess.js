import { HttpError } from './errors.js';

const API = 'https://lichess.org';
const MAX_RESPONSE_BYTES = 8_000_000;
const ID = '[A-Za-z0-9_]{8}';

export function parseLichessTarget(input) {
  const value = String(input ?? '').trim();
  if (new RegExp(`^${ID}$`).test(value)) return { kind: 'game', id: value };

  const pair = value.match(new RegExp(`^(${ID})/(${ID})$`));
  if (pair) return { kind: 'study', studyId: pair[1], chapterId: pair[2], id: `${pair[1]}/${pair[2]}` };

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'invalid_lichess_game', 'podaj poprawny link albo ID partii Lichess');
  }
  if (url.hostname !== 'lichess.org' && !url.hostname.endsWith('.lichess.org')) {
    throw new HttpError(400, 'invalid_lichess_game', 'link musi wskazywać partię lub studium na lichess.org');
  }

  const study = url.pathname.match(new RegExp(`^/study/(${ID})/(${ID})(?:\\.pgn)?(?:/|$)`));
  if (study) {
    return { kind: 'study', studyId: study[1], chapterId: study[2], id: `${study[1]}/${study[2]}` };
  }
  const game = url.pathname.match(new RegExp(`^/(${ID})(?:/|$)`));
  if (game) return { kind: 'game', id: game[1] };
  throw new HttpError(400, 'invalid_lichess_game', 'nie znaleziono partii ani rozdziału studia w linku Lichess');
}

export function parseLichessGameId(input) {
  return parseLichessTarget(input).id;
}

async function lichessFetch(path, { fetchImpl = fetch, accept, timeoutMs = 15_000, accessToken = null } = {}) {
  const headers = { Accept: accept, 'User-Agent': 'note-szachalizator/1.0' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response;
  try {
    response = await fetchImpl(`${API}${path}`, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new HttpError(504, 'lichess_timeout', 'Lichess nie odpowiedział w ciągu 15 sekund');
    }
    throw new HttpError(502, 'lichess_unavailable', 'nie udało się połączyć z Lichess');
  }

  const isStudy = path.startsWith('/api/study/');
  if (response.status === 401 || response.status === 403) {
    const message = isStudy && !accessToken
      ? 'To prywatne studium lub rozdział. Zaloguj się przez Lichess w Szachalizatorze i udostępnij studium temu koncie Lichess.'
      : accessToken
        ? 'Lichess odmówił dostępu. Sprawdź uprawnienia konta i zakres tokena study:read.'
        : 'Lichess wymaga zalogowania do pobrania tej partii.';
    throw new HttpError(response.status, 'lichess_access_denied', message);
  }
  if (response.status === 429) {
    throw new HttpError(429, 'lichess_rate_limit', 'limit zapytań Lichess został przekroczony — spróbuj później');
  }
  if (response.status === 404) {
    throw new HttpError(404, 'lichess_not_found', isStudy
      ? 'nie znaleziono studia lub rozdziału'
      : 'nie znaleziono partii lub użytkownika w Lichess');
  }
  if (!response.ok) {
    throw new HttpError(502, 'lichess_error', `Lichess odpowiedział HTTP ${response.status}`);
  }
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_RESPONSE_BYTES) {
    throw new HttpError(413, 'lichess_response_too_large', 'odpowiedź Lichess jest zbyt duża');
  }
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new HttpError(413, 'lichess_response_too_large', 'odpowiedź Lichess jest zbyt duża');
  }
  return text;
}

function playerName(player) {
  return player?.user?.name || player?.user?.username || player?.name || 'Anonim';
}

function resultOf(game) {
  if (game.winner === 'white') return '1-0';
  if (game.winner === 'black') return '0-1';
  if (game.winner === 'draw') return '1/2-1/2';
  return '*';
}

function mapGame(game) {
  return {
    id: game.id,
    white: playerName(game.players?.white),
    black: playerName(game.players?.black),
    result: resultOf(game),
    date: game.createdAt ? new Date(game.createdAt).toISOString().slice(0, 10) : '',
    event: game.opening?.name || 'Lichess',
    pgn: game.pgn || '',
  };
}

export async function listLichessGames(nick, limit, options = {}) {
  const text = await lichessFetch(
    `/api/games/user/${encodeURIComponent(nick)}?max=${limit}&pgnInJson=true`,
    { ...options, accept: 'application/x-ndjson' },
  );
  let games;
  try {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      games = JSON.parse(trimmed);
    } else if (trimmed.startsWith('{')) {
      games = trimmed
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line));
    } else {
      throw new Error('unexpected response');
    }
  } catch {
    throw new HttpError(502, 'lichess_invalid_response', 'Lichess zwrócił nieczytelną odpowiedź');
  }
  if (!Array.isArray(games)) {
    throw new HttpError(502, 'lichess_invalid_response', 'Lichess zwrócił nieczytelną odpowiedź');
  }
  return games.slice(0, limit).map(mapGame);
}

export async function getLichessGame(input, options = {}) {
  const target = parseLichessTarget(input);
  const path = target.kind === 'study'
    ? `/api/study/${target.studyId}/${target.chapterId}.pgn`
    : `/game/export/${target.id}`;
  const text = await lichessFetch(path, { ...options, accept: 'application/x-chess-pgn' });
  let pgn = text;
  if (text.trim().startsWith('{')) {
    try {
      pgn = JSON.parse(text).pgn || '';
    } catch {
      throw new HttpError(502, 'lichess_invalid_response', 'Lichess zwrócił nieczytelną odpowiedź');
    }
  }
  if (!pgn.trim()) {
    throw new HttpError(502, 'lichess_invalid_response', 'Lichess nie zwrócił PGN partii');
  }
  if (target.kind === 'study') {
    return {
      id: target.id,
      kind: target.kind,
      studyId: target.studyId,
      chapterId: target.chapterId,
      pgn,
    };
  }
  return { id: target.id, pgn };
}
