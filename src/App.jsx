import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hud } from './components/Hud.jsx';
import { LoadingScreen } from './components/LoadingScreen.jsx';
import { MapLabels } from './components/MapLabels.jsx';
import { SearchDock } from './components/SearchDock.jsx';
import { SolarControl } from './components/SolarControl.jsx';
import { SongPanel } from './components/SongPanel.jsx';
import { TerritoryIndex } from './components/TerritoryIndex.jsx';
import { Toast } from './components/Toast.jsx';
import { createDuneEngine } from './engine/DuneEngine.js';
import { clamp } from './engine/noise.js';
import { DEFAULT_SOLAR_HOUR } from './engine/solar.js';
import { parseLrc, parsePlainLyrics, searchLrclibLyrics, VOCALIST_PALETTE } from './services/lyricsService.js';
import { playMetronomeClick } from './services/metronomeService.js';
import { createPlayerAdapter } from './services/playerAdapter.js';
import { createSongRecord, getInitialSongs } from './services/songService.js';

export default function App() {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const toastTimerRef = useRef(null);
  const countInTimerRef = useRef(null);
  const onLoopWrapRef = useRef(null);

  const [songs, setSongs] = useState(() => getInitialSongs());
  const [selectedId, setSelectedId] = useState(null);
  const [currentPassageIndex, setCurrentPassageIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const timeRef = useRef(0);
  timeRef.current = time;
  const [markIn, setMarkIn] = useState(null);
  const [markOut, setMarkOut] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [solarHour, setSolarHour] = useState(DEFAULT_SOLAR_HOUR);
  const [solarAuto, setSolarAuto] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  const [immersed, setImmersed] = useState(false);
  const [toast, setToast] = useState({ message: '', visible: false });

  // Estado da Fase 1: Metrônomo Web Audio, Count-in e Speed Trainer
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [beatIndex, setBeatIndex] = useState(0);
  const [countInEnabled, setCountInEnabled] = useState(false);
  const [countInLeft, setCountInLeft] = useState(0);
  const [speedTrainer, setSpeedTrainer] = useState({ enabled: false, everyLoops: 2, loopCount: 0 });

  const player = useMemo(() => createPlayerAdapter(engineRef), []);
  const selectedSong = useMemo(() => songs.find((s) => s.id === selectedId) || null, [songs, selectedId]);

  const showToast = useCallback((message) => {
    setToast({ message, visible: true });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 2400);
  }, []);

  const cancelCountIn = useCallback(() => {
    clearTimeout(countInTimerRef.current);
    setCountInLeft(0);
  }, []);

  const handleSelectSong = useCallback(
    (songId) => {
      cancelCountIn();
      setSelectedId(songId);
      setCurrentPassageIndex(-1);
      setTime(0);
      setPlaying(false);
      setMarkIn(null);
      setMarkOut(null);
      setImmersed(false);
      setSpeedTrainer((st) => ({ ...st, loopCount: 0 }));
      if (engineRef.current) {
        engineRef.current.selectSong(songId, true);
        engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1, time: 0 });
      }
    },
    [cancelCountIn]
  );

  const handleClosePanel = useCallback(() => {
    cancelCountIn();
    setSelectedId(null);
    setCurrentPassageIndex(-1);
    setPlaying(false);
    setMetronomeOn(false);
    if (engineRef.current) {
      engineRef.current.selectSong(null, false);
      engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1, metronomeActive: false });
      engineRef.current.focusOverview(true);
    }
  }, [cancelCountIn]);

  const startCountInThenPlay = useCallback(
    (bpmVal, currentSpeedVal) => {
      cancelCountIn();
      setPlaying(false);
      const stepMs = Math.max(180, Math.round(60000 / (clamp(bpmVal || 120, 40, 240) * (currentSpeedVal || 1))));
      let left = 4;
      setCountInLeft(left);
      playMetronomeClick({ countIn: true });

      const tick = () => {
        left -= 1;
        if (left > 0) {
          setCountInLeft(left);
          playMetronomeClick({ countIn: true });
          countInTimerRef.current = setTimeout(tick, stepMs);
        } else {
          setCountInLeft(0);
          setPlaying(true);
        }
      };
      countInTimerRef.current = setTimeout(tick, stepMs);
    },
    [cancelCountIn]
  );

  useEffect(() => {
    onLoopWrapRef.current = () => {
      if (speedTrainer.enabled && speed < 1) {
        const nextCount = speedTrainer.loopCount + 1;
        if (nextCount >= speedTrainer.everyLoops) {
          const nextSpeed = Math.min(1, Number((speed + 0.05).toFixed(2)));
          setSpeed(nextSpeed);
          setSpeedTrainer((st) => ({ ...st, loopCount: 0 }));
          showToast(`Speed Trainer: velocidade subiu para ${Math.round(nextSpeed * 100)}%`);
        } else {
          setSpeedTrainer((st) => ({ ...st, loopCount: nextCount }));
        }
      }
      if (countInEnabled && selectedSong) {
        startCountInThenPlay(selectedSong.bpm, speed);
      }
    };
  }, [speedTrainer, speed, countInEnabled, selectedSong, showToast, startCountInThenPlay]);

  // Monta o motor Three.js imperativo direto na cena de abertura do Thumper e limpa tudo no unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let readyTimer = 0;

    const engine = createDuneEngine(container, {
      onSelectSong: (songId) => {
        handleSelectSong(songId);
      },
      onTimeUpdate: (songId, nextTime, nextMinutes) => {
        setTime(nextTime);
        setSongs((prev) =>
          prev.map((s) =>
            s.id === songId && Math.abs(s.minutes - nextMinutes) >= 0.05 ? { ...s, minutes: nextMinutes } : s
          )
        );
      },
      onLoopWrap: () => {
        if (onLoopWrapRef.current) onLoopWrapRef.current();
      },
      onSolarHourUpdate: (nextHour) => {
        setSolarHour(nextHour);
      },
      onReady: () => {
        if (cancelled) return;
        setSceneReady(true);
        readyTimer = setTimeout(() => {
          if (cancelled) return;
          setLoaded(true);
          engine.finishIntro();
        }, 3900);
      },
    });

    engineRef.current = engine;
    engine.syncSongs(songs);
    engine.start();

    return () => {
      cancelled = true;
      clearTimeout(readyTimer);
      clearTimeout(toastTimerRef.current);
      clearTimeout(countInTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincroniza estado de playback e BPM com o motor 3D (e futuro YouTube / Web Audio).
  useEffect(() => {
    player.sync({
      playing,
      speed,
      currentPassageIndex,
      bpm: selectedSong?.bpm || 120,
      metronomeActive: metronomeOn,
    });
  }, [playing, speed, currentPassageIndex, selectedSong?.bpm, metronomeOn, player]);

  // Metrônomo Web Audio no BPM da música selecionada.
  useEffect(() => {
    if (!metronomeOn || !selectedSong || countInLeft > 0) return undefined;
    const bpmVal = clamp(selectedSong.bpm || 120, 40, 240);
    const intervalMs = Math.max(160, Math.round(60000 / (bpmVal * speed)));

    let localBeat = 0;
    setBeatIndex(0);
    playMetronomeClick({ accent: true });

    const id = setInterval(() => {
      localBeat = (localBeat + 1) % 4;
      setBeatIndex(localBeat);
      playMetronomeClick({ accent: localBeat === 0 });
    }, intervalMs);

    return () => clearInterval(id);
  }, [metronomeOn, selectedSong?.id, selectedSong?.bpm, speed, countInLeft]);

  // Sincroniza ciclo solar (hora e avanço automático) com o motor 3D.
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setSolarCycle({ hour: solarHour, auto: solarAuto });
    }
  }, [solarHour, solarAuto]);

  // Atalhos globais: ESC (fechar/visão geral), H (imersão), Tab (faixas), Setas ←/→ (navegar timeline), Espaço (play/pause).
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        e.preventDefault();
        if (!loaded) {
          setLoaded(true);
          if (engineRef.current) engineRef.current.finishIntro();
        } else if (immersed) {
          setImmersed(false);
        } else if (selectedId) {
          handleClosePanel();
        } else if (indexOpen) {
          setIndexOpen(false);
        } else if (engineRef.current) {
          engineRef.current.focusOverview(true);
        }
      } else if (loaded && !typing && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setImmersed((v) => !v);
      } else if (loaded && !typing && e.key === 'Tab') {
        e.preventDefault();
        setImmersed(false);
        setIndexOpen((v) => !v);
      } else if (loaded && !typing && selectedSong && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const delta = e.key === 'ArrowRight' ? step : -step;
        const next = clamp(timeRef.current + delta, 0, selectedSong.dur);
        timeRef.current = next;
        setTime(next);
        player.seek(next);
      } else if (loaded && !typing && selectedSong && e.key === ' ') {
        e.preventDefault();
        if (countInLeft > 0) {
          cancelCountIn();
        } else if (playing) {
          setPlaying(false);
        } else if (countInEnabled) {
          startCountInThenPlay(selectedSong.bpm, speed);
        } else {
          setPlaying(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    loaded,
    selectedId,
    selectedSong,
    indexOpen,
    immersed,
    playing,
    countInEnabled,
    countInLeft,
    speed,
    player,
    handleClosePanel,
    cancelCountIn,
    startCountInThenPlay,
  ]);

  const registerLabel = useCallback((songId, el) => {
    if (engineRef.current) {
      engineRef.current.setLabelElement(songId, el);
    }
  }, []);

  const handleAddSong = (input) => {
    const newSong = createSongRecord(input, songs);
    const nextSongs = [...songs, newSong];
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, newSong.id);
    }
    handleSelectSong(newSong.id);
  };

  const handleUpdateSong = (songId, patch) => {
    const nextSongs = songs.map((s) => (s.id === songId ? { ...s, ...patch } : s));
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, songId);
    }
    showToast('Dados do território atualizados.');
  };

  const handleDeleteSong = (songId) => {
    const nextSongs = songs.filter((s) => s.id !== songId);
    setSongs(nextSongs);
    if (selectedId === songId) {
      cancelCountIn();
      setSelectedId(null);
      setCurrentPassageIndex(-1);
      setPlaying(false);
      setMetronomeOn(false);
    }
    if (engineRef.current) {
      engineRef.current.selectSong(null, false);
      engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1, metronomeActive: false });
      engineRef.current.syncSongs(nextSongs);
      engineRef.current.focusOverview(true);
    }
    showToast('Território removido da cartografia.');
  };

  const handleSeek = (nextTime) => {
    setTime(nextTime);
    player.seek(nextTime);
  };

  const handleTogglePlay = () => {
    if (countInLeft > 0) {
      cancelCountIn();
      return;
    }
    if (playing && currentPassageIndex === -1) {
      setPlaying(false);
      return;
    }
    // Botão principal toca sempre a música inteira (saindo do loop de trecho, se houver)
    setCurrentPassageIndex(-1);
    player.sync({ currentPassageIndex: -1 });
    if (countInEnabled && selectedSong) {
      startCountInThenPlay(selectedSong.bpm, speed);
    } else {
      setPlaying(true);
    }
  };

  const handleSavePassage = (customName) => {
    if (!selectedSong) return false;
    if (markIn === null || markOut === null || markOut <= markIn) {
      showToast('Marque um início e um fim válido na linha do tempo.');
      return false;
    }
    const name = customName || `Trecho ${selectedSong.passages.length + 1}`;
    const nextSongs = songs.map((s) =>
      s.id === selectedSong.id ? { ...s, passages: [...s.passages, { n: name, a: markIn, b: markOut }] } : s
    );
    setSongs(nextSongs);
    setTime(markIn);
    setMarkIn(null);
    setMarkOut(null);
    player.seek(markIn);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('Trecho adicionado ao território.');
    return true;
  };

  const handleRenamePassage = (index, nextName) => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) =>
      s.id === selectedSong.id
        ? { ...s, passages: s.passages.map((p, idx) => (idx === index ? { ...p, n: nextName } : p)) }
        : s
    );
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
  };

  const handleDeletePassage = (index) => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) =>
      s.id === selectedSong.id ? { ...s, passages: s.passages.filter((_, idx) => idx !== index) } : s
    );
    if (currentPassageIndex === index) {
      setCurrentPassageIndex(-1);
      setPlaying(false);
    } else if (currentPassageIndex > index) {
      setCurrentPassageIndex((i) => i - 1);
    }
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('Trecho removido.');
  };

  const handleSelectPassage = (index) => {
    if (!selectedSong) return;
    const p = selectedSong.passages[index];
    if (!p) return;
    cancelCountIn();
    setCurrentPassageIndex(index);
    setTime(p.a);
    setPlaying(false);
    setSpeedTrainer((st) => ({ ...st, loopCount: 0 }));
    player.sync({ playing: false, currentPassageIndex: index, time: p.a });
  };

  const handleTogglePassagePlay = (index) => {
    if (!selectedSong) return;
    const p = selectedSong.passages[index];
    if (!p) return;
    if (currentPassageIndex === index && playing) {
      setPlaying(false);
      return;
    }
    if (currentPassageIndex === index && countInLeft > 0) {
      cancelCountIn();
      return;
    }
    const startAt = currentPassageIndex === index && time >= p.a && time <= p.b ? time : p.a;
    setCurrentPassageIndex(index);
    setTime(startAt);
    setSpeedTrainer((st) => ({ ...st, loopCount: 0 }));
    player.sync({ playing: !countInEnabled, currentPassageIndex: index, time: startAt });
    if (countInEnabled) {
      startCountInThenPlay(selectedSong.bpm, speed);
    } else {
      setPlaying(true);
    }
  };

  const handleChangeBpm = (songId, nextBpm) => {
    const cleanBpm = Math.round(clamp(nextBpm, 40, 220));
    setSongs((prev) => prev.map((s) => (s.id === songId ? { ...s, bpm: cleanBpm } : s)));
  };

  const handleSearchLyrics = useCallback(async (songId, queryMeta) => {
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId
          ? {
              ...s,
              lyricsState: { ...(s.lyricsState || {}), status: 'loading', error: null },
            }
          : s
      )
    );
    try {
      const result = await searchLrclibLyrics(queryMeta);
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                lyricsState: {
                  status: result.lines.length ? 'ready' : 'empty',
                  error: null,
                  matches: result.matches,
                  selectedMatchId: result.selected ? result.selected.id : null,
                  isSynced: Boolean(result.selected?.isSynced),
                  lines: result.lines,
                },
              }
            : s
        )
      );
    } catch (err) {
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                lyricsState: {
                  ...(s.lyricsState || {}),
                  status: 'error',
                  error: err?.message || 'Erro ao buscar letra.',
                },
              }
            : s
        )
      );
    }
  }, []);

  const handleSelectLyricsMatch = (songId, matchId) => {
    setSongs((prev) =>
      prev.map((s) => {
        if (s.id !== songId) return s;
        const match = (s.lyricsState?.matches || []).find((m) => m.id === matchId);
        if (!match) return s;
        const lines = match.isSynced
          ? parseLrc(match.syncedLyrics, match.duration || s.dur)
          : parsePlainLyrics(match.plainLyrics, match.duration || s.dur);
        return {
          ...s,
          lyricsState: {
            ...s.lyricsState,
            selectedMatchId: match.id,
            isSynced: match.isSynced,
            lines,
          },
        };
      })
    );
  };

  const handleAssignLineVocalist = (songId, lineId, vocalistId) => {
    setSongs((prev) =>
      prev.map((s) => {
        if (s.id !== songId) return s;
        const lines = (s.lyricsState?.lines || []).map((ln) => {
          if (ln.id !== lineId) return ln;
          const nextVoc = ln.vocalistId === vocalistId ? null : vocalistId;
          return { ...ln, vocalistId: nextVoc };
        });
        return { ...s, lyricsState: { ...s.lyricsState, lines } };
      })
    );
  };

  const handleAddVocalist = (songId) => {
    const target = songs.find((s) => s.id === songId);
    if (!target) return null;
    const current = target.vocalists || [];
    if (current.length >= VOCALIST_PALETTE.length) return null;
    const usedColors = new Set(current.map((v) => v.color));
    const nextCol = VOCALIST_PALETTE.find((p) => !usedColors.has(p.color)) || VOCALIST_PALETTE[current.length];
    const createdId = `v-${Date.now().toString(36)}`;
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId
          ? {
              ...s,
              vocalists: [...(s.vocalists || []), { id: createdId, name: `Vocal ${current.length + 1}`, color: nextCol.color }],
            }
          : s
      )
    );
    return createdId;
  };

  const handleRenameVocalist = (songId, vocalistId, nextName) => {
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId
          ? {
              ...s,
              vocalists: (s.vocalists || []).map((v) => (v.id === vocalistId ? { ...v, name: nextName } : v)),
            }
          : s
      )
    );
  };

  const handleRemoveVocalist = (songId, vocalistId) => {
    setSongs((prev) =>
      prev.map((s) => {
        if (s.id !== songId) return s;
        const lines = (s.lyricsState?.lines || []).map((ln) =>
          ln.vocalistId === vocalistId ? { ...ln, vocalistId: null } : ln
        );
        return {
          ...s,
          vocalists: (s.vocalists || []).filter((v) => v.id !== vocalistId),
          lyricsState: { ...s.lyricsState, lines },
        };
      })
    );
  };

  const handleGoLive = (song) => {
    showToast(`Sala Ao Vivo para "${song.title}" entra na Fase 2 (WebSocket).`);
  };

  const handlePractice = () => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) =>
      s.id === selectedSong.id ? { ...s, minutes: s.minutes + 30, ago: 0 } : s
    );
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('O relevo do território foi atualizado com a prática.');
  };

  const handleForget = () => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) => (s.id === selectedSong.id ? { ...s, ago: s.ago + 10 } : s));
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('O território ficou mais tempo sem ser explorado.');
  };

  const handleSolarHourChange = (nextHour) => {
    setSolarAuto(false);
    setSolarHour(nextHour);
  };

  return (
    <div ref={containerRef} style={{ position: 'fixed', inset: 0 }}>
      <LoadingScreen sceneReady={sceneReady} hidden={loaded} />
      <Hud
        songCount={songs.length}
        indexOpen={indexOpen}
        immersed={immersed}
        intro={!loaded}
        onToggleIndex={() => setIndexOpen((v) => !v)}
        onToggleImmerse={() => setImmersed((v) => !v)}
      />
      <SolarControl
        hour={solarHour}
        auto={solarAuto}
        immersed={!loaded || immersed}
        onChangeHour={handleSolarHourChange}
        onToggleAuto={() => setSolarAuto((a) => !a)}
      />
      <TerritoryIndex
        songs={songs}
        selectedId={selectedId}
        open={loaded && !immersed && indexOpen}
        onSelectSong={handleSelectSong}
        onClose={() => setIndexOpen(false)}
      />
      <MapLabels
        songs={songs}
        selectedId={selectedId}
        immersed={!loaded || immersed}
        registerLabel={registerLabel}
        onSelectSong={handleSelectSong}
      />
      <SearchDock
        songs={songs}
        immersed={!loaded || immersed}
        onAddSong={handleAddSong}
        onSelectSong={handleSelectSong}
      />
      {!immersed && (
        <SongPanel
          song={selectedSong}
          time={time}
          playing={playing}
          speed={speed}
          currentPassageIndex={currentPassageIndex}
          markIn={markIn}
          markOut={markOut}
          metronomeOn={metronomeOn}
          beatIndex={beatIndex}
          countInEnabled={countInEnabled}
          countInLeft={countInLeft}
          speedTrainer={speedTrainer}
          onClose={handleClosePanel}
          onTogglePlay={handleTogglePlay}
          onChangeSpeed={setSpeed}
          onSeek={handleSeek}
          onMarkIn={() => setMarkIn(time)}
          onMarkOut={() => setMarkOut(time)}
          onSavePassage={handleSavePassage}
          onSelectPassage={handleSelectPassage}
          onTogglePassagePlay={handleTogglePassagePlay}
          onRenamePassage={handleRenamePassage}
          onDeletePassage={handleDeletePassage}
          onUpdateSong={handleUpdateSong}
          onDeleteSong={handleDeleteSong}
          onToggleMetronome={() => setMetronomeOn((m) => !m)}
          onChangeBpm={handleChangeBpm}
          onToggleCountIn={() => setCountInEnabled((c) => !c)}
          onUpdateSpeedTrainer={(patch) => setSpeedTrainer((st) => ({ ...st, ...patch }))}
          onSearchLyrics={handleSearchLyrics}
          onSelectLyricsMatch={handleSelectLyricsMatch}
          onAssignLineVocalist={handleAssignLineVocalist}
          onAddVocalist={handleAddVocalist}
          onRenameVocalist={handleRenameVocalist}
          onRemoveVocalist={handleRemoveVocalist}
          onGoLive={handleGoLive}
          onPractice={handlePractice}
          onForget={handleForget}
        />
      )}
      <Toast message={toast.message} visible={toast.visible} />
    </div>
  );
}
