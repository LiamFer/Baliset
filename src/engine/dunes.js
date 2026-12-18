import { DUNE_TYPES } from './constants.js';
import { clamp, groundHeight, hash, mix, noise2, rand, smoothstep } from './noise.js';

export function spiral(i) {
  if (!i) return [0, 0];
  const a = i * 2.3999632297;
  const r = 450 * Math.sqrt(i);
  return [r * Math.cos(a), r * Math.sin(a)];
}

export function pickBalancedMorphology(title, songs) {
  const counts = {};
  DUNE_TYPES.forEach((t) => {
    counts[t] = 0;
  });
  songs.forEach((s) => {
    counts[s.morphology] = (counts[s.morphology] || 0) + 1;
  });
  const minCount = Math.min(...Object.values(counts));
  const candidates = DUNE_TYPES.filter((t) => counts[t] === minCount);
  const pref = DUNE_TYPES[hash(title) % DUNE_TYPES.length];
  return candidates.includes(pref) ? pref : candidates[hash(title) % candidates.length];
}

// 5 famílias clássicas de dunas eólicas naturais com distorção macro pelo vento:
// silhuetas orgânicas, sem formas em +, X ou platôs artificiais.
export function makeDuneField(seed, R, H, maturity = 0, worldX = 0, worldZ = 0, type = 'barchan', forgotten = 0) {
  const random = rand(seed);
  const angle = random() * Math.PI * 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const phase = random() * Math.PI * 2;
  const roughSeed = seed + 137;
  const m = clamp(maturity, 0, 1);
  const fg = clamp(forgotten, 0, 1);
  const subVar = random();
  const uStretch = 0.78 + random() * 0.52;
  const vStretch = 0.76 + random() * 0.5;
  const heightScaleFactor = 0.76 + random() * 0.46;
  const mirror = random() < 0.5 ? 1 : -1;
  const hornAsym = 0.6 + random() * 0.68;
  const barchanArc = 0.76 + random() * 0.56;
  const seifAmpA = 0.4 + random() * 0.42;
  const seifAmpB = 0.14 + random() * 0.2;
  const seifFreq = 0.85 + random() * 0.45;
  const transCurve = 0.22 + random() * 0.34;
  const transWaves = subVar < 0.46 ? 2 : 3;
  const transSkew = (random() - 0.5) * 0.45;
  const paraSpread = 0.68 + random() * 0.38;
  const draaTilt = (random() - 0.5) * 0.32;
  const Hs = H * heightScaleFactor;

  let uMin, uMax, vHalf;
  if (type === 'barchan') {
    uMin = -2.65 * R * uStretch;
    uMax = 2.55 * R * uStretch;
    vHalf = 1.95 * R * vStretch;
  } else if (type === 'seif') {
    uMin = -(3.1 + m * 0.4) * R * uStretch;
    uMax = (3.1 + m * 0.4) * R * uStretch;
    vHalf = 2.55 * R * vStretch;
  } else if (type === 'transverse') {
    uMin = -3.25 * R * uStretch;
    uMax = 3.15 * R * uStretch;
    vHalf = (2.6 + m * 0.3) * R * vStretch;
  } else if (type === 'parabolic') {
    uMin = -(2.95 + m * 0.3) * R * uStretch;
    uMax = 2.25 * R * uStretch;
    vHalf = 2.05 * R * vStretch;
  } else {
    uMin = -3.45 * R * uStretch;
    uMax = 3.25 * R * uStretch;
    vHalf = 2.65 * R * vStretch;
  }

  // Perfil eólico real: barlavento (d<=0) sobe convexo até a crista; sotavento (d>0)
  // despenca com quina nítida (slip face ~32°) e suaviza somente no encontro com o chão.
  const aeolianProfile = (d, windward, lee) => {
    if (d <= 0) {
      const t = clamp(-d / windward, 0, 1);
      return Math.pow(1 - Math.pow(t, 1.45), 1.85);
    }
    const t = clamp(d / lee, 0, 1);
    return Math.pow(1 - t, 1.42) * (1 + 0.34 * t);
  };

  const smoothMax = (a, b, k) => {
    const m0 = Math.min(a, b);
    if (m0 <= 0 || k <= 0.0001) return Math.max(a, b);
    const s = Math.min(1, m0 / (k * 0.35));
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return mix(a, b, h) + s * k * h * (1 - h);
  };

  const barchanLobe = (u, v, cx, cv, rot, scale, heightScale, phaseOffset, asym) => {
    const dx = u - cx;
    const dv = v - cv;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const lu = dx * cs - dv * sn;
    const lv = dx * sn + dv * cs;
    const span = R * 1.26 * scale * (lv < 0 ? asym : 2 - asym);
    const q = lv / span;
    const aq = Math.abs(q);
    if (aq > 1.08) return 0;
    const edge = 1 - smoothstep(0.88, 1.08, aq);
    const cross = Math.pow(Math.max(0, 1 - q * q), 0.48);
    const crestU = R * scale * ((barchanArc + m * 0.24) * q * q - 0.4) + R * scale * 0.06 * Math.sin(q * 3.1 + phaseOffset);
    const d = lu - crestU;
    const windLen = R * 1.12 * scale * (1 - 0.28 * q * q);
    const leeLen = R * 0.28 * scale * (1 - 0.22 * q * q);
    const profile = aeolianProfile(d, windLen, leeLen);
    const crestMod = 0.92 + 0.08 * Math.sin(q * 2.3 + phaseOffset);
    return Hs * heightScale * cross * edge * profile * crestMod;
  };

  const seifSpineV = (u) =>
    R * ((seifAmpA + m * 0.1) * Math.sin(u / (seifFreq * R) + phase) + seifAmpB * Math.sin(u / (1.65 * R) + phase * 1.7));

  const crestAnchors = [];
  if (type === 'barchan') {
    [-0.55, -0.15, 0.22, 0.58].forEach((q) => {
      const lv = q * R * 1.16 * (q < 0 ? hornAsym : 2 - hornAsym);
      const lu = R * ((barchanArc + m * 0.24) * q * q - 0.4);
      crestAnchors.push([lu, lv]);
    });
  } else if (type === 'seif') {
    [-1.95, -0.65, 0.55, 1.8].forEach((f) => {
      const u = f * R;
      crestAnchors.push([u, seifSpineV(u)]);
    });
  } else if (type === 'transverse') {
    [
      [-0.95, -0.75],
      [0.05, 0.15],
      [1.05, -0.55],
      [-0.15, 0.85],
    ].forEach(([vOff, waveShift]) => {
      const v = vOff * R;
      const u = waveShift * R + R * (transCurve * Math.sin(v / (1.15 * R) + phase) + 0.12 * vOff);
      crestAnchors.push([u, v]);
    });
  } else if (type === 'parabolic') {
    [-0.78, -0.26, 0.26, 0.78].forEach((q) => {
      const v = q * R * paraSpread * 0.98;
      const u = R * (0.96 - (1.75 + m * 0.3) * q * q);
      crestAnchors.push([u, v]);
    });
  } else {
    [
      [-0.55, -0.2],
      [0.15, 0.35],
      [0.85, -0.25],
      [-0.95, 0.65],
    ].forEach(([u, v]) => crestAnchors.push([u * R, v * R]));
  }

  const field = (x, z) => {
    const u0 = (x * ca + z * sa) / uStretch;
    const v0 = (mirror * (-x * sa + z * ca)) / vStretch;
    // Distorção macro contínua do vento quebra qualquer curva matemática rígida.
    const u = u0 + noise2(u0 * 0.011, v0 * 0.011, seed + 17) * R * 0.22;
    const v = v0 + noise2(u0 * 0.011, v0 * 0.011, seed + 43) * R * 0.2;
    let uplift = 0;

    if (type === 'barchan') {
      uplift = barchanLobe(u, v, 0, 0, 0, 1.02, 0.94, phase, hornAsym);
      const satStr = subVar > 0.45 ? 0.34 + m * 0.34 : 0.28 * clamp((m - 0.22) / 0.78, 0, 1);
      if (satStr > 0.02) {
        const sec = barchanLobe(u, v, -R * 1.02, R * 0.44 * (hornAsym > 1 ? -1 : 1), 0.16, 0.54, satStr, phase + 1.4, 1.12);
        uplift = smoothMax(uplift, sec, Hs * 0.14);
      }
    } else if (type === 'seif') {
      const halfLen = (2.62 + m * 0.48) * R;
      const along = Math.abs(u) / halfLen;
      if (along < 1.06) {
        const spineV = seifSpineV(u);
        const spineSlope =
          ((seifAmpA + m * 0.1) / seifFreq) * Math.cos(u / (seifFreq * R) + phase) +
          (seifAmpB / 1.65) * Math.cos(u / (1.65 * R) + phase * 1.7);
        const dv = (v - spineV) / Math.sqrt(1 + spineSlope * spineSlope * 0.55);
        const slopeSwitch = Math.sin(u / (1.25 * R) + phase * 0.6) * 0.12;
        const leftW = R * (0.38 - slopeSwitch);
        const rightW = R * (0.19 + slopeSwitch * 0.5);
        const across = aeolianProfile(dv, leftW, rightW);
        const ends = 1 - smoothstep(0.66, 1.04, along);
        const saddle = 0.72 + 0.28 * Math.sin(u / (0.66 * R) + phase * 0.9);
        uplift = Hs * 0.96 * across * ends * saddle;
        if (subVar > 0.42 && u > -R * 0.4) {
          const spurU = u - R * 0.1;
          const spurBase = seifSpineV(R * 0.1);
          const spurV = spurBase + Math.max(0, spurU) * 0.36 + R * 0.14 * Math.sin(spurU / R + phase);
          const spurEnds = smoothstep(0, R * 0.6, spurU) * (1 - smoothstep(R * 1.4, R * 2.35, spurU));
          const spur = Hs * (0.46 + 0.16 * m) * aeolianProfile(v - spurV, R * 0.32, R * 0.16) * spurEnds;
          uplift = smoothMax(uplift, spur, Hs * 0.16);
        }
      }
    } else if (type === 'transverse') {
      const span = (2.28 + m * 0.28) * R;
      const q = v / span;
      if (Math.abs(q) < 1.08) {
        const ends = 1 - smoothstep(0.7, 1.06, Math.abs(q));
        const shoulder = Math.pow(Math.max(0, 1 - q * q), 0.28);
        const waveStep = (transWaves === 2 ? 1.42 : 1.1) * R;
        let best = 0;
        for (let wi = 0; wi < transWaves; wi++) {
          const vShift = v - (wi - 0.5) * R * 0.3 * transSkew;
          const centerOffset = (wi - (transWaves - 1) * 0.5) * waveStep;
          const wavePhase = phase + wi * 1.65;
          const crestU =
            centerOffset +
            R * (transCurve * Math.sin(vShift / (1.05 * R) + wavePhase) + 0.12 * Math.cos(vShift / (1.85 * R) + wavePhase));
          const amp = 1.0 - wi * (0.18 - 0.04 * m);
          const waveFade = 1 - smoothstep(0.55 + wi * 0.06, 0.98, Math.abs(q + (wi - 0.6) * 0.12 * transSkew));
          const w =
            aeolianProfile(u - crestU, R * (0.82 - 0.06 * wi), R * 0.26) *
            (0.84 + 0.16 * Math.sin(vShift / (0.8 * R) + wavePhase)) *
            amp *
            waveFade;
          best = smoothMax(best, w, 0.08);
        }
        uplift = Hs * 0.88 * ends * shoulder * best;
      }
    } else if (type === 'parabolic') {
      const vScale = R * paraSpread * (1.14 + m * 0.12);
      const q = v / vScale;
      const aq = Math.abs(q);
      if (aq < 1.12) {
        const edge = 1 - smoothstep(0.84, 1.12, aq);
        const kArm = 1.75 + m * 0.3;
        const noseU = R * (0.96 - kArm * q * q) + R * 0.05 * Math.sin(q * 2.5 + phase);
        const slope = (-2 * R * kArm * q) / vScale;
        const d = (u - noseU) / Math.sqrt(1 + slope * slope * 0.65);
        const rim = aeolianProfile(d, R * 0.34, R * 0.62);
        const crestHeight = 0.46 + 0.54 * Math.pow(Math.max(0, 1 - q * q), 0.65);
        const armFade = 1 - smoothstep(1.85 * R, 2.7 * R + m * 0.28 * R, -u);
        uplift = Hs * 0.92 * edge * rim * crestHeight * armFade;
      }
    } else {
      // Megaduna composta natural (Draa): grande onda mestra assimétrica fundida a 2 ondas secundárias no flanco.
      const main = barchanLobe(u, v, R * 0.18, 0, draaTilt, 1.38, 0.98, phase, hornAsym * 0.92);
      const flank1 = barchanLobe(u, v, -R * 0.88, -R * 0.48, draaTilt - 0.22, 0.92, 0.72 * (0.78 + m * 0.22), phase + 1.8, 1.08);
      const flank2 = barchanLobe(u, v, -R * 0.42, R * 0.72, draaTilt + 0.2, 0.76, 0.56 * (0.72 + m * 0.28), phase + 3.5, 0.88);
      uplift = smoothMax(smoothMax(main, flank1, Hs * 0.22), flank2, Hs * 0.18);
    }

    const uWorld = u0 * uStretch;
    const vWorld = mirror * v0 * vStretch;
    const uSpan = (uMax - uMin) * 0.5;
    const uMid = (uMin + uMax) * 0.5;
    const edgeU = 1 - smoothstep(0.84, 0.98, Math.abs(uWorld - uMid) / uSpan);
    const edgeV = 1 - smoothstep(0.84, 0.98, Math.abs(vWorld) / vHalf);
    const boxFade = edgeU * edgeV;
    uplift *= boxFade;

    if (uplift <= 0.0001) return groundHeight(worldX + x, worldZ + z);
    const wx = u0 + noise2(u0 * 0.015, v0 * 0.017, roughSeed + 5) * R * 0.038;
    const wz = v0 + noise2(u0 * 0.015, v0 * 0.017, roughSeed + 11) * R * 0.038;
    const broad = noise2(wx * 0.026, wz * 0.026, roughSeed + 23);
    const medium = noise2(wx * 0.058, wz * 0.058, roughSeed + 41);
    const erosion = 1 + broad * (0.048 + fg * 0.075) + medium * (0.016 + fg * 0.032);
    return groundHeight(worldX + x, worldZ + z) + Math.max(0, uplift * erosion);
  };

  const toWorld = (lu, lv) => {
    const u = lu * uStretch;
    const v = mirror * lv * vStretch;
    return [u * ca - v * sa, u * sa + v * ca];
  };

  field.anchors = (count) => {
    const pts = [];
    for (let i = 0; i < count; i++) {
      const [lu, lv] = crestAnchors[i % crestAnchors.length];
      const jitter = Math.floor(i / crestAnchors.length) * R * 0.18;
      pts.push(toWorld(lu + jitter, lv));
    }
    return pts;
  };

  field.crestSamples = () => {
    const pts = [];
    for (let i = 0; i < crestAnchors.length - 1; i++) {
      const [a0, b0] = crestAnchors[i];
      const [a1, b1] = crestAnchors[i + 1];
      for (let k = 0; k < 3; k++) {
        const t = k / 3;
        pts.push(toWorld(mix(a0, a1, t), mix(b0, b1, t)));
      }
    }
    pts.push(toWorld(crestAnchors[crestAnchors.length - 1][0], crestAnchors[crestAnchors.length - 1][1]));
    return pts;
  };

  field.outpostSpot = () => toWorld(R * 0.95, R * 0.32);
  field.meta = { angle, ca, sa, maturity: m, type, uMin, uMax, vHalf };
  return field;
}
