# Tarih Atlası sınır verisi derleyici imajı
# Ağ yalnızca imaj derlenirken gerekir; çalışırken yerel girdilerle ağsız çalışır.

FROM debian:bookworm-slim AS tippecanoe-derleyici

ARG TIPPECANOE_SURUM=2.79.0
ARG PMTILES_SURUM=1.31.2
ARG BUILD_PBF_GLYPHS_SURUM=1.5.1
ARG TARGETARCH=amd64

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    curl \
    libsqlite3-dev \
    zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /tmp/build
RUN curl -fsSL "https://github.com/felt/tippecanoe/archive/refs/tags/${TIPPECANOE_SURUM}.tar.gz" -o tippecanoe.tar.gz \
    && tar -xzf tippecanoe.tar.gz \
    && cd "tippecanoe-${TIPPECANOE_SURUM}" \
    && make -j"$(nproc)" \
    && make install PREFIX=/usr/local

RUN case "${TARGETARCH}" in \
        amd64) PMTILES_ARCH="x86_64" ;; \
        arm64) PMTILES_ARCH="arm64" ;; \
        *) echo "Desteklenmeyen mimari: ${TARGETARCH}" >&2; exit 1 ;; \
    esac \
    && curl -fsSL "https://github.com/protomaps/go-pmtiles/releases/download/v${PMTILES_SURUM}/go-pmtiles_${PMTILES_SURUM}_Linux_${PMTILES_ARCH}.tar.gz" -o pmtiles.tar.gz \
    && tar -xzf pmtiles.tar.gz -C /usr/local/bin pmtiles \
    && chmod +x /usr/local/bin/pmtiles

RUN case "${TARGETARCH}" in \
        amd64) \
            curl -fsSL "https://github.com/stadiamaps/sdf_font_tools/releases/download/cli-v${BUILD_PBF_GLYPHS_SURUM}/build_pbf_glyphs.x86_64-unknown-linux-gnu" \
                -o /usr/local/bin/build_pbf_glyphs \
            && chmod +x /usr/local/bin/build_pbf_glyphs ;; \
        *) echo "Desteklenmeyen mimari (build_pbf_glyphs): ${TARGETARCH}" >&2; exit 1 ;; \
    esac


FROM python:3.12-slim-bookworm AS kaynak-indirici

COPY deploy/atlas/kaynak_indir.py /tmp/kaynak_indir.py
RUN python /tmp/kaynak_indir.py /kaynak


FROM python:3.12-slim-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    gdal-bin \
    libfreetype6 \
    libsqlite3-0 \
    unzip \
    zlib1g \
    && rm -rf /var/lib/apt/lists/*

COPY --from=tippecanoe-derleyici /usr/local/bin/tippecanoe /usr/local/bin/tippecanoe
COPY --from=tippecanoe-derleyici /usr/local/bin/tile-join /usr/local/bin/tile-join
COPY --from=tippecanoe-derleyici /usr/local/bin/tippecanoe-enumerate /usr/local/bin/tippecanoe-enumerate
COPY --from=tippecanoe-derleyici /usr/local/bin/tippecanoe-decode /usr/local/bin/tippecanoe-decode
COPY --from=tippecanoe-derleyici /usr/local/bin/pmtiles /usr/local/bin/pmtiles
COPY --from=tippecanoe-derleyici /usr/local/bin/build_pbf_glyphs /usr/local/bin/build_pbf_glyphs
COPY --from=kaynak-indirici /kaynak /kaynak

RUN pip install --no-cache-dir \
    shapely==2.0.7 \
    pyyaml==6.0.2 \
    pyproj==3.7.1 \
    Pillow==11.1.0 \
    fonttools==4.56.0 \
    pytest==8.3.5 \
    && install -d -m 0755 -o 10001 -g 10001 /kanal /atlas-veri

WORKDIR /atlas
COPY deploy/atlas /atlas

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/atlas

CMD ["python", "/atlas/hizmet.py"]
