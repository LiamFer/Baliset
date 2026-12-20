import argparse
import gc
import json
import re
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np
import requests

LRC_TIME_RE = re.compile(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
LRCLIB_HEADERS = {"User-Agent": "BalisetAudioWorker/0.1 (Arrakis Studio)"}


def _clean_text(s: str) -> str:
    return re.sub(r"\s{2,}", " ", re.sub(r"[\x00-\x1f\x7f]", " ", s or "")).strip()


def _parse_lrc_text(lrc_text: str, duration_sec: int) -> List[dict]:
    parsed = []
    for raw in (lrc_text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        times = []
        while True:
            m = LRC_TIME_RE.match(line)
            if not m:
                break
            mins = int(m.group(1))
            secs = int(m.group(2))
            frac_raw = m.group(3) or "0"
            frac = int(frac_raw.ljust(3, "0")[:3]) / 1000.0
            times.append(mins * 60.0 + secs + frac)
            line = line[len(m.group(0)) :].strip()
        text = _clean_text(line)
        if not times or not text:
            continue
        for t in times:
            parsed.append({"id": f"ln-{len(parsed)}-{int(round(t * 100))}", "time": t, "text": text, "vocalistId": None})
    parsed.sort(key=lambda x: x["time"])
    for idx, ln in enumerate(parsed):
        ln["endTime"] = parsed[idx + 1]["time"] if idx + 1 < len(parsed) else max(ln["time"] + 4.0, float(duration_sec or 240))
    return parsed


def _parse_plain_text(plain_text: str, duration_sec: int) -> List[dict]:
    lines = [_clean_text(l) for l in (plain_text or "").splitlines()]
    lines = [l for l in lines if l]
    if not lines:
        return []
    dur = max(float(duration_sec or 240), 30.0)
    step = max(2.2, (dur * 0.85) / len(lines))
    start_off = min(10.0, dur * 0.05)
    out = []
    for idx, text in enumerate(lines):
        t = start_off + idx * step
        out.append({"id": f"ln-{idx}", "time": t, "endTime": t + step, "text": text, "vocalistId": None})
    return out


def fetch_lrclib_lines(title: str, artist: str, duration_sec: int) -> Tuple[List[dict], str]:
    clean_title = _clean_text(title)
    clean_artist = _clean_text(artist)
    if clean_artist.lower() in ("artista não identificado", "artista desconhecido", "desconhecido"):
        clean_artist = ""
    if not clean_title:
        return [], "LRCLIB"

    params = {"track_name": clean_title}
    if clean_artist:
        params["artist_name"] = clean_artist
    if duration_sec and duration_sec > 10:
        params["duration"] = int(duration_sec)

    candidates = []
    try:
        if clean_artist:
            r = requests.get("https://lrclib.net/api/get", params=params, headers=LRCLIB_HEADERS, timeout=8)
            if r.ok:
                candidates.append(r.json())
    except Exception:
        pass

    if not candidates:
        try:
            q = f"{clean_artist} {clean_title}".strip()
            r = requests.get("https://lrclib.net/api/search", params={"q": q}, headers=LRCLIB_HEADERS, timeout=8)
            if r.ok and isinstance(r.json(), list):
                candidates.extend(r.json()[:4])
        except Exception:
            pass

    for c in candidates:
        if c.get("syncedLyrics"):
            lines = _parse_lrc_text(c["syncedLyrics"], duration_sec)
            if lines:
                return lines, "LRCLIB"
    for c in candidates:
        if c.get("plainLyrics"):
            lines = _parse_plain_text(c["plainLyrics"], duration_sec)
            if lines:
                return lines, "LRCLIB"
    return [], "LRCLIB"


def _detect_vocal_language(model, vocals_wav: Path) -> str:
    try:
        import whisper

        audio = whisper.load_audio(str(vocals_wav))
        sr = 16000
        win = 30 * sr
        if len(audio) > win:
            # Escolhe a janela de 30s com maior energia vocal para evitar intros instrumentais
            step = 5 * sr
            best_start = 0
            best_rms = -1.0
            for start in range(0, len(audio) - win + 1, step):
                rms = float(np.mean(np.square(audio[start : start + win])))
                if rms > best_rms:
                    best_rms = rms
                    best_start = start
            seg = audio[best_start : best_start + win]
        else:
            seg = whisper.pad_or_trim(audio)
        mel = whisper.log_mel_spectrogram(seg, n_mels=model.dims.n_mels).to(model.device)
        _, probs = model.detect_language(mel)
        lang = max(probs, key=probs.get)
        return lang or "en"
    except Exception:
        return "en"


def align_lyrics_to_vocals(vocals_wav: Path, lines: List[dict], model_name: str = "base") -> Optional[List[dict]]:
    import soundfile as sf
    import stable_whisper
    import torch

    clean_lines = []
    for idx, ln in enumerate(lines or []):
        txt = _clean_text(str(ln.get("text", "")))
        if txt:
            clean_lines.append((idx, txt, ln))
    if not clean_lines or not vocals_wav.exists():
        return None

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = None
    try:
        # Garante que há voz real suficiente no stem vocal antes de rodar alinhamento
        info = sf.info(str(vocals_wav))
        if info.duration < 3.0:
            return None

        model = stable_whisper.load_model(model_name, device=device)
        lang = _detect_vocal_language(model, vocals_wav)
        joined = "\n".join(txt for _, txt, _ in clean_lines)
        result = model.align(
            str(vocals_wav),
            joined,
            language=lang,
            original_split=True,
            nonspeech_skip=5.0,
        )
        if not result or not result.segments:
            return None

        aligned_out: List[dict] = []
        segs = result.segments
        n = min(len(clean_lines), len(segs))
        last_start = 0.0
        for i in range(n):
            _, txt, orig = clean_lines[i]
            seg = segs[i]
            start_t = max(last_start, float(seg.start or 0.0))
            end_t = max(start_t + 0.8, float(seg.end or (start_t + 2.5)))
            last_start = start_t
            aligned_out.append(
                {
                    "id": orig.get("id") or f"ln-{i}-{int(round(start_t * 100))}",
                    "time": round(start_t, 3),
                    "endTime": round(end_t, 3),
                    "text": txt,
                    "vocalistId": orig.get("vocalistId"),
                }
            )

        # Se sobrar alguma linha no final sem segmento correspondente, extrapola de forma segura
        for i in range(n, len(clean_lines)):
            _, txt, orig = clean_lines[i]
            prev_end = aligned_out[-1]["endTime"] if aligned_out else 0.0
            aligned_out.append(
                {
                    "id": orig.get("id") or f"ln-{i}",
                    "time": round(prev_end, 3),
                    "endTime": round(prev_end + 3.0, 3),
                    "text": txt,
                    "vocalistId": orig.get("vocalistId"),
                }
            )
        return aligned_out
    except Exception as exc:
        print(f"[aligner] Aviso: falha no alinhamento vocal ({exc})")
        return None
    finally:
        if model is not None:
            del model
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Align lyric lines to isolated vocal wav")
    parser.add_argument("--vocals", required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--model", default="base")
    args = parser.parse_args()

    src_lines = json.loads(Path(args.input).read_text(encoding="utf-8"))
    aligned = align_lyrics_to_vocals(Path(args.vocals), src_lines, args.model)
    Path(args.output).write_text(json.dumps(aligned or [], ensure_ascii=False), encoding="utf-8")
