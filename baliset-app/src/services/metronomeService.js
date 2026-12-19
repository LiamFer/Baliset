let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playMetronomeClick({ accent = false, countIn = false } = {}) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = countIn ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(countIn ? 1380 : accent ? 1140 : 790, now);
  osc.frequency.exponentialRampToValueAtTime(countIn ? 820 : accent ? 620 : 480, now + 0.038);

  const peak = countIn ? 0.24 : accent ? 0.22 : 0.13;
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}
