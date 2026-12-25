import json
import math
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Queue

import chess

from analysis.analyzer import AnalysisCancelled, _analyze_all, analyze_game
from analysis.engines import EngineSet


DEFAULTS = {
    'stockfish_path': 'engines/stockfish',
    'lc0_path': 'engines/lc0',
    'lc0_weights_path': 'engines/t1-256x10-distilled-swa-2432500.pb.gz',
    'lc0_backend': 'hip-fp16',
    'lc0_minibatch_size': 1,
    'multi_pv': 5,
    'stockfish_threads': 1,
    'stockfish_hash': 16,
    'maia2_model_type': 'rapid',
    'maia2_model_dir': 'models',
    'maia2_device': 'cpu',
    'maia_default_elo': 1500,
    'stockfish_nodes_quick': 300000,
    'stockfish_nodes_deep': 500000,
    'lc0_nodes_quick': 30000,
    'lc0_nodes_deep': 50000,
    'wdl_drop_threshold': 0.12,
    'inaccuracy_threshold': 0.06,
    'min_cp_loss': 30,
    'min_win_pct_drop': 0.025,
    'mistake_min_cp_loss': 160,
    'mistake_min_win_pct_drop': 0.08,
    'blunder_min_cp_loss': 120,
    'blunder_min_win_pct_drop': 0.07,
    'blunder_high_confidence_cp_loss': 180,
    'blunder_maia_refutation_min_prob': 0.15,
    'winning_position_cp_margin': 25,
    'winning_position_max_cp_loss': 120,
    'lc0_consensus_max_cp_loss': 60,
    'lc0_consensus_rank': 4,
    'lc0_consensus_min_prob': 0.05,
    'maia_obvious_threshold': 0.40,
    'trap_maia_max_prob': 0.15,
    'multipv_spread_tolerance': 0.05,
}

ENV_MAP = {
    'stockfish_path': 'STOCKFISH_PATH',
    'lc0_path': 'LC0_PATH',
    'lc0_weights_path': 'LC0_WEIGHTS_PATH',
    'lc0_backend': 'LC0_BACKEND',
    'lc0_minibatch_size': 'LC0_MINIBATCH_SIZE',
    'multi_pv': 'MULTI_PV',
    'stockfish_threads': 'STOCKFISH_THREADS',
    'stockfish_hash': 'STOCKFISH_HASH',
    'maia2_model_type': 'MAIA2_MODEL_TYPE',
    'maia2_model_dir': 'MAIA2_MODEL_DIR',
    'maia2_device': 'MAIA2_DEVICE',
    'maia_default_elo': 'MAIA_DEFAULT_ELO',
    'stockfish_nodes_quick': 'STOCKFISH_NODES_QUICK',
    'stockfish_nodes_deep': 'STOCKFISH_NODES_DEEP',
    'lc0_nodes_quick': 'LC0_NODES_QUICK',
    'lc0_nodes_deep': 'LC0_NODES_DEEP',
    'wdl_drop_threshold': 'WDL_DROP_THRESHOLD',
    'inaccuracy_threshold': 'INACCURACY_THRESHOLD',
    'min_cp_loss': 'MIN_CP_LOSS',
    'min_win_pct_drop': 'MIN_WIN_PCT_DROP',
    'mistake_min_cp_loss': 'MISTAKE_MIN_CP_LOSS',
    'mistake_min_win_pct_drop': 'MISTAKE_MIN_WIN_PCT_DROP',
    'blunder_min_cp_loss': 'BLUNDER_MIN_CP_LOSS',
    'blunder_min_win_pct_drop': 'BLUNDER_MIN_WIN_PCT_DROP',
    'blunder_high_confidence_cp_loss': 'BLUNDER_HIGH_CONFIDENCE_CP_LOSS',
    'blunder_maia_refutation_min_prob': 'BLUNDER_MAIA_REFUTATION_MIN_PROB',
    'winning_position_cp_margin': 'WINNING_POSITION_CP_MARGIN',
    'winning_position_max_cp_loss': 'WINNING_POSITION_MAX_CP_LOSS',
    'lc0_consensus_max_cp_loss': 'LC0_CONSENSUS_MAX_CP_LOSS',
    'lc0_consensus_rank': 'LC0_CONSENSUS_RANK',
    'lc0_consensus_min_prob': 'LC0_CONSENSUS_MIN_PROB',
    'maia_obvious_threshold': 'MAIA_OBVIOUS_THRESHOLD',
    'trap_maia_max_prob': 'TRAP_MAIA_MAX_PROB',
    'multipv_spread_tolerance': 'MULTIPV_SPREAD_TOLERANCE',
}


def load_config():
    config = dict(DEFAULTS)
    for key, env_name in ENV_MAP.items():
        value = os.getenv(env_name)
        if value is not None:
            config[key] = value
    for key in (
        'lc0_minibatch_size', 'multi_pv', 'stockfish_threads', 'stockfish_hash', 'maia_default_elo',
        'stockfish_nodes_quick', 'stockfish_nodes_deep',
        'lc0_nodes_quick', 'lc0_nodes_deep', 'lc0_consensus_rank',
    ):
        config[key] = int(config[key])
    for key in (
        'wdl_drop_threshold', 'inaccuracy_threshold', 'min_cp_loss', 'min_win_pct_drop',
        'mistake_min_cp_loss', 'mistake_min_win_pct_drop', 'blunder_min_cp_loss',
        'blunder_min_win_pct_drop', 'blunder_high_confidence_cp_loss',
        'blunder_maia_refutation_min_prob', 'winning_position_cp_margin',
        'winning_position_max_cp_loss', 'lc0_consensus_max_cp_loss',
        'lc0_consensus_min_prob', 'maia_obvious_threshold', 'trap_maia_max_prob',
        'multipv_spread_tolerance',
    ):
        config[key] = float(config[key])
    config['data_dir'] = os.getenv('DATA_DIR', './data')
    return config


def validate_payload(payload):
    if not isinstance(payload, dict):
        raise ValueError('ciało żądania musi być obiektem JSON')
    if 'game_id' not in payload:
        raise ValueError('wymagane jest game_id')
    if not payload.get('pgn') and not payload.get('start_fen'):
        raise ValueError('wymagany jest PGN albo start_fen')
    if payload.get('entry_type', 'game') not in ('game', 'position', 'partia', 'pozycja'):
        raise ValueError('nieprawidłowy entry_type')
    if payload.get('preset', 'quick') not in ('quick', 'deep'):
        raise ValueError('preset musi być quick albo deep')
    for key in ('white_elo', 'black_elo'):
        if payload.get(key) is not None and not 100 <= int(payload[key]) <= 3500:
            raise ValueError(f'{key} musi być w zakresie 100–3500')
    for section in ('thresholds', 'limits', 'engine_options'):
        if section in payload and not isinstance(payload[section], dict):
            raise ValueError(f'{section} musi być obiektem')
    probability_thresholds = {
        'wdl_drop_threshold', 'inaccuracy_threshold', 'min_win_pct_drop',
        'mistake_min_win_pct_drop', 'blunder_min_win_pct_drop',
        'blunder_maia_refutation_min_prob', 'maia_obvious_threshold',
        'trap_maia_max_prob', 'multipv_spread_tolerance', 'lc0_consensus_min_prob',
    }
    cp_thresholds = {
        'min_cp_loss', 'mistake_min_cp_loss', 'blunder_min_cp_loss',
        'blunder_high_confidence_cp_loss', 'winning_position_cp_margin',
        'winning_position_max_cp_loss', 'lc0_consensus_max_cp_loss',
    }
    for key, value in payload.get('thresholds', {}).items():
        if (
            isinstance(value, bool) or not isinstance(value, (int, float))
            or not math.isfinite(value)
        ):
            raise ValueError(f'nieprawidłowy próg: {key}')
        valid = (
            key in probability_thresholds and 0 <= value <= 1
            or key in cp_thresholds and 0 <= value <= 100000
            or key == 'lc0_consensus_rank' and 1 <= value <= 10
        )
        if not valid or key == 'lc0_consensus_rank' and int(value) != value:
            raise ValueError(f'nieprawidłowy próg: {key}')
    for key, value in payload.get('limits', {}).items():
        if (
            key not in ('stockfish', 'lc0') or isinstance(value, bool)
            or not isinstance(value, int) or not 1 <= value <= 10_000_000
        ):
            raise ValueError(f'nieprawidłowy limit: {key}')
    engine_option_ranges = {
        'multi_pv': (1, 10),
        'stockfish_threads': (1, 16),
        'stockfish_hash': (16, 1024),
    }
    for key, value in payload.get('engine_options', {}).items():
        if key not in engine_option_ranges:
            raise ValueError(f'nieprawidłowy parametr silnika: {key}')
        minimum, maximum = engine_option_ranges[key]
        if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
            raise ValueError(f'nieprawidłowy parametr silnika: {key}')
    return payload


def stamp():
    return datetime.now(timezone.utc).isoformat()


class JobStore:
    def __init__(self, path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(path, check_same_thread=False)
        self.connection.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        self.connection.execute(
            '''CREATE TABLE IF NOT EXISTS jobs (
                   job_id TEXT PRIMARY KEY,
                   status TEXT NOT NULL,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL,
                   current_ply INTEGER NOT NULL DEFAULT 0,
                   total_plies INTEGER NOT NULL DEFAULT 0,
                   stage TEXT NOT NULL DEFAULT 'queued',
                   result_json TEXT,
                   error TEXT,
                   cancel_requested INTEGER NOT NULL DEFAULT 0,
                   payload_json TEXT NOT NULL
               )'''
        )
        columns = {row['name'] for row in self.connection.execute('PRAGMA table_info(jobs)')}
        if 'payload_json' not in columns:
            self.connection.execute("ALTER TABLE jobs ADD COLUMN payload_json TEXT NOT NULL DEFAULT '{}'")
        self.connection.commit()

    def create(self, job_id, payload):
        with self.lock:
            self.connection.execute(
                'INSERT INTO jobs (job_id, status, created_at, updated_at, payload_json) VALUES (?, ?, ?, ?, ?)',
                (job_id, 'queued', stamp(), stamp(), json.dumps(payload, ensure_ascii=False)),
            )
            self.connection.commit()

    def get(self, job_id):
        with self.lock:
            row = self.connection.execute('SELECT * FROM jobs WHERE job_id = ?', (job_id,)).fetchone()
        if row is None:
            return None
        result = dict(row)
        if result.get('result_json'):
            result['result'] = json.loads(result['result_json'])
        if result.get('payload_json'):
            result['payload'] = json.loads(result['payload_json'])
        return result

    def update(self, job_id, **fields):
        allowed = {'status', 'current_ply', 'total_plies', 'stage', 'result_json', 'error', 'cancel_requested'}
        fields = {key: value for key, value in fields.items() if key in allowed}
        if not fields:
            return
        fields['updated_at'] = stamp()
        with self.lock:
            self.connection.execute(
                f"UPDATE jobs SET {', '.join(f'{key} = ?' for key in fields)} WHERE job_id = ?",
                (*fields.values(), job_id),
            )
            self.connection.commit()

    def recover(self):
        with self.lock:
            self.connection.execute("UPDATE jobs SET status = 'queued', stage = 'queued' WHERE status IN ('queued', 'running')")
            self.connection.commit()
            rows = self.connection.execute("SELECT job_id FROM jobs WHERE status = 'queued' ORDER BY created_at").fetchall()
        return [row['job_id'] for row in rows]

    def counts(self):
        with self.lock:
            rows = self.connection.execute('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status').fetchall()
        return {row['status']: row['n'] for row in rows}


class JobManager:
    def __init__(self, config):
        self.config = config
        self.store = JobStore(str(Path(config['data_dir']) / 'jobs.db'))
        self.engines = EngineSet(config)
        self.queue = Queue()
        self.started = False
        self.start_lock = threading.Lock()
        # Silniki UCI/Maia sa jednowatkowe: kolejka w tle i endpoint /analyze-position
        # musza czekac na siebie nawzajem, inaczej dwa watki pisałyby do tego samego procesu.
        self.engine_lock = threading.Lock()
        for job_id in self.store.recover():
            self.queue.put(job_id)
        self.worker = threading.Thread(target=self._work, daemon=True)
        self.worker.start()

    def submit(self, payload):
        validate_payload(payload)
        job_id = str(uuid.uuid4())
        self.store.create(job_id, payload)
        self.queue.put(job_id)
        return {'job_id': job_id, 'status': 'queued'}

    def get(self, job_id):
        job = self.store.get(job_id)
        if job is None:
            raise KeyError(job_id)
        return job

    def cancel(self, job_id):
        self.get(job_id)
        self.store.update(job_id, cancel_requested=1)
        return self.get(job_id)

    def _start_engines(self):
        if self.started:
            return
        with self.start_lock:
            if not self.started:
                self.engines.start()
                self.started = True

    def analyze_position(self, fen, payload):
        """Synchroniczna analiza jednej pozycji trzema silnikami (bez kolejki).

        Uzywane przez endpoint /analyze-position dla okna gry na zywo.
        """
        board = chess.Board(str(fen or '').strip())  # ValueError przy zlym FEN
        self._start_engines()
        preset = payload.get('preset') if payload.get('preset') in ('quick', 'deep') else 'quick'
        nodes = {
            'stockfish': int(payload.get('stockfish_nodes') or self.config.get(f'stockfish_nodes_{preset}', 300000 if preset == 'quick' else 500000)),
            'lc0': int(payload.get('lc0_nodes') or self.config.get(f'lc0_nodes_{preset}', 30000 if preset == 'quick' else 50000)),
        }
        multipv = int(payload.get('multi_pv') or self.config.get('multi_pv', 5))
        mover_elo = int(payload.get('mover_elo') or self.config.get('maia_default_elo', 1500))
        opponent_elo = int(payload.get('opponent_elo') or mover_elo)
        stockfish_options = {
            'Threads': int(self.config.get('stockfish_threads', 1)),
            'Hash': int(self.config.get('stockfish_hash', 16)),
        }
        with self.engine_lock:
            # _analyze_all przekazuje kazdemu silnikowi jego wlasny limit nodes (int),
            # dokladnie tak jak w zwyklych jobach — EngineSet.analyze przyjmowalby
            # jeden wspolny nodes i zepsul komende UCI "go nodes".
            result = _analyze_all(
                self.engines, board.fen(), nodes, mover_elo, opponent_elo, multipv, stockfish_options,
            )
        return {'fen': board.fen(), **result}

    def _work(self):
        while True:
            job_id = self.queue.get()
            job = self.store.get(job_id)
            if not job:
                continue
            if job['cancel_requested']:
                self.store.update(job_id, status='cancelled', stage='cancelled')
                continue
            try:
                self._start_engines()
                self.store.update(job_id, status='running', stage='loading')
                with self.engine_lock:
                    result = analyze_game(
                        self.engines,
                        self.config,
                        job['payload'],
                        progress=lambda progress: self.store.update(job_id, **progress),
                        cancelled=lambda: bool(self.store.get(job_id)['cancel_requested']),
                    )
                self.store.update(job_id, status='completed', stage='completed', result_json=json.dumps(result, ensure_ascii=False))
            except AnalysisCancelled:
                self.store.update(job_id, status='cancelled', stage='cancelled')
            except Exception as error:
                self.store.update(job_id, status='failed', stage='failed', error=str(error))

    def health(self):
        return {
            'service': 'chess-analysis',
            'engines': self.engines.health(),
            'queue': self.store.counts(),
        }

    def close(self):
        self.engines.close()


class ChessHandler(BaseHTTPRequestHandler):
    manager = None

    def _json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status, code, message):
        self._json(status, {'error': {'code': code, 'message': message}})

    def do_GET(self):
        if self.path == '/health':
            self._json(200, self.manager.health())
            return
        if self.path.startswith('/jobs/'):
            job_id = self.path.rsplit('/', 1)[-1]
            try:
                self._json(200, self.manager.get(job_id))
            except KeyError:
                self._error(404, 'job_not_found', 'nie znaleziono zadania')
            return
        self._error(404, 'not_found', 'nie znaleziono endpointu')

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length > 4_000_000:
                self._error(413, 'payload_too_large', 'żądanie jest za duże')
                return
            payload = json.loads(self.rfile.read(length) or b'{}')
            if self.path == '/analyze-position':
                if not payload.get('fen'):
                    raise ValueError('wymagany jest FEN')
                self._json(200, self.manager.analyze_position(payload['fen'], payload))
                return
            if self.path == '/jobs/analyze':
                self._json(202, self.manager.submit(payload))
                return
            if self.path.startswith('/jobs/') and self.path.endswith('/cancel'):
                job_id = self.path.split('/')[2]
                self._json(200, self.manager.cancel(job_id))
                return
            self._error(404, 'not_found', 'nie znaleziono endpointu')
        except (ValueError, json.JSONDecodeError) as error:
            self._error(400, 'validation_error', str(error))
        except KeyError:
            self._error(404, 'job_not_found', 'nie znaleziono zadania')
        except Exception as error:
            self._error(500, 'internal_error', str(error))

    def log_message(self, format, *args):
        print(f'[{self.client_address[0]}] {format % args}', flush=True)


def main():
    config = load_config()
    manager = JobManager(config)
    ChessHandler.manager = manager
    host = os.getenv('HOST', '127.0.0.1')
    port = int(os.getenv('PORT', '8113'))
    server = ThreadingHTTPServer((host, port), ChessHandler)
    server.daemon_threads = True
    print(f'chess-analysis listening on http://{host}:{port}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        manager.close()


if __name__ == '__main__':
    main()
