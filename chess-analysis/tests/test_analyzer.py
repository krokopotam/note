import tempfile
import unittest

import chess

from analysis.analyzer import _ply_metrics, analyze_game, engine_settings, load_positions, thresholds
from analysis.detector import cp_to_win_pct
from server import JobStore, validate_payload


class FakeUci:
    def __init__(self):
        self.calls = []

    def analyze(self, fen, nodes, multipv, options=None):
        self.calls.append({'nodes': nodes, 'multipv': multipv, 'options': options})
        board = chess.Board(fen)
        if board.is_game_over():
            return {
                'version': 'fake-test', 'bestmove': '(none)', 'multipv': [],
                'policy': {}, 'policy_available': False, 'wdl_fallback': False,
                'terminal': True, 'wdl': [0, 0, 1000] if board.is_checkmate() else [0, 1000, 0],
            }
        first = next(iter(board.legal_moves))
        return {
            'version': 'fake-test',
            'bestmove': first.uci(),
            'multipv': [{'wdl': [500, 300, 200], 'pv_uci': [first.uci()], 'pv_san': [board.san(first)]}],
            'policy': {first.uci(): 1.0},
            'policy_available': True,
            'wdl_fallback': False,
        }


class FakeMaia:
    def predict(self, fen, mover_elo, opponent_elo=None):
        board = chess.Board(fen)
        if board.is_game_over():
            return {'policy': {}, 'white_expected_score': 0.5, 'model': 'fake', 'terminal': True}
        first = next(iter(board.legal_moves))
        return {'policy': {first.uci(): 1.0}, 'white_expected_score': 0.5, 'model': 'fake'}


class FakeEngines:
    def __init__(self):
        self.stockfish = FakeUci()
        self.lc0 = FakeUci()
        self.maia = FakeMaia()

    def health(self):
        return {}


class AnalyzerTests(unittest.TestCase):
    def test_fen_only_position(self):
        result = analyze_game(FakeEngines(), {}, {
            'game_id': 1,
            'start_fen': chess.Board().fen(),
            'entry_type': 'position',
        })
        self.assertEqual(len(result['plies']), 1)
        self.assertTrue(result['plies'][0]['position_only'])
        self.assertIn('stockfish', result['plies'][0])

    def test_pgn_positions(self):
        positions = load_positions('1. e4 e5 2. Nf3 *', None, 'game')
        self.assertEqual(len(positions), 3)
        self.assertEqual(positions[0]['san'], 'e4')
        self.assertEqual(positions[-1]['san'], 'Nf3')

    def test_every_ply_keeps_before_dumps_for_consistent_metrics(self):
        result = analyze_game(FakeEngines(), {}, {
            'game_id': 3, 'pgn': '1. e4 e5 *', 'entry_type': 'game',
        })
        first, second = result['plies'][0], result['plies'][1]
        self.assertIn('stockfish_after', first)
        self.assertIn('lc0_after', first)
        self.assertIn('maia_after', first)
        self.assertIn('stockfish_before', first)
        self.assertIn('lc0_before', first)
        self.assertIn('maia_before', first)
        self.assertIn('stockfish_before', second)
        self.assertIn('lc0_before', second)
        self.assertIn('maia_before', second)
        self.assertAlmostEqual(result['initial']['stockfish_white'], 0.65)
        self.assertAlmostEqual(result['initial']['lc0_white'], 0.65)
        self.assertEqual(result['initial']['maia_white'], 0.5)

    def test_nested_variations_and_comments_do_not_change_mainline_plies(self):
        pgn = '1. d4 (1. e4) 1... Nf6 2. c4 e6 3. Nc3 Bb4 4. Qc2 O-O 5. Bg5 d5 6. e3 b6?! { Inaccuracy. } (6... c5) 7. Nf3 *'
        positions = load_positions(pgn, None, 'game')
        self.assertEqual([position['san'] for position in positions], ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2', 'O-O', 'Bg5', 'd5', 'e3', 'b6', 'Nf3'])
        self.assertEqual([position['ply'] for position in positions], list(range(1, 14)))

    def test_checkmate_pgn_finishes_without_inference_on_terminal_position(self):
        result = analyze_game(FakeEngines(), {}, {
            'game_id': 2,
            'pgn': '1. f3 e5 2. g4 Qh4# 0-1',
            'entry_type': 'game',
        })
        self.assertEqual(len(result['plies']), 4)
        self.assertTrue(result['plies'][-1]['stockfish_after']['terminal'])
        self.assertEqual(result['plies'][-1]['stockfish_after']['wdl'], [0, 0, 1000])

    def test_engine_options_and_limits_are_forwarded(self):
        engines = FakeEngines()
        result = analyze_game(engines, {}, {
            'game_id': 8,
            'start_fen': chess.Board().fen(),
            'entry_type': 'position',
            'limits': {'stockfish': 123, 'lc0': 456},
            'engine_options': {
                'multi_pv': 5, 'stockfish_threads': 2, 'stockfish_hash': 64,
            },
        })
        self.assertEqual(result['meta']['nodes'], {'stockfish': 123, 'lc0': 456})
        self.assertEqual(result['meta']['engine_options'], {
            'multi_pv': 5, 'stockfish_threads': 2, 'stockfish_hash': 64,
        })
        self.assertEqual(engines.stockfish.calls[0]['nodes'], 123)
        self.assertEqual(engines.lc0.calls[0]['nodes'], 456)
        self.assertEqual(engines.stockfish.calls[0]['multipv'], 5)
        self.assertEqual(engines.lc0.calls[0]['multipv'], 5)
        self.assertEqual(engines.stockfish.calls[0]['options'], {'Threads': 2, 'Hash': 64})

    def test_engine_option_ranges_are_validated(self):
        with self.assertRaises(ValueError):
            engine_settings({}, {'stockfish_hash': 8})
        with self.assertRaises(ValueError):
            validate_payload({
                'game_id': 1, 'start_fen': chess.Board().fen(),
                'engine_options': {'multi_pv': 0},
            })

    def test_ply_metrics_use_common_scale_and_direct_played_move(self):
        before_board = chess.Board()
        after_board = before_board.copy()
        after_board.push(before_board.parse_san('e4'))
        before = {
            'stockfish': {'multipv': [
                {'score_cp': 100, 'wdl': [900, 100, 0], 'pv_uci': ['d2d4']},
                {'score_cp': 80, 'wdl': [800, 200, 0], 'pv_uci': ['e2e4']},
            ]},
            'lc0': {'policy': {'e2e4': 0.2}},
            'maia': {'policy': {'e2e4': 0.1}},
        }
        after = {
            'stockfish': {'multipv': [{'score_cp': -50, 'wdl': [100, 800, 100], 'pv_uci': ['e7e5']}]},
            'lc0': {'policy': {}},
            'maia': {'policy': {}},
        }
        metrics = _ply_metrics(
            before, after, {'uci': 'e2e4'}, 'white', before_board, after_board, thresholds({}),
        )
        self.assertEqual(metrics['cp_loss'], 20)
        self.assertEqual(metrics['cp_loss_source'], 'multi_pv')
        self.assertAlmostEqual(metrics['expected_before'], cp_to_win_pct(100))
        self.assertAlmostEqual(metrics['expected_after'], cp_to_win_pct(50))
        self.assertNotEqual(metrics['expected_before'], 0.9)
        self.assertEqual(metrics['candidate'], 'ok')

    def test_job_payload_survives_reopen(self):
        with tempfile.TemporaryDirectory() as directory:
            path = f'{directory}/jobs.db'
            store = JobStore(path)
            payload = {'game_id': 7, 'pgn': '1. e4 *', 'entry_type': 'game'}
            store.create('job-1', payload)
            store.update('job-1', status='running', current_ply=1)
            store.connection.close()
            reopened = JobStore(path)
            job = reopened.get('job-1')
            self.assertEqual(job['payload'], payload)
            self.assertEqual(job['status'], 'running')
            self.assertEqual(job['current_ply'], 1)
            reopened.connection.close()


if __name__ == '__main__':
    unittest.main()
