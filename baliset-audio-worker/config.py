import os
import tempfile
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    redis_host: str = os.getenv("REDIS_HOST", "localhost")
    redis_port: int = int(os.getenv("REDIS_PORT", "6379"))
    queue_key: str = os.getenv("AUDIO_QUEUE_KEY", "baliset:audio:jobs")

    minio_endpoint: str = os.getenv("MINIO_ENDPOINT", "http://localhost:9000")
    minio_access_key: str = os.getenv("MINIO_ROOT_USER", "baliset_minio")
    minio_secret_key: str = os.getenv("MINIO_ROOT_PASSWORD", "baliset_minio_secret_123")
    minio_bucket: str = os.getenv("MINIO_BUCKET", "baliset-audio")

    callback_base_url: str = os.getenv("CALLBACK_BASE_URL", "http://127.0.0.1:8080").rstrip("/")
    internal_secret: str = os.getenv("BALISET_INTERNAL_SECRET", "baliset-internal-webhook-secret-dev-2026")

    demucs_model: str = os.getenv("DEMUCS_MODEL", "htdemucs_6s")
    whisper_model: str = os.getenv("WHISPER_MODEL", "base")
    work_dir: str = os.getenv("WORK_DIR", os.path.join(tempfile.gettempdir(), "baliset-jobs"))


settings = Settings()
