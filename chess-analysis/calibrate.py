#!/usr/bin/env python3
import argparse
import json
import os
import sys
from pathlib import Path

import chess
import chess.pgn

from analysis.analyzer import DEFAULT_THRESHOLDS, analyze_game
from analysis.engines import EngineSet
from server import load_config, validate_payload


NAG_LABELS = {
    chess.pgn.NAG_DUBIOUS_MOVE: 'inaccuracy',
    chess.pgn.NAG_MISTAKE: 'mistake',
    chess.pgn.NAG_BLUNDER: 'blunder',
}
CLASS_LABELS = {
    'ok': 'OK',
    'inaccuracy': 'niedokładność',
    'mistake': 'błąd',
    'blunder': 'gruby błąd',
    'out_of_control': 'utrata kontroli',
    'risky_trap': 'ryzykowna pułapka',
    'unclear_mistake': 'niejednoznaczny błąd',
    'mate': 'mat',
}
TAG_LABELS = {
    'oslabienie_krola': 'osłabienie króla',
    'przeoczenie_taktyki': 'przeoczenie taktyki',
    'oddanie_inicjatywy': 'oddanie inicjatywy',
    'bledna_wymiana': 'błędna wymiana',
    'zbyt_szybka_wymiana': 'zbyt szybka wymiana',
    'pogorszenie_struktury': 'pogorszenie struktury',
    'inny_blad_pozycyjny': 'inny błąd pozycyjny',
}


def node_label(node):
    comment = (node.comment or '').lower()
    if 'checkmate' in comment or 'mate is now unavoidable' in comment:
        return 'mate'
    for nag in (chess.pgn.NAG_BLUNDER, chess.pgn.NAG_MISTAKE, chess.pgn.NAG_DUBIOUS_MOVE):
        if nag in node.nags:
            return NAG_LABELS[nag]
    if 'blunder' in comment:
        return 'blunder'
    if 'mistake' in comment:
        return 'mistake'
    if 'inaccuracy' in comment:
        return 'inaccuracy'
    return None


def move_name(node):
    board = node.parent.board()
    prefix = f"{board.fullmove_number}{'.' if board.turn == chess.WHITE else '...'}"
    return f'{prefix} {node.san()}'


def reference_annotations(game):
    references = {}
    for ply, node in enumerate(game.mainline(), start=1):
        label = node_label(node)
        if label:
            references[ply] = {
                'label': label,
                'move': move_name(node),
                'san': node.san(),
                'comment': node.comment or '',
            }
    return references


def mainline_pgn(game):
    clean = chess.pgn.Game()
    clean.headers.update(game.headers)
    node = clean
    for move in game.mainline_moves():
        node = node.add_variation(move)
    return str(clean)


def read_games(path):
    games = []
    with Path(path).open(encoding='utf-8-sig') as handle:
        while True:
            game = chess.pgn.read_game(handle)
            if game is None:
                break
            if game.errors:
                raise ValueError(f'nieprawidłowy PGN: {game.errors[0]}')
            games.append(game)
    if not games:
        raise ValueError('Plik nie zawiera partii PGN.')
    return games


def load_env_file(path):
    if not path:
        return
    for raw in Path(path).read_text(encoding='utf-8').splitlines():
        line = raw.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ[key.strip()] = value.strip().strip('"').strip("'")


def parse_override(value):
    if '=' not in value:
        raise ValueError(f'Nadpisanie ma postać KLUCZ=WARTOSĆ: {value}')
    key, raw = value.split('=', 1)
    key = key.strip()
    if key not in DEFAULT_THRESHOLDS:
        raise ValueError(f'Nieznany próg: {key}')
    try:
        number = float(raw)
    except ValueError as error:
        raise ValueError(f'Próg musi być liczbą: {value}') from error
    validate_payload({'game_id': 'calibrate', 'pgn': '1. e4 *', 'thresholds': {key: number}})
    return key, number


def predicted_level(ply):
    return ply.get('severity') or ply.get('candidate') or 'ok'


def ply_move_name(ply):
    number = ply.get('ply', 0)
    prefix = f"{(number + 1) // 2}{'.' if number % 2 else '...'}"
    return f"{prefix} {ply.get('san') or number}"


def reference_level(label):
    return 'blunder' if label == 'mate' else label


def make_report(games_results):
    stats = {
        level: {'tp': 0, 'fp': 0, 'fn': 0, 'class_error': 0, 'catalog_fp': 0}
        for level in ('ok', 'inaccuracy', 'mistake', 'blunder')
    }
    rows = []
    for game_result in games_results:
        references = game_result['reference']
        result = game_result['result']
        for ply in result.get('plies', []):
            number = ply.get('ply', 0)
            if ply.get('position_only'):
                continue
            reference = references.get(number, {}).get('label', 'ok')
            expected = reference_level(reference)
            predicted = predicted_level(ply)
            bucket = stats[expected]
            if predicted == expected:
                bucket['tp'] += 1
            elif expected == 'ok' and predicted != 'ok':
                bucket['fp'] += 1
                if predicted in ('mistake', 'blunder'):
                    bucket['catalog_fp'] += 1
            elif expected != 'ok' and predicted == 'ok':
                bucket['fn'] += 1
            else:
                bucket['class_error'] += 1
            if reference != 'ok' or predicted != 'ok':
                rows.append({
                    'game': game_result['index'],
                    'ply': number,
                    'move': references.get(number, {}).get('move') or ply_move_name(ply),
                    'reference': reference,
                    'predicted': predicted,
                    'error_class': ply.get('error_class'),
                    'tags': [tag.get('tag') for tag in ply.get('tags', [])],
                    'cp_loss': ply.get('cp_loss'),
                    'win_pct_drop': ply.get('win_pct_drop'),
                    'raw_wdl_drop': ply.get('raw_wdl_drop'),
                    'lc0_policy_rank': ply.get('lc0_policy_rank'),
                    'lc0_played_prob': ply.get('lc0_played_prob'),
                    'maia_played_prob': ply.get('maia_played_prob'),
                    'maia_refutation_prob': (ply.get('refutation_metrics') or {}).get('maia_refutation_prob'),
                    'winning_replies_count': (ply.get('refutation_metrics') or {}).get('winning_replies_count'),
                })
    return {'levels': stats, 'rows': rows}


def print_report(report):
    print('\nMacierz kalibracji (TP = trafienie, FP = fałszywy alarm, FN = pominięcie):')
    print('poziom       |  TP |  FP |  FN | zła klasa | FP w katalogu')
    print('-------------+-----+-----+-----+-----------+--------------')
    for level in ('ok', 'inaccuracy', 'mistake', 'blunder'):
        item = report['levels'][level]
        print(
            f"{CLASS_LABELS[level]:12} | {item['tp']:3} | {item['fp']:3} | {item['fn']:3} | "
            f"{item['class_error']:9} | {item['catalog_fp']:13}"
        )
    print('\nSzczegóły adnotacji i alarmów katalogowych:')
    print('partia | ruch | referencja | wynik | klasa | CP | Win% | surowy WDL | Lc0 | Maia | refutacja | tagi')
    for row in report['rows']:
        tags = ', '.join(TAG_LABELS.get(tag, tag) for tag in row['tags']) or '—'
        lc0 = '—'
        if row['lc0_policy_rank'] is not None:
            lc0 = f"#{row['lc0_policy_rank']} / {(row['lc0_played_prob'] or 0) * 100:.1f}%"
        maia = f"{(row['maia_played_prob'] or 0) * 100:.1f}%"
        refutation = '—'
        if row['maia_refutation_prob'] is not None:
            refutation = f"{(row['maia_refutation_prob']) * 100:.1f}% / {row['winning_replies_count']} odp."
        cp = '—' if row['cp_loss'] is None else f"{row['cp_loss']:.0f}"
        win = '—' if row['win_pct_drop'] is None else f"{row['win_pct_drop'] * 100:.1f}%"
        raw = '—' if row['raw_wdl_drop'] is None else f"{row['raw_wdl_drop'] * 100:.1f}%"
        print(
            f"{row['game']} | {row['move']} | {CLASS_LABELS.get(row['reference'], row['reference'])} | "
            f"{CLASS_LABELS.get(row['predicted'], row['predicted'])} | {CLASS_LABELS.get(row['error_class'], row['error_class'] or '—')} | "
            f"{cp} | {win} | {raw} | {lc0} | {maia} | {refutation} | {tags}"
        )


def run(games, config, preset, overrides):
    engines = EngineSet(config)
    results = []
    try:
        engines.start()
        for index, game in enumerate(games, start=1):
            clean_pgn = mainline_pgn(game)
            payload = {
                'game_id': f'calibrate-{index}',
                'pgn': clean_pgn,
                'start_fen': game.headers.get('FEN'),
                'entry_type': 'game',
                'preset': preset,
                'thresholds': overrides,
            }
            result = analyze_game(engines, config, payload)
            results.append({
                'index': index,
                'reference': reference_annotations(game),
                'clean_pgn': clean_pgn,
                'result': result,
            })
    finally:
        engines.close()
    return results, make_report(results)


def main(argv=None):
    parser = argparse.ArgumentParser(description='Kalibracja progów analizy na PGN z adnotacjami Lichess.')
    parser.add_argument('pgn', help='ścieżka do jednego lub wielu PGN')
    parser.add_argument('--config', help='plik .env z konfiguracją silników i progów')
    parser.add_argument('--preset', choices=('quick', 'deep'), default='quick')
    parser.add_argument('--set', action='append', default=[], metavar='KLUCZ=WARTOSĆ', help='nadpisanie progu; można powtórzyć')
    parser.add_argument('--json', dest='json_path', help='zapis surowych wyników i raportu do JSON')
    args = parser.parse_args(argv)
    try:
        config_path = args.config
        if not config_path:
            base_dir = Path(__file__).resolve().parent
            for candidate in (base_dir / 'config.host.env', base_dir / 'config.env'):
                if candidate.is_file():
                    config_path = candidate
                    break
        load_env_file(config_path)
        overrides = dict(parse_override(value) for value in args.set)
        games = read_games(args.pgn)
        results, report = run(games, load_config(), args.preset, overrides)
        print_report(report)
        if args.json_path:
            Path(args.json_path).write_text(
                json.dumps({'games': results, 'report': report}, ensure_ascii=False, indent=2),
                encoding='utf-8',
            )
            print(f'\nZapisano surowe wyniki: {args.json_path}')
        return 0
    except Exception as error:
        print(f'BŁĄD TECHNICZNY: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
