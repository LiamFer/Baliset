import { useEffect, useMemo, useRef, useState } from 'react';
import { getLineVocalistIds } from '../services/lyricsService.js';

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
  const listRef = useRef(null);
  const manualScrollUntilRef = useRef(0);
  const [fontScale, setFontScale] = useState(19);
  const [focusVocalId, setFocusVocalId] = useState(null);
  const [scrollPaused, setScrollPaused] = useState(false);

  useEffect(() => {
    setFocusVocalId(null);
    setScrollPaused(false);
    manualScrollUntilRef.current = 0;
  }, [song?.id, open]);

  useEffect(() => {
    if (!open || !activeRef.current) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    activeRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [open, activeLineIndex]);

  useEffect(() => {
    if (!open) return undefined;
    const id = setInterval(() => {
      if (manualScrollUntilRef.current > 0 && Date.now() >= manualScrollUntilRef.current) {
        manualScrollUntilRef.current = 0;
        setScrollPaused(false);
      }
    }, 500);
    return () => clearInterval(id);
  }, [open]);

  const lines = song?.lyricsState?.lines || [];
  const vocalists = song?.vocalists || [];
  const vocalistMap = useMemo(() => new Map(vocalists.map((v) => [v.id, v])), [vocalists]);

  if (!open || !song) return null;

  const nextLine = activeLineIndex + 1 < lines.length ? lines[activeLineIndex + 1] : null;
  const gapToNext = nextLine ? nextLine.time - time : null;
  const showEntryCue =
    playing && nextLine && gapToNext !== null && gapToNext > 0.2 && gapToNext <= 5.5 && (activeLineIndex < 0 || nextLine.time - (lines[activeLineIndex]?.time || 0) > 4.2);

  const handleUserScroll = () => {
    manualScrollUntilRef.current = Date.now() + 4500;
    setScrollPaused(true);
  };

  const resumeAutoScroll = () => {
    manualScrollUntilRef.current = 0;
    setScrollPaused(false);
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  return (
    <div id="lyricsStageBackdrop" onClick={onClose}>
      <div id="lyricsStageCard" className="teleprompterModal" onClick={(e) => e.stopPropagation()}>
        <div className="stageHead">
          <div>
            <div className="panelEyebrow">MODO PALCO · TELEPROMPTER</div>
            <h3>
              {song.title} <small>— {song.artist}</small>
            </h3>
          </div>
          <div className="stageActions">
            <div className="fontStepGroup" aria-label="Tamanho da fonte">
              <button
                type="button"
                className="miniPillBtn"
                onClick={() => setFontScale((f) => Math.max(14, f - 2))}
                title="Diminuir fonte"
              >
                A-
              </button>
              <button
                type="button"
                className="miniPillBtn"
                onClick={() => setFontScale((f) => Math.min(30, f + 2))}
                title="Aumentar fonte"
              >
                A+
              </button>
            </div>
            <button type="button" className="action primary" onClick={onTogglePlay}>
              {playing ? 'Ⅱ Pausar' : '▶ Tocar'}
            </button>
            <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar modo palco">
              ×
            </button>
          </div>
        </div>

        <div className="stageLegend">
          <button
            type="button"
            className={`vocalChip ${focusVocalId === null ? 'active' : ''}`}
            onClick={() => setFocusVocalId(null)}
          >
            Todos
          </button>
          {vocalists.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`vocalChip ${focusVocalId === v.id ? 'active' : ''}`}
              style={{ '--vcol': v.color }}
              onClick={() => setFocusVocalId((cur) => (cur === v.id ? null : v.id))}
            >
              <i className="vocalDot" />
              {v.name}
            </button>
          ))}
        </div>

        <div className="stageLinesWrap">
          <div
            ref={listRef}
            className="stageLines"
            style={{ '--stage-font': `${fontScale}px` }}
            onWheel={handleUserScroll}
            onTouchMove={handleUserScroll}
          >
            {lines.length ? (
              lines.map((ln, idx) => {
                const isActive = idx === activeLineIndex;
                const isNext = idx === activeLineIndex + 1;
                const isPast = activeLineIndex >= 0 && idx < activeLineIndex;
                const lineVocIds = getLineVocalistIds(ln);
                const lineVocs = lineVocIds.map((id) => vocalistMap.get(id)).filter(Boolean);
                const primaryCol = lineVocs[0]?.color || '#f7deb2';
                const matchesFocus = !focusVocalId || lineVocIds.includes(focusVocalId);
                const cueThis = showEntryCue && isNext;

                return (
                  <button
                    key={ln.id}
                    ref={isActive ? activeRef : null}
                    type="button"
                    className={`stageLine ${isActive ? 'active' : ''} ${isNext ? 'nextUp' : ''} ${isPast ? 'past' : ''} ${!matchesFocus ? 'dimmedFocus' : ''}`}
                    style={{ '--lcol': primaryCol }}
                    onClick={() => onSeek(ln.time)}
                  >
                    <span className="vocalStrips large" aria-hidden="true">
                      {lineVocs.length ? (
                        lineVocs.map((v) => <i key={v.id} style={{ background: v.color }} />)
                      ) : (
                        <i className="emptyStrip" />
                      )}
                    </span>
                    <div className="stageLineBody">
                      <div className="stageText">{ln.text}</div>
                      {cueThis && (
                        <div className="entryCueBar">
                          <span className="entryCueFill" style={{ width: `${Math.min(100, Math.max(8, (1 - gapToNext / 5.5) * 100))}%`, background: primaryCol }} />
                          <span className="entryCueLabel">entra em {Math.ceil(gapToNext)}s</span>
                        </div>
                      )}
                    </div>
                    {lineVocs.length > 0 && (
                      <span className="stageVocalGroup">
                        {lineVocs.map((v) => (
                          <span key={v.id} className="stageVocalTag" style={{ '--tcol': v.color }}>
                            {v.name}
                          </span>
                        ))}
                      </span>
                    )}
                    <span className="stageTime">{fmt(ln.time)}</span>
                  </button>
                );
              })
            ) : (
              <div className="empty">Nenhuma letra carregada para esta faixa.</div>
            )}
          </div>

          {scrollPaused && activeLineIndex >= 0 && (
            <button type="button" className="resumeScrollBtn" onClick={resumeAutoScroll}>
              ↓ Voltar para linha atual
            </button>
          )}
        </div>

        <div className="stageClock">
          <span>{fmt(time)} / {fmt(song.dur)}</span>
          {focusVocalId && vocalistMap.get(focusVocalId) && (
            <span className="stageFocusHint">Destacando: {vocalistMap.get(focusVocalId).name}</span>
          )}
        </div>
      </div>
    </div>
  );
}
