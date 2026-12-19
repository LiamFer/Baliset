import { clamp, groundHeight, mix, noise2, rand, ridgedNoise, smoothstep } from './noise.js';

// Gera uma mesa rochosa natural assimétrica estilo Wadi Rum / Shield Wall:
// escarpas íngremes estratificadas, fendas verticais, saia arenosa (talus) e platô erodido.
export function makeMesaField(seed, rx, rz, maxHeight, worldX, worldZ) {
  const random = rand(seed);
  const angle = random() * Math.PI * 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const lobeFreq = 2 + Math.floor(random() * 2);
  const lobePhase = random() * Math.PI * 2;
  const lobeAmp = 0.16 + random() * 0.14;
  const tiltU = (random() - 0.5) * 0.14;
  const tiltV = (random() - 0.5) * 0.12;
  const uMin = -rx * 1.48;
  const uMax = rx * 1.48;
  const vHalf = rz * 1.48;
  const limit = Math.hypot(uMax, vHalf);

  const field = (x, z) => {
    const u0 = x * ca + z * sa;
    const v0 = -x * sa + z * ca;

    // Distorção de domínio para quebrar elipses/retângulos e criar contrafortes irregulares.
    const wu = u0 + noise2(u0 * 0.009, v0 * 0.009, seed + 13) * rx * 0.24;
    const wv = v0 + noise2(u0 * 0.009, v0 * 0.009, seed + 31) * rz * 0.24;

    const nu = wu / rx;
    const nv = wv / rz;
    const radial = Math.hypot(nu, nv);
    if (radial > 1.46) return groundHeight(worldX + x, worldZ + z);

    const theta = Math.atan2(nv, nu);
    const contourMod =
      1 +
      lobeAmp * Math.sin(theta * lobeFreq + lobePhase) +
      0.11 * noise2(Math.cos(theta) * 2.1, Math.sin(theta) * 2.1, seed + 57);
    const rNorm = radial / contourMod;
    if (rNorm >= 1.28) return groundHeight(worldX + x, worldZ + z);

    // Fendas e gargantas nas bordas do penhasco usando ruído de crista.
    const cliffCrag = ridgedNoise(wu * 0.017, wv * 0.017, seed + 79);
    const microCrag = ridgedNoise(wu * 0.042, wv * 0.042, seed + 103);

    // Saia arenosa suave na base (talus) -> paredão íngreme -> platô superior com degraus naturais.
    const apron = (1 - smoothstep(0.68, 1.25, rNorm)) * (0.14 + 0.08 * cliffCrag);
    const cliffStart = 0.62 - cliffCrag * 0.12;
    const cliffEnd = 0.88 + cliffCrag * 0.06;
    const cliff = 1 - smoothstep(cliffStart, cliffEnd, rNorm);

    // Relevo natural no topo da mesa (não é um platô artificial plano).
    const summitSlope = 1 + tiltU * nu + tiltV * nv;
    const summitUndulation =
      noise2(wu * 0.015, wv * 0.015, seed + 139) * 0.09 +
      (cliffCrag - 0.5) * 0.11 +
      (microCrag - 0.5) * 0.04;
    const upperCap = smoothstep(0.45, 0.72, 1 - rNorm) * 0.08;

    let hNorm = Math.max(apron, cliff * (0.86 * summitSlope + summitUndulation + upperCap));

    // Estratificação sedimentar em degraus geológicos no paredão.
    const strataStep = Math.sin(hNorm * 16.0 + cliffCrag * 2.2) * 0.022 * smoothstep(0.18, 0.75, hNorm) * (1 - cliff * 0.55);
    hNorm = clamp(hNorm + strataStep, 0, 1.15);

    return groundHeight(worldX + x, worldZ + z) + hNorm * maxHeight;
  };

  field.meta = { ca, sa, uMin, uMax, vHalf };

  // Encontra o melhor ponto na borda/penhasco para cravar o portal principal do Sietch.
  const findPortalSpot = () => {
    let bestScore = -Infinity;
    let best = { lx: rx * 0.62, lz: 0, nx: 1, nz: 0, h: maxHeight * 0.45 };
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      // Prefere lados voltados para o quadrante sul/leste (visão da câmera inicial e luz solar).
      const facingBias = dz * 0.35 + dx * 0.15;
      for (let rad = 0.56; rad <= 0.86; rad += 0.05) {
        const u = dx * rx * rad;
        const v = dz * rz * rad;
        const lx = u * ca - v * sa;
        const lz = u * sa + v * ca;
        const h0 = field(lx, lz) - groundHeight(worldX + lx, worldZ + lz);
        const hIn = field(lx - (dx * ca - dz * sa) * 10, lz - (dx * sa + dz * ca) * 10) - groundHeight(worldX + lx, worldZ + lz);
        const hOut = field(lx + (dx * ca - dz * sa) * 10, lz + (dx * sa + dz * ca) * 10) - groundHeight(worldX + lx, worldZ + lz);
        const slopeDrop = hIn - hOut;
        const ratio = h0 / maxHeight;
        if (ratio > 0.25 && ratio < 0.72 && slopeDrop > 4) {
          const score = slopeDrop + facingBias * 8 - Math.abs(ratio - 0.46) * 18;
          if (score > bestScore) {
            bestScore = score;
            const outX = dx * ca - dz * sa;
            const outZ = dx * sa + dz * ca;
            const len = Math.hypot(outX, outZ) || 1;
            best = { lx, lz, nx: outX / len, nz: outZ / len, h: h0 };
          }
        }
      }
    }
    return best;
  };

  // Pontos no topo rochoso sólido da mesa para windtraps e bastiões brutalistas.
  const findSummitSpots = (count = 3) => {
    const candidates = [];
    for (let k = 0; k < 28; k++) {
      const rFrac = k < 4 ? 0.14 : 0.32 + (k % 3) * 0.11;
      const a = k * 2.39996 + angle;
      const u = Math.cos(a) * rx * rFrac;
      const v = Math.sin(a) * rz * rFrac;
      const lx = u * ca - v * sa;
      const lz = u * sa + v * ca;
      const lift = field(lx, lz) - groundHeight(worldX + lx, worldZ + lz);
      if (lift > maxHeight * 0.72) {
        candidates.push({ lx, lz, lift, angle: a });
      }
    }
    candidates.sort((a, b) => b.lift - a.lift);
    const chosen = [];
    for (const c of candidates) {
      if (chosen.every((p) => Math.hypot(p.lx - c.lx, p.lz - c.lz) > 26)) {
        chosen.push(c);
        if (chosen.length >= count) break;
      }
    }
    return chosen;
  };

  return {
    seed,
    rx,
    rz,
    maxHeight,
    x: worldX,
    z: worldZ,
    limit,
    isMesa: true,
    field,
    findPortalSpot,
    findSummitSpots,
  };
}

// Posiciona 4 mesas rochosas dinamicamente nos vãos livres fora das músicas e longe das cordilheiras.
// Usa worldSeed do usuário para gerar Sietches determinísticas e exclusivas mesmo com 0 músicas.
export function computeRockyMesas(songs, mountainFields, prevMesas = [], worldSeed = 0) {
  const TARGET_COUNT = 4;
  const baseTemplates = [
    { seed: 7103, rx: 145, rz: 102, h: 48, baseAngle: 0.58, baseDist: 820 },
    { seed: 7219, rx: 172, rz: 118, h: 58, baseAngle: 2.35, baseDist: 1160 },
    { seed: 7349, rx: 158, rz: 108, h: 52, baseAngle: -2.05, baseDist: 1420 },
    { seed: 7487, rx: 185, rz: 124, h: 64, baseAngle: -0.62, baseDist: 1740 },
  ];

  let templates = baseTemplates;
  if (worldSeed && Number(worldSeed) > 0) {
    const wr = rand((Number(worldSeed) >>> 0) + 4099);
    const rotOffset = wr() * Math.PI * 2;
    templates = baseTemplates.map((tpl, idx) => ({
      seed: tpl.seed + Math.floor(wr() * 50000) + idx * 97,
      rx: Math.round(tpl.rx * (0.9 + wr() * 0.22)),
      rz: Math.round(tpl.rz * (0.9 + wr() * 0.22)),
      h: Math.round(tpl.h * (0.92 + wr() * 0.18)),
      baseAngle: tpl.baseAngle + rotOffset + (wr() - 0.5) * 0.42,
      baseDist: Math.round(tpl.baseDist + (wr() - 0.5) * 240),
    }));
  }

  const isFree = (cx, cz, limit, placed) => {
    const mesaPad = limit + 68;
    for (const s of songs) {
      // Reserva sempre o raio máximo de maturidade (R=70) para que praticar uma música nunca colida depois.
      const songPad = Math.max(s.R || 70, 70) * 4.2 + 72;
      if (Math.hypot(cx - s.x, cz - s.z) < mesaPad + songPad) return false;
    }
    for (const m of placed) {
      if (Math.hypot(cx - m.x, cz - m.z) < limit + m.limit + 220) return false;
    }
    for (const mt of mountainFields) {
      if (Math.hypot(cx - mt.x, cz - mt.z) < mt.limit + limit - 100) return false;
    }
    if (Math.hypot(cx, cz) > 4100) return false;
    return true;
  };

  const mesas = [];
  for (let idx = 0; idx < TARGET_COUNT; idx++) {
    const tpl = templates[idx];
    const approxLimit = Math.hypot(tpl.rx * 1.48, tpl.rz * 1.48);

    // Mantém a mesa anterior se continuar 100% livre (evita reconstruir malhas sem necessidade).
    const existing = prevMesas[idx];
    if (existing && isFree(existing.x, existing.z, existing.limit, mesas)) {
      mesas.push(existing);
      continue;
    }

    let placedSpot = null;
    for (let ring = 0; ring < 28 && !placedSpot; ring++) {
      const dist = tpl.baseDist + ring * 130;
      const steps = 18;
      for (let aIdx = 0; aIdx < steps; aIdx++) {
        const sign = aIdx % 2 === 0 ? 1 : -1;
        const offset = Math.ceil(aIdx / 2) * ((Math.PI * 2) / steps) * sign;
        const ang = tpl.baseAngle + offset + ring * 0.27;
        const cx = Math.cos(ang) * dist;
        const cz = Math.sin(ang) * dist;
        if (isFree(cx, cz, approxLimit, mesas)) {
          placedSpot = { cx, cz };
          break;
        }
      }
    }

    if (placedSpot) {
      mesas.push(makeMesaField(tpl.seed, tpl.rx, tpl.rz, tpl.h, placedSpot.cx, placedSpot.cz));
    }
  }

  return mesas;
}
