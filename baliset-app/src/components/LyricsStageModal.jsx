import { useEffect, useRef } from 'react';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function LyricsStageModal({
  open,
  song,
  time,
  playing,
  activeLineIndex,
  onClose,
  onTogglePlay,
  onSeek,
}) {
  const activeRef = useRef(null);

  useEffect(() => {
    if (open && activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [open, activeLineIndex]);

  if (!open || !song) return null;

  const lines = song.lyricsState?.lines || [];
  const vocalistMap = new Map((song.vocalists || []).map((v) => [v.id, v]));

  return (
    <div id="lyricsStageBackdrop" onClick={onClose}>
      <div id="lyricsStageCard" onClick={(e) => e.stopPropagation()}>
        <div className="stageHead">
          <div>
            <div className="panelEyebrow">MODO PALCO · PRÉVIA DE ENSAIO</div>
            <h3>
              {song.title} <small>— {song.artist}</small>
            </h3>
          </div>
          <div className="stageActions">
            <button type="button" className="action primary" onClick={onTogglePlay}>
              {playing ? 'Ⅱ Pausar' : '▶ Tocar'}
            </button>
            <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar modo palco">
              ×
            </button>
          </div>
        </div>

        <div className="stageLegend">
          {(song.vocalists || []).map((v) => (
            <span key={v.id} className="vocalLegendPill" style={{ '--vcol': v.color }}>
              <i className="vocalDot" />
              {v.name}
            </span>
          ))}
        </div>

        <div className="stageLines">
          {lines.length ? (
            lines.map((ln, idx) => {
              const isActive = idx === activeLineIndex;
              const isPast = activeLineIndex >= 0 && idx < activeLineIndex;
              const voc = ln.vocalistId ? vocalistMap.get(ln.vocalistId) : null;
              const col = voc ? voc.color : '#f7deb2';
              return (
                <button
                  key={ln.id}
                  ref={isActive ? activeRef : null}
                  type="button"
                  className={`stageLine ${isActive ? 'active' : ''} ${isPast ? 'past' : ''}`}
                  style={{ '--lcol': col }}
                  onClick={() => onSeek(ln.time)}
                >
                  <span className="stageTime">{fmt(ln.time)}</span>
                  <span className="stageText">{ln.text}</span>
                  {voc && <span className="stageVocalTag">{voc.name}</span>}
                </button>
              );
            })
          ) : (
            <div className="empty">Nenhuma letra carregada para esta faixa.</div>
          )}
        </div>

        <div className="stageClock">
          {fmt(time)} / {fmt(song.dur)}
        </div>
      </div>
    </div>
  );
}
