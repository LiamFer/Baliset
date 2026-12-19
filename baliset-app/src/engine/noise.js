export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const mix = (a, b, t) => a + (b - a) * t;

export function hash(s) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rand(seed) {
  return () => {
    let t = (seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Ruído contínuo de baixa frequência para o lençol base do deserto.
export function noise2(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sm = (t) => t * t * (3 - 2 * t);
  const h = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + seed * 0.013) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1;
  };
  const u = sm(fx);
  const v = sm(fz);
  return mix(mix(h(ix, iz), h(ix + 1, iz), u), mix(h(ix, iz + 1), h(ix + 1, iz + 1), u), v);
}

export function ridgedNoise(x, z, seed) {
  const n = 1 - Math.abs(noise2(x, z, seed));
  return n * n;
}

export function groundHeight(x, z) {
  return (
    noise2(x * 0.0017, z * 0.0017, 72) * 1.25 +
    noise2(x * 0.0046, z * 0.0046, 91) * 0.42 +
    noise2(x * 0.011, z * 0.011, 117) * 0.09
  );
}
