FROM python:3.12-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git pandoc socat \
    libreoffice-writer libreoffice-impress fonts-liberation fonts-dejavu \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 10001 beyin && useradd --uid 10001 --gid 10001 --create-home beyin \
    && install -d -m 0700 -o beyin -g beyin /kasa /veri \
    && ln -s /kasa/vault /vault
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /usr/local/bin/uv
WORKDIR /uygulama
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-editable
ARG BEYIN_ANLAM_MODELI=BAAI/bge-m3-int8
ARG BEYIN_ANLAM_ONBELLEGI=/uygulama/anlam-onbellegi
ENV BEYIN_ANLAM_MODELI=${BEYIN_ANLAM_MODELI} \
    BEYIN_ANLAM_ONBELLEGI=${BEYIN_ANLAM_ONBELLEGI}
# Model katmanı uygulama kodundan önce gelir: kod değişince model yeniden indirilmez.
# Yalnızca beyin paketine bağımlı olmayan model dosyası modülü kopyalanır;
# ayar ya da arama kodu değişikliği bu katmanı bozmaz.
COPY backend/beyin/arama/model_dosyalari.py /tmp/model-kodu/
# Sıkıştırma aracı (onnx) yalnızca bu adımda kurulur ve aynı katmanda kaldırılır.
RUN mkdir -p "${BEYIN_ANLAM_ONBELLEGI}" \
    && uv pip install --python .venv/bin/python --quiet onnx==1.23.2 \
    && .venv/bin/python -I /tmp/model-kodu/model_dosyalari.py \
    && uv pip uninstall --python .venv/bin/python --quiet onnx \
    && rm -rf /root/.cache /tmp/model-kodu \
    && chmod -R a+rX "${BEYIN_ANLAM_ONBELLEGI}"
COPY backend/beyin/ ./beyin/
RUN uv sync --locked --no-dev --no-editable
COPY vault-sablonu/ /uygulama/vault-sablonu/
COPY --chmod=755 deploy/beyin-ajan-baglan /usr/local/bin/beyin-ajan-baglan
ENV PATH="/uygulama/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
