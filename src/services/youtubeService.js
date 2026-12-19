const YT_HOST_RE = /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i;

export function isYouTubeUrl(value) {
  const s = (value || '').trim();
  if (!s || !YT_HOST_RE.test(s)) return false;
  return Boolean(extractYouTubeId(s));
}

export function extractYouTubeId(url) {
  const raw = (url || '').trim();
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace(/^\/+/, '').split('/')[0] || null;
    }
    if (u.searchParams.get('v')) {
      return u.searchParams.get('v');
    }
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
    if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
  } catch {
    return null;
  }
  return null;
}

export function cleanYouTubeTitle(rawTitle) {
  return (rawTitle || '')
    .replace(
      /\s*[([][^)\]]*(?:official|video|music\s*video|audio|lyric|lyrics|hd|4k|uhd|remaster(?:ed)?|live|clip|mv|visualizer)[^)\]]*[)\]]/gi,
      ''
    )
    .replace(/\s*\|\s*[^|]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function fetchYouTubeMeta(url) {
  const cleanUrl = url.trim().startsWith('http') ? url.trim() : `https://${url.trim()}`;
  const videoId = extractYouTubeId(cleanUrl);
  if (!videoId) throw new Error('URL do YouTube inválida.');

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const res = await fetch(endpoint);
  if (!res.ok) {
    throw new Error('Não foi possível ler os dados desse vídeo.');
  }
  const data = await res.json();
  const cleaned = cleanYouTubeTitle(data.title || '');
  let artist = (data.author_name || '').replace(/\s*-\s*Topic$/i, '').trim();
  let title = cleaned || data.title || 'Faixa sem título';

  const sepMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch) {
    artist = sepMatch[1].trim();
    title = sepMatch[2].trim();
  }

  return {
    youtubeId: videoId,
    youtubeUrl: canonicalUrl,
    title,
    artist: artist || 'Artista não identificado',
    thumbnailUrl: data.thumbnail_url || null,
  };
}
