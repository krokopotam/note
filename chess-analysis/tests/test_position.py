import tempfile
import unittest
from unittest import mock

import chess

import server


class FakeEngineSet:
    def __init__(self, config):
        self.config = config
        self.calls = []
        self.started = False

    def start(self):
        self.started = True

    def analyze(self, fen, nodes, mover_elo, opponent_elo=None, multipv=None, stockfish_options=None):
        self.calls.append({
            'fen': fen, 'nodes': nodes, 'mover_elo': mover_elo,
            'opponent_elo': opponent_elo, 'multipv': multipv,
        })
        return {
            'stockfish': {'multipv': [{'score_cp': 25, 'pv_san': ['e4']}], 'policy': {}},
            'lc0': {'multipv': [{'wdl': [500, 300, 200]}], 'policy': {}},
            'maia': {'white_expected_score': 0.52, 'policy': {}},
        }

    def health(self):
        return {}

    def close(self):
        pass


class PositionAnalysisTests(unittest.TestCase):
    def make_manager(self):
        config = server.load_config()
        config['data_dir'] = tempfile.mkdtemp()
        with mock.patch('server.EngineSet', FakeEngineSet):
            manager = server.JobManager(config)
        self.addCleanup(manager.close)
        return manager

    def test_analyze_position_returns_all_three_engines(self):
        manager = self.make_manager()
        result = manager.analyze_position(chess.Board().fen(), {})
        self.assertEqual(result['fen'], chess.Board().fen())
        self.assertIn('stockfish', result)
        self.assertIn('lc0', result)
        self.assertIn('maia', result)
        call = manager.engines.calls[0]
        self.assertEqual(call['nodes'], {'stockfish': 20000, 'lc0': 2000})
        self.assertEqual(call['multipv'], 3)

    def test_analyze_position_deep_preset_and_overrides(self):
        manager = self.make_manager()
        manager.analyze_position(chess.Board().fen(), {'preset': 'deep', 'multi_pv': 5, 'mover_elo': 1800})
        call = manager.engines.calls[0]
        self.assertEqual(call['nodes'], {'stockfish': 100000, 'lc0': 10000})
        self.assertEqual(call['multipv'], 5)
        self.assertEqual(call['mover_elo'], 1800)
        self.assertEqual(call['opponent_elo'], 1800)

    def test_analyze_position_rejects_invalid_fen(self):
        manager = self.make_manager()
        with self.assertRaises(ValueError):
            manager.analyze_position('to nie jest fen', {})
        with self.assertRaises(ValueError):
            manager.analyze_position('', {})


if __name__ == '__main__':
    unittest.main()
