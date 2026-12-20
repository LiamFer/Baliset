// Motor de reprodução multi-stem sincronizado via Web Audio API (amostra-exata entre até 6 faixas).
export const STEM_ORDER = ['guitar', 'piano', 'vocals', 'bass', 'drums', 'other'];

export const STEM_LABELS = {
  guitar: 'Guitarra / Violão',
  piano: 'Piano / Teclado',
  vocals: 'Voz',
  bass: 'Baixo',
  drums: 'Bateria',
  other: 'Outros',
};

export function createDefaultStemMix() {
  const mix = {};
  for (const key of STEM_ORDER) {
    mix[key] = { vol: 1, muted: false };
  }
  return mix;
}

export function createStemAudioEngine() {
  let ctx = null;
  let activeSongId = null;
  let playMode = 'none'; // 'none' | 'preview' | 'stems'
  let loadedBuffers = new Map(); // stemName -> AudioBuffer
  let activeSources = []; // { stemName, source, gain }
  let gainNodes = new Map(); // stemName -> GainNode
  let mixSnapshot = createDefaultStemMix();
  let soloStem = null;
  let playing = false;
  let currentSpeed = 1;
  let anchorCtxTime = 0;
  let anchorOffset = 0;
  let anchorSpeed = 1;
  let loadSeq = 0;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function effectiveGain(stemName) {
    if (stemName === 'mix') return 1;
    const entry = mixSnapshot[stemName] || { vol: 1, muted: false };
    if (soloStem && soloStem !== stemName) return 0;
    if (entry.muted) return 0;
    return Math.max(0, Math.min(1.5, Number(entry.vol ?? 1)));
  }

  function stopSources() {
    for (const item of activeSources) {
      try {
        item.source.stop();
        item.source.disconnect();
      } catch {}
    }
    activeSources = [];
  }

  function applyMixGains() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [stemName, gainNode] of gainNodes.entries()) {
      gainNode.gain.setTargetAtTime(effectiveGain(stemName), now, 0.015);
    }
  }

  function computePlaybackTime() {
    if (!playing || !ctx || ctx.state !== 'running' || !loadedBuffers.size) return null;
    const elapsed = Math.max(0, ctx.currentTime - anchorCtxTime);
    return anchorOffset + elapsed * anchorSpeed;
  }

  function startPlayback(offsetSec = 0, speed = 1) {
    if (!loadedBuffers.size) return;
    const audioCtx = ensureContext();
    stopSources();

    currentSpeed = speed;
    playing = true;
    const safeOffset = Math.max(0, offsetSec);
    const startWhen = audioCtx.currentTime + 0.02;
    anchorCtxTime = startWhen;
    anchorOffset = safeOffset;
    anchorSpeed = currentSpeed;

    for (const [stemName, buf] of loadedBuffers.entries()) {
      if (safeOffset >= buf.duration) continue;
      let gainNode = gainNodes.get(stemName);
      if (!gainNode) {
        gainNode = audioCtx.createGain();
        gainNode.connect(audioCtx.destination);
        gainNodes.set(stemName, gainNode);
      }
      gainNode.gain.setValueAtTime(effectiveGain(stemName), startWhen);

      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(currentSpeed, startWhen);
      src.connect(gainNode);
      src.start(startWhen, safeOffset);
      activeSources.push({ stemName, source: src, gain: gainNode });
    }
  }

  return {
    getLoadedSongId: () => activeSongId,
    getMode: () => playMode,
    hasBuffers: () => loadedBuffers.size > 0,
    isSuspended: () => Boolean(ctx && ctx.state !== 'running'),
    unlock() {
      const audioCtx = ensureContext();
      return audioCtx.resume().then(() => audioCtx.state === 'running').catch(() => false);
    },
    getPlaybackTime: () => computePlaybackTime(),

    async loadStems(songId, stemUrls) {
      const seq = ++loadSeq;
      if (!stemUrls || !Object.keys(stemUrls).length) {
        stopSources();
        loadedBuffers.clear();
        activeSongId = null;
        playMode = 'none';
        playing = false;
        return false;
      }

      const stemEntries = STEM_ORDER.filter((k) => Boolean(stemUrls[k])).map((k) => [k, stemUrls[k]]);
      const isStems = stemEntries.length > 0;
      const entries = isStems ? stemEntries : stemUrls.mix ? [['mix', stemUrls.mix]] : [];
      if (!entries.length) return false;

      const nextMode = isStems ? 'stems' : 'preview';
      const audioCtx = ensureContext();
      const sameSongUpgrade = activeSongId === songId;

      if (!sameSongUpgrade) {
        stopSources();
        loadedBuffers.clear();
        activeSongId = null;
        playMode = 'none';
        playing = false;
      }

      const decoded = await Promise.all(
        entries.map(async ([stemName, url]) => {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status} ao baixar stem ${stemName}`);
          const arr = await resp.arrayBuffer();
          const buf = await audioCtx.decodeAudioData(arr);
          return [stemName, buf];
        })
      );

      if (seq !== loadSeq) return false;

      const wasPlayingSameSong = sameSongUpgrade && playing;
      const resumeAt = wasPlayingSameSong ? (computePlaybackTime() ?? anchorOffset) : 0;

      stopSources();
      loadedBuffers = new Map(decoded);
      activeSongId = songId;
      playMode = nextMode;

      if (wasPlayingSameSong) {
        startPlayback(resumeAt, currentSpeed);
      }
      return loadedBuffers.size > 0;
    },

    play(offsetSec = 0, speed = 1) {
      startPlayback(offsetSec, speed);
    },

    pause() {
      if (playing && ctx) {
        const cur = computePlaybackTime();
        if (cur !== null) anchorOffset = cur;
      }
      playing = false;
      stopSources();
    },

    seek(offsetSec, isPlaying, speed = currentSpeed) {
      if (!loadedBuffers.size) return;
      anchorOffset = Math.max(0, offsetSec);
      if (isPlaying) {
        startPlayback(offsetSec, speed);
      } else {
        stopSources();
      }
    },

    setSpeed(speed) {
      if (ctx && playing) {
        const cur = computePlaybackTime();
        if (cur !== null) {
          anchorOffset = cur;
          anchorCtxTime = ctx.currentTime;
        }
        anchorSpeed = speed;
        const now = ctx.currentTime;
        for (const item of activeSources) {
          item.source.playbackRate.setValueAtTime(speed, now);
        }
      }
      currentSpeed = speed;
    },

    setMix(nextMix, nextSolo = soloStem) {
      mixSnapshot = nextMix;
      soloStem = nextSolo;
      applyMixGains();
    },

    clear() {
      loadSeq++;
      playing = false;
      playMode = 'none';
      stopSources();
      loadedBuffers.clear();
      activeSongId = null;
    },

    dispose() {
      this.clear();
      for (const g of gainNodes.values()) {
        try {
          g.disconnect();
        } catch {}
      }
      gainNodes.clear();
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
