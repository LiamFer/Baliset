import { useMemo, useState } from 'react';
import { TUNINGS } from '../data/initialSongs.js';

export function SearchDock({ songs, immersed, onAddSong, onSelectSong }) {
  const [query, setQuery] = useState('');
  const [showMeta, setShowMeta] = useState(false);
  const [artist, setArtist] = useState('');
  const [tuning, setTuning] = useState('E Standard');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return songs
      .filter((s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q))
      .slice(0, 4);
  }, [query, songs]);

  if (immersed) return null;

  const handleSubmit = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const exactMatch = songs.find((s) => s.title.toLowerCase() === trimmed.toLowerCase());
    if (exactMatch) {
      onSelectSong(exactMatch.id);
      setQuery('');
      return;
    }
    onAddSong({ title: trimmed, artist, tuning });
    setQuery('');
    setArtist('');
    setShowMeta(false);
  };

  return (
    <div id="searchDock">
      {matches.length > 0 && (
        <div className="searchSuggestions">
          {matches.map((s) => (
            <button
              key={s.id}
              type="button"
              className="suggestionItem"
              onClick={() => {
                onSelectSong(s.id);
                setQuery('');
              }}
            >
              <span>Ir para: {s.title}</span>
              <span className="suggestionMeta">
                {s.artist} · {Math.round(s.minutes)}m
              </span>
            </button>
          ))}
        </div>
      )}

      {showMeta && (
        <div className="searchMetaRow">
          <input
            className="metaInput"
            placeholder="Artista / Banda (opcional)"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmit();
            }}
          />
          <select className="metaSelect" value={tuning} onChange={(e) => setTuning(e.target.value)} aria-label="Afinação">
            {TUNINGS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      )}

      <div id="searchShell">
        <span id="searchIcon">⌕</span>
        <input
          id="q"
          autoComplete="off"
          placeholder="Buscar duna ou adicionar música (ex.: Paranoid - Black Sabbath)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmit();
          }}
        />
        <button
          type="button"
          className={`metaToggle ${showMeta ? 'active' : ''}`}
          onClick={() => setShowMeta((m) => !m)}
          title="Definir artista e afinação"
        >
          {showMeta ? 'FECHAR' : '+ DETALHES'}
        </button>
        <button id="add" type="button" onClick={handleSubmit}>
          ADICIONAR +
        </button>
      </div>
      <div id="searchNote">CADA MÚSICA ABRE UM NOVO TERRITÓRIO EM ARRAKIS</div>
    </div>
  );
}
