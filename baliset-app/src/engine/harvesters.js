import * as THREE from 'three';
import { clamp, mix } from './noise.js';
import { markShared } from './outposts.js';
import { makeSoftDustMaterial } from './sky.js';

const TRACK_MARK_COUNT = 72;

export function createHarvesterAssets() {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x2A1612, roughness: 0.52, metalness: 0.62 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x6D3D22, roughness: 0.46, metalness: 0.54 });
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x170B09, roughness: 0.82, metalness: 0.25 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xF2A81D,
    emissive: 0xF28E13,
    emissiveIntensity: 0.9,
    roughness: 0.22,
  });
  const trackMarkMat = new THREE.MeshStandardMaterial({
    color: 0x5E2012,
    roughness: 0.96,
    metalness: 0,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Corpo principal do crawler (+Z = frente).
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-6.2, 0.7);
  bodyShape.lineTo(-5.5, 3.3);
  bodyShape.lineTo(-1.2, 4.1);
  bodyShape.lineTo(3.4, 3.9);
  bodyShape.lineTo(5.8, 2.5);
  bodyShape.lineTo(6.1, 0.8);
  bodyShape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 5.2,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.25,
    bevelThickness: 0.25,
  });
  bodyGeo.translate(0, 0, -2.6);
  bodyGeo.rotateY(-Math.PI * 0.5);

  // Ponte de comando elevada e silo de especiaria.
  const bridgeGeo = new THREE.BoxGeometry(3.2, 1.9, 3.4);
  const visorGeo = new THREE.BoxGeometry(2.6, 0.42, 0.35);
  const siloGeo = new THREE.CylinderGeometry(1.75, 1.95, 3.6, 10);
  siloGeo.rotateX(Math.PI * 0.5);
  const intakeGeo = new THREE.BoxGeometry(5.6, 1.15, 2.4);
  const stackGeo = new THREE.CylinderGeometry(0.32, 0.48, 2.4, 8);
  const crawlerGeo = new THREE.BoxGeometry(1.45, 1.45, 4.4);
  const beaconGeo = new THREE.OctahedronGeometry(0.45, 0);
  const trackMarkGeo = new THREE.PlaneGeometry(1.35, 1.9);
  trackMarkGeo.rotateX(-Math.PI * 0.5);

  return {
    hullMat,
    armorMat,
    trackMat,
    visorMat,
    trackMarkMat,
    bodyGeo,
    bridgeGeo,
    visorGeo,
    siloGeo,
    intakeGeo,
    stackGeo,
    crawlerGeo,
    beaconGeo,
    trackMarkGeo,
    dispose() {
      [hullMat, armorMat, trackMat, visorMat, trackMarkMat].forEach((m) => m.dispose());
      [bodyGeo, bridgeGeo, visorGeo, siloGeo, intakeGeo, stackGeo, crawlerGeo, beaconGeo, trackMarkGeo].forEach((g) =>
        g.dispose()
      );
    },
  };
}

function buildHarvesterModel(A) {
  const root = new THREE.Group();
  root.scale.setScalar(1.65);

  const body = markShared(new THREE.Mesh(A.bodyGeo, A.hullMat));
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const bridge = markShared(new THREE.Mesh(A.bridgeGeo, A.armorMat));
  bridge.position.set(0, 4.35, 2.35);
  bridge.castShadow = true;
  root.add(bridge);

  const visor = markShared(new THREE.Mesh(A.visorGeo, A.visorMat));
  visor.position.set(0, 4.55, 3.98);
  root.add(visor);

  const silo = markShared(new THREE.Mesh(A.siloGeo, A.armorMat));
  silo.position.set(0, 3.35, -1.65);
  silo.castShadow = true;
  root.add(silo);

  // Cabeçote frontal de sucção de especiaria.
  const intake = markShared(new THREE.Mesh(A.intakeGeo, A.armorMat));
  intake.position.set(0, 1.05, 6.4);
  intake.castShadow = true;
  root.add(intake);

  // Chaminés gêmeas para exaustão da peneira de Melange.
  for (const sx of [-1.25, 1.25]) {
    const stack = markShared(new THREE.Mesh(A.stackGeo, A.hullMat));
    stack.position.set(sx, 4.85, -3.5);
    stack.rotation.x = -0.14;
    stack.castShadow = true;
    root.add(stack);
  }

  // 4 conjuntos de esteiras largas.
  for (const sx of [-2.95, 2.95]) {
    for (const sz of [-3.35, 3.15]) {
      const tr = markShared(new THREE.Mesh(A.crawlerGeo, A.trackMat));
      tr.position.set(sx, 0.72, sz);
      tr.castShadow = true;
      root.add(tr);
    }
  }

  // Sinalizador de alerta sísmico (pulsa ao detectar Shai-Hulud próximo).
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xF2A81D,
    emissive: 0xF27B13,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  const beacon = new THREE.Mesh(A.beaconGeo, beaconMat);
  beacon.userData.sharedGeo = true;
  beacon.position.set(0, 5.75, 2.35);
  root.add(beacon);

  return { root, beaconMat };
}

function buildLoopPathForSong(song, mesas) {
  const r = (song.R || 55) * 1.45;
  const pts = [];
  const N = 36;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    let x = song.x + Math.cos(a) * r;
    let z = song.z + Math.sin(a) * r * 0.85;
    for (let mi = 0; mi < mesas.length; mi++) {
      const m = mesas[mi];
      const dx = x - m.x;
      const dz = z - m.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const safe = m.limit + 36;
      if (d < safe) {
        x = m.x + (dx / d) * safe;
        z = m.z + (dz / d) * safe;
      }
    }
    pts.push({ x, z });
  }
  return pts;
}

function buildEulerTourFromRoutes(routes) {
  // Constrói um circuito contínuo (tour euleriano na árvore MST) passando por TODAS as rotas conectadas.
  if (!routes.length) return [];
  const adj = new Map();
  for (const rt of routes) {
    const a = rt.from.id;
    const b = rt.to.id;
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ to: b, pts: rt.points });
    adj.get(b).push({ to: a, pts: [...rt.points].reverse() });
  }

  const tour = [];
  const visited = new Set();
  const appendPts = (pts) => {
    for (let i = tour.length ? 1 : 0; i < pts.length; i++) {
      tour.push({ x: pts[i].x, z: pts[i].z });
    }
  };

  const dfs = (nodeId) => {
    visited.add(nodeId);
    const edges = adj.get(nodeId) || [];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (visited.has(e.to)) continue;
      appendPts(e.pts);
      dfs(e.to);
      appendPts([...e.pts].reverse());
    }
  };

  dfs(routes[0].from.id);
  return tour;
}

function measurePolyline(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  return { pts, cum, total: cum[cum.length - 1] || 1 };
}

function samplePolyline(path, dist, out) {
  const { pts, cum, total } = path;
  const d = ((dist % total) + total) % total;
  let lo = 0;
  let hi = cum.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  const segLen = cum[lo + 1] - cum[lo] || 1;
  const t = clamp((d - cum[lo]) / segLen, 0, 1);
  out.x = mix(pts[lo].x, pts[lo + 1].x, t);
  out.z = mix(pts[lo].z, pts[lo + 1].z, t);
  const dx = pts[lo + 1].x - pts[lo].x;
  const dz = pts[lo + 1].z - pts[lo].z;
  const len = Math.hypot(dx, dz) || 1;
  out.tx = dx / len;
  out.tz = dz / len;
  return out;
}

export function createHarvesterSystem(scene, assets, dustCloudTex) {
  const harvesterGroup = new THREE.Group();
  scene.add(harvesterGroup);
  const fleet = [];
  let lastSignature = '';

  const _posSample = { x: 0, z: 0, tx: 0, tz: 1 };
  const _F = new THREE.Vector3();
  const _R = new THREE.Vector3();
  const _U = new THREE.Vector3();
  const _M4 = new THREE.Matrix4();
  const _targetQuat = new THREE.Quaternion();
  const _dummy = new THREE.Object3D();

  function clearFleet() {
    while (fleet.length) {
      const h = fleet.pop();
      harvesterGroup.remove(h.model.root);
      h.model.beaconMat.dispose();
      harvesterGroup.remove(h.tracks);
      harvesterGroup.remove(h.plume.pts);
      h.plume.geo.dispose();
      h.plume.mat.dispose();
    }
  }

  function spawnHarvester(path, initialProgress, seed) {
    const model = buildHarvesterModel(assets);
    harvesterGroup.add(model.root);

    const tracks = new THREE.InstancedMesh(assets.trackMarkGeo, assets.trackMarkMat, TRACK_MARK_COUNT);
    tracks.userData.sharedGeo = true;
    tracks.userData.sharedMat = true;
    tracks.frustumCulled = false;
    for (let i = 0; i < TRACK_MARK_COUNT; i++) {
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      tracks.setMatrixAt(i, _dummy.matrix);
    }
    tracks.instanceMatrix.needsUpdate = true;
    harvesterGroup.add(tracks);

    const pCount = 72;
    const pPos = new Float32Array(pCount * 3);
    const pVel = new Float32Array(pCount * 3);
    const pLife = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      pLife[i] = Math.random();
      pPos[i * 3 + 1] = -500;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = makeSoftDustMaterial(dustCloudTex, 0xF28E13, 4.4, 0.44);
    const pPts = new THREE.Points(pGeo, pMat);
    pPts.frustumCulled = false;
    harvesterGroup.add(pPts);

    return {
      model,
      path,
      dist: initialProgress * path.total,
      dir: 1,
      baseSpeed: 15 + (seed % 5) * 1.4,
      alertLevel: 0,
      reverseCooldown: 0,
      alertTargetX: 0,
      alertTargetZ: 0,
      tracks,
      trackCursor: 0,
      trackDistAccum: 0,
      trackAges: new Float32Array(TRACK_MARK_COUNT).fill(1),
      trackMatrices: Array.from({ length: TRACK_MARK_COUNT }, () => new THREE.Matrix4()),
      trackHasData: new Uint8Array(TRACK_MARK_COUNT),
      plume: { pts: pPts, geo: pGeo, mat: pMat, pos: pPos, vel: pVel, life: pLife, count: pCount },
      worldPos: new THREE.Vector3(),
      heading: new THREE.Vector3(0, 0, 1),
      hasPose: false,
    };
  }

  function sync(songs, routes, mesas) {
    const mastered = songs.filter((s) => s.mastered);
    const sig =
      mastered.map((s) => `${s.id}:${Math.round(s.x)}:${Math.round(s.z)}`).join('|') +
      '#' +
      routes.map((r) => `${r.from.id}->${r.to.id}:${r.points.length}`).join('|');

    if (sig === lastSignature) return;
    lastSignature = sig;

    clearFleet();

    if (mastered.length === 0) return;

    if (routes.length === 0) {
      // 1 território consolidado sem vizinho ainda: 1 colhedora circula ao redor do território.
      const path = measurePolyline(buildLoopPathForSong(mastered[0], mesas));
      fleet.push(spawnHarvester(path, 0.15, mastered[0].seed || 1));
      return;
    }

    // Quantidade dinâmica (1 a 3) percorrendo toda a rede conectada da MST.
    const fullTourPts = buildEulerTourFromRoutes(routes);
    if (fullTourPts.length < 2) return;
    const fullPath = measurePolyline(fullTourPts);
    const targetCount = Math.min(3, Math.max(1, Math.ceil(routes.length / 2)));
    for (let i = 0; i < targetCount; i++) {
      const startFrac = (i / targetCount + 0.08) % 1;
      fleet.push(spawnHarvester(fullPath, startFrac, i + 17));
    }
  }

  function update(dt, elapsed, activeWorms, worldTerrainHeight, nightFactor) {
    assets.visorMat.emissiveIntensity = 0.85 + nightFactor * 1.45;
    assets.trackMarkMat.opacity = mix(0.56, 0.36, nightFactor);

    for (let hi = 0; hi < fleet.length; hi++) {
      const h = fleet[hi];

      // Verifica proximidade de qualquer Shai-Hulud ativo ou prestes a emergir.
      let minWormDist = Infinity;
      let nearestWx = 0;
      let nearestWz = 0;
      for (let wi = 0; wi < activeWorms.length; wi++) {
        const sw = activeWorms[wi];
        const ox = sw.ownerSong ? sw.ownerSong.x : 0;
        const oz = sw.ownerSong ? sw.ownerSong.z : 0;

        if (sw.root.visible) {
          const hx = ox + sw.spinePts[0].x;
          const hz = oz + sw.spinePts[0].z;
          const d = Math.hypot(hx - h.worldPos.x, hz - h.worldPos.z);
          if (d < minWormDist) {
            minWormDist = d;
            nearestWx = hx;
            nearestWz = hz;
          }
        }
        if (sw.craterA.z > 0.15) {
          const d = Math.hypot(sw.craterA.x - h.worldPos.x, sw.craterA.y - h.worldPos.z);
          if (d < minWormDist) {
            minWormDist = d;
            nearestWx = sw.craterA.x;
            nearestWz = sw.craterA.y;
          }
        }
      }

      const danger = minWormDist < 250;
      h.alertLevel = clamp(h.alertLevel + (danger ? dt * 2.2 : -dt * 1.1), 0, 1);
      h.reverseCooldown = Math.max(0, h.reverseCooldown - dt);

      let speedMul = 1.0;
      if (danger) {
        const toWormX = nearestWx - h.worldPos.x;
        const toWormZ = nearestWz - h.worldPos.z;
        const dotAhead = toWormX * h.heading.x + toWormZ * h.heading.z;
        // Se o verme estiver adiante na rota, inverte direção com cooldown para evitar oscilação; senão acelera.
        if (dotAhead > 0 && minWormDist < 170 && h.reverseCooldown <= 0) {
          h.dir *= -1;
          h.reverseCooldown = 3.5;
          speedMul = 1.45;
        } else {
          speedMul = 1.48;
        }
      }

      const stepDist = h.baseSpeed * speedMul * dt;
      h.dist += stepDist * h.dir;
      samplePolyline(h.path, h.dist, _posSample);

      const tx = _posSample.tx * h.dir;
      const tz = _posSample.tz * h.dir;
      // Vetor lateral direito em coordenadas dextrógiras: Right = Up(0,1,0) × Forward(tx,0,tz) = (tz, 0, -tx).
      const rx = tz;
      const rz = -tx;

      // Amostra terreno sob os 4 cantos para assentar perfeitamente em dunas e declives.
      const yc = worldTerrainHeight(_posSample.x, _posSample.z);
      const yf = worldTerrainHeight(_posSample.x + tx * 6.5, _posSample.z + tz * 6.5);
      const yb = worldTerrainHeight(_posSample.x - tx * 6.5, _posSample.z - tz * 6.5);
      const yl = worldTerrainHeight(_posSample.x - rx * 4.5, _posSample.z - rz * 4.5);
      const yr = worldTerrainHeight(_posSample.x + rx * 4.5, _posSample.z + rz * 4.5);

      _F.set(tx * 13.0, yf - yb, tz * 13.0).normalize();
      _R.set(rx * 9.0, yr - yl, rz * 9.0).normalize();
      _U.crossVectors(_F, _R).normalize();
      _R.crossVectors(_U, _F).normalize();

      h.worldPos.set(_posSample.x, yc, _posSample.z);
      h.heading.copy(_F);

      h.model.root.position.set(_posSample.x, yc - 0.1, _posSample.z);
      _targetQuat.setFromRotationMatrix(_M4.makeBasis(_R, _U, _F));
      if (!h.hasPose) {
        h.model.root.quaternion.copy(_targetQuat);
        h.hasPose = true;
      } else {
        h.model.root.quaternion.slerp(_targetQuat, 1 - Math.exp(-5.5 * dt));
      }

      // Pulso do sinalizador sísmico no teto da ponte.
      if (h.alertLevel > 0.05) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 14.0);
        h.model.beaconMat.emissive.setHex(0xF27B13);
        h.model.beaconMat.emissiveIntensity = 0.8 + pulse * 3.2 * h.alertLevel;
      } else {
        h.model.beaconMat.emissive.setHex(0xF28E13);
        h.model.beaconMat.emissiveIntensity = 0.5 + nightFactor * 0.9;
      }

      // Deixa marcas duplas de esteira na areia atrás da colhedora.
      h.trackDistAccum += stepDist;
      if (h.trackDistAccum >= 4.2) {
        h.trackDistAccum = 0;
        for (const side of [-4.8, 4.8]) {
          const mx = _posSample.x + _R.x * side - _F.x * 6.5;
          const mz = _posSample.z + _R.z * side - _F.z * 6.5;
          const my = worldTerrainHeight(mx, mz) + 0.16;
          const idx = h.trackCursor;
          h.trackCursor = (h.trackCursor + 1) % TRACK_MARK_COUNT;
          h.trackAges[idx] = 0;
          h.trackHasData[idx] = 1;
          _dummy.position.set(mx, my, mz);
          _dummy.quaternion.copy(h.model.root.quaternion);
          _dummy.scale.set(1.5, 1, 1.5);
          _dummy.updateMatrix();
          h.trackMatrices[idx].copy(_dummy.matrix);
        }
      }

      let tracksDirty = false;
      for (let ti = 0; ti < TRACK_MARK_COUNT; ti++) {
        if (!h.trackHasData[ti]) continue;
        h.trackAges[ti] += dt * 0.075;
        if (h.trackAges[ti] >= 1) {
          h.trackHasData[ti] = 0;
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          h.tracks.setMatrixAt(ti, _dummy.matrix);
          tracksDirty = true;
        } else {
          const fade = 1 - h.trackAges[ti];
          _dummy.matrix.copy(h.trackMatrices[ti]);
          _dummy.matrix.decompose(_dummy.position, _dummy.quaternion, _dummy.scale);
          _dummy.scale.set(1.5 * fade, 1, 1.5 * fade);
          _dummy.updateMatrix();
          h.tracks.setMatrixAt(ti, _dummy.matrix);
          tracksDirty = true;
        }
      }
      if (tracksDirty) h.tracks.instanceMatrix.needsUpdate = true;

      // Pluma de poeira e especiaria das chaminés e esteiras.
      const pl = h.plume;
      for (let pi = 0; pi < pl.count; pi++) {
        pl.life[pi] += dt * (0.55 + h.alertLevel * 0.55);
        if (pl.life[pi] >= 1) {
          pl.life[pi] = 0;
          const fromStack = pi % 3 !== 0;
          const side = (pi % 2 === 0 ? 1 : -1) * (fromStack ? 2.05 : 4.8);
          const back = fromStack ? -5.9 : -2.4;
          const upOff = fromStack ? 9.6 : 1.7;
          pl.pos[pi * 3] = h.worldPos.x + _R.x * side + _F.x * back + (Math.random() - 0.5) * 1.4;
          pl.pos[pi * 3 + 1] = h.worldPos.y + upOff + Math.random() * 0.8;
          pl.pos[pi * 3 + 2] = h.worldPos.z + _R.z * side + _F.z * back + (Math.random() - 0.5) * 1.4;
          pl.vel[pi * 3] = (Math.random() - 0.5) * 3.5 + 3.2;
          pl.vel[pi * 3 + 1] = (fromStack ? 5.2 : 2.2) + Math.random() * 3.2 + h.alertLevel * 2.5;
          pl.vel[pi * 3 + 2] = (Math.random() - 0.5) * 3.5 + 2.8;
        } else {
          pl.pos[pi * 3] += pl.vel[pi * 3] * dt;
          pl.pos[pi * 3 + 1] += pl.vel[pi * 3 + 1] * dt;
          pl.pos[pi * 3 + 2] += pl.vel[pi * 3 + 2] * dt;
          pl.vel[pi * 3 + 1] *= 0.985;
        }
      }
      pl.geo.attributes.position.needsUpdate = true;
    }
  }

  function getEscortTargets() {
    return fleet;
  }

  function dispose() {
    clearFleet();
    scene.remove(harvesterGroup);
  }

  return {
    sync,
    update,
    getEscortTargets,
    dispose,
  };
}
