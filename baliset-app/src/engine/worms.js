import * as THREE from 'three';
import { mix, rand, smoothstep } from './noise.js';
import { markShared } from './outposts.js';
import { makeSoftDustMaterial } from './sky.js';

export function createWormAssets() {
  const RING_COUNT = 68;
  const RAD_COUNT = 24;
  const BODY_LEN = 172;
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.14, side: THREE.FrontSide });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x23100E, roughness: 0.74, metalness: 0.18 });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xEED09A, roughness: 0.32, metalness: 0.1 });
  const gulletMat = new THREE.MeshBasicMaterial({ color: 0x0E0203, side: THREE.DoubleSide });

  const TAIL_TIP_IDX = RING_COUNT * RAD_COUNT;
  const baseIndices = new Uint16Array((RING_COUNT - 1) * RAD_COUNT * 6 + RAD_COUNT * 3);
  let ptr = 0;
  for (let i = 0; i < RING_COUNT - 1; i++) {
    for (let j = 0; j < RAD_COUNT; j++) {
      const jn = (j + 1) % RAD_COUNT;
      const a = i * RAD_COUNT + j;
      const b = i * RAD_COUNT + jn;
      const c = (i + 1) * RAD_COUNT + j;
      const d = (i + 1) * RAD_COUNT + jn;
      baseIndices[ptr++] = a;
      baseIndices[ptr++] = b;
      baseIndices[ptr++] = c;
      baseIndices[ptr++] = b;
      baseIndices[ptr++] = d;
      baseIndices[ptr++] = c;
    }
  }
  const lastRingStart = (RING_COUNT - 1) * RAD_COUNT;
  for (let j = 0; j < RAD_COUNT; j++) {
    const jn = (j + 1) % RAD_COUNT;
    baseIndices[ptr++] = lastRingStart + j;
    baseIndices[ptr++] = lastRingStart + jn;
    baseIndices[ptr++] = TAIL_TIP_IDX;
  }

  const cowlGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(8.55, -0.4),
      new THREE.Vector2(8.85, 0.8),
      new THREE.Vector2(8.45, 2.2),
      new THREE.Vector2(7.35, 3.1),
      new THREE.Vector2(5.95, 2.7),
      new THREE.Vector2(4.95, 0.8),
      new THREE.Vector2(3.6, -1.6),
      new THREE.Vector2(0.05, -2.4),
    ],
    28
  );
  cowlGeo.rotateX(Math.PI * 0.5);
  const throatCapGeo = new THREE.CircleGeometry(4.6, 20);
  const toothGeo = new THREE.ConeGeometry(0.24, 2.2, 5);

  return {
    RING_COUNT,
    RAD_COUNT,
    BODY_LEN,
    bodyMat,
    lipMat,
    toothMat,
    gulletMat,
    baseIndices,
    cowlGeo,
    throatCapGeo,
    toothGeo,
    dispose() {
      bodyMat.dispose();
      lipMat.dispose();
      toothMat.dispose();
      gulletMat.dispose();
      cowlGeo.dispose();
      throatCapGeo.dispose();
      toothGeo.dispose();
    },
  };
}

const _swN = new THREE.Vector3();
const _swB = new THREE.Vector3();
const _swN0 = new THREE.Vector3();
const _swB0 = new THREE.Vector3();
const _swF0 = new THREE.Vector3();
const _swQ = new THREE.Quaternion();
const _swM4 = new THREE.Matrix4();
const _wormSphere = new THREE.Sphere();

export function createSandwormInstance(A, dustCloudTex, worldTerrainHeight, ownerSong = null, initialTimer = 4.2, isRockBlocked = null, options = null) {
  const isElder = Boolean(options?.isElder);
  const vertCount = A.RING_COUNT * A.RAD_COUNT + 1;
  const r = rand((ownerSong ? ownerSong.seed : isElder ? 13107 : 9071) + 731);
  const fg = ownerSong ? ownerSong.forgotten : 0;
  const girthScale = isElder
    ? 12.2 + r() * 1.8
    : (0.72 + r() * 0.62) * (ownerSong ? 0.84 + fg * 0.28 : 1.0);
  const lengthScale = isElder
    ? 11.2 + r() * 1.4
    : (0.78 + r() * 0.6) * (ownerSong ? 0.86 + fg * 0.3 : 1.0);
  const archScale = isElder ? 9.5 + r() * 2.4 : 0.72 + r() * 0.58;
  const wiggleAmp = (isElder ? 70 + r() * 50 : r() < 0.3 ? 0 : 4 + r() * 11) * (isElder ? 1.0 : girthScale);
  const wiggleFreq = isElder ? 2.6 + r() * 0.6 : 1.8 + r() * 1.8;
  const segFreq = 26 + Math.floor(r() * 24);
  const plateRelief = 0.055 + r() * 0.08;
  const ribFreq = 8 + Math.floor(r() * 12);
  const ribAmp = 0.012 + r() * 0.026;
  const spinSpeed = isElder ? (r() < 0.5 ? 1 : -1) * (0.09 + r() * 0.14) : (r() < 0.5 ? 1 : -1) * (0.18 + r() * 0.44);
  const cycleDur = isElder ? 28 + r() * 12 : 17 + r() * 10;

  const creasePalette = [0x150807, 0x220B0A, 0x1B0D0A, 0x29110E];
  const platePalette = [0x3E1D17, 0x522618, 0x331819, 0x612E1B];
  const dustPalette = [0x7A3720, 0x9B4622, 0x6A2B1C, 0xB25624];
  const cCrease = new THREE.Color(creasePalette[Math.floor(r() * creasePalette.length)]);
  const cPlate = new THREE.Color(platePalette[Math.floor(r() * platePalette.length)]);
  const cDust = new THREE.Color(dustPalette[Math.floor(r() * dustPalette.length)]);
  const tmpC = new THREE.Color();

  const ringRadii = new Float32Array(A.RING_COUNT);
  const ringSlopes = new Float32Array(A.RING_COUNT);
  const col = new Float32Array(vertCount * 3);
  const tailPower = 1.15 + r() * 0.45;
  for (let i = 0; i < A.RING_COUNT; i++) {
    const t = i / (A.RING_COUNT - 1);
    const tailTipTaper = 1 - 0.62 * smoothstep(0.88, 1.0, t);
    const baseR =
      (t < 0.07 ? mix(8.5, 8.0, t / 0.07) : t < 0.34 ? mix(8.0, 8.7, (t - 0.07) / 0.27) : mix(8.7, 2.0, Math.pow((t - 0.34) / 0.66, tailPower))) *
      tailTipTaper;
    const segPhase = (t * segFreq) % 1;
    const plate = Math.pow(segPhase, 0.45) * plateRelief - smoothstep(0.84, 1.0, segPhase) * (plateRelief * 0.75);
    ringRadii[i] = baseR * (1 + plate) * girthScale;
    const segShade = smoothstep(0.08, 0.75, segPhase);
    for (let j = 0; j < A.RAD_COUNT; j++) {
      const theta = (j / A.RAD_COUNT) * Math.PI * 2;
      const dorsal = Math.max(0, Math.sin(theta)) * 0.58;
      const rib = 0.5 + 0.5 * Math.cos(theta * ribFreq);
      tmpC.copy(cCrease).lerp(cPlate, segShade).lerp(cDust, (dorsal * 0.48 + rib * 0.2) * segShade);
      const vIdx = (i * A.RAD_COUNT + j) * 3;
      col[vIdx] = tmpC.r;
      col[vIdx + 1] = tmpC.g;
      col[vIdx + 2] = tmpC.b;
    }
  }
  {
    tmpC.copy(cCrease).lerp(cPlate, 0.35);
    const tipVIdx = A.RING_COUNT * A.RAD_COUNT * 3;
    col[tipVIdx] = tmpC.r;
    col[tipVIdx + 1] = tmpC.g;
    col[tipVIdx + 2] = tmpC.b;
  }
  const bodyLen = A.BODY_LEN * lengthScale;
  for (let i = 0; i < A.RING_COUNT; i++) {
    const prev = ringRadii[Math.max(0, i - 1)];
    const next = ringRadii[Math.min(A.RING_COUNT - 1, i + 1)];
    ringSlopes[i] = (next - prev) / ((bodyLen / (A.RING_COUNT - 1)) * (i === 0 || i === A.RING_COUNT - 1 ? 1 : 2));
  }

  const group = new THREE.Group();
  const root = new THREE.Group();
  root.visible = false;
  group.add(root);

  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  bodyGeo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  bodyGeo.setIndex(new THREE.BufferAttribute(A.baseIndices.slice(), 1));
  const bodyMesh = new THREE.Mesh(bodyGeo, A.bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.frustumCulled = false;
  bodyMesh.userData.sharedMat = true;
  root.add(bodyMesh);

  const head = new THREE.Group();
  const headMat = new THREE.MeshStandardMaterial({ color: cPlate.clone(), roughness: 0.76, metalness: 0.15 });
  const cowl = new THREE.Mesh(A.cowlGeo, headMat);
  cowl.userData.sharedGeo = true;
  cowl.castShadow = true;
  cowl.receiveShadow = true;
  head.add(cowl);
  const throat = markShared(new THREE.Mesh(A.throatCapGeo, A.gulletMat));
  throat.position.z = 0.2;
  head.add(throat);

  [
    [28, 6.15, 1.0, 2.52, -0.68],
    [20, 4.85, 0.78, 1.42, -0.74],
  ].forEach(([cnt, rad, sc, zOff, tilt], ri) => {
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + ri * 0.19;
      const tPivot = new THREE.Group();
      tPivot.position.set(Math.cos(a) * rad, Math.sin(a) * rad, zOff);
      tPivot.rotation.z = a + Math.PI * 0.5;
      const tooth = markShared(new THREE.Mesh(A.toothGeo, A.toothMat));
      tooth.scale.setScalar(sc);
      tooth.position.y = 0.92 * sc;
      tooth.rotation.x = tilt;
      tPivot.add(tooth);
      head.add(tPivot);
    }
  });
  root.add(head);

  const makeCraterPlumes = (count, colA, colB) => {
    const list = [];
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: dustCloudTex,
          color: i % 2 === 0 ? colA : colB,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: true,
          rotation: Math.random() * Math.PI * 2,
        })
      );
      sp.visible = false;
      group.add(sp);
      list.push({ sp, life: Math.random(), vx: 0, vy: 0, vz: 0, size: 24 });
    }
    return list;
  };

  const makeSpray = (count, colorHex, sizePx) => {
    const pPos = new Float32Array(count * 3);
    const pVel = new Float32Array(count * 3);
    const pLife = new Float32Array(count);
    for (let i = 0; i < count; i++) pLife[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pts = new THREE.Points(geo, makeSoftDustMaterial(dustCloudTex, colorHex, sizePx, 0.52));
    pts.frustumCulled = false;
    group.add(pts);
    return { pts, geo, pos: pPos, vel: pVel, life: pLife, count, activeAny: false };
  };

  const inst = {
    group,
    root,
    isElder,
    bodyMesh,
    bodyGeo,
    head,
    cowl,
    ownerSong,
    girthScale,
    lengthScale,
    archScale,
    bodyLen,
    wiggleAmp,
    wiggleFreq,
    ribFreq,
    ribAmp,
    spinSpeed,
    ringRadii,
    ringSlopes,
    entryPlumes: makeCraterPlumes(16, 0xBF491F, 0xF28E13),
    exitPlumes: makeCraterPlumes(16, 0xBF491F, 0xF2A81D),
    entrySpray: makeSpray(96, 0xF28E13, 5.2),
    exitSpray: makeSpray(96, 0xF28E13, 5.2),
    bodyCascade: makeSpray(100, 0xF2A81D, 4.2),
    spinePts: Array.from({ length: A.RING_COUNT }, () => new THREE.Vector3()),
    spineTan: Array.from({ length: A.RING_COUNT }, () => new THREE.Vector3()),
    groundYCache: new Float32Array(isElder ? 96 : 28),
    cacheSMin: -A.BODY_LEN * lengthScale - 24,
    cacheSMax: (isElder ? 2400 : 185 * lengthScale) + A.BODY_LEN * lengthScale + 24,
    groundDirty: true,
    refreshGroundCache() {
      const ox = ownerSong ? ownerSong.x : 0;
      const oz = ownerSong ? ownerSong.z : 0;
      const ca = Math.cos(this.dirAngle);
      const sa = Math.sin(this.dirAngle);
      const span = this.cacheSMax - this.cacheSMin;
      const n = this.groundYCache.length;
      for (let k = 0; k < n; k++) {
        const sv = this.cacheSMin + (k / (n - 1)) * span;
        this.groundYCache[k] = worldTerrainHeight(ox + this.originX + ca * sv, oz + this.originZ + sa * sv);
      }
      this.groundDirty = false;
    },
    sampleGroundAtS(sVal) {
      const last = this.groundYCache.length - 1;
      const u = clamp((sVal - this.cacheSMin) / (this.cacheSMax - this.cacheSMin), 0, 1) * last;
      const idx = Math.min(last - 1, Math.floor(u));
      const frac = u - idx;
      return mix(this.groundYCache[idx], this.groundYCache[idx + 1], frac);
    },
    timer: initialTimer,
    cycleDur,
    originX: 0,
    originZ: 0,
    dirAngle: 0.55,
    craterA: new THREE.Vector4(0, 0, 0, 0),
    craterB: new THREE.Vector4(0, 0, 0, 0),
    pathHitsRock(ox0 = this.originX, oz0 = this.originZ, ang = this.dirAngle) {
      if (!isRockBlocked) return false;
      const ox = ownerSong ? ownerSong.x : 0;
      const oz = ownerSong ? ownerSong.z : 0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const arcSpan = 185 * lengthScale;
      for (let k = 0; k <= 5; k++) {
        const sv = mix(-bodyLen * 0.45, arcSpan + bodyLen * 0.25, k / 5);
        if (isRockBlocked(ox + ox0 + ca * sv, oz + oz0 + sa * sv)) return true;
      }
      return false;
    },
    pickTarget() {
      let fallback = null;
      if (isElder) {
        // Ancião: avança rasgando a areia com o dorso e ergue o pescoço colossal acima das montanhas
        this.archScale = 9.2 + Math.random() * 2.6;
        this.cycleDur = 30 + Math.random() * 12;
        this.elderRiseMax = 620 + Math.random() * 220;
        this.elderSwayDir = Math.random() < 0.5 ? 1 : -1;
      }
      for (let attempt = 0; attempt < 24; attempt++) {
        let candX, candZ, candAng;
        if (ownerSong) {
          const m = ownerSong.heightField.meta;
          const safeR = Math.max(Math.abs(m.uMin), Math.abs(m.uMax), m.vHalf) + 80 + 25 * girthScale;
          const a = Math.random() * Math.PI * 2;
          candX = Math.cos(a) * safeR;
          candZ = Math.sin(a) * safeR;
          candAng = a + Math.PI * 0.5 + (Math.random() - 0.5) * 0.75;
        } else if (isElder) {
          const minDist = options?.minDist || 10300;
          const maxDist = options?.maxDist || 11400;
          const a = Math.random() * Math.PI * 2;
          const dist = minDist + Math.random() * (maxDist - minDist);
          candX = Math.cos(a) * dist;
          candZ = Math.sin(a) * dist;
          // Corre tangencialmente ao longo do vale externo para exibir toda a silhueta serpentina
          candAng = a + Math.PI * 0.5 + (Math.random() - 0.5) * 0.7;
          if (!fallback) fallback = { candX, candZ, candAng };
          if (worldTerrainHeight(candX, candZ) < 260) {
            this.originX = candX;
            this.originZ = candZ;
            this.dirAngle = candAng;
            this.groundDirty = true;
            return;
          }
          continue;
        } else {
          const a = Math.random() * Math.PI * 2;
          const dist = 580 + Math.random() * 520;
          candX = Math.cos(a) * dist;
          candZ = Math.sin(a) * dist;
          candAng = a + Math.PI * 0.5 + (Math.random() - 0.5) * 0.9;
        }
        if (!fallback) fallback = { candX, candZ, candAng };
        if (!this.pathHitsRock(candX, candZ, candAng)) {
          this.originX = candX;
          this.originZ = candZ;
          this.dirAngle = candAng;
          this.groundDirty = true;
          return;
        }
      }
      this.originX = fallback.candX;
      this.originZ = fallback.candZ;
      this.dirAngle = fallback.candAng;
      this.groundDirty = true;
    },
  };
  inst.pickTarget();
  return inst;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function updateWormCraterPlumes(list, cx, cz, baseY, sc, dt, power, visible) {
  for (let i = 0; i < list.length; i++) {
    const pl = list[i];
    if (!visible) {
      pl.sp.visible = false;
      continue;
    }
    pl.life += dt * (0.55 + 0.45 * power);
    if (pl.life >= 1) {
      pl.life = 0;
      if (power > 0.04) {
        const a = Math.random() * Math.PI * 2;
        const r = (6 + Math.random() * 13) * sc;
        pl.sp.visible = true;
        pl.sp.position.set(cx + Math.cos(a) * r, baseY + 1.5 + Math.random() * 4, cz + Math.sin(a) * r);
        pl.vx = Math.cos(a) * (8 + Math.random() * 14) * sc;
        pl.vy = (7 + Math.random() * 15) * power * sc;
        pl.vz = Math.sin(a) * (8 + Math.random() * 14) * sc;
        pl.size = (24 + Math.random() * 26 * power) * sc;
      } else {
        pl.sp.visible = false;
      }
    }
    if (pl.sp.visible) {
      pl.sp.position.x += pl.vx * dt;
      pl.sp.position.y += pl.vy * dt;
      pl.sp.position.z += pl.vz * dt;
      pl.vy -= 4.8 * dt;
      pl.vx *= 0.985;
      pl.vz *= 0.985;
      const psc = pl.size * (0.55 + pl.life * 1.25);
      pl.sp.scale.set(psc, psc * 0.78, 1);
      pl.sp.material.rotation += dt * 0.35;
      pl.sp.material.opacity = Math.sin(pl.life * Math.PI) * 0.42 * power;
    }
  }
}

function updateWormSpray(spr, cx, cz, baseY, sc, dt, power, inRange) {
  if (!inRange) {
    spr.pts.visible = false;
    spr.activeAny = false;
    return;
  }
  spr.pts.visible = power > 0.02 || spr.activeAny;
  if (!spr.pts.visible) return;
  let any = false;
  for (let i = 0; i < spr.count; i++) {
    spr.life[i] += dt * (0.85 + power * 0.75);
    if (spr.life[i] >= 1) {
      if (power > 0.04) {
        spr.life[i] = 0;
        any = true;
        const a = Math.random() * Math.PI * 2;
        const r = (5 + Math.random() * 10) * sc;
        spr.pos[i * 3] = cx + Math.cos(a) * r;
        spr.pos[i * 3 + 1] = baseY + 0.8;
        spr.pos[i * 3 + 2] = cz + Math.sin(a) * r;
        const outSpd = (9 + Math.random() * 18 * power) * sc;
        spr.vel[i * 3] = Math.cos(a) * outSpd;
        spr.vel[i * 3 + 1] = (10 + Math.random() * 19) * power * sc;
        spr.vel[i * 3 + 2] = Math.sin(a) * outSpd;
      } else {
        spr.pos[i * 3 + 1] = -500;
      }
    } else if (spr.pos[i * 3 + 1] > -200) {
      any = true;
      spr.pos[i * 3] += spr.vel[i * 3] * dt;
      spr.pos[i * 3 + 1] += spr.vel[i * 3 + 1] * dt;
      spr.pos[i * 3 + 2] += spr.vel[i * 3 + 2] * dt;
      spr.vel[i * 3 + 1] -= 15.5 * dt;
    }
  }
  spr.activeAny = any;
  spr.geo.attributes.position.needsUpdate = true;
}

export function updateSandworm(A, sw, dt, elapsed, camera, frustum, sunTargetSnapped, shadowSpan) {
  const offX = sw.ownerSong ? sw.ownerSong.x : 0;
  const offZ = sw.ownerSong ? sw.ownerSong.z : 0;
  const speedMul = sw.ownerSong ? 0.92 + sw.ownerSong.forgotten * 0.38 : 1.0;
  const prevCycle = Math.floor(sw.timer / sw.cycleDur);
  sw.timer += dt * speedMul;
  const curCycle = Math.floor(sw.timer / sw.cycleDur);
  if (curCycle !== prevCycle) {
    sw.pickTarget();
    if (sw.isElder) sw.timer = 0.01;
  }
  if (sw.groundDirty) sw.refreshGroundCache();

  const phase = (sw.timer % sw.cycleDur) / sw.cycleDur;
  const ca = Math.cos(sw.dirAngle);
  const sa = Math.sin(sw.dirAngle);
  const sc = sw.girthScale;
  const arcSpan = sw.isElder ? 2400 : 185 * sw.lengthScale;
  const archHeight = 42 * sw.archScale;
  const bodyLen = sw.bodyLen;
  const exitX = sw.originX + ca * arcSpan;
  const exitZ = sw.originZ + sa * arcSpan;

  const midX = offX + (sw.originX + exitX) * 0.5;
  const midZ = offZ + (sw.originZ + exitZ) * 0.5;
  const dxCam = midX - camera.position.x;
  const dzCam = midZ - camera.position.z;
  const camDistSq = dxCam * dxCam + dzCam * dzCam;
  const nearSun = Math.abs(midX - sunTargetSnapped.x) < shadowSpan + 240 && Math.abs(midZ - sunTargetSnapped.z) < shadowSpan + 240;
  _wormSphere.center.set(midX, sw.isElder ? 320 : 20, midZ);
  _wormSphere.radius = sw.isElder ? 2600 : 290 * Math.max(sw.lengthScale, 1);
  const inFrustum = frustum.intersectsSphere(_wormSphere);

  let entryPow = 0,
    exitPow = 0,
    cascadePow = 0,
    headS = -50;
  let spineUpdated = false;

  if (sw.isElder) {
    // Ancião serpentina continuamente em múltiplas ondas dorsais colossais ao longo de 2,6km do horizonte
    if (phase < 0.16) {
      sw.root.visible = false;
      const t = phase / 0.16;
      const travel = (t - 1.0) * 950;
      const wx = sw.originX + ca * travel;
      const wz = sw.originZ + sa * travel;
      const bulge = smoothstep(0, 0.25, t);
      sw.craterA.set(offX + wx, offZ + wz, bulge, 0);
      sw.craterB.set(0, 0, 0, 0);
      entryPow = 0.4 + 0.85 * bulge;
    } else if (phase < 0.88) {
      sw.root.visible = true;
      const t = (phase - 0.16) / 0.72;
      headS = mix(-60, arcSpan + bodyLen + 110, t);
      const tailS = headS - bodyLen;
      const entryActive = smoothstep(-90, 120, headS) * (1 - smoothstep(-60, 280, tailS));
      const exitActive = smoothstep(arcSpan - 180, arcSpan + 80, headS) * (1 - smoothstep(arcSpan - 80, arcSpan + 260, tailS));

      sw.craterA.set(offX + sw.originX, offZ + sw.originZ, entryActive, 1);
      sw.craterB.set(offX + exitX, offZ + exitZ, exitActive, 1);
      entryPow = entryActive * 1.15;
      exitPow = exitActive * 1.25;
      cascadePow = smoothstep(0, 0.14, t) * (1 - smoothstep(0.84, 1, t));

      sw.bodyMesh.castShadow = false;
      sw.cowl.castShadow = false;

      if (inFrustum) {
        // Corpo rente ao chão: dorso encouroçado rasga a superfície (nunca flutua) e só o pescoço se ergue
        const R0 = sw.ringRadii[10];
        const riseMax = sw.elderRiseMax || 700;
        const rearCenter = arcSpan * 0.6;
        const rearWidth = arcSpan * 0.2;
        const rearAmt = Math.exp(-Math.pow((headS - rearCenter) / rearWidth, 2));
        const neckLen = 760;
        const swayDir = sw.elderSwayDir || 1;
        for (let i = 0; i < A.RING_COUNT; i++) {
          const d = (i / (A.RING_COUNT - 1)) * bodyLen;
          const neckF = Math.pow(Math.max(0, 1 - d / neckLen), 1.55);
          // Pescoço recolhe para trás ao erguer, evitando esticar os anéis
          const sVal = headS - d - neckF * rearAmt * riseMax * 0.42;
          let h;
          let surf = 0;
          if (sVal >= 0 && sVal <= arcSpan) {
            const edge = Math.min(sVal, arcSpan - sVal);
            surf = smoothstep(0, 320, edge);
            const dorsal = -R0 * 0.38 + Math.sin(sVal / 330 - elapsed * 0.9) * R0 * 0.2;
            h = mix(-R0 * 1.6, dorsal, surf);
          } else {
            const dist = sVal < 0 ? -sVal : sVal - arcSpan;
            h = -R0 * 1.6 - dist * 0.55;
          }
          h += neckF * rearAmt * riseMax;
          const lat =
            Math.sin(sVal / 520) * sw.wiggleAmp * surf + Math.sin(elapsed * 0.55 + d * 0.004) * 70 * neckF * rearAmt * swayDir;
          const lx = sw.originX + ca * sVal - sa * lat;
          const lz = sw.originZ + sa * sVal + ca * lat;
          const baseY = sw.sampleGroundAtS(sVal);
          sw.spinePts[i].set(lx, baseY + h, lz);
        }
        spineUpdated = true;
      }
    } else {
      sw.root.visible = false;
      const t = (phase - 0.88) / 0.12;
      sw.craterA.set(0, 0, 0, 0);
      sw.craterB.set(offX + exitX, offZ + exitZ, (1 - t) * 0.65, 1);
      exitPow = (1 - t) * 0.45;
    }
  } else if (phase < 0.28) {
    sw.root.visible = false;
    const t = phase / 0.28;
    const travel = (t - 1.0) * 145 * sw.lengthScale;
    const wx = sw.originX + ca * travel;
    const wz = sw.originZ + sa * travel;
    const bulge = smoothstep(0, 0.22, t);
    sw.craterA.set(offX + wx, offZ + wz, bulge, 0);
    sw.craterB.set(0, 0, 0, 0);
    entryPow = bulge * 0.55;
  } else if (phase < 0.88) {
    sw.root.visible = true;
    const t = (phase - 0.28) / 0.6;
    headS = mix(-6, arcSpan + bodyLen + 14, t);
    const tailS = headS - bodyLen;
    const entryActive = smoothstep(-8, 12, headS) * (1 - smoothstep(-5, 32, tailS));
    const exitActive = smoothstep(arcSpan - 18, arcSpan + 6, headS) * (1 - smoothstep(arcSpan - 8, arcSpan + 28, tailS));

    sw.craterA.set(offX + sw.originX, offZ + sw.originZ, entryActive, 1);
    sw.craterB.set(offX + exitX, offZ + exitZ, exitActive, 1);
    entryPow = entryActive * (tailS < 10 ? 1.0 : 0.45);
    exitPow = exitActive * (headS < arcSpan + 35 ? 1.15 : 0.55);
    cascadePow = smoothstep(0, 0.15, t) * (1 - smoothstep(0.82, 1, t));

    sw.bodyMesh.castShadow = nearSun;
    sw.cowl.castShadow = nearSun;

    if (inFrustum || nearSun) {
      for (let i = 0; i < A.RING_COUNT; i++) {
        const sVal = headS - (i / (A.RING_COUNT - 1)) * bodyLen;
        const u = sVal / arcSpan;
        const h = u >= 0 && u <= 1 ? Math.sin(u * Math.PI) * archHeight : -Math.abs(u < 0 ? u : u - 1) * 105 * sw.archScale;
        const lat = u > 0 && u < 1 ? Math.sin(u * Math.PI) * Math.sin(u * Math.PI * sw.wiggleFreq) * sw.wiggleAmp : 0;
        const lx = sw.originX + ca * sVal - sa * lat;
        const lz = sw.originZ + sa * sVal + ca * lat;
        const baseY = sw.sampleGroundAtS(sVal);
        sw.spinePts[i].set(lx, baseY + h - 4.0 * sc, lz);
      }
      spineUpdated = true;
    }
  } else {
    sw.root.visible = false;
    const t = (phase - 0.88) / 0.12;
    sw.craterA.set(0, 0, 0, 0);
    sw.craterB.set(offX + exitX, offZ + exitZ, (1 - t) * 0.55, 1);
    exitPow = (1 - t) * 0.25;
  }

  if (spineUpdated) {
    for (let i = 0; i < A.RING_COUNT; i++) {
      const pPrev = sw.spinePts[Math.max(0, i - 1)];
      const pNext = sw.spinePts[Math.min(A.RING_COUNT - 1, i + 1)];
      sw.spineTan[i].subVectors(pNext, pPrev).normalize();
    }

    _swN.set(0, 1, 0);
    const T0 = sw.spineTan[0];
    if (Math.abs(T0.y) > 0.96) _swN.set(1, 0, 0);
    _swN.addScaledVector(T0, -_swN.dot(T0)).normalize();
    _swB.crossVectors(T0, _swN).normalize();
    _swN0.copy(_swN);
    _swB0.copy(_swB);
    _swF0.copy(T0).negate();

    const posAttr = sw.bodyGeo.attributes.position;
    const normAttr = sw.bodyGeo.attributes.normal;
    const pArr = posAttr.array;
    const nArr = normAttr.array;
    const roll = elapsed * sw.spinSpeed;
    for (let i = 0; i < A.RING_COUNT; i++) {
      const Ti = sw.spineTan[i];
      if (i > 0) {
        _swQ.setFromUnitVectors(sw.spineTan[i - 1], Ti);
        _swN.applyQuaternion(_swQ).addScaledVector(Ti, -_swN.dot(Ti)).normalize();
        _swB.crossVectors(Ti, _swN).normalize();
      }
      const center = sw.spinePts[i];
      const R = sw.ringRadii[i];
      const sl = sw.ringSlopes[i];
      for (let j = 0; j < A.RAD_COUNT; j++) {
        const theta = (j / A.RAD_COUNT) * Math.PI * 2 + roll;
        const cs = Math.cos(theta);
        const sn = Math.sin(theta);
        const rx = _swN.x * cs + _swB.x * sn;
        const ry = _swN.y * cs + _swB.y * sn;
        const rz = _swN.z * cs + _swB.z * sn;
        const rib = 1 + sw.ribAmp * Math.cos(theta * sw.ribFreq - roll * sw.ribFreq);
        const vIdx = (i * A.RAD_COUNT + j) * 3;
        pArr[vIdx] = center.x + rx * R * rib;
        pArr[vIdx + 1] = center.y + ry * R * rib;
        pArr[vIdx + 2] = center.z + rz * R * rib;
        const nx = rx - sl * Ti.x;
        const ny = ry - sl * Ti.y;
        const nz = rz - sl * Ti.z;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nArr[vIdx] = nx / nLen;
        nArr[vIdx + 1] = ny / nLen;
        nArr[vIdx + 2] = nz / nLen;
      }
    }
    // Ponta fechada da cauda (elimina abertura oca vista por trás)
    const lastI = A.RING_COUNT - 1;
    const tailC = sw.spinePts[lastI];
    const tailT = sw.spineTan[lastI];
    const tipLen = 6.2 * sc;
    const tipVIdx = A.RING_COUNT * A.RAD_COUNT * 3;
    pArr[tipVIdx] = tailC.x + tailT.x * tipLen;
    pArr[tipVIdx + 1] = tailC.y + tailT.y * tipLen;
    pArr[tipVIdx + 2] = tailC.z + tailT.z * tipLen;
    nArr[tipVIdx] = tailT.x;
    nArr[tipVIdx + 1] = tailT.y;
    nArr[tipVIdx + 2] = tailT.z;

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;

    sw.head.scale.setScalar(sc);
    sw.head.position.copy(sw.spinePts[0]);
    sw.head.quaternion.setFromRotationMatrix(_swM4.makeBasis(_swB0, _swN0, _swF0));
    sw.head.rotateZ(-roll);
  }

  const plumeLimit = sw.isElder ? 24000 : 2600;
  const sprayLimit = sw.isElder ? 22000 : 1950;
  const plumesVis = inFrustum && camDistSq < plumeLimit * plumeLimit;
  const sprayVis = inFrustum && camDistSq < sprayLimit * sprayLimit;
  const plumeScale = sw.isElder ? sc * 1.15 : sc;
  const activeEntryX = sw.isElder ? (phase < 0.16 ? sw.craterA.x - offX : sw.originX) : phase < 0.28 ? sw.craterA.x - offX : sw.originX;
  const activeEntryZ = sw.isElder ? (phase < 0.16 ? sw.craterA.y - offZ : sw.originZ) : phase < 0.28 ? sw.craterA.y - offZ : sw.originZ;
  const entryBaseY = sw.isElder
    ? sw.sampleGroundAtS(phase < 0.16 ? (phase / 0.16 - 1.0) * 950 : 0)
    : phase < 0.28
      ? sw.sampleGroundAtS((phase / 0.28 - 1.0) * 145 * sw.lengthScale)
      : sw.sampleGroundAtS(0);
  const exitBaseY = sw.sampleGroundAtS(arcSpan);

  updateWormCraterPlumes(sw.entryPlumes, activeEntryX, activeEntryZ, entryBaseY, plumeScale, dt, entryPow, plumesVis);
  updateWormCraterPlumes(sw.exitPlumes, exitX, exitZ, exitBaseY, plumeScale, dt, exitPow, plumesVis);
  updateWormSpray(sw.entrySpray, activeEntryX, activeEntryZ, entryBaseY, sc, dt, entryPow, sprayVis);
  updateWormSpray(sw.exitSpray, exitX, exitZ, exitBaseY, sc, dt, exitPow, sprayVis);

  const bc = sw.bodyCascade;
  if (!sprayVis) {
    bc.pts.visible = false;
    bc.activeAny = false;
    return;
  }
  bc.pts.visible = cascadePow > 0.02 || bc.activeAny;
  if (!bc.pts.visible) return;
  let anyCascade = false;
  for (let i = 0; i < bc.count; i++) {
    bc.life[i] += dt * 0.95;
    if (bc.life[i] >= 1) {
      if (cascadePow > 0.05 && sw.root.visible) {
        const ri = Math.floor(Math.random() * A.RING_COUNT);
        const sp = sw.spinePts[ri];
        const sVal = headS - (ri / (A.RING_COUNT - 1)) * bodyLen;
        const groundY = sw.sampleGroundAtS(sVal);
        if (sp.y > groundY + 2) {
          bc.life[i] = 0;
          anyCascade = true;
          const a = Math.random() * Math.PI * 2;
          const rad = sw.ringRadii[ri];
          bc.pos[i * 3] = sp.x + Math.cos(a) * rad;
          bc.pos[i * 3 + 1] = sp.y + Math.sin(a) * rad * 0.5;
          bc.pos[i * 3 + 2] = sp.z + Math.sin(a) * rad;
          bc.vel[i * 3] = (Math.random() - 0.5) * 6 + 3.5;
          bc.vel[i * 3 + 1] = -2 - Math.random() * 4;
          bc.vel[i * 3 + 2] = (Math.random() - 0.5) * 6 + 3.0;
        } else {
          bc.pos[i * 3 + 1] = -500;
        }
      } else {
        bc.pos[i * 3 + 1] = -500;
      }
    } else if (bc.pos[i * 3 + 1] > -200) {
      anyCascade = true;
      bc.pos[i * 3] += bc.vel[i * 3] * dt;
      bc.pos[i * 3 + 1] += bc.vel[i * 3 + 1] * dt;
      bc.pos[i * 3 + 2] += bc.vel[i * 3 + 2] * dt;
      bc.vel[i * 3 + 1] -= 11 * dt;
    }
  }
  bc.activeAny = anyCascade;
  bc.geo.attributes.position.needsUpdate = true;
}
