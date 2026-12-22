import json

import chess

from analysis.engines import EngineSet
from server import load_config


FEN = chess.Board().fen()


def main():
    config = load_config()
    engines = EngineSet(config)
    try:
        engines.start()
        stockfish = engines.stockfish.analyze(FEN, 100, 3)
        lc0 = engines.lc0.analyze(FEN, 10, 3)
        maia = engines.maia.predict(FEN, 1500, 1500)
        if not stockfish['multipv'] or any('wdl' not in variant for variant in stockfish['multipv']):
            raise RuntimeError('Stockfish nie zwrócił WDL dla wszystkich wariantów')
        if not lc0['multipv'] or any('wdl' not in variant for variant in lc0['multipv']):
            raise RuntimeError('Lc0 nie zwrócił WDL')
        if not lc0['policy']:
            raise RuntimeError('Lc0 nie zwrócił policy — sprawdź VerboseMoveStats/info string')
        legal = {move.uci() for move in chess.Board(FEN).legal_moves}
        if not maia['policy'] or not set(maia['policy']).issubset(legal):
            raise RuntimeError('Maia-2 nie zwróciła poprawnego rozkładu legalnych ruchów')
        terminal = chess.Board()
        for san in ('f3', 'e5', 'g4', 'Qh4#'):
            terminal.push(terminal.parse_san(san))
        terminal_stockfish = engines.stockfish.analyze(terminal.fen(), 100, 3)
        terminal_lc0 = engines.lc0.analyze(terminal.fen(), 10, 3)
        terminal_maia = engines.maia.predict(terminal.fen(), 1500, 1500)
        if not terminal_stockfish.get('terminal') or not terminal_lc0.get('terminal'):
            raise RuntimeError('UCI nie obsłużyło pozycji końcowej')
        if terminal_maia['policy']:
            raise RuntimeError('Maia-2 zwróciła policy dla pozycji bez legalnych ruchów')
        result = {
            'ok': True,
            'stockfish': {
                'version': stockfish['version'],
                'variants': len(stockfish['multipv']),
                'wdl_fallback': stockfish['wdl_fallback'],
            },
            'lc0': {
                'version': lc0['version'],
                'variants': len(lc0['multipv']),
                'policy_moves': len(lc0['policy']),
                'wdl_fallback': lc0['wdl_fallback'],
            },
            'maia': {
                'version': maia['version'],
                'model': maia['model'],
                'policy_moves': len(maia['policy']),
            },
            'terminal_position': {
                'stockfish_wdl': terminal_stockfish.get('wdl'),
                'lc0_wdl': terminal_lc0.get('wdl'),
                'maia_policy_moves': len(terminal_maia['policy']),
            },
        }
        print(json.dumps(result, ensure_ascii=False, indent=2))
    finally:
        engines.close()


if __name__ == '__main__':
    main()
