import io

import chess
import chess.pgn

from .detector import candidate_class, classify_error, control_class, expected_score, refutation_metrics, wdl_drop
from .fingerprints import fingerprint


DEFAULT_THRESHOLDS = {
    'wdl_drop_threshold': 0.12,
    'inaccuracy_threshold': 0.06,
    'maia_obvious_threshold': 0.40,
    'trap_maia_max_prob': 0.15,
    'multipv_spread_tolerance': 0.05,
}

DEFAULT_ENGINE_OPTIONS = {
    'multi_pv': 3,
    'stockfish_threads': 1,
    'stockfish_hash': 16,
}

ENGINE_OPTION_RANGES = {
    'multi_pv': (1, 10),
    'stockfish_threads': (1, 16),
    'stockfish_hash': (16, 1024),
}


class AnalysisCancelled(RuntimeError):
    pass


def normalize_entry_type(value):
    if value in ('game', 'partia'):
        return 'game'
    if value in ('position', 'pozycja'):
        return 'position'
    raise ValueError('entry_type musi być game albo position')


def load_positions(pgn, start_fen, entry_type):
    entry_type = normalize_entry_type(entry_type)
    if not pgn and start_fen:
        board = chess.Board(start_fen)
        return [{
            'ply': 0,
            'san': None,
            'fen_before': board.fen(),
            'fen_after': board.fen(),
            'position_only': True,
        }]
    if not pgn:
        raise ValueError('brak PGN i start_fen')
    game = chess.pgn.read_game(io.StringIO(pgn))
    if game is None:
        raise ValueError('nie udało się odczytać PGN')
    board = chess.Board(start_fen) if start_fen else game.board()
    positions = []
    for move in game.mainline_moves():
        if move not in board.legal_moves:
            raise ValueError(f'nieprawidłowy ruch PGN dla FEN: {move.uci()}')
        san = board.san(move)
        before = board.fen()
        board.push(move)
        positions.append({
            'ply': len(positions) + 1,
            'san': san,
            'fen_before': before,
            'fen_after': board.fen(),
            'position_only': False,
        })
    if not positions:
        positions.append({
            'ply': 0,
            'san': None,
            'fen_before': board.fen(),
            'fen_after': board.fen(),
            'position_only': True,
        })
    if entry_type == 'position' and len(positions) == 1 and positions[0]['position_only']:
        return positions
    return positions


def thresholds(config, overrides=None):
    result = dict(DEFAULT_THRESHOLDS)
    for key in DEFAULT_THRESHOLDS:
        if config.get(key) is not None:
            result[key] = float(config[key])
    for key, value in (overrides or {}).items():
        if key in result and value is not None:
            result[key] = float(value)
    return result


def nodes(config, preset, overrides=None):
    preset = preset if preset in ('quick', 'deep') else 'quick'
    result = {
        'stockfish': int(config.get(f'stockfish_nodes_{preset}', 20000 if preset == 'quick' else 100000)),
        'lc0': int(config.get(f'lc0_nodes_{preset}', 2000 if preset == 'quick' else 10000)),
    }
    for key, value in (overrides or {}).items():
        if key in result and value is not None:
            value = int(value)
            if not 1 <= value <= 10_000_000:
                raise ValueError(f'nieprawidłowy limit: {key}')
            result[key] = value
    return result


def engine_settings(config, overrides=None):
    result = {}
    for key, default in DEFAULT_ENGINE_OPTIONS.items():
        raw = (overrides or {}).get(key, config.get(key, default))
        if raw is None:
            raw = default
        if isinstance(raw, bool) or (isinstance(raw, float) and not raw.is_integer()):
            raise ValueError(f'nieprawidłowy parametr: {key}')
        try:
            value = int(raw)
        except (TypeError, ValueError) as error:
            raise ValueError(f'nieprawidłowy parametr: {key}') from error
        minimum, maximum = ENGINE_OPTION_RANGES[key]
        if not minimum <= value <= maximum:
            raise ValueError(f'nieprawidłowy parametr: {key}')
        result[key] = value
    return result


def _best_variant(result):
    variants = result.get('multipv', [])
    if not variants:
        return {'wdl': result.get('wdl'), 'pv_uci': [], 'pv_san': []}
    return max(
        variants,
        key=lambda variant: expected_score(variant.get('wdl')) or -1,
    )


def _white_expected(wdl, side_to_move):
    value = expected_score(wdl)
    if value is None:
        return None
    return value if side_to_move == chess.WHITE else 1.0 - value


def _initial_evaluations(engines_result, board):
    return {
        'stockfish_white': _white_expected(
            _best_variant(engines_result['stockfish']).get('wdl'), board.turn,
        ),
        'lc0_white': _white_expected(
            _best_variant(engines_result['lc0']).get('wdl'), board.turn,
        ),
        'maia_white': engines_result['maia'].get('white_expected_score'),
    }


def _elo_for(game, color, white_elo, black_elo, config):
    headers = game.headers if game is not None else {}
    if color == chess.WHITE:
        return int(white_elo or headers.get('WhiteElo') or config.get('maia_default_elo', 1500))
    return int(black_elo or headers.get('BlackElo') or config.get('maia_default_elo', 1500))


def _analyze_all(engines, fen, nodes, mover_elo, opponent_elo, multipv, stockfish_options=None):
    return {
        'stockfish': engines.stockfish.analyze(
            fen, nodes['stockfish'], multipv, options=stockfish_options,
        ),
        'lc0': engines.lc0.analyze(fen, nodes['lc0'], multipv),
        'maia': engines.maia.predict(fen, mover_elo, opponent_elo),
    }


def analyze_game(engines, config, payload, progress=None, cancelled=None):
    entry_type = normalize_entry_type(payload.get('entry_type', 'game'))
    game = chess.pgn.read_game(io.StringIO(payload.get('pgn') or '')) if payload.get('pgn') else None
    positions = load_positions(payload.get('pgn') or '', payload.get('start_fen'), entry_type)
    preset = payload.get('preset', 'quick')
    node_limits = nodes(config, preset, payload.get('limits'))
    limits = thresholds(config, payload.get('thresholds'))
    settings = engine_settings(config, payload.get('engine_options'))
    multipv = settings['multi_pv']
    stockfish_options = {
        'Threads': settings['stockfish_threads'],
        'Hash': settings['stockfish_hash'],
    }
    white_elo = payload.get('white_elo')
    black_elo = payload.get('black_elo')
    result = {
        'meta': {
            'entry_type': entry_type,
            'preset': preset,
            'nodes': node_limits,
            'thresholds': limits,
            'engine_options': settings,
            'engines': engines.health(),
        },
        'initial': {},
        'plies': [],
        'mistakes': [],
    }
    total = len(positions)
    for index, position in enumerate(positions, start=1):
        if cancelled and cancelled():
            raise AnalysisCancelled('zadanie anulowane')
        fen_before = position['fen_before']
        fen_after = position['fen_after']
        before_board = chess.Board(fen_before)
        after_board = chess.Board(fen_after)
        mover = 'white' if before_board.turn == chess.WHITE else 'black'
        opponent = 'black' if mover == 'white' else 'white'
        mover_elo = _elo_for(game, before_board.turn, white_elo, black_elo, config)
        opponent_elo = _elo_for(game, not before_board.turn, white_elo, black_elo, config)
        if position.get('position_only'):
            engines_result = _analyze_all(
                engines, fen_before, node_limits, mover_elo, opponent_elo, multipv, stockfish_options,
            )
            if index == 1:
                result['initial'] = _initial_evaluations(engines_result, before_board)
            result['plies'].append({
                'ply': 0,
                'san': None,
                'position_only': True,
                'fen': fen_before,
                **engines_result,
            })
            continue
        before = _analyze_all(
            engines, fen_before, node_limits, mover_elo, opponent_elo, multipv, stockfish_options,
        )
        if index == 1:
            result['initial'] = _initial_evaluations(before, before_board)
        after = _analyze_all(
            engines, fen_after, node_limits, opponent_elo, mover_elo, multipv, stockfish_options,
        )
        before_best = _best_variant(before['stockfish'])
        after_best = _best_variant(after['stockfish'])
        drop, expected_before, expected_after = wdl_drop(
            before_best.get('wdl'), after_best.get('wdl'), mover,
            'white' if before_board.turn == chess.WHITE else 'black',
            'white' if after_board.turn == chess.WHITE else 'black',
        )
        metrics = refutation_metrics(after['stockfish'], after['maia'], limits['multipv_spread_tolerance'])
        error_class = control_class(metrics, limits)
        candidate = candidate_class(drop, limits)
        ply = {
            'ply': position['ply'],
            'san': position['san'],
            'fen_before': fen_before,
            'fen_after': fen_after,
            'mover': mover,
            'expected_before': expected_before,
            'expected_after': expected_after,
            'wdl_drop': drop,
            'candidate': candidate,
            'error_class': error_class if candidate == 'mistake' else None,
            'refutation_metrics': metrics,
            # WDL before/after is kept above. Raw before-engine dumps are redundant
            # with the previous ply's after data, so they are omitted from the API
            # result for every half-move except the first one, which keeps them so
            # the UI can show the alternatives available before move 1.
            'stockfish_after': after['stockfish'],
            'lc0_after': after['lc0'],
            'maia_after': after['maia'],
        }
        if index == 1:
            ply['stockfish_before'] = before['stockfish']
            ply['lc0_before'] = before['lc0']
            ply['maia_before'] = before['maia']
        if candidate == 'mistake':
            best_line = after_best.get('pv_san') or []
            ply['tags'] = classify_error(before_board, after_board, position['san'], best_line)
            ply['fingerprint'] = fingerprint(before_board)
            result['mistakes'].append({
                'ply': position['ply'],
                'san': position['san'],
                'error_class': error_class,
                'wdl_drop': drop,
                'tags': ply['tags'],
                'primary_tag': ply['tags'][0]['tag'],
                'refutation_metrics': metrics,
                'fingerprint': ply['fingerprint'],
                'fen_before': fen_before,
                'fen_after': fen_after,
            })
        result['plies'].append(ply)
        if progress:
            progress({'current_ply': index, 'total_plies': total, 'stage': 'analyzing'})
    return result
