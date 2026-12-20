import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  applyVocalistActionToLines,
  getLineVocalistIds,
  VOCALIST_PALETTE,
} from '../services/lyricsService.js';
import {
  fetchRoomApi,
  mutateRoomLinesApi,
  mutateRoomVocalistApi,
  sendRoomTransportApi,
  subscribeRoomStream,
} from '../services/roomService.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function RoomPage() {
  const { code } = useParams();
  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sseStatus, setSseStatus] = useState('connecting');
  const [mode, setMode] = useState('stage'); // 'stage' | 'edit'
  const [fontScale, setFontScale] = useState(17);

  const [myVocalId, setMyVocalId] = useState(null);
  const [brushIds, setBrushIds] = useState([]);
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeStartIdx, setRangeStartIdx] = useState(null);
  const [lastPaintedIdx, setLastPaintedIdx] = useState(null);
  const [editingVocId, setEditingVocId] = useState(null);
  const [draftVocName, setDraftVocName] = useState('');

  const [phoneAudioOn, setPhoneAudioOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [draggingTime, setDraggingTime] = useState(null);
  const [scrollPaused, setScrollPaused] = useState(false);

  const audioRef = useRef(null);
  const phoneAudioOnRef = useRef(false);
  phoneAudioOnRef.current = phoneAudioOn;
  const playingRef = useRef(false);
  playingRef.current = playing;
  const draggingRef = useRef(false);
  draggingRef.current = draggingTime !== null;
  const syncAnchorRef = useRef({ seq: 0, baseTime: 0, clientAtMs: 0, playing: false, speed: 1 });
  const activeLineRef = useRef(null);
  const manualScrollUntilRef = useRef(0);

  const applySyncSnapshot = (ls, forceAudioSync = false) => {
    if (!ls) return;
    const seq = Number(ls.seq || 0);
    if (seq > 0 && seq < syncAnchorRef.current.seq) return;
    const nextTime = Math.max(0, Number(ls.time || 0));
    const nextPlaying = Boolean(ls.playing);
    const nextSpeed = Number(ls.speed || 1);

    syncAnchorRef.current = {
      seq: Math.max(seq, syncAnchorRef.current.seq),
      baseTime: nextTime,
      clientAtMs: performance.now(),
      playing: nextPlaying,
      speed: nextSpeed,
    };

    setPlaying(nextPlaying);
    if (!draggingRef.current) {
      setPlayTime(nextTime);
    }

    const el = audioRef.current;
    if (el && phoneAudioOnRef.current) {
      el.playbackRate = nextSpeed;
      if (forceAudioSync || Math.abs((el.currentTime || 0) - nextTime) > 1.1) {
        try {
          el.currentTime = nextTime;
        } catch {}
      }
      if (nextPlaying && el.paused) {
        el.play().catch(() => {});
      } else if (!nextPlaying && !el.paused) {
        el.pause();
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchRoomApi(code)
      .then((snap) => {
        if (cancelled) return;
        setRoom(snap);
        const wantLocalAudio = Boolean(snap.hasPreview && snap.previewUrl && !snap.liveState?.playing);
        setPhoneAudioOn(wantLocalAudio);
        phoneAudioOnRef.current = wantLocalAudio;
        if (snap.liveState) {
          applySyncSnapshot(snap.liveState, true);
        }
        if (snap.vocalists?.length) {
          setMyVocalId(snap.vocalists[0].id);
          setBrushIds([snap.vocalists[0].id]);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Não foi possível abrir a sala.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const unsub = subscribeRoomStream(code, {
      onStatusChange: (st) => setSseStatus(st),
      onLyricsUpdated: (payload) => {
        setRoom((cur) =>
          cur
            ? {
                ...cur,
                source: payload.source || cur.source,
                isSynced: payload.isSynced ?? cur.isSynced,
                vocalists: Array.isArray(payload.vocalists) ? payload.vocalists : cur.vocalists,
                lines: Array.isArray(payload.lines) ? payload.lines : cur.lines,
              }
            : cur
        );
      },
      onLiveState: (ls) => {
        applySyncSnapshot(ls, true);
      },
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [code]);

  // Relógio monotônico único do celular: usa <audio> se áudio local estiver ativo, senão usa relógio local desde o último SSE
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => {
      if (draggingRef.current) return;
      const el = audioRef.current;
      if (phoneAudioOnRef.current && el && !el.paused) {
        setPlayTime(el.currentTime || 0);
        return;
      }
      const anchor = syncAnchorRef.current;
      if (!anchor.playing) return;
      const elapsed = Math.max(0, (performance.now() - anchor.clientAtMs) / 1000) * anchor.speed;
      const dur = Math.max(1, room?.dur || 240);
      setPlayTime(Math.min(dur, anchor.baseTime + elapsed));
    }, 100);
    return () => clearInterval(id);
  }, [playing, room?.dur]);

  const lines = room?.lines || [];
  const vocalists = room?.vocalists || [];
  const vocalistMap = useMemo(() => new Map(vocalists.map((v) => [v.id, v])), [vocalists]);

  const activeLineIndex = useMemo(() => {
    if (!lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (playTime >= lines[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lines, playTime]);

  useEffect(() => {
    if (playing && activeLineRef.current && Date.now() >= manualScrollUntilRef.current) {
      activeLineRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [playing, activeLineIndex]);

  useEffect(() => {
    const id = setInterval(() => {
      if (manualScrollUntilRef.current > 0 && Date.now() >= manualScrollUntilRef.current) {
        manualScrollUntilRef.current = 0;
        setScrollPaused(false);
      }
    }, 500);
    return () => clearInterval(id);
  }, []);

  const handleSelectIdentity = (vocId) => {
    setMyVocalId(vocId);
    if (vocId) setBrushIds([vocId]);
  };

  const runLineMutation = async (targetLineIds, action, reqVocalIds) => {
    if (!room) return;
    setRoom((cur) =>
      cur ? { ...cur, lines: applyVocalistActionToLines(cur.lines, targetLineIds, action, reqVocalIds) } : cur
    );
    try {
      const updated = await mutateRoomLinesApi(code, { action, lineIds: targetLineIds, vocalistIds: reqVocalIds });
      setRoom(updated);
    } catch (err) {
      setError(err?.message || 'Erro ao salvar marcação.');
    }
  };

  // Dispara áudio do celular de forma SÍNCRONA dentro do toque (obrigatório no iOS/Android) e sincroniza a sala
  const sendTransport = (action, overrideTime = null) => {
    const dur = Math.max(1, room?.dur || 240);
    const tVal = overrideTime !== null ? Math.max(0, Math.min(dur, overrideTime)) : playTime;
    const nextPlaying =
      action === 'PLAY' || action === 'RESTART'
        ? true
        : action === 'PAUSE'
        ? false
        : action === 'TOGGLE'
        ? !playingRef.current
        : playingRef.current;

    syncAnchorRef.current = {
      ...syncAnchorRef.current,
      baseTime: tVal,
      clientAtMs: performance.now(),
      playing: nextPlaying,
    };
    setPlayTime(tVal);
    setPlaying(nextPlaying);

    const el = audioRef.current;
    if (el && phoneAudioOnRef.current) {
      try {
        if (action === 'SEEK' || action === 'RESTART') {
          el.currentTime = tVal;
        } else if (Math.abs((el.currentTime || 0) - tVal) > 0.8) {
          el.currentTime = tVal;
        }
        if (nextPlaying) {
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      } catch {}
    }

    sendRoomTransportApi(code, { action, time: tVal })
      .then((next) => {
        if (!next) return;
        syncAnchorRef.current = {
          seq: Math.max(Number(next.seq || 0), syncAnchorRef.current.seq),
          baseTime: Number(next.time || tVal),
          clientAtMs: performance.now(),
          playing: Boolean(next.playing),
          speed: Number(next.speed || 1),
        };
      })
      .catch(() => {});
  };

  const handleTogglePhoneAudio = () => {
    const nextOn = !phoneAudioOn;
    setPhoneAudioOn(nextOn);
    phoneAudioOnRef.current = nextOn;
    const el = audioRef.current;
    if (!el) return;
    if (nextOn) {
      try {
        el.currentTime = playTime;
        if (playing) el.play().catch(() => {});
      } catch {}
    } else {
      el.pause();
    }
  };

  const handleLineTap = (idx, ln) => {
    if (mode !== 'edit') {
      sendTransport('SEEK', ln.time);
      return;
    }
    if (rangeMode) {
      if (rangeStartIdx === null) {
        setRangeStartIdx(idx);
      } else {
        const lo = Math.min(rangeStartIdx, idx);
        const hi = Math.max(rangeStartIdx, idx);
        const ids = lines.slice(lo, hi + 1).map((l) => l.id);
        runLineMutation(ids, brushIds.length ? 'ADD' : 'SET', brushIds);
        setLastPaintedIdx(idx);
        setRangeStartIdx(null);
        setRangeMode(false);
      }
      return;
    }
    runLineMutation([ln.id], brushIds.length ? 'TOGGLE' : 'SET', brushIds);
    setLastPaintedIdx(idx);
  };

  const handleApplySameLines = () => {
    if (lastPaintedIdx === null || !lines[lastPaintedIdx]) return;
    const base = lines[lastPaintedIdx];
    const key = base.text.trim().toLowerCase();
    const matchIds = lines.filter((l) => l.text.trim().toLowerCase() === key).map((l) => l.id);
    runLineMutation(matchIds, 'SET', getLineVocalistIds(base));
  };

  const handleAddVocalist = async () => {
    try {
      const updated = await mutateRoomVocalistApi(code, { action: 'ADD' });
      setRoom(updated);
      const newest = updated.vocalists?.[updated.vocalists.length - 1];
      if (newest) {
        setMyVocalId(newest.id);
        setBrushIds([newest.id]);
      }
    } catch (err) {
      setError(err?.message || 'Não foi possível adicionar vocalista.');
    }
  };

  const handleRenameVocalist = async (vocId, nextName) => {
    const clean = (nextName || '').trim();
    if (!clean) return;
    try {
      const updated = await mutateRoomVocalistApi(code, { action: 'RENAME', vocalistId: vocId, name: clean });
      setRoom(updated);
    } catch {}
  };

  if (loading) {
    return (
      <div className="roomShell roomCenterState">
        <div className="authCheckingText">ABRINDO SALA {String(code || '').toUpperCase()}...</div>
      </div>
    );
  }

  if (error && !room) {
    return (
      <div className="roomShell roomCenterState">
        <div className="roomErrorCard">
          <div className="panelEyebrow">SALA NÃO ENCONTRADA</div>
          <h2>{error}</h2>
          <p>Confira o código enviado ou peça um novo link no estúdio.</p>
        </div>
      </div>
    );
  }

  const nextLine = activeLineIndex + 1 < lines.length ? lines[activeLineIndex + 1] : null;
  const gapToNext = nextLine ? nextLine.time - playTime : null;
  const showCue =
    mode === 'stage' &&
    playing &&
    nextLine &&
    gapToNext !== null &&
    gapToNext > 0.2 &&
    gapToNext <= 5.5 &&
    (activeLineIndex < 0 || nextLine.time - (lines[activeLineIndex]?.time || 0) > 4.2);

  const sliderTime = draggingTime !== null ? draggingTime : playTime;
  const totalDur = Math.max(1, room.dur || 240);

  return (
    <div className="roomShell">
      {room.previewUrl && (
        <audio
          ref={audioRef}
          src={room.previewUrl}
          preload="auto"
          playsInline
          onEnded={() => {
            setPlaying(false);
            setPlayTime(0);
          }}
        />
      )}

      <header className="roomHeader">
        <div className="roomHeadTop">
          <div className="roomTitleBlock">
            <span className={`roomLivePill ${sseStatus === 'connected' ? 'ok' : ''}`}>
              <i />
              {sseStatus === 'connected' ? `${room.shareCode} · AO VIVO` : 'CONECTANDO'}
            </span>
            <h1>{room.title}</h1>
          </div>

          <div className="roomTopControls">
            {room.previewUrl && (
              <button
                type="button"
                className={`miniPillBtn ${phoneAudioOn ? 'active' : ''}`}
                onClick={handleTogglePhoneAudio}
                title="Tocar áudio MP3 direto neste celular"
              >
                {phoneAudioOn ? '🔊 Som' : '🔇 Controle'}
              </button>
            )}
            <div className="fontStepGroup">
              <button type="button" className="miniPillBtn" onClick={() => setFontScale((f) => Math.max(14, f - 2))}>
                A-
              </button>
              <button type="button" className="miniPillBtn" onClick={() => setFontScale((f) => Math.min(26, f + 2))}>
                A+
              </button>
            </div>
          </div>
        </div>

        <div className="roomModeTabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'stage'}
            className={`roomModeTab ${mode === 'stage' ? 'active' : ''}`}
            onClick={() => {
              setMode('stage');
              setRangeMode(false);
              setRangeStartIdx(null);
            }}
          >
            Palco / Ler
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'edit'}
            className={`roomModeTab ${mode === 'edit' ? 'active' : ''}`}
            onClick={() => setMode('edit')}
          >
            Dividir vozes
          </button>
        </div>

        <div className="roomIdentityBar">
          <span className="roomIdentityLabel">{mode === 'stage' ? 'Foco:' : 'Você:'}</span>
          <div className="roomIdentityChips">
            <button
              type="button"
              className={`vocalChip ${myVocalId === null ? 'active' : ''}`}
              onClick={() => handleSelectIdentity(null)}
            >
              Todos
            </button>
            {vocalists.map((v) => (
              <div
                key={v.id}
                className={`vocalChip ${myVocalId === v.id ? 'active' : ''}`}
                style={{ '--vcol': v.color }}
                onClick={() => handleSelectIdentity(v.id)}
              >
                <i className="vocalDot" />
                {editingVocId === v.id ? (
                  <input
                    className="vocalInlineInput"
                    autoFocus
                    value={draftVocName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftVocName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleRenameVocalist(v.id, draftVocName);
                        setEditingVocId(null);
                      } else if (e.key === 'Escape') {
                        setEditingVocId(null);
                      }
                    }}
                    onBlur={() => {
                      handleRenameVocalist(v.id, draftVocName);
                      setEditingVocId(null);
                    }}
                  />
                ) : (
                  <span>{v.name}</span>
                )}
                <button
                  type="button"
                  className="vocalEditBtn"
                  aria-label={`Renomear ${v.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingVocId(v.id);
                    setDraftVocName(v.name);
                  }}
                >
                  ✎
                </button>
              </div>
            ))}
            {vocalists.length < VOCALIST_PALETTE.length && (
              <button type="button" className="miniPillBtn" onClick={handleAddVocalist}>
                + Vocal
              </button>
            )}
          </div>
        </div>
      </header>

      <main
        className="roomLinesWrap"
        onWheel={() => {
          manualScrollUntilRef.current = Date.now() + 4500;
          setScrollPaused(true);
        }}
        onTouchMove={() => {
          manualScrollUntilRef.current = Date.now() + 4500;
          setScrollPaused(true);
        }}
      >
        <div className="roomLinesList" style={{ '--room-font': `${fontScale}px` }}>
          {lines.length ? (
            lines.map((ln, idx) => {
              const isActive = playing && idx === activeLineIndex;
              const isNext = playing && idx === activeLineIndex + 1;
              const isPast = playing && mode === 'stage' && activeLineIndex >= 0 && idx < activeLineIndex;
              const lineVocIds = getLineVocalistIds(ln);
              const lineVocs = lineVocIds.map((id) => vocalistMap.get(id)).filter(Boolean);
              const primaryCol = lineVocs[0]?.color || '#F2A81D';
              const matchesFocus = mode !== 'stage' || !myVocalId || lineVocIds.includes(myVocalId);
              const isRangeAnchor = rangeMode && rangeStartIdx === idx;
              const cueThis = showCue && isNext && (!myVocalId || lineVocIds.includes(myVocalId));

              return (
                <button
                  key={ln.id}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  className={`roomLine ${isActive ? 'active' : ''} ${isNext ? 'nextUp' : ''} ${isPast ? 'past' : ''} ${!matchesFocus ? 'dimmedFocus' : ''} ${isRangeAnchor ? 'rangeAnchor' : ''}`}
                  style={lineVocs.length ? { '--lcol': primaryCol } : undefined}
                  onClick={() => handleLineTap(idx, ln)}
                >
                  <span className="vocalStrips large" aria-hidden="true">
                    {lineVocs.length ? (
                      lineVocs.map((v) => <i key={v.id} style={{ background: v.color }} />)
                    ) : (
                      <i className="emptyStrip" />
                    )}
                  </span>
                  <div className="roomLineBody">
                    <span className="roomLineText">{ln.text}</span>
                    {(lineVocs.length > 0 || mode === 'edit') && (
                      <div className="roomLineMetaRow">
                        {lineVocs.map((v) => (
                          <span key={v.id} className="lyricVocBadge" style={{ '--tcol': v.color }}>
                            {v.name}
                          </span>
                        ))}
                        <span className="roomLineTime">{fmt(ln.time)}</span>
                      </div>
                    )}
                    {cueThis && (
                      <div className="entryCueBar">
                        <span
                          className="entryCueFill"
                          style={{
                            width: `${Math.min(100, Math.max(8, (1 - gapToNext / 5.5) * 100))}%`,
                            background: primaryCol,
                          }}
                        />
                        <span className="entryCueLabel">sua vez em {Math.ceil(gapToNext)}s</span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="empty">Esta música ainda não tem versos carregados.</div>
          )}
        </div>

        {scrollPaused && playing && activeLineIndex >= 0 && (
          <button
            type="button"
            className="resumeScrollBtn"
            onClick={() => {
              manualScrollUntilRef.current = 0;
              setScrollPaused(false);
              activeLineRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }}
          >
            ↓ Voltar ao ao vivo
          </button>
        )}
      </main>

      <footer className="roomBottomDock">
        {mode === 'edit' && (
          <div className="roomEditTray">
            <div className="roomBrushRow">
              {vocalists.map((v) => {
                const picked = brushIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`roomBrushChip ${picked ? 'active' : ''}`}
                    style={{ '--vcol': v.color }}
                    onClick={() =>
                      setBrushIds((prev) =>
                        prev.includes(v.id) ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                      )
                    }
                  >
                    <i className="vocalDot" />
                    <span>{v.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`roomBrushChip clear ${brushIds.length === 0 ? 'active' : ''}`}
                onClick={() => setBrushIds([])}
              >
                Limpar
              </button>
            </div>
            <div className="roomThumbActions">
              <button
                type="button"
                className={`miniPillBtn ${rangeMode ? 'active' : ''}`}
                onClick={() => {
                  setRangeMode((r) => !r);
                  setRangeStartIdx(null);
                }}
              >
                {rangeMode
                  ? rangeStartIdx !== null
                    ? `Toque fim (#${rangeStartIdx + 1})`
                    : 'Toque início'
                  : 'Intervalo (2x)'}
              </button>
              <button
                type="button"
                className="miniPillBtn"
                disabled={lastPaintedIdx === null || !lines[lastPaintedIdx]}
                onClick={handleApplySameLines}
              >
                Aplicar iguais
              </button>
            </div>
          </div>
        )}

        {/* Barra de reprodução fixa no polegar estilo Spotify */}
        <div className="roomPlayerBar">
          <div className="roomProgressRow">
            <span className="roomTimeLabel">{fmt(sliderTime)}</span>
            <input
              type="range"
              className="roomProgressSlider"
              aria-label="Progresso da música"
              min={0}
              max={totalDur}
              step={0.25}
              value={Math.min(totalDur, sliderTime)}
              style={{
                '--pct': `${Math.min(100, (sliderTime / totalDur) * 100)}%`,
              }}
              onChange={(e) => setDraggingTime(Number(e.target.value))}
              onPointerUp={(e) => {
                const targetTime = Number(e.currentTarget.value);
                setDraggingTime(null);
                sendTransport('SEEK', targetTime);
              }}
              onTouchEnd={(e) => {
                const targetTime = Number(e.currentTarget.value);
                setDraggingTime(null);
                sendTransport('SEEK', targetTime);
              }}
              onKeyUp={(e) => {
                const targetTime = Number(e.currentTarget.value);
                setDraggingTime(null);
                sendTransport('SEEK', targetTime);
              }}
            />
            <span className="roomTimeLabel">{fmt(totalDur)}</span>
          </div>
          <div className="roomTransportRow">
            <button
              type="button"
              className="roomStepBtn"
              onClick={() => sendTransport('RESTART', 0)}
              title="Voltar tudo para o início"
            >
              ⏮ Início
            </button>
            <button
              type="button"
              className="roomStepBtn"
              onClick={() => sendTransport('SEEK', Math.max(0, playTime - 5))}
              title="Voltar 5 segundos"
            >
              -5s
            </button>
            <button
              type="button"
              className={`roomPlayCircle ${playing ? 'playing' : ''}`}
              onClick={() => sendTransport(playing ? 'PAUSE' : 'PLAY', playTime)}
              title={playing ? 'Pausar' : 'Tocar'}
            >
              {playing ? '⏸' : '▶'}
            </button>
            <button
              type="button"
              className="roomStepBtn"
              onClick={() => sendTransport('SEEK', Math.min(totalDur, playTime + 5))}
              title="Avançar 5 segundos"
            >
              +5s
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
