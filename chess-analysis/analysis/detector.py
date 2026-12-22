import chess

from .fingerprints import _pawn_issues, king_safety, material_score, pawn_structure_hash


def expected_score(wdl):
    if not wdl:
        return None
    if isinstance(wdl, dict):
        w, d, l = wdl['W'], wdl['D'], wdl['L']
    else:
        w, d, l = wdl
    total = w + d + l
    if total <= 0:
        return None
    return (w + 0.5 * d) / total


def perspective_expected(wdl, side_to_move, mover):
    value = expected_score(wdl)
    if value is None:
        return None
    return value if side_to_move == mover else 1.0 - value


def wdl_drop(before_wdl, after_wdl, mover, before_turn, after_turn):
    before = perspective_expected(before_wdl, before_turn, mover)
    after = perspective_expected(after_wdl, after_turn, mover)
    if before is None or after is None:
        return None, before, after
    return max(0.0, before - after), before, after


def refutation_metrics(stockfish_after, maia_after, tolerance=0.05):
    variants = stockfish_after.get('multipv', [])
    scored = []
    for variant in variants:
        value = expected_score(variant.get('wdl'))
        if value is not None:
            scored.append((value, variant))
    if not scored:
        return {
            'maia_refutation_prob': None,
            'winning_replies_count': 0,
            'best_expected': None,
            'qualifying_uci': [],
        }
    best_expected = max(value for value, _ in scored)
    qualifying = [variant for value, variant in scored if value >= best_expected - tolerance]
    qualifying_uci = set()
    for variant in qualifying:
        pv = variant.get('pv_uci') or []
        if pv:
            qualifying_uci.add(pv[0])
    bestmove = stockfish_after.get('bestmove')
    if bestmove:
        qualifying_uci.add(bestmove)
    policy = maia_after.get('policy') or {}
    probability = None
    if policy:
        probability = sum(float(policy.get(uci, 0.0)) for uci in qualifying_uci)
    return {
        'maia_refutation_prob': probability,
        'winning_replies_count': len(qualifying),
        'best_expected': best_expected,
        'qualifying_uci': sorted(qualifying_uci),
    }


def control_class(metrics, thresholds):
    probability = metrics.get('maia_refutation_prob')
    replies = metrics.get('winning_replies_count', 0)
    if (probability is not None and probability >= thresholds['maia_obvious_threshold']) or replies >= 2:
        return 'out_of_control'
    if replies == 1 and probability is not None and probability <= thresholds['trap_maia_max_prob']:
        return 'risky_trap'
    return 'unclear_mistake'


def candidate_class(drop, thresholds):
    if drop is None:
        return None
    if drop >= thresholds['wdl_drop_threshold']:
        return 'mistake'
    if drop >= thresholds['inaccuracy_threshold']:
        return 'inaccuracy'
    return None


def _material(board, color):
    return material_score(board, color)


def _pawn_hash(board):
    return pawn_structure_hash(board)


def classify_error(before, after, played_san, best_line=None):
    best_line = best_line or []
    tags = []
    before_white = _material(before, chess.WHITE)
    before_black = _material(before, chess.BLACK)
    after_white = _material(after, chess.WHITE)
    after_black = _material(after, chess.BLACK)
    played_move = None
    try:
        played_move = before.parse_san(played_san)
    except ValueError:
        pass
    is_capture = bool(played_move and before.is_capture(played_move))

    if is_capture and (after_white < before_white or after_black < before_black):
        tags.append({
            'tag': 'bledna_wymiana',
            'weight': 3,
            'evidence': 'Zagrany ruch oddaje materiał przeciwnikowi.',
        })
    elif is_capture:
        tags.append({
            'tag': 'zbyt_szybka_wymiana',
            'weight': 1,
            'evidence': 'Wymiana wykonana bez wyraźnej korzyści pozycyjnej.',
        })

    # The refutation PV starts after the played move, not before it.
    best_board = after.copy()
    best_material_lost = False
    mate_found = False
    for san in best_line[:4]:
        try:
            move = best_board.parse_san(san)
            best_board.push(move)
            mate_found = mate_found or best_board.is_checkmate()
        except ValueError:
            break
    if best_line:
        best_material_lost = (
            _material(best_board, chess.WHITE) < after_white
            or _material(best_board, chess.BLACK) < after_black
        )
    if mate_found or best_material_lost:
        tags.append({
            'tag': 'przeoczenie_taktyki',
            'weight': 4,
            'evidence': 'Linia refutacji prowadzi do matu lub utraty materiału w ciągu 4 półruchów.',
        })

    if best_line and not is_capture:
        before_mobility = before.legal_moves.count()
        after_mobility = after.legal_moves.count()
        if after_mobility > before_mobility:
            tags.append({
                'tag': 'oddanie_inicjatywy',
                'weight': 2,
                'evidence': 'Ruch zwiększa mobilność przeciwnika kosztem inicjatywy.',
            })

    if _pawn_hash(after) != _pawn_hash(before):
        before_issues = _pawn_issues(before, chess.WHITE) + _pawn_issues(before, chess.BLACK)
        after_issues = _pawn_issues(after, chess.WHITE) + _pawn_issues(after, chess.BLACK)
        if after_issues > before_issues:
            tags.append({
                'tag': 'pogorszenie_struktury',
                'weight': 2,
                'evidence': 'Struktura pionowa ma więcej podwójnych lub izolowanych pionów.',
            })

    for color in (chess.WHITE, chess.BLACK):
        if king_safety(after, color) < king_safety(before, color):
            tags.append({
                'tag': 'oslabienie_krola',
                'weight': 3,
                'evidence': f'Pogorszenie bezpieczeństwa króla: {"biały" if color else "czarny"}.',
            })
            break

    if not tags:
        tags.append({
            'tag': 'inny_blad_pozycyjny',
            'weight': 1,
            'evidence': 'Brak specyficznego wzorca — klasyfikacja pozycyjna fallback.',
        })
    return tags
