import { useEffect, useMemo, useRef, useState } from 'react';
import { TUNINGS } from '../data/initialSongs.js';
import { DUNE_LABELS } from '../engine/constants.js';
import { clamp } from '../engine/noise.js';
import { getLineVocalistIds, VOCALIST_PALETTE } from '../services/lyricsService.js';
import { STEM_LABELS, STEM_ORDER } from '../services/stemAudioEngine.js';
import { LyricsStageModal } from './LyricsStageModal.jsx';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function SpaceshipIcon() {
  return (
    <svg className="goLiveShip" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5C14.8 6.2 16 10.2 16 14.2L19.5 17.4L18.2 19L14.8 17.2H9.2L5.8 19L4.5 17.4L8 14.2C8 10.2 9.2 6.2 12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="10.5" r="1.7" fill="currentColor" />
      <path d="M10.2 19.2L12 22L13.8 19.2" stroke="#F27B13" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function DuneReloadIcon() {
  return (
    <svg className="duneReloadSvg" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 12A8 8 0 1 1 17.66 6.34"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M17.8 3V6.8H14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8.4L14.2 12L12 15.6L9.8 12Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
    </svg>
  );
}

export function SongPanel({
  song,
  time,
  playing,
  speed,
  currentPassageIndex,
  markIn,
  markOut,
  metronomeOn,
  beatIndex,
  countInEnabled,
  countInLeft,
  speedTrainer,
  onClose,
  onTogglePlay,
  onChangeSpeed,
  onSeek,
  onMarkIn,
  onMarkOut,
  onSavePassage,
  onSelectPassage,
  onTogglePassagePlay,
  onRenamePassage,
  onDeletePassage,
  onUpdateSong,
  onDeleteSong,
  onToggleMetronome,
  onChangeBpm,
  onToggleCountIn,
  onUpdateSpeedTrainer,
  onSearchLyrics,
  onSelectLyricsMatch,
  onAssignLineVocalists,
  onAddVocalist,
  onRenameVocalist,
  onRemoveVocalist,
  onGoLive,
  onOpenShareRoom,
  stemsLoading,
  stemsReady,
  stemMix,
  soloStem,
  onChangeStemMix,
  onToggleStemSolo,
  onResetStemMix,
  onReprocessAudio,
  onPractice,
  onForget,
}) {
  const [activeTab, setActiveTab] = useState('passages');
  const [showNewPassage, setShowNewPassage] = useState(false);
  const [passageName, setPassageName] = useState('');
  const [editingSong, setEditingSong] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftArtist, setDraftArtist] = useState('');
  const [draftTuning, setDraftTuning] = useState('E Standard');
  const [editingPassageIdx, setEditingPassageIdx] = useState(-1);
  const [draftPassageName, setDraftPassageName] = useState('');
  const [lyricsEditMode, setLyricsEditMode] = useState(false);
  const [lyricsToolsOpen, setLyricsToolsOpen] = useState(false);
  const [brushIds, setBrushIds] = useState([]);
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeStartIdx, setRangeStartIdx] = useState(null);
  const [lastPaintedIdx, setLastPaintedIdx] = useState(null);
  const [scrollPaused, setScrollPaused] = useState(false);
  const [editingVocId, setEditingVocId] = useState(null);
  const [draftVocName, setDraftVocName] = useState('');
  const [stageOpen, setStageOpen] = useState(false);
  const [hoverInfo, setHoverInfo] = useState(null);

  const scrubbingRef = useRef(false);
  const tapTimesRef = useRef([]);
  const activeLyricRef = useRef(null);
  const manualScrollUntilRef = useRef(0);

  useEffect(() => {
    setEditingSong(false);
    setConfirmDelete(false);
    setEditingPassageIdx(-1);
    setShowNewPassage(false);
    setEditingVocId(null);
    setStageOpen(false);
    setLyricsToolsOpen(false);
    setRangeMode(false);
    setRangeStartIdx(null);
    setLastPaintedIdx(null);
    setScrollPaused(false);
    manualScrollUntilRef.current = 0;
    if (song) {
      setDraftTitle(song.title);
      setDraftArtist(song.artist);
      setDraftTuning(song.tuning || 'E Standard');
      setBrushIds(song.vocalists?.[0]?.id ? [song.vocalists[0].id] : []);
    }
  }, [song?.id]);

  // Busca letra automática na LRCLIB quando abre a aba LETRA pela primeira vez
  useEffect(() => {
    if (!song || activeTab !== 'lyrics') return;
    if (song.lyricsState?.status === 'idle') {
      onSearchLyrics(song.id, { title: song.title, artist: song.artist, duration: song.dur });
    }
  }, [song?.id, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = song?.lyricsState?.lines || [];
  const activeLineIndex = useMemo(() => {
    if (!lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (time >= lines[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lines, time]);

  useEffect(() => {
    if (activeTab === 'lyrics' && playing && activeLyricRef.current) {
      if (Date.now() >= manualScrollUntilRef.current) {
        activeLyricRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [activeTab, playing, activeLineIndex]);

  useEffect(() => {
    if (activeTab !== 'lyrics') return undefined;
    const id = setInterval(() => {
      if (manualScrollUntilRef.current > 0 && Date.now() >= manualScrollUntilRef.current) {
        manualScrollUntilRef.current = 0;
        setScrollPaused(false);
      }
    }, 500);
    return () => clearInterval(id);
  }, [activeTab]);

  if (!song) return null;

  const audioStatus = song.audioState?.status || 'NONE';
  const hasPreview = Boolean(song.audioState?.hasPreview);
  const isAudioWorking = audioStatus === 'PENDING' || audioStatus === 'PROCESSING';

  const status =
    song.minutes >= 120 && song.ago < 7
      ? 'território consolidado'
      : song.ago >= 20
      ? 'território adormecido'
      : 'em exploração';

  const currentPassage = currentPassageIndex >= 0 ? song.passages[currentPassageIndex] : null;
  const vocalistMap = new Map((song.vocalists || []).map((v) => [v.id, v]));

  let rangeStyle = { display: 'none' };
  if (markIn !== null && markOut !== null && markOut > markIn) {
    rangeStyle = {
      display: 'block',
      left: `${(markIn / song.dur) * 100}%`,
      width: `${((markOut - markIn) / song.dur) * 100}%`,
    };
  } else if (currentPassage) {
    rangeStyle = {
      display: 'block',
      left: `${(currentPassage.a / song.dur) * 100}%`,
      width: `${((currentPassage.b - currentPassage.a) / song.dur) * 100}%`,
    };
  }

  const seekFromPointer = (el, clientX) => {
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const nextTime = ratio * song.dur;
    onSeek(nextTime);
    setHoverInfo({ sec: nextTime, pct: ratio * 100 });
  };

  const updateHover = (el, clientX) => {
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    setHoverInfo({ sec: ratio * song.dur, pct: ratio * 100 });
  };

  const handleSave = () => {
    const saved = onSavePassage(passageName.trim());
    if (saved) {
      setPassageName('');
      setShowNewPassage(false);
    }
  };

  const handleSaveSongEdit = () => {
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) return;
    const cleanArtist = draftArtist.trim() || 'Artista não identificado';
    onUpdateSong(song.id, {
      title: cleanTitle,
      artist: cleanArtist,
      tuning: draftTuning,
    });
    setEditingSong(false);
  };

  const handleCycleTuning = () => {
    const current = song.tuning || 'E Standard';
    const idx = TUNINGS.indexOf(current);
    const next = TUNINGS[(idx + 1) % TUNINGS.length];
    onUpdateSong(song.id, { tuning: next });
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const prev = tapTimesRef.current.filter((t) => now - t < 2400);
    prev.push(now);
    tapTimesRef.current = prev.slice(-6);
    if (prev.length >= 2) {
      const diffs = [];
      for (let i = 1; i < prev.length; i++) diffs.push(prev[i] - prev[i - 1]);
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const nextBpm = Math.round(clamp(60000 / avgMs, 40, 240));
      onChangeBpm(song.id, nextBpm);
    }
  };

  const lyricsStatus = song.lyricsState?.status || 'idle';
  const lyricsMatches = song.lyricsState?.matches || [];

  return (
    <>
      <div id="panel">
        <div className="panelHead">
          <div className="panelTitleCol">
            <div className="panelEyebrowRow">
              <span className="panelEyebrow">TERRITÓRIO</span>
              {song.youtubeUrl && <span className="ytMiniTag">YOUTUBE</span>}
            </div>
            <h2>{song.title}</h2>
            <div className="sub">{song.artist}</div>
          </div>
          <div className="panelHeadActions">
            <button
              type="button"
              className="goLiveBtn"
              onClick={() => onGoLive(song)}
              title="Iniciar Sala Ao Vivo sincronizada para a banda (Fase 2)"
            >
              <SpaceshipIcon />
              <span>GO LIVE</span>
            </button>
            <button
              type="button"
              className="iconBtn"
              title="Editar título, artista e afinação"
              onClick={() => {
                setConfirmDelete(false);
                setDraftTitle(song.title);
                setDraftArtist(song.artist);
                setDraftTuning(song.tuning || 'E Standard');
                setEditingSong((e) => !e);
              }}
            >
              ✎
            </button>
            <button
              type="button"
              className="iconBtn danger"
              title="Remover território do mapa"
              onClick={() => {
                setEditingSong(false);
                setConfirmDelete((c) => !c);
              }}
            >
              🗑
            </button>
            <button id="close" className="iconBtn" type="button" aria-label="Fechar" onClick={onClose}>
              ×
            </button>
          </div>
        </div>

        {editingSong && (
          <div className="editSongBox">
            <input
              className="metaInput"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Título da música"
            />
            <div className="editSongRow">
              <input
                className="metaInput"
                value={draftArtist}
                onChange={(e) => setDraftArtist(e.target.value)}
                placeholder="Artista"
              />
              <select
                className="metaSelect"
                value={draftTuning}
                onChange={(e) => setDraftTuning(e.target.value)}
                aria-label="Afinação"
              >
                {TUNINGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="editSongRow">
              <button type="button" className="action primary" onClick={handleSaveSongEdit}>
                Salvar dados
              </button>
              <button type="button" className="action" onClick={() => setEditingSong(false)}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {confirmDelete && (
          <div className="deleteConfirmBar">
            <span>Remover território do mapa?</span>
            <div className="editSongRow">
              <button type="button" className="action primary" onClick={() => onDeleteSong(song.id)}>
                Remover
              </button>
              <button type="button" className="action" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        <div className="panelTags compact">
          <span className="tag">
            {song.practicedSeconds > 0 && song.practicedSeconds < 60
              ? `${song.practicedSeconds}s`
              : `${Math.floor(song.minutes || 0)} min`}
          </span>
          <span className="tag">{song.ago ? `há ${song.ago}d` : 'hoje'}</span>
          <span className="tag">{status}</span>
          <button type="button" className="tag clickable" onClick={handleCycleTuning} title="Alternar afinação">
            {song.tuning || 'E Standard'}
          </button>
          <span className="tag">{DUNE_LABELS[song.morphology] || 'FORMAÇÃO EÓLICA'}</span>
        </div>

        {/* Player fixo enxuto com navegação precisa (mouse, hover e setas ←/→) */}
        <div className="timelineWrap">
          {hoverInfo && (
            <div className="timelineHoverTip" style={{ left: `${hoverInfo.pct}%` }}>
              {fmt(hoverInfo.sec)}
            </div>
          )}
          <div
            id="timeline"
            tabIndex={0}
            role="slider"
            aria-label="Linha do tempo da música"
            aria-valuemin={0}
            aria-valuemax={Math.round(song.dur)}
            aria-valuenow={Math.round(time)}
            title="Clique, arraste ou use as setas ← / → (Shift para 5s)"
            onPointerDown={(e) => {
              e.currentTarget.focus();
              scrubbingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              seekFromPointer(e.currentTarget, e.clientX);
            }}
            onPointerMove={(e) => {
              if (scrubbingRef.current) seekFromPointer(e.currentTarget, e.clientX);
              else updateHover(e.currentTarget, e.clientX);
            }}
            onPointerLeave={() => {
              if (!scrubbingRef.current) setHoverInfo(null);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
              setHoverInfo(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                e.stopPropagation();
                const step = e.shiftKey ? 5 : 1;
                const delta = e.key === 'ArrowRight' ? step : -step;
                onSeek(clamp(time + delta, 0, song.dur));
              }
            }}
          >
            {song.passages.map((p, i) => (
              <div
                key={`${p.n}-${i}`}
                className={`timelineBlock ${currentPassageIndex === i ? 'active' : ''}`}
                style={{
                  left: `${(p.a / song.dur) * 100}%`,
                  width: `${Math.max(1.2, ((p.b - p.a) / song.dur) * 100)}%`,
                }}
                title={`${p.n} (${fmt(p.a)} – ${fmt(p.b)})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectPassage(i);
                }}
              />
            ))}
            <div id="range" style={rangeStyle} />
            {hoverInfo && <div className="timelineHoverLine" style={{ left: `${hoverInfo.pct}%` }} />}
            <div id="playhead" style={{ left: `${(time / song.dur) * 100}%` }} />
          </div>
        </div>

        <div id="clock">
          <span className="clockText">
            {fmt(time)} / {fmt(song.dur)}
            {currentPassage ? ` · ${currentPassage.n}` : ''}
          </span>
          <div className="clockRight">
            {countInLeft > 0 && <span className="countInBadge">COUNT-IN · {countInLeft}</span>}
            <div className="nudgeGroup" title="Ajuste fino (±1s / ±5s ou setas ←/→)">
              {[-5, -1, 1, 5].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="nudgeBtn"
                  onClick={() => onSeek(clamp(time + d, 0, song.dur))}
                >
                  {d > 0 ? `+${d}s` : `${d}s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="panelActions compactPlay">
          <button
            className="action primary"
            id="play"
            type="button"
            onClick={onTogglePlay}
            title="Tocar ou pausar a música inteira"
          >
            {playing && currentPassageIndex === -1 ? 'Ⅱ \u00A0Pausar' : '▶ \u00A0Tocar'}
          </button>
          {[0.5, 0.75, 1].map((v) => (
            <button
              key={v}
              type="button"
              className={`action speed ${Math.abs(v - speed) < 0.01 ? 'active' : ''}`}
              onClick={() => onChangeSpeed(v)}
            >
              {Math.round(v * 100)}%
            </button>
          ))}
          {speedTrainer.enabled && speed < 1 && (
            <span className="speedLiveBadge">{Math.round(speed * 100)}% ↑</span>
          )}
        </div>

        {/* Navegação por abas para evitar sobrecarga visual */}
        <div className="panelTabs" role="tablist" aria-label="Modos da faixa">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'passages'}
            className={`panelTab ${activeTab === 'passages' ? 'active' : ''}`}
            onClick={() => setActiveTab('passages')}
          >
            TRECHOS <small>{song.passages.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rhythm'}
            className={`panelTab ${activeTab === 'rhythm' ? 'active' : ''}`}
            onClick={() => setActiveTab('rhythm')}
          >
            RITMO <small>{song.bpm || 120}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lyrics'}
            className={`panelTab ${activeTab === 'lyrics' ? 'active' : ''}`}
            onClick={() => setActiveTab('lyrics')}
          >
            LETRA {lines.length > 0 && <small>{lines.length}</small>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stems'}
            className={`panelTab ${activeTab === 'stems' ? 'active' : ''}`}
            onClick={() => setActiveTab('stems')}
          >
            FAIXAS
            {isAudioWorking && <span className="tabPulseDot" aria-label="Processando" />}
            {isAudioWorking && hasPreview && <small>MP3</small>}
            {audioStatus === 'READY' && <small>6</small>}
          </button>
        </div>

        {/* ABA 1: TRECHOS */}
        {activeTab === 'passages' && (
          <div className="tabBody">
            <div className="sectionLabel compactTop">
              <span>Trechos salvos</span>
              <button
                type="button"
                className={`miniPillBtn ${showNewPassage ? 'active' : ''}`}
                onClick={() => setShowNewPassage((v) => !v)}
              >
                {showNewPassage ? 'Fechar' : '+ Novo trecho'}
              </button>
            </div>

            {showNewPassage && (
              <div className="newPassageBox">
                <div className="panelActions markRow">
                  <button className="action" id="markIn" type="button" onClick={onMarkIn}>
                    {markIn !== null ? `Início · ${fmt(markIn)}` : 'Marcar início'}
                  </button>
                  <button className="action" id="markOut" type="button" onClick={onMarkOut}>
                    {markOut !== null ? `Fim · ${fmt(markOut)}` : 'Marcar fim'}
                  </button>
                </div>
                <div className="panelActions markRow">
                  <input
                    id="nameInput"
                    placeholder="Ex.: Refrão 02"
                    maxLength={36}
                    value={passageName}
                    onChange={(e) => setPassageName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSave();
                    }}
                  />
                  <button className="action primary" id="savePassage" type="button" onClick={handleSave}>
                    Salvar
                  </button>
                </div>
              </div>
            )}

            <div id="passages">
              {song.passages.length > 0 ? (
                song.passages.map((p, i) => (
                  <div
                    key={`${p.n}-${i}`}
                    className={`passage ${currentPassageIndex === i ? 'on' : ''}`}
                    onClick={() => {
                      if (editingPassageIdx !== i) onSelectPassage(i);
                    }}
                  >
                    <div className="passageMain">
                      {editingPassageIdx === i ? (
                        <input
                          className="metaInput"
                          autoFocus
                          value={draftPassageName}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftPassageName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onRenamePassage(i, draftPassageName.trim() || p.n);
                              setEditingPassageIdx(-1);
                            } else if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingPassageIdx(-1);
                            }
                          }}
                          onBlur={() => {
                            onRenamePassage(i, draftPassageName.trim() || p.n);
                            setEditingPassageIdx(-1);
                          }}
                        />
                      ) : (
                        <>
                          <span className="passageName">{p.n}</span>
                          <span className="passageTime">
                            {fmt(p.a)} – {fmt(p.b)}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="passageTools" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={`miniAction playMini ${currentPassageIndex === i && playing ? 'active' : ''}`}
                        title={currentPassageIndex === i && playing ? 'Pausar trecho' : 'Tocar trecho em loop'}
                        onClick={() => onTogglePassagePlay(i)}
                      >
                        {currentPassageIndex === i && playing ? 'Ⅱ' : '▶'}
                      </button>
                      <button
                        type="button"
                        className="miniAction"
                        title="Renomear trecho"
                        onClick={() => {
                          setEditingPassageIdx(i);
                          setDraftPassageName(p.n);
                        }}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="miniAction"
                        title="Excluir trecho"
                        onClick={() => onDeletePassage(i)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty">Nenhum trecho marcado. Clique em “+ Novo trecho” para criar um loop.</div>
              )}
            </div>

            {import.meta.env.DEV && onPractice && onForget && (
              <div className="simulation">
                <div className="sectionLabel">
                  Simulação do mapa <small>DEV · visual local</small>
                </div>
                <div className="panelActions">
                  <button className="action" id="practice" type="button" onClick={onPractice}>
                    +30 min prática
                  </button>
                  <button className="action" id="forget" type="button" onClick={onForget}>
                    +10 dias sem tocar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 2: RITMO (Metrônomo + Count-in + Speed Trainer) */}
        {activeTab === 'rhythm' && (
          <div className="tabBody rhythmTab">
            <div className="rhythmCard">
              <div className="rhythmHead">
                <div>
                  <div className="rhythmLabel">METRÔNOMO · THUMPER SYNC</div>
                  <div className="bpmBig">
                    {song.bpm || 120} <small>BPM</small>
                  </div>
                </div>
                <button
                  type="button"
                  className={`action ${metronomeOn ? 'primary' : ''}`}
                  onClick={onToggleMetronome}
                >
                  {metronomeOn ? 'ATIVO' : 'LIGAR'}
                </button>
              </div>

              <div className="beatDots" aria-hidden="true">
                {[0, 1, 2, 3].map((b) => (
                  <span
                    key={b}
                    className={`beatDot ${b === 0 ? 'accent' : ''} ${metronomeOn && beatIndex % 4 === b ? 'lit' : ''}`}
                  />
                ))}
              </div>

              <div className="bpmControls">
                <button type="button" className="miniAction" onClick={() => onChangeBpm(song.id, (song.bpm || 120) - 2)}>
                  -
                </button>
                <input
                  type="range"
                  min={40}
                  max={220}
                  value={song.bpm || 120}
                  onChange={(e) => onChangeBpm(song.id, Number(e.target.value))}
                  aria-label="BPM"
                />
                <button type="button" className="miniAction" onClick={() => onChangeBpm(song.id, (song.bpm || 120) + 2)}>
                  +
                </button>
                <button type="button" className="action tapBtn" onClick={handleTapTempo}>
                  TAP
                </button>
              </div>
            </div>

            <div className="rhythmCard">
              <label className="toggleRow">
                <span>
                  <strong>Count-in (4 batidas)</strong>
                  <small>Conta 1-2-3-4 antes de tocar ou reiniciar o loop</small>
                </span>
                <input type="checkbox" checked={countInEnabled} onChange={onToggleCountIn} />
              </label>

              <label className="toggleRow">
                <span>
                  <strong>Speed Trainer (+5%)</strong>
                  <small>Sobe a velocidade automaticamente a cada {speedTrainer.everyLoops} voltas até 100%</small>
                </span>
                <input
                  type="checkbox"
                  checked={speedTrainer.enabled}
                  onChange={() => onUpdateSpeedTrainer({ enabled: !speedTrainer.enabled, loopCount: 0 })}
                />
              </label>

              {speedTrainer.enabled && (
                <div className="trainerOpts">
                  <span>A cada:</span>
                  {[2, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`miniPillBtn ${speedTrainer.everyLoops === n ? 'active' : ''}`}
                      onClick={() => onUpdateSpeedTrainer({ everyLoops: n, loopCount: 0 })}
                    >
                      {n} loops
                    </button>
                  ))}
                  <span className="trainerProgress">
                    volta {speedTrainer.loopCount}/{speedTrainer.everyLoops}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 3: LETRA 2.0 (Leitura limpa + Edição combinável + Sala compartilhada) */}
        {activeTab === 'lyrics' && (
          <div className="tabBody lyricsTab">
            <div className="lyricsToolbar">
              <div className="lyricsModeSwitch" role="group" aria-label="Modo da letra">
                <button
                  type="button"
                  className={`miniPillBtn ${!lyricsEditMode ? 'active' : ''}`}
                  onClick={() => {
                    setLyricsEditMode(false);
                    setRangeMode(false);
                    setRangeStartIdx(null);
                  }}
                >
                  Leitura
                </button>
                <button
                  type="button"
                  className={`miniPillBtn ${lyricsEditMode ? 'active' : ''}`}
                  onClick={() => setLyricsEditMode(true)}
                >
                  Editar vozes
                </button>
              </div>

              <div className="lyricsToolBtns">
                <button
                  type="button"
                  className="miniPillBtn"
                  onClick={() => onOpenShareRoom(song)}
                  title="Abrir código/link da sala para a banda marcar no celular"
                >
                  {song.shareCode ? `Sala ${song.shareCode}` : 'Sala'}
                </button>
                {lines.length > 0 && (
                  <button
                    type="button"
                    className="iconBtn"
                    title="Expandir Teleprompter (Modo Palco)"
                    onClick={() => setStageOpen(true)}
                  >
                    ⤢
                  </button>
                )}
                <button
                  type="button"
                  className={`iconBtn ${lyricsToolsOpen ? 'active' : ''}`}
                  title="Ajustes da letra e busca LRCLIB"
                  onClick={() => setLyricsToolsOpen((v) => !v)}
                >
                  ⚙
                </button>
              </div>
            </div>

            {lyricsToolsOpen && (
              <div className="lyricsSettingsDrawer">
                <div className="lyricsSettingsRow">
                  <span className="lyricsSourceTag">
                    {lyricsStatus === 'loading'
                      ? 'BUSCANDO NA LRCLIB...'
                      : song.lyricsState?.isSynced
                      ? `${song.lyricsState?.source || 'LRCLIB'} · SYNC`
                      : lines.length
                      ? `${song.lyricsState?.source || 'LRCLIB'} · TEXTO`
                      : 'SEM LETRA'}
                  </span>
                  <button
                    type="button"
                    className={`duneReloadBtn ${lyricsStatus === 'loading' ? 'spinning' : ''}`}
                    title="Search again — buscar letra novamente na LRCLIB"
                    onClick={() => onSearchLyrics(song.id, { title: song.title, artist: song.artist, duration: song.dur })}
                    disabled={lyricsStatus === 'loading'}
                  >
                    <DuneReloadIcon />
                    <span>Search again</span>
                  </button>
                </div>
                {lyricsMatches.length > 1 && (
                  <select
                    className="metaSelect lyricsMatchSelect"
                    value={song.lyricsState?.selectedMatchId || ''}
                    onChange={(e) => onSelectLyricsMatch(song.id, Number(e.target.value))}
                    aria-label="Escolher versão da letra"
                  >
                    {lyricsMatches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.isSynced ? '● LRC' : '○ Texto'} · {m.trackName} ({fmt(m.duration)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {lyricsEditMode && (
              <>
                <div className="vocalistBar">
                  {(song.vocalists || []).map((v) => {
                    const isPicked = brushIds.includes(v.id);
                    return (
                      <div
                        key={v.id}
                        className={`vocalChip ${isPicked ? 'active' : ''}`}
                        style={{ '--vcol': v.color }}
                        onClick={() =>
                          setBrushIds((prev) =>
                            prev.includes(v.id) ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                          )
                        }
                        title="Clique para combinar este vocalista no pincel"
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
                                onRenameVocalist(song.id, v.id, draftVocName.trim() || v.name);
                                setEditingVocId(null);
                              } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingVocId(null);
                              }
                            }}
                            onBlur={() => {
                              onRenameVocalist(song.id, v.id, draftVocName.trim() || v.name);
                              setEditingVocId(null);
                            }}
                          />
                        ) : (
                          <span>{v.name}</span>
                        )}
                        <button
                          type="button"
                          className="vocalEditBtn"
                          title="Renomear vocalista"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingVocId(v.id);
                            setDraftVocName(v.name);
                          }}
                        >
                          ✎
                        </button>
                        {(song.vocalists || []).length > 1 && (
                          <button
                            type="button"
                            className="vocalDel"
                            title="Remover vocalista"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveVocalist(song.id, v.id);
                              setBrushIds((prev) => prev.filter((id) => id !== v.id));
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    className={`vocalChip clear ${(song.vocalists || []).length > 0 && brushIds.length === (song.vocalists || []).length ? 'active' : ''}`}
                    onClick={() => setBrushIds((song.vocalists || []).map((v) => v.id))}
                    title="Selecionar todos os vocalistas no pincel"
                  >
                    Todos
                  </button>

                  <button
                    type="button"
                    className={`vocalChip clear ${brushIds.length === 0 ? 'active' : ''}`}
                    onClick={() => setBrushIds([])}
                    title="Modo apagar marcações ao clicar"
                  >
                    Limpar
                  </button>

                  {(song.vocalists || []).length < VOCALIST_PALETTE.length && (
                    <button
                      type="button"
                      className="miniPillBtn"
                      onClick={() => {
                        const newId = onAddVocalist(song.id);
                        if (newId) setBrushIds((prev) => [...prev, newId]);
                      }}
                      title="Adicionar vocalista"
                    >
                      + Vocal
                    </button>
                  )}
                </div>

                <div className="lyricsEditActionsRow">
                  <button
                    type="button"
                    className={`miniPillBtn ${rangeMode ? 'active' : ''}`}
                    onClick={() => {
                      setRangeMode((r) => !r);
                      setRangeStartIdx(null);
                    }}
                    title="Toque em uma linha de início e depois na linha final para pintar tudo"
                  >
                    {rangeMode
                      ? rangeStartIdx !== null
                        ? `Fim do intervalo (início #${rangeStartIdx + 1})`
                        : 'Toque no início do trecho'
                      : 'Intervalo (2 toques)'}
                  </button>
                  {lastPaintedIdx !== null && lines[lastPaintedIdx] && (
                    <button
                      type="button"
                      className="miniPillBtn"
                      onClick={() => {
                        const baseLine = lines[lastPaintedIdx];
                        const key = baseLine.text.trim().toLowerCase();
                        const matchingIds = lines
                          .filter((l) => l.text.trim().toLowerCase() === key)
                          .map((l) => l.id);
                        const baseVocs = getLineVocalistIds(baseLine);
                        onAssignLineVocalists(song.id, matchingIds, 'SET', baseVocs);
                      }}
                      title="Copia a marcação do último verso clicado para versos idênticos (ex.: refrão)"
                    >
                      Aplicar em iguais
                    </button>
                  )}
                </div>
              </>
            )}

            {lyricsStatus === 'error' && (
              <div className="empty">Não foi possível consultar a LRCLIB agora. Abra ⚙ e tente “Search again”.</div>
            )}

            {lyricsStatus !== 'loading' && lyricsStatus !== 'error' && !lines.length && (
              <div className="empty">
                Nenhuma letra encontrada para “{song.title}”. Edite o título/artista acima e tente Search again em ⚙.
              </div>
            )}

            {lines.length > 0 && (() => {
              const nextLine = activeLineIndex + 1 < lines.length ? lines[activeLineIndex + 1] : null;
              const gapToNext = nextLine ? nextLine.time - time : null;
              const showCue =
                !lyricsEditMode &&
                playing &&
                nextLine &&
                gapToNext !== null &&
                gapToNext > 0.2 &&
                gapToNext <= 5.5 &&
                (activeLineIndex < 0 || nextLine.time - (lines[activeLineIndex]?.time || 0) > 4.2);

              return (
                <div className="lyricsListWrap">
                  <div
                    className={`lyricsList ${lyricsEditMode ? 'editMode' : 'readMode'}`}
                    onWheel={() => {
                      manualScrollUntilRef.current = Date.now() + 4500;
                      setScrollPaused(true);
                    }}
                    onTouchMove={() => {
                      manualScrollUntilRef.current = Date.now() + 4500;
                      setScrollPaused(true);
                    }}
                  >
                    {lines.map((ln, idx) => {
                      const isActive = idx === activeLineIndex;
                      const isNext = idx === activeLineIndex + 1;
                      const isPast = !lyricsEditMode && activeLineIndex >= 0 && idx < activeLineIndex;
                      const lineVocIds = getLineVocalistIds(ln);
                      const lineVocs = lineVocIds.map((id) => vocalistMap.get(id)).filter(Boolean);
                      const primaryCol = lineVocs[0]?.color || '#F2A81D';
                      const cueThis = showCue && isNext;
                      const isRangeAnchor = rangeMode && rangeStartIdx === idx;

                      const handleLineClick = (e) => {
                        if (!lyricsEditMode) {
                          onSeek(ln.time);
                          return;
                        }
                        if (rangeMode) {
                          if (rangeStartIdx === null) {
                            setRangeStartIdx(idx);
                          } else {
                            const lo = Math.min(rangeStartIdx, idx);
                            const hi = Math.max(rangeStartIdx, idx);
                            const rangeIds = lines.slice(lo, hi + 1).map((l) => l.id);
                            onAssignLineVocalists(song.id, rangeIds, brushIds.length ? 'SET' : 'SET', brushIds);
                            setLastPaintedIdx(idx);
                            setRangeStartIdx(null);
                            setRangeMode(false);
                          }
                          return;
                        }
                        if (e.shiftKey && lastPaintedIdx !== null) {
                          const lo = Math.min(lastPaintedIdx, idx);
                          const hi = Math.max(lastPaintedIdx, idx);
                          const rangeIds = lines.slice(lo, hi + 1).map((l) => l.id);
                          onAssignLineVocalists(song.id, rangeIds, 'SET', brushIds);
                          setLastPaintedIdx(idx);
                          return;
                        }
                        onAssignLineVocalists(song.id, [ln.id], brushIds.length ? 'TOGGLE' : 'SET', brushIds);
                        setLastPaintedIdx(idx);
                      };

                      return (
                        <div
                          key={ln.id}
                          ref={isActive ? activeLyricRef : null}
                          className={`lyricRow ${isActive ? 'active' : ''} ${isNext ? 'nextUp' : ''} ${isPast ? 'past' : ''} ${lineVocs.length ? 'tagged' : ''} ${isRangeAnchor ? 'rangeAnchor' : ''}`}
                          style={lineVocs.length ? { '--lcol': primaryCol } : undefined}
                          onClick={handleLineClick}
                          title={
                            lyricsEditMode
                              ? 'Toque para marcar/alternar · Shift+Clique para intervalo · Clique no tempo para ouvir'
                              : 'Clique para ir até este verso'
                          }
                        >
                          <span className="vocalStrips" aria-hidden="true">
                            {lineVocs.length ? (
                              lineVocs.map((v) => <i key={v.id} style={{ background: v.color }} />)
                            ) : (
                              <i className="emptyStrip" />
                            )}
                          </span>

                          <div className="lyricRowMain">
                            <span className="lyricText">{ln.text}</span>
                            {cueThis && (
                              <div className="entryCueBar compact">
                                <span
                                  className="entryCueFill"
                                  style={{
                                    width: `${Math.min(100, Math.max(8, (1 - gapToNext / 5.5) * 100))}%`,
                                    background: primaryCol,
                                  }}
                                />
                                <span className="entryCueLabel">entra em {Math.ceil(gapToNext)}s</span>
                              </div>
                            )}
                          </div>

                          {lineVocs.length > 0 && (
                            <span className="lyricVocDots" title={lineVocs.map((v) => v.name).join(' + ')}>
                              {lyricsEditMode
                                ? lineVocs.map((v) => (
                                    <span key={v.id} className="lyricVocBadge" style={{ '--tcol': v.color }}>
                                      {v.name}
                                    </span>
                                  ))
                                : lineVocs.map((v) => <i key={v.id} className="lyricMiniDot" style={{ background: v.color }} />)}
                            </span>
                          )}

                          <button
                            type="button"
                            className="lyricTime"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSeek(ln.time);
                            }}
                          >
                            {fmt(ln.time)}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {scrollPaused && activeLineIndex >= 0 && (
                    <button
                      type="button"
                      className="resumeScrollBtn compact"
                      onClick={() => {
                        manualScrollUntilRef.current = 0;
                        setScrollPaused(false);
                        activeLyricRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                      }}
                    >
                      ↓ Voltar para verso atual
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* ABA 4: FAIXAS (6 STEMS) */}
        {activeTab === 'stems' && (
          <div className="tabBody">
            <div className="sectionLabel compactTop">
              <span>Separador IA ({song.audioState?.model || 'htdemucs_6s'})</span>
              {audioStatus === 'READY' && (
                <div className="lyricsToolBtns">
                  {song.youtubeUrl && (
                    <button
                      type="button"
                      className="miniPillBtn"
                      title="Reprocessar áudio, gerar preview MP3 e realinhar letra com Whisper"
                      onClick={() => onReprocessAudio(song.id)}
                    >
                      Reprocessar
                    </button>
                  )}
                  <button type="button" className="miniPillBtn" onClick={onResetStemMix}>
                    Resetar mix
                  </button>
                </div>
              )}
            </div>

            {!song.youtubeUrl && audioStatus === 'NONE' && (
              <div className="empty">Adicione um link do YouTube para baixar e separar as 6 faixas da música.</div>
            )}

            {song.youtubeUrl && audioStatus === 'NONE' && (
              <div className="audioStatusBanner">
                <span>Áudio ainda não processado.</span>
                <button type="button" className="miniPillBtn active" onClick={() => onReprocessAudio(song.id)}>
                  Separar 6 faixas
                </button>
              </div>
            )}

            {isAudioWorking && hasPreview && (
              <div className="audioStatusBanner preview">
                <span className="tabPulseDot" />
                <span>
                  {stemsLoading && !stemsReady
                    ? 'Carregando áudio MP3 normal para o player...'
                    : 'Áudio MP3 normal pronto! Dê Play acima enquanto a IA separa as 6 faixas.'}
                </span>
              </div>
            )}

            {isAudioWorking && !hasPreview && (
              <div className="audioStatusBanner working">
                <span className="tabPulseDot" />
                <span>
                  {audioStatus === 'PENDING'
                    ? 'Na fila do worker para baixar e separar...'
                    : 'Baixando áudio do YouTube para liberar reprodução e separar 6 faixas...'}
                </span>
              </div>
            )}

            {audioStatus === 'FAILED' && (
              <div className="audioStatusBanner error">
                <span>{song.audioState?.errorMessage || 'Falha ao separar faixas do YouTube.'}</span>
                <button type="button" className="miniPillBtn" onClick={() => onReprocessAudio(song.id)}>
                  Tentar novamente
                </button>
              </div>
            )}

            {audioStatus === 'READY' && (
              <>
                {stemsLoading && !stemsReady ? (
                  <div className="audioStatusBanner working">
                    <span className="tabPulseDot" />
                    <span>Carregando faixas do MinIO para o player...</span>
                  </div>
                ) : (
                  <div className="stemMixerList">
                    {STEM_ORDER.map((stemKey) => {
                      const entry = stemMix?.[stemKey] || { vol: 1, muted: false };
                      const isSolo = soloStem === stemKey;
                      const isDimmed = (soloStem && !isSolo) || entry.muted;
                      return (
                        <div key={stemKey} className={`stemRow ${isDimmed ? 'dimmed' : ''}`}>
                          <span className="stemLabel">{STEM_LABELS[stemKey] || stemKey}</span>
                          <input
                            type="range"
                            min={0}
                            max={1.25}
                            step={0.05}
                            value={entry.vol}
                            className="stemVolSlider"
                            aria-label={`Volume ${STEM_LABELS[stemKey] || stemKey}`}
                            onChange={(e) => onChangeStemMix(stemKey, { vol: Number(e.target.value), muted: false })}
                          />
                          <button
                            type="button"
                            className={`stemFlagBtn ${entry.muted ? 'activeMute' : ''}`}
                            title="Mutar faixa"
                            onClick={() => onChangeStemMix(stemKey, { muted: !entry.muted })}
                          >
                            M
                          </button>
                          <button
                            type="button"
                            className={`stemFlagBtn ${isSolo ? 'activeSolo' : ''}`}
                            title="Solar faixa"
                            onClick={() => onToggleStemSolo(stemKey)}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <LyricsStageModal
        open={stageOpen}
        song={song}
        time={time}
        playing={playing}
        activeLineIndex={activeLineIndex}
        onClose={() => setStageOpen(false)}
        onTogglePlay={onTogglePlay}
        onSeek={onSeek}
      />
    </>
  );
}
