import { useMemo, useState } from 'react';
import { DUNE_LABELS } from '../engine/constants.js';

function getStatus(s) {
  if (s.minutes >= 120 && s.ago < 7) return 'mastered';
  if (s.ago >= 20) return 'dormant';
  return 'exploring';
}

export function TerritoryIndex({ songs, selectedId, open, onSelectSong, onClose }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const c = { all: songs.length, mastered: 0, dormant: 0, exploring: 0 };
    for (const s of songs) c[getStatus(s)]++;
    return c;
  }, [songs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return songs.filter((s) => {
      if (filter !== 'all' && getStatus(s) !== filter) return false;
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q);
    });
  }, [songs, filter, search]);

  if (!open) return null;

  return (
    <aside id="territoryIndex" aria-label="Índice cartográfico">
      <div className="indexHead">
        <span className="indexTitle">REPERTÓRIO · FAIXAS</span>
        <button type="button" className="indexClose" onClick={onClose} aria-label="Fechar índice">
          ×
        </button>
      </div>

      <div className="indexFilters">
        {[
          ['all', `Todas (${counts.all})`],
          ['mastered', `Consolidadas (${counts.mastered})`],
          ['dormant', `Em risco (${counts.dormant})`],
          ['exploring', `Exploração (${counts.exploring})`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`filterChip ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <input
        className="indexSearch"
        placeholder="Filtrar por música ou artista..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="indexList">
        {filtered.length > 0 ? (
          filtered.map((s) => {
            const st = getStatus(s);
            const family = (DUNE_LABELS[s.morphology] || 'DUNA').split(' · ')[0];
            return (
              <button
                key={s.id}
                type="button"
                className={`indexItem ${selectedId === s.id ? 'active' : ''}`}
                onClick={() => onSelectSong(s.id)}
              >
                <div className="indexItemTop">
                  <span className={`statusDot ${st}`} />
                  <span>{s.title}</span>
                </div>
                <div className="indexItemSub">
                  {s.artist} · {family} · {Math.round(s.minutes)}m · {s.passages.length} trechos
                </div>
              </button>
            );
          })
        ) : (
          <div className="empty">Nenhum território encontrado neste filtro.</div>
        )}
      </div>
    </aside>
  );
}
