import json
import subprocess
import sys
from pathlib import Path
from typing import Callable, Dict, Optional, Tuple

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError
import librosa
import numpy as np

from aligner import fetch_lrclib_lines
from config import settings


def _run(cmd: list[str], err_prefix: str) -> str:
    proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "erro desconhecido").strip()
        if len(detail) > 360:
            detail = detail[-360:]
        raise RuntimeError(f"{err_prefix}: {detail}")
    return proc.stdout


def download_youtube_wav(youtube_url: str, job_dir: Path) -> Path:
    out_tpl = str(job_dir / "source.%(ext)s")
    scripts_dir = Path(sys.executable).parent
    deno_exe = scripts_dir / ("deno.exe" if sys.platform == "win32" else "deno")
    js_runtime_arg = f"deno:{deno_exe}" if deno_exe.exists() else "deno"
    _run(
        [
            sys.executable,
            "-m",
            "yt_dlp",
            "--no-playlist",
            "--js-runtimes",
            js_runtime_arg,
            "--remote-components",
            "ejs:github",
            "--extract-audio",
            "--audio-format",
            "wav",
            "--audio-quality",
            "0",
            "--output",
            out_tpl,
            youtube_url,
        ],
        "Falha ao baixar áudio do YouTube",
    )
    wav_path = job_dir / "source.wav"
    if not wav_path.exists():
        matches = list(job_dir.glob("source.*"))
        if not matches:
            raise RuntimeError("Arquivo de áudio não encontrado após download.")
        wav_path = matches[0]
    return wav_path


def detect_duration_and_bpm(wav_path: Path) -> Tuple[int, int]:
    probe_out = _run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(wav_path),
        ],
        "Falha ao ler duração com ffprobe",
    )
    data = json.loads(probe_out)
    raw_dur = float(data.get("format", {}).get("duration", 240))
    duration_sec = max(10, min(7200, int(round(raw_dur))))

    bpm = 120
    try:
        y, sr = librosa.load(str(wav_path), sr=22050, mono=True, duration=120.0)
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        if isinstance(tempo, np.ndarray):
            tempo = float(tempo.item()) if tempo.size > 0 else 120.0
        else:
            tempo = float(tempo)
        if np.isfinite(tempo) and tempo > 0:
            bpm = max(30, min(300, int(round(tempo))))
    except Exception:
        bpm = 120

    return duration_sec, bpm


def encode_and_upload_preview(wav_path: Path, youtube_id: str, job_dir: Path) -> str:
    mp3_path = job_dir / "mix.mp3"
    _run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(wav_path),
            "-c:a",
            "libmp3lame",
            "-q:a",
            "4",
            str(mp3_path),
        ],
        "Falha ao gerar preview MP3",
    )
    s3 = _s3_client()
    ensure_bucket(s3)
    object_key = f"tracks/{youtube_id}/mix.mp3"
    s3.upload_file(
        str(mp3_path),
        settings.minio_bucket,
        object_key,
        ExtraArgs={"ContentType": "audio/mpeg"},
    )
    return object_key


def separate_and_encode_stems(wav_path: Path, job_dir: Path, model_name: str) -> Tuple[Dict[str, Path], Optional[Path]]:
    stems_root = job_dir / "stems"
    _run(
        [
            sys.executable,
            "-m",
            "demucs.separate",
            "-n",
            model_name,
            "--segment",
            "6",
            "--overlap",
            "0.12",
            "--out",
            str(stems_root),
            str(wav_path),
        ],
        f"Falha na separação Demucs ({model_name})",
    )

    model_dir = stems_root / model_name / wav_path.stem
    wav_stems = sorted(model_dir.glob("*.wav"))
    if not wav_stems:
        raise RuntimeError("Nenhum stem gerado pelo Demucs.")

    encoded_dir = job_dir / "ogg"
    encoded_dir.mkdir(parents=True, exist_ok=True)
    result: Dict[str, Path] = {}
    vocals_wav: Optional[Path] = None

    for stem_wav in wav_stems:
        stem_name = stem_wav.stem.lower()
        if stem_name == "vocals":
            vocals_wav = stem_wav
        ogg_path = encoded_dir / f"{stem_name}.ogg"
        _run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(stem_wav),
                "-c:a",
                "libopus",
                "-b:a",
                "128k",
                "-vbr",
                "on",
                str(ogg_path),
            ],
            f"Falha ao converter stem '{stem_name}' para OGG",
        )
        result[stem_name] = ogg_path

    return result, vocals_wav


def _s3_client():
    return boto3.client(
        "s3",
        endpoint_url=settings.minio_endpoint,
        aws_access_key_id=settings.minio_access_key,
        aws_secret_access_key=settings.minio_secret_key,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        region_name="us-east-1",
    )


def ensure_bucket(s3) -> None:
    try:
        s3.head_bucket(Bucket=settings.minio_bucket)
    except ClientError:
        s3.create_bucket(Bucket=settings.minio_bucket)


def upload_stems_to_minio(youtube_id: str, stems: Dict[str, Path]) -> Dict[str, str]:
    s3 = _s3_client()
    ensure_bucket(s3)
    uploaded: Dict[str, str] = {}
    for stem_name, file_path in stems.items():
        object_key = f"tracks/{youtube_id}/{stem_name}.ogg"
        s3.upload_file(
            str(file_path),
            settings.minio_bucket,
            object_key,
            ExtraArgs={"ContentType": "audio/ogg"},
        )
        uploaded[stem_name] = object_key
    return uploaded


def _run_aligner_subprocess(vocals_wav: Path, source_lines: list, model_name: str, job_dir: Path):
    in_path = job_dir / "align_in.json"
    out_path = job_dir / "align_out.json"
    in_path.write_text(json.dumps(source_lines, ensure_ascii=False), encoding="utf-8")
    try:
        _run(
            [
                sys.executable,
                str(Path(__file__).with_name("aligner.py")),
                "--vocals",
                str(vocals_wav),
                "--input",
                str(in_path),
                "--output",
                str(out_path),
                "--model",
                model_name,
            ],
            "Falha no alinhamento vocal",
        )
        if not out_path.exists():
            return None
        parsed = json.loads(out_path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, list) and len(parsed) > 0 else None
    except Exception as exc:
        print(f"[pipeline] Aviso: alinhamento em subprocesso falhou ({exc})")
        return None


def process_audio_job(
    youtube_id: str,
    youtube_url: str,
    model_name: str,
    job_dir: Path,
    title: str = "",
    artist: str = "",
    on_preview: Optional[Callable[[dict], None]] = None,
    lyrics_loader: Optional[Callable[[], Optional[dict]]] = None,
) -> dict:
    job_dir.mkdir(parents=True, exist_ok=True)
    wav_path = download_youtube_wav(youtube_url, job_dir)
    duration_sec, bpm = detect_duration_and_bpm(wav_path)

    try:
        mix_key = encode_and_upload_preview(wav_path, youtube_id, job_dir)
        if on_preview:
            on_preview({"bpm": bpm, "durationSec": duration_sec, "mixKey": mix_key})
    except Exception as exc:
        print(f"[pipeline] Aviso: preview MP3 falhou ({exc}), seguindo para separação.")

    stems, vocals_wav = separate_and_encode_stems(wav_path, job_dir, model_name)
    stem_keys = upload_stems_to_minio(youtube_id, stems)

    source_lines = []
    lyrics_source = "LRCLIB"
    ctx_title = title
    ctx_artist = artist
    if lyrics_loader:
        ctx = lyrics_loader()
        if isinstance(ctx, dict):
            ctx_title = str(ctx.get("title") or ctx_title or "")
            ctx_artist = str(ctx.get("artist") or ctx_artist or "")
            if isinstance(ctx.get("lines"), list) and ctx["lines"]:
                source_lines = ctx["lines"]
                lyrics_source = "SAVED"

    if not source_lines and ctx_title:
        source_lines, lyrics_source = fetch_lrclib_lines(ctx_title, ctx_artist, duration_sec)

    aligned_lines = None
    if vocals_wav is not None and source_lines:
        print(f"[pipeline] Alinhando {len(source_lines)} versos ao vocal isolado ({settings.whisper_model})...")
        aligned_lines = _run_aligner_subprocess(vocals_wav, source_lines, settings.whisper_model, job_dir)
        if aligned_lines:
            lyrics_source = f"{lyrics_source}+WHISPER"
            print(f"[pipeline] Alinhamento vocal concluído ({len(aligned_lines)} linhas).")

    return {
        "bpm": bpm,
        "durationSec": duration_sec,
        "stems": stem_keys,
        "alignedLines": aligned_lines,
        "lyricsSource": lyrics_source if aligned_lines else None,
    }
