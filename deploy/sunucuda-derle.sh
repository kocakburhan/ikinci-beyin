#!/bin/bash
# İmajları sunucuda, kaynakları sınırlı ayrı bir derleyicide derler.
# Aynı sunucuda başka canlı uygulamalar çalıştığı için derleme en fazla
# DERLEME_CPU çekirdek ve DERLEME_BELLEK bellek kullanır.
#
# Kullanım (yerel depodan):
#   git archive HEAD | ssh SUNUCU 'cat > /var/tmp/ib-surum.tar'
#   ssh SUNUCU 'bash /opt/ikinci-beyin/surum/deploy/sunucuda-derle.sh /var/tmp/ib-surum.tar [servisler]'
# Servis verilmezse api, agent, web ve yedek derlenir.
set -euo pipefail

arsiv=${1:?arşiv yolu gerekli}
shift
servisler=("$@")
[ ${#servisler[@]} -gt 0 ] || servisler=(api agent web yedek)

DERLEYICI=${DERLEYICI:-ib-derleyici}
DERLEME_DIZINI=${DERLEME_DIZINI:-/opt/ikinci-beyin/derleme}
DERLEME_CPU=${DERLEME_CPU:-3}
DERLEME_BELLEK=${DERLEME_BELLEK:-7g}

if ! docker buildx inspect "$DERLEYICI" >/dev/null 2>&1; then
    docker buildx create --name "$DERLEYICI" --driver docker-container \
        --driver-opt "cpu-period=100000,cpu-quota=$((DERLEME_CPU * 100000)),memory=${DERLEME_BELLEK},memory-swap=${DERLEME_BELLEK}" \
        >/dev/null
    docker buildx inspect --bootstrap "$DERLEYICI" >/dev/null
fi

# Derleme bağlamı canlı sürüm dizininden ayrıdır; yarım derleme canlıya dokunmaz.
rm -rf "$DERLEME_DIZINI"
mkdir -p "$DERLEME_DIZINI"
tar -xf "$arsiv" -C "$DERLEME_DIZINI"

cd "$DERLEME_DIZINI/deploy"
# Derleme ayarı (ör. CODEX_SURUMU) canlı .env'den okunur; gizli değerler imaja girmez.
env_dosyasi=/opt/ikinci-beyin/surum/deploy/.env
ek=()
[ -f "$env_dosyasi" ] && ek=(--env-file "$env_dosyasi")
BUILDX_BUILDER="$DERLEYICI" nice -n 10 docker compose "${ek[@]}" -p ikinci-beyin-derleme build "${servisler[@]}"
echo "Derlendi: ${servisler[*]}"
