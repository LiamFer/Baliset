import * as THREE from 'three';
import { clamp, hash, mix, noise2, rand } from './noise.js';
import { markShared } from './outposts.js';

export function createRouteAssets() {
  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0x3A1914, roughness: 0.92, metalness: 0.06 });
  const stoneCapMat = new THREE.MeshStandardMaterial({ color: 0x5B281B, roughness: 0.88, metalness: 0.08 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x8F3519, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xF2A81D,
    emissive: 0xF28E13,
    emissiveIntensity: 0.75,
    roughness: 0.28,
  });

  // Trilha sutil compactada na areia (material com bordas suavizadas por ruído e sincronia com a névoa/luz).
  const trailMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uColorDark: { value: new THREE.Color(0x521B11) },
      uColorWarm: { value: new THREE.Color(0x8F3416) },
      uNightFactor: { value: 0 },
    },
    vertexShader: `
varying vec2 vUv;
varying vec3 vWorldPos;
void main(){
 vUv=uv;
 vec4 wp=modelMatrix*vec4(position,1.0);
 vWorldPos=wp.xyz;
 gl_Position=projectionMatrix*viewMatrix*wp;
}`,
    fragmentShader: `
uniform vec3 uColorDark;
uniform vec3 uColorWarm;
uniform float uNightFactor;
varying vec2 vUv;
varying vec3 vWorldPos;
float rHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float rNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(rHash(i),rHash(i+vec2(1.0,0.0)),u.x),mix(rHash(i+vec2(0.0,1.0)),rHash(i+vec2(1.0,1.0)),u.x),u.y);
}
void main(){
 float edge=abs(vUv.x*2.0-1.0);
 float n=rNoise(vWorldPos.xz*0.18);
 float trackL=exp(-pow((edge-0.38)/0.22,2.0));
 float trackR=exp(-pow((edge+0.0)/0.95,2.0));
 float endFade=smoothstep(0.0,0.04,vUv.y)*(1.0-smoothstep(0.96,1.0,vUv.y));
 float mask=(trackL*0.55+trackR*0.35)*(0.55+0.45*n)*(1.0-smoothstep(0.45,0.98,edge+n*0.16))*endFade;
 if(mask<0.02)discard;
 vec3 col=mix(uColorDark,uColorWarm,0.35+0.4*n);
 col*=mix(1.0,0.62,uNightFactor);
 gl_FragColor=vec4(col,mask*mix(0.62,0.44,uNightFactor));
}`,
  });

  // Pedras empilhadas do cairn Fremen (sem geometrias cartunescas).
  const slabLowGeo = new THREE.DodecahedronGeometry(0.68, 0);
  slabLowGeo.scale(1.25, 0.58, 1.05);
  const slabMidGeo = new THREE.DodecahedronGeometry(0.5, 0);
  slabMidGeo.scale(1.12, 0.62, 0.95);
  const slabTopGeo = new THREE.DodecahedronGeometry(0.32, 0);
  slabTopGeo.scale(0.95, 0.78, 0.9);
  const beaconGeo = new THREE.OctahedronGeometry(0.15, 0);
  const stakeGeo = new THREE.CylinderGeometry(0.028, 0.036, 1.35, 5);
  const pennantGeo = new THREE.PlaneGeometry(0.42, 0.18);

  return {
    stoneBaseMat,
    stoneCapMat,
    clothMat,
    beaconMat,
    trailMat,
    slabLowGeo,
    slabMidGeo,
    slabTopGeo,
    beaconGeo,
    stakeGeo,
    pennantGeo,
    dispose() {
      [stoneBaseMat, stoneCapMat, clothMat, beaconMat, trailMat].forEach((m) => m.dispose());
      [slabLowGeo, slabMidGeo, slabTopGeo, beaconGeo, stakeGeo, pennantGeo].forEach((g) => g.dispose());
    },
  };
}

function getOutpostWorldPos(s) {
  if (!s.heightField) return { x: s.x, z: s.z };
  const [ox, oz] = s.heightField.outpostSpot();
  return { x: s.x + ox, z: s.z + oz };
}

// Gera uma polilinha sinuosa procedural entre dois territórios contornando dunas, cristas e mesas rochosas.
function routeBetween(songA, songB, allSongs, mesas, sampleTerrainInfo) {
  const start = getOutpostWorldPos(songA);
  const end = getOutpostWorldPos(songB);
  const directDist = Math.hypot(end.x - start.x, end.z - start.z) || 1;
  const steps = Math.max(12, Math.ceil(directDist / 30));

  const perpX = -(end.z - start.z) / directDist;
  const perpZ = (end.x - start.x) / directDist;
  const pairKey = songA.id < songB.id ? `${songA.id}:${songB.id}` : `${songB.id}:${songA.id}`;
  const routeSeed = hash(pairKey);
  const rr = rand(routeSeed);
  const swayAmp = clamp(directDist * (0.11 + rr() * 0.08), 38, 135) * (rr() < 0.5 ? 1 : -1);
  const waveCycles = rr() < 0.62 ? 2.0 : 1.25;
  const waveSkew = (rr() - 0.5) * 0.5;

  const rest = [];
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const env = Math.sin(t * Math.PI);
    const nLat = noise2(t * 3.4, routeSeed * 0.017, routeSeed + 19) * swayAmp * 0.34;
    const meander = env * (swayAmp * Math.sin(t * Math.PI * waveCycles + waveSkew * t) + nLat);
    const rx = mix(start.x, end.x, t) + perpX * meander;
    const rz = mix(start.z, end.z, t) + perpZ * meander;
    rest.push({ x: rx, z: rz });
    pts.push({ x: rx, z: rz });
  }

  const obstacles = [];
  for (const m of mesas) {
    obstacles.push({ x: m.x, z: m.z, r: m.limit + 42 });
  }
  for (const s of allSongs) {
    if (s === songA || s === songB) {
      // Contorna o núcleo alto da própria duna de origem/destino, mantendo passagem livre até o acampamento.
      obstacles.push({ x: s.x, z: s.z, r: (s.R || 55) * 1.15 });
    } else {
      obstacles.push({ x: s.x, z: s.z, r: (s.R || 55) * 3.1 + 30 });
    }
  }

  const tmpInfo = { y: 0, lift: 0, disturb: 0, rock: 0, spice: 0 };
  for (let iter = 0; iter < 64; iter++) {
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const prev = pts[i - 1];
      const next = pts[i + 1];

      // Tensão elástica suave + mola para o meandro natural no deserto aberto.
      p.x = mix(p.x, (prev.x + next.x) * 0.5, 0.28);
      p.z = mix(p.z, (prev.z + next.z) * 0.5, 0.28);
      p.x = mix(p.x, rest[i].x, 0.08);
      p.z = mix(p.z, rest[i].z, 0.08);

      // Repulsão de mesas rochosas e dunas no caminho.
      for (let oi = 0; oi < obstacles.length; oi++) {
        const ob = obstacles[oi];
        const dx = p.x - ob.x;
        const dz = p.z - ob.z;
        const d = Math.hypot(dx, dz) || 0.001;
        if (d < ob.r) {
          const push = (ob.r - d) * 0.58;
          p.x += (dx / d) * push;
          p.z += (dz / d) * push;
        }
      }

      // Desvia das dunas e cristas descendo o gradiente de elevação para seguir os corredores baixos.
      const distEndA = Math.hypot(p.x - start.x, p.z - start.z);
      const distEndB = Math.hypot(p.x - end.x, p.z - end.z);
      if (distEndA > 24 && distEndB > 24 && sampleTerrainInfo) {
        const centerLift = sampleTerrainInfo(p.x, p.z, tmpInfo).lift;
        if (centerLift > 1.8) {
          const lx = sampleTerrainInfo(p.x + 10, p.z, tmpInfo).lift - sampleTerrainInfo(p.x - 10, p.z, tmpInfo).lift;
          const lz = sampleTerrainInfo(p.x, p.z + 10, tmpInfo).lift - sampleTerrainInfo(p.x, p.z - 10, tmpInfo).lift;
          const gLen = Math.hypot(lx, lz);
          if (gLen > 0.04) {
            const steer = Math.min(6.5, (centerLift - 1.8) * 0.42);
            p.x -= (lx / gLen) * steer;
            p.z -= (lz / gLen) * steer;
          }
        }
      }
    }
  }

  return resamplePolyline(pts, 12);
}

function resamplePolyline(pts, spacing) {
  const cumLen = [0];
  for (let i = 1; i < pts.length; i++) {
    cumLen.push(cumLen[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1) return pts;
  const count = Math.max(4, Math.round(totalLen / spacing));
  const out = [];
  let seg = 0;
  for (let k = 0; k <= count; k++) {
    const target = (k / count) * totalLen;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) seg++;
    const segLen = cumLen[seg + 1] - cumLen[seg] || 1;
    const t = clamp((target - cumLen[seg]) / segLen, 0, 1);
    out.push({
      x: mix(pts[seg].x, pts[seg + 1].x, t),
      z: mix(pts[seg].z, pts[seg + 1].z, t),
      dist: target,
    });
  }
  return out;
}

function computeMST(masteredSongs) {
  const n = masteredSongs.length;
  if (n < 2) return [];
  const anchors = masteredSongs.map(getOutpostWorldPos);
  const visited = new Array(n).fill(false);
  visited[0] = true;
  const edges = [];

  for (let step = 0; step < n - 1; step++) {
    let bestU = -1;
    let bestV = -1;
    let bestDist = Infinity;
    for (let u = 0; u < n; u++) {
      if (!visited[u]) continue;
      for (let v = 0; v < n; v++) {
        if (visited[v]) continue;
        const d = Math.hypot(anchors[u].x - anchors[v].x, anchors[u].z - anchors[v].z);
        if (d < bestDist) {
          bestDist = d;
          bestU = u;
          bestV = v;
        }
      }
    }
    if (bestU !== -1 && bestV !== -1) {
      visited[bestV] = true;
      edges.push([masteredSongs[bestU], masteredSongs[bestV]]);
    }
  }
  return edges;
}

function buildTrailRibbonGeometry(pts, worldTerrainHeight) {
  const halfW = 2.45;
  const vertCount = pts.length * 2;
  const pos = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array((pts.length - 1) * 6);
  const totalLen = pts[pts.length - 1].dist || 1;

  for (let i = 0; i < pts.length; i++) {
    const pPrev = pts[Math.max(0, i - 1)];
    const pNext = pts[Math.min(pts.length - 1, i + 1)];
    const tx = pNext.x - pPrev.x;
    const tz = pNext.z - pPrev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = tz / tLen;
    const nz = -tx / tLen;

    const lx = pts[i].x - nx * halfW;
    const lz = pts[i].z - nz * halfW;
    const rx = pts[i].x + nx * halfW;
    const rz = pts[i].z + nz * halfW;
    const cy = worldTerrainHeight(pts[i].x, pts[i].z);
    const ly = Math.max(worldTerrainHeight(lx, lz), cy - 0.1) + 0.18;
    const ry = Math.max(worldTerrainHeight(rx, rz), cy - 0.1) + 0.18;
    const vCoord = pts[i].dist / totalLen;

    const i0 = i * 2;
    const i1 = i0 + 1;
    pos[i0 * 3] = lx;
    pos[i0 * 3 + 1] = ly;
    pos[i0 * 3 + 2] = lz;
    pos[i1 * 3] = rx;
    pos[i1 * 3 + 1] = ry;
    pos[i1 * 3 + 2] = rz;

    uvs[i0 * 2] = 0;
    uvs[i0 * 2 + 1] = vCoord;
    uvs[i1 * 2] = 1;
    uvs[i1 * 2 + 1] = vCoord;
  }

  let ptr = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[ptr++] = a;
    indices[ptr++] = c;
    indices[ptr++] = b;
    indices[ptr++] = b;
    indices[ptr++] = c;
    indices[ptr++] = d;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function createCairnMesh(assets, x, z, seed, worldTerrainHeight) {
  const r = rand(seed);
  const y = worldTerrainHeight(x, z);
  const nx = worldTerrainHeight(x - 1.5, z) - worldTerrainHeight(x + 1.5, z);
  const nz = worldTerrainHeight(x, z - 1.5) - worldTerrainHeight(x, z + 1.5);

  const g = new THREE.Group();
  g.position.set(x, y - 0.1, z);
  g.rotation.set(clamp(nz * 0.12, -0.22, 0.22), r() * Math.PI * 2, clamp(-nx * 0.12, -0.22, 0.22));
  const sc = 0.85 + r() * 0.32;
  g.scale.setScalar(sc);

  const low = markShared(new THREE.Mesh(assets.slabLowGeo, assets.stoneBaseMat));
  low.position.y = 0.22;
  low.castShadow = true;
  low.receiveShadow = true;
  g.add(low);

  const mid = markShared(new THREE.Mesh(assets.slabMidGeo, assets.stoneCapMat));
  mid.position.set((r() - 0.5) * 0.08, 0.68, (r() - 0.5) * 0.08);
  mid.rotation.y = r() * 1.4;
  mid.castShadow = true;
  g.add(mid);

  const top = markShared(new THREE.Mesh(assets.slabTopGeo, assets.stoneBaseMat));
  top.position.set((r() - 0.5) * 0.06, 1.05, (r() - 0.5) * 0.06);
  top.rotation.y = r() * 1.8;
  top.castShadow = true;
  g.add(top);

  // Pequena pedra âmbar incrustada no topo do marco para orientar viajantes à noite.
  const beacon = markShared(new THREE.Mesh(assets.beaconGeo, assets.beaconMat));
  beacon.position.y = 1.32;
  g.add(beacon);

  // Bandeira/tecido de vento Fremen em alguns marcos.
  if (r() > 0.38) {
    const stake = markShared(new THREE.Mesh(assets.stakeGeo, assets.stoneBaseMat));
    stake.position.set(0.32, 0.68, 0);
    stake.rotation.z = -0.14;
    g.add(stake);

    const pennant = markShared(new THREE.Mesh(assets.pennantGeo, assets.clothMat));
    pennant.position.set(0.56, 1.24, 0);
    pennant.rotation.y = 0.4 + (r() - 0.5) * 0.3;
    g.add(pennant);
  }

  return g;
}

export function createFremenRouteSystem(scene, assets) {
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);
  let activeRoutes = [];
  let lastSignature = '';

  function sync(songs, mesas, sampleTerrainInfo, worldTerrainHeight) {
    const mastered = songs.filter((s) => s.mastered);
    const sig =
      mastered.map((s) => `${s.id}:${Math.round(s.x)}:${Math.round(s.z)}:${Math.round(s.R)}`).join('|') +
      '#' +
      mesas.map((m) => `${Math.round(m.x)}:${Math.round(m.z)}`).join('|');
    if (sig === lastSignature) return;
    lastSignature = sig;

    while (routeGroup.children.length) {
      const child = routeGroup.children[0];
      routeGroup.remove(child);
      if (child.userData.trailGeo) child.geometry.dispose();
    }
    activeRoutes = [];

    if (mastered.length < 2) return;

    const edges = computeMST(mastered);
    edges.forEach(([songA, songB], edgeIdx) => {
      const pts = routeBetween(songA, songB, songs, mesas, sampleTerrainInfo);
      if (pts.length < 2) return;
      activeRoutes.push({ from: songA, to: songB, points: pts });

      const trailGeo = buildTrailRibbonGeometry(pts, worldTerrainHeight);
      const trailMesh = new THREE.Mesh(trailGeo, assets.trailMat);
      trailMesh.userData.trailGeo = true;
      trailMesh.userData.sharedMat = true;
      trailMesh.receiveShadow = true;
      routeGroup.add(trailMesh);

      // Ancora cairns ao longo da rota (a cada ~58 unidades, alternando as margens da trilha).
      const totalLen = pts[pts.length - 1].dist || 1;
      const cairnStep = 58;
      let nextMark = 34;
      let side = edgeIdx % 2 === 0 ? 1 : -1;
      let cIdx = 0;

      for (let i = 1; i < pts.length - 1; i++) {
        if (pts[i].dist >= nextMark && totalLen - pts[i].dist > 26) {
          const pPrev = pts[i - 1];
          const pNext = pts[i + 1];
          const tx = pNext.x - pPrev.x;
          const tz = pNext.z - pPrev.z;
          const tLen = Math.hypot(tx, tz) || 1;
          const nx = -tz / tLen;
          const nz = tx / tLen;
          const lateral = side * (3.6 + ((cIdx * 17) % 10) * 0.14);
          const cx = pts[i].x + nx * lateral;
          const cz = pts[i].z + nz * lateral;

          const cSeed = hash(`${songA.id}-${songB.id}-${cIdx}`);
          const cairn = createCairnMesh(assets, cx, cz, cSeed, worldTerrainHeight);
          routeGroup.add(cairn);

          nextMark += cairnStep;
          side *= -1;
          cIdx++;
        }
      }
    });
  }

  function updateNightFactor(nightFactor) {
    assets.trailMat.uniforms.uNightFactor.value = nightFactor;
    assets.beaconMat.emissiveIntensity = 0.72 + nightFactor * 1.65;
  }

  function dispose() {
    while (routeGroup.children.length) {
      const child = routeGroup.children[0];
      routeGroup.remove(child);
      if (child.userData.trailGeo) child.geometry.dispose();
    }
    scene.remove(routeGroup);
    activeRoutes = [];
  }

  return {
    sync,
    updateNightFactor,
    getRoutes: () => activeRoutes,
    dispose,
  };
}
