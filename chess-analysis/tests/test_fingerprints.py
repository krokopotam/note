import unittest

import chess

from analysis.fingerprints import fingerprint


class FingerprintTests(unittest.TestCase):
    def test_start_position_shape(self):
        result = fingerprint(chess.Board())
        self.assertEqual(len(result['pawn_structure_hash_raw']), 64)
        self.assertEqual(len(result['pawn_structure_hash_normalized']), 64)
        self.assertEqual(result['game_phase'], 'opening')
        self.assertEqual(result['castling_zone'], 'KQkq')
        for key in ('tension', 'mobility', 'open_files', 'king_safety_white', 'weak_pawns_white'):
            self.assertIn(key, result['feature_vector'])


if __name__ == '__main__':
    unittest.main()
