import * as THREE from 'three';
import { clamp, mix, noise2, smoothstep } from './noise.js';
import { markShared } from './outposts.js';

function createOrnithopterHullTexture() {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const grime = noise2(u * 12, v * 12, 113) * 0.24 + noise2(u * 36, v * 36, 419) * 0.12;
      const seamX = Math.abs(((u * 6) % 1) - 0.5) > 0.47 ? -0.18 : 0;
      const seamY = Math.abs(((v * 6) % 1) - 0.5) > 0.47 ? -0.16 : 0;
      const shade = clamp(0.84 + grime + seamX + seamY, 0.35, 1.18);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(72 * shade);
      d[idx + 1] = Math.round(69 * shade);
      d[idx + 2] = Math.round(58 * shade);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

export function createOrnithopterAssets() {
  const hullTex = createOrnithopterHullTexture();
  // Blindagem verde-oliva grafite metálica fiel ao modelo Atreides de Duna (2021)
  const hullMat = new THREE.MeshStandardMaterial({
    map: hullTex,
    color: 0x5c5b4f,
    roughness: 0.46,
    metalness: 0.68,
    flatShading: true,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x35332d,
    roughness: 0.38,
    metalness: 0.78,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x9b7c54,
    roughness: 0.34,
    metalness: 0.82,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x161c22,
    emissive: 0x26180c,
    emissiveIntensity: 0.32,
    roughness: 0.1,
    metalness: 0.94,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    map: hullTex,
    color: 0x48453a,
    roughness: 0.32,
    metalness: 0.76,
  });

  // Fuselagem principal angular em cunha facetada (sem extrusão arredondada)
  const hullGeo = new THREE.BufferGeometry();
  const hullProfile = [
    // [z, halfW, yTop, yBot]
    [4.45, 0.34, 0.04, -0.34], // bico frontal truncado
    [3.55, 0.74, 0.46, -0.58], // frente da cabine
    [1.85, 0.98, 1.02, -0.74], // teto do cockpit / ombro dianteiro
    [0.15, 1.04, 1.08, -0.72], // dorso dos motores dianteiros
    [-1.45, 0.82, 0.94, -0.56], // dorso dos motores traseiros
    [-2.75, 0.44, 0.56, -0.34], // transição para cauda
  ];
  const hPos = [];
  const hUv = [];
  const hIdx = [];
  const ringPts = 6;
  for (let i = 0; i < hullProfile.length; i++) {
    const [z, hw, yt, yb] = hullProfile[i];
    const midY = mix(yt, yb, 0.42);
    const chineW = hw * 1.12;
    const pts = [
      [0, yt, z],
      [hw * 0.76, yt * 0.92, z],
      [chineW, midY, z],
      [hw * 0.68, yb, z],
      [-hw * 0.68, yb, z],
      [-chineW, midY, z],
      [-hw * 0.76, yt * 0.92, z],
    ];
    for (let j = 0; j < pts.length; j++) {
      hPos.push(pts[j][0], pts[j][1], pts[j][2]);
      hUv.push(i / (hullProfile.length - 1), j / (pts.length - 1));
    }
  }
  const ringStride = 7;
  for (let i = 0; i < hullProfile.length - 1; i++) {
    for (let j = 0; j < ringStride; j++) {
      const jn = (j + 1) % ringStride;
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + jn;
      const d = i * ringStride + jn;
      hIdx.push(a, d, b, b, d, c);
    }
  }
  // Tampa frontal (i=0) e tampa traseira (i=last)
  const fCenter = hPos.length / 3;
  hPos.push(0, -0.15, hullProfile[0][0]);
  hUv.push(0, 0.5);
  for (let j = 0; j < ringStride; j++) {
    hIdx.push(fCenter, (j + 1) % ringStride, j);
  }
  const lastOff = (hullProfile.length - 1) * ringStride;
  const rCenter = hPos.length / 3;
  hPos.push(0, 0.1, hullProfile[hullProfile.length - 1][0]);
  hUv.push(1, 0.5);
  for (let j = 0; j < ringStride; j++) {
    hIdx.push(rCenter, lastOff + j, lastOff + ((j + 1) % ringStride));
  }
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hPos, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hUv, 2));
  hullGeo.setIndex(hIdx);
  hullGeo.computeVertexNormals();

  // Visor angular do cockpit (painel dianteiro inclinado + teto envidraçado)
  const visorFrontGeo = new THREE.BufferGeometry();
  visorFrontGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.38, 0.04, 4.44,
        0.38, 0.04, 4.44,
        0.72, 0.45, 3.55,
        -0.72, 0.45, 3.55,
        -0.68, -0.34, 3.52,
        0.68, -0.34, 3.52,
      ],
      3
    )
  );
  visorFrontGeo.setIndex([0, 1, 2, 0, 2, 3, 0, 5, 1, 0, 4, 5]);
  visorFrontGeo.computeVertexNormals();

  const visorTopGeo = new THREE.BufferGeometry();
  visorTopGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.72, 0.47, 3.55,
        0.72, 0.47, 3.55,
        0.76, 0.96, 1.88,
        -0.76, 0.96, 1.88,
      ],
      3
    )
  );
  visorTopGeo.setIndex([0, 1, 2, 0, 2, 3]);
  visorTopGeo.computeVertexNormals();

  const canopyMullionGeo = new THREE.BoxGeometry(0.06, 0.06, 1.85);
  const browFrameGeo = new THREE.BoxGeometry(1.48, 0.07, 0.12);

  // Nacelas / pods dos ombros das 8 asas (4 torres cilíndricas blindadas)
  const podGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.72, 10);
  podGeo.rotateZ(Math.PI * 0.5);
  const podCapGeo = new THREE.SphereGeometry(0.27, 10, 8);
  const hingeForkGeo = new THREE.BoxGeometry(0.75, 0.11, 0.18);

  // Cauda longa segmentada de libélula + estabilizadores em V
  const tailPts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const seg = Math.sin(t * Math.PI * 16) * 0.022;
    const r = mix(0.44, 0.14, Math.pow(t, 0.85)) + seg * (1 - t * 0.4);
    tailPts.push(new THREE.Vector2(r, t * 6.4));
  }
  const tailBoomGeo = new THREE.LatheGeometry(tailPts, 10);
  tailBoomGeo.rotateX(-Math.PI * 0.5);

  // Lâmina afilada longa de libélula (alta razão de aspecto)
  const mkSweptBlade = (span, rootC, midC, sweepZ, thick) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -rootC * 0.34);
    sh.lineTo(span * 0.2, -midC * 0.42 + sweepZ * 0.12);
    sh.lineTo(span * 0.78, -midC * 0.24 + sweepZ * 0.65);
    sh.lineTo(span, sweepZ + 0.04);
    sh.lineTo(span, sweepZ + 0.16);
    sh.lineTo(span * 0.72, midC * 0.44 + sweepZ * 0.64);
    sh.lineTo(span * 0.18, midC * 0.46 + sweepZ * 0.1);
    sh.lineTo(0, rootC * 0.42);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 3 });
    g.translate(0, 0, -thick * 0.5);
    g.rotateX(-Math.PI * 0.5);
    return g;
  };

  const mkWingSpar = (span, sweepZ, thick) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.09);
    sh.lineTo(span * 0.24, -0.1 + sweepZ * 0.14);
    sh.lineTo(span * 0.94, -0.025 + sweepZ * 0.88);
    sh.lineTo(span * 0.94, 0.03 + sweepZ * 0.88);
    sh.lineTo(span * 0.24, 0.015 + sweepZ * 0.14);
    sh.lineTo(0, 0.04);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
    g.translate(0, 0, -thick * 0.5);
    g.rotateX(-Math.PI * 0.5);
    return g;
  };

  const wingUpperGeo = mkSweptBlade(9.4, 0.42, 0.56, 1.35, 0.04);
  const sparUpperGeo = mkWingSpar(9.4, 1.35, 0.082);
  const wingLowerGeo = mkSweptBlade(8.6, 0.36, 0.48, 1.65, 0.036);
  const sparLowerGeo = mkWingSpar(8.6, 1.65, 0.075);

  const tailFinGeo = mkSweptBlade(2.15, 0.54, 0.36, 0.85, 0.042);
  const dorsalRidgeGeo = new THREE.BoxGeometry(0.16, 0.22, 4.6);
  const chinPodGeo = new THREE.BoxGeometry(0.46, 0.26, 0.72);
  const exhaustGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.88, 10);
  exhaustGeo.rotateX(Math.PI * 0.5);

  // Esquis / pernas insectoides articuladas
  const skidFootGeo = new THREE.BoxGeometry(0.14, 0.08, 1.35);
  const legUpperGeo = new THREE.BoxGeometry(0.1, 0.68, 0.14);
  const legLowerGeo = new THREE.BoxGeometry(0.08, 0.64, 0.12);

  return {
    hullTex,
    hullMat,
    trimMat,
    accentMat,
    canopyMat,
    wingMat,
    hullGeo,
    visorFrontGeo,
    visorTopGeo,
    canopyMullionGeo,
    browFrameGeo,
    podGeo,
    podCapGeo,
    hingeForkGeo,
    tailBoomGeo,
    wingUpperGeo,
    sparUpperGeo,
    wingLowerGeo,
    sparLowerGeo,
    tailFinGeo,
    dorsalRidgeGeo,
    chinPodGeo,
    exhaustGeo,
    skidFootGeo,
    legUpperGeo,
    legLowerGeo,
    dispose() {
      hullTex.dispose();
      [hullMat, trimMat, accentMat, canopyMat, wingMat].forEach((m) => m.dispose());
      [
        hullGeo,
        visorFrontGeo,
        visorTopGeo,
        canopyMullionGeo,
        browFrameGeo,
        podGeo,
        podCapGeo,
        hingeForkGeo,
        tailBoomGeo,
        wingUpperGeo,
        sparUpperGeo,
        wingLowerGeo,
        sparLowerGeo,
        tailFinGeo,
        dorsalRidgeGeo,
        chinPodGeo,
        exhaustGeo,
        skidFootGeo,
        legUpperGeo,
        legLowerGeo,
      ].forEach((g) => g.dispose());
    },
  };
}

export function createOrnithopter(A, scaleVal = 1) {
  const root = new THREE.Group();
  root.scale.setScalar(scaleVal);
  const shadowMeshes = [];
  const reg = (mesh, cast = true) => {
    markShared(mesh);
    if (cast) shadowMeshes.push(mesh);
    return mesh;
  };

  root.add(reg(new THREE.Mesh(A.hullGeo, A.hullMat)));
  root.add(reg(new THREE.Mesh(A.visorFrontGeo, A.canopyMat), false));
  root.add(reg(new THREE.Mesh(A.visorTopGeo, A.canopyMat), false));

  // Moldura central da cabine e barra frontal
  const mullion = markShared(new THREE.Mesh(A.canopyMullionGeo, A.trimMat));
  mullion.position.set(0, 0.74, 2.72);
  mullion.rotation.x = 0.28;
  root.add(mullion);

  const brow = markShared(new THREE.Mesh(A.browFrameGeo, A.trimMat));
  brow.position.set(0, 0.46, 3.56);
  root.add(brow);

  // Pod sensor inferior sob o bico
  const chin = reg(new THREE.Mesh(A.chinPodGeo, A.trimMat), false);
  chin.position.set(0, -0.68, 3.35);
  root.add(chin);

  // Escapamentos traseiros gêmeos
  for (const sx of [-0.36, 0.36]) {
    const ex = reg(new THREE.Mesh(A.exhaustGeo, A.trimMat), false);
    ex.position.set(sx, 0.62, -2.5);
    ex.rotation.x = -0.06;
    root.add(ex);
  }

  // Cauda blindada com crista dorsal segmentada e estabilizadores traseiros
  const tailBoom = reg(new THREE.Mesh(A.tailBoomGeo, A.hullMat));
  tailBoom.position.set(0, 0.16, -2.55);
  tailBoom.rotation.x = 0.04;
  root.add(tailBoom);

  const dorsalRidge = reg(new THREE.Mesh(A.dorsalRidgeGeo, A.trimMat), false);
  dorsalRidge.position.set(0, 0.48, -5.2);
  dorsalRidge.rotation.x = 0.04;
  root.add(dorsalRidge);

  for (const side of [-1, 1]) {
    const fin = reg(new THREE.Mesh(A.tailFinGeo, A.hullMat), false);
    fin.position.set(side * 0.1, 0.46, -8.55);
    fin.rotation.z = side > 0 ? 0.32 : Math.PI - 0.32;
    root.add(fin);
  }

  // Pernas articuladas dianteiras e traseiras dobradas em vôo
  for (const sx of [-1, 1]) {
    for (const sz of [1.95, -0.75]) {
      const upper = markShared(new THREE.Mesh(A.legUpperGeo, A.trimMat));
      upper.position.set(sx * 0.88, -0.82, sz);
      upper.rotation.set(0.32, 0, sx * -0.58);
      root.add(upper);

      const lower = markShared(new THREE.Mesh(A.legLowerGeo, A.trimMat));
      lower.position.set(sx * 1.12, -1.16, sz + 0.18);
      lower.rotation.set(-0.28, 0, sx * 0.32);
      root.add(lower);

      const foot = markShared(new THREE.Mesh(A.skidFootGeo, A.accentMat));
      foot.position.set(sx * 1.06, -1.38, sz + 0.28);
      foot.rotation.x = -0.08;
      root.add(foot);
    }
  }

  // 4 torres laterais nos ombros + 8 asas afiladas de libélula (par superior e inferior de cada lado)
  const mkBladePivot = (isRight, isUpper, px, py, pz) => {
    const pod = reg(new THREE.Mesh(A.podGeo, A.trimMat), false);
    pod.position.set(px * 0.88, py, pz);
    root.add(pod);
    const cap = markShared(new THREE.Mesh(A.podCapGeo, A.hullMat));
    cap.position.set(px * 1.02, py, pz);
    root.add(cap);

    const pivot = new THREE.Group();
    pivot.position.set(px * 1.12, py, pz);
    const fork = markShared(new THREE.Mesh(A.hingeForkGeo, A.accentMat));
    fork.position.set(isRight ? 0.32 : -0.32, 0, 0);
    pivot.add(fork);

    const holder = new THREE.Group();
    if (!isRight) holder.rotation.z = Math.PI;
    const blade = reg(new THREE.Mesh(isUpper ? A.wingUpperGeo : A.wingLowerGeo, A.wingMat));
    const spar = markShared(new THREE.Mesh(isUpper ? A.sparUpperGeo : A.sparLowerGeo, A.trimMat));
    spar.position.y = 0.008;
    holder.add(blade);
    holder.add(spar);
    pivot.add(holder);
    root.add(pivot);
    return pivot;
  };

  // Par dianteiro (superior + inferior) e par traseiro (superior + inferior) = 8 lâminas
  const wingFLU = mkBladePivot(false, true, -0.96, 0.72, 0.85);
  const wingFLL = mkBladePivot(false, false, -1.04, 0.34, 0.55);
  const wingFRU = mkBladePivot(true, true, 0.96, 0.72, 0.85);
  const wingFRL = mkBladePivot(true, false, 1.04, 0.34, 0.55);

  const wingRLU = mkBladePivot(false, true, -0.86, 0.66, -0.45);
  const wingRLL = mkBladePivot(false, false, -0.92, 0.28, -0.78);
  const wingRRU = mkBladePivot(true, true, 0.86, 0.66, -0.45);
  const wingRRL = mkBladePivot(true, false, 0.92, 0.28, -0.78);

  return {
    root,
    wingFLU,
    wingFLL,
    wingFRU,
    wingFRL,
    wingRLU,
    wingRLL,
    wingRRU,
    wingRRL,
    shadowMeshes,
    setShadow(enabled) {
      for (let i = 0; i < shadowMeshes.length; i++) {
        shadowMeshes[i].castShadow = enabled;
      }
    },
  };
}

export function createOrnithopterFleet(scene, assets) {
  const ornithopterGroup = new THREE.Group();
  scene.add(ornithopterGroup);
  const ornithopterFleet = [];

  const _thP0 = new THREE.Vector3();
  const _thPp = new THREE.Vector3();
  const _thPm = new THREE.Vector3();
  const _thF = new THREE.Vector3();
  const _thR = new THREE.Vector3();
  const _thU = new THREE.Vector3();
  const _thAcc = new THREE.Vector3();
  const _thM4 = new THREE.Matrix4();

  function evalOrnithopterPos(th, elapsed, out) {
    if (th.mode === 'escort') {
      const h = th.harvester;
      const alert = h.alertLevel || 0;
      const radius = mix(115, 74, alert) * th.orbitRadiusMul;
      const spd = mix(0.28, 0.5, alert) * th.orbitDir;
      const ang = elapsed * spd + th.seed * 6.283;
      const ox = h.worldPos.x + Math.cos(ang) * radius;
      const oz = h.worldPos.z + Math.sin(ang) * radius;
      const oy = h.worldPos.y + mix(32, 46, alert) + Math.sin(elapsed * 0.9 + th.seed * 4) * 5.2;
      out.set(ox, oy, oz);
      return out;
    }

    if (th.mode === 'squadron') {
      const ang = elapsed * th.orbitSpeed + th.seed * 6.283;
      const cx = Math.cos(ang) * th.radX;
      const cz = Math.sin(ang) * th.radZ;
      const tx = -Math.sin(ang) * th.radX;
      const tz = Math.cos(ang) * th.radZ;
      const tLen = Math.hypot(tx, tz) || 1;
      const fx = tx / tLen;
      const fz = tz / tLen;
      const rx = -fz;
      const rz = fx;
      const [rightOff, upOff, fwdOff] = th.wingOffset;
      const bob = Math.sin(elapsed * 0.72 + th.seed * 4.1) * 3.4;
      out.set(
        cx + rx * rightOff + fx * fwdOff,
        th.altBase + upOff + bob,
        cz + rz * rightOff + fz * fwdOff
      );
      return out;
    }

    const s = th.song;
    const rad = s.R * 2.55;
    const ang = elapsed * th.orbitSpeed + th.seed * 6.283;
    const alt = s.H + th.altBase + Math.sin(elapsed * 0.55 + th.seed * 3) * 5;
    out.set(s.x + Math.cos(ang) * rad, alt, s.z + Math.sin(ang) * rad);
    return out;
  }

  function sync(songs, harvesters = []) {
    while (ornithopterGroup.children.length) {
      ornithopterGroup.remove(ornithopterGroup.children[0]);
    }
    ornithopterFleet.length = 0;

    songs.forEach((s, idx) => {
      if (idx > 6 && s.mastered <= 0 && !s.worm) return;
      const model = createOrnithopter(assets, 0.86);
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'song',
        song: s,
        model,
        seed: idx * 0.37 + 0.13,
        orbitSpeed: (idx % 2 === 0 ? 1 : -1) * (0.28 + (idx % 3) * 0.06),
        altBase: 36 + (idx % 3) * 14,
        flapFreq: 21.5 + (idx % 3) * 2.1,
      });
    });

    harvesters.forEach((h, idx) => {
      if (idx > 3) return;
      const model = createOrnithopter(assets, 0.94);
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'escort',
        harvester: h,
        model,
        seed: idx * 0.41 + 0.29,
        orbitRadiusMul: idx % 2 === 0 ? 1.0 : 1.18,
        orbitDir: idx % 2 === 0 ? 1 : -1,
        flapFreq: 23.2 + idx * 1.4,
      });
    });

    const vOffsets = [
      [0, 0, 0],
      [-20, -3.5, -16],
      [20, -3.5, -16],
    ];
    vOffsets.forEach((wingOffset, idx) => {
      const model = createOrnithopter(assets, idx === 0 ? 1.05 : 0.94);
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'squadron',
        song: null,
        model,
        seed: 1.15,
        radX: 610,
        radZ: 430,
        orbitSpeed: 0.082,
        altBase: 76,
        wingOffset,
        flapFreq: 24.5 + idx * 0.6,
      });
    });
  }

  function update(elapsed, sunTargetSnapped, shadowSpan, worldTerrainHeight = null) {
    for (let i = 0; i < ornithopterFleet.length; i++) {
      const th = ornithopterFleet[i];
      const m = th.model;
      const eps = 0.04;
      evalOrnithopterPos(th, elapsed, _thP0);
      evalOrnithopterPos(th, elapsed + eps, _thPp);
      evalOrnithopterPos(th, elapsed - eps, _thPm);
      if (worldTerrainHeight && th.mode === 'squadron') {
        _thP0.y = Math.max(_thP0.y, worldTerrainHeight(_thP0.x, _thP0.z) + 36);
        _thPp.y = Math.max(_thPp.y, worldTerrainHeight(_thPp.x, _thPp.z) + 36);
        _thPm.y = Math.max(_thPm.y, worldTerrainHeight(_thPm.x, _thPm.z) + 36);
      }

      _thF.subVectors(_thPp, _thPm).normalize();
      _thAcc.copy(_thPp).add(_thPm).addScaledVector(_thP0, -2.0);

      _thU.set(0, 1, 0);
      _thR.crossVectors(_thU, _thF).normalize();
      if (_thR.lengthSq() < 0.001) _thR.set(1, 0, 0);
      _thU.crossVectors(_thF, _thR).normalize();

      const latAccel = _thAcc.dot(_thR) / (eps * eps);
      const speedSq = _thPp.distanceToSquared(_thPm) / (4 * eps * eps);
      const bank = clamp(-latAccel / (Math.max(speedSq, 40) * 0.18), -0.58, 0.58);
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      const ux = _thU.x * cb + _thR.x * sb;
      const uy = _thU.y * cb + _thR.y * sb;
      const uz = _thU.z * cb + _thR.z * sb;
      _thU.set(ux, uy, uz);
      _thR.crossVectors(_thU, _thF).normalize();

      m.root.position.copy(_thP0);
      m.root.quaternion.setFromRotationMatrix(_thM4.makeBasis(_thR, _thU, _thF));

      const alertBoost = th.mode === 'escort' ? th.harvester.alertLevel || 0 : 0;
      const glideSig = Math.sin(elapsed * 0.48 + th.seed * 1.9);
      const glide = smoothstep(0.3, 0.68, glideSig) * (1 - alertBoost);
      const flapAmp = 1 - glide;
      const phaseF = elapsed * th.flapFreq * (1 + alertBoost * 0.25) + th.seed * 5;
      const phaseLow = phaseF + 0.38;
      const phaseR = phaseF - 0.58;
      const phaseRLow = phaseR + 0.38;
      const dihedral = glide * 0.11;

      const flapFU = Math.sin(phaseF) * 0.32 * flapAmp + dihedral + 0.05;
      const flapFL = Math.sin(phaseLow) * 0.28 * flapAmp + dihedral - 0.08;
      const flapRU = Math.sin(phaseR) * 0.29 * flapAmp + dihedral + 0.04;
      const flapRL = Math.sin(phaseRLow) * 0.26 * flapAmp + dihedral - 0.07;

      const sweep = glide * 0.36 + 0.05;
      const twistF = Math.cos(phaseF) * 0.14 * flapAmp;
      const twistR = Math.cos(phaseR) * 0.12 * flapAmp;

      m.wingFRU.rotation.set(twistF, -sweep, flapFU);
      m.wingFLU.rotation.set(twistF, sweep, -flapFU);
      m.wingFRL.rotation.set(twistF * 0.85, -sweep - 0.04, flapFL);
      m.wingFLL.rotation.set(twistF * 0.85, sweep + 0.04, -flapFL);

      m.wingRRU.rotation.set(twistR, -sweep - 0.09, flapRU);
      m.wingRLU.rotation.set(twistR, sweep + 0.09, -flapRU);
      m.wingRRL.rotation.set(twistR * 0.85, -sweep - 0.13, flapRL);
      m.wingRLL.rotation.set(twistR * 0.85, sweep + 0.13, -flapRL);

      const nearSun = Math.hypot(_thP0.x - sunTargetSnapped.x, _thP0.z - sunTargetSnapped.z) < shadowSpan + 40;
      m.setShadow(nearSun);
    }
  }

  function getTargets() {
    return ornithopterFleet;
  }

  function dispose() {
    while (ornithopterGroup.children.length) ornithopterGroup.remove(ornithopterGroup.children[0]);
    ornithopterFleet.length = 0;
    scene.remove(ornithopterGroup);
  }

  return { sync, update, getTargets, dispose };
}
