import { INITIAL_SONGS } from '../data/initialSongs.js';
import { pickBalancedMorphology } from '../engine/dunes.js';
import { DEFAULT_VOCALISTS } from './lyricsService.js';

function cloneVocalists(list) {
  const base = Array.isArray(list) && list.length ? list : DEFAULT_VOCALISTS;
  return base.map((v) => ({ ...v }));
}

function emptyLyricsState() {
  return {
    status: 'idle',
    error: null,
    matches: [],
    selectedMatchId: null,
    isSynced: false,
    lines: [],
  };
}

// Camada de serviço pronta para futura integração com backend Spring Boot (REST + JWT).
export function getInitialSongs() {
  return INITIAL_SONGS.map((s) => ({
    ...s,
    bpm: s.bpm || 120,
    vocalists: cloneVocalists(s.vocalists),
    lyricsState: emptyLyricsState(),
    passages: s.passages.map((p) => ({ ...p })),
  }));
}

export function createSongRecord(input, existingSongs) {
  const rawTitle = typeof input === 'string' ? input : input.title;
  const rawArtist = typeof input === 'object' && input.artist ? input.artist.trim() : '';
  const tuning = (typeof input === 'object' && input.tuning) || 'E Standard';
  const youtubeUrl = typeof input === 'object' ? input.youtubeUrl || null : null;
  const youtubeId = typeof input === 'object' ? input.youtubeId || null : null;
  const bpm = typeof input === 'object' && input.bpm ? Number(input.bpm) : 120;

  // Permite digitar "Música - Artista" rápido na barra de busca.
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
    id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    artist: artist || 'Artista não identificado',
    tuning,
    minutes: 0,
    ago: 0,
    dur: 240,
    bpm,
    morphology: pickBalancedMorphology(title, existingSongs),
    youtubeUrl,
    youtubeId,
    vocalists: cloneVocalists(),
    lyricsState: emptyLyricsState(),
    passages: [],
  };
}
