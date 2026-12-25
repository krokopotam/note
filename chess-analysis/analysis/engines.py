import json
import math
import os
import re
import select
import subprocess
import time
from pathlib import Path

import chess


class EngineError(RuntimeError):
    pass


def _normalized_option(name):
    return name.lower().replace('_', '').replace('-', '')


class UciEngine:
    def __init__(self, name, command, options=None, env=None):
        self.name = name
        self.command = list(command)
        self.options = options or {}
        self.env = env
        self.process = None
        self._stdout_buffer = b''
        self.version = 'unknown'
        self.supported_options = {}

    def start(self):
        if self.process:
            return
        self.process = subprocess.Popen(
            self.command,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=False,
            bufsize=0,
            env=self.env,
        )
        self._stdout_buffer = b''
        self._send('uci')
        lines = self._read_until('uciok', 20)
        for line in lines:
            if line.startswith('id name '):
                self.version = line[8:].strip()
            if line.startswith('option name '):
                option_text = line[len('option name '):]
                option_name = option_text.split(' type ', 1)[0].strip()
                if option_name:
                    self.supported_options[_normalized_option(option_name)] = option_name
        for name, value in self.options.items():
            actual = self.supported_options.get(_normalized_option(name))
            if actual:
                self._send(f'setoption name {actual} value {value}')
        self._send('isready')
        self._read_until('readyok', 20)

    def _send(self, line):
        if not self.process or self.process.poll() is not None:
            raise EngineError(f'{self.name} nie działa')
        self.process.stdin.write((line + '\n').encode('utf-8'))
        self.process.stdin.flush()

    def _readline(self, timeout):
        if not self.process:
            raise EngineError(f'{self.name} nie jest uruchomiony')
        while True:
            if b'\n' in self._stdout_buffer:
                raw, self._stdout_buffer = self._stdout_buffer.split(b'\n', 1)
                return raw.decode('utf-8', errors='replace').strip()
            ready, _, _ = select.select([self.process.stdout], [], [], max(0, timeout))
            if not ready:
                return None
            chunk = os.read(self.process.stdout.fileno(), 4096)
            if not chunk:
                raise EngineError(f'{self.name} zamknął strumień (kod {self.process.poll()})')
            self._stdout_buffer += chunk

    def _read_until(self, marker, timeout):
        deadline = time.monotonic() + timeout
        lines = []
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise EngineError(f'{self.name}: przekroczono czas oczekiwania na {marker}')
            line = self._readline(remaining)
            if line is None:
                continue
            lines.append(line)
            if marker in line:
                return lines

    def _option(self, name, value):
        actual = self.supported_options.get(_normalized_option(name))
        if actual:
            self._send(f'setoption name {actual} value {value}')

    @staticmethod
    def _policy_from_line(line):
        policy = {}
        verbose = re.match(
            r'info\s+string\s+([a-h][1-8][a-h][1-8][qrbn]?)\s+.*?\(P:\s*([0-9.]+)\s*%\)',
            line,
            re.IGNORECASE,
        )
        if verbose:
            return {verbose.group(1): float(verbose.group(2)) / 100.0}
        lowered = line.lower()
        if not any(word in lowered for word in ('policy', 'prob', 'move=')):
            return policy
        for match in re.finditer(
            r'([a-h][1-8][a-h][1-8][qrbn]?)\s*[:=]\s*(0?\.\d+|1(?:\.0+)?)',
            line,
        ):
            policy[match.group(1)] = float(match.group(2))
        for match in re.finditer(
            r'move=([a-h][1-8][a-h][1-8][qrbn]?)\s+prob=([0-9.]+)',
            line,
        ):
            policy[match.group(1)] = float(match.group(2))
        if 'policy=' in line:
            raw = line.split('policy=', 1)[1].strip()
            try:
                data = json.loads(raw)
                if isinstance(data, dict):
                    policy.update({str(k): float(v) for k, v in data.items()})
                elif isinstance(data, list):
                    for item in data:
                        if isinstance(item, dict) and 'uci' in item:
                            policy[item['uci']] = float(item.get('prob', item.get('probability', 0)))
            except (ValueError, TypeError, json.JSONDecodeError):
                pass
        return policy

    @staticmethod
    def _san_pv(fen, moves):
        board = chess.Board(fen)
        san = []
        for uci in moves:
            try:
                move = board.parse_uci(uci)
                san.append(board.san(move))
                board.push(move)
            except (ValueError, AssertionError):
                san.append(uci)
                break
        return san

    @staticmethod
    def _fallback_wdl(score_cp):
        if score_cp is None:
            return None
        expected = 1.0 / (1.0 + math.exp(-score_cp / 400.0))
        draw = 0.2
        win = max(0.0, min(0.8, expected * 0.8))
        loss = max(0.0, 1.0 - draw - win)
        return [round(win * 1000), round(draw * 1000), round(loss * 1000)]

    def analyze(self, fen, nodes, multipv=3, options=None):
        board = chess.Board(fen)
        if board.is_game_over():
            wdl = [0, 0, 1000] if board.is_checkmate() else [0, 1000, 0]
            return {
                'engine': self.name,
                'version': self.version,
                'nodes': nodes,
                'bestmove': '(none)',
                'multipv': [],
                'policy': {},
                'policy_available': False,
                'wdl_fallback': False,
                'terminal': True,
                'termination': board.result(),
                'score_cp': -30000 if board.is_checkmate() else 0,
                'mate': 0 if board.is_checkmate() else None,
                'wdl': wdl,
            }
        self.start()
        for name, value in (options or {}).items():
            self._option(name, value)
        self._option('MultiPV', multipv)
        self._send(f'position fen {fen}')
        self._send(f'go nodes {nodes}')
        deadline = time.monotonic() + 180
        variants = {}
        policy = {}
        bestmove = None
        while time.monotonic() < deadline:
            line = self._readline(max(0, deadline - time.monotonic()))
            if line is None:
                continue
            if line.startswith('bestmove'):
                bestmove = line.split()[1] if len(line.split()) > 1 else None
                break
            if not line.startswith('info'):
                continue
            policy.update(self._policy_from_line(line))
            if ' string ' in line:
                continue
            parts = line.split()
            current = {'multipv': 1}
            for index, part in enumerate(parts):
                if part == 'multipv' and index + 1 < len(parts):
                    current['multipv'] = int(parts[index + 1])
                elif part == 'score' and index + 2 < len(parts):
                    if parts[index + 1] == 'cp':
                        current['score_cp'] = int(parts[index + 2])
                    elif parts[index + 1] == 'mate':
                        current['mate'] = int(parts[index + 2])
                elif part == 'wdl' and index + 3 < len(parts):
                    current['wdl'] = [int(parts[index + 1]), int(parts[index + 2]), int(parts[index + 3])]
                    current['wdl_source'] = 'uci_showwdl'
                elif part == 'pv':
                    current['pv_uci'] = parts[index + 1:]
                    current['pv_san'] = self._san_pv(fen, current['pv_uci'])
                    break
            if current.get('pv_uci'):
                variants[current['multipv']] = current
        if bestmove is None:
            raise EngineError(f'{self.name}: brak bestmove')
        ordered = [variants[key] for key in sorted(variants)]
        fallback = False
        for variant in ordered:
            if 'wdl' not in variant:
                variant['wdl'] = self._fallback_wdl(variant.get('score_cp'))
                variant['wdl_source'] = 'cp_logistic_400'
                fallback = True
        return {
            'engine': self.name,
            'version': self.version,
            'nodes': nodes,
            'bestmove': bestmove,
            'multipv': ordered,
            'policy': policy,
            'policy_available': bool(policy),
            'wdl_fallback': fallback,
        }

    def close(self):
        if not self.process:
            return
        try:
            self._send('quit')
        except EngineError:
            pass
        try:
            self.process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.process = None
        self._stdout_buffer = b''


class StockfishEngine(UciEngine):
    def __init__(self, path, multipv=3, threads=1, hash_mb=16):
        super().__init__('Stockfish', [path], {
            'MultiPV': multipv,
            'UCI_ShowWDL': 'true',
            'Threads': threads,
            'Hash': hash_mb,
        })


class Lc0Engine(UciEngine):
    def __init__(self, path, weights, backend, minibatch_size=1, multipv=3):
        command = [path, f'--weights={weights}', f'--backend={backend}', f'--minibatch-size={minibatch_size}']
        super().__init__('Lc0', command, {
            'MultiPV': multipv,
            'VerboseMoveStats': 'true',
            'UCI_ShowWDL': 'true',
        })


class Maia2Engine:
    def __init__(self, model_type='rapid', model_dir='./models', device='cpu'):
        self.model_type = model_type
        self.model_dir = model_dir
        self.device = device
        self.model = None
        self.prepared = None
        self.version = 'maia2-0.11.0'

    def ready(self):
        if self.model is not None:
            return
        try:
            from maia2 import inference, model
        except ImportError as error:
            raise EngineError(f'Maia-2 nie jest zainstalowana: {error}') from error
        self.model = model.from_pretrained(type=self.model_type, device=self.device, save_root=self.model_dir)
        self.prepared = inference.prepare()

    def predict(self, fen, mover_elo, opponent_elo=None):
        board = chess.Board(fen)
        if board.is_game_over():
            if board.is_checkmate():
                white_score = 0.0 if board.turn == chess.WHITE else 1.0
                wdl = [0, 0, 1000]
            else:
                white_score = 0.5
                wdl = [0, 1000, 0]
            return {
                'engine': 'Maia-2',
                'version': self.version,
                'model': self.model_type,
                'policy': {},
                'white_expected_score': white_score,
                'terminal': True,
                'wdl': wdl,
            }
        self.ready()
        from maia2 import inference
        probabilities, white_score = inference.inference_each(
            self.model,
            self.prepared,
            fen,
            int(mover_elo),
            int(opponent_elo or mover_elo),
        )
        legal = {move.uci() for move in board.legal_moves}
        policy = {uci: float(prob) for uci, prob in probabilities.items() if uci in legal}
        if not policy:
            raise EngineError('Maia-2 nie zwróciła legalnych ruchów')
        total = sum(policy.values())
        if total <= 0:
            raise EngineError('Maia-2 zwróciła zerowy rozkład policy')
        policy = {uci: prob / total for uci, prob in policy.items()}
        return {
            'engine': 'Maia-2',
            'version': self.version,
            'model': self.model_type,
            'policy': policy,
            'white_expected_score': white_score,
        }

    def close(self):
        self.model = None
        self.prepared = None


class EngineSet:
    def __init__(self, config):
        self.config = config
        self.stockfish = StockfishEngine(
            config['stockfish_path'],
            config.get('multi_pv', 3),
            config.get('stockfish_threads', 1),
            config.get('stockfish_hash', 16),
        )
        self.lc0 = Lc0Engine(
            config['lc0_path'],
            config['lc0_weights_path'],
            config.get('lc0_backend', 'hip-fp16'),
            config.get('lc0_minibatch_size', 1),
            config.get('multi_pv', 3),
        )
        self.maia = Maia2Engine(
            config.get('maia2_model_type', 'rapid'),
            config.get('maia2_model_dir', './models'),
            config.get('maia2_device', 'cpu'),
        )

    def start(self):
        self.stockfish.start()
        self.lc0.start()
        self.maia.ready()

    def health(self):
        result = {}
        for name, engine in [('stockfish', self.stockfish), ('lc0', self.lc0)]:
            path = Path(engine.command[0])
            result[name] = {
                'available': path.is_file() and os.access(path, os.X_OK),
                'path': str(path),
                'version': engine.version,
            }
        model_file = Path(self.maia.model_dir) / f'{self.maia.model_type}_model.pt'
        result['maia'] = {
            'available': model_file.is_file(),
            'path': str(model_file),
            'version': self.maia.version,
            'model': self.maia.model_type,
        }
        return result

    def analyze(self, fen, nodes, mover_elo, opponent_elo=None, multipv=None, stockfish_options=None):
        if multipv is None:
            multipv = self.config.get('multi_pv', 3)
        return {
            'stockfish': self.stockfish.analyze(fen, nodes, multipv, options=stockfish_options),
            'lc0': self.lc0.analyze(fen, nodes, multipv),
            'maia': self.maia.predict(fen, mover_elo, opponent_elo),
        }

    def close(self):
        self.stockfish.close()
        self.lc0.close()
        self.maia.close()
