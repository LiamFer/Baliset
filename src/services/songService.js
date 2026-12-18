import { INITIAL_SONGS } from '../data/initialSongs.js';
import { pickBalancedMorphology } from '../engine/dunes.js';

// Camada de serviço pronta para futura integração com backend Spring Boot (REST + JWT).
export function getInitialSongs() {
  return INITIAL_SONGS.map((s) => ({
    ...s,
    passages: s.passages.map((p) => ({ ...p })),
  }));
}

export function createSongRecord(title, existingSongs) {
  return {
    id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    artist: 'Artista não identificado',
    minutes: 0,
    ago: 0,
    dur: 240,
    morphology: pickBalancedMorphology(title, existingSongs),
    youtubeId: null,
    passages: [],
  };
}
