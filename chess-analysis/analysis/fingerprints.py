import hashlib

import chess


PIECE_VALUES = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 0,
}


def _hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


def pawn_structure(board, normalize_colors=False):
    if normalize_colors:
        board = board.mirror()
    pawns = []
    for color in (chess.WHITE, chess.BLACK):
        for square in board.pieces(chess.PAWN, color):
            pawns.append(f'{color}:{chess.square_file(square)}:{chess.square_rank(square)}')
    return sorted(pawns)


def pawn_structure_hash(board, normalize_colors=False):
    return _hash('|'.join(pawn_structure(board, normalize_colors)))


def material_signature(board):
    signature = {}
    for color in (chess.WHITE, chess.BLACK):
        signature[color] = {
            chess.piece_name(piece_type): len(board.pieces(piece_type, color))
            for piece_type in PIECE_VALUES
        }
    return signature


def material_score(board, color):
    return sum(
        PIECE_VALUES[piece.piece_type]
        for piece in board.piece_map().values()
        if piece.color == color
    )


def game_phase(board):
    non_pawn = sum(
        PIECE_VALUES[piece.piece_type]
        for piece in board.piece_map().values()
        if piece.piece_type != chess.PAWN
    )
    if board.fullmove_number <= 10:
        return 'opening'
    if non_pawn <= 13 or not board.pieces(chess.QUEEN, chess.WHITE) and not board.pieces(chess.QUEEN, chess.BLACK):
        return 'endgame'
    return 'middlegame'


def castling_zone(board):
    rights = ''
    if board.has_kingside_castling_rights(chess.WHITE):
        rights += 'K'
    if board.has_queenside_castling_rights(chess.WHITE):
        rights += 'Q'
    if board.has_kingside_castling_rights(chess.BLACK):
        rights += 'k'
    if board.has_queenside_castling_rights(chess.BLACK):
        rights += 'q'
    return rights or 'none'


def _pawn_issues(board, color):
    issues = 0
    pawns = list(board.pieces(chess.PAWN, color))
    files = [chess.square_file(square) for square in pawns]
    for file in set(files):
        if files.count(file) > 1:
            issues += files.count(file) - 1
        left = file - 1 if color == chess.WHITE else file + 1
        right = file + 1 if color == chess.WHITE else file - 1
        if 0 <= left <= 7 and not any(chess.square_file(square) == left for square in pawns):
            issues += 1
        if 0 <= right <= 7 and not any(chess.square_file(square) == right for square in pawns):
            issues += 1
    return issues


def king_safety(board, color):
    king = board.king(color)
    if king is None:
        return -100
    score = 0
    if board.is_check():
        score -= 4
    if board.has_kingside_castling_rights(color) or board.has_queenside_castling_rights(color):
        score += 2
    file = chess.square_file(king)
    rank = chess.square_rank(king)
    for delta_file in (-1, 0, 1):
        for delta_rank in (-1, 1):
            target_file = file + delta_file
            target_rank = rank + delta_rank if color == chess.WHITE else rank - delta_rank
            if 0 <= target_file <= 7 and 0 <= target_rank <= 7:
                piece = board.piece_at(chess.square(target_file, target_rank))
                if piece and piece.color == color and piece.piece_type == chess.PAWN:
                    score += 1
    return score


def feature_vector(board):
    open_files = 0
    for file in range(8):
        if not any(
            chess.square_file(square) == file and piece.piece_type == chess.PAWN
            for square, piece in board.piece_map().items()
        ):
            open_files += 1
    return {
        'tension': sum(
            1 for square in list(board.pieces(chess.PAWN, chess.WHITE)) + list(board.pieces(chess.PAWN, chess.BLACK))
            if chess.square_rank(square) not in (1, 6)
        ),
        'mobility': board.legal_moves.count(),
        'open_files': open_files,
        'king_safety_white': king_safety(board, chess.WHITE),
        'king_safety_black': king_safety(board, chess.BLACK),
        'weak_pawns_white': _pawn_issues(board, chess.WHITE),
        'weak_pawns_black': _pawn_issues(board, chess.BLACK),
    }


def fingerprint(board):
    return {
        'pawn_structure_hash_raw': pawn_structure_hash(board),
        'pawn_structure_hash_normalized': pawn_structure_hash(board, normalize_colors=True),
        'material_signature': material_signature(board),
        'game_phase': game_phase(board),
        'castling_zone': castling_zone(board),
        'feature_vector': feature_vector(board),
    }
