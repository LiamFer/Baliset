export const VOCALIST_PALETTE = [
  { id: 'gold', label: 'Ouro', color: '#F2A81D' },
  { id: 'ibad', label: 'Azul Ibad', color: '#5FD6FF' },
  { id: 'coral', label: 'Especiaria', color: '#FF7854' },
  { id: 'sage', label: 'Sietch', color: '#8DE07A' },
  { id: 'violet', label: 'Bene', color: '#D7A3FF' },
];

export const DEFAULT_VOCALISTS = [
  { id: 'v-1', name: 'Vocal 1', color: VOCALIST_PALETTE[0].color },
  { id: 'v-2', name: 'Vocal 2', color: VOCALIST_PALETTE[1].color },
];

const LRC_TIME_RE = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;

export function getLineVocalistIds(line) {
  if (!line) return [];
  if (Array.isArray(line.vocalistIds)) {
    const out = [];
    for (const id of line.vocalistIds) {
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  }
  return line.vocalistId ? [line.vocalistId] : [];
}

export function withLineVocalistIds(line, vocalistIds) {
  const clean = [];
  for (const id of vocalistIds || []) {
    if (id && !clean.includes(id)) clean.push(id);
  }
  return {
    ...line,
    vocalistIds: clean,
    vocalistId: clean[0] || null,
  };
}

export function normalizeLinesList(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.map((ln) => withLineVocalistIds(ln, getLineVocalistIds(ln)));
}

export function applyVocalistActionToLines(lines, targetLineIds, action, reqVocalistIds) {
  const idSet = new Set(targetLineIds || []);
  const reqIds = [];
  for (const id of reqVocalistIds || []) {
    if (id && !reqIds.includes(id)) reqIds.push(id);
  }
  return (lines || []).map((ln) => {
    if (!idSet.has(ln.id)) return ln;
    const current = getLineVocalistIds(ln);
    let next = [...current];
    if (action === 'SET') {
      next = [...reqIds];
    } else if (action === 'ADD') {
      for (const vid of reqIds) {
        if (!next.includes(vid)) next.push(vid);
      }
    } else if (action === 'REMOVE') {
      next = next.filter((vid) => !reqIds.includes(vid));
    } else if (action === 'TOGGLE') {
      if (!reqIds.length) {
        next = [];
      } else if (reqIds.every((vid) => next.includes(vid))) {
        next = next.filter((vid) => !reqIds.includes(vid));
      } else {
        for (const vid of reqIds) {
          if (!next.includes(vid)) next.push(vid);
        }
      }
    }
    return withLineVocalistIds(ln, next);
  });
}

export function sanitizeText(str) {
  // Remove caracteres de controle ocasionais retornados por catálogos externos (ex.: \x1F)
  return (str || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function parseLrc(lrcText, fallbackDuration = 240) {
  if (!lrcText || !lrcText.trim()) return [];
  const rawLines = lrcText.split(/\r?\n/);
  const parsed = [];

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i].trim();
    if (!line) continue;
    const timestamps = [];
    while (true) {
      const m = line.match(LRC_TIME_RE);
      if (!m) break;
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracRaw = m[3] || '0';
      const frac = Number(fracRaw.padEnd(3, '0').slice(0, 3)) / 1000;
      timestamps.push(mins * 60 + secs + frac);
      line = line.slice(m[0].length).trim();
    }
    if (!timestamps.length) continue;
    const text = sanitizeText(line);
    if (!text) continue;
    for (const t of timestamps) {
      parsed.push({
        id: `ln-${parsed.length}-${Math.round(t * 100)}`,
        time: t,
        text,
        vocalistId: null,
        vocalistIds: [],
      });
    }
  }

  parsed.sort((a, b) => a.time - b.time);
  return parsed.map((ln, idx) => ({
    ...ln,
    endTime: idx + 1 < parsed.length ? parsed[idx + 1].time : Math.max(ln.time + 4, fallbackDuration),
  }));
}

export function parsePlainLyrics(plainText, fallbackDuration = 240) {
  const lines = (plainText || '')
    .split(/\r?\n/)
    .map((l) => sanitizeText(l))
    .filter(Boolean);
  if (!lines.length) return [];
  const step = Math.max(2.2, (fallbackDuration * 0.85) / lines.length);
  const startOffset = Math.min(10, fallbackDuration * 0.05);
  return lines.map((text, idx) => {
    const time = startOffset + idx * step;
    return {
      id: `pln-${idx}`,
      time,
      endTime: time + step,
      text,
      vocalistId: null,
      vocalistIds: [],
    };
  });
}

const LIVE_HINT_RE = /\b(live|ao\s*vivo|acoustic|acústic[oa]|unplugged|tour|concert|bootleg|bbc|session|sessions|and iv to go)\b/i;

function extractCandidateLineSet(rawText) {
  const out = new Set();
  for (const raw of (rawText || '').split(/\r?\n/)) {
    let line = raw.trim();
    while (true) {
      const m = line.match(LRC_TIME_RE);
      if (!m) break;
      line = line.slice(m[0].length).trim();
    }
    const fp = line.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (fp) out.add(fp);
  }
  return out;
}

export async function searchLrclibLyrics({ title, artist, duration = 240 }) {
  const cleanTitle = sanitizeText(title);
  const cleanArtist = sanitizeText(artist);
  if (!cleanTitle) return { matches: [], selected: null, lines: [] };

  const params = new URLSearchParams({ track_name: cleanTitle });
  if (cleanArtist && cleanArtist.toLowerCase() !== 'artista não identificado') {
    params.set('artist_name', cleanArtist);
  }

  const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
    headers: {
      'Lrclib-Client': 'Baliset/1.0 (https://github.com/LiamFer/Baliset)',
    },
  });

  if (!res.ok) {
    throw new Error(`LRCLIB retornou erro ${res.status}`);
  }

  const raw = await res.json();
  if (!Array.isArray(raw) || !raw.length) {
    return { matches: [], selected: null, lines: [] };
  }

  const titleWantsLive = LIVE_HINT_RE.test(cleanTitle);

  // Prioriza faixas com letra sincronizada (LRC), consenso de estúdio e duração próxima
  const candidates = raw
    .filter((item) => item && (item.syncedLyrics || item.plainLyrics))
    .map((item) => {
      const rawDur = Number(item.duration);
      const hasCatalogDuration = Number.isFinite(rawDur) && rawDur >= 15 && rawDur <= 3600;
      const syncedLyrics = item.syncedLyrics || '';
      const plainLyrics = item.plainLyrics || '';
      return {
        id: item.id,
        trackName: sanitizeText(item.trackName),
        artistName: sanitizeText(item.artistName),
        albumName: sanitizeText(item.albumName),
        duration: hasCatalogDuration ? Math.round(rawDur) : duration,
        hasCatalogDuration,
        syncedLyrics,
        plainLyrics,
        isSynced: Boolean(syncedLyrics),
        _lineSet: extractCandidateLineSet(syncedLyrics || plainLyrics),
      };
    });

  const ranked = candidates
    .map((item, idx) => {
      let consensus = 0;
      if (candidates.length > 1 && item._lineSet.size) {
        for (let j = 0; j < candidates.length; j += 1) {
          if (j === idx || !candidates[j]._lineSet.size) continue;
          let inter = 0;
          for (const fp of item._lineSet) {
            if (candidates[j]._lineSet.has(fp)) inter += 1;
          }
          const union = item._lineSet.size + candidates[j]._lineSet.size - inter;
          if (union > 0) consensus += inter / union;
        }
      }
      const meta = `${item.trackName} ${item.albumName}`;
      const livePenalty = !titleWantsLive && LIVE_HINT_RE.test(meta) ? -1.2 : 0;
      const durDiff = Math.abs(item.duration - duration);
      return {
        ...item,
        _score: consensus + livePenalty - durDiff * 0.02,
      };
    })
    .sort((a, b) => {
      if (a.isSynced !== b.isSynced) return a.isSynced ? -1 : 1;
      if (Math.abs(b._score - a._score) > 0.01) return b._score - a._score;
      return Math.abs(a.duration - duration) - Math.abs(b.duration - duration);
    })
    .slice(0, 8)
    .map(({ _lineSet, _score, ...clean }) => clean);

  const selected = ranked[0] || null;
  const lines = selected
    ? selected.isSynced
      ? parseLrc(selected.syncedLyrics, selected.duration || duration)
      : parsePlainLyrics(selected.plainLyrics, selected.duration || duration)
    : [];

  return { matches: ranked, selected, lines };
}
