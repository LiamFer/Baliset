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
            parsed.append(
                {
                    "id": f"ln-{len(parsed)}-{int(round(t * 100))}",
                    "time": t,
                    "text": text,
                    "vocalistId": None,
                    "vocalistIds": [],
                }
            )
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
        out.append({"id": f"ln-{idx}", "time": t, "endTime": t + step, "text": text, "vocalistId": None, "vocalistIds": []})
    return out


LIVE_HINT_RE = re.compile(
    r"\b(live|ao\s*vivo|acoustic|acústic[oa]|unplugged|tour|concert|bootleg|bbc|session|sessions|and iv to go)\b",
    re.IGNORECASE,
)


def _line_fingerprint(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _extract_candidate_lines(raw_text: str) -> List[str]:
    out = []
    for raw in (raw_text or "").splitlines():
        line = raw.strip()
        while True:
            m = LRC_TIME_RE.match(line)
            if not m:
                break
            line = line[len(m.group(0)) :].strip()
        fp = _line_fingerprint(line)
        if fp:
            out.append(fp)
    return out


def _pick_best_lrclib_candidate(candidates: List[dict], clean_title: str, duration_sec: int) -> Optional[dict]:
    valid = [c for c in candidates if isinstance(c, dict) and (c.get("syncedLyrics") or c.get("plainLyrics"))]
    if not valid:
        return None
    title_wants_live = bool(LIVE_HINT_RE.search(clean_title or ""))
    cand_lines = []
    for c in valid:
        raw = c.get("syncedLyrics") or c.get("plainLyrics") or ""
        cand_lines.append(set(_extract_candidate_lines(raw)))

    def score(idx: int, c: dict) -> Tuple[int, float, float]:
        is_synced = 1 if c.get("syncedLyrics") else 0
        raw_dur = c.get("duration")
        dur_diff = abs(float(raw_dur) - float(duration_sec)) if raw_dur and duration_sec else 0.0
        cur_set = cand_lines[idx]
        # Consenso entre candidatos de duração próxima evita pegar bootleg/live isolado
        consensus = 0.0
        if len(valid) > 1 and cur_set:
            for j, other in enumerate(valid):
                if j == idx or not cand_lines[j]:
                    continue
                inter = len(cur_set & cand_lines[j])
                union = len(cur_set | cand_lines[j])
                if union > 0:
                    consensus += inter / union
        live_penalty = 0.0
        if not title_wants_live:
            meta = f"{c.get('trackName') or ''} {c.get('albumName') or ''}"
            if LIVE_HINT_RE.search(meta):
                live_penalty -= 1.2
        return (is_synced, consensus + live_penalty - (dur_diff * 0.02), -dur_diff)

    ranked = sorted(enumerate(valid), key=lambda pair: score(pair[0], pair[1]), reverse=True)
    return ranked[0][1]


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

    candidates = []
    try:
        r = requests.get("https://lrclib.net/api/search", params=params, headers=LRCLIB_HEADERS, timeout=8)
        if r.ok and isinstance(r.json(), list):
            candidates.extend(r.json()[:12])
    except Exception:
        pass

    if not candidates and clean_artist:
        try:
            q = f"{clean_artist} {clean_title}".strip()
            r = requests.get("https://lrclib.net/api/search", params={"q": q}, headers=LRCLIB_HEADERS, timeout=8)
            if r.ok and isinstance(r.json(), list):
                candidates.extend(r.json()[:8])
        except Exception:
            pass

    best = _pick_best_lrclib_candidate(candidates, clean_title, duration_sec)
    if best:
        if best.get("syncedLyrics"):
            lines = _parse_lrc_text(best["syncedLyrics"], duration_sec)
            if lines:
                return lines, "LRCLIB"
        if best.get("plainLyrics"):
            lines = _parse_plain_text(best["plainLyrics"], duration_sec)
            if lines:
                return lines, "LRCLIB"
    return [], "LRCLIB"


def _detect_vocal_language(model, audio: np.ndarray) -> str:
    try:
        import whisper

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


def _pack_vocal_audio_with_vad(audio: np.ndarray, sr: int = 16000) -> Tuple[np.ndarray, list, list]:
    """Extrai somente trechos vocais via Silero VAD para evitar intros/solos longos e retorna mapa temporal."""
    import torch

    total_dur = len(audio) / sr
    vad_model = None
    try:
        vad_model, utils = torch.hub.load(
            repo_or_dir="snakers4/silero-vad",
            model="silero_vad",
            trust_repo=True,
            verbose=False,
        )
        speech_ts = utils[0](
            torch.from_numpy(audio),
            vad_model,
            sampling_rate=sr,
            threshold=0.35,
            min_speech_duration_ms=450,
            min_silence_duration_ms=500,
            return_seconds=True,
        )
        if not speech_ts:
            return audio, [(0.0, total_dur, 0.0, total_dur)], [(0.0, total_dur)]

        # Descarta respiros/chiados isolados muito baixos quando há voz real na faixa
        peak_rms = max(
            float(np.sqrt(np.mean(np.square(audio[int(sp["start"] * sr) : int(sp["end"] * sr)]))))
            for sp in speech_ts
            if int(sp["end"] * sr) > int(sp["start"] * sr)
        )
        filtered_ts = []
        for sp in speech_ts:
            s0, s1 = float(sp["start"]), float(sp["end"])
            seg = audio[int(s0 * sr) : int(s1 * sr)]
            if len(seg) == 0:
                continue
            rms = float(np.sqrt(np.mean(np.square(seg))))
            if (s1 - s0) < 2.0 and peak_rms > 0.02 and rms < max(0.004, peak_rms * 0.06):
                continue
            filtered_ts.append(sp)
        if filtered_ts:
            speech_ts = filtered_ts

        # Descarta estalos/respiros isolados (<1.1s) no início antes de silêncio longo (>2s)
        while (
            len(speech_ts) >= 2
            and (float(speech_ts[0]["end"]) - float(speech_ts[0]["start"])) < 1.1
            and (float(speech_ts[1]["start"]) - float(speech_ts[0]["end"])) > 2.0
        ):
            speech_ts.pop(0)

        pad = 0.35
        merged = []
        for sp in speech_ts:
            a = max(0.0, float(sp["start"]) - pad)
            b = min(total_dur, float(sp["end"]) + pad)
            if merged and a <= merged[-1][1] + 0.30:
                merged[-1][1] = max(merged[-1][1], b)
            else:
                merged.append([a, b])

        chunks = []
        time_map = []
        cat_cursor = 0.0
        sep_sil = np.zeros(int(0.25 * sr), dtype=np.float32)

        for idx, (a, b) in enumerate(merged):
            seg_audio = audio[int(a * sr) : int(b * sr)]
            if len(seg_audio) == 0:
                continue
            dur = len(seg_audio) / sr
            time_map.append((cat_cursor, cat_cursor + dur, a, a + dur))
            chunks.append(seg_audio)
            cat_cursor += dur
            if idx + 1 < len(merged):
                chunks.append(sep_sil)
                cat_cursor += len(sep_sil) / sr

        if not chunks:
            return audio, [(0.0, total_dur, 0.0, total_dur)], [(0.0, total_dur)]
        return np.concatenate(chunks), time_map, merged
    except Exception as exc:
        print(f"[aligner] Aviso VAD fallback ({exc})")
        return audio, [(0.0, total_dur, 0.0, total_dur)], [(0.0, total_dur)]
    finally:
        if vad_model is not None:
            del vad_model


def _cat_to_real(ct: float, time_map: list) -> float:
    for c0, c1, r0, r1 in time_map:
        if ct <= c1:
            if ct <= c0:
                return r0
            frac = max(0.0, min(1.0, (ct - c0) / max(1e-6, c1 - c0)))
            return r0 + frac * (r1 - r0)
    return time_map[-1][3] if time_map else ct


def _segment_cat_bounds(seg) -> Tuple[float, float, bool]:
    words = getattr(seg, "words", None) or []
    cat_words = [(float(w.start), float(w.end)) for w in words if w.start is not None and w.end is not None]

    if len(cat_words) >= 2:
        # Evita que a 1a palavra fique presa em respiro/eco >1.8s antes do restante do verso no áudio compacto
        while len(cat_words) >= 2 and (cat_words[1][0] - cat_words[0][1]) > 1.8:
            cat_words.pop(0)
        cs = cat_words[0][0]
        ce = cat_words[-1][1]
        is_failed = (ce - cs) < 0.08
        return cs, ce, is_failed

    s_cat = float(seg.start) if seg.start is not None else 0.0
    e_cat = float(seg.end) if seg.end is not None else s_cat
    return s_cat, e_cat, (e_cat - s_cat) < 0.08


def _has_synced_timestamps(clean_lines: list) -> bool:
    if len(clean_lines) < 4:
        return False
    times = []
    for _, _, orig in clean_lines:
        if str(orig.get("id") or "").startswith("pln-"):
            return False
        t = orig.get("time")
        if not isinstance(t, (int, float)):
            return False
        times.append(float(t))
    diffs = [times[i + 1] - times[i] for i in range(len(times) - 1)]
    if not diffs or max(times) <= 0.5:
        return False
    if len(set(round(d, 2) for d in diffs)) <= 2 and (max(diffs) - min(diffs)) < 0.15:
        return False
    return True


def _estimate_vad_offset(lrc_times: List[float], vad_intervals: list) -> float:
    if not lrc_times or not vad_intervals:
        return 0.0
    best_delta = 0.0
    best_score = -1.0
    # Busca deslocamento global [-30s, +30s] em passos de 0.25s para compensar intros diferentes no YouTube
    for step_idx in range(-120, 121):
        delta = step_idx * 0.25
        hits = 0.0
        for t in lrc_times:
            shifted = t + delta
            if shifted < 0:
                continue
            for a, b in vad_intervals:
                if (a - 0.5) <= shifted <= (b + 0.5):
                    hits += 1.0
                    break
        # Desempata favorecendo menor deslocamento quando LRC já casa bem
        score = hits - abs(delta) * 0.005
        if score > best_score:
            best_score = score
            best_delta = delta
    return best_delta


def _split_lrc_clusters(clean_lines: list, delta: float, total_dur: float) -> List[List[Tuple[int, str, dict, float, float]]]:
    items = []
    for pos, (orig_idx, txt, orig) in enumerate(clean_lines):
        t = max(0.0, float(orig.get("time", 0.0)) + delta)
        raw_end = orig.get("endTime")
        if isinstance(raw_end, (int, float)) and float(raw_end) > float(orig.get("time", 0.0)):
            e = float(raw_end) + delta
        elif pos + 1 < len(clean_lines):
            e = float(clean_lines[pos + 1][2].get("time", t + 4.0)) + delta
        else:
            e = t + 5.0
        e = min(total_dur, max(t + 1.5, min(e, t + 12.0)))
        items.append((orig_idx, txt, orig, t, e))

    def split_span(group: list) -> list:
        if len(group) <= 1 or (group[-1][4] - group[0][3]) <= 24.0:
            return [group]
        # Quebra no maior intervalo entre versos perto do meio para manter cada janela <= 24s (1 janela Whisper)
        mid = len(group) / 2.0
        best_cut = 1
        best_score = -1e9
        for k in range(1, len(group)):
            gap = group[k][3] - group[k - 1][3]
            center_bias = -abs(k - mid) * 0.2
            sc = gap + center_bias
            if sc > best_score:
                best_score = sc
                best_cut = k
        return split_span(group[:best_cut]) + split_span(group[best_cut:])

    clusters = []
    cur = []
    for item in items:
        if cur and (item[3] - cur[-1][4]) > 4.5:
            clusters.extend(split_span(cur))
            cur = [item]
        else:
            cur.append(item)
    if cur:
        clusters.extend(split_span(cur))
    return clusters


def _align_synced_windows(
    model,
    audio: np.ndarray,
    sr: int,
    lang: str,
    clean_lines: list,
    vad_intervals: list,
) -> Optional[List[dict]]:
    total_dur = len(audio) / sr
    lrc_times = [float(ln.get("time", 0.0)) for _, _, ln in clean_lines]
    delta = _estimate_vad_offset(lrc_times, vad_intervals)
    clusters = _split_lrc_clusters(clean_lines, delta, total_dur)

    aligned_out: List[dict] = []
    last_start = 0.0

    for cluster in clusters:
        w0 = max(0.0, cluster[0][3] - 1.5)
        w1 = min(total_dur, cluster[-1][4] + 2.0)
        # Garante que nenhuma palavra seja cortada caso o VAD indique voz estendendo o fim da estrofe
        for va, vb in vad_intervals:
            if va <= w1 <= vb + 0.5 and vb <= w1 + 4.0:
                w1 = min(total_dur, vb + 0.5)
            if va - 0.5 <= w0 <= vb and va >= w0 - 2.0:
                w0 = max(0.0, va - 0.3)

        sub_audio = audio[int(w0 * sr) : int(w1 * sr)]
        sub_text = "\n".join(item[1] for item in cluster)
        sub_bounds = []
        if len(sub_audio) >= sr * 0.8:
            try:
                res = model.align(
                    sub_audio,
                    sub_text,
                    language=lang,
                    original_split=True,
                    nonspeech_skip=None,
                    token_step=200,
                )
                if res and res.segments and len(res.segments) == len(cluster):
                    for idx_in_c, seg in enumerate(res.segments):
                        cs, ce, failed = _segment_cat_bounds(seg)
                        rs, re_t = w0 + cs, w0 + ce
                        exp_s, exp_e = cluster[idx_in_c][3], cluster[idx_in_c][4]
                        # Se o alinhamento local falhou ou desviou >4s dentro da janela, usa o tempo LRC calibrado no VAD
                        if failed or abs(rs - exp_s) > 4.0:
                            sub_bounds.append((exp_s, exp_e))
                        else:
                            sub_bounds.append((rs, re_t))
            except Exception:
                sub_bounds = []

        if len(sub_bounds) != len(cluster):
            sub_bounds = [(item[3], item[4]) for item in cluster]

        for item, (rs, re_t) in zip(cluster, sub_bounds):
            _, txt, orig, _, _ = item
            start_t = max(last_start, rs)
            end_t = max(start_t + 0.7, re_t)
            last_start = start_t
            v_ids = orig.get("vocalistIds")
            if not isinstance(v_ids, list):
                v_ids = [orig["vocalistId"]] if orig.get("vocalistId") else []
            v_ids = [str(v) for v in v_ids if v]
            aligned_out.append(
                {
                    "id": orig.get("id") or f"ln-{len(aligned_out)}-{int(round(start_t * 100))}",
                    "time": round(start_t, 3),
                    "endTime": round(end_t, 3),
                    "text": txt,
                    "vocalistId": v_ids[0] if v_ids else None,
                    "vocalistIds": v_ids,
                }
            )
    return aligned_out


def align_lyrics_to_vocals(vocals_wav: Path, lines: List[dict], model_name: str = "base") -> Optional[List[dict]]:
    import stable_whisper
    import torch
    import whisper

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
        audio = whisper.load_audio(str(vocals_wav))
        if len(audio) < 16000 * 3:
            return None

        packed_audio, time_map, vad_intervals = _pack_vocal_audio_with_vad(audio, 16000)
        packed_dur = time_map[-1][1] if time_map else (len(audio) / 16000.0)
        model = stable_whisper.load_model(model_name, device=device)
        lang = _detect_vocal_language(model, packed_audio)

        if _has_synced_timestamps(clean_lines):
            win_aligned = _align_synced_windows(model, audio, 16000, lang, clean_lines, vad_intervals)
            if win_aligned:
                return win_aligned

        joined = "\n".join(txt for _, txt, _ in clean_lines)
        result = model.align(
            packed_audio,
            joined,
            language=lang,
            original_split=True,
            nonspeech_skip=None,
            token_step=200,
        )
        if not result or not result.segments:
            return None

        segs = result.segments
        n = min(len(clean_lines), len(segs))
        cat_bounds = [_segment_cat_bounds(segs[i]) for i in range(n)]

        # Marca também versos comprimidos no mesmo instante (<0.20s ou colados no vizinho) como falhos para redistribuição
        for i in range(n):
            cs, ce, failed = cat_bounds[i]
            dup_next = i + 1 < n and abs(cat_bounds[i + 1][0] - cs) < 0.12
            dup_prev = i > 0 and abs(cs - cat_bounds[i - 1][0]) < 0.12
            if not failed and ((ce - cs) < 0.20 or dup_next or dup_prev):
                cat_bounds[i] = (cs, ce, True)

        # Interpola blocos falhos NO ESPAÇO COMPACTO DO VAD (nunca cai dentro de solos instrumentais/intros)
        i = 0
        while i < n:
            if not cat_bounds[i][2]:
                i += 1
                continue
            j = i
            while j < n and cat_bounds[j][2]:
                j += 1
            anchor_start = cat_bounds[i - 1][1] if i > 0 else cat_bounds[i][0]
            anchor_end = cat_bounds[j][0] if j < n else min(packed_dur, anchor_start + 2.5 * (j - i))
            if anchor_end <= anchor_start + 0.35 * (j - i):
                anchor_end = min(packed_dur, anchor_start + 2.0 * (j - i))
            step = max(0.35, (anchor_end - anchor_start) / max(1, (j - i)))
            for k in range(i, j):
                s_k = anchor_start + (k - i) * step
                e_k = min(packed_dur, s_k + max(0.55, step * 0.90))
                cat_bounds[k] = (s_k, e_k, False)
            if j < n and cat_bounds[j][0] < anchor_end:
                cat_bounds[j] = (max(cat_bounds[j][0], anchor_end + 0.10), cat_bounds[j][1], cat_bounds[j][2])
            i = j

        aligned_out: List[dict] = []
        last_start = 0.0
        for i in range(n):
            _, txt, orig = clean_lines[i]
            cs, ce, _ = cat_bounds[i]
            raw_start = _cat_to_real(cs, time_map)
            raw_end = _cat_to_real(max(cs + 0.35, ce), time_map)
            start_t = max(last_start, raw_start)
            end_t = max(start_t + 0.7, raw_end)
            last_start = start_t
            v_ids = orig.get("vocalistIds")
            if not isinstance(v_ids, list):
                v_ids = [orig["vocalistId"]] if orig.get("vocalistId") else []
            v_ids = [str(v) for v in v_ids if v]
            aligned_out.append(
                {
                    "id": orig.get("id") or f"ln-{i}-{int(round(start_t * 100))}",
                    "time": round(start_t, 3),
                    "endTime": round(end_t, 3),
                    "text": txt,
                    "vocalistId": v_ids[0] if v_ids else None,
                    "vocalistIds": v_ids,
                }
            )

        # Se sobrar alguma linha no final sem segmento correspondente, extrapola de forma segura
        for i in range(n, len(clean_lines)):
            _, txt, orig = clean_lines[i]
            prev_end = aligned_out[-1]["endTime"] if aligned_out else 0.0
            v_ids = orig.get("vocalistIds")
            if not isinstance(v_ids, list):
                v_ids = [orig["vocalistId"]] if orig.get("vocalistId") else []
            v_ids = [str(v) for v in v_ids if v]
            aligned_out.append(
                {
                    "id": orig.get("id") or f"ln-{i}",
                    "time": round(prev_end, 3),
                    "endTime": round(prev_end + 3.0, 3),
                    "text": txt,
                    "vocalistId": v_ids[0] if v_ids else None,
                    "vocalistIds": v_ids,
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
