#!/usr/bin/env bash
set -euo pipefail

depo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
export BEYIN_E2E_SAHTE_MODEL=1
BEYIN_E2E_GECICI_DIZIN="$(mktemp -d "${TMPDIR:-/tmp}/beyin-e2e-XXXXXXXX")"
export BEYIN_E2E_GECICI_DIZIN

temizle() {
    for pid in "${api_pid:-}" "${web_pid:-}"; do
        if [[ -n "$pid" ]]; then
            kill "$pid" 2>/dev/null || true
            wait "$pid" 2>/dev/null || true
        fi
    done
    rm -rf -- "$BEYIN_E2E_GECICI_DIZIN"
}
trap temizle EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

uv run --project "$depo/backend" python "$depo/backend/e2e_sunucu.py" &
api_pid=$!
pnpm --dir "$depo/frontend" exec vite --host 127.0.0.1 --port "$BEYIN_E2E_WEB_PORT" --strictPort &
web_pid=$!
wait -n "$api_pid" "$web_pid"
