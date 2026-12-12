# CaddieMagic : une seule image (interface compilée + Django/gunicorn), servie derrière Traefik (Dokploy).

# ── 1. Interface ──
FROM node:24-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY design /app/design
COPY frontend ./
RUN npm run build

# ── 2. Application ──
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    FRONTEND_DIST=/app/frontend/dist \
    MEDIA_ROOT=/app/backend/media \
    OCR_PROVIDER=tesseract \
    TESSERACT_LANG=fra+eng
# Tesseract (lecture des tickets) avec le français et l'anglais.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh \
    && DJANGO_SECRET_KEY=build-only DJANGO_ALLOWED_HOSTS=localhost python manage.py collectstatic --noinput \
    && mkdir -p /app/backend/media \
    && useradd --create-home --uid 1000 caddie && chown -R caddie /app
USER caddie
EXPOSE 8000
# Le contrôle interroge l'application de l'intérieur, avec le premier hôte autorisé (127.0.0.1 ne l'est pas en production).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS -H "Host: $(echo "${DJANGO_ALLOWED_HOSTS:-localhost}" | cut -d, -f1)" http://127.0.0.1:8000/api/health || exit 1
ENTRYPOINT ["/entrypoint.sh"]
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", "--timeout", "120", "--access-logfile", "-"]
