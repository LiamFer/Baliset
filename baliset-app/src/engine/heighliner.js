import * as THREE from 'three';
import { noise2, rand } from './noise.js';

function createHeighlinerTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#332c2a';
  ctx.fillRect(0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const nBroad = noise2(u * 10, v * 16, 301);
      const nStreak = noise2(u * 44, v * 6, 709);
      const nMicro = noise2(u * 90, v * 90, 911);

      const sternBand =
        (Math.exp(-Math.pow((u - 0.16) * 32, 2)) + Math.exp(-Math.pow((u - 0.24) * 42, 2))) * 0.26;

      const shade = Math.max(0.28, Math.min(1.4, 0.8 + nBroad * 0.22 + nStreak * 0.18 + nMicro * 0.08 - sternBand));
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(58 * shade);
      d[idx + 1] = Math.round(49 * shade);
      d[idx + 2] = Math.round(46 * shade);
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

// Geometria única estanque (outer hull + boca chanfrada + garganta interna negra) sem nenhum vão possível
function buildWatertightHeighlinerGeo(length, radY, radZ, radialSegs = 48, lengthSegs = 22, wallThickness = 18) {
  const positions = [];
  const uvs = [];
  const hullIndices = [];
  const rimIndices = [];
  const innerIndices = [];
  const stride = radialSegs + 1;

  const evalOuter = (t, a) => {
    const profile = 0.58 + 0.42 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.68 + 0.22);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const slant = Math.pow(t, 2.2) * (sa * radY * 0.82 + ca * radZ * 0.22);
    return {
      x: (t - 0.5) * length + slant,
      y: sa * radY * profile,
      z: ca * radZ * profile,
      sa,
      ca,
      profile,
    };
  };

  // 1. Anéis externos da popa (t=0) até a boca frontal (t=1)
  for (let ix = 0; ix <= lengthSegs; ix++) {
    const t = ix / lengthSegs;
    for (let ir = 0; ir <= radialSegs; ir++) {
      const a = (ir / radialSegs) * Math.PI * 2;
      const p = evalOuter(t, a);
      positions.push(p.x, p.y, p.z);
      uvs.push(t, ir / radialSegs);
    }
  }

  for (let ix = 0; ix < lengthSegs; ix++) {
    for (let ir = 0; ir < radialSegs; ir++) {
      const a = ix * stride + ir;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      hullIndices.push(a, b, c, c, b, d);
    }
  }

  // Tampa arredondada da popa (t=0)
  const sternIdx = positions.length / 3;
  positions.push(-length * 0.535, 0, 0);
  uvs.push(0, 0.5);
  for (let ir = 0; ir < radialSegs; ir++) {
    hullIndices.push(sternIdx, ir + 1, ir);
  }

  // 2. Borda chanfrada conectando exatamente o último anel externo à garganta interna
  const outerMouthRingStart = lengthSegs * stride;
  const bevelMidRingStart = positions.length / 3;
  for (let ir = 0; ir <= radialSegs; ir++) {
    const a = (ir / radialSegs) * Math.PI * 2;
    const p = evalOuter(1, a);
    positions.push(p.x + 2.5, p.y - p.sa * (wallThickness * 0.42), p.z - p.ca * (wallThickness * 0.42));
    uvs.push(1, ir / radialSegs);
  }

  const innerMouthRingStart = positions.length / 3;
  for (let ir = 0; ir <= radialSegs; ir++) {
    const a = (ir / radialSegs) * Math.PI * 2;
    const p = evalOuter(1, a);
    positions.push(p.x - wallThickness * 0.55, p.y - p.sa * wallThickness, p.z - p.ca * wallThickness);
    uvs.push(1, ir / radialSegs);
  }

  for (let ir = 0; ir < radialSegs; ir++) {
    const a0 = outerMouthRingStart + ir;
    const b0 = bevelMidRingStart + ir;
    rimIndices.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);

    const a1 = bevelMidRingStart + ir;
    const b1 = innerMouthRingStart + ir;
    rimIndices.push(a1, a1 + 1, b1, a1 + 1, b1 + 1, b1);
  }

  // 3. Garganta interna profunda partindo EXATAMENTE de innerMouthRingStart (0 vão)
  const innerDepthSegs = 8;
  for (let ix = 1; ix <= innerDepthSegs; ix++) {
    const k = ix / innerDepthSegs;
    const t = 1 - k * 0.88; // vai até lá dentro perto da popa
    for (let ir = 0; ir <= radialSegs; ir++) {
      const a = (ir / radialSegs) * Math.PI * 2;
      const p = evalOuter(t, a);
      // Afunda bem para longe da casca externa para eliminar qualquer z-fighting à distância
      const shrink = wallThickness + k * 48;
      positions.push(
        p.x - wallThickness * 0.55 * (1 - k),
        p.y - p.sa * Math.min(shrink, radY * 0.48),
        p.z - p.ca * Math.min(shrink, radZ * 0.48)
      );
      uvs.push(t, ir / radialSegs);
    }
  }

  for (let ix = 0; ix < innerDepthSegs; ix++) {
    const r0 = innerMouthRingStart + ix * stride;
    const r1 = r0 + stride;
    for (let ir = 0; ir < radialSegs; ir++) {
      const a = r0 + ir;
      const b = r1 + ir;
      const c = a + 1;
      const d = b + 1;
      // Enrolamento aponta PARA DENTRO do túnel (FrontSide = visível apenas pela boca, nunca atravessa o casco por fora)
      innerIndices.push(a, b, c, c, b, d);
    }
  }

  // Fundo negro absoluto voltado para a saída da boca (+X)
  const deepCapRingStart = innerMouthRingStart + innerDepthSegs * stride;
  const deepCenterIdx = positions.length / 3;
  positions.push(-length * 0.42, 0, 0);
  uvs.push(0.1, 0.5);
  for (let ir = 0; ir < radialSegs; ir++) {
    innerIndices.push(deepCenterIdx, deepCapRingStart + ir + 1, deepCapRingStart + ir);
  }

  const allIndices = [...hullIndices, ...rimIndices, ...innerIndices];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(allIndices);
  geo.clearGroups();
  geo.addGroup(0, hullIndices.length, 0);
  geo.addGroup(hullIndices.length, rimIndices.length, 1);
  geo.addGroup(hullIndices.length + rimIndices.length, innerIndices.length, 2);
  geo.computeVertexNormals();
  return geo;
}

export function createHeighlinerSystem(scene) {
  const root = new THREE.Group();

  // Posição orbital elevada na termosfera (muito acima das cordilheiras, além do anel de montanhas)
  const basePos = new THREE.Vector3(1750, 2550, -13800);
  root.position.copy(basePos);
  root.rotation.set(0.16, -2.28, -0.14);

  const hullTex = createHeighlinerTexture();
  const hullMat = new THREE.MeshStandardMaterial({
    map: hullTex,
    color: 0x4f433f,
    emissive: 0x0e0606,
    emissiveIntensity: 0.42,
    roughness: 0.8,
    metalness: 0.28,
    fog: true,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xa48a78,
    emissive: 0x1e0e09,
    emissiveIntensity: 0.5,
    roughness: 0.48,
    metalness: 0.46,
    side: THREE.DoubleSide,
    fog: true,
  });
  const cavityMat = new THREE.MeshBasicMaterial({
    color: 0x030102,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    fog: true,
  });
  const shuttleMat = new THREE.PointsMaterial({
    color: 0xF2A81D,
    size: 46,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.92,
    fog: true,
  });

  const LENGTH = 4100;
  const RAD_Y = 420;
  const RAD_Z = 485;

  const hullGeo = buildWatertightHeighlinerGeo(LENGTH, RAD_Y, RAD_Z, 48, 22, 46);
  const heighlinerMesh = new THREE.Mesh(hullGeo, [hullMat, rimMat, cavityMat]);
  heighlinerMesh.frustumCulled = false;
  heighlinerMesh.visible = false;
  root.add(heighlinerMesh);

  // Portal / Efeito Holtzman de dobra espacial (Foldspace GLSL) na chegada da nave
  const foldUniforms = {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uGold: { value: new THREE.Color(0xF2A81D) },
    uOrange: { value: new THREE.Color(0xF27B13) },
    uSpiceBlue: { value: new THREE.Color(0x5FD6FF) },
  };
  const foldGeo = new THREE.PlaneGeometry(7600, 7600);
  const foldMat = new THREE.ShaderMaterial({
    uniforms: foldUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uProgress;
uniform float uTime;
uniform vec3 uGold;
uniform vec3 uOrange;
uniform vec3 uSpiceBlue;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float angle = atan(p.y, p.x);

  // Fase 1 (0..0.42): fenda espacial gravitacional abrindo em lente
  float openMask = smoothstep(0.0, 0.22, uProgress) * (1.0 - smoothstep(0.55, 0.92, uProgress));
  float lensRadius = mix(0.04, 0.44, smoothstep(0.0, 0.36, uProgress));
  float ripple = sin(r * 34.0 - uTime * 12.0 + sin(angle * 4.0) * 1.4) * 0.5 + 0.5;
  float aperture = exp(-pow((r - lensRadius) * 14.0, 2.0)) * openMask;
  float coreSlit = exp(-pow(p.y * 12.0, 2.0)) * exp(-pow(p.x * 2.4, 2.0)) * smoothstep(0.02, 0.25, uProgress) * (1.0 - smoothstep(0.38, 0.72, uProgress));

  // Fase 2 (0.30..0.95): onda de choque Holtzman quando a nave materializa
  float shockT = clamp((uProgress - 0.30) / 0.65, 0.0, 1.0);
  float shockR = mix(0.08, 0.95, pow(shockT, 0.72));
  float shockRing = exp(-pow((r - shockR) * 18.0, 2.0)) * (1.0 - shockT) * step(0.30, uProgress);
  float flash = exp(-r * 3.4) * exp(-abs(uProgress - 0.34) * 16.0);

  vec3 col = mix(uOrange, uGold, 0.5 + 0.5 * ripple);
  col = mix(col, uSpiceBlue, 0.45 * aperture + 0.35 * coreSlit);
  col += vec3(1.0, 0.92, 0.75) * (flash * 1.45);

  float alpha = (aperture * (0.75 + 0.45 * ripple) + coreSlit * 1.2 + shockRing * 1.35 + flash * 1.15) * (1.0 - smoothstep(0.85, 1.0, r));
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`,
  });
  const foldMesh = new THREE.Mesh(foldGeo, foldMat);
  foldMesh.frustumCulled = false;
  foldMesh.visible = false;
  root.add(foldMesh);

  let foldState = 'waiting'; // 'waiting' | 'active' | 'done'
  let foldStartWallMs = 0;
  const FOLD_LEAD_MS = 450;
  const FOLD_DURATION = 3.4;

  function triggerFoldArrival() {
    if (foldState !== 'waiting') return;
    foldState = 'active';
    foldStartWallMs = 0;
  }

  // Minúsculas fragatas saindo da boca + 3 naves de desembarque descendo da órbita para trás da Shield Wall
  const r = rand(4207);
  const shuttleCount = 8;
  const shuttlePos = new Float32Array(shuttleCount * 3);
  const shuttleGeo = new THREE.BufferGeometry();
  shuttleGeo.setAttribute('position', new THREE.BufferAttribute(shuttlePos, 3));
  const shuttleMeta = Array.from({ length: shuttleCount }, (_, i) => ({
    isDrop: i >= 5,
    phase: i < 5 ? i / 5 + r() * 0.15 : (i - 5) / 3 + r() * 0.2,
    yOff: (r() - 0.5) * RAD_Y * 0.75,
    zOff: (r() - 0.5) * RAD_Z * 0.75,
    speed: i < 5 ? 0.024 + r() * 0.015 : 0.032 + r() * 0.012,
  }));
  const shuttlePts = new THREE.Points(shuttleGeo, shuttleMat);
  shuttlePts.frustumCulled = false;
  shuttlePts.visible = false;
  root.add(shuttlePts);

  scene.add(root);

  function update(dt, elapsed, nightFactor = 0, camera = null) {
    root.position.y = basePos.y + Math.sin(elapsed * 0.06) * 20;
    hullMat.emissiveIntensity = 0.55 + nightFactor * 0.45;
    shuttleMat.opacity = 0.72 + nightFactor * 0.26;

    if (foldState === 'active') {
      if (foldStartWallMs === 0) foldStartWallMs = performance.now();
      const foldSec = (performance.now() - foldStartWallMs - FOLD_LEAD_MS) / 1000;
      if (foldSec >= 0) {
        const p = Math.min(1, foldSec / FOLD_DURATION);
        foldUniforms.uProgress.value = p;
        foldUniforms.uTime.value = elapsed;
        foldMesh.visible = true;
        if (camera) foldMesh.lookAt(camera.position);

        // Nave rasga o espaço e materializa em t = 0.30..0.52
        if (p >= 0.30) {
          const matT = Math.min(1, (p - 0.30) / 0.22);
          const ease = 1 - Math.pow(1 - matT, 3);
          heighlinerMesh.visible = true;
          heighlinerMesh.scale.set(
            0.45 + 0.55 * ease,
            0.02 + 0.98 * ease,
            0.02 + 0.98 * ease
          );
        }
        if (p >= 0.58) {
          shuttlePts.visible = true;
        }
        if (p >= 1) {
          foldState = 'done';
          foldMesh.visible = false;
          heighlinerMesh.visible = true;
          heighlinerMesh.scale.set(1, 1, 1);
          shuttlePts.visible = true;
        }
      }
    }

    if (shuttlePts.visible) {
      for (let i = 0; i < shuttleMeta.length; i++) {
        const sh = shuttleMeta[i];
        const t = (elapsed * sh.speed + sh.phase) % 1;
        if (sh.isDrop) {
          // Nave de desembarque descendo em arco diagonal rumo às cidades atrás da cordilheira
          shuttlePos[i * 3] = LENGTH * 0.34 + t * 2200;
          shuttlePos[i * 3 + 1] = sh.yOff * 0.6 - Math.pow(t, 1.35) * 2650;
          shuttlePos[i * 3 + 2] = sh.zOff + t * 2400;
        } else {
          shuttlePos[i * 3] = LENGTH * 0.36 + t * 1850;
          shuttlePos[i * 3 + 1] = sh.yOff * (1 + t * 0.65) - t * 140;
          shuttlePos[i * 3 + 2] = sh.zOff * (1 + t * 0.65);
        }
      }
      shuttleGeo.attributes.position.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(root);
    hullGeo.dispose();
    foldGeo.dispose();
    shuttleGeo.dispose();
    hullTex.dispose();
    hullMat.dispose();
    rimMat.dispose();
    cavityMat.dispose();
    foldMat.dispose();
    shuttleMat.dispose();
  }

  return { triggerFoldArrival, update, dispose };
}
