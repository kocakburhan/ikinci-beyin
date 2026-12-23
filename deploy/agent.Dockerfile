FROM node:24-bookworm-slim
ARG CODEX_SURUMU=0.177.3
ARG OPENCODE_SURUMU=2.3.0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git socat bubblewrap \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global "@openai/codex@${CODEX_SURUMU}" "@opencode/cli@${OPENCODE_SURUMU}" \
    && npm cache clean --force
RUN groupadd --gid 10001 beyin && useradd --uid 10001 --gid 10001 --create-home beyin \
    && install -d -m 0700 -o beyin -g beyin /codex-home /home/beyin/.local /home/beyin/.local/share \
       /home/beyin/.local/share/opencode /home/beyin/.local/state /vault
COPY --chmod=755 deploy/beyin-ajan-dinle /usr/local/bin/beyin-ajan-dinle
COPY --chmod=755 deploy/beyin-ara /usr/local/bin/beyin-ara
ENV CODEX_HOME=/codex-home HOME=/home/beyin
WORKDIR /home/beyin
USER 10001:10001
CMD ["/usr/local/bin/beyin-ajan-dinle"]
