import * as THREE from 'three';
import { clamp, noise2, rand, ridgedNoise, smoothstep } from './noise.js';

function bakeRockColorsAndStrata(geo, seed, { darkHex, midHex, crestHex, stretchX = 1, stretchZ = 1, undercut = 0, flatTop = false }) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const cDark = new THREE.Color(darkHex);
  const cMid = new THREE.Color(midHex);
  const cCrest = new THREE.Color(crestHex);

  let maxY = 0.001;
  for (let i = 0; i < count; i++) {
    maxY = Math.max(maxY, pos.getY(i));
  }

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i) * stretchX;
    let y = pos.getY(i);
    let z = pos.getZ(i) * stretchZ;

    const yn = clamp(y / maxY, 0, 1);
    const strata = Math.sin(y * 2.4 + noise2(x * 0.14, z * 0.14, seed) * 2.2);
    const crag = ridgedNoise(x * 0.18, z * 0.18, seed + 47);
    const micro = noise2(x * 0.42, z * 0.42, seed + 93);

    // Subcorte eólico perto da base (efeito cogumelo/erosão por areia soprada)
    const waistFactor = undercut > 0 ? 1 - undercut * Math.exp(-Math.pow((yn - 0.34) * 3.8, 2)) : 1;
    const shelfMod = (1 + strata * 0.09 + (crag - 0.5) * 0.24 + micro * 0.08) * waistFactor;
    x *= shelfMod;
    z *= shelfMod;

    if (flatTop && yn > 0.72) {
      y = maxY * (0.72 + (yn - 0.72) * 0.32);
    }
    y += micro * 0.35 * yn;

    pos.setXYZ(i, x, y, z);

    const tStrat = clamp(0.45 + strata * 0.35 + crag * 0.25, 0, 1);
    const tHeight = smoothstep(0.18, 0.92, yn);
    let r = cDark.r + (cMid.r - cDark.r) * tStrat;
    let gr = cDark.g + (cMid.g - cDark.g) * tStrat;
    let b = cDark.b + (cMid.b - cDark.b) * tStrat;
    const topBlend = tHeight * (0.45 + crag * 0.45);
    r += (cCrest.r - r) * topBlend;
    gr += (cCrest.g - gr) * topBlend;
    b += (cCrest.b - b) * topBlend;

    colors[i * 3] = r;
    colors[i * 3 + 1] = gr;
    colors[i * 3 + 2] = b;
  }

  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function mergeColoredGeos(list) {
  const positions = [];
  const normals = [];
  const colors = [];
  const _m = new THREE.Matrix4();
  const _nMat = new THREE.Matrix3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();

  for (const item of list) {
    const g = item.geo.index ? item.geo.toNonIndexed() : item.geo;
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const col = g.attributes.color;

    _e.set(item.rx || 0, item.ry || 0, item.rz || 0);
    _q.setFromEuler(_e);
    _p.set(item.x || 0, item.y || 0, item.z || 0);
    _s.set(item.sx ?? 1, item.sy ?? 1, item.sz ?? 1);
    _m.compose(_p, _q, _s);
    _nMat.getNormalMatrix(_m);

    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
      _n.fromBufferAttribute(norm, i).applyMatrix3(_nMat).normalize();
      positions.push(_v.x, _v.y, _v.z);
      normals.push(_n.x, _n.y, _n.z);
      colors.push(col.getX(i), col.getY(i), col.getZ(i));
    }
    if (g !== item.geo) g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

// Cria 4 arquétipos geológicos distintos com estratificação, subcorte eólico e cores em vértice
function buildRockArchetypes() {
  const palette = {
    darkHex: 0x260e0d,
    midHex: 0x6f2818,
    crestHex: 0xBF491F,
  };

  // Arquétipo 0: Crista Yardang alongada esculpida pelo vento + saia de pedregulhos
  const finMain = bakeRockColorsAndStrata(
    new THREE.CylinderGeometry(1.1, 3.8, 10.5, 14, 7).translate(0, 4.4, 0),
    101,
    { ...palette, stretchX: 2.35, stretchZ: 0.72, undercut: 0.22 }
  );
  const finTail = bakeRockColorsAndStrata(
    new THREE.DodecahedronGeometry(2.8, 1).translate(0, 1.4, 0),
    107,
    { ...palette, stretchX: 1.8, stretchZ: 0.9 }
  );
  const arch0 = mergeColoredGeos([
    { geo: finMain, x: 0, y: -1.4, z: 0 },
    { geo: finTail, x: -5.4, y: -1.2, z: 0.6, rz: 0.14 },
    { geo: finTail, x: 3.6, y: -1.5, z: -1.6, sx: 0.65, sy: 0.6, sz: 0.7 },
  ]);
  finMain.dispose();
  finTail.dispose();

  // Arquétipo 1: Afloramento de 3 pontas basálticas inclinadas
  const spireA = bakeRockColorsAndStrata(
    new THREE.CylinderGeometry(0.65, 2.8, 13.0, 9, 6).translate(0, 5.8, 0),
    211,
    { darkHex: 0x1e0b0b, midHex: 0x4f1e15, crestHex: 0x993818, stretchX: 1.1, stretchZ: 0.9 }
  );
  const spireB = bakeRockColorsAndStrata(
    new THREE.CylinderGeometry(0.5, 2.3, 9.2, 8, 5).translate(0, 4.2, 0),
    223,
    { darkHex: 0x1e0b0b, midHex: 0x4f1e15, crestHex: 0x993818 }
  );
  const arch1 = mergeColoredGeos([
    { geo: spireA, x: 0, y: -1.6, z: 0, rz: -0.18, rx: 0.08 },
    { geo: spireB, x: 2.9, y: -1.5, z: 1.7, rz: -0.28, ry: 0.6 },
    { geo: spireB, x: -2.4, y: -1.6, z: -1.3, sx: 0.8, sy: 0.72, rz: 0.15 },
  ]);
  spireA.dispose();
  spireB.dispose();

  // Arquétipo 2: Mesa-butte estratificada com cintura erodida e topo plano
  const butteCore = bakeRockColorsAndStrata(
    new THREE.CylinderGeometry(4.4, 5.2, 7.6, 16, 6).translate(0, 3.6, 0),
    331,
    { ...palette, crestHex: 0xd96820, stretchX: 1.35, stretchZ: 1.05, undercut: 0.34, flatTop: true }
  );
  const scree = bakeRockColorsAndStrata(
    new THREE.DodecahedronGeometry(2.2, 1).translate(0, 0.9, 0),
    349,
    palette
  );
  const arch2 = mergeColoredGeos([
    { geo: butteCore, x: 0, y: -1.4, z: 0 },
    { geo: scree, x: 4.8, y: -1.2, z: 2.4, sx: 1.1, sy: 0.7 },
    { geo: scree, x: -4.4, y: -1.3, z: -2.1, sx: 0.9, sy: 0.6 },
  ]);
  butteCore.dispose();
  scree.dispose();

  // Arquétipo 3: Arco/monólito Fremen semi-soterrado com blocos tombados
  const pillar = bakeRockColorsAndStrata(
    new THREE.BoxGeometry(3.2, 10.2, 2.2, 4, 7, 3).translate(0, 4.6, 0),
    443,
    { darkHex: 0x240d0c, midHex: 0x5c2216, crestHex: 0xc95a1e }
  );
  const slab = bakeRockColorsAndStrata(
    new THREE.BoxGeometry(4.8, 2.2, 3.2, 4, 3, 3).translate(0, 1.0, 0),
    461,
    palette
  );
  const arch3 = mergeColoredGeos([
    { geo: pillar, x: -1.2, y: -1.5, z: 0, rz: -0.14, ry: 0.2 },
    { geo: pillar, x: 2.6, y: -1.6, z: 1.4, sy: 0.68, rz: 0.26, rx: -0.1 },
    { geo: slab, x: 0.8, y: -1.0, z: -2.0, ry: -0.45, rz: 0.08 },
  ]);
  pillar.dispose();
  slab.dispose();

  return [arch0, arch1, arch2, arch3];
}

// Renderiza ~30 formações rochosas variadas em apenas 4 InstancedMesh draw calls, sem sobrepor dunas/Sietches.
export function createYardangSystem(scene, worldSeed = 0) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.05,
  });

  const geometries = buildRockArchetypes();
  const r = rand((Number(worldSeed) >>> 0) + 5519);

  // Gera cadeias/afloramentos naturais seguindo corredores eólicos (em pares/trios geológicos, não pontos soltos)
  const spotsByType = [[], [], [], []];
  const allPlaced = [];
  const TARGET_GROUPS = 14;

  for (let i = 0; i < TARGET_GROUPS * 4 && allPlaced.length < 30; i++) {
    const angle = r() * Math.PI * 2;
    const dist = 210 + Math.pow(r(), 0.78) * 1720;
    const gx = Math.cos(angle) * dist;
    const gz = Math.sin(angle) * dist;

    let tooClose = false;
    for (let j = 0; j < allPlaced.length; j++) {
      if (Math.hypot(gx - allPlaced[j].x, gz - allPlaced[j].z) < 120) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // 1 formação principal + 1 ou 2 satélites na direção do vento para formar uma linha rochosa natural
    const ridgeYaw = -0.35 + (r() - 0.5) * 0.55;
    const subCount = 1 + (r() > 0.35 ? 1 : 0) + (r() > 0.72 ? 1 : 0);
    for (let s = 0; s < subCount; s++) {
      const stepDist = s === 0 ? 0 : 22 + s * 18 + r() * 14;
      const sx = gx + Math.cos(ridgeYaw) * stepDist + (r() - 0.5) * 10;
      const sz = gz + Math.sin(ridgeYaw) * stepDist + (r() - 0.5) * 10;
      const type = (i + s + Math.floor(r() * 4)) % 4;
      const scale = s === 0 ? 0.95 + r() * 0.75 : 0.58 + r() * 0.5;
      const entry = {
        x: sx,
        z: sz,
        radius: 16 * scale,
        scaleX: scale * (0.9 + r() * 0.25),
        scaleY: scale * (0.85 + r() * 0.35),
        scaleZ: scale * (0.9 + r() * 0.25),
        rotY: ridgeYaw + (r() - 0.5) * 0.65,
        tiltX: (r() - 0.5) * 0.14,
        tiltZ: (r() - 0.5) * 0.14,
      };
      allPlaced.push(entry);
      spotsByType[type].push(entry);
    }
  }

  const instancedMeshes = geometries.map((geo, idx) => {
    const cap = Math.max(1, spotsByType[idx].length);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });

  const _mat4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();

  function sync(songs = [], mesas = [], worldTerrainHeight, introDune = null) {
    for (let t = 0; t < 4; t++) {
      const list = spotsByType[t];
      const mesh = instancedMeshes[t];
      let visibleCount = 0;

      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        let blocked = false;

        for (let sIdx = 0; sIdx < songs.length; sIdx++) {
          const s = songs[sIdx];
          const songPad = Math.max(s.R || 70, 70) * 4.2 + 34 + c.radius;
          if (Math.hypot(c.x - s.x, c.z - s.z) < songPad) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          for (let mIdx = 0; mIdx < mesas.length; mIdx++) {
            const m = mesas[mIdx];
            if (Math.hypot(c.x - m.x, c.z - m.z) < m.limit + 64 + c.radius) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked && introDune) {
          if (Math.hypot(c.x - introDune.x, c.z - introDune.z) < 220) {
            blocked = true;
          }
        }

        if (!blocked) {
          const y = worldTerrainHeight ? worldTerrainHeight(c.x, c.z) - 0.35 : 0;
          _pos.set(c.x, y, c.z);
          _euler.set(c.tiltX, c.rotY, c.tiltZ);
          _quat.setFromEuler(_euler);
          _scl.set(c.scaleX, c.scaleY, c.scaleZ);
          _mat4.compose(_pos, _quat, _scl);
          mesh.setMatrixAt(visibleCount++, _mat4);
        }
      }

      mesh.count = visibleCount;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    instancedMeshes.forEach((m) => scene.remove(m));
    geometries.forEach((g) => g.dispose());
    mat.dispose();
  }

  return { sync, dispose };
}
