import { HttpError } from './errors.js';

const API = 'https://lichess.org';
const MAX_RESPONSE_BYTES = 8_000_000;

export function parseLichessGameId(input) {
  const value = String(input ?? '').trim();
  if (/^[A-Za-z0-9]{8}$/.test(value)) return value;

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'invalid_lichess_game', 'podaj poprawny link albo 8-znakowe ID partii Lichess');
  }
  if (url.hostname !== 'lichess.org' && !url.hostname.endsWith('.lichess.org')) {
    throw new HttpError(400, 'invalid_lichess_game', 'link musi wskazywać partię na lichess.org');
  }
  const match = url.pathname.match(/^\/([A-Za-z0-9]{8})(?:\/|$)/);
  if (!match) {
    throw new HttpError(400, 'invalid_lichess_game', 'nie znaleziono ID partii w linku Lichess');
  }
  return match[1];
}

async function lichessFetch(path, { fetchImpl = fetch, accept, timeoutMs = 15_000 } = {}) {
  let response;
  try {
    response = await fetchImpl(`${API}${path}`, {
      headers: { Accept: accept, 'User-Agent': 'note-szachalizator/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new HttpError(504, 'lichess_timeout', 'Lichess nie odpowiedział w ciągu 15 sekund');
    }
    throw new HttpError(502, 'lichess_unavailable', 'nie udało się połączyć z Lichess');
  }

  if (response.status === 429) {
    throw new HttpError(429, 'lichess_rate_limit', 'limit zapytań Lichess został przekroczony — spróbuj później');
  }
  if (response.status === 404) {
    throw new HttpError(404, 'lichess_not_found', 'nie znaleziono partii lub użytkownika w Lichess');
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
  const id = parseLichessGameId(input);
  const text = await lichessFetch(`/game/export/${id}`, {
    ...options,
    accept: 'application/x-chess-pgn',
  });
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
  return { id, pgn };
}
