import io

import chess
import chess.pgn

from .detector import (
    MATE_CP,
    best_variant,
    classify_candidate,
    classify_error,
    control_class,
    evaluation_for_mover,
    played_policy_metrics,
    refutation_metrics,
    white_evaluation,
    wdl_drop,
)
from .fingerprints import fingerprint


DEFAULT_THRESHOLDS = {
    'wdl_drop_threshold': 0.12,
    'inaccuracy_threshold': 0.06,
    'min_cp_loss': 30,
    'min_win_pct_drop': 0.025,
    'mistake_min_cp_loss': 160,
    'mistake_min_win_pct_drop': 0.08,
    'blunder_min_cp_loss': 120,
    'blunder_min_win_pct_drop': 0.07,
    'blunder_high_confidence_cp_loss': 180,
    'blunder_maia_refutation_min_prob': 0.15,
    'winning_position_cp_margin': 25,
    'winning_position_max_cp_loss': 120,
    'lc0_consensus_max_cp_loss': 60,
    'lc0_consensus_rank': 4,
    'lc0_consensus_min_prob': 0.05,
    'maia_obvious_threshold': 0.40,
    'trap_maia_max_prob': 0.15,
    'multipv_spread_tolerance': 0.05,
}

DEFAULT_ENGINE_OPTIONS = {
    'multi_pv': 5,
    'stockfish_threads': 1,
    'stockfish_hash': 16,
}

DEFAULT_NODES = {
    'quick': {'stockfish': 300000, 'lc0': 30000},
    'deep': {'stockfish': 500000, 'lc0': 50000},
}

ENGINE_OPTION_RANGES = {
    'multi_pv': (1, 10),
    'stockfish_threads': (1, 16),
    'stockfish_hash': (16, 1024),
}

SCORE_SCALE = 'cp_logistic_400'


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
            'uci': None,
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
            'uci': move.uci(),
            'fen_before': before,
            'fen_after': board.fen(),
            'position_only': False,
        })
    if not positions:
        positions.append({
            'ply': 0,
            'san': None,
            'uci': None,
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
    defaults = DEFAULT_NODES[preset]
    result = {
        'stockfish': int(config.get(f'stockfish_nodes_{preset}', defaults['stockfish'])),
        'lc0': int(config.get(f'lc0_nodes_{preset}', defaults['lc0'])),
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
    return best_variant(result)


def _initial_evaluations(engines_result, board):
    return {
        'stockfish_white': white_evaluation(engines_result['stockfish'], board.turn),
        'lc0_white': white_evaluation(engines_result['lc0'], board.turn),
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


def _played_variant(engine_result, played_uci):
    if not played_uci:
        return None
    for variant in (engine_result or {}).get('multipv') or []:
        if (variant.get('pv_uci') or [None])[0] == played_uci:
            return variant
    return None


def _ply_metrics(before, after, position, mover, before_board, after_board, limits):
    before_best = best_variant(before['stockfish'])
    after_best = best_variant(after['stockfish'])
    before_evaluation = evaluation_for_mover(before_best, before_board.turn, mover)
    after_evaluation = evaluation_for_mover(after_best, after_board.turn, mover)
    played = _played_variant(before['stockfish'], position.get('uci'))
    played_evaluation = (
        evaluation_for_mover(played, before_board.turn, mover) if played is not None else None
    )
    comparison = played_evaluation or after_evaluation
    cp_loss = None
    win_pct_drop = None
    if before_evaluation['cp'] is not None and comparison['cp'] is not None:
        cp_loss = max(0.0, before_evaluation['cp'] - comparison['cp'])
        win_pct_drop = max(0.0, before_evaluation['win_pct'] - comparison['win_pct'])
    raw_drop, raw_before, raw_after = wdl_drop(
        before_best.get('wdl'),
        after_best.get('wdl'),
        mover,
        'white' if before_board.turn == chess.WHITE else 'black',
        'white' if after_board.turn == chess.WHITE else 'black',
    )
    metrics = refutation_metrics(after['stockfish'], after['maia'], limits['multipv_spread_tolerance'])
    policy = played_policy_metrics(before, position.get('uci'))
    mate_against_mover = (
        after_evaluation['cp'] is not None
        and after_evaluation['cp'] <= -MATE_CP / 2
        and (before_evaluation['cp'] is None or before_evaluation['cp'] > -MATE_CP / 2)
    )
    candidate = classify_candidate(
        win_pct_drop,
        cp_loss,
        limits,
        direct=played_evaluation is not None,
        lc0_rank=policy['lc0_policy_rank'],
        lc0_prob=policy['lc0_played_prob'],
        metrics=metrics,
        mate_against_mover=mate_against_mover,
        after_cp=after_evaluation['cp'],
    )
    error_class = control_class(metrics, limits) if candidate in ('mistake', 'blunder') else candidate
    return {
        'expected_before': before_evaluation['win_pct'],
        'expected_after': after_evaluation['win_pct'],
        'win_pct_before': before_evaluation['win_pct'],
        'win_pct_after': after_evaluation['win_pct'],
        'win_pct_drop': win_pct_drop,
        'wdl_drop': win_pct_drop,
        'raw_wdl_drop': raw_drop,
        'raw_wdl_before': raw_before,
        'raw_wdl_after': raw_after,
        'cp_loss': cp_loss,
        'cp_loss_source': 'multi_pv' if played_evaluation is not None else 'position_after',
        'best_cp_before': before_evaluation['cp'],
        'played_cp_after': comparison['cp'],
        'score_scale': SCORE_SCALE,
        'candidate': candidate,
        'severity': candidate,
        'error_class': error_class,
        'refutation_metrics': metrics,
        'mate_against_mover': mate_against_mover,
        **policy,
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
            'score_scale': SCORE_SCALE,
            'total_plies': len(positions),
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
                'uci': None,
                'position_only': True,
                'fen': fen_before,
                'score_scale': SCORE_SCALE,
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
        metrics = _ply_metrics(before, after, position, mover, before_board, after_board, limits)
        ply = {
            'ply': position['ply'],
            'san': position['san'],
            'uci': position.get('uci'),
            'fen_before': fen_before,
            'fen_after': fen_after,
            'mover': mover,
            **metrics,
            'stockfish_before': before['stockfish'],
            'lc0_before': before['lc0'],
            'maia_before': before['maia'],
            'stockfish_after': after['stockfish'],
            'lc0_after': after['lc0'],
            'maia_after': after['maia'],
        }
        if metrics['candidate'] in ('mistake', 'blunder'):
            best_line = best_variant(after['stockfish']).get('pv_san') or []
            ply['tags'] = classify_error(before_board, after_board, position['san'], best_line)
            ply['fingerprint'] = fingerprint(before_board)
            result['mistakes'].append({
                'ply': position['ply'],
                'san': position['san'],
                'uci': position.get('uci'),
                'candidate': metrics['candidate'],
                'severity': metrics['candidate'],
                'error_class': metrics['error_class'],
                'wdl_drop': metrics['wdl_drop'],
                'win_pct_drop': metrics['win_pct_drop'],
                'raw_wdl_drop': metrics['raw_wdl_drop'],
                'cp_loss': metrics['cp_loss'],
                'lc0_policy_rank': metrics['lc0_policy_rank'],
                'lc0_played_prob': metrics['lc0_played_prob'],
                'maia_played_prob': metrics['maia_played_prob'],
                'mate_against_mover': metrics['mate_against_mover'],
                'tags': ply['tags'],
                'primary_tag': ply['tags'][0]['tag'],
                'refutation_metrics': metrics['refutation_metrics'],
                'fingerprint': ply['fingerprint'],
                'fen_before': fen_before,
                'fen_after': fen_after,
            })
        result['plies'].append(ply)
        if progress:
            progress({'current_ply': index, 'total_plies': total, 'stage': 'analyzing'})
    return result
