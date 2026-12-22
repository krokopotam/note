FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-pip ca-certificates \
      libelf1 libdrm2 libdrm-amdgpu1 libnuma1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/chess
COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/chess/venv \
    && /opt/chess/venv/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch==2.8.0 \
    && /opt/chess/venv/bin/pip install -r /tmp/requirements.txt

COPY . /opt/chess/app
RUN mkdir -p /opt/chess/app/models \
    && /opt/chess/venv/bin/python -c "from maia2 import model; model.from_pretrained(type='rapid', device='cpu', save_root='/opt/chess/app/models')"

ENV HOST=127.0.0.1 \
    PORT=8113 \
    DATA_DIR=/data \
    STOCKFISH_PATH=/opt/chess/app/engines/stockfish \
    LC0_PATH=/opt/chess/app/engines/lc0 \
    LC0_WEIGHTS_PATH=/opt/chess/app/engines/t1-256x10-distilled-swa-2432500.pb.gz \
    LC0_BACKEND=hip-fp16 \
    LC0_MINIBATCH_SIZE=1 \
    MAIA2_MODEL_TYPE=rapid \
    MAIA2_MODEL_DIR=/opt/chess/app/models \
    MAIA2_DEVICE=cpu \
    PATH=/opt/chess/venv/bin:$PATH

EXPOSE 8113
CMD ["/opt/chess/venv/bin/python", "/opt/chess/app/server.py"]
