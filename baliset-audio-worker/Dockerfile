FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Instala PyTorch CPU primeiro para manter a imagem leve e estável
RUN pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY config.py pipeline.py aligner.py worker.py ./

CMD ["python", "-u", "worker.py"]
