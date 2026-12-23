FROM node:24-bookworm-slim AS derleme
WORKDIR /src
RUN npm install --global pnpm@10.32.1
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm build

FROM caddy:2-alpine
RUN addgroup -g 10001 beyin && adduser -D -u 10001 -G beyin beyin
COPY --from=derleme /src/dist/ /srv/
COPY deploy/Caddyfile /etc/caddy/Caddyfile
USER 10001:10001
