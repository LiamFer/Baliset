import hashlib
import hmac
import json
import shutil
import signal
import time
from pathlib import Path

import redis
import requests

from config import settings
from pipeline import process_audio_job

_running = True


def _handle_signal(signum, frame):
    global _running
    print(f"[worker] Sinal {signum} recebido, encerrando após job atual...")
    _running = False


signal.signal(signal.SIGINT, _handle_signal)
signal.signal(signal.SIGTERM, _handle_signal)


def _signed_headers(job_id: str) -> dict:
    ts = str(int(time.time()))
    payload = f"{ts}.{job_id}".encode("utf-8")
    sig = hmac.new(settings.internal_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return {
        "X-Baliset-Timestamp": ts,
        "X-Baliset-Signature": sig,
        "Content-Type": "application/json",
    }


def _get_signed(job_id: str, action: str) -> dict | None:
    url = f"{settings.callback_base_url}/internal/audio-jobs/{job_id}/{action}"
    try:
        resp = requests.get(url, headers=_signed_headers(job_id), timeout=12)
        if 200 <= resp.status_code < 300:
            return resp.json()
        print(f"[worker] Aviso: GET '{action}' retornou HTTP {resp.status_code} para job {job_id}")
    except Exception as exc:
        print(f"[worker] Aviso: erro ao buscar '{action}' para job {job_id}: {exc}")
    return None


def _post_callback(job_id: str, action: str, body: dict | None = None) -> None:
    url = f"{settings.callback_base_url}/internal/audio-jobs/{job_id}/{action}"
    last_err = None
    for attempt in range(1, 4):
        try:
            resp = requests.post(
                url,
                json=body,
                headers=_signed_headers(job_id),
                timeout=15,
            )
            if 200 <= resp.status_code < 300:
                return
            last_err = f"HTTP {resp.status_code}: {resp.text[:200]}"
        except Exception as exc:
            last_err = str(exc)
        time.sleep(attempt * 1.5)
    print(f"[worker] Aviso: falha ao enviar callback '{action}' para job {job_id}: {last_err}")


def handle_payload(raw_json: str) -> None:
    data = json.loads(raw_json)
    job_id = str(data["jobId"])
    youtube_id = str(data["youtubeId"])
    youtube_url = str(data["youtubeUrl"])
    model_name = str(data.get("model") or settings.demucs_model)
    title = str(data.get("title") or "")
    artist = str(data.get("artist") or "")

    job_dir = Path(settings.work_dir) / job_id
    print(f"[worker] Iniciando job={job_id} youtubeId={youtube_id} model={model_name}")
    _post_callback(job_id, "started")

    try:
        result = process_audio_job(
            youtube_id,
            youtube_url,
            model_name,
            job_dir,
            title=title,
            artist=artist,
            on_preview=lambda payload: _post_callback(job_id, "preview", payload),
            lyrics_loader=lambda: _get_signed(job_id, "lyrics"),
        )
        _post_callback(job_id, "complete", result)
        aligned_count = len(result.get("alignedLines") or [])
        print(
            f"[worker] Concluído job={job_id} bpm={result['bpm']} dur={result['durationSec']}s "
            f"stems={list(result['stems'].keys())} aligned={aligned_count}"
        )
    except Exception as exc:
        err_msg = str(exc).strip() or "Erro interno no processamento de áudio."
        print(f"[worker] Falhou job={job_id}: {err_msg}")
        _post_callback(job_id, "fail", {"errorMessage": err_msg[:480]})
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)


def main() -> None:
    r = redis.Redis(host=settings.redis_host, port=settings.redis_port, decode_responses=True, socket_timeout=15)
    print(f"[worker] Conectado ao Redis {settings.redis_host}:{settings.redis_port} ouvindo '{settings.queue_key}' (modelo={settings.demucs_model})")

    while _running:
        try:
            item = r.brpop(settings.queue_key, timeout=5)
            if not item:
                continue
            _, raw_json = item
            handle_payload(raw_json)
        except redis.exceptions.RedisError as exc:
            print(f"[worker] Erro Redis: {exc}. Reconectando em 3s...")
            time.sleep(3)
        except Exception as exc:
            print(f"[worker] Erro inesperado no loop: {exc}")
            time.sleep(1)


if __name__ == "__main__":
    main()
