FROM node:24.21.0-bookworm-slim AS kafes
WORKDIR /bagimlilik
COPY vault-sablonu/site/tema/package.json vault-sablonu/site/tema/package-lock.json ./
RUN npm ci --no-audit --no-fund && mkdir -p /is

FROM python:3.12-slim-bookworm
COPY --from=kafes / /kafes/
RUN install -d -m 0755 /kanal \
    && printf '127.0.0.1 localhost\n::1 localhost\n' > /kafes/etc/hosts
WORKDIR /uygulama
COPY backend/beyin/site/__init__.py backend/beyin/site/arsiv.py backend/beyin/site/derleyici.py ./beyin/site/
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
CMD ["python", "-m", "beyin.site.derleyici"]
