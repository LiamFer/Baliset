import { pickBalancedMorphology } from '../engine/dunes.js';
import { hash } from '../engine/noise.js';
import { apiFetch } from './apiClient.js';
import { DEFAULT_VOCALISTS, normalizeLinesList } from './lyricsService.js';

function cloneVocalists(list) {
  const base = Array.isArray(list) && list.length ? list : DEFAULT_VOCALISTS;
  return base.map((v) => ({ ...v }));
}

export function normalizeSongFromApi(raw) {
  const lyricsState = raw.lyricsState || {};
  const lines = Array.isArray(lyricsState.lines) ? lyricsState.lines : [];
  return {
    id: raw.id,
    title: raw.title,
    artist: raw.artist,
    tuning: raw.tuning || 'E Standard',
    bpm: raw.bpm || 120,
    dur: raw.dur || 240,
    minutes: Number(raw.minutes || 0),
    practicedSeconds: Number(raw.practicedSeconds || 0),
    ago: Number(raw.ago || 0),
    lastPracticedAt: raw.lastPracticedAt || null,
    morphology: raw.morphology || 'barchan',
    x: raw.x ?? undefined,
    z: raw.z ?? undefined,
    duneSeed: raw.duneSeed ?? undefined,
    youtubeUrl: raw.youtubeUrl || null,
    youtubeId: raw.youtubeId || null,
    shareCode: raw.shareCode || null,
    audioState: raw.audioState
      ? {
          status: raw.audioState.status || 'NONE',
          model: raw.audioState.model || 'htdemucs_6s',
          hasPreview: Boolean(raw.audioState.hasPreview),
          errorMessage: raw.audioState.errorMessage || null,
        }
      : { status: 'NONE', model: 'htdemucs_6s', hasPreview: false, errorMessage: null },
    passages: Array.isArray(raw.passages) ? raw.passages.map((p) => ({ ...p })) : [],
    vocalists: cloneVocalists(raw.vocalists),
    lyricsState: {
      status: lines.length ? 'ready' : 'idle',
      source: lyricsState.source || 'LRCLIB',
      selectedMatchId: lyricsState.selectedMatchId ?? null,
      isSynced: Boolean(lyricsState.isSynced),
      lines: normalizeLinesList(lines),
      matches: [],
      error: null,
    },
  };
}

export function parseSongInput(input, existingSongs) {
  const rawTitle = typeof input === 'string' ? input : input.title;
  const rawArtist = typeof input === 'object' && input.artist ? input.artist.trim() : '';
  const tuning = (typeof input === 'object' && input.tuning) || 'E Standard';
  const youtubeUrl = typeof input === 'object' ? input.youtubeUrl || null : null;
  const youtubeId = typeof input === 'object' ? input.youtubeId || null : null;
  const bpm = typeof input === 'object' && input.bpm ? Number(input.bpm) : 120;

  let title = rawTitle.trim();
  let artist = rawArtist;
  if (!artist && rawTitle.includes(' - ')) {
    const parts = rawTitle.split(' - ');
    if (parts[0].trim() && parts.slice(1).join(' - ').trim()) {
      title = parts[0].trim();
      artist = parts.slice(1).join(' - ').trim();
    }
  }

  return {
    title,
    artist: artist || 'Artista não identificado',
    tuning,
    bpm,
    dur: 240,
    morphology: pickBalancedMorphology(title, existingSongs),
    duneSeed: hash(title),
    youtubeUrl,
    youtubeId,
    vocalists: cloneVocalists(),
  };
}

export async function fetchSongs() {
  const rows = await apiFetch('/api/songs');
  return Array.isArray(rows) ? rows.map(normalizeSongFromApi) : [];
}

export async function createSongApi(payload) {
  const row = await apiFetch('/api/songs', { method: 'POST', body: payload });
  return normalizeSongFromApi(row);
}

export async function updateSongApi(songId, patch) {
  const row = await apiFetch(`/api/songs/${songId}`, { method: 'PATCH', body: patch });
  return normalizeSongFromApi(row);
}

export async function deleteSongApi(songId) {
  return apiFetch(`/api/songs/${songId}`, { method: 'DELETE' });
}

export async function replacePassagesApi(songId, passages) {
  const row = await apiFetch(`/api/songs/${songId}/passages`, {
    method: 'PUT',
    body: { passages },
  });
  return normalizeSongFromApi(row);
}

export async function saveLyricsApi(songId, { source = 'LRCLIB', selectedMatchId = null, isSynced = false, vocalists, lines }) {
  const row = await apiFetch(`/api/songs/${songId}/lyrics`, {
    method: 'PUT',
    body: { source, selectedMatchId, isSynced, vocalists, lines },
  });
  return normalizeSongFromApi(row);
}

export async function startPracticeSessionApi(songId) {
  return apiFetch('/api/practice/start', {
    method: 'POST',
    body: { songId },
  });
}

export async function pingPracticeSessionApi(sessionId) {
  return apiFetch(`/api/practice/${sessionId}/ping`, {
    method: 'POST',
  });
}

export async function fetchSongStemsApi(songId) {
  return apiFetch(`/api/songs/${songId}/stems`);
}

export async function reprocessSongAudioApi(songId) {
  const row = await apiFetch(`/api/songs/${songId}/reprocess`, { method: 'POST' });
  return normalizeSongFromApi(row);
}

export async function stopPracticeSessionApi(sessionId, keepalive = false) {
  return apiFetch(`/api/practice/${sessionId}/stop`, {
    method: 'POST',
    keepalive,
  });
}
