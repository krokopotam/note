import io
import tempfile
import unittest
from pathlib import Path

import chess.pgn

import calibrate


PGN = '''[Event "Test"]
[Result "*"]

1. d4 (1. e4) 1... Nf6 2. c4 e6 3. Nc3 Bb4 4. Qc2 O-O 5. Bg5 d5
6. e3 b6?! { Inaccuracy. c5 was best. } (6... c5 7. Nf3) 7. Nf3 Bb7
8. a3 Be7 9. cxd5 exd5 10. Bd3 h6 11. Bf4 Nbd7 12. O-O Rc8?! { Inaccuracy. }
(12... a6) 13. Rac1 *'''


class CalibrateTests(unittest.TestCase):
    def test_annotations_are_reference_not_mainline_moves(self):
        game = chess.pgn.read_game(io.StringIO(PGN))
        references = calibrate.reference_annotations(game)
        self.assertEqual(references[12]['label'], 'inaccuracy')
        self.assertEqual(references[24]['label'], 'inaccuracy')
        clean = calibrate.mainline_pgn(game)
        self.assertNotIn('(1. e4)', clean)
        self.assertNotIn('(6... c5', clean)
        self.assertNotIn('{', clean)
        self.assertNotIn('?!', clean)
        self.assertEqual(len(list(chess.pgn.read_game(io.StringIO(clean)).mainline_moves())), 25)

    def test_mate_comment_is_kept_as_reference(self):
        pgn = '''[FEN "r4b1k/1b3B2/p7/1p6/2pPp3/P3q3/1P4RP/3Q1R1K b - - 1 33"]
[SetUp "1"]
[Result "*"]

33... Rd8?! { Checkmate is now unavoidable. } *'''
        game = chess.pgn.read_game(io.StringIO(pgn))
        references = calibrate.reference_annotations(game)
        self.assertEqual(references[1]['label'], 'mate')

    def test_multiple_games_and_fen_mainline_are_supported(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'games.pgn'
            path.write_text(PGN + '\n\n[Event "Druga"]\n[Result "*"]\n\n1. e4 e5 *', encoding='utf-8')
            games = calibrate.read_games(path)
            self.assertEqual(len(games), 2)
            fen_game = chess.pgn.read_game(io.StringIO('''[FEN "r4b1k/1b3B2/p7/1p6/2pPp3/P3q3/1P4RP/3Q1R1K b - - 1 33"]
[SetUp "1"]
[Result "*"]

33... Rd8?! { Checkmate is now unavoidable. } *'''))
            clean = calibrate.mainline_pgn(fen_game)
            parsed = chess.pgn.read_game(io.StringIO(clean))
            self.assertEqual(parsed.headers['FEN'], fen_game.headers['FEN'])
            self.assertEqual(len(list(parsed.mainline_moves())), 1)
            self.assertNotIn('{', clean)

    def test_override_rejects_unknown_and_non_finite_values(self):
        with self.assertRaises(ValueError):
            calibrate.parse_override('nieznany=1')
        with self.assertRaises(ValueError):
            calibrate.parse_override('min_cp_loss=nan')

    def test_report_counts_catalog_false_positive(self):
        result = {
            'index': 1,
            'reference': {1: {'label': 'ok', 'move': '1. e4'}},
            'result': {'plies': [{'ply': 1, 'san': 'e4', 'severity': 'blunder', 'error_class': 'out_of_control', 'tags': [{'tag': 'przeoczenie_taktyki'}]}]},
        }
        report = calibrate.make_report([result])
        self.assertEqual(report['levels']['ok']['fp'], 1)
        self.assertEqual(report['levels']['ok']['catalog_fp'], 1)


if __name__ == '__main__':
    unittest.main()
