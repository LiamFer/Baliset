import { useEffect, useMemo, useRef, useState } from 'react';
import { TUNINGS } from '../data/initialSongs.js';
import { fetchYouTubeMeta, isYouTubeUrl } from '../services/youtubeService.js';

export function SearchDock({ songs, immersed, onAddSong, onSelectSong }) {
  const [query, setQuery] = useState('');
  const [showMeta, setShowMeta] = useState(false);
  const [artist, setArtist] = useState('');
  const [tuning, setTuning] = useState('E Standard');

  // Estado de confirmação rápida quando uma URL do YouTube é colada
  const [ytDraft, setYtDraft] = useState(null);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState('');
  const lastFetchedUrlRef = useRef('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || isYouTubeUrl(q)) return [];
    return songs
      .filter((s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q))
      .slice(0, 4);
  }, [query, songs]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isYouTubeUrl(trimmed)) {
      if (ytDraft || ytError) {
        setYtDraft(null);
        setYtError('');
      }
      lastFetchedUrlRef.current = '';
      return undefined;
    }

    if (lastFetchedUrlRef.current === trimmed) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setYtLoading(true);
      setYtError('');
      try {
        const meta = await fetchYouTubeMeta(trimmed);
        if (cancelled) return;
        lastFetchedUrlRef.current = trimmed;
        setYtDraft({
          ...meta,
          tuning,
        });
      } catch (err) {
        if (cancelled) return;
        setYtError(err?.message || 'Não foi possível ler o vídeo do YouTube.');
        setYtDraft({
          youtubeId: null,
          youtubeUrl: trimmed,
          title: '',
          artist: '',
          tuning,
        });
      } finally {
        if (!cancelled) setYtLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  if (immersed) return null;

  const resetAll = () => {
    setQuery('');
    setArtist('');
    setShowMeta(false);
    setYtDraft(null);
    setYtError('');
    lastFetchedUrlRef.current = '';
  };

  const handleConfirmYt = () => {
    if (!ytDraft) return;
    const cleanTitle = ytDraft.title.trim();
    if (!cleanTitle) {
      setYtError('Informe o título da música antes de adicionar.');
      return;
    }
    onAddSong({
      title: cleanTitle,
      artist: ytDraft.artist.trim(),
      tuning: ytDraft.tuning || tuning,
      youtubeUrl: ytDraft.youtubeUrl,
      youtubeId: ytDraft.youtubeId,
    });
    resetAll();
  };

  const handleSubmit = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    if (isYouTubeUrl(trimmed)) {
      if (ytDraft && !ytLoading) {
        handleConfirmYt();
        return;
      }
      if (ytLoading) return;
      setYtLoading(true);
      setYtError('');
      try {
        const meta = await fetchYouTubeMeta(trimmed);
        lastFetchedUrlRef.current = trimmed;
        setYtDraft({ ...meta, tuning });
      } catch (err) {
        setYtError(err?.message || 'Falha ao ler link do YouTube.');
        setYtDraft({ youtubeId: null, youtubeUrl: trimmed, title: '', artist: '', tuning });
      } finally {
        setYtLoading(false);
      }
      return;
    }

    const exactMatch = songs.find((s) => s.title.toLowerCase() === trimmed.toLowerCase());
    if (exactMatch) {
      onSelectSong(exactMatch.id);
      resetAll();
      return;
    }
    onAddSong({ title: trimmed, artist, tuning });
    resetAll();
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
                resetAll();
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

      {(ytLoading || ytDraft) && (
        <div className="ytPreviewBox">
          <div className="ytPreviewHead">
            <span className="ytBadge">YOUTUBE · CONFIRMAR FAIXA</span>
            {ytLoading && <span className="ytStatus">lendo título via oEmbed...</span>}
            {!ytLoading && (
              <button type="button" className="ytCancel" onClick={resetAll} title="Cancelar link">
                ×
              </button>
            )}
          </div>
          {ytError && <div className="ytError">{ytError}</div>}
          {ytDraft && (
            <div className="ytFields">
              <input
                className="metaInput"
                placeholder="Título da música"
                value={ytDraft.title}
                onChange={(e) => setYtDraft((d) => ({ ...d, title: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmYt();
                }}
              />
              <input
                className="metaInput"
                placeholder="Artista / Banda"
                value={ytDraft.artist}
                onChange={(e) => setYtDraft((d) => ({ ...d, artist: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmYt();
                }}
              />
              <select
                className="metaSelect"
                value={ytDraft.tuning}
                onChange={(e) => setYtDraft((d) => ({ ...d, tuning: e.target.value }))}
                aria-label="Afinação"
              >
                {TUNINGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {showMeta && !ytDraft && !ytLoading && (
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
          placeholder="Buscar duna, digitar música ou colar URL do YouTube..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmit();
          }}
        />
        {!ytDraft && !ytLoading && (
          <button
            type="button"
            className={`metaToggle ${showMeta ? 'active' : ''}`}
            onClick={() => setShowMeta((m) => !m)}
            title="Definir artista e afinação"
          >
            {showMeta ? 'FECHAR' : '+ DETALHES'}
          </button>
        )}
        <button id="add" type="button" onClick={handleSubmit} disabled={ytLoading}>
          {ytDraft ? 'CONFIRMAR +' : 'ADICIONAR +'}
        </button>
      </div>
      <div id="searchNote">
        {songs.length === 0
          ? 'DESERTO INTOCADO · COLE UM LINK DO YOUTUBE OU ADICIONE SUA PRIMEIRA FAIXA'
          : 'COLE UM LINK DO YOUTUBE OU DIGITE UMA FAIXA'}
      </div>
    </div>
  );
}
