import * as THREE from 'three';
import { clamp, mix, smoothstep } from './noise.js';
import { markShared } from './outposts.js';

export function createOrnithopterAssets() {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x36251e, roughness: 0.4, metalness: 0.7 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x784d2d, roughness: 0.34, metalness: 0.76 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x3a1d0a,
    emissive: 0x6d2e07,
    emissiveIntensity: 0.36,
    roughness: 0.14,
    metalness: 0.9,
  });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x231714, roughness: 0.26, metalness: 0.82 });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(4.35, -0.1);
  hullShape.lineTo(3.25, 0.32);
  hullShape.lineTo(1.55, 0.88);
  hullShape.lineTo(-0.35, 1.06);
  hullShape.lineTo(-2.35, 0.46);
  hullShape.lineTo(-2.45, -0.32);
  hullShape.lineTo(-0.4, -0.78);
  hullShape.lineTo(1.9, -0.74);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.3,
    bevelThickness: 0.38,
  });
  hullGeo.translate(0, 0, -0.48);
  hullGeo.rotateY(-Math.PI * 0.5);

  const canShape = new THREE.Shape();
  canShape.moveTo(3.65, 0.08);
  canShape.lineTo(2.75, 0.56);
  canShape.lineTo(1.35, 1.08);
  canShape.lineTo(0.45, 0.98);
  canShape.lineTo(0.85, 0.42);
  canShape.closePath();
  const canopyGeo = new THREE.ExtrudeGeometry(canShape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.14,
    bevelThickness: 0.18,
  });
  canopyGeo.translate(0, 0, -0.31);
  canopyGeo.rotateY(-Math.PI * 0.5);

  const nacGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.04, -1.55),
      new THREE.Vector2(0.26, -1.25),
      new THREE.Vector2(0.38, -0.35),
      new THREE.Vector2(0.36, 0.65),
      new THREE.Vector2(0.22, 1.25),
      new THREE.Vector2(0.05, 1.5),
    ],
    12
  );
  nacGeo.rotateX(Math.PI * 0.5);

  const chinGeo = new THREE.LatheGeometry(
    [new THREE.Vector2(0.04, -0.75), new THREE.Vector2(0.2, -0.45), new THREE.Vector2(0.22, 0.35), new THREE.Vector2(0.06, 0.68)],
    10
  );
  chinGeo.rotateX(Math.PI * 0.5);

  const tailPts = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const seg = Math.sin(t * Math.PI * 14) * 0.018;
    const r = mix(0.42, 0.13, Math.pow(t, 0.85)) + seg * (1 - t * 0.5);
    tailPts.push(new THREE.Vector2(r, t * 5.65));
  }
  const tailBoomGeo = new THREE.LatheGeometry(tailPts, 12);
  tailBoomGeo.rotateX(-Math.PI * 0.5);

  const mkSweptBlade = (span, rootC, midC, sweepZ, thick) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -rootC * 0.42);
    sh.lineTo(span * 0.28, -midC * 0.48 + sweepZ * 0.18);
    sh.lineTo(span * 0.72, -midC * 0.24 + sweepZ * 0.64);
    sh.lineTo(span, sweepZ + 0.06);
    sh.lineTo(span, sweepZ + 0.22);
    sh.lineTo(span * 0.68, midC * 0.52 + sweepZ * 0.64);
    sh.lineTo(span * 0.25, midC * 0.56 + sweepZ * 0.14);
    sh.lineTo(0, rootC * 0.58);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -thick * 0.5);
    g.rotateX(-Math.PI * 0.5);
    return g;
  };

  const mkWingSpar = (span, sweepZ, thick) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.11);
    sh.lineTo(span * 0.28, -0.14 + sweepZ * 0.18);
    sh.lineTo(span * 0.92, -0.04 + sweepZ * 0.88);
    sh.lineTo(span * 0.92, 0.04 + sweepZ * 0.88);
    sh.lineTo(span * 0.28, 0.02 + sweepZ * 0.18);
    sh.lineTo(0, 0.05);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
    g.translate(0, 0, -thick * 0.5);
    g.rotateX(-Math.PI * 0.5);
    return g;
  };

  const wingForeGeo = mkSweptBlade(8.4, 0.56, 0.76, 1.45, 0.046);
  const sparForeGeo = mkWingSpar(8.4, 1.45, 0.092);
  const wingAftGeo = mkSweptBlade(7.3, 0.48, 0.64, 1.75, 0.042);
  const sparAftGeo = mkWingSpar(7.3, 1.75, 0.084);
  const tailFinGeo = mkSweptBlade(2.1, 0.7, 0.46, 0.98, 0.045);

  const jointGeo = new THREE.CylinderGeometry(0.17, 0.2, 0.26, 10);
  const exhaustGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.85, 10);
  exhaustGeo.rotateX(Math.PI * 0.5);
  const skidGeo = new THREE.BoxGeometry(0.07, 0.08, 2.1);
  const skidStrutGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.48, 6);
  const dorsalFinGeo = mkSweptBlade(0.72, 0.82, 0.42, 0.52, 0.045);
  dorsalFinGeo.rotateZ(Math.PI * 0.5);

  return {
    hullMat,
    trimMat,
    canopyMat,
    wingMat,
    hullGeo,
    canopyGeo,
    nacGeo,
    chinGeo,
    tailBoomGeo,
    wingForeGeo,
    sparForeGeo,
    wingAftGeo,
    sparAftGeo,
    tailFinGeo,
    jointGeo,
    exhaustGeo,
    skidGeo,
    skidStrutGeo,
    dorsalFinGeo,
    dispose() {
      [hullMat, trimMat, canopyMat, wingMat].forEach((m) => m.dispose());
      [
        hullGeo,
        canopyGeo,
        nacGeo,
        chinGeo,
        tailBoomGeo,
        wingForeGeo,
        sparForeGeo,
        wingAftGeo,
        sparAftGeo,
        tailFinGeo,
        jointGeo,
        exhaustGeo,
        skidGeo,
        skidStrutGeo,
        dorsalFinGeo,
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
  root.add(reg(new THREE.Mesh(A.canopyGeo, A.canopyMat), false));

  const chin = reg(new THREE.Mesh(A.chinGeo, A.trimMat), false);
  chin.position.set(0, -0.44, 3.35);
  root.add(chin);

  for (const sx of [-0.86, 0.86]) {
    const nac = reg(new THREE.Mesh(A.nacGeo, A.hullMat));
    nac.position.set(sx, 0.44, -0.1);
    nac.rotation.y = sx > 0 ? -0.05 : 0.05;
    root.add(nac);
  }
  for (const sx of [-0.34, 0.34]) {
    const ex = reg(new THREE.Mesh(A.exhaustGeo, A.trimMat), false);
    ex.position.set(sx, 0.76, -1.85);
    ex.rotation.x = -0.08;
    root.add(ex);
  }
  const dorsalFin = reg(new THREE.Mesh(A.dorsalFinGeo, A.hullMat), false);
  dorsalFin.position.set(0, 0.88, -1.55);
  root.add(dorsalFin);

  for (const sx of [-0.52, 0.52]) {
    const skid = markShared(new THREE.Mesh(A.skidGeo, A.trimMat));
    skid.position.set(sx, -0.92, 0.35);
    root.add(skid);
    for (const sz of [-0.35, 0.95]) {
      const strut = markShared(new THREE.Mesh(A.skidStrutGeo, A.trimMat));
      strut.position.set(sx * 0.82, -0.76, sz);
      strut.rotation.z = sx > 0 ? -0.38 : 0.38;
      root.add(strut);
    }
  }

  const tailBoom = reg(new THREE.Mesh(A.tailBoomGeo, A.hullMat));
  tailBoom.position.set(0, 0.16, -2.12);
  tailBoom.rotation.x = 0.045;
  root.add(tailBoom);

  for (const side of [-1, 1]) {
    const fin = reg(new THREE.Mesh(A.tailFinGeo, A.hullMat), false);
    fin.position.set(side * 0.08, 0.42, -7.38);
    fin.rotation.z = side > 0 ? 0.56 : Math.PI - 0.56;
    root.add(fin);
  }

  const mkWingPivot = (isRight, isFore, px, py, pz) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, pz);
    const joint = markShared(new THREE.Mesh(A.jointGeo, A.trimMat));
    joint.rotation.z = Math.PI * 0.5;
    pivot.add(joint);
    const bladeHolder = new THREE.Group();
    if (!isRight) bladeHolder.rotation.z = Math.PI;
    const blade = reg(new THREE.Mesh(isFore ? A.wingForeGeo : A.wingAftGeo, A.wingMat));
    const spar = markShared(new THREE.Mesh(isFore ? A.sparForeGeo : A.sparAftGeo, A.trimMat));
    spar.position.y = 0.006;
    bladeHolder.add(blade);
    bladeHolder.add(spar);
    pivot.add(bladeHolder);
    root.add(pivot);
    return pivot;
  };

  const wingFL = mkWingPivot(false, true, -0.95, 0.54, 0.58);
  const wingFR = mkWingPivot(true, true, 0.95, 0.54, 0.58);
  const wingRL = mkWingPivot(false, false, -0.84, 0.46, -0.68);
  const wingRR = mkWingPivot(true, false, 0.84, 0.46, -0.68);

  return {
    root,
    wingFL,
    wingFR,
    wingRL,
    wingRR,
    shadowMeshes,
    setShadow(on) {
      for (let i = 0; i < shadowMeshes.length; i++) shadowMeshes[i].castShadow = on;
    },
  };
}

const _thP0 = new THREE.Vector3();
const _thPp = new THREE.Vector3();
const _thPm = new THREE.Vector3();
const _thF = new THREE.Vector3();
const _thR = new THREE.Vector3();
const _thU = new THREE.Vector3();
const _thAcc = new THREE.Vector3();
const _thM4 = new THREE.Matrix4();

function evalOrnithopterPos(th, t, out) {
  if (th.mode === 'escort') {
    const h = th.harvester;
    const alert = h.alertLevel || 0;
    const spd = th.orbitSpeed * (1 + alert * 0.55);
    const a = t * spd + th.seed;
    const rx = mix(46, 32, alert);
    const rz = mix(36, 26, alert);
    const lx = Math.cos(a) * rx;
    const lz = Math.sin(a) * rz + Math.sin(a * 2) * 8;
    const alt = h.worldPos.y + 24 + alert * 10 + Math.sin(a * 2.0) * 3.5;
    return out.set(h.worldPos.x + lx, alt, h.worldPos.z + lz);
  }
  if (th.mode === 'patrol') {
    if (th.mode === 'squadron') {
    const a = t * th.orbitSpeed + th.seed;
    const lx = Math.cos(a) * th.radX + Math.sin(a * 2.0) * 140;
    const lz = Math.sin(a) * th.radZ;
    // Calcula vetor tangente simples para posicionar ala esquerda/direita em formação V
    const aNext = a + 0.02;
    const nx = Math.cos(aNext) * th.radX + Math.sin(aNext * 2.0) * 140 - lx;
    const nz = Math.sin(aNext) * th.radZ - lz;
    const invLen = 1 / (Math.hypot(nx, nz) || 1);
    const fx = nx * invLen;
    const fz = nz * invLen;
    const rx = -fz;
    const rz = fx;
    const wingOff = th.wingOffset || [0, 0, 0];
    return out.set(
      lx + rx * wingOff[0] + fx * wingOff[2],
      th.altBase + wingOff[1] + Math.sin(a * 2.5) * 6.0,
      lz + rz * wingOff[0] + fz * wingOff[2]
    );
  }
  const a = t * th.orbitSpeed + th.seed;
    const s = th.song;
    const rx = s.R * th.orbitMul;
    const rz = s.R * th.orbitMul * 0.76;
    const lx = Math.cos(a) * rx;
    const lz = Math.sin(a) * rz + Math.sin(a * 2) * 0.18 * rx;
    const cs = Math.cos(th.orbitTilt);
    const sn = Math.sin(th.orbitTilt);
    return out.set(s.x + lx * cs - lz * sn, th.altBase + Math.sin(a * 2.0) * 5.5, s.z + lx * sn + lz * cs);
  }
  if (th.mode === 'squadron') {
    const a = t * th.orbitSpeed + th.seed;
    const lx = Math.cos(a) * th.radX + Math.sin(a * 2.0) * 140;
    const lz = Math.sin(a) * th.radZ;
    // Calcula vetor tangente simples para posicionar ala esquerda/direita em formação V
    const aNext = a + 0.02;
    const nx = Math.cos(aNext) * th.radX + Math.sin(aNext * 2.0) * 140 - lx;
    const nz = Math.sin(aNext) * th.radZ - lz;
    const invLen = 1 / (Math.hypot(nx, nz) || 1);
    const fx = nx * invLen;
    const fz = nz * invLen;
    const rx = -fz;
    const rz = fx;
    const wingOff = th.wingOffset || [0, 0, 0];
    return out.set(
      lx + rx * wingOff[0] + fx * wingOff[2],
      th.altBase + wingOff[1] + Math.sin(a * 2.5) * 6.0,
      lz + rz * wingOff[0] + fz * wingOff[2]
    );
  }
  const a = t * th.orbitSpeed + th.seed;
  const cs = Math.cos(th.rotPhase);
  const sn = Math.sin(th.rotPhase);
  const lx = Math.cos(a) * th.radX;
  const lz = Math.sin(a) * th.radZ;
  return out.set(lx * cs - lz * sn, th.altBase + Math.sin(a * 3.0) * 18, lx * sn + lz * cs);
}

export function createOrnithopterFleet(scene, assets) {
  const ornithopterFleet = [];
  const ornithopterGroup = new THREE.Group();
  scene.add(ornithopterGroup);

  function sync(songs, harvesters = []) {
    while (ornithopterGroup.children.length) ornithopterGroup.remove(ornithopterGroup.children[0]);
    ornithopterFleet.length = 0;

    // Escolta dinâmica sobre cada Spice Harvester ativa.
    harvesters.forEach((h, idx) => {
      const model = createOrnithopter(assets, 0.84 + (idx % 2) * 0.08);
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'escort',
        harvester: h,
        song: null,
        model,
        seed: 1.4 + idx * 2.31,
        orbitSpeed: 0.42 + (idx % 2) * 0.06,
        flapFreq: 26.5 + (idx % 2) * 1.5,
      });
    });

    const masteredSongs = songs.filter((s) => s.mastered).slice(0, 4);
    masteredSongs.forEach((s, idx) => {
      const model = createOrnithopter(assets, 0.78 + 0.12 * (idx % 2));
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'patrol',
        song: s,
        model,
        seed: (s.seed % 1000) * 0.01 + idx * 2.17,
        orbitMul: 1.22 + (idx % 3) * 0.18,
        orbitSpeed: 0.16 + 0.03 * (idx % 2),
        orbitTilt: ((idx % 2) * 2 - 1) * 0.38,
        altBase: s.H + 26 + (idx % 3) * 8,
        flapFreq: 24.5 + (idx % 3) * 1.8,
      });
    });

    for (let i = 0; i < 3; i++) {
      const model = createOrnithopter(assets, 1.22 + i * 0.12);
      ornithopterGroup.add(model.root);
      ornithopterFleet.push({
        mode: 'horizon',
        song: null,
        model,
        seed: 4.2 + i * 2.09,
        radX: 1080 + i * 360,
        radZ: 860 + i * 280,
        rotPhase: i * 0.55,
        orbitSpeed: 0.034 + i * 0.004,
        altBase: 155 + i * 38,
        flapFreq: 22.0 + i * 1.4,
      });
    }

    // Esquadrão em formação V cruzando o deserto em altitude média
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
      const phaseR = phaseF - 0.52;
      const dihedral = glide * 0.12;
      const flapF = Math.sin(phaseF) * 0.34 * flapAmp + dihedral;
      const flapR = Math.sin(phaseR) * 0.3 * flapAmp + dihedral * 0.8;
      const sweep = glide * 0.34 + 0.04;
      const twistF = Math.cos(phaseF) * 0.15 * flapAmp;
      const twistR = Math.cos(phaseR) * 0.13 * flapAmp;

      m.wingFR.rotation.set(twistF, -sweep, flapF);
      m.wingFL.rotation.set(twistF, sweep, -flapF);
      m.wingRR.rotation.set(twistR, -sweep - 0.08, flapR);
      m.wingRL.rotation.set(twistR, sweep + 0.08, -flapR);

      const nearSun = Math.hypot(_thP0.x - sunTargetSnapped.x, _thP0.z - sunTargetSnapped.z) < shadowSpan + 40;
      m.setShadow(nearSun);
    }
  }

  function dispose() {
    while (ornithopterGroup.children.length) ornithopterGroup.remove(ornithopterGroup.children[0]);
    ornithopterFleet.length = 0;
    scene.remove(ornithopterGroup);
  }

  return { sync, update, dispose };
}
