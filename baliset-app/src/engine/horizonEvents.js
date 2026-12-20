import * as THREE from 'three';

// Eventos dramáticos no anel das montanhas e além (r = 6200..12200):
// explosões volumétricas FBM, plumas contínuas sem bolinhas, faíscas balísticas, lasguns e tempestade Coriolis.
export function createHorizonEventsSystem(scene, worldTerrainHeight, mountainFields = []) {
  const group = new THREE.Group();
  scene.add(group);

  // 1. Shader de bola de fogo volumétrica + onda de choque (escala para distância de 6–12km)
  const fireballGeo = new THREE.PlaneGeometry(820, 820);
  const makeFireballMesh = () => {
    const uniforms = {
      uAge: { value: 0 },
      uIsSpice: { value: 0 },
      uSeed: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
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
uniform float uAge;
uniform float uIsSpice;
uniform float uSeed;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  return vnoise(p) * 0.55 + vnoise(p * 2.13 + 3.7) * 0.30 + vnoise(p * 4.41 + 9.2) * 0.15;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float t = clamp(uAge, 0.0, 1.0);

  float n = fbm(p * 3.8 + vec2(uSeed * 7.1, -t * 3.1));
  float rWarped = r - (n - 0.5) * (0.30 + 0.18 * t);

  float coreRad = mix(0.08, 0.60, pow(t, 0.42));
  float coreMask = smoothstep(coreRad + 0.14, coreRad * 0.22, rWarped);
  float hotCore = exp(-r * r * (13.0 - 7.5 * t)) * (1.0 - smoothstep(0.0, 0.52, t));

  float shockR = mix(0.06, 0.96, pow(t, 0.52));
  float shock = exp(-pow((r - shockR) * 22.0, 2.0)) * (1.0 - smoothstep(0.04, 0.60, t));

  vec3 warCol = mix(vec3(0.76, 0.21, 0.05), vec3(0.96, 0.56, 0.09), n);
  warCol = mix(warCol, vec3(1.0, 0.94, 0.72), clamp(hotCore * 1.45, 0.0, 1.0));

  vec3 spiceCol = mix(vec3(0.65, 0.24, 0.92), vec3(0.95, 0.64, 0.12), n);
  spiceCol = mix(spiceCol, vec3(1.0, 0.92, 0.85), clamp(hotCore * 1.2, 0.0, 1.0));

  vec3 col = mix(warCol, spiceCol, uIsSpice);
  col += vec3(1.0, 0.85, 0.52) * (shock * 0.95);

  float fade = 1.0 - smoothstep(0.28, 1.0, t);
  float alpha = (coreMask * (0.95 - 0.3 * n) + hotCore * 1.25 + shock * 1.1) * fade;
  alpha *= (1.0 - smoothstep(0.82, 1.0, r));
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`,
    });
    const mesh = new THREE.Mesh(fireballGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, mat, uniforms };
  };

  // 2. Shader volumétrico FBM de coluna/cogumelo de fumaça ou especiaria (zero bolinhas de sprite)
  const smokeGeo = new THREE.PlaneGeometry(960, 1650);
  smokeGeo.translate(0, 825, 0);
  const makeSmokePlumeMesh = () => {
    const uniforms = {
      uAge: { value: 0 },
      uTime: { value: 0 },
      uIsSpice: { value: 0 },
      uNight: { value: 0 },
      uSeed: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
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
uniform float uAge;
uniform float uTime;
uniform float uIsSpice;
uniform float uNight;
uniform float uSeed;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.3);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  return vnoise(p) * 0.52 + vnoise(p * 2.15 + 2.3) * 0.30 + vnoise(p * 4.6 + 6.1) * 0.18;
}

void main() {
  float t = clamp(uAge, 0.0, 1.0);
  // Cresce de baixo para cima e encurva com o vento dominante de Arrakis
  float riseCap = smoothstep(0.0, 0.32, t);
  float windBend = pow(vUv.y, 1.35) * (0.28 + 0.35 * t);
  float x = (vUv.x - 0.5) * 2.0 - windBend;
  float y = vUv.y;

  // Largura afunilada no pé, abrindo em cogumelo no topo
  float capBloom = exp(-pow((y - 0.62 * riseCap) * 4.0, 2.0)) * 0.36;
  float halfWidth = mix(0.18, 0.54, y) + capBloom;
  float colMask = smoothstep(halfWidth + 0.16, halfWidth * 0.25, abs(x));

  float n1 = fbm(vec2(x * 2.6 + uSeed * 4.1, y * 4.2 - uTime * 0.32));
  float n2 = fbm(vec2(x * 5.2 - uSeed * 2.7, y * 8.4 - uTime * 0.55));
  float wisps = smoothstep(0.32, 0.78, n1 * 0.68 + n2 * 0.32);

  float riseMask = smoothstep(0.95 * riseCap + 0.06, 0.55 * riseCap, y) * smoothstep(0.0, 0.08, y);
  float fadeOut = 1.0 - smoothstep(0.52, 1.0, t);
  float bottomDisperse = smoothstep(0.0, 0.38, y + (1.0 - smoothstep(0.45, 0.95, t)));

  // Cor da pluma: fuligem escura com base iluminada pelo clarão vs melange dourada-violeta
  float baseEmber = exp(-y * 5.5) * (1.0 - smoothstep(0.0, 0.42, t));
  vec3 sootDark = mix(vec3(0.14, 0.06, 0.05), vec3(0.07, 0.02, 0.02), uNight);
  vec3 sootWarm = mix(vec3(0.44, 0.18, 0.09), vec3(0.22, 0.07, 0.05), uNight);
  vec3 warCol = mix(sootDark, sootWarm, n2) + vec3(0.95, 0.48, 0.10) * (baseEmber * 1.1);

  vec3 spiceCol = mix(vec3(0.52, 0.20, 0.74), vec3(0.92, 0.58, 0.14), n1);
  vec3 col = mix(warCol, spiceCol, uIsSpice);

  float alpha = colMask * wisps * riseMask * fadeOut * bottomDisperse * (0.78 - 0.18 * uIsSpice);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
}`,
    });
    const mesh = new THREE.Mesh(smokeGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, mat, uniforms };
  };

  // Luz pontual compartilhada iluminando as encostas das montanhas próximas na detonação
  const flashLight = new THREE.PointLight(0xF29A24, 0, 5600, 1.35);
  group.add(flashLight);

  // 3. Feixes rápidos de Lasgun + Estilhaços em linhas balísticas nítidas (1 LineSegments draw call)
  const MAX_SPARKS = 54;
  const MAX_LASGUNS = 6;
  const TOTAL_LINES = MAX_LASGUNS + MAX_SPARKS;
  const linePos = new Float32Array(TOTAL_LINES * 6);
  const lineCol = new Float32Array(TOTAL_LINES * 6);
  for (let i = 0; i < TOTAL_LINES * 6; i += 3) linePos[i + 1] = -9999;

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const lineSegments = new THREE.LineSegments(lineGeo, lineMat);
  lineSegments.frustumCulled = false;
  group.add(lineSegments);

  const lasMeta = Array.from({ length: MAX_LASGUNS }, () => ({ active: false, age: 0, maxAge: 0.35 }));
  const sparkMeta = Array.from({ length: MAX_SPARKS }, () => ({
    active: false,
    age: 0,
    maxAge: 1.5,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    r: 1,
    g: 0.6,
    b: 0.15,
  }));
  let lasCursor = 0;
  let sparkCursor = 0;

  function emitLasgun(tx, ty, tz, isRuby) {
    const slot = lasCursor;
    lasCursor = (lasCursor + 1) % MAX_LASGUNS;
    const lm = lasMeta[slot];
    lm.active = true;
    lm.age = 0;
    lm.maxAge = 0.28 + Math.random() * 0.22;

    const i6 = slot * 6;
    linePos[i6] = tx + (Math.random() - 0.5) * 1400;
    linePos[i6 + 1] = ty + 1400 + Math.random() * 900;
    linePos[i6 + 2] = tz + (Math.random() - 0.5) * 1400;
    linePos[i6 + 3] = tx;
    linePos[i6 + 4] = ty + 12;
    linePos[i6 + 5] = tz;

    const c = new THREE.Color(isRuby ? 0xFF4524 : 0xFFE5A3);
    lineCol[i6] = c.r * 0.35;
    lineCol[i6 + 1] = c.g * 0.35;
    lineCol[i6 + 2] = c.b * 0.35;
    lineCol[i6 + 3] = c.r;
    lineCol[i6 + 4] = c.g;
    lineCol[i6 + 5] = c.b;
  }

  function emitSpark(x, y, z, vx, vy, vz, maxAge, hex) {
    const slot = sparkCursor;
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
    const sm = sparkMeta[slot];
    sm.active = true;
    sm.age = 0;
    sm.maxAge = maxAge;
    sm.x = x;
    sm.y = y;
    sm.z = z;
    sm.vx = vx;
    sm.vy = vy;
    sm.vz = vz;
    const c = new THREE.Color(hex);
    sm.r = c.r;
    sm.g = c.g;
    sm.b = c.b;
  }

  // 4. Pool de 3 eventos ancorados exclusivamente nos maciços de montanhas e além deles (r = 6200..12200)
  const SLOT_COUNT = 3;
  const slots = Array.from({ length: SLOT_COUNT }, (_, idx) => ({
    fireball: makeFireballMesh(),
    smoke: makeSmokePlumeMesh(),
    active: false,
    isSpice: false,
    x: 0,
    y: 0,
    z: 0,
    scale: 1,
    age: 0,
    blastDur: 2.2,
    smokeDur: 13.0,
    cooldown: idx === 0 ? 0.6 : 4.5 + idx * 4.5,
  }));

  function pickMountainTarget(isSpice) {
    if (!isSpice && mountainFields.length > 0) {
      const outerMounts = mountainFields.filter((mt) => Math.hypot(mt.x, mt.z) >= 6600);
      const pool = outerMounts.length > 0 ? outerMounts : mountainFields;
      const mt = pool[Math.floor(Math.random() * pool.length)];
      // Pousa exclusivamente no anel externo das montanhas ou no vale atrás delas (r >= 7200)
      const outAngle = Math.atan2(mt.z, mt.x) + (Math.random() - 0.5) * 0.25;
      const pushDist = 550 + Math.random() * 1750;
      const x = mt.x + Math.cos(outAngle) * pushDist;
      const z = mt.z + Math.sin(outAngle) * pushDist;
      return { x, z, y: worldTerrainHeight(x, z) };
    }
    const angle = Math.random() * Math.PI * 2;
    const dist = 7800 + Math.random() * 4400;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    return { x, z, y: worldTerrainHeight(x, z) };
  }

  function triggerRandomEvent(slot) {
    const isSpice = Math.random() < 0.32;
    const { x, y, z } = pickMountainTarget(isSpice);
    const scale = 0.95 + Math.random() * 0.65;

    slot.active = true;
    slot.isSpice = isSpice;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.scale = scale;
    slot.age = 0;
    slot.blastDur = isSpice ? 2.6 : 2.1;
    slot.smokeDur = isSpice ? 10.5 : 13.5;

    slot.fireball.uniforms.uAge.value = 0;
    slot.fireball.uniforms.uIsSpice.value = isSpice ? 1 : 0;
    slot.fireball.uniforms.uSeed.value = Math.random() * 100;
    slot.fireball.mesh.position.set(x, y + 120 * scale, z);
    slot.fireball.mesh.scale.setScalar(scale);
    slot.fireball.mesh.visible = true;

    slot.smoke.uniforms.uAge.value = 0;
    slot.smoke.uniforms.uIsSpice.value = isSpice ? 1 : 0;
    slot.smoke.uniforms.uSeed.value = Math.random() * 100;
    slot.smoke.mesh.position.set(x, y - 20, z);
    slot.smoke.mesh.scale.setScalar(scale);
    slot.smoke.mesh.visible = true;

    flashLight.position.set(x, y + 260 * scale, z);
    flashLight.color.setHex(isSpice ? 0xE69540 : 0xF29A24);
    flashLight.intensity = 28;

    if (!isSpice) {
      const beamCount = 2 + Math.floor(Math.random() * 2);
      for (let b = 0; b < beamCount; b++) {
        emitLasgun(x + (Math.random() - 0.5) * 140, y, z + (Math.random() - 0.5) * 140, b % 2 === 0);
      }
      for (let s = 0; s < 18; s++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * 220;
        emitSpark(
          x + (Math.random() - 0.5) * 60,
          y + 35,
          z + (Math.random() - 0.5) * 60,
          Math.cos(a) * spd * scale,
          (180 + Math.random() * 280) * scale,
          Math.sin(a) * spd * scale,
          1.2 + Math.random() * 1.1,
          s % 3 === 0 ? 0xFFF1B8 : 0xF27B13
        );
      }
    }
  }

  // 5. Muralha de Tempestade Coriolis distante além das montanhas externas (r = 12800)
  const stormRadius = 12800;
  const stormGeo = new THREE.CylinderGeometry(stormRadius, stormRadius, 2100, 48, 1, true, 0, Math.PI * 0.58);
  const stormUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };
  const stormMat = new THREE.ShaderMaterial({
    uniforms: stormUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uTime;
uniform float uNight;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  float hMask = smoothstep(0.02, 0.25, vUv.y) * (1.0 - smoothstep(0.45, 0.98, vUv.y));
  float sideMask = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
  float billows = vnoise(vec2(vUv.x * 11.0 - uTime * 0.08, vUv.y * 5.0)) * 0.65
                + vnoise(vec2(vUv.x * 24.0 - uTime * 0.16, vUv.y * 11.0)) * 0.35;

  float boltClock = floor(uTime * 3.5);
  float boltRnd = hash21(vec2(boltClock, 19.7));
  float boltFlash = step(0.86, boltRnd) * fract(1.0 - uTime * 3.5);
  float boltX = hash21(vec2(boltClock, 71.3));
  float boltGlow = exp(-pow((vUv.x - boltX) * 14.0, 2.0)) * exp(-pow((vUv.y - 0.38) * 5.5, 2.0)) * boltFlash;

  vec3 dustCol = mix(vec3(0.76, 0.34, 0.12), vec3(0.32, 0.09, 0.08), uNight);
  vec3 col = dustCol * (0.65 + 0.45 * billows) + vec3(1.0, 0.85, 0.52) * (boltGlow * 2.2);
  float alpha = hMask * sideMask * (0.28 + 0.36 * billows) + boltGlow * 0.45;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
}`,
  });
  const stormMesh = new THREE.Mesh(stormGeo, stormMat);
  stormMesh.position.y = 840;
  stormMesh.frustumCulled = false;
  group.add(stormMesh);

  function update(dt, elapsed, camera, nightFactor = 0) {
    stormUniforms.uTime.value = elapsed;
    stormUniforms.uNight.value = nightFactor;
    stormMesh.rotation.y = elapsed * 0.012 + 0.28;

    if (flashLight.intensity > 0.01) {
      flashLight.intensity = Math.max(0, flashLight.intensity - dt * 36);
    }

    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!sl.active) {
        sl.cooldown -= dt;
        if (sl.cooldown <= 0) triggerRandomEvent(sl);
        continue;
      }

      sl.age += dt;
      if (sl.age < sl.blastDur) {
        sl.fireball.uniforms.uAge.value = sl.age / sl.blastDur;
        sl.fireball.mesh.lookAt(camera.position);
      } else {
        sl.fireball.mesh.visible = false;
      }

      if (sl.age < sl.smokeDur) {
        sl.smoke.uniforms.uAge.value = sl.age / sl.smokeDur;
        sl.smoke.uniforms.uTime.value = elapsed;
        sl.smoke.uniforms.uNight.value = nightFactor;
        sl.smoke.mesh.lookAt(camera.position.x, sl.smoke.mesh.position.y, camera.position.z);
      } else {
        sl.smoke.mesh.visible = false;
        sl.active = false;
        sl.cooldown = 5.5 + Math.random() * 11.0;
      }
    }

    let anyLine = false;
    for (let i = 0; i < MAX_LASGUNS; i++) {
      const lm = lasMeta[i];
      const i6 = i * 6;
      if (!lm.active) {
        linePos[i6 + 1] = -9999;
        linePos[i6 + 4] = -9999;
        continue;
      }
      lm.age += dt;
      if (lm.age >= lm.maxAge) {
        lm.active = false;
        linePos[i6 + 1] = -9999;
        linePos[i6 + 4] = -9999;
        continue;
      }
      anyLine = true;
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      const sm = sparkMeta[i];
      const i6 = (MAX_LASGUNS + i) * 6;
      if (!sm.active) {
        linePos[i6 + 1] = -9999;
        linePos[i6 + 4] = -9999;
        continue;
      }
      sm.age += dt;
      if (sm.age >= sm.maxAge) {
        sm.active = false;
        linePos[i6 + 1] = -9999;
        linePos[i6 + 4] = -9999;
        continue;
      }
      anyLine = true;
      const px = sm.x;
      const py = sm.y;
      const pz = sm.z;
      sm.vy -= 115 * dt;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.z += sm.vz * dt;
      linePos[i6] = px;
      linePos[i6 + 1] = py;
      linePos[i6 + 2] = pz;
      linePos[i6 + 3] = sm.x + sm.vx * 0.04;
      linePos[i6 + 4] = sm.y + sm.vy * 0.04;
      linePos[i6 + 5] = sm.z + sm.vz * 0.04;

      const fade = 1 - sm.age / sm.maxAge;
      lineCol[i6] = sm.r * fade * 0.4;
      lineCol[i6 + 1] = sm.g * fade * 0.4;
      lineCol[i6 + 2] = sm.b * fade * 0.4;
      lineCol[i6 + 3] = sm.r * fade;
      lineCol[i6 + 4] = sm.g * fade;
      lineCol[i6 + 5] = sm.b * fade;
    }

    lineSegments.visible = anyLine;
    if (anyLine) {
      lineGeo.attributes.position.needsUpdate = true;
      lineGeo.attributes.color.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(group);
    fireballGeo.dispose();
    smokeGeo.dispose();
    slots.forEach((sl) => {
      sl.fireball.mat.dispose();
      sl.smoke.mat.dispose();
    });
    lineGeo.dispose();
    lineMat.dispose();
    stormGeo.dispose();
    stormMat.dispose();
  }

  return { update, dispose };
}
