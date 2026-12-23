#!/bin/sh
# Çalışan bir yerel deneme projesinde çalıştırın. Worker test sonunda durur.
set -eu
deploy=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
compose() { docker compose -f "$deploy/compose.yaml" "$@"; }

for ajan in agent agent-icerik; do
    test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$(compose ps -q "$ajan")")" = true
    compose exec -T "$ajan" sh -ec '
        for dizin in /tmp "$HOME/.cache" "$HOME/.config" "$HOME/.local/state" "$HOME/.npm" "$CODEX_HOME"; do
            dosya=$(mktemp "$dizin/duman.XXXXXX")
            rm "$dosya"
        done
        ! test -w /usr/local/bin
    '
done
compose exec -T agent sh -ec 'test -w /vault && test -w "$HOME/.local/share/opencode"'
compose exec -T agent-icerik sh -ec '! test -w /vault'

compose exec -T web wget -S -O - http://127.0.0.1/api/saglik
sonuc=$(compose exec -T web wget -S -O /dev/null http://127.0.0.1/ic/ara 2>&1) && exit 1
printf '%s\n' "$sonuc" | grep -E 'HTTP/[0-9.]+ 404'
for yol in / /ornek/rota /index.html /sw.js; do
    sonuc=$(compose exec -T web wget -S -O /dev/null "http://127.0.0.1$yol" 2>&1)
    printf '%s\n' "$sonuc" | grep -i 'cache-control: no-store'
done
compose exec -T web sh -ec '
    set -- /srv/assets/*.js
    wget -S -O /dev/null "http://127.0.0.1/assets/${1##*/}" 2>&1
' | grep -i 'cache-control: public, max-age=31536000, immutable'

compose exec -T api python - <<'PY'
import json
import select
import socket
import subprocess

wire = (b"GET /api/sohbetler/1/akis HTTP/1.1\r\nHost: web\r\n"
        b"Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n"
        b"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")
with socket.create_connection(("web", 80), timeout=5) as sock:
    sock.sendall(wire)
    status = sock.makefile("rb").readline()
    assert b" 403 " in status, status
    print("WebSocket, oturumsuz istek:", status.decode().strip())

with socket.create_connection(("agent-kontrol", 4500), timeout=5):
    print("api -> agent-kontrol:4500 TCP bağlantısı kuruldu")
with subprocess.Popen(
    ["/usr/local/bin/beyin-ajan-baglan", "/usr/local/bin/codex", "app-server"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE,
    cwd="/vault",
) as proc:
    try:
        mesaj = {"id": 1, "method": "initialize", "params": {
            "clientInfo": {"name": "ikinci-beyin-test", "version": "1.0.0"},
        }}
        proc.stdin.write(json.dumps(mesaj).encode() + b"\n")
        proc.stdin.flush()
        assert select.select([proc.stdout], [], [], 10)[0], "initialize zaman aşımı"
        yanit = json.loads(proc.stdout.readline())
        assert yanit.get("id") == 1 and "result" in yanit, yanit
        print("Codex initialize yanıtı alındı")
    finally:
        proc.terminate()
PY

worker=$(compose ps -q worker)
test "$(docker inspect --format '{{.State.Running}}' "$worker")" = true
compose exec -T worker pandoc --version | sed -n '1p'
compose exec -T worker dpkg -s libreoffice-impress >/dev/null
compose exec -T worker python -m yt_dlp --version
compose exec -T worker sh -ec '
    for proc in /proc/[0-9]*/cmdline; do
        [ -r "$proc" ] || continue
        case "$(tr "\000" " " < "$proc" 2>/dev/null)" in
            "python -m beyin.bildirim.worker "*)
                set -- $(cat "${proc%/cmdline}/stat")
                shift 18
                test "$1" = 10
                echo "Worker süreci çalışıyor, nice = $1"
                exit
                ;;
        esac
    done
    exit 1
'
baslangic=$(date +%s)
# Normal bekleme süresinden bağımsız olarak denemeyi 10 saniyede kesin.
timeout 10 docker stop --time 10 "$worker" >/dev/null
sure=$(($(date +%s) - baslangic))
kod=$(docker inspect --format '{{.State.ExitCode}}' "$worker")
test "$kod" = 0
test "$sure" -lt 10
printf 'Worker SIGTERM sonrası %ss içinde kapandı, çıkış kodu %s\n' "$sure" "$kod"
