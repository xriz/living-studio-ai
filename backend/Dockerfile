FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-deu && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY *.py ./
# A new volume takes over the owner of this folder.
RUN useradd app && mkdir /data && chown app /data
USER app
ENV DATA_DIR=/data
# Only Caddy can reach this port, so its X-Forwarded-For is trusted.
CMD [".venv/bin/uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--forwarded-allow-ips", "*"]
