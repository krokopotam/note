import unittest

import chess

from analysis.engines import Maia2Engine, UciEngine


class EngineProtocolTests(unittest.TestCase):
    def test_lc0_verbose_policy_percentage(self):
        line = 'info string e2e4  (322 ) N:      10 (+ 0) (P:  9.52%) (WL:  0.04176)'
        policy = UciEngine._policy_from_line(line)
        self.assertEqual(set(policy), {'e2e4'})
        self.assertAlmostEqual(policy['e2e4'], 0.0952)

    def test_lc0_node_summary_is_not_a_move(self):
        line = 'info string node  (  20) N:     100 (+ 1) (P: 87.42%)'
        self.assertEqual(UciEngine._policy_from_line(line), {})

    def test_json_policy_remains_supported(self):
        line = 'info string policy={"e2e4": 0.25, "d2d4": 0.5}'
        self.assertEqual(UciEngine._policy_from_line(line), {'e2e4': 0.25, 'd2d4': 0.5})

    def test_custom_uci_options_are_applied_before_search(self):
        class FakeProtocolEngine(UciEngine):
            def __init__(self):
                super().__init__('fake', ['fake'])
                self.applied = []
                self.sent = []
                self.bestmove_sent = False

            def start(self):
                pass

            def _option(self, name, value):
                self.applied.append((name, value))

            def _send(self, line):
                self.sent.append(line)

            def _readline(self, timeout):
                if not self.bestmove_sent:
                    self.bestmove_sent = True
                    return 'bestmove e2e4'
                return None

        engine = FakeProtocolEngine()
        engine.analyze(chess.Board().fen(), 100, 4, options={'Threads': 2, 'Hash': 64})
        self.assertIn(('Threads', 2), engine.applied)
        self.assertIn(('Hash', 64), engine.applied)
        self.assertIn(('MultiPV', 4), engine.applied)
        self.assertIn('go nodes 100', engine.sent)

    def test_terminal_position_does_not_start_engines(self):
        board = chess.Board()
        for san in ('f3', 'e5', 'g4', 'Qh4#'):
            board.push(board.parse_san(san))
        self.assertTrue(board.is_checkmate())
        engine = UciEngine('test', ['/does/not/exist'])
        result = engine.analyze(board.fen(), 10)
        self.assertTrue(result['terminal'])
        self.assertEqual(result['wdl'], [0, 0, 1000])
        self.assertEqual(result['multipv'], [])
        prediction = Maia2Engine().predict(board.fen(), 1500)
        self.assertEqual(prediction['policy'], {})
        self.assertEqual(prediction['white_expected_score'], 0.0)


if __name__ == '__main__':
    unittest.main()
