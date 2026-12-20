import { apiFetch } from './apiClient.js';
import { normalizeLinesList } from './lyricsService.js';

function normalizeRoomSnapshot(raw) {
  if (!raw) return null;
  return {
    ...raw,
    lines: normalizeLinesList(raw.lines || []),
    vocalists: Array.isArray(raw.vocalists) ? raw.vocalists : [],
  };
}

export async function ensureShareCodeApi(songId) {
  return apiFetch(`/api/songs/${songId}/share`, { method: 'POST' });
}

export async function pushLiveStateApi(songId, { playing, time, speed }) {
  return apiFetch(`/api/songs/${songId}/live-state`, {
    method: 'POST',
    body: { playing: Boolean(playing), time: Number(time || 0), speed: Number(speed || 1) },
  });
}

export async function fetchRoomApi(code) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `Sala não encontrada (${res.status}).`);
  }
  return normalizeRoomSnapshot(data);
}

export async function mutateRoomLinesApi(code, { action, lineIds, vocalistIds }) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/lines`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, lineIds, vocalistIds }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `Erro ao atualizar versos (${res.status}).`);
  }
  return normalizeRoomSnapshot(data);
}

export async function mutateRoomVocalistApi(code, { action, vocalistId, name, color }) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/vocalists`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, vocalistId, name, color }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `Erro ao editar vocalistas (${res.status}).`);
  }
  return normalizeRoomSnapshot(data);
}

export async function sendRoomTransportApi(code, { action, time, speed }) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/transport`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, time, speed }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `Erro ao controlar playback (${res.status}).`);
  }
  return data;
}

export function subscribeRoomStream(code, { onLyricsUpdated, onLiveState, onStatusChange }) {
  const es = new EventSource(`/api/rooms/${encodeURIComponent(code)}/stream`);
  es.addEventListener('connected', () => onStatusChange?.('connected'));
  es.addEventListener('lyrics-updated', (ev) => {
    try {
      const payload = JSON.parse(ev.data);
      onLyricsUpdated?.({
        ...payload,
        lines: normalizeLinesList(payload?.lines || []),
      });
    } catch {}
  });
  es.addEventListener('live-state', (ev) => {
    try {
      const payload = JSON.parse(ev.data);
      onLiveState?.(payload);
    } catch {}
  });
  es.onerror = () => onStatusChange?.('reconnecting');
  return () => es.close();
}
