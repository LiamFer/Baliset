import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hud } from '../components/Hud.jsx';
import { LoadingScreen } from '../components/LoadingScreen.jsx';
import { MapLabels } from '../components/MapLabels.jsx';
import { SearchDock } from '../components/SearchDock.jsx';
import { SolarControl } from '../components/SolarControl.jsx';
import { SongPanel } from '../components/SongPanel.jsx';
import { TerritoryIndex } from '../components/TerritoryIndex.jsx';
import { Toast } from '../components/Toast.jsx';
import { createDuneEngine } from '../engine/DuneEngine.js';
import { clamp } from '../engine/noise.js';
import { DEFAULT_SOLAR_HOUR } from '../engine/solar.js';
import { getAuthToken } from '../services/apiClient.js';
import {
  applyVocalistActionToLines,
  getLineVocalistIds,
  normalizeLinesList,
  parseLrc,
  parsePlainLyrics,
  searchLrclibLyrics,
  VOCALIST_PALETTE,
  withLineVocalistIds,
} from '../services/lyricsService.js';
import { playMetronomeClick } from '../services/metronomeService.js';
import { createPlayerAdapter } from '../services/playerAdapter.js';
import { ensureShareCodeApi, pushLiveStateApi } from '../services/roomService.js';
import { createDefaultStemMix, createStemAudioEngine } from '../services/stemAudioEngine.js';
import {
  createSongApi,
  deleteSongApi,
  fetchSongs,
  fetchSongStemsApi,
  parseSongInput,
  pingPracticeSessionApi,
  replacePassagesApi,
  reprocessSongAudioApi,
  saveLyricsApi,
  startPracticeSessionApi,
  stopPracticeSessionApi,
  updateSongApi,
} from '../services/songService.js';

export function StudioPage({ user, onLogout }) {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const toastTimerRef = useRef(null);
  const countInTimerRef = useRef(null);
  const onLoopWrapRef = useRef(null);
  const bpmDebounceRef = useRef(null);
  const lyricsDebounceRef = useRef(null);
  const activeSessionRef = useRef(null);
  const stemEngineRef = useRef(null);
  if (!stemEngineRef.current && typeof window !== 'undefined') {
    stemEngineRef.current = createStemAudioEngine();
  }

  const [songs, setSongs] = useState([]);
  const songsRef = useRef([]);
  songsRef.current = songs;
  const [selectedId, setSelectedId] = useState(null);
  const selectedIdRef = useRef(null);
  selectedIdRef.current = selectedId;
  const suppressLivePushUntilRef = useRef(0);
  const [stemsLoading, setStemsLoading] = useState(false);
  const [stemsReadyForId, setStemsReadyForId] = useState(null);
  const [stemMix, setStemMix] = useState(() => createDefaultStemMix());
  const [soloStem, setSoloStem] = useState(null);
  const [currentPassageIndex, setCurrentPassageIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  speedRef.current = speed;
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
  const [shareModal, setShareModal] = useState(null);
  const [toast, setToast] = useState({ visible: false, kind: 'info', badge: '', title: '', subtitle: '' });

  // Metrônomo Web Audio, Count-in e Speed Trainer
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [beatIndex, setBeatIndex] = useState(0);
  const [countInEnabled, setCountInEnabled] = useState(false);
  const [countInLeft, setCountInLeft] = useState(0);
  const [speedTrainer, setSpeedTrainer] = useState({ enabled: false, everyLoops: 2, loopCount: 0 });

  const player = useMemo(() => createPlayerAdapter(engineRef), []);
  const selectedSong = useMemo(() => songs.find((s) => s.id === selectedId) || null, [songs, selectedId]);

  const showToast = useCallback((arg) => {
    const isObj = arg && typeof arg === 'object';
    const next = isObj
      ? {
          visible: true,
          kind: arg.kind || 'info',
          badge: arg.badge || '',
          title: arg.title || '',
          subtitle: arg.subtitle || '',
        }
      : {
          visible: true,
          kind: 'info',
          badge: '',
          title: String(arg || ''),
          subtitle: '',
        };
    const duration = isObj && arg.duration ? arg.duration : isObj ? 5500 : 2600;
    setToast(next);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, duration);
  }, []);

  const cancelCountIn = useCallback(() => {
    clearTimeout(countInTimerRef.current);
    setCountInLeft(0);
  }, []);

  const applyPracticeUpdate = useCallback((res) => {
    if (!res?.songId) return;
    setSongs((prev) => {
      const next = prev.map((s) =>
        s.id === res.songId
          ? {
              ...s,
              practicedSeconds: res.songPracticedSeconds,
              minutes: res.songMinutes,
              ago: res.songAgo,
            }
          : s
      );
      if (engineRef.current) {
        engineRef.current.syncSongs(next, res.songId);
      }
      return next;
    });
  }, []);

  const stopActivePracticeSession = useCallback(
    async (keepalive = false) => {
      const current = activeSessionRef.current;
      if (!current) return;
      activeSessionRef.current = null;
      try {
        const res = await stopPracticeSessionApi(current.sessionId, keepalive);
        if (!keepalive) applyPracticeUpdate(res);
      } catch {
        // Ignora erro de rede ao fechar aba
      }
    },
    [applyPracticeUpdate]
  );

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
      const loopStart = currentPassageIndex >= 0 && selectedSong?.passages?.[currentPassageIndex]
        ? selectedSong.passages[currentPassageIndex].a
        : 0;
      stemEngineRef.current?.seek(loopStart, playing && !countInEnabled, speed);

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
  }, [speedTrainer, speed, countInEnabled, selectedSong, currentPassageIndex, playing, showToast, startCountInThenPlay]);

  // Monta o motor 3D com a worldSeed exclusiva do usuário e carrega suas músicas do backend.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let readyTimer = 0;

    const engine = createDuneEngine(container, {
      worldSeed: user?.worldSeed || 0,
      onSelectSong: (songId) => {
        handleSelectSong(songId);
      },
      onTimeUpdate: (_songId, nextTime) => {
        setTime(nextTime);
      },
      onLoopWrap: () => {
        if (onLoopWrapRef.current) onLoopWrapRef.current();
      },
      onSongEnd: () => {
        stemEngineRef.current?.seek(0, playingRef.current, speedRef.current);
      },
      getAudioTime: (songId) =>
        stemEngineRef.current?.getLoadedSongId() === songId ? stemEngineRef.current.getPlaybackTime() : null,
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

    fetchSongs()
      .then((loadedSongs) => {
        if (cancelled) return;
        setSongs(loadedSongs);
        engine.syncSongs(loadedSongs);
        engine.start();
      })
      .catch((err) => {
        if (cancelled) return;
        engine.syncSongs([]);
        engine.start();
        showToast(err?.message || 'Erro ao carregar territórios.');
      });

    return () => {
      cancelled = true;
      clearTimeout(readyTimer);
      clearTimeout(toastTimerRef.current);
      clearTimeout(countInTimerRef.current);
      clearTimeout(bpmDebounceRef.current);
      clearTimeout(lyricsDebounceRef.current);
      stopActivePracticeSession(true);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.worldSeed]);

  // Controle real de sessão de prática via relógio do servidor (start / ping / stop)
  useEffect(() => {
    if (!playing || !selectedId) {
      stopActivePracticeSession(false);
      return undefined;
    }

    let cancelled = false;
    let pingTimer = null;

    const beginSession = async () => {
      try {
        const started = await startPracticeSessionApi(selectedId);
        if (cancelled) {
          if (started?.sessionId) {
            stopPracticeSessionApi(started.sessionId, true).catch(() => {});
          }
          return;
        }
        activeSessionRef.current = { sessionId: started.sessionId, songId: selectedId };

        pingTimer = setInterval(async () => {
          const cur = activeSessionRef.current;
          if (!cur || cancelled) return;
          try {
            const res = await pingPracticeSessionApi(cur.sessionId);
            applyPracticeUpdate(res);
            if (res?.status === 'EXPIRED' || res?.status === 'CLOSED') {
              activeSessionRef.current = null;
              const reopened = await startPracticeSessionApi(selectedId);
              if (!cancelled && reopened?.sessionId) {
                activeSessionRef.current = { sessionId: reopened.sessionId, songId: selectedId };
              }
            }
          } catch {
            // Próximo ping tentará novamente
          }
        }, 25000);
      } catch {
        // Falha silenciosa se offline temporariamente
      }
    };

    beginSession();

    const onPageHide = () => {
      stopActivePracticeSession(true);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        setPlaying(false);
      }
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      clearInterval(pingTimer);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisChange);
      stopActivePracticeSession(false);
    };
  }, [playing, selectedId, applyPracticeUpdate, stopActivePracticeSession]);

  // Sincroniza playback e BPM com o motor 3D.
  useEffect(() => {
    player.sync({
      playing,
      speed,
      currentPassageIndex,
      bpm: selectedSong?.bpm || 120,
      metronomeActive: metronomeOn,
    });
  }, [playing, speed, currentPassageIndex, selectedSong?.bpm, metronomeOn, player]);

  // Escuta notificações SSE do backend quando stems ficam prontos ou falham
  useEffect(() => {
    if (!user?.id) return undefined;
    const token = getAuthToken();
    if (!token) return undefined;

    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);
    const handleAudioEvent = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (!payload?.songId) return;
        let matchedTitle = null;
        setSongs((prev) => {
          const next = prev.map((s) => {
            if (s.id !== payload.songId) return s;
            matchedTitle = s.title;
            const hasAligned = Array.isArray(payload.alignedLines) && payload.alignedLines.length > 0;
            const nextLyricsState = hasAligned
              ? {
                  ...s.lyricsState,
                  status: 'ready',
                  source: payload.lyricsSource || s.lyricsState?.source || 'WHISPER',
                  isSynced: true,
                  lines: normalizeLinesList(payload.alignedLines),
                  error: null,
                }
              : s.lyricsState;
            return {
              ...s,
              bpm: payload.bpm || s.bpm,
              dur: payload.durationSec || s.dur,
              audioState: {
                status: payload.status || s.audioState?.status || 'NONE',
                model: payload.model || s.audioState?.model || 'htdemucs_6s',
                hasPreview: Boolean(payload.hasPreview),
                errorMessage: payload.errorMessage || null,
              },
              lyricsState: nextLyricsState,
            };
          });
          if (engineRef.current) {
            engineRef.current.syncSongs(next, payload.songId);
          }
          return next;
        });

        const songLabel = matchedTitle ? `“${matchedTitle}”` : 'Música';
        if (payload.type === 'AUDIO_PREVIEW_READY') {
          showToast({
            kind: 'preview',
            badge: 'Áudio MP3 pronto',
            title: songLabel,
            subtitle: 'Já é possível dar Play agora enquanto a IA separa os 6 instrumentos.',
            duration: 5800,
          });
        } else if (payload.type === 'AUDIO_READY') {
          showToast({
            kind: 'ready',
            badge: payload.alignedLines?.length ? '6 faixas + Letra sincronizada' : '6 faixas prontas',
            title: songLabel,
            subtitle: payload.alignedLines?.length
              ? 'Mixer de 6 instrumentos e letra alinhada ao vocal liberados.'
              : 'Mixer completo de 6 instrumentos liberado.',
            duration: 6200,
          });
        } else if (payload.type === 'AUDIO_FAILED') {
          showToast({
            kind: 'error',
            badge: 'Falha no áudio',
            title: songLabel,
            subtitle: payload.errorMessage || 'Não foi possível processar as faixas do YouTube.',
            duration: 5200,
          });
        }
      } catch {
        // Ignora payload inválido
      }
    };

    const handleLyricsUpdated = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (!payload?.songId) return;
        const normLines = normalizeLinesList(payload.lines || []);
        setSongs((prev) =>
          prev.map((s) =>
            s.id === payload.songId
              ? {
                  ...s,
                  vocalists: Array.isArray(payload.vocalists) ? payload.vocalists : s.vocalists,
                  lyricsState: {
                    ...(s.lyricsState || {}),
                    status: normLines.length ? 'ready' : s.lyricsState?.status || 'idle',
                    source: payload.source || s.lyricsState?.source || 'LRCLIB',
                    isSynced: payload.isSynced ?? Boolean(s.lyricsState?.isSynced),
                    lines: normLines,
                  },
                }
              : s
          )
        );
      } catch {
        // Ignora payload inválido
      }
    };

    const handleLiveCommand = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (!payload?.songId) return;
        const target = songsRef.current.find((s) => s.id === payload.songId);
        if (!target) return;

        suppressLivePushUntilRef.current = Date.now() + 900;
        const nextTime = clamp(Number(payload.time || 0), 0, target.dur || 240);
        const nextSpeed = Number(payload.speed || speedRef.current || 1);
        const nextPlaying = Boolean(payload.playing);

        cancelCountIn();
        setCurrentPassageIndex(-1);

        if (selectedIdRef.current !== payload.songId) {
          setSelectedId(payload.songId);
          setMarkIn(null);
          setMarkOut(null);
          if (engineRef.current) {
            engineRef.current.selectSong(payload.songId, true);
          }
        }

        const wasPlaying = playingRef.current;
        timeRef.current = nextTime;
        setTime(nextTime);
        if (nextSpeed !== speedRef.current) setSpeed(nextSpeed);
        player.sync({ playing: nextPlaying, time: nextTime, speed: nextSpeed, currentPassageIndex: -1 });
        if (nextPlaying) {
          stemEngineRef.current?.unlock().then((ok) => {
            if (!ok && playingRef.current) {
              showToast({
                kind: 'info',
                badge: 'Áudio bloqueado pelo navegador',
                title: 'Clique em qualquer lugar do PC',
                subtitle: 'O play foi acionado pelo celular, basta um clique na janela para liberar o som.',
                duration: 5200,
              });
            }
          });
        }
        if (wasPlaying === nextPlaying && selectedIdRef.current === payload.songId) {
          stemEngineRef.current?.seek(nextTime, nextPlaying, nextSpeed);
        } else {
          setPlaying(nextPlaying);
        }
      } catch {
        // Ignora comando inválido
      }
    };

    es.addEventListener('audio-status', handleAudioEvent);
    es.addEventListener('audio-preview', handleAudioEvent);
    es.addEventListener('audio-ready', handleAudioEvent);
    es.addEventListener('audio-failed', handleAudioEvent);
    es.addEventListener('lyrics-updated', handleLyricsUpdated);
    es.addEventListener('live-command', handleLiveCommand);

    return () => {
      es.close();
    };
  }, [user?.id, showToast, player]);

  // Sincroniza estado ao vivo com celulares abertos em /room/:code apenas em mudanças explícitas do estúdio (sem heartbeat ruidoso)
  useEffect(() => {
    const songId = selectedSong?.id;
    const shareCode = selectedSong?.shareCode;
    if (!songId || !shareCode) return undefined;

    if (Date.now() >= suppressLivePushUntilRef.current) {
      pushLiveStateApi(songId, { playing, time: timeRef.current, speed }).catch(() => {});
    }
    return undefined;
  }, [selectedSong?.id, selectedSong?.shareCode, playing, speed]);

  // Carrega MP3 normal assim que preview ficar pronto e evolui sem corte para os 6 stems quando READY
  useEffect(() => {
    const engine = stemEngineRef.current;
    if (!engine) return undefined;

    const songId = selectedSong?.id;
    const status = selectedSong?.audioState?.status;
    const hasPreview = Boolean(selectedSong?.audioState?.hasPreview);
    const wantedMode = status === 'READY' ? 'stems' : hasPreview ? 'preview' : 'none';

    if (!songId || wantedMode === 'none') {
      engine.clear();
      setStemsLoading(false);
      setStemsReadyForId(null);
      return undefined;
    }

    if (engine.getLoadedSongId() === songId && engine.hasBuffers() && engine.getMode() === wantedMode) {
      setStemsReadyForId(songId);
      return undefined;
    }

    let cancelled = false;
    const keepingPreviewPlaying = engine.getLoadedSongId() === songId && engine.hasBuffers();
    setStemsLoading(true);
    if (!keepingPreviewPlaying) {
      setStemsReadyForId(null);
    }

    fetchSongStemsApi(songId)
      .then((res) => {
        if (cancelled) return false;
        return engine.loadStems(songId, res?.stemUrls);
      })
      .then((ok) => {
        if (!cancelled && ok) setStemsReadyForId(songId);
      })
      .catch(() => {
        if (!cancelled && !keepingPreviewPlaying) setStemsReadyForId(null);
      })
      .finally(() => {
        if (!cancelled) setStemsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSong?.id, selectedSong?.audioState?.status, selectedSong?.audioState?.hasPreview]);

  // Mantém ganhos (mute/solo/volume), velocidade e play/pause dos stems sincronizados
  useEffect(() => {
    stemEngineRef.current?.setMix(stemMix, soloStem);
  }, [stemMix, soloStem]);

  useEffect(() => {
    stemEngineRef.current?.setSpeed(speed);
  }, [speed]);

  useEffect(() => {
    const engine = stemEngineRef.current;
    if (!engine) return;
    if (playing && stemsReadyForId === selectedId && engine.hasBuffers()) {
      engine.play(timeRef.current, speedRef.current);
    } else {
      engine.pause();
    }
  }, [playing, stemsReadyForId, selectedId]);

  useEffect(() => () => {
    stemEngineRef.current?.dispose();
    stemEngineRef.current = null;
  }, []);

  // Destrava o AudioContext já no primeiro gesto no PC para permitir Play remoto vindo do celular
  useEffect(() => {
    const unlockOnGesture = () => {
      const engine = stemEngineRef.current;
      if (!engine) return;
      const wasSuspended = engine.isSuspended();
      engine.unlock().then((ok) => {
        if (ok && wasSuspended && playingRef.current && engine.hasBuffers()) {
          engine.seek(timeRef.current, true, speedRef.current);
        }
      });
    };
    window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture, true);
      window.removeEventListener('keydown', unlockOnGesture, true);
      window.removeEventListener('touchstart', unlockOnGesture, true);
    };
  }, []);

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

  // Sincroniza ciclo solar.
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setSolarCycle({ hour: solarHour, auto: solarAuto });
    }
  }, [solarHour, solarAuto]);

  // Atalhos globais.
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
        stemEngineRef.current?.seek(next, playing, speed);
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

  const persistLyricsDebounced = useCallback((songId, payload) => {
    clearTimeout(lyricsDebounceRef.current);
    lyricsDebounceRef.current = setTimeout(() => {
      saveLyricsApi(songId, payload).catch(() => {});
    }, 300);
  }, []);

  const handleAddSong = async (input) => {
    const parsed = parseSongInput(input, songs);
    const spot = engineRef.current ? engineRef.current.planNewSongSpot(parsed.title) : { duneSeed: parsed.duneSeed };
    try {
      const created = await createSongApi({
        ...parsed,
        x: spot.x,
        z: spot.z,
        duneSeed: spot.duneSeed,
      });
      const nextSongs = [...songs, created];
      songsRef.current = nextSongs;
      setSongs(nextSongs);
      if (engineRef.current) {
        engineRef.current.syncSongs(nextSongs, created.id);
      }
      handleSelectSong(created.id);
      showToast('Novo território gravado em Arrakis.');
      handleSearchLyrics(created.id, { title: created.title, artist: created.artist, duration: created.dur });
    } catch (err) {
      showToast(err?.message || 'Não foi possível salvar a música.');
    }
  };

  const handleUpdateSong = async (songId, patch) => {
    const prevSongs = songs;
    const nextSongs = songs.map((s) => (s.id === songId ? { ...s, ...patch } : s));
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, songId);
    }
    try {
      const updated = await updateSongApi(songId, patch);
      setSongs((cur) => cur.map((s) => (s.id === songId ? { ...s, ...updated, lyricsState: s.lyricsState } : s)));
      showToast('Dados do território salvos.');
    } catch (err) {
      setSongs(prevSongs);
      showToast(err?.message || 'Erro ao atualizar território.');
    }
  };

  const handleDeleteSong = async (songId) => {
    const prevSongs = songs;
    if (activeSessionRef.current?.songId === songId) {
      await stopActivePracticeSession(false);
    }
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
    try {
      await deleteSongApi(songId);
      showToast('Território removido da cartografia.');
    } catch (err) {
      setSongs(prevSongs);
      if (engineRef.current) engineRef.current.syncSongs(prevSongs);
      showToast(err?.message || 'Erro ao remover território.');
    }
  };

  const handleSeek = (nextTime) => {
    setTime(nextTime);
    player.seek(nextTime);
    stemEngineRef.current?.seek(nextTime, playing, speed);
    if (selectedSong?.shareCode) {
      pushLiveStateApi(selectedSong.id, { playing, time: nextTime, speed }).catch(() => {});
    }
  };

  const handleReprocessAudio = async (songId) => {
    try {
      const updated = await reprocessSongAudioApi(songId);
      setSongs((prev) => prev.map((s) => (s.id === songId ? { ...s, ...updated, lyricsState: s.lyricsState } : s)));
      showToast('Música reenviada para separação de faixas.');
    } catch (err) {
      showToast(err?.message || 'Não foi possível reprocessar o áudio.');
    }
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
    setCurrentPassageIndex(-1);
    player.sync({ currentPassageIndex: -1 });
    if (countInEnabled && selectedSong) {
      startCountInThenPlay(selectedSong.bpm, speed);
    } else {
      setPlaying(true);
    }
  };

  const handleSavePassage = async (customName) => {
    if (!selectedSong) return false;
    if (markIn === null || markOut === null || markOut <= markIn) {
      showToast('Marque um início e um fim válido na linha do tempo.');
      return false;
    }
    const name = customName || `Trecho ${selectedSong.passages.length + 1}`;
    const nextPassages = [...selectedSong.passages, { n: name, a: Math.round(markIn), b: Math.round(markOut) }];
    const nextSongs = songs.map((s) => (s.id === selectedSong.id ? { ...s, passages: nextPassages } : s));
    setSongs(nextSongs);
    setTime(markIn);
    setMarkIn(null);
    setMarkOut(null);
    player.seek(markIn);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    try {
      const updated = await replacePassagesApi(selectedSong.id, nextPassages);
      setSongs((cur) => cur.map((s) => (s.id === selectedSong.id ? { ...s, passages: updated.passages } : s)));
      showToast('Trecho salvo no banco.');
    } catch (err) {
      showToast(err?.message || 'Erro ao salvar trecho.');
    }
    return true;
  };

  const handleRenamePassage = async (index, nextName) => {
    if (!selectedSong) return;
    const nextPassages = selectedSong.passages.map((p, idx) => (idx === index ? { ...p, n: nextName } : p));
    const nextSongs = songs.map((s) => (s.id === selectedSong.id ? { ...s, passages: nextPassages } : s));
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    try {
      await replacePassagesApi(selectedSong.id, nextPassages);
    } catch (err) {
      showToast(err?.message || 'Erro ao renomear trecho.');
    }
  };

  const handleDeletePassage = async (index) => {
    if (!selectedSong) return;
    const nextPassages = selectedSong.passages.filter((_, idx) => idx !== index);
    const nextSongs = songs.map((s) => (s.id === selectedSong.id ? { ...s, passages: nextPassages } : s));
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
    try {
      await replacePassagesApi(selectedSong.id, nextPassages);
      showToast('Trecho removido.');
    } catch (err) {
      showToast(err?.message || 'Erro ao remover trecho.');
    }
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
    stemEngineRef.current?.seek(p.a, false, speed);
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
      stemEngineRef.current?.seek(startAt, true, speed);
      setPlaying(true);
    }
  };

  const handleChangeBpm = (songId, nextBpm) => {
    const cleanBpm = Math.round(clamp(nextBpm, 40, 220));
    setSongs((prev) => prev.map((s) => (s.id === songId ? { ...s, bpm: cleanBpm } : s)));
    clearTimeout(bpmDebounceRef.current);
    bpmDebounceRef.current = setTimeout(() => {
      updateSongApi(songId, { bpm: cleanBpm }).catch(() => {});
    }, 350);
  };

  const syncCatalogDuration = useCallback((songId, match) => {
    if (!match?.hasCatalogDuration) return null;
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return null;
    const maxPassageEnd = Math.max(0, ...(target.passages || []).map((p) => Number(p.b) || 0));
    const nextDur = Math.max(Math.round(match.duration), maxPassageEnd + 5);
    if (nextDur === target.dur) return nextDur;
    updateSongApi(songId, { dur: nextDur }).catch(() => {});
    return nextDur;
  }, []);

  const handleSearchLyrics = useCallback(async (songId, queryMeta) => {
    const existing = songsRef.current.find((s) => s.id === songId);
    const snapshotVocalists = existing?.vocalists || [];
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
      const nextDur = syncCatalogDuration(songId, result.selected);
      const nextState = {
        status: result.lines.length ? 'ready' : 'empty',
        error: null,
        matches: result.matches,
        selectedMatchId: result.selected ? result.selected.id : null,
        isSynced: Boolean(result.selected?.isSynced),
        lines: result.lines,
      };
      setSongs((prev) => {
        const nextSongs = prev.map((s) =>
          s.id === songId ? { ...s, dur: nextDur ?? s.dur, lyricsState: nextState } : s
        );
        if (nextDur && engineRef.current) {
          engineRef.current.syncSongs(nextSongs, songId);
        }
        return nextSongs;
      });
      if (result.lines.length) {
        const latestSong = songsRef.current.find((s) => s.id === songId);
        saveLyricsApi(songId, {
          source: 'LRCLIB',
          selectedMatchId: nextState.selectedMatchId,
          isSynced: nextState.isSynced,
          vocalists: latestSong?.vocalists || snapshotVocalists,
          lines: nextState.lines,
        }).catch(() => {});
      }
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
  }, [syncCatalogDuration]);

  const handleSelectLyricsMatch = (songId, matchId) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return;
    const match = (target.lyricsState?.matches || []).find((m) => m.id === matchId);
    if (!match) return;
    const nextDur = syncCatalogDuration(songId, match);
    const effDur = nextDur ?? target.dur;
    const lines = match.isSynced
      ? parseLrc(match.syncedLyrics, match.duration || effDur)
      : parsePlainLyrics(match.plainLyrics, match.duration || effDur);
    const nextLyricsState = {
      ...target.lyricsState,
      selectedMatchId: match.id,
      isSynced: match.isSynced,
      lines,
    };
    setSongs((prev) => {
      const nextSongs = prev.map((s) =>
        s.id === songId ? { ...s, dur: effDur, lyricsState: nextLyricsState } : s
      );
      if (nextDur && engineRef.current) {
        engineRef.current.syncSongs(nextSongs, songId);
      }
      return nextSongs;
    });
    persistLyricsDebounced(songId, {
      source: 'LRCLIB',
      selectedMatchId: match.id,
      isSynced: match.isSynced,
      vocalists: target.vocalists || [],
      lines,
    });
  };

  const handleAssignLineVocalists = (songId, lineIds, action, vocalistIds) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return;
    const targets = Array.isArray(lineIds) ? lineIds : [lineIds];
    const lines = applyVocalistActionToLines(target.lyricsState?.lines || [], targets, action, vocalistIds);
    setSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, lyricsState: { ...s.lyricsState, lines } } : s))
    );
    persistLyricsDebounced(songId, {
      source: target.lyricsState?.source || 'LRCLIB',
      selectedMatchId: target.lyricsState?.selectedMatchId ?? null,
      isSynced: Boolean(target.lyricsState?.isSynced),
      vocalists: target.vocalists || [],
      lines,
    });
  };

  const handleAddVocalist = (songId) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return null;
    const current = target.vocalists || [];
    if (current.length >= VOCALIST_PALETTE.length) return null;
    const usedColors = new Set(current.map((v) => v.color));
    const nextCol = VOCALIST_PALETTE.find((p) => !usedColors.has(p.color)) || VOCALIST_PALETTE[current.length];
    const createdId = `v-${Date.now().toString(36)}`;
    const nextVocalists = [...current, { id: createdId, name: `Vocal ${current.length + 1}`, color: nextCol.color }];
    setSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, vocalists: nextVocalists } : s))
    );
    persistLyricsDebounced(songId, {
      source: target.lyricsState?.source || 'LRCLIB',
      selectedMatchId: target.lyricsState?.selectedMatchId ?? null,
      isSynced: Boolean(target.lyricsState?.isSynced),
      vocalists: nextVocalists,
      lines: target.lyricsState?.lines || [],
    });
    return createdId;
  };

  const handleRenameVocalist = (songId, vocalistId, nextName) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return;
    const nextVocalists = (target.vocalists || []).map((v) =>
      v.id === vocalistId ? { ...v, name: nextName } : v
    );
    setSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, vocalists: nextVocalists } : s))
    );
    persistLyricsDebounced(songId, {
      source: target.lyricsState?.source || 'LRCLIB',
      selectedMatchId: target.lyricsState?.selectedMatchId ?? null,
      isSynced: Boolean(target.lyricsState?.isSynced),
      vocalists: nextVocalists,
      lines: target.lyricsState?.lines || [],
    });
  };

  const handleRemoveVocalist = (songId, vocalistId) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (!target) return;
    const nextVocalists = (target.vocalists || []).filter((v) => v.id !== vocalistId);
    const lines = (target.lyricsState?.lines || []).map((ln) => {
      const nextIds = getLineVocalistIds(ln).filter((id) => id !== vocalistId);
      return withLineVocalistIds(ln, nextIds);
    });
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId
          ? {
              ...s,
              vocalists: nextVocalists,
              lyricsState: { ...s.lyricsState, lines },
            }
          : s
      )
    );
    persistLyricsDebounced(songId, {
      source: target.lyricsState?.source || 'LRCLIB',
      selectedMatchId: target.lyricsState?.selectedMatchId ?? null,
      isSynced: Boolean(target.lyricsState?.isSynced),
      vocalists: nextVocalists,
      lines,
    });
  };

  const handleOpenShareRoom = async (song) => {
    if (!song) return;
    try {
      let code = song.shareCode;
      if (!code) {
        const res = await ensureShareCodeApi(song.id);
        code = res.shareCode;
        setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, shareCode: code } : s)));
      }
      setShareModal({ songId: song.id, title: song.title, artist: song.artist, shareCode: code });
    } catch (err) {
      showToast(err?.message || 'Não foi possível gerar link da sala.');
    }
  };

  // Simulação visual DEV-only (não persiste no PostgreSQL para preservar histórico real)
  const handlePracticeDev = () => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) =>
      s.id === selectedSong.id ? { ...s, minutes: s.minutes + 30, ago: 0 } : s
    );
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('Prévia visual DEV: +30 min (apenas local).');
  };

  const handleForgetDev = () => {
    if (!selectedSong) return;
    const nextSongs = songs.map((s) => (s.id === selectedSong.id ? { ...s, ago: s.ago + 10 } : s));
    setSongs(nextSongs);
    if (engineRef.current) {
      engineRef.current.syncSongs(nextSongs, selectedSong.id);
    }
    showToast('Prévia visual DEV: +10 dias sem tocar (apenas local).');
  };

  const handleSolarHourChange = (nextHour) => {
    setSolarAuto(false);
    setSolarHour(nextHour);
  };

  const handleLogoutClick = async () => {
    setPlaying(false);
    await stopActivePracticeSession(false);
    onLogout();
  };

  return (
    <div ref={containerRef} style={{ position: 'fixed', inset: 0 }}>
      <LoadingScreen sceneReady={sceneReady} hidden={loaded} />
      <Hud
        songCount={songs.length}
        user={user}
        indexOpen={indexOpen}
        immersed={immersed}
        intro={!loaded}
        onToggleIndex={() => setIndexOpen((v) => !v)}
        onToggleImmerse={() => setImmersed((v) => !v)}
        onLogout={handleLogoutClick}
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
          onAssignLineVocalists={handleAssignLineVocalists}
          onAddVocalist={handleAddVocalist}
          onRenameVocalist={handleRenameVocalist}
          onRemoveVocalist={handleRemoveVocalist}
          onGoLive={handleOpenShareRoom}
          onOpenShareRoom={handleOpenShareRoom}
          stemsLoading={stemsLoading}
          stemsReady={stemsReadyForId === selectedSong?.id}
          stemMix={stemMix}
          soloStem={soloStem}
          onChangeStemMix={(stemKey, patch) =>
            setStemMix((prev) => ({ ...prev, [stemKey]: { ...prev[stemKey], ...patch } }))
          }
          onToggleStemSolo={(stemKey) => setSoloStem((prev) => (prev === stemKey ? null : stemKey))}
          onResetStemMix={() => {
            setSoloStem(null);
            setStemMix(createDefaultStemMix());
          }}
          onReprocessAudio={handleReprocessAudio}
          onPractice={import.meta.env.DEV ? handlePracticeDev : undefined}
          onForget={import.meta.env.DEV ? handleForgetDev : undefined}
        />
      )}
      {shareModal && (
        <div className="shareModalBackdrop" onClick={() => setShareModal(null)}>
          <div className="shareModalCard" onClick={(e) => e.stopPropagation()}>
            <div className="shareModalHead">
              <div>
                <div className="panelEyebrow">SALA DA BANDA · CELULAR & AO VIVO</div>
                <h3>{shareModal.title}</h3>
                <div className="sub">{shareModal.artist}</div>
              </div>
              <button type="button" className="iconBtn" onClick={() => setShareModal(null)} aria-label="Fechar modal">
                ×
              </button>
            </div>
            <div className="shareCodeHero">
              <span className="shareCodeLabel">CÓDIGO DA SALA</span>
              <strong className="shareCodeValue">{shareModal.shareCode}</strong>
            </div>
            <div className="shareUrlBox">
              <code>{`${window.location.origin}/room/${shareModal.shareCode}`}</code>
            </div>
            <div className="shareModalActions">
              <button
                type="button"
                className="action primary"
                onClick={() => {
                  const url = `${window.location.origin}/room/${shareModal.shareCode}`;
                  navigator.clipboard?.writeText(url).catch(() => {});
                  showToast('Link da sala copiado! Envie no grupo da banda.');
                }}
              >
                Copiar Link
              </button>
              <a
                className="action"
                href={`/room/${shareModal.shareCode}`}
                target="_blank"
                rel="noreferrer"
              >
                Abrir Sala ↗
              </a>
            </div>
            <p className="shareHint">
              Cada vocalista escolhe sua voz pelo celular e marca suas partes sem conflito. Quando você der Play aqui no estúdio, a letra acompanha ao vivo na sala!
            </p>
          </div>
        </div>
      )}
      <Toast
        toast={toast}
        onDismiss={() => {
          clearTimeout(toastTimerRef.current);
          setToast((prev) => ({ ...prev, visible: false }));
        }}
      />
    </div>
  );
}
