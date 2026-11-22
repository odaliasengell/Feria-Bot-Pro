# API de FeriaBot Pro (FastAPI + Uvicorn). La usa docker-compose.yml de la raíz del proyecto.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Primero las dependencias: si solo cambia el código, Docker reutiliza esta capa.
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app

# Sin privilegios de root dentro del contenedor.
RUN useradd --create-home --uid 1000 feriabot
USER feriabot

EXPOSE 8000

# Detrás de nginx (contenedor web): --proxy-headers para ver la IP real del visitante (límites por IP y registros)
# y --root-path /api porque nginx publica la API en /api.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*", "--root-path", "/api"]
