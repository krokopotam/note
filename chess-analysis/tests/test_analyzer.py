import tempfile
import unittest

import chess

from analysis.analyzer import analyze_game, engine_settings, load_positions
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

    def test_first_ply_keeps_before_dumps_later_plies_omit_them(self):
        result = analyze_game(FakeEngines(), {}, {
            'game_id': 3, 'pgn': '1. e4 e5 *', 'entry_type': 'game',
        })
        first, second = result['plies'][0], result['plies'][1]
        self.assertIn('stockfish_after', first)
        self.assertIn('lc0_after', first)
        self.assertIn('maia_after', first)
        # The first half-move keeps raw before-engine data because there is no
        # previous ply whose after-data describes the position before move 1.
        self.assertIn('stockfish_before', first)
        self.assertIn('lc0_before', first)
        self.assertIn('maia_before', first)
        self.assertNotIn('stockfish_before', second)
        self.assertNotIn('lc0_before', second)
        self.assertNotIn('maia_before', second)
        self.assertAlmostEqual(result['initial']['stockfish_white'], 0.65)
        self.assertAlmostEqual(result['initial']['lc0_white'], 0.65)
        self.assertEqual(result['initial']['maia_white'], 0.5)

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
