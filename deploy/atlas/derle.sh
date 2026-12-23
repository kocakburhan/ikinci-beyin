#!/usr/bin/env bash
# Tarih Atlası tam veri derleme ve test betiği (siyasi + zemin + glifler + admin-1).
#
# Kullanım:
#   deploy/atlas/derle.sh --cikti <dizin> \
#       [--kaynak <cliopatria.geojson|zip|url>] \
#       [--zemin-dizini <natural-earth-dizini>] [--font-dizini <font-dizini>] \
#       [--kaynak-dizini <tum-yerel-girdiler-dizini>] [--onbellek <dizin>] \
#       [--duzeltmeler <sinir-duzeltmeleri.yaml>] [--yer-koordinatlari <yerler.yaml>] \
#       [--agsiz] [--dilim-modu dengeli|tek|sabit] [--dilim-yili <N>] \
#       [--max-zoom <8>] [--kabartma-max-zoom <6>] [--webp-kalite <80>]
#   deploy/atlas/derle.sh test
#   deploy/atlas/derle.sh imaj
set -euo pipefail

BETIK_DIZINI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPO_KOKU="$(cd "${BETIK_DIZINI}/../.." && pwd)"
IMAJ="${ATLAS_DERLEYICI_IMAJ:-atlas-derleyici:yerel}"

imaj_derle() {
  docker build -f "${DEPO_KOKU}/deploy/atlas-derleyici.Dockerfile" -t "${IMAJ}" "${DEPO_KOKU}"
}

imaj_hazirla() {
  if ! docker image inspect "${IMAJ}" >/dev/null 2>&1; then
    imaj_derle
  fi
}

if [[ "${1:-}" == "imaj" ]]; then
  imaj_derle
  exit 0
fi

if [[ "${1:-}" == "test" ]]; then
  shift
  imaj_hazirla
  exec docker run --rm --network=none \
    -v "${BETIK_DIZINI}:/atlas:ro" \
    "${IMAJ}" \
    pytest -v -p no:cacheprovider /atlas/testler "$@"
fi

KAYNAK=""
CIKTI=""
DUZELTMELER=""
YER_KOORD=""
ZEMIN_DIZINI=""
FONT_DIZINI=""
KAYNAK_DIZINI=""
ONBELLEK=""
AGSIZ=0
DILIM_MODU="${ATLAS_DILIM_MODU:-dengeli}"
DILIM_YILI="${ATLAS_DILIM_YILI:-0}"
MAX_ZOOM="8"
KABARTMA_MAX_ZOOM="6"
WEBP_KALITE="80"
ADRES_ONEKI="/atlas-veri/"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --kaynak) KAYNAK="$2"; shift 2 ;;
    --cikti) CIKTI="$2"; shift 2 ;;
    --duzeltmeler) DUZELTMELER="$2"; shift 2 ;;
    --yer-koordinatlari) YER_KOORD="$2"; shift 2 ;;
    --zemin-dizini) ZEMIN_DIZINI="$2"; shift 2 ;;
    --font-dizini) FONT_DIZINI="$2"; shift 2 ;;
    --kaynak-dizini) KAYNAK_DIZINI="$2"; shift 2 ;;
    --onbellek) ONBELLEK="$2"; shift 2 ;;
    --agsiz) AGSIZ=1; shift ;;
    --dilim-modu) DILIM_MODU="$2"; shift 2 ;;
    --dilim-yili) DILIM_YILI="$2"; shift 2 ;;
    --max-zoom) MAX_ZOOM="$2"; shift 2 ;;
    --kabartma-max-zoom) KABARTMA_MAX_ZOOM="$2"; shift 2 ;;
    --webp-kalite) WEBP_KALITE="$2"; shift 2 ;;
    --adres-oneki) ADRES_ONEKI="$2"; shift 2 ;;
    --imaj) IMAJ="$2"; shift 2 ;;
    -h|--help)
      sed -n '2,15p' "$0"
      exit 0
      ;;
    *)
      echo "Bilinmeyen seçenek: $1" >&2
      exit 2
      ;;
  esac
done

if [[ -z "${CIKTI}" ]]; then
  echo "Hata: --cikti zorunludur." >&2
  exit 2
fi

if [[ -n "${KAYNAK_DIZINI}" ]]; then
  KAYNAK_DIZINI_ABS="$(realpath "${KAYNAK_DIZINI}")"
  if [[ ! -d "${KAYNAK_DIZINI_ABS}" ]]; then
    echo "Hata: Kaynak dizini bulunamadı: ${KAYNAK_DIZINI}" >&2
    exit 2
  fi
  if [[ -z "${KAYNAK}" ]]; then
    if [[ -f "${KAYNAK_DIZINI_ABS}/cliopatria.geojson" ]]; then
      KAYNAK="${KAYNAK_DIZINI_ABS}/cliopatria.geojson"
    elif [[ -f "${KAYNAK_DIZINI_ABS}/cliopatria.geojson.zip" ]]; then
      KAYNAK="${KAYNAK_DIZINI_ABS}/cliopatria.geojson.zip"
    fi
  fi
  [[ -z "${ZEMIN_DIZINI}" ]] && ZEMIN_DIZINI="${KAYNAK_DIZINI_ABS}"
  [[ -z "${FONT_DIZINI}" ]] && FONT_DIZINI="${KAYNAK_DIZINI_ABS}"
fi

mkdir -p "${CIKTI}"
CIKTI_ABS="$(cd "${CIKTI}" && pwd)"

imaj_hazirla

DOCKER_ARGS=(
  run --rm
  --user "$(id -u):$(id -g)"
  -v "${BETIK_DIZINI}:/atlas:ro"
  -v "${CIKTI_ABS}:/cikti"
)

PY_ARGS=(
  python /atlas/hat.py
  --cikti /cikti
  --dilim-modu "${DILIM_MODU}"
  --dilim-yili "${DILIM_YILI}"
  --max-zoom "${MAX_ZOOM}"
  --kabartma-max-zoom "${KABARTMA_MAX_ZOOM}"
  --webp-kalite "${WEBP_KALITE}"
  --adres-oneki "${ADRES_ONEKI}"
)

KAYNAK_YEREL=0
if [[ -z "${KAYNAK}" ]]; then
  :
elif [[ "${KAYNAK}" == http://* || "${KAYNAK}" == https://* ]]; then
  PY_ARGS+=(--kaynak "${KAYNAK}")
else
  KAYNAK_ABS="$(realpath "${KAYNAK}")"
  if [[ ! -f "${KAYNAK_ABS}" ]]; then
    echo "Hata: Kaynak dosya bulunamadı: ${KAYNAK}" >&2
    exit 2
  fi
  KAYNAK_YEREL=1
  DOCKER_ARGS+=(-v "${KAYNAK_ABS}:/girdi/$(basename "${KAYNAK_ABS}"):ro")
  PY_ARGS+=(--kaynak "/girdi/$(basename "${KAYNAK_ABS}")")
fi

ZEMIN_YEREL=0
if [[ -n "${ZEMIN_DIZINI}" ]]; then
  ZEMIN_ABS="$(realpath "${ZEMIN_DIZINI}")"
  if [[ ! -d "${ZEMIN_ABS}" ]]; then
    echo "Hata: Zemin dizini bulunamadı: ${ZEMIN_DIZINI}" >&2
    exit 2
  fi
  ZEMIN_YEREL=1
  DOCKER_ARGS+=(-v "${ZEMIN_ABS}:/girdi-zemin:ro")
  PY_ARGS+=(--zemin-dizini /girdi-zemin)
fi

FONT_YEREL=0
if [[ -n "${FONT_DIZINI}" ]]; then
  FONT_ABS="$(realpath "${FONT_DIZINI}")"
  if [[ ! -d "${FONT_ABS}" ]]; then
    echo "Hata: Font dizini bulunamadı: ${FONT_DIZINI}" >&2
    exit 2
  fi
  FONT_YEREL=1
  DOCKER_ARGS+=(-v "${FONT_ABS}:/girdi-font:ro")
  PY_ARGS+=(--font-dizini /girdi-font)
fi

if [[ -n "${ONBELLEK}" ]]; then
  mkdir -p "${ONBELLEK}"
  ONBELLEK_ABS="$(cd "${ONBELLEK}" && pwd)"
  DOCKER_ARGS+=(-v "${ONBELLEK_ABS}:/onbellek")
  PY_ARGS+=(--onbellek /onbellek)
fi

if [[ -n "${DUZELTMELER}" ]]; then
  DUZ_ABS="$(realpath "${DUZELTMELER}")"
  DOCKER_ARGS+=(-v "${DUZ_ABS}:/girdi/sinir-duzeltmeleri.yaml:ro")
  PY_ARGS+=(--duzeltmeler /girdi/sinir-duzeltmeleri.yaml)
fi

if [[ -n "${YER_KOORD}" ]]; then
  YER_ABS="$(realpath "${YER_KOORD}")"
  DOCKER_ARGS+=(-v "${YER_ABS}:/girdi/yer-koordinatlari.yaml:ro")
  PY_ARGS+=(--yer-koordinatlari /girdi/yer-koordinatlari.yaml)
fi

# Tüm girdiler yerel veya --agsiz ise konteyner ağsız çalışır
if [[ "${AGSIZ}" -eq 1 || ( "${KAYNAK_YEREL}" -eq 1 && "${ZEMIN_YEREL}" -eq 1 && "${FONT_YEREL}" -eq 1 ) ]]; then
  DOCKER_ARGS+=(--network=none)
  PY_ARGS+=(--agsiz)
fi

exec docker "${DOCKER_ARGS[@]}" "${IMAJ}" "${PY_ARGS[@]}"
