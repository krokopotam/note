import math

import chess

from .fingerprints import _pawn_issues, king_safety, material_score, pawn_structure_hash


CP_SCALE = 400.0
MATE_CP = 30000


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


def cp_to_win_pct(cp):
    if cp is None:
        return None
    cp = max(-MATE_CP, min(MATE_CP, float(cp)))
    if cp >= MATE_CP:
        return 1.0
    if cp <= -MATE_CP:
        return 0.0
    return 1.0 / (1.0 + math.exp(-cp / CP_SCALE))


def win_pct_to_cp(value):
    if value is None:
        return None
    value = float(value)
    if value <= 0:
        return -MATE_CP
    if value >= 1:
        return MATE_CP
    value = max(0.000001, min(0.999999, value))
    return CP_SCALE * math.log(value / (1.0 - value))


def variant_cp(variant):
    if not variant:
        return None
    score = variant.get('score_cp')
    if isinstance(score, (int, float)) and math.isfinite(score):
        return float(score)
    mate = variant.get('mate')
    if isinstance(mate, (int, float)) and math.isfinite(mate):
        return MATE_CP if mate > 0 else -MATE_CP
    return None


def variant_win_pct(variant):
    cp = variant_cp(variant)
    if cp is not None:
        return cp_to_win_pct(cp), cp, 'cp'
    raw = expected_score(variant.get('wdl')) if variant else None
    if raw is not None:
        return raw, win_pct_to_cp(raw), 'wdl'
    return None, None, None


def best_variant(engine_result):
    variants = (engine_result or {}).get('multipv') or []
    if not variants:
        result = engine_result or {}
        return {
            'wdl': result.get('wdl'),
            'score_cp': result.get('score_cp'),
            'mate': result.get('mate'),
            'pv_uci': result.get('pv_uci') or [],
            'pv_san': result.get('pv_san') or [],
            'terminal': result.get('terminal', False),
            'termination': result.get('termination'),
        }
    def score(variant):
        value = variant_win_pct(variant)[0]
        return value if value is not None else -1

    return max(variants, key=score)


def evaluation_for_mover(variant, side_to_move, mover):
    win_pct, cp, source = variant_win_pct(variant)
    if cp is None:
        return {'cp': None, 'win_pct': None, 'raw_wdl': None, 'source': None}
    mover_color = chess.WHITE if mover in (chess.WHITE, 'white') else chess.BLACK
    turn_color = chess.WHITE if side_to_move in (chess.WHITE, 'white') else chess.BLACK
    if turn_color != mover_color:
        cp = -cp
        win_pct = cp_to_win_pct(cp)
    return {
        'cp': cp,
        'win_pct': win_pct,
        'raw_wdl': expected_score(variant.get('wdl')) if variant else None,
        'source': source,
    }


def white_evaluation(engine_result, side_to_move):
    evaluation = evaluation_for_mover(best_variant(engine_result), side_to_move, 'white')
    return evaluation['win_pct']


def policy_rank(policy, uci):
    if not policy or not uci:
        return None, None
    ranked = sorted(policy.items(), key=lambda item: (-float(item[1]), item[0]))
    rank = next((index + 1 for index, (move, _) in enumerate(ranked) if move == uci), None)
    return rank, float(policy.get(uci, 0.0)) if uci in policy else None


def played_policy_metrics(before, played_uci):
    lc0_rank, lc0_prob = policy_rank((before.get('lc0') or {}).get('policy'), played_uci)
    _, maia_prob = policy_rank((before.get('maia') or {}).get('policy'), played_uci)
    return {
        'lc0_policy_rank': lc0_rank,
        'lc0_played_prob': lc0_prob,
        'maia_played_prob': maia_prob,
    }


def refutation_metrics(stockfish_after, maia_after, tolerance=0.05):
    variants = (stockfish_after or {}).get('multipv') or []
    if not variants and (stockfish_after or {}).get('terminal'):
        return {
            'maia_refutation_prob': None,
            'winning_replies_count': 0,
            'best_expected': expected_score((stockfish_after or {}).get('wdl')),
            'qualifying_uci': [],
        }
    if not variants:
        variant = best_variant(stockfish_after)
        variants = [variant] if variant_win_pct(variant)[0] is not None else []
    scored = []
    for variant in variants:
        value = variant_win_pct(variant)[0]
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
    bestmove = (stockfish_after or {}).get('bestmove')
    if bestmove and bestmove != '(none)':
        qualifying_uci.add(bestmove)
    policy = (maia_after or {}).get('policy') or {}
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
    obvious = thresholds.get('maia_obvious_threshold', 0.40)
    trap = thresholds.get('trap_maia_max_prob', 0.15)
    if (probability is not None and probability >= obvious) or replies >= 2:
        return 'out_of_control'
    if replies == 1 and probability is not None and probability <= trap:
        return 'risky_trap'
    return 'unclear_mistake'


def candidate_class(drop, thresholds):
    if drop is None:
        return None
    if drop >= thresholds.get('wdl_drop_threshold', 0.12):
        return 'mistake'
    if drop >= thresholds.get('inaccuracy_threshold', 0.06):
        return 'inaccuracy'
    return None


def classify_candidate(
    win_pct_drop,
    cp_loss,
    thresholds,
    *,
    direct=False,
    lc0_rank=None,
    lc0_prob=None,
    metrics=None,
    mate_against_mover=False,
    after_cp=None,
):
    if mate_against_mover:
        return 'blunder'
    if win_pct_drop is None or cp_loss is None:
        return 'ok'
    if (
        not direct
        and after_cp is not None
        and after_cp >= thresholds.get('winning_position_cp_margin', 25)
        and cp_loss < thresholds.get('winning_position_max_cp_loss', 120)
    ):
        return 'ok'

    metrics = metrics or {}
    refutation_prob = metrics.get('maia_refutation_prob')
    level = 'ok'
    if (
        cp_loss >= thresholds.get('blunder_min_cp_loss', 120)
        and win_pct_drop >= thresholds.get('blunder_min_win_pct_drop', 0.07)
        and (
            cp_loss >= thresholds.get('blunder_high_confidence_cp_loss', 180)
            or (
                refutation_prob is not None
                and refutation_prob >= thresholds.get('blunder_maia_refutation_min_prob', 0.15)
            )
        )
    ):
        level = 'blunder'
    elif (
        cp_loss >= thresholds.get('mistake_min_cp_loss', 160)
        and win_pct_drop >= thresholds.get('mistake_min_win_pct_drop', 0.08)
    ):
        level = 'mistake'
    elif (
        cp_loss >= thresholds.get('min_cp_loss', 30)
        and win_pct_drop >= thresholds.get('min_win_pct_drop', 0.025)
    ):
        level = 'inaccuracy'

    consensus = (
        lc0_rank is not None
        and lc0_rank <= thresholds.get('lc0_consensus_rank', 4)
        and lc0_prob is not None
        and lc0_prob >= thresholds.get('lc0_consensus_min_prob', 0.05)
        and cp_loss <= thresholds.get('lc0_consensus_max_cp_loss', 60)
    )
    if consensus:
        if level == 'inaccuracy':
            level = 'ok'
        elif level == 'mistake':
            level = 'inaccuracy'
        elif level == 'blunder':
            level = 'mistake'
    return level


def _material(board, color):
    return material_score(board, color)


def _pawn_hash(board):
    return pawn_structure_hash(board)


def _legal_moves_for_color(board, color):
    copy = board.copy()
    copy.turn = color
    return copy.legal_moves.count()


def classify_error(before, after, played_san, best_line=None):
    best_line = best_line or []
    tags = []
    mover = before.turn
    opponent = not mover
    played_move = None
    try:
        played_move = before.parse_san(played_san)
    except ValueError:
        pass
    is_capture = bool(played_move and before.is_capture(played_move))

    mover_after = _material(after, mover)
    opponent_after = _material(after, opponent)
    best_board = after.copy()
    mate_against_mover = False
    material_lost = False
    opponent_material_gained = False
    for san in best_line[:8]:
        try:
            move = best_board.parse_san(san)
            best_board.push(move)
            mate_against_mover = mate_against_mover or (
                best_board.is_checkmate() and best_board.turn == mover
            )
            material_lost = material_lost or _material(best_board, mover) < mover_after
            opponent_material_gained = opponent_material_gained or (
                _material(best_board, opponent) > opponent_after
            )
        except ValueError:
            break

    opponent_mobility_before = _legal_moves_for_color(before, opponent)
    opponent_mobility_after = _legal_moves_for_color(after, opponent)
    if is_capture and (material_lost or opponent_material_gained):
        tags.append({
            'tag': 'bledna_wymiana',
            'weight': 3,
            'evidence': 'Refutacja pokazuje oddanie materiału przez zagraną wymianę.',
        })
    elif is_capture and not material_lost and not opponent_material_gained and opponent_mobility_after > opponent_mobility_before:
        tags.append({
            'tag': 'zbyt_szybka_wymiana',
            'weight': 1,
            'evidence': 'Wymiana daje przeciwnikowi inicjatywę bez wyraźnej korzyści materiałowej.',
        })

    if mate_against_mover or material_lost:
        tags.append({
            'tag': 'przeoczenie_taktyki',
            'weight': 4,
            'evidence': 'Linia refutacji prowadzi do matu lub utraty materiału przez gracza w ciągu 8 półruchów.',
        })

    if opponent_mobility_after > opponent_mobility_before:
        tags.append({
            'tag': 'oddanie_inicjatywy',
            'weight': 2,
            'evidence': 'Ruch zwiększa mobilność przeciwnika kosztem inicjatywy.',
        })

    if _pawn_hash(after) != _pawn_hash(before):
        before_issues = _pawn_issues(before, mover)
        after_issues = _pawn_issues(after, mover)
        if after_issues > before_issues:
            tags.append({
                'tag': 'pogorszenie_struktury',
                'weight': 2,
                'evidence': 'Struktura pionowa gracza ma więcej słabych pionów.',
            })

    if king_safety(after, mover) < king_safety(before, mover):
        tags.append({
            'tag': 'oslabienie_krola',
            'weight': 3,
            'evidence': 'Pogorszenie bezpieczeństwa własnego króla.',
        })

    if not tags:
        tags.append({
            'tag': 'inny_blad_pozycyjny',
            'weight': 1,
            'evidence': 'Brak specyficznego wzorca — klasyfikacja pozycyjna fallback.',
        })
    tags.sort(key=lambda item: item['weight'], reverse=True)
    return tags
