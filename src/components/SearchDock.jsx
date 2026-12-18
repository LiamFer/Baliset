import { useState } from 'react';

export function SearchDock({ onAddSong }) {
  const [query, setQuery] = useState('');

  const handleSubmit = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    onAddSong(trimmed);
    setQuery('');
  };

  return (
    <div id="searchDock">
      <div id="searchShell">
        <span id="searchIcon">⌕</span>
        <input
          id="q"
          autoComplete="off"
          placeholder="Adicionar uma música à sua cartografia..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmit();
          }}
        />
        <button id="add" type="button" onClick={handleSubmit}>
          ADICIONAR +
        </button>
      </div>
      <div id="searchNote">CADA MÚSICA ABRE UM NOVO TERRITÓRIO</div>
    </div>
  );
}
