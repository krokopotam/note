import tempfile
import unittest
from unittest import mock

import chess

import server


class FakeUci:
    def __init__(self, name):
        self.name = name
        self.calls = []

    def analyze(self, fen, nodes, multipv=3, options=None):
        self.calls.append({'fen': fen, 'nodes': nodes, 'multipv': multipv, 'options': options})
        return {'engine': self.name, 'multipv': [{'score_cp': 25, 'pv_san': ['e4']}], 'policy': {}}


class FakeMaia:
    def __init__(self):
        self.calls = []

    def predict(self, fen, mover_elo, opponent_elo=None):
        self.calls.append({'fen': fen, 'mover_elo': mover_elo, 'opponent_elo': opponent_elo})
        return {'white_expected_score': 0.52, 'policy': {}}


class FakeEngineSet:
    def __init__(self, config):
        self.config = config
        self.stockfish = FakeUci('Stockfish')
        self.lc0 = FakeUci('Lc0')
        self.maia = FakeMaia()
        self.started = False

    def start(self):
        self.started = True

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
        # Kazdy silnik dostaje wlasny limit nodes jako int — dokladnie jak w jobach.
        self.assertEqual(manager.engines.stockfish.calls[0]['nodes'], 300000)
        self.assertEqual(manager.engines.lc0.calls[0]['nodes'], 30000)
        self.assertEqual(manager.engines.stockfish.calls[0]['multipv'], 5)

    def test_analyze_position_deep_preset_and_overrides(self):
        manager = self.make_manager()
        manager.analyze_position(chess.Board().fen(), {'preset': 'deep', 'multi_pv': 5, 'mover_elo': 1800})
        self.assertEqual(manager.engines.stockfish.calls[0]['nodes'], 500000)
        self.assertEqual(manager.engines.lc0.calls[0]['nodes'], 50000)
        self.assertEqual(manager.engines.stockfish.calls[0]['multipv'], 5)
        # Elo trafia do Mai (predict), nie do UCI.
        self.assertEqual(manager.engines.maia.calls[0]['mover_elo'], 1800)
        self.assertEqual(manager.engines.maia.calls[0]['opponent_elo'], 1800)

    def test_analyze_position_rejects_invalid_fen(self):
        manager = self.make_manager()
        with self.assertRaises(ValueError):
            manager.analyze_position('to nie jest fen', {})
        with self.assertRaises(ValueError):
            manager.analyze_position('', {})


if __name__ == '__main__':
    unittest.main()
