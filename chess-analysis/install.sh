#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENGINES="$ROOT/engines"
MODELS="$ROOT/models"
BUILD_VENV="$ROOT/.build-venv"
VENV="$ROOT/.venv"
STOCKFISH_URL="https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-linux-x86-64-universal.tar.gz"
LC0_REPO="https://github.com/LeelaChessZero/lc0.git"
LC0_REF="6c75accfbb83da45af4706730f5d1fd26ea4f57c"
T1_WEIGHT="https://storage.lczero.org/files/networks-contrib/t1-256x10-distilled-swa-2432500.pb.gz"
BT3_WEIGHT="https://storage.lczero.org/files/networks-contrib/BT3-768x15x24h-swa-2790000.pb.gz"

log() { printf '\n== %s\n' "$*"; }
die() { printf 'BŁĄD: %s\n' "$*" >&2; exit 1; }

mkdir -p "$ENGINES" "$MODELS" "$ROOT/data"

log "Diagnostyka środowiska"
printf 'OS: %s\n' "$(uname -srm)"
printf 'CPU: %s rdzeni\n' "$(nproc)"
printf 'Flagi CPU: %s\n' "$(grep -m1 '^flags' /proc/cpuinfo | grep -oE 'avx2|avx512f' | sort -u | tr '\n' ' ')"
printf 'RAM: %s\n' "$(free -h | awk '/Mem:/ {print $7 " dostępne"}')"
GPU="none"
BACKEND="cpu"
GFX=""
VRAM_BYTES=0
if command -v nvidia-smi >/dev/null 2>&1; then
  GPU="nvidia"
  BACKEND="cuda-fp16"
  nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv,noheader || true
elif command -v rocm-smi >/dev/null 2>&1; then
  GPU="amd"
  BACKEND="hip-fp16"
  rocm-smi --showproductname 2>/dev/null | head -8 || true
  rocm-smi --showmeminfo vram 2>/dev/null | head -12 || true
  VRAM_BYTES="$(rocm-smi --showmeminfo vram 2>/dev/null | awk '/VRAM Total Memory/ && !found {value=$NF; found=1} END {if (found) print value}')"
  GFX="$(rocminfo 2>/dev/null | awk '/Name:[[:space:]]+gfx/ && !found {value=$2; found=1} END {if (found) print value}')"
fi
printf 'GPU: %s, backend: %s, VRAM bytes: %s\n' "$GPU" "$BACKEND" "$VRAM_BYTES"
if [ "$GPU" = "none" ] && [ "${ALLOW_CPU_FALLBACK:-0}" != "1" ]; then
  die "nie wykryto GPU. Ustaw ALLOW_CPU_FALLBACK=1 tylko świadomie, aby użyć małej sieci CPU."
fi
if [ "$GPU" = "amd" ] && ! command -v hipcc >/dev/null 2>&1; then
  die "ROCm jest wykryty, ale brakuje hipcc — nie używam OpenCL."
fi

log "Stockfish"
if [ ! -x "$ENGINES/stockfish" ]; then
  tmp="$(mktemp -d)"
  curl -fL --retry 3 -o "$tmp/stockfish.tar.gz" "$STOCKFISH_URL"
  tar -xzf "$tmp/stockfish.tar.gz" -C "$tmp"
  binary="$(find "$tmp" -type f -name stockfish-linux-x86-64-universal -perm -u+x | head -1)"
  if [ -z "$binary" ]; then
    binary="$(find "$tmp" -type f -name stockfish -perm -u+x | head -1)"
  fi
  [ -n "$binary" ] || die "archiwum Stockfisha nie zawiera binarium"
  install -m 755 "$binary" "$ENGINES/stockfish"
  rm -rf "$tmp"
fi
"$ENGINES/stockfish" --help 2>&1 | head -3

log "Lc0 i waga sieci"
WEIGHT_URL="$T1_WEIGHT"
WEIGHT_NAME="t1-256x10-distilled-swa-2432500.pb.gz"
if [ "$GPU" != "amd" ] && [ "$VRAM_BYTES" -gt 4294967296 ]; then
  WEIGHT_URL="$BT3_WEIGHT"
  WEIGHT_NAME="BT3-768x15x24h-swa-2790000.pb.gz"
fi
if [ ! -s "$ENGINES/$WEIGHT_NAME" ]; then
  curl -fL --retry 3 -o "$ENGINES/$WEIGHT_NAME" "$WEIGHT_URL"
fi
gzip -t "$ENGINES/$WEIGHT_NAME"
if [ ! -x "$ENGINES/lc0" ]; then
  SRC="$ROOT/.lc0-src"
  if [ ! -d "$SRC/.git" ]; then
    rm -rf "$SRC"
    git init -q "$SRC"
    git -C "$SRC" remote add origin "$LC0_REPO"
    git -C "$SRC" fetch -q --depth 1 origin "$LC0_REF"
    git -C "$SRC" checkout -q --detach FETCH_HEAD
  fi
  if [ ! -x "$BUILD_VENV/bin/meson" ]; then
    python3 -m venv "$BUILD_VENV"
    "$BUILD_VENV/bin/pip" install --upgrade pip
    "$BUILD_VENV/bin/pip" install meson ninja
  fi
  cd "$SRC"
  if [ "$GPU" = "amd" ]; then
    [ -n "$GFX" ] || die "nie udało się odczytać architektury GPU (amd_gfx)"
    args=(-Dhip=true "-Damd_gfx=$GFX" -Dplain_cuda=false -Dcudnn=false -Dcutlass=false -Dnvcc=false -Dblas=true -Db_lto=false -Dhip_libdirs=/opt/rocm/lib -Dhip_include=/opt/rocm/include)
    build_dir="build-hip-clang"
    export CC=/opt/rocm/llvm/bin/clang
    export CXX=/opt/rocm/llvm/bin/clang++
  else
    args=(-Dblas=true)
    build_dir="build-cpu"
  fi
  if [ -f "$build_dir/build.ninja" ]; then
    "$BUILD_VENV/bin/meson" setup --reconfigure "$build_dir" "${args[@]}"
  else
    "$BUILD_VENV/bin/meson" setup "$build_dir" "${args[@]}"
  fi
  "$BUILD_VENV/bin/ninja" -C "$build_dir"
  install -m 755 "$build_dir/lc0" "$ENGINES/lc0"
fi
"$ENGINES/lc0" --version 2>&1 | head -5 || true

log "Maia-2 i wagi"
if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV"
fi
"$VENV/bin/pip" install --upgrade pip
"$VENV/bin/pip" install --index-url https://download.pytorch.org/whl/cpu torch==2.8.0
"$VENV/bin/pip" install -r "$ROOT/requirements.txt"
if [ ! -s "$MODELS/rapid_model.pt" ]; then
  "$VENV/bin/python" -c "from maia2 import model; model.from_pretrained(type='rapid', device='cpu', save_root='$MODELS')"
fi

log "Konfiguracja"
if [ ! -f "$ROOT/config.env" ]; then
  cp "$ROOT/config.example.env" "$ROOT/config.env"
  sed -i "s|^LC0_BACKEND=.*|LC0_BACKEND=$BACKEND|; s|t1-256x10-distilled-swa-2432500.pb.gz|$WEIGHT_NAME|" "$ROOT/config.env"
fi
if [ ! -f "$ROOT/config.host.env" ]; then
  cat > "$ROOT/config.host.env" <<EOF
HOST=127.0.0.1
PORT=8113
DATA_DIR=$ROOT/data
STOCKFISH_PATH=$ENGINES/stockfish
LC0_PATH=$ENGINES/lc0
LC0_WEIGHTS_PATH=$ENGINES/$WEIGHT_NAME
LC0_BACKEND=$BACKEND
LC0_MINIBATCH_SIZE=1
STOCKFISH_THREADS=1
STOCKFISH_HASH=16
MAIA2_MODEL_TYPE=rapid
MAIA2_MODEL_DIR=$MODELS
MAIA2_DEVICE=cpu
MULTI_PV=5
STOCKFISH_NODES_QUICK=300000
STOCKFISH_NODES_DEEP=500000
LC0_NODES_QUICK=30000
LC0_NODES_DEEP=50000
MAIA_DEFAULT_ELO=1500
WDL_DROP_THRESHOLD=0.12
INACCURACY_THRESHOLD=0.06
MIN_CP_LOSS=30
MIN_WIN_PCT_DROP=0.025
MISTAKE_MIN_CP_LOSS=160
MISTAKE_MIN_WIN_PCT_DROP=0.08
BLUNDER_MIN_CP_LOSS=120
BLUNDER_MIN_WIN_PCT_DROP=0.07
BLUNDER_HIGH_CONFIDENCE_CP_LOSS=180
BLUNDER_MAIA_REFUTATION_MIN_PROB=0.15
WINNING_POSITION_CP_MARGIN=25
WINNING_POSITION_MAX_CP_LOSS=120
LC0_CONSENSUS_MAX_CP_LOSS=60
LC0_CONSENSUS_RANK=4
LC0_CONSENSUS_MIN_PROB=0.05
MAIA_OBVIOUS_THRESHOLD=0.40
TRAP_MAIA_MAX_PROB=0.15
MULTIPV_SPREAD_TOLERANCE=0.05
EOF
fi

log "Smoke-test wszystkich trzech silników"
set -a
. "$ROOT/config.host.env"
set +a
PYTHONPATH="$ROOT" "$VENV/bin/python" "$ROOT/smoke_test.py"

if [ "${BUILD_IMAGE:-0}" = "1" ]; then
  log "Budowa obrazu Docker"
  docker compose build
fi

log "Gotowe. Uruchomienie Dockera: docker compose up --build -d"
