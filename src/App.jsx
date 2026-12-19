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
import { DEFAULT_SOLAR_HOUR } from './engine/solar.js';
import { createPlayerAdapter } from './services/playerAdapter.js';
import { createSongRecord, getInitialSongs } from './services/songService.js';

export default function App() {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const toastTimerRef = useRef(null);

  const [songs, setSongs] = useState(() => getInitialSongs());
  const [selectedId, setSelectedId] = useState(null);
  const [currentPassageIndex, setCurrentPassageIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [markIn, setMarkIn] = useState(null);
  const [markOut, setMarkOut] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [solarHour, setSolarHour] = useState(DEFAULT_SOLAR_HOUR);
  const [solarAuto, setSolarAuto] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  const [immersed, setImmersed] = useState(false);
  const [toast, setToast] = useState({ message: '', visible: false });

  const player = useMemo(() => createPlayerAdapter(engineRef), []);

  const showToast = useCallback((message) => {
    setToast({ message, visible: true });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 2200);
  }, []);

  const handleSelectSong = useCallback((songId) => {
    setSelectedId(songId);
    setCurrentPassageIndex(-1);
    setTime(0);
    setPlaying(false);
    setMarkIn(null);
    setMarkOut(null);
    setImmersed(false);
    if (engineRef.current) {
      engineRef.current.selectSong(songId, true);
      engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1, time: 0 });
    }
  }, []);

  const handleClosePanel = useCallback(() => {
    setSelectedId(null);
    setCurrentPassageIndex(-1);
    setPlaying(false);
    if (engineRef.current) {
      engineRef.current.selectSong(null, false);
      engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1 });
      engineRef.current.focusOverview(true);
    }
  }, []);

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
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincroniza estado de playback com o motor 3D (e futuro YouTube adapter).
  useEffect(() => {
    player.sync({ playing, speed, currentPassageIndex });
  }, [playing, speed, currentPassageIndex, player]);

  // Sincroniza ciclo solar (hora e avanço automático) com o motor 3D.
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setSolarCycle({ hour: solarHour, auto: solarAuto });
    }
  }, [solarHour, solarAuto]);

  // Atalhos globais: ESC (fechar/visão geral), H (modo imersão), Tab (índice cartográfico).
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loaded, selectedId, indexOpen, immersed, handleClosePanel]);

  const registerLabel = useCallback((songId, el) => {
    if (engineRef.current) {
      engineRef.current.setLabelElement(songId, el);
    }
  }, []);

  const selectedSong = useMemo(() => songs.find((s) => s.id === selectedId) || null, [songs, selectedId]);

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
      setSelectedId(null);
      setCurrentPassageIndex(-1);
      setPlaying(false);
    }
    if (engineRef.current) {
      engineRef.current.selectSong(null, false);
      engineRef.current.setPlayback({ playing: false, currentPassageIndex: -1 });
      engineRef.current.syncSongs(nextSongs);
      engineRef.current.focusOverview(true);
    }
    showToast('Território removido da cartografia.');
  };

  const handleSeek = (nextTime) => {
    setTime(nextTime);
    player.seek(nextTime);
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
    setCurrentPassageIndex(index);
    setTime(p.a);
    setPlaying(true);
    player.sync({ playing: true, currentPassageIndex: index, time: p.a });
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
          onClose={handleClosePanel}
          onTogglePlay={() => setPlaying((p) => !p)}
          onChangeSpeed={setSpeed}
          onSeek={handleSeek}
          onMarkIn={() => setMarkIn(time)}
          onMarkOut={() => setMarkOut(time)}
          onSavePassage={handleSavePassage}
          onSelectPassage={handleSelectPassage}
          onRenamePassage={handleRenamePassage}
          onDeletePassage={handleDeletePassage}
          onUpdateSong={handleUpdateSong}
          onDeleteSong={handleDeleteSong}
          onPractice={handlePractice}
          onForget={handleForget}
        />
      )}
      <Toast message={toast.message} visible={toast.visible} />
    </div>
  );
}
