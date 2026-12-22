import unittest
from unittest.mock import patch

import chess

from analysis.detector import candidate_class, classify_error, control_class, expected_score, refutation_metrics, wdl_drop


class DetectorTests(unittest.TestCase):
    def test_expected_score_and_perspective(self):
        self.assertAlmostEqual(expected_score([500, 250, 250]), 0.625)
        drop, before, after = wdl_drop([800, 100, 100], [700, 100, 200], 'white', 'white', 'black')
        self.assertAlmostEqual(before, 0.85)
        self.assertAlmostEqual(after, 0.25)
        self.assertAlmostEqual(drop, 0.60)

    def test_refutation_and_control_classes(self):
        stockfish = {
            'bestmove': 'e2e4',
            'multipv': [
                {'wdl': [800, 100, 100], 'pv_uci': ['e2e4']},
                {'wdl': [760, 100, 140], 'pv_uci': ['d2d4']},
            ],
        }
        maia = {'policy': {'e2e4': 0.5, 'd2d4': 0.1}}
        metrics = refutation_metrics(stockfish, maia, 0.05)
        self.assertEqual(metrics['winning_replies_count'], 2)
        self.assertAlmostEqual(metrics['maia_refutation_prob'], 0.6)
        thresholds = {'maia_obvious_threshold': 0.4, 'trap_maia_max_prob': 0.15}
        self.assertEqual(control_class(metrics, thresholds), 'out_of_control')

    def test_candidates(self):
        thresholds = {'wdl_drop_threshold': 0.12, 'inaccuracy_threshold': 0.06}
        self.assertEqual(candidate_class(0.2, thresholds), 'mistake')
        self.assertEqual(candidate_class(0.08, thresholds), 'inaccuracy')
        self.assertIsNone(candidate_class(0.01, thresholds))

    def test_material_loss_tag(self):
        before = chess.Board()
        after = before.copy()
        move = before.parse_san('e4')
        before.push(move)
        after = before.copy()
        tags = classify_error(before, after, 'e4', [])
        self.assertIsInstance(tags, list)
        self.assertTrue(tags)

    def test_refutation_line_starts_after_played_move(self):
        before = chess.Board()
        after = before.copy()
        after.push(before.parse_san('e4'))
        refutation = after.copy()
        refutation.push(after.parse_san('e5'))

        def material(board, color):
            if board.fen() == refutation.fen() and color == chess.WHITE:
                return -100
            return 0

        with patch('analysis.detector._material', side_effect=material):
            tags = classify_error(before, after, 'e4', ['e5'])
        self.assertIn('przeoczenie_taktyki', {tag['tag'] for tag in tags})


if __name__ == '__main__':
    unittest.main()
