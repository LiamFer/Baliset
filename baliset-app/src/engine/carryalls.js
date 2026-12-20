import * as THREE from 'three';
import { clamp, rand } from './noise.js';

// Utilitário leve para fundir dezenas de peças em 1 único draw call (máxima performance sem perder detalhes).
function mergeStaticGeos(specs) {
  const positions = [];
  const normals = [];
  const indices = [];
  const _m = new THREE.Matrix4();
  const _nMat = new THREE.Matrix3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();

  let vertOffset = 0;
  for (const sp of specs) {
    const src = sp.geo.index ? sp.geo.toNonIndexed() : sp.geo;
    const posAttr = src.attributes.position;
    let normAttr = src.attributes.normal;
    if (!normAttr) {
      src.computeVertexNormals();
      normAttr = src.attributes.normal;
    }

    _e.set(sp.rx || 0, sp.ry || 0, sp.rz || 0);
    _q.setFromEuler(_e);
    _p.set(sp.x || 0, sp.y || 0, sp.z || 0);
    _s.set(sp.sx ?? 1, sp.sy ?? 1, sp.sz ?? 1);
    _m.compose(_p, _q, _s);
    _nMat.getNormalMatrix(_m);

    for (let i = 0; i < posAttr.count; i++) {
      _v.fromBufferAttribute(posAttr, i).applyMatrix4(_m);
      _n.fromBufferAttribute(normAttr, i).applyMatrix3(_nMat).normalize();
      positions.push(_v.x, _v.y, _v.z);
      normals.push(_n.x, _n.y, _n.z);
      indices.push(vertOffset + i);
    }
    vertOffset += posAttr.count;
    if (src !== sp.geo) src.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setIndex(indices);
  return out;
}

function createCarryallAssets() {
  const disposables = [];
  const track = (x) => {
    disposables.push(x);
    return x;
  };

  const hullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x46221b,
      roughness: 0.54,
      metalness: 0.48,
    })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c0c0b,
      roughness: 0.48,
      metalness: 0.72,
    })
  );
  const trimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f431e,
      roughness: 0.44,
      metalness: 0.38,
    })
  );
  const emitterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xFFE39B,
      emissive: 0xF28E13,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    })
  );
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xF27B13,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  // Peças primitivas temporárias usadas para compor geometrias fundidas
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const cone = new THREE.ConeGeometry(0.5, 1, 10);

  const hullParts = [
    // Corpo central alongado + espinha dorsal
    { geo: box, x: 0, y: 0.2, z: 0, sx: 8.4, sy: 4.8, sz: 27.0 },
    { geo: box, x: 0, y: 3.1, z: -1.5, sx: 5.6, sy: 1.8, sz: 21.5 },
    // Cabine frontal blindada inclinada
    { geo: box, x: 0, y: -0.1, z: 14.8, rx: 0.16, sx: 7.4, sy: 4.1, sz: 6.2 },
    { geo: box, x: 0, y: -1.35, z: 17.5, rx: 0.38, sx: 6.2, sy: 2.2, sz: 3.2 },
    // Sponsons volumosos laterais (meio-ré da fuselagem, igual referência)
    { geo: box, x: -5.4, y: -0.2, z: -5.5, ry: -0.14, sx: 3.6, sy: 3.8, sz: 11.5 },
    { geo: box, x: 5.4, y: -0.2, z: -5.5, ry: 0.14, sx: 3.6, sy: 3.8, sz: 11.5 },
    // Asas principais enflechadas
    { geo: box, x: -16.8, y: 0.5, z: 2.2, ry: -0.16, rz: 0.04, sx: 16.5, sy: 0.95, sz: 7.8 },
    { geo: box, x: 16.8, y: 0.5, z: 2.2, ry: 0.16, rz: -0.04, sx: 16.5, sy: 0.95, sz: 7.8 },
    // Estabilizadores traseiros menores e cauda em V bem acoplados na fuselagem
    { geo: box, x: -11.4, y: 1.1, z: -10.6, ry: -0.2, sx: 11.5, sy: 0.8, sz: 4.8 },
    { geo: box, x: 11.4, y: 1.1, z: -10.6, ry: 0.2, sx: 11.5, sy: 0.8, sz: 4.8 },
    { geo: box, x: -3.6, y: 3.1, z: -12.6, rz: -0.58, ry: -0.22, sx: 6.2, sy: 0.68, sz: 3.6 },
    { geo: box, x: 3.6, y: 3.1, z: -12.6, rz: 0.58, ry: 0.22, sx: 6.2, sy: 0.68, sz: 3.6 },
  ];

  const darkParts = [];
  // Venezianas/radiadores dorsais atrás do cockpit
  for (let g = 0; g < 6; g++) {
    darkParts.push({ geo: box, x: 0, y: 4.15, z: 9.2 - g * 1.1, sx: 4.8, sy: 0.45, sz: 0.45 });
  }
  // 4 casulos enormes de turbinas triplas (2 frontais, 2 traseiras) com aletas superiores de arrefecimento
  const podCoords = [
    { x: -11.4, y: 0.6, z: 4.0, w: 6.2, h: 4.2, l: 10.6 },
    { x: 11.4, y: 0.6, z: 4.0, w: 6.2, h: 4.2, l: 10.6 },
    { x: -9.8, y: 1.2, z: -10.8, w: 5.0, h: 3.4, l: 8.6 },
    { x: 9.8, y: 1.2, z: -10.8, w: 5.0, h: 3.4, l: 8.6 },
  ];
  const emitterParts = [];
  const flameParts = [];

  // Visores iluminados do cockpit
  [-2.1, -0.7, 0.7, 2.1].forEach((wx) => {
    emitterParts.push({ geo: box, x: wx, y: 0.45, z: 18.0, rx: 0.16, sx: 1.0, sy: 0.68, sz: 0.4 });
  });

  podCoords.forEach((p) => {
    darkParts.push({ geo: box, x: p.x, y: p.y, z: p.z, sx: p.w, sy: p.h, sz: p.l });
    // Aletas/nervuras longitudinais no teto de cada casulo de turbina
    for (let r = -2; r <= 2; r++) {
      darkParts.push({
        geo: box,
        x: p.x + r * (p.w * 0.17),
        y: p.y + p.h * 0.54,
        z: p.z,
        sx: 0.36,
        sy: 0.45,
        sz: p.l * 0.92,
      });
    }
    // 3 bicos/admissões iluminados na frente e exaustores traseiros em cada pod
    [-1, 0, 1].forEach((slot) => {
      const vx = p.x + slot * (p.w * 0.28);
      emitterParts.push({
        geo: cyl,
        x: vx,
        y: p.y - 0.1,
        z: p.z + p.l * 0.51,
        rx: Math.PI * 0.5,
        sx: 1.15,
        sy: 0.45,
        sz: 1.15,
      });
      emitterParts.push({
        geo: cyl,
        x: vx,
        y: p.y - 0.1,
        z: p.z - p.l * 0.51,
        rx: Math.PI * 0.5,
        sx: 1.25,
        sy: 0.5,
        sz: 1.25,
      });
      // Cones de chama suaves acoplados aos bocais traseiros
      flameParts.push({
        geo: cone,
        x: vx,
        y: p.y - 0.1,
        z: p.z - p.l * 0.5 - 1.8,
        rx: -Math.PI * 0.5,
        sx: 1.15,
        sy: 3.8,
        sz: 1.15,
      });
    });
  });

  // Faixas âmbar-cobre de identificação nas asas e proa
  const trimParts = [
    { geo: box, x: 0, y: 2.05, z: 14.5, rx: 0.16, sx: 4.8, sy: 0.32, sz: 2.8 },
    { geo: box, x: -20.5, y: 1.02, z: 1.4, ry: -0.16, rz: 0.04, sx: 6.4, sy: 0.22, sz: 1.6 },
    { geo: box, x: 20.5, y: 1.02, z: 1.4, ry: 0.16, rz: -0.04, sx: 6.4, sy: 0.22, sz: 1.6 },
    { geo: box, x: -14.8, y: 1.72, z: -12.6, ry: -0.2, sx: 4.6, sy: 0.18, sz: 1.1 },
    { geo: box, x: 14.8, y: 1.72, z: -12.6, ry: 0.2, sx: 4.6, sy: 0.18, sz: 1.1 },
  ];

  // 4 garras retráteis inferiores fundidas num único rig animado
  const clawParts = [];
  [
    [-3.4, 5.2],
    [3.4, 5.2],
    [-3.4, -5.8],
    [3.4, -5.8],
  ].forEach(([cx, cz]) => {
    clawParts.push({ geo: box, x: cx, y: -1.8, z: cz, sx: 0.85, sy: 3.6, sz: 0.95 });
    clawParts.push({ geo: box, x: cx * 0.84, y: -3.7, z: cz, sx: 1.7, sy: 0.9, sz: 2.0 });
  });

  const hullGeo = track(mergeStaticGeos(hullParts));
  const darkGeo = track(mergeStaticGeos(darkParts));
  const trimGeo = track(mergeStaticGeos(trimParts));
  const emitterGeo = track(mergeStaticGeos(emitterParts));
  const flameGeo = track(mergeStaticGeos(flameParts));
  const clawGeo = track(mergeStaticGeos(clawParts));

  box.dispose();
  cyl.dispose();
  cone.dispose();

  return {
    hullMat,
    darkMetalMat,
    trimMat,
    emitterMat,
    flameMat,
    hullGeo,
    darkGeo,
    trimGeo,
    emitterGeo,
    flameGeo,
    clawGeo,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function buildCarryallMesh(assets) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hullMesh = new THREE.Mesh(assets.hullGeo, assets.hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  body.add(hullMesh);

  const darkMesh = new THREE.Mesh(assets.darkGeo, assets.darkMetalMat);
  darkMesh.castShadow = true;
  body.add(darkMesh);

  const trimMesh = new THREE.Mesh(assets.trimGeo, assets.trimMat);
  body.add(trimMesh);

  const emitterMesh = new THREE.Mesh(assets.emitterGeo, assets.emitterMat);
  body.add(emitterMesh);

  const flameMesh = new THREE.Mesh(assets.flameGeo, assets.flameMat);
  body.add(flameMesh);

  const clawRig = new THREE.Mesh(assets.clawGeo, assets.darkMetalMat);
  clawRig.position.y = -2.2;
  body.add(clawRig);

  return { root, body, hullMesh, darkMesh, flameMesh, clawRig };
}

export function createCarryallFleet(scene, worldSeed = 0) {
  const assets = createCarryallAssets();
  const group = new THREE.Group();
  scene.add(group);

  const r = rand((Number(worldSeed) >>> 0) + 6071);
  const craftList = [];
  const COUNT = 2;

  for (let i = 0; i < COUNT; i++) {
    const model = buildCarryallMesh(assets);
    group.add(model.root);
    craftList.push({
      model,
      phase: r() * Math.PI * 2,
      radX: 740 + i * 440 + r() * 140,
      radZ: 560 + i * 380 + r() * 140,
      rotOffset: r() * Math.PI * 2,
      speed: (i === 0 ? 1 : -1) * (0.042 + r() * 0.016),
      cruiseAlt: 108 + i * 28,
      rescueWeight: 0,
    });
  }

  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _pPrev = new THREE.Vector3();
  const _dir = new THREE.Vector3();

  function evalCruisePos(c, t, out) {
    const a = t * c.speed + c.phase;
    const lx = Math.cos(a) * c.radX + Math.sin(a * 2.0) * 180;
    const lz = Math.sin(a) * c.radZ + Math.cos(a * 1.5) * 140;
    const cs = Math.cos(c.rotOffset);
    const sn = Math.sin(c.rotOffset);
    out.set(lx * cs - lz * sn, c.cruiseAlt, lx * sn + lz * cs);
  }

  function safeAltitude(x, z, baseAlt, worldTerrainHeight, mesas) {
    let minClear = worldTerrainHeight(x, z) + 52;
    for (let i = 0; i < mesas.length; i++) {
      const m = mesas[i];
      if (Math.hypot(x - m.x, z - m.z) < m.limit + 85) {
        minClear = Math.max(minClear, worldTerrainHeight(x, z) + 74);
      }
    }
    return Math.max(baseAlt, minClear);
  }

  function update(dt, elapsed, { worldTerrainHeight, mesas = [], harvesters = [], sunTargetSnapped, shadowSpan, nightFactor = 0 }) {
    assets.emitterMat.emissiveIntensity = 1.45 + nightFactor * 2.1 + Math.sin(elapsed * 14.0) * 0.22;
    assets.flameMat.opacity = 0.56 + nightFactor * 0.28 + Math.sin(elapsed * 28.0) * 0.1;

    let alertHarvester = null;
    for (let i = 0; i < harvesters.length; i++) {
      const h = harvesters[i];
      if (h && h.worldPos && (h.alertLevel || 0) > 0.25) {
        alertHarvester = h;
        break;
      }
    }

    for (let i = 0; i < craftList.length; i++) {
      const c = craftList[i];
      const eps = 0.08;
      evalCruisePos(c, elapsed, _p0);
      evalCruisePos(c, elapsed + eps, _p1);
      evalCruisePos(c, elapsed - eps, _pPrev);

      const targetRescue = i === 0 && alertHarvester ? 1 : 0;
      c.rescueWeight += (targetRescue - c.rescueWeight) * clamp(dt * 0.45, 0, 1);

      if (c.rescueWeight > 0.01 && alertHarvester) {
        const hx = alertHarvester.worldPos.x;
        const hz = alertHarvester.worldPos.z;
        const hoverY = worldTerrainHeight(hx, hz) + 44;
        _p0.x += (hx - _p0.x) * c.rescueWeight;
        _p0.z += (hz - _p0.z) * c.rescueWeight;
        _p0.y = _p0.y * (1 - c.rescueWeight) + hoverY * c.rescueWeight;
      }

      _p0.y = safeAltitude(_p0.x, _p0.z, _p0.y, worldTerrainHeight, mesas);
      _p1.y = safeAltitude(_p1.x, _p1.z, _p1.y, worldTerrainHeight, mesas);

      c.model.root.position.copy(_p0);
      _dir.subVectors(_p1, _p0);
      if (_dir.lengthSq() > 0.0001) {
        const yaw = Math.atan2(_dir.x, _dir.z);
        const pitch = -Math.atan2(_dir.y, Math.hypot(_dir.x, _dir.z)) * 0.45;
        const dPrev = _p0.clone().sub(_pPrev);
        const turnCross = dPrev.x * _dir.z - dPrev.z * _dir.x;
        const bank = clamp(turnCross * 0.25, -0.22, 0.22);
        c.model.root.rotation.set(pitch, yaw, bank);
      }

      c.model.clawRig.position.y = -2.2 - c.rescueWeight * 3.4;

      const inShadowSpan =
        sunTargetSnapped &&
        Math.abs(_p0.x - sunTargetSnapped.x) < shadowSpan + 120 &&
        Math.abs(_p0.z - sunTargetSnapped.z) < shadowSpan + 120;
      c.model.hullMesh.castShadow = inShadowSpan;
      c.model.darkMesh.castShadow = inShadowSpan;
    }
  }

  function dispose() {
    scene.remove(group);
    assets.dispose();
  }

  return { update, dispose };
}
