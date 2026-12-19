import * as THREE from 'three';
import { DUNE_TYPES, FIELD_BUCKET, GRID_MAX, GRID_MIN, SHADOW_SPAN, TILE_COARSE, TILE_HI, TILE_MID } from './constants.js';
import { makeDuneField } from './dunes.js';
import { computeRockyMesas } from './mesas.js';
import { clamp, groundHeight, noise2, rand, ridgedNoise, smoothstep } from './noise.js';

// Paleta obrigatória de Arrakis: #F2A81D, #F28E13, #F27B13, #BF491F, #591616.
const groundShade = new THREE.Color(0x591616);
const groundBase = new THREE.Color(0xBF491F);
const groundSun = new THREE.Color(0xF27B13);
const groundOrange = new THREE.Color(0xF28E13);
const groundGold = new THREE.Color(0xF2A81D);

export function terrainColorInto(x, z, lift, arr, off) {
  const broad = noise2(x * 0.0024, z * 0.0024, 42) * 0.5 + 0.5;
  const fine = noise2(x * 0.009, z * 0.009, 54) * 0.5 + 0.5;
  const tBase = 0.54 + broad * 0.2;
  let r = groundShade.r + (groundBase.r - groundShade.r) * tBase;
  let g = groundShade.g + (groundBase.g - groundShade.g) * tBase;
  let b = groundShade.b + (groundBase.b - groundShade.b) * tBase;
  const tSun = 0.16 + Math.pow(fine, 1.7) * 0.14;
  r += (groundSun.r - r) * tSun;
  g += (groundSun.g - g) * tSun;
  b += (groundSun.b - b) * tSun;
  if (lift > 2.0) {
    const crestTint = smoothstep(2.0, 32.0, lift);
    const tOrg = crestTint * 0.24;
    r += (groundOrange.r - r) * tOrg;
    g += (groundOrange.g - g) * tOrg;
    b += (groundOrange.b - b) * tOrg;
    const tGld = crestTint * Math.pow(fine, 2.4) * 0.14;
    r += (groundGold.r - r) * tGld;
    g += (groundGold.g - g) * tGld;
    b += (groundGold.b - b) * tGld;
  }
  arr[off] = r;
  arr[off + 1] = g;
  arr[off + 2] = b;
}

const bucketKey = (ix, iz) => (ix + 2048) * 4096 + (iz + 2048);

function boundsForField(field, cx, cz) {
  const m = field.meta;
  const corners = [
    [m.uMin, -m.vHalf],
    [m.uMin, m.vHalf],
    [m.uMax, -m.vHalf],
    [m.uMax, m.vHalf],
  ];
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const [u, v] of corners) {
    const x = cx + u * m.ca - v * m.sa;
    const z = cz + u * m.sa + v * m.ca;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX: minX - 36, maxX: maxX + 36, minZ: minZ - 36, maxZ: maxZ + 36 };
}

function insertIntoBuckets(map, entry) {
  const b = entry.bounds;
  const ix0 = Math.floor(b.minX / FIELD_BUCKET);
  const ix1 = Math.floor(b.maxX / FIELD_BUCKET);
  const iz0 = Math.floor(b.minZ / FIELD_BUCKET);
  const iz1 = Math.floor(b.maxZ / FIELD_BUCKET);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const key = bucketKey(ix, iz);
      let list = map.get(key);
      if (!list) map.set(key, (list = []));
      list.push(entry);
    }
  }
}

function createMountainMassif(seed, centerAngle, radius, length, depth, maxHeight, distantFields) {
  const random = rand(seed);
  const centerX = Math.cos(centerAngle) * radius;
  const centerZ = Math.sin(centerAngle) * radius;
  const axisAngle = centerAngle + Math.PI * 0.5 + (random() - 0.5) * 0.65;
  const ca = Math.cos(axisAngle);
  const sa = Math.sin(axisAngle);
  const skew = (random() - 0.5) * 0.45;
  const uMin = -length * 0.54,
    uMax = length * 0.54,
    vHalf = depth * 0.54;

  const field = (x, z) => {
    const u = x * ca + z * sa;
    const v = -x * sa + z * ca;
    const warpU = u + noise2(u * 0.00065, v * 0.00065, seed + 11) * length * 0.14;
    const warpV = v + noise2(u * 0.00065, v * 0.00065, seed + 29) * depth * 0.24 + skew * u * 0.28;
    const t = (warpU + length * 0.5) / length;
    const q = warpV / (depth * 0.5);
    const aq = Math.abs(q);
    if (t <= 0.02 || t >= 0.98 || aq >= 0.98) return groundHeight(centerX + x, centerZ + z);

    const endFade = smoothstep(0.02, 0.26, t) * (1 - smoothstep(0.74, 0.98, t));
    const apronFade = Math.pow(1 - smoothstep(0.08, 0.97, aq), 1.85);
    const envelope = endFade * apronFade;
    if (envelope <= 0.0005) return groundHeight(centerX + x, centerZ + z);

    const r1 = ridgedNoise(warpU * 0.00115, warpV * 0.00115, seed + 41);
    const r2 = ridgedNoise(warpU * 0.00255, warpV * 0.00255, seed + 73);
    const r3 = ridgedNoise(warpU * 0.0056, warpV * 0.0056, seed + 109);
    const broadMod = 0.55 + 0.45 * (noise2(warpU * 0.0008, warpV * 0.0008, seed + 131) * 0.5 + 0.5);
    const ridgeSignal = r1 * 0.56 + r2 * 0.3 + r3 * 0.14;

    const spineCore = Math.pow(Math.max(0, 1 - aq * 1.12), 1.25);
    const spurMask = smoothstep(0.25, 0.85, r1) * Math.pow(Math.max(0, 1 - aq), 1.15);
    const macroBody = Math.max(spineCore * (0.38 + 0.62 * ridgeSignal), spurMask * 0.78);

    let h = maxHeight * envelope * macroBody * broadMod;
    const strata = Math.sin(h * 0.062 + r2 * 2.8) * 0.045 * smoothstep(maxHeight * 0.18, maxHeight * 0.65, h);
    h = h * (1 + strata);
    return groundHeight(centerX + x, centerZ + z) + Math.max(0, h);
  };
  field.meta = { ca, sa, uMin, uMax, vHalf };
  distantFields.push({ x: centerX, z: centerZ, field, isMountain: true, limit: Math.hypot(length * 0.54, depth * 0.54) });
}

export function createTerrainSystem(scene, desertMaterial, worldSeed = 0) {
  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);
  const terrainChunks = new Map();

  // Extensão externa infinita
  const outerGeo = new THREE.RingGeometry(10020, 29500, 128, 8);
  outerGeo.rotateX(-Math.PI / 2);
  const op = outerGeo.attributes.position;
  const oc = new Float32Array(op.count * 3);
  const od = new Float32Array(op.count * 4);
  for (let i = 0; i < op.count; i++) {
    const x = op.getX(i);
    const z = op.getZ(i);
    const y = groundHeight(x, z);
    op.setY(i, y);
    terrainColorInto(x, z, 0, oc, i * 3);
  }
  outerGeo.setAttribute('color', new THREE.BufferAttribute(oc, 3));
  outerGeo.setAttribute('aTerrainData', new THREE.BufferAttribute(od, 4));
  outerGeo.computeVertexNormals();
  const outerMesh = new THREE.Mesh(outerGeo, desertMaterial);
  outerMesh.receiveShadow = true;
  outerMesh.frustumCulled = false;
  scene.add(outerMesh);

  const decorFields = [];
  const mountainFields = [];
  const mountainBuckets = new Map();
  const envBuckets = new Map();
  const songBuckets = new Map();
  const songEntries = [];
  let rockyMesas = [];
  let prevMesaBoxes = [];
  let introDune = null;
  let staticIndexed = false;

  // Dunas distantes espalhadas por toda a planície vasta (r = 950..5200)
  {
    const decorBaseSeed = worldSeed && Number(worldSeed) > 0 ? (Number(worldSeed) >>> 0) + 404 : 404;
    const r = rand(decorBaseSeed);
    for (let i = 0; i < 54; i++) {
      const R = 74 + r() * 125;
      const H = 8 + r() * 15;
      const angle = r() * Math.PI * 2;
      const dist = 960 + Math.pow(r(), 0.85) * 4200;
      const wx = Math.cos(angle) * dist;
      const wz = Math.sin(angle) * dist;
      const type = DUNE_TYPES[i % DUNE_TYPES.length];
      const field = makeDuneField(300 + i + (decorBaseSeed % 10000), R, H, 0.22 + r() * 0.35, wx, wz, type, 0);
      decorFields.push({ x: wx, z: wz, field, limit: R * 4.45, H });
    }
  }

  // Cordilheiras distantes (estilo Shield Wall)
  {
    const random = rand(82519);
    const ranges = [
      { angle: -2.35, radius: 5650, length: 4200, depth: 2150, height: 640 },
      { angle: -1.52, radius: 6850, length: 4800, depth: 2450, height: 760 },
      { angle: -0.78, radius: 5900, length: 3600, depth: 1950, height: 540 },
      { angle: 0.12, radius: 7450, length: 4600, depth: 2300, height: 690 },
      { angle: 0.95, radius: 5400, length: 3300, depth: 1800, height: 490 },
      { angle: 1.82, radius: 6950, length: 4500, depth: 2400, height: 720 },
      { angle: 2.68, radius: 6150, length: 3900, depth: 2050, height: 580 },
      { angle: -2.95, radius: 8450, length: 5200, depth: 2600, height: 810 },
      { angle: -0.25, radius: 8900, length: 5000, depth: 2500, height: 740 },
      { angle: 2.15, radius: 8600, length: 4800, depth: 2400, height: 710 },
    ];
    let seed = 1200;
    for (const rg of ranges) {
      createMountainMassif(seed++, rg.angle + (random() - 0.5) * 0.08, rg.radius, rg.length, rg.depth, rg.height, mountainFields);
    }
  }

  function rebuildFieldIndex(songs) {
    if (!staticIndexed) {
      staticIndexed = true;
      for (const mt of mountainFields) {
        insertIntoBuckets(mountainBuckets, {
          field: mt.field,
          x: mt.x,
          z: mt.z,
          owner: mt,
          bounds: boundsForField(mt.field, mt.x, mt.z),
        });
      }
    }

    // Reposiciona mesas rochosas dinamicamente fora do raio das músicas e das cordilheiras.
    const nextMesas = computeRockyMesas(songs, mountainFields, rockyMesas, worldSeed);
    const mesasChanged =
      nextMesas.length !== rockyMesas.length ||
      nextMesas.some((m, idx) => !rockyMesas[idx] || m.x !== rockyMesas[idx].x || m.z !== rockyMesas[idx].z);
    if (mesasChanged) {
      prevMesaBoxes = rockyMesas.map((m) => boundsForField(m.field, m.x, m.z));
      rockyMesas = nextMesas;
    }

    // Filtra dunas decorativas distantes para nunca invadirem músicas ou mesas rochosas.
    envBuckets.clear();
    introDune = null;
    let bestIntroH = -1;
    for (const m of rockyMesas) {
      const bounds = boundsForField(m.field, m.x, m.z);
      m.bounds = bounds;
      insertIntoBuckets(envBuckets, {
        field: m.field,
        x: m.x,
        z: m.z,
        owner: m,
        bounds,
      });
    }
    for (const d of decorFields) {
      let blocked = false;
      for (let i = 0; i < songs.length; i++) {
        const s = songs[i];
        if (Math.hypot(d.x - s.x, d.z - s.z) < d.limit + (s.R || 70) * 4.1 + 40) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (let i = 0; i < rockyMesas.length; i++) {
          const m = rockyMesas[i];
          if (Math.hypot(d.x - m.x, d.z - m.z) < d.limit + m.limit + 40) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        if (Math.hypot(d.x, d.z) < 2000 && d.H > bestIntroH) {
          bestIntroH = d.H;
          introDune = d;
        }
        insertIntoBuckets(envBuckets, {
          field: d.field,
          x: d.x,
          z: d.z,
          owner: d,
          bounds: boundsForField(d.field, d.x, d.z),
        });
      }
    }

    songBuckets.clear();
    songEntries.length = 0;
    for (const s of songs) {
      if (s.heightField) {
        const entry = {
          field: s.heightField,
          x: s.x,
          z: s.z,
          owner: s,
          bounds: boundsForField(s.heightField, s.x, s.z),
        };
        s.bounds = entry.bounds;
        songEntries.push(entry);
        insertIntoBuckets(songBuckets, entry);
      }
    }

    return mesasChanged;
  }

  const _terrainInfo = { y: 0, lift: 0, disturb: 0, rock: 0, spice: 0 };

  function sampleTerrainInfo(x, z, out = _terrainInfo) {
    const base = groundHeight(x, z);
    const key = bucketKey(Math.floor(x / FIELD_BUCKET), Math.floor(z / FIELD_BUCKET));
    let lift = 0,
      disturb = 0,
      rock = 0,
      spice = 0;

    const sList = songBuckets.get(key);
    if (sList) {
      for (let i = 0; i < sList.length; i++) {
        const entry = sList[i];
        const b = entry.bounds;
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        const candidate = entry.field(x - entry.x, z - entry.z) - base;
        if (candidate > lift) {
          lift = candidate;
          const owner = entry.owner;
          disturb = (owner.forgotten || 0) * smoothstep(1.5, 11.5, candidate);
          rock = 0;
          if (owner.mastered && candidate > 1.6) {
            const w1 = noise2(x * 0.018, z * 0.018, owner.seed + 19);
            const w2 = noise2(x * 0.042 + w1 * 1.45, z * 0.042 - w1 * 1.2, owner.seed + 53);
            const vein = 1 - Math.abs(w2);
            const pool = smoothstep(-0.15, 0.65, w1);
            spice = clamp(Math.pow(Math.max(0, vein), 1.55) * 0.85 + pool * 0.48, 0, 1) * smoothstep(1.8, 10.5, candidate);
          } else {
            spice = 0;
          }
        }
      }
    }

    const evalEnvList = (list) => {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const b = entry.bounds;
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        const candidate = entry.field(x - entry.x, z - entry.z) - base;
        if (candidate > lift) {
          lift = candidate;
          disturb = 0;
          spice = 0;
          if (entry.owner.isMountain) rock = smoothstep(35, 130, candidate);
          else if (entry.owner.isMesa) rock = smoothstep(5, 16, candidate);
          else rock = 0;
        }
      }
    };
    evalEnvList(envBuckets.get(key));
    evalEnvList(mountainBuckets.get(key));

    const clift = lift > 0 ? lift : 0;
    out.y = base + clift;
    out.lift = clift;
    out.disturb = disturb;
    out.rock = rock;
    out.spice = spice;
    return out;
  }

  function worldTerrainHeight(x, z) {
    return sampleTerrainInfo(x, z, _terrainInfo).y;
  }

  let shadowCullingDirty = true;
  let _lastShadowX = 1e9;
  let _lastShadowZ = 1e9;

  function buildChunk(x0, z0, size, segs) {
    const cols = segs + 1;
    const haloCols = segs + 3;
    const step = size / segs;
    const skirtDrop = 16;
    const haloY = new Float32Array(haloCols * haloCols);
    const gridCount = cols * cols;
    const skirtCount = cols * 4;
    const totalVerts = gridCount + skirtCount;
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const col = new Float32Array(totalVerts * 3);
    const tdata = new Float32Array(totalVerts * 4);
    const liftGrid = new Float32Array(gridCount);
    const disturbGrid = new Float32Array(gridCount);
    const rockGrid = new Float32Array(gridCount);
    const spiceGrid = new Float32Array(gridCount);

    for (let j = -1; j <= segs + 1; j++) {
      const wz = z0 + j * step;
      for (let i = -1; i <= segs + 1; i++) {
        const wx = x0 + i * step;
        sampleTerrainInfo(wx, wz, _terrainInfo);
        haloY[(j + 1) * haloCols + (i + 1)] = _terrainInfo.y;
        if (i >= 0 && i <= segs && j >= 0 && j <= segs) {
          const idx = j * cols + i;
          liftGrid[idx] = _terrainInfo.lift;
          disturbGrid[idx] = _terrainInfo.disturb;
          rockGrid[idx] = _terrainInfo.rock;
          spiceGrid[idx] = _terrainInfo.spice;
        }
      }
    }

    for (let j = 0; j < cols; j++) {
      const wz = z0 + j * step;
      for (let i = 0; i < cols; i++) {
        const wx = x0 + i * step;
        const idx = j * cols + i;
        const hIdx = (j + 1) * haloCols + (i + 1);
        const y = haloY[hIdx];
        const lift = liftGrid[idx];
        const disturb = disturbGrid[idx];
        const rock = rockGrid[idx];
        const spice = spiceGrid[idx];
        pos[idx * 3] = wx;
        pos[idx * 3 + 1] = y;
        pos[idx * 3 + 2] = wz;
        const nx = haloY[hIdx - 1] - haloY[hIdx + 1];
        const ny = step * 2;
        const nz = haloY[hIdx - haloCols] - haloY[hIdx + haloCols];
        const len = Math.hypot(nx, ny, nz) || 1;
        norm[idx * 3] = nx / len;
        norm[idx * 3 + 1] = ny / len;
        norm[idx * 3 + 2] = nz / len;
        terrainColorInto(wx, wz, lift * (1 - rock), col, idx * 3);
        tdata[idx * 4] = lift;
        tdata[idx * 4 + 1] = disturb;
        tdata[idx * 4 + 2] = rock;
        tdata[idx * 4 + 3] = spice;
      }
    }

    const indices = new Uint32Array(segs * segs * 6 + segs * 4 * 6);
    let ptr = 0;
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    let sOff = gridCount;
    const addSkirt = (edgeIndices, flip) => {
      for (let k = 0; k < cols; k++) {
        const src = edgeIndices[k];
        const dst = sOff + k;
        pos[dst * 3] = pos[src * 3];
        pos[dst * 3 + 1] = pos[src * 3 + 1] - skirtDrop;
        pos[dst * 3 + 2] = pos[src * 3 + 2];
        norm[dst * 3] = 0;
        norm[dst * 3 + 1] = -1;
        norm[dst * 3 + 2] = 0;
        col[dst * 3] = col[src * 3];
        col[dst * 3 + 1] = col[src * 3 + 1];
        col[dst * 3 + 2] = col[src * 3 + 2];
        tdata[dst * 4] = tdata[src * 4];
        tdata[dst * 4 + 1] = tdata[src * 4 + 1];
        tdata[dst * 4 + 2] = tdata[src * 4 + 2];
        tdata[dst * 4 + 3] = tdata[src * 4 + 3];
      }
      for (let k = 0; k < segs; k++) {
        const t0 = edgeIndices[k];
        const t1 = edgeIndices[k + 1];
        const b0 = sOff + k;
        const b1 = sOff + k + 1;
        if (flip) {
          indices[ptr++] = t0;
          indices[ptr++] = t1;
          indices[ptr++] = b0;
          indices[ptr++] = t1;
          indices[ptr++] = b1;
          indices[ptr++] = b0;
        } else {
          indices[ptr++] = t0;
          indices[ptr++] = b0;
          indices[ptr++] = t1;
          indices[ptr++] = t1;
          indices[ptr++] = b0;
          indices[ptr++] = b1;
        }
      }
      sOff += cols;
    };

    const topEdge = [],
      botEdge = [],
      leftEdge = [],
      rightEdge = [];
    for (let k = 0; k < cols; k++) {
      topEdge.push(k);
      botEdge.push(segs * cols + k);
      leftEdge.push(k * cols);
      rightEdge.push(k * cols + segs);
    }
    addSkirt(topEdge, true);
    addSkirt(botEdge, false);
    addSkirt(leftEdge, false);
    addSkirt(rightEdge, true);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aTerrainData', new THREE.BufferAttribute(tdata, 4));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    geo.boundingSphere.radius += 48;
    const mesh = new THREE.Mesh(geo, desertMaterial);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return { mesh, geo, x0, z0, size, segs, cols, haloCols, step, skirtDrop, haloY, gridCount };
  }

  function updateChunkRegion(chunk, bounds) {
    const { geo, x0, z0, segs, cols, haloCols, step, skirtDrop, haloY, gridCount } = chunk;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const colAttr = geo.attributes.color;
    const tdataAttr = geo.attributes.aTerrainData;
    const pos = posAttr.array;
    const norm = normAttr.array;
    const col = colAttr.array;
    const tdata = tdataAttr.array;
    const pad = step * 2;
    const i0 = clamp(Math.floor((bounds.minX - pad - x0) / step), 0, segs);
    const i1 = clamp(Math.ceil((bounds.maxX + pad - x0) / step), 0, segs);
    const j0 = clamp(Math.floor((bounds.minZ - pad - z0) / step), 0, segs);
    const j1 = clamp(Math.ceil((bounds.maxZ + pad - z0) / step), 0, segs);
    if (i0 > i1 || j0 > j1) return;

    const hi0 = i0 - 1,
      hi1 = i1 + 1,
      hj0 = j0 - 1,
      hj1 = j1 + 1;
    for (let j = hj0; j <= hj1; j++) {
      const wz = z0 + j * step;
      for (let i = hi0; i <= hi1; i++) {
        const wx = x0 + i * step;
        sampleTerrainInfo(wx, wz, _terrainInfo);
        haloY[(j + 1) * haloCols + (i + 1)] = _terrainInfo.y;
        if (i >= i0 && i <= i1 && j >= j0 && j <= j1) {
          const idx = j * cols + i;
          pos[idx * 3 + 1] = _terrainInfo.y;
          terrainColorInto(wx, wz, _terrainInfo.lift * (1 - _terrainInfo.rock), col, idx * 3);
          tdata[idx * 4] = _terrainInfo.lift;
          tdata[idx * 4 + 1] = _terrainInfo.disturb;
          tdata[idx * 4 + 2] = _terrainInfo.rock;
          tdata[idx * 4 + 3] = _terrainInfo.spice;
        }
      }
    }
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const idx = j * cols + i;
        const hIdx = (j + 1) * haloCols + (i + 1);
        const nx = haloY[hIdx - 1] - haloY[hIdx + 1];
        const ny = step * 2;
        const nz = haloY[hIdx - haloCols] - haloY[hIdx + haloCols];
        const len = Math.hypot(nx, ny, nz) || 1;
        norm[idx * 3] = nx / len;
        norm[idx * 3 + 1] = ny / len;
        norm[idx * 3 + 2] = nz / len;
      }
    }

    const syncSkirtRow = (skirtOffset, srcStart, srcStep, k0, k1) => {
      for (let k = k0; k <= k1; k++) {
        const src = srcStart + k * srcStep;
        const dst = skirtOffset + k;
        pos[dst * 3 + 1] = pos[src * 3 + 1] - skirtDrop;
        col[dst * 3] = col[src * 3];
        col[dst * 3 + 1] = col[src * 3 + 1];
        col[dst * 3 + 2] = col[src * 3 + 2];
        tdata[dst * 4] = tdata[src * 4];
        tdata[dst * 4 + 1] = tdata[src * 4 + 1];
        tdata[dst * 4 + 2] = tdata[src * 4 + 2];
        tdata[dst * 4 + 3] = tdata[src * 4 + 3];
      }
    };
    if (j0 === 0) syncSkirtRow(gridCount, 0, 1, i0, i1);
    if (j1 === segs) syncSkirtRow(gridCount + cols, segs * cols, 1, i0, i1);
    if (i0 === 0) syncSkirtRow(gridCount + cols * 2, 0, cols, j0, j1);
    if (i1 === segs) syncSkirtRow(gridCount + cols * 3, segs, cols, j0, j1);

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    tdataAttr.needsUpdate = true;
  }

  function desiredChunkSpecs(songs) {
    const specs = new Map();
    const featureBoxes = [
      ...songs.map((s) => ({ minX: s.x - 390, maxX: s.x + 390, minZ: s.z - 390, maxZ: s.z + 390 })),
      ...rockyMesas.map((m) => ({
        minX: m.x - m.limit - 40,
        maxX: m.x + m.limit + 40,
        minZ: m.z - m.limit - 40,
        maxZ: m.z + m.limit + 40,
      })),
      ...(introDune
        ? [{ minX: introDune.x - 140, maxX: introDune.x + 140, minZ: introDune.z - 140, maxZ: introDune.z + 140 }]
        : []),
    ];
    const overlapsFeature = (minX, maxX, minZ, maxZ, pad = 32) =>
      featureBoxes.some((b) => b.maxX + pad >= minX && b.minX - pad <= maxX && b.maxZ + pad >= minZ && b.minZ - pad <= maxZ);

    for (let cx = GRID_MIN; cx < GRID_MAX; cx += TILE_COARSE) {
      for (let cz = GRID_MIN; cz < GRID_MAX; cz += TILE_COARSE) {
        const isInnerCore = cx >= -TILE_COARSE && cx < TILE_COARSE && cz >= -TILE_COARSE && cz < TILE_COARSE;
        const coarseHasFeature = overlapsFeature(cx, cx + TILE_COARSE, cz, cz + TILE_COARSE, 64);
        if (!isInnerCore && !coarseHasFeature) {
          specs.set(`C:${cx}:${cz}`, { key: `C:${cx}:${cz}`, x: cx, z: cz, size: TILE_COARSE, segs: 64 });
          continue;
        }
        for (let mx = cx; mx < cx + TILE_COARSE; mx += TILE_MID) {
          for (let mz = cz; mz < cz + TILE_COARSE; mz += TILE_MID) {
            const midHasFeature = overlapsFeature(mx, mx + TILE_MID, mz, mz + TILE_MID, 48);
            if (!midHasFeature) {
              specs.set(`M:${mx}:${mz}`, { key: `M:${mx}:${mz}`, x: mx, z: mz, size: TILE_MID, segs: 52 });
              continue;
            }
            for (let hx = mx; hx < mx + TILE_MID; hx += TILE_HI) {
              for (let hz = mz; hz < mz + TILE_MID; hz += TILE_HI) {
                const hiHasFeature = overlapsFeature(hx, hx + TILE_HI, hz, hz + TILE_HI, 32);
                specs.set(`H:${hx}:${hz}`, { key: `H:${hx}:${hz}`, x: hx, z: hz, size: TILE_HI, segs: hiHasFeature ? 96 : 44 });
              }
            }
          }
        }
      }
    }
    return specs;
  }

  function refreshGround(songs, changedSong = null, prevBounds = null) {
    const specs = desiredChunkSpecs(songs);
    const dirtyBoxes = [];
    if (changedSong && changedSong.bounds) {
      const nb = changedSong.bounds;
      dirtyBoxes.push(
        prevBounds
          ? {
              minX: Math.min(prevBounds.minX, nb.minX),
              maxX: Math.max(prevBounds.maxX, nb.maxX),
              minZ: Math.min(prevBounds.minZ, nb.minZ),
              maxZ: Math.max(prevBounds.maxZ, nb.maxZ),
            }
          : nb
      );
    }
    if (prevMesaBoxes.length) {
      dirtyBoxes.push(...prevMesaBoxes);
      for (const m of rockyMesas) if (m.bounds) dirtyBoxes.push(m.bounds);
      prevMesaBoxes = [];
    }

    for (const [key, chunk] of terrainChunks.entries()) {
      const next = specs.get(key);
      if (!next || next.segs !== chunk.segs) {
        terrainGroup.remove(chunk.mesh);
        chunk.geo.dispose();
        terrainChunks.delete(key);
      }
    }
    for (const [key, spec] of specs.entries()) {
      const existing = terrainChunks.get(key);
      if (!existing) {
        const chunk = buildChunk(spec.x, spec.z, spec.size, spec.segs);
        terrainGroup.add(chunk.mesh);
        terrainChunks.set(key, chunk);
      } else if (dirtyBoxes.length) {
        for (let bi = 0; bi < dirtyBoxes.length; bi++) {
          const b = dirtyBoxes[bi];
          if (spec.x <= b.maxX + 12 && spec.x + spec.size >= b.minX - 12 && spec.z <= b.maxZ + 12 && spec.z + spec.size >= b.minZ - 12) {
            updateChunkRegion(existing, b);
          }
        }
      }
    }
    shadowCullingDirty = true;
  }

  function updateShadowCulling(sunTargetX, sunTargetZ, shadowSpan = SHADOW_SPAN) {
    if (shadowCullingDirty || Math.abs(sunTargetX - _lastShadowX) > 24 || Math.abs(sunTargetZ - _lastShadowZ) > 24) {
      _lastShadowX = sunTargetX;
      _lastShadowZ = sunTargetZ;
      shadowCullingDirty = false;
      const sPad = shadowSpan + 180;
      for (const ch of terrainChunks.values()) {
        ch.mesh.castShadow =
          ch.x0 + ch.size >= _lastShadowX - sPad &&
          ch.x0 <= _lastShadowX + sPad &&
          ch.z0 + ch.size >= _lastShadowZ - sPad &&
          ch.z0 <= _lastShadowZ + sPad;
      }
    }
  }

  function dispose() {
    for (const chunk of terrainChunks.values()) {
      terrainGroup.remove(chunk.mesh);
      chunk.geo.dispose();
    }
    terrainChunks.clear();
    scene.remove(terrainGroup);
    scene.remove(outerMesh);
    outerGeo.dispose();
    mountainBuckets.clear();
    envBuckets.clear();
    songBuckets.clear();
    songEntries.length = 0;
    rockyMesas = [];
  }

  function isPointNearMesa(x, z, pad = 45) {
    for (let i = 0; i < rockyMesas.length; i++) {
      const m = rockyMesas[i];
      if (Math.hypot(x - m.x, z - m.z) < m.limit + pad) return true;
    }
    return false;
  }

  function getChunkMeshAt(wx, wz) {
    for (const ch of terrainChunks.values()) {
      if (wx >= ch.x0 && wx <= ch.x0 + ch.size && wz >= ch.z0 && wz <= ch.z0 + ch.size) {
        return ch.mesh;
      }
    }
    return outerMesh;
  }

  return {
    terrainGroup,
    isStaticIndexed: () => staticIndexed,
    getMesas: () => rockyMesas,
    getIntroDune: () => introDune,
    getDecorDunes: () => decorFields,
    getChunkMeshAt,
    isPointNearMesa,
    rebuildFieldIndex,
    sampleTerrainInfo,
    worldTerrainHeight,
    refreshGround,
    updateShadowCulling,
    dispose,
  };
}
