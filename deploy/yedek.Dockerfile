FROM python:3.12-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git restic rclone \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 10001 beyin && useradd --uid 10001 --gid 10001 --create-home beyin \
    && install -d -m 0700 -o beyin -g beyin /yedek /geri-kasa /geri-veri /yedek-ayar
COPY deploy/yedek/*.py /opt/yedek/
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
CMD ["python", "/opt/yedek/yedekle.py", "dongu"]
