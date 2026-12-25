import unittest
from unittest.mock import patch

import chess

from analysis.detector import (
    candidate_class,
    classify_candidate,
    classify_error,
    control_class,
    cp_to_win_pct,
    evaluation_for_mover,
    expected_score,
    refutation_metrics,
    wdl_drop,
)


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

    def test_terminal_metrics_have_no_replies(self):
        metrics = refutation_metrics({'terminal': True, 'multipv': [], 'wdl': [0, 0, 1000]}, {'policy': {}})
        self.assertEqual(metrics['winning_replies_count'], 0)
        self.assertIsNone(metrics['maia_refutation_prob'])

    def test_candidates(self):
        thresholds = {'wdl_drop_threshold': 0.12, 'inaccuracy_threshold': 0.06}
        self.assertEqual(candidate_class(0.2, thresholds), 'mistake')
        self.assertEqual(candidate_class(0.08, thresholds), 'inaccuracy')
        self.assertIsNone(candidate_class(0.01, thresholds))

    def test_common_cp_scale_and_mover_perspective(self):
        self.assertAlmostEqual(cp_to_win_pct(0), 0.5)
        self.assertAlmostEqual(cp_to_win_pct(400), 1 / (1 + __import__('math').exp(-1)))
        variant = {'score_cp': 96, 'wdl': [457, 543, 0]}
        evaluation = evaluation_for_mover(variant, chess.WHITE, 'white')
        self.assertEqual(evaluation['cp'], 96)
        self.assertAlmostEqual(evaluation['win_pct'], cp_to_win_pct(96))
        self.assertNotEqual(evaluation['win_pct'], expected_score(variant['wdl']))
        black = evaluation_for_mover({'score_cp': -58}, chess.BLACK, 'white')
        self.assertEqual(black['cp'], 58)

    def test_noise_consensus_and_four_levels(self):
        thresholds = {
            'min_cp_loss': 30, 'min_win_pct_drop': 0.025,
            'mistake_min_cp_loss': 160, 'mistake_min_win_pct_drop': 0.08,
            'blunder_min_cp_loss': 120, 'blunder_min_win_pct_drop': 0.07,
            'blunder_high_confidence_cp_loss': 180,
            'blunder_maia_refutation_min_prob': 0.15,
            'winning_position_cp_margin': 25, 'winning_position_max_cp_loss': 120,
            'lc0_consensus_max_cp_loss': 60, 'lc0_consensus_rank': 4,
            'lc0_consensus_min_prob': 0.05,
        }
        self.assertEqual(classify_candidate(0.01, 10, thresholds), 'ok')
        self.assertEqual(classify_candidate(0.023, 74, thresholds), 'ok')
        self.assertEqual(classify_candidate(0.03, 40, thresholds), 'inaccuracy')
        self.assertEqual(classify_candidate(0.03, 40, thresholds, lc0_rank=1, lc0_prob=0.2), 'ok')
        self.assertEqual(classify_candidate(0.09, 150, thresholds, metrics={'maia_refutation_prob': 0.4}), 'blunder')
        self.assertEqual(classify_candidate(0.09, 170, thresholds, metrics={'maia_refutation_prob': 0.01}), 'mistake')
        self.assertEqual(classify_candidate(0.0, 0, thresholds, mate_against_mover=True), 'blunder')
        self.assertEqual(classify_candidate(0.08, 100, thresholds, direct=False, after_cp=80), 'ok')

    def test_material_loss_tag(self):
        before = chess.Board()
        after = before.copy()
        move = before.parse_san('e4')
        before.push(move)
        after = before.copy()
        tags = classify_error(before, after, 'e4', [])
        self.assertIsInstance(tags, list)
        self.assertTrue(tags)

    def test_exchange_tags_use_refutation_material(self):
        before = chess.Board('r6r/4k3/8/8/8/8/8/R3K3 w - - 0 1')
        after = before.copy()
        after.push(before.parse_san('Rxa8'))
        tags = classify_error(before, after, 'Rxa8', ['Rxa8'])
        self.assertIn('bledna_wymiana', {tag['tag'] for tag in tags})
        with patch('analysis.detector._legal_moves_for_color', side_effect=[1, 2]):
            tags = classify_error(before, after, 'Rxa8', [])
        self.assertIn('zbyt_szybka_wymiana', {tag['tag'] for tag in tags})

    def test_pawn_structure_tag(self):
        before = chess.Board('4k3/8/8/8/8/p7/PP6/4K3 w - - 0 1')
        after = before.copy()
        after.push(before.parse_san('bxa3'))
        with patch('analysis.detector._legal_moves_for_color', side_effect=[0, 0]):
            tags = classify_error(before, after, 'bxa3', [])
        self.assertIn('pogorszenie_struktury', {tag['tag'] for tag in tags})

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
