import * as THREE from 'three';
import { PALETTE } from './constants.js';
import { clamp } from './noise.js';
import { makeSoftDustMaterial } from './sky.js';

export function createOutpostAssets() {
  const sharedMats = {
    metalDark: new THREE.MeshStandardMaterial({ color: 0x322622, roughness: 0.44, metalness: 0.52 }),
    metalGunmetal: new THREE.MeshStandardMaterial({ color: 0x5c4e48, roughness: 0.36, metalness: 0.58 }),
    metalBronze: new THREE.MeshStandardMaterial({ color: 0x8a5b3c, roughness: 0.40, metalness: 0.48 }),
    metalSteel: new THREE.MeshStandardMaterial({ color: 0x998e86, roughness: 0.28, metalness: 0.64 }),
    sandMound: new THREE.MeshStandardMaterial({ color: 0xD8781C, roughness: 0.96, metalness: 0.0 }),
    tentCanvas: new THREE.MeshStandardMaterial({ color: 0x4b241a, roughness: 0.92, metalness: 0.04 }),
    tentRib: new THREE.MeshStandardMaterial({ color: 0x2a1410, roughness: 0.85, metalness: 0.18 }),
    wakeSand: new THREE.MeshStandardMaterial({ color: 0xA63B1A, roughness: 0.96, metalness: 0 }),
    lanternCore: new THREE.MeshBasicMaterial({ color: 0xF2A81D }),
  };

  const sharedGeos = {
    // Colar de areia ajustado que mergulha na duna sem criar borda flutuante em encostas
    thumperMound: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.46, -0.48),
        new THREE.Vector2(0.34, -0.10),
        new THREE.Vector2(0.24, 0.03),
        new THREE.Vector2(0.18, 0.07),
        new THREE.Vector2(0.14, 0.05),
      ],
      28
    ),
    // Ponta fincada na areia (4 aletas verticais afiadas)
    thumperSpike: new THREE.ConeGeometry(0.125, 1.25, 4),
    // Rosca/manga inferior com ranhuras horizontais
    thumperThreadBody: new THREE.CylinderGeometry(0.185, 0.175, 0.28, 20),
    thumperThreadRing: new THREE.TorusGeometry(0.192, 0.014, 6, 22),
    // Corpo cônico inferior (campânula com nervuras)
    thumperLowerHousing: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.185, 0.0),
        new THREE.Vector2(0.215, 0.10),
        new THREE.Vector2(0.295, 0.30),
        new THREE.Vector2(0.325, 0.44),
        new THREE.Vector2(0.355, 0.48),
      ],
      24
    ),
    thumperLowerRib: new THREE.BoxGeometry(0.055, 0.36, 0.07),
    // Anel dentado (20 dentes) da cintura + cavidade da bigorna
    thumperWaistFlange: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.355, 0.0),
        new THREE.Vector2(0.375, 0.04),
        new THREE.Vector2(0.375, 0.14),
        new THREE.Vector2(0.305, 0.15),
        new THREE.Vector2(0.285, 0.12),
        new THREE.Vector2(0.145, 0.12),
      ],
      28
    ),
    thumperTooth: new THREE.BoxGeometry(0.052, 0.095, 0.055),
    // Haste central do pistão + anéis de vedação (visíveis quando estendido)
    thumperShaft: new THREE.CylinderGeometry(0.125, 0.125, 0.74, 20),
    thumperShaftGroove: new THREE.TorusGeometry(0.127, 0.012, 6, 20),
    // Cabeça do martelo (câmara superior com nervuras verticais e domo)
    thumperHammerBody: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.13, 0.0),
        new THREE.Vector2(0.275, 0.0),
        new THREE.Vector2(0.315, 0.07),
        new THREE.Vector2(0.305, 0.54),
        new THREE.Vector2(0.285, 0.64),
        new THREE.Vector2(0.235, 0.74),
        new THREE.Vector2(0.145, 0.81),
        new THREE.Vector2(0.055, 0.835),
        new THREE.Vector2(0.001, 0.84),
      ],
      24
    ),
    thumperHammerRib: new THREE.BoxGeometry(0.068, 0.46, 0.065),
    thumperHammerSkirtTooth: new THREE.BoxGeometry(0.052, 0.12, 0.045),
    thumperTopRing: new THREE.TorusGeometry(0.165, 0.014, 6, 24),
    thumperTopBoss: new THREE.CylinderGeometry(0.052, 0.062, 0.028, 16),
    thumperSlit: new THREE.TorusGeometry(0.295, 0.018, 6, 24),
    thumperShock: new THREE.PlaneGeometry(7.2, 7.2),
    tentShell: new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    tentRib: new THREE.TorusGeometry(0.78, 0.035, 6, 14, Math.PI),
    windMast: new THREE.CylinderGeometry(0.032, 0.085, 2.15, 6),
    windVane: new THREE.BoxGeometry(0.42, 0.13, 0.035),
    lanternGem: new THREE.SphereGeometry(0.09, 8, 8),
    wakeWave: new THREE.DodecahedronGeometry(1, 1),
  };

  sharedGeos.thumperSpike.rotateX(Math.PI);
  sharedGeos.thumperThreadRing.rotateX(Math.PI / 2);
  sharedGeos.thumperShaftGroove.rotateX(Math.PI / 2);
  sharedGeos.thumperTopRing.rotateX(Math.PI / 2);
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

export function createThumperMarker(assets, x, y, z, scale = 1.35) {
  const { sharedGeos, sharedMats } = assets;
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.scale.setScalar(scale);

  // Estaca fincada na areia (com parte visível emergindo caso a duna seja inclinada)
  const spike = markShared(new THREE.Mesh(sharedGeos.thumperSpike, sharedMats.metalDark));
  spike.position.y = -0.35;
  spike.castShadow = true;
  root.add(spike);

  // Manga rosqueada inferior (7 anéis nítidos)
  const threadBody = markShared(new THREE.Mesh(sharedGeos.thumperThreadBody, sharedMats.metalDark));
  threadBody.position.y = 0.14;
  threadBody.castShadow = true;
  threadBody.receiveShadow = true;
  root.add(threadBody);
  for (let ti = 0; ti < 7; ti++) {
    const tr = markShared(new THREE.Mesh(sharedGeos.thumperThreadRing, sharedMats.metalGunmetal));
    tr.position.y = 0.03 + ti * 0.036;
    tr.castShadow = true;
    root.add(tr);
  }

  // Corpo cônico inferior + 6 nervuras verticais
  const lowerHousing = markShared(new THREE.Mesh(sharedGeos.thumperLowerHousing, sharedMats.metalGunmetal));
  lowerHousing.position.y = 0.27;
  lowerHousing.castShadow = true;
  lowerHousing.receiveShadow = true;
  root.add(lowerHousing);

  for (let k = 0; k < 6; k++) {
    const a = k * (Math.PI / 3);
    const rib = markShared(new THREE.Mesh(sharedGeos.thumperLowerRib, sharedMats.metalDark));
    rib.position.set(Math.cos(a) * 0.265, 0.50, Math.sin(a) * 0.265);
    rib.rotation.y = -a + Math.PI * 0.5;
    rib.rotation.x = -0.27;
    rib.castShadow = true;
    root.add(rib);
  }

  // Anel dentado (bigorna da cintura com 20 dentes crenelados)
  const waistFlange = markShared(new THREE.Mesh(sharedGeos.thumperWaistFlange, sharedMats.metalGunmetal));
  waistFlange.position.y = 0.75;
  waistFlange.castShadow = true;
  waistFlange.receiveShadow = true;
  root.add(waistFlange);

  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    const tooth = markShared(new THREE.Mesh(sharedGeos.thumperTooth, sharedMats.metalDark));
    tooth.position.set(Math.cos(a) * 0.378, 0.84, Math.sin(a) * 0.378);
    tooth.rotation.y = -a + Math.PI * 0.5;
    tooth.castShadow = true;
    root.add(tooth);
  }

  // Cabeça articulada do martelo + haste central do pistão (desliza para cima e bate)
  const hammerBaseY = 0.90;
  const hammer = new THREE.Group();
  hammer.position.y = hammerBaseY;

  const shaft = markShared(new THREE.Mesh(sharedGeos.thumperShaft, sharedMats.metalSteel));
  shaft.position.y = -0.28;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  hammer.add(shaft);

  for (const gy of [-0.07, -0.115]) {
    const groove = markShared(new THREE.Mesh(sharedGeos.thumperShaftGroove, sharedMats.metalDark));
    groove.position.y = gy;
    hammer.add(groove);
  }

  const hammerBody = markShared(new THREE.Mesh(sharedGeos.thumperHammerBody, sharedMats.metalGunmetal));
  hammerBody.castShadow = true;
  hammerBody.receiveShadow = true;
  hammer.add(hammerBody);

  // 8 nervuras verticais ao redor da câmara do martelo
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const hRib = markShared(new THREE.Mesh(sharedGeos.thumperHammerRib, sharedMats.metalDark));
    hRib.position.set(Math.cos(a) * 0.302, 0.33, Math.sin(a) * 0.302);
    hRib.rotation.y = -a + Math.PI * 0.5;
    hRib.rotation.x = 0.03;
    hRib.castShadow = true;
    hammer.add(hRib);
  }

  // 16 dentes/entalhes na saia inferior da cabeça do martelo (como na ref 2)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const sTooth = markShared(new THREE.Mesh(sharedGeos.thumperHammerSkirtTooth, sharedMats.metalBronze));
    sTooth.position.set(Math.cos(a) * 0.312, 0.06, Math.sin(a) * 0.312);
    sTooth.rotation.y = -a + Math.PI * 0.5;
    sTooth.castShadow = true;
    hammer.add(sTooth);
  }

  // Anéis concêntricos e pino central no domo superior
  const topRing = markShared(new THREE.Mesh(sharedGeos.thumperTopRing, sharedMats.metalDark));
  topRing.position.y = 0.802;
  hammer.add(topRing);

  const topBoss = markShared(new THREE.Mesh(sharedGeos.thumperTopBoss, sharedMats.metalDark));
  topBoss.position.y = 0.842;
  topBoss.castShadow = true;
  hammer.add(topBoss);

  const slitMat = new THREE.MeshStandardMaterial({
    color: 0xF28E13,
    emissive: 0x591616,
    emissiveIntensity: 0.35,
    roughness: 0.28,
  });
  const slit = new THREE.Mesh(sharedGeos.thumperSlit, slitMat);
  slit.userData.sharedGeo = true;
  slit.position.y = 0.015;
  hammer.add(slit);
  root.add(hammer);

  // Onda sísmica suave e orgânica no plano da areia (sem quadrados pixelados)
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
float snoise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(h2(i),h2(i+vec2(1.0,0.0)),u.x),mix(h2(i+vec2(0.0,1.0)),h2(i+vec2(1.0,1.0)),u.x),u.y);
}
void main(){
 vec2 p=(vUv-0.5)*2.0;
 float r=length(p);
 float grain=0.84+0.32*snoise(p*28.0);
 float waveR=mix(0.14,0.92,uProgress);
 float band=exp(-pow((r-waveR)/0.075,2.0));
 float echo=exp(-pow((r-max(0.08,waveR-0.20))/0.055,2.0))*0.42;
 float fade=1.0-smoothstep(0.68,1.0,r);
 gl_FragColor=vec4(uColor,uOpacity*(band+echo)*fade*grain);
}`,
  });
  const ring = new THREE.Mesh(sharedGeos.thumperShock, ringMat);
  ring.userData.sharedGeo = true;
  ring.position.y = 0.06;
  root.add(ring);

  // Spray radial de grãos de areia quando o martelo bate
  const burstCount = 44;
  const burstPos = new Float32Array(burstCount * 3);
  const burstVel = new Float32Array(burstCount * 3);
  const burstLife = new Float32Array(burstCount);
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute('aLife', new THREE.BufferAttribute(burstLife, 1));
  const burstMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xF6B84C) },
      uActive: { value: 0 },
    },
    vertexShader: `
attribute float aLife;
varying float vAlpha;
void main(){
 vAlpha=sin(clamp(aLife,0.0,1.0)*3.14159265)*0.88;
 vec4 mv=modelViewMatrix*vec4(position,1.0);
 gl_PointSize=clamp((1.0-aLife*0.45)*58.0/max(-mv.z,1.2),2.0,11.0);
 gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: `
uniform vec3 uColor;
uniform float uActive;
varying float vAlpha;
void main(){
 float d=length(gl_PointCoord-0.5)*2.0;
 if(d>1.0)discard;
 float a=smoothstep(1.0,0.2,d)*vAlpha*uActive;
 gl_FragColor=vec4(uColor,a);
}`,
  });
  const burstPts = new THREE.Points(burstGeo, burstMat);
  burstPts.frustumCulled = false;
  root.add(burstPts);

  let impactTimer = 0;

  function triggerImpact() {
    impactTimer = 0.72;
    burstMat.uniforms.uActive.value = 1;
    for (let i = 0; i < burstCount; i++) {
      const a = (i / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const rad = 0.34 + Math.random() * 0.26;
      const spd = 1.4 + Math.random() * 2.2;
      burstPos[i * 3] = Math.cos(a) * rad;
      burstPos[i * 3 + 1] = 0.08 + Math.random() * 0.1;
      burstPos[i * 3 + 2] = Math.sin(a) * rad;
      burstVel[i * 3] = Math.cos(a) * spd;
      burstVel[i * 3 + 1] = 1.15 + Math.random() * 1.85;
      burstVel[i * 3 + 2] = Math.sin(a) * spd;
      burstLife[i] = 0.02 + Math.random() * 0.08;
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstGeo.attributes.aLife.needsUpdate = true;
  }

  function updateBurst(dt) {
    if (impactTimer <= 0) {
      burstPts.visible = false;
      return;
    }
    burstPts.visible = true;
    impactTimer = Math.max(0, impactTimer - dt);
    burstMat.uniforms.uActive.value = clamp(impactTimer / 0.68, 0, 1);
    for (let i = 0; i < burstCount; i++) {
      burstLife[i] = Math.min(1, burstLife[i] + dt * 1.45);
      burstPos[i * 3] += burstVel[i * 3] * dt;
      burstPos[i * 3 + 1] = Math.max(0.03, burstPos[i * 3 + 1] + burstVel[i * 3 + 1] * dt);
      burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
      burstVel[i * 3] *= Math.max(0, 1 - dt * 1.6);
      burstVel[i * 3 + 1] -= 5.8 * dt;
      burstVel[i * 3 + 2] *= Math.max(0, 1 - dt * 1.6);
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstGeo.attributes.aLife.needsUpdate = true;
  }

  burstPts.visible = false;

  return {
    root,
    hammer,
    hammerBaseY,
    gemMat: slitMat,
    ring,
    ringMat,
    triggerImpact,
    updateBurst,
  };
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
