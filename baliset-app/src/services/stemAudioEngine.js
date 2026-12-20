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
  let loadedBuffers = new Map(); // stemName -> AudioBuffer
  let activeSources = []; // { stemName, source, gain }
  let gainNodes = new Map(); // stemName -> GainNode
  let mixSnapshot = createDefaultStemMix();
  let soloStem = null;
  let playing = false;
  let currentSpeed = 1;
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

  return {
    getLoadedSongId: () => activeSongId,
    hasBuffers: () => loadedBuffers.size > 0,

    async loadStems(songId, stemUrls) {
      const seq = ++loadSeq;
      stopSources();
      loadedBuffers.clear();
      activeSongId = null;

      if (!stemUrls || !Object.keys(stemUrls).length) return false;
      const audioCtx = ensureContext();

      const entries = Object.entries(stemUrls);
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
      loadedBuffers = new Map(decoded);
      activeSongId = songId;
      return loadedBuffers.size > 0;
    },

    play(offsetSec = 0, speed = 1) {
      if (!loadedBuffers.size) return;
      const audioCtx = ensureContext();
      stopSources();

      currentSpeed = speed;
      playing = true;
      const safeOffset = Math.max(0, offsetSec);
      const startWhen = audioCtx.currentTime + 0.02;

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
    },

    pause() {
      playing = false;
      stopSources();
    },

    seek(offsetSec, isPlaying, speed = currentSpeed) {
      if (!loadedBuffers.size) return;
      if (isPlaying) {
        this.play(offsetSec, speed);
      } else {
        stopSources();
      }
    },

    setSpeed(speed) {
      currentSpeed = speed;
      if (!ctx || !playing) return;
      const now = ctx.currentTime;
      for (const item of activeSources) {
        item.source.playbackRate.setTargetAtTime(speed, now, 0.02);
      }
    },

    setMix(nextMix, nextSolo = soloStem) {
      mixSnapshot = nextMix;
      soloStem = nextSolo;
      applyMixGains();
    },

    clear() {
      loadSeq++;
      playing = false;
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
