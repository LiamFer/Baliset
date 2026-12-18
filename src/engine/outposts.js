import * as THREE from 'three';
import { PALETTE } from './constants.js';
import { clamp } from './noise.js';
import { makeSoftDustMaterial } from './sky.js';

export function createOutpostAssets() {
  const sharedMats = {
    metalDark: new THREE.MeshStandardMaterial({ color: 0x271714, roughness: 0.48, metalness: 0.62 }),
    metalBronze: new THREE.MeshStandardMaterial({ color: 0x784b2c, roughness: 0.44, metalness: 0.55 }),
    metalSteel: new THREE.MeshStandardMaterial({ color: 0x4b3b34, roughness: 0.36, metalness: 0.72 }),
    tentCanvas: new THREE.MeshStandardMaterial({ color: 0x4b241a, roughness: 0.92, metalness: 0.04 }),
    tentRib: new THREE.MeshStandardMaterial({ color: 0x2a1410, roughness: 0.85, metalness: 0.18 }),
    wakeSand: new THREE.MeshStandardMaterial({ color: 0xA63B1A, roughness: 0.96, metalness: 0 }),
    lanternCore: new THREE.MeshBasicMaterial({ color: 0xF2A81D }),
  };

  const sharedGeos = {
    thumperAnchor: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.5, 0),
        new THREE.Vector2(0.46, 0.08),
        new THREE.Vector2(0.3, 0.14),
        new THREE.Vector2(0.24, 0.24),
        new THREE.Vector2(0.18, 0.28),
      ],
      12
    ),
    thumperFin: new THREE.BoxGeometry(0.055, 0.26, 0.42),
    thumperBarrel: new THREE.CylinderGeometry(0.14, 0.16, 0.88, 12),
    thumperCollar: new THREE.CylinderGeometry(0.185, 0.185, 0.09, 12),
    thumperGuideRod: new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8),
    thumperSpringCoil: new THREE.TorusGeometry(0.11, 0.02, 6, 14),
    thumperAnvil: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.19, 0),
        new THREE.Vector2(0.22, 0.07),
        new THREE.Vector2(0.15, 0.16),
        new THREE.Vector2(0.17, 0.26),
        new THREE.Vector2(0.23, 0.32),
        new THREE.Vector2(0.2, 0.38),
        new THREE.Vector2(0.01, 0.38),
      ],
      12
    ),
    thumperSlit: new THREE.TorusGeometry(0.172, 0.022, 6, 16),
    thumperShock: new THREE.PlaneGeometry(3.8, 3.8),
    tentShell: new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    tentRib: new THREE.TorusGeometry(0.78, 0.035, 6, 14, Math.PI),
    windMast: new THREE.CylinderGeometry(0.032, 0.085, 2.15, 6),
    windVane: new THREE.BoxGeometry(0.42, 0.13, 0.035),
    lanternGem: new THREE.SphereGeometry(0.09, 8, 8),
    wakeWave: new THREE.DodecahedronGeometry(1, 1),
  };

  sharedGeos.thumperSpringCoil.rotateX(Math.PI / 2);
  sharedGeos.thumperSlit.rotateX(Math.PI / 2);
  sharedGeos.thumperShock.rotateX(-Math.PI / 2);

  return {
    sharedMats,
    sharedGeos,
    dispose() {
      Object.values(sharedMats).forEach((m) => m.dispose());
      Object.values(sharedGeos).forEach((g) => g.dispose());
    },
  };
}

export function markShared(mesh) {
  mesh.userData.shared = true;
  return mesh;
}

export function clearGroup(g, scene) {
  if (!g) return;
  g.traverse((o) => {
    if (o.userData.shared) return;
    if (o.geometry && !o.userData.sharedGeo && !o.isSprite) o.geometry.dispose();
    if (o.material && !o.userData.sharedMat) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
  if (scene) scene.remove(g);
}

export function createThumperMarker(assets, x, y, z) {
  const { sharedGeos, sharedMats } = assets;
  const root = new THREE.Group();
  root.position.set(x, y, z);

  const anchor = markShared(new THREE.Mesh(sharedGeos.thumperAnchor, sharedMats.metalDark));
  anchor.castShadow = true;
  root.add(anchor);

  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5) + 0.4;
    const fin = markShared(new THREE.Mesh(sharedGeos.thumperFin, sharedMats.metalBronze));
    fin.position.set(Math.cos(a) * 0.3, 0.12, Math.sin(a) * 0.3);
    fin.rotation.y = -a + Math.PI * 0.5;
    fin.rotation.x = 0.55;
    fin.castShadow = true;
    root.add(fin);
  }

  const barrel = markShared(new THREE.Mesh(sharedGeos.thumperBarrel, sharedMats.metalDark));
  barrel.position.y = 0.62;
  barrel.castShadow = true;
  root.add(barrel);

  for (const cy of [0.38, 0.66, 0.94]) {
    const col = markShared(new THREE.Mesh(sharedGeos.thumperCollar, sharedMats.metalBronze));
    col.position.y = cy;
    root.add(col);
  }

  for (const sx of [-0.185, 0.185]) {
    const rod = markShared(new THREE.Mesh(sharedGeos.thumperGuideRod, sharedMats.metalSteel));
    rod.position.set(sx, 0.88, 0);
    rod.castShadow = true;
    root.add(rod);
  }

  const spring = new THREE.Group();
  spring.position.y = 1.02;
  for (let c = 0; c < 4; c++) {
    const coil = markShared(new THREE.Mesh(sharedGeos.thumperSpringCoil, sharedMats.metalBronze));
    coil.position.y = c * 0.065;
    spring.add(coil);
  }
  root.add(spring);

  const hammer = new THREE.Group();
  hammer.position.y = 1.08;
  const anvil = markShared(new THREE.Mesh(sharedGeos.thumperAnvil, sharedMats.metalDark));
  anvil.castShadow = true;
  hammer.add(anvil);

  const slitMat = new THREE.MeshStandardMaterial({
    color: 0xF28E13,
    emissive: 0x591616,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const slit = new THREE.Mesh(sharedGeos.thumperSlit, slitMat);
  slit.userData.sharedGeo = true;
  slit.position.y = 0.18;
  hammer.add(slit);
  root.add(hammer);

  const ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(PALETTE.gold) },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
uniform vec3 uColor;
uniform float uProgress;
uniform float uOpacity;
varying vec2 vUv;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
 vec2 p=(vUv-0.5)*2.0;
 float r=length(p);
 float ang=atan(p.y,p.x);
 float grit=0.82+0.36*h2(vec2(floor(ang*18.0),floor(r*24.0)));
 float waveR=mix(0.18,0.92,uProgress);
 float band=exp(-pow((r-waveR)/0.11,2.0));
 float fade=1.0-smoothstep(0.75,1.0,r);
 gl_FragColor=vec4(uColor,uOpacity*band*fade*grit);
}`,
  });
  const ring = new THREE.Mesh(sharedGeos.thumperShock, ringMat);
  ring.userData.sharedGeo = true;
  ring.position.y = 0.08;
  root.add(ring);

  return { root, hammer, spring, gemMat: slitMat, ring, ringMat };
}

export function createFremenOutpost(assets, s, worldTerrainHeight) {
  const { sharedGeos, sharedMats } = assets;
  const [ox, oz] = s.heightField.outpostSpot();
  const wx = s.x + ox;
  const wz = s.z + oz;
  const oy = worldTerrainHeight(wx, wz);
  const nx = worldTerrainHeight(wx - 2, wz) - worldTerrainHeight(wx + 2, wz);
  const nz = worldTerrainHeight(wx, wz - 2) - worldTerrainHeight(wx, wz + 2);
  const outpost = new THREE.Group();
  outpost.position.set(ox, oy - 0.05, oz);
  outpost.rotation.set(clamp(nz * 0.14, -0.25, 0.25), s.seed * 0.01, clamp(-nx * 0.14, -0.25, 0.25));

  const addStilltent = (tx, tz, rotY, scale) => {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    tg.rotation.y = rotY;
    tg.scale.setScalar(scale);
    const shell = markShared(new THREE.Mesh(sharedGeos.tentShell, sharedMats.tentCanvas));
    shell.scale.set(1.25, 0.58, 0.82);
    shell.castShadow = true;
    tg.add(shell);
    for (const rz of [-0.28, 0, 0.28]) {
      const rib = markShared(new THREE.Mesh(sharedGeos.tentRib, sharedMats.tentRib));
      rib.scale.set(1.06, 0.75, 1);
      rib.position.z = rz;
      tg.add(rib);
    }
    outpost.add(tg);
  };
  addStilltent(0, 0, 0.3, 1.0);
  addStilltent(1.95, 0.95, -0.8, 0.74);

  // Coletor de vento/umidade Fremen (windtrap).
  const wt = new THREE.Group();
  wt.position.set(-1.35, 0, 1.05);
  const mast = markShared(new THREE.Mesh(sharedGeos.windMast, sharedMats.metalDark));
  mast.position.y = 1.05;
  mast.castShadow = true;
  wt.add(mast);
  for (let k = 0; k < 3; k++) {
    const a = k * ((Math.PI * 2) / 3);
    const vane = markShared(new THREE.Mesh(sharedGeos.windVane, sharedMats.metalBronze));
    vane.position.set(Math.cos(a) * 0.2, 1.92, Math.sin(a) * 0.2);
    vane.rotation.y = -a;
    vane.rotation.z = 0.28;
    wt.add(vane);
  }
  outpost.add(wt);

  // Lanterna âmbar discreta junto à entrada.
  const lantern = markShared(new THREE.Mesh(sharedGeos.lanternGem, sharedMats.lanternCore));
  lantern.position.set(0.85, 0.24, 0.65);
  outpost.add(lantern);
  return outpost;
}

export function createSpiceMistForSong(s, dustCloudTex) {
  const count = 110;
  const pos = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const vel = new Float32Array(count * 3);
  const samples = s.heightField.crestSamples();
  for (let i = 0; i < count; i++) {
    life[i] = Math.random();
    const [cx, cz] = samples[i % samples.length];
    const lx = cx + (Math.random() - 0.5) * s.R * 0.85;
    const lz = cz + (Math.random() - 0.5) * s.R * 0.85;
    pos[i * 3] = lx;
    pos[i * 3 + 1] = s.heightField(lx, lz) + 0.3 + Math.random() * 3.2;
    pos[i * 3 + 2] = lz;
    vel[i * 3] = 2.2 + Math.random() * 2.5;
    vel[i * 3 + 1] = 0.7 + Math.random() * 1.1;
    vel[i * 3 + 2] = 1.8 + Math.random() * 2.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = makeSoftDustMaterial(dustCloudTex, 0xF2A81D, 3.6, 0.34);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { pts, geo, pos, life, vel, count, samples };
}

export function createDormantSquallForSong(s, dustCloudTex, worldTerrainHeight) {
  const group = new THREE.Group();
  const clouds = [];
  const count = 18;
  for (let i = 0; i < count; i++) {
    const col = i % 2 === 0 ? 0x6A1E15 : 0x963418;
    const mat = new THREE.SpriteMaterial({
      map: dustCloudTex,
      color: col,
      transparent: true,
      opacity: (0.11 + s.forgotten * 0.13) * (0.75 + Math.random() * 0.5),
      depthWrite: false,
      fog: true,
      rotation: Math.random() * Math.PI * 2,
    });
    const sp = new THREE.Sprite(mat);
    const w = 26 + Math.random() * 28 + s.forgotten * 16;
    sp.scale.set(w, w * 0.48, 1);
    const u0 = (Math.random() - 0.5) * s.R * 2.4;
    const v0 = (Math.random() - 0.5) * s.R * 2.2;
    const wy = worldTerrainHeight(s.x + u0, s.z + v0);
    sp.position.set(u0, wy + 2 + Math.random() * 7, v0);
    group.add(sp);
    clouds.push({
      sp,
      u0,
      v0,
      wy,
      spd: 9 + Math.random() * 11 + s.forgotten * 8,
      phase: Math.random() * Math.PI * 2,
      rotSpd: (Math.random() - 0.5) * 0.22,
      baseOpacity: mat.opacity,
    });
  }
  return { group, clouds };
}
