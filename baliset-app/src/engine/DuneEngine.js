import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DUST_COUNT,
  DUNE_TYPES,
  HORIZON_COLOR,
  MAX_WORM_CRATERS,
  PALETTE,
  SHADOW_SPAN,
  SUN_DIR_COMPONENTS,
  WIND_COUNT,
} from './constants.js';
import { makeDuneField, pickBalancedMorphology, spiral } from './dunes.js';
import { clamp, groundHeight, hash, rand, smoothstep } from './noise.js';
import { createHarvesterAssets, createHarvesterSystem } from './harvesters.js';
import { createHeighlinerSystem } from './heighliner.js';
import { createHorizonEventsSystem } from './horizonEvents.js';
import { createCarryallFleet } from './carryalls.js';
import { createDustDevilSystem } from './dustDevils.js';
import { createOrnithopterAssets, createOrnithopterFleet } from './ornithopters.js';
import {
  clearGroup,
  createDormantSquallForSong,
  createFremenOutpost,
  createOutpostAssets,
  createSpiceMistForSong,
  createThumperMarker,
} from './outposts.js';
import { createDesertMaterial, createDustCloudTexture, createSkyDome, makeSoftDustMaterial } from './sky.js';
import { createFremenRouteSystem, createRouteAssets } from './routes.js';
import { createSietchAssets, createSietchForMesa } from './sietches.js';
import { createSolarState, DEFAULT_SOLAR_HOUR, evaluateSolarState } from './solar.js';
import { createTerrainSystem } from './terrain.js';
import { createSandwormInstance, createWormAssets, updateSandworm } from './worms.js';
import { createYardangSystem } from './yardangs.js';

export function createDuneEngine(container, callbacks = {}) {
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(width, height);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const horizon = new THREE.Color(HORIZON_COLOR);
  scene.background = new THREE.Color(PALETTE.wine);
  scene.fog = new THREE.FogExp2(horizon, 0.000068);

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.6, 38000);
  camera.position.set(0, 150, 310);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.58;
  controls.panSpeed = 0.82;
  controls.zoomSpeed = 1.18;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.minDistance = 6;
  controls.maxDistance = 8200;
  controls.maxPolarAngle = 1.49;
  controls.target.set(0, 0, 0);
  controls.screenSpacePanning = false;

  const solarState = createSolarState();
  let solarHour = DEFAULT_SOLAR_HOUR;
  let solarAuto = false;
  let lastReportedHour = solarHour;
  evaluateSolarState(solarHour, solarState);

  const hemiLight = new THREE.HemisphereLight(solarState.hemiSkyColor, solarState.hemiGroundColor, solarState.hemiIntensity);
  scene.add(hemiLight);

  const sun = new THREE.DirectionalLight(solarState.keyLightColor, solarState.keyLightIntensity);
  sun.position.copy(solarState.keyLightDir).multiplyScalar(2200);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 200;
  sun.shadow.camera.far = 4800;
  sun.shadow.camera.left = -SHADOW_SPAN;
  sun.shadow.camera.right = SHADOW_SPAN;
  sun.shadow.camera.top = SHADOW_SPAN;
  sun.shadow.camera.bottom = -SHADOW_SPAN;
  sun.shadow.bias = -0.00055;
  sun.shadow.normalBias = 0.65;
  scene.add(sun);
  scene.add(sun.target);

  const fillLight = new THREE.DirectionalLight(solarState.fillColor, solarState.fillIntensity);
  fillLight.position.set(760, 260, 640);
  scene.add(fillLight);
  scene.add(fillLight.target);

  // Céu, material do deserto e terreno
  const sky = createSkyDome(solarState.sunDir);
  scene.add(sky.skyMesh);

  const worldSeed = callbacks.worldSeed || 0;
  const desert = createDesertMaterial(solarState.sunDir);
  const terrain = createTerrainSystem(scene, desert.desertMaterial, worldSeed);

  const dustCloudTex = createDustCloudTexture();

  // Poeira atmosférica global
  const dustGeo = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustVel = [];
  const dustRand = rand(991);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = (dustRand() - 0.5) * 3200;
    dustPositions[i * 3 + 1] = 2 + dustRand() * 68;
    dustPositions[i * 3 + 2] = (dustRand() - 0.5) * 3200;
    dustVel.push(0.06 + dustRand() * 0.14);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = makeSoftDustMaterial(dustCloudTex, 0xF2A81D, 3.2, 0.14);
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  // Sistemas vivos: Thumpers, Fremen, Sietches, Shai-Hulud, Ornithopters e Plumas de Vento
  const outpostAssets = createOutpostAssets();
  const routeAssets = createRouteAssets();
  const routeSystem = createFremenRouteSystem(scene, routeAssets);
  const harvesterAssets = createHarvesterAssets();
  const harvesterSystem = createHarvesterSystem(scene, harvesterAssets, dustCloudTex);
  const sietchAssets = createSietchAssets();
  const sietchGroups = [];
  const wormAssets = createWormAssets();
  const isRockBlocked = (wx, wz) => terrain.isPointNearMesa(wx, wz, 55);
  const roamingWorm = createSandwormInstance(wormAssets, dustCloudTex, terrain.worldTerrainHeight, null, 4.2, isRockBlocked);
  scene.add(roamingWorm.group);
  const elderWorm = createSandwormInstance(wormAssets, dustCloudTex, terrain.worldTerrainHeight, null, 7.6, isRockBlocked, {
    isElder: true,
    minDist: 10300,
    maxDist: 11400,
  });
  scene.add(elderWorm.group);
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    window.__BALISET_DEBUG__ = { camera, controls, elderWorm, roamingWorm };
  }

  const ornithopterAssets = createOrnithopterAssets();
  const ornithopterFleet = createOrnithopterFleet(scene, ornithopterAssets);
  const heighlinerSystem = createHeighlinerSystem(scene);
  const horizonEvents = createHorizonEventsSystem(scene, terrain.worldTerrainHeight, terrain.getMountains());
  const carryallFleet = createCarryallFleet(scene, worldSeed);
  const yardangSystem = createYardangSystem(scene, worldSeed);
  const dustDevilSystem = createDustDevilSystem(scene, dustCloudTex, worldSeed);

  // Sistema global de plumas de areia sopradas pelo vento a partir das cristas reais
  const windPos = new Float32Array(WIND_COUNT * 3);
  const windVel = new Float32Array(WIND_COUNT * 3);
  const windLife = new Float32Array(WIND_COUNT);
  const windSeed = new Float32Array(WIND_COUNT);
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  windGeo.setAttribute('aLife', new THREE.BufferAttribute(windLife, 1));
  const windMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTex: { value: dustCloudTex },
      uColor: { value: new THREE.Color(PALETTE.orange) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.8) },
    },
    vertexShader: `
attribute float aLife;
varying float vAlpha;
varying float vRot;
uniform float uPixelRatio;
void main(){
 vAlpha=sin(clamp(aLife,0.0,1.0)*3.14159265)*0.24;
 vRot=position.x*0.31+position.z*0.47;
 vec4 mvPosition=modelViewMatrix*vec4(position,1.0);
 gl_PointSize=clamp((4.5+sin(aLife*3.14159)*4.2)*uPixelRatio*(240.0/max(-mvPosition.z,16.0)),2.0,15.0);
 gl_Position=projectionMatrix*mvPosition;
}`,
    fragmentShader: `
uniform sampler2D uTex;
uniform vec3 uColor;
varying float vAlpha;
varying float vRot;
void main(){
 vec2 c=gl_PointCoord-vec2(0.5);
 float cs=cos(vRot),sn=sin(vRot);
 vec2 uv=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs)+vec2(0.5);
 float a=texture2D(uTex,clamp(uv,0.0,1.0)).a;
 if(a<0.02)discard;
 gl_FragColor=vec4(uColor,vAlpha*a);
}`,
  });
  const windPlumes = new THREE.Points(windGeo, windMat);
  windPlumes.frustumCulled = false;
  scene.add(windPlumes);

  let windSources = [[0, 2, 0]];
  let windInitialized = false;

  function rebuildWindSources(songList) {
    windSources = [];
    for (const s of songList) {
      if (!s.heightField) continue;
      for (const [cx, cz] of s.heightField.crestSamples()) {
        const wx = s.x + cx;
        const wz = s.z + cz;
        windSources.push([wx, terrain.worldTerrainHeight(wx, wz), wz]);
      }
    }
    if (!windSources.length) windSources.push([0, 2, 0]);
  }

  function spawnWindParticle(i, randomAge = false) {
    const src = windSources[i % windSources.length];
    windPos[i * 3] = src[0] + (Math.random() - 0.5) * 14;
    windPos[i * 3 + 1] = src[1] + 0.2 + Math.random() * 1.1;
    windPos[i * 3 + 2] = src[2] + (Math.random() - 0.5) * 14;
    const spd = 9 + Math.random() * 11;
    windVel[i * 3] = 0.72 * spd + (Math.random() - 0.5) * 2.5;
    windVel[i * 3 + 1] = 0.4 + Math.random() * 1.6;
    windVel[i * 3 + 2] = 0.69 * spd + (Math.random() - 0.5) * 2.5;
    windLife[i] = randomAge ? Math.random() : 0;
    windSeed[i] = 0.32 + Math.random() * 0.45;
  }

  // Estado interno das músicas sincronizadas com o React
  const engineSongs = new Map();
  let orderedSongs = [];
  const labelElements = new Map();

  let selectedId = null;
  let currentPassageIndex = -1;
  let playTime = 0;
  let playing = false;
  let speed = 1;
  let bpm = 120;
  let metronomeActive = false;
  let fly = null;

  // Estado cinemático da abertura em close no Thumper (ARRIVING AT ARRAKIS)
  let introActive = false;
  let introMark = null;
  let heroThumper = null;
  let introHeroWorld = new THREE.Vector3();
  let introCamBase = new THREE.Vector3();
  let introTargetBase = new THREE.Vector3();
  let introSideDir = new THREE.Vector3(1, 0, 0);
  let introFwdDir = new THREE.Vector3(0, 0, -1);
  let introElapsed = 0;
  let introLastBeatIdx = -1;
  let introShockElapsed = -1;
  let readyNotified = false;
  const INTRO_SOLAR_HOUR = 17.28;

  function setShadowFrustumSpan(span) {
    sun.shadow.camera.left = -span;
    sun.shadow.camera.right = span;
    sun.shadow.camera.top = span;
    sun.shadow.camera.bottom = -span;
    sun.shadow.camera.updateProjectionMatrix();
  }

  function setupIntroPose(preserveTiming = false) {
    // Usa duna natural ativa (nunca bloqueada por músicas/mesas) independente do repertório do usuário
    const introDune = terrain.getIntroDune();
    const activeDunes = terrain.getActiveDecorDunes ? terrain.getActiveDecorDunes() : terrain.getDecorDunes();
    const sources = introDune
      ? [{ x: introDune.x, z: introDune.z, field: introDune.field }]
      : activeDunes.slice(0, 6).map((d) => ({ x: d.x, z: d.z, field: d.field }));
    if (!sources.length) {
      introActive = false;
      focusOverview(false);
      return;
    }

    // Avalia Sol de fim de tarde para posicionar o disco solar logo acima das montanhas no centro
    const introSolarTmp = createSolarState();
    evaluateSolarState(INTRO_SOLAR_HOUR, introSolarTmp);
    const fwd = new THREE.Vector3(introSolarTmp.sunDir.x, 0, introSolarTmp.sunDir.z).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();

    // Busca puramente analítica (<0.3ms) sem raycasts no loop
    const sampleNormalY = (wx, wz) => {
      const hx = terrain.worldTerrainHeight(wx + 1.2, wz) - terrain.worldTerrainHeight(wx - 1.2, wz);
      const hz = terrain.worldTerrainHeight(wx, wz + 1.2) - terrain.worldTerrainHeight(wx, wz - 1.2);
      return 2.4 / Math.hypot(hx, 2.4, hz);
    };

    let bestSpot = null;
    let bestScore = -Infinity;

    for (const src of sources) {
      const baseSpots = src.field.crestSamples ? src.field.crestSamples() : [[0, 0]];
      for (const [cx, cz] of baseSpots) {
        for (let ox = -8; ox <= 8; ox += 4) {
          for (let oz = -8; oz <= 8; oz += 4) {
            const wx = src.x + cx + ox;
            const wz = src.z + cz + oz;
            const ny = sampleNormalY(wx, wz);
            if (ny < 0.86) continue;

            const h = terrain.worldTerrainHeight(wx, wz);
            const camX = wx - fwd.x * 5.6 + right.x * 1.95;
            const camZ = wz - fwd.z * 5.6 + right.z * 1.95;
            const camY = terrain.worldTerrainHeight(camX, camZ);
            const midCam = terrain.worldTerrainHeight((wx + camX) * 0.5, (wz + camZ) * 0.5);
            const camFwd2 = terrain.worldTerrainHeight(camX + fwd.x * 2.5, camZ + fwd.z * 2.5);
            const camFwd4 = terrain.worldTerrainHeight(camX + fwd.x * 4.8, camZ + fwd.z * 4.8);
            const nearFront = terrain.worldTerrainHeight(wx + fwd.x * 3.5, wz + fwd.z * 3.5);
            const rightFront = terrain.worldTerrainHeight(wx + fwd.x * 6 + right.x * 3.8, wz + fwd.z * 6 + right.z * 3.8);
            const midFront = terrain.worldTerrainHeight(wx + fwd.x * 14, wz + fwd.z * 14);
            const farFront = terrain.worldTerrainHeight(wx + fwd.x * 38, wz + fwd.z * 38);

            const camFloorMax = Math.max(camY, camFwd2, camFwd4);
            const lineClear =
              midCam <= h + 0.05 &&
              camFloorMax <= h + 0.25 &&
              nearFront <= h - 0.05 &&
              rightFront <= h - 0.15;
            if (!lineClear) continue;

            const dropFront = Math.min(10, h - midFront) * 1.9 + Math.min(20, h - farFront) * 1.1;
            const camSlopeOk = camFloorMax <= h + 0.1 ? 10.0 : -12.0;
            const mesaPenalty = terrain.isPointNearMesa(wx, wz, 18) ? -25.0 : 0;
            const score = h * 0.75 + dropFront + ny * 12.0 + camSlopeOk + mesaPenalty;

            if (score > bestScore) {
              bestScore = score;
              bestSpot = { wx, wz, sandY: h, camYGround: camFloorMax };
            }
          }
        }
      }
    }

    if (!bestSpot) {
      introActive = false;
      focusOverview(false);
      heighlinerSystem.triggerFoldArrival();
      return;
    }

    // Raycast pontual por ponto para colar o Thumper perfeitamente no triângulo da areia mesmo em bordas de chunk
    const { wx, wz, sandY, camYGround } = bestSpot;
    const groundRay = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);
    const snapRenderedY = (rx, rz, fallback) => {
      const chMesh = terrain.getChunkMeshAt(rx, rz);
      if (!chMesh) return fallback;
      chMesh.updateMatrixWorld();
      groundRay.set(new THREE.Vector3(rx, 400, rz), downDir);
      const hits = groundRay.intersectObject(chMesh, false);
      return hits.length ? hits[0].point.y : fallback;
    };

    const centerY = snapRenderedY(wx, wz, sandY);
    const collarMinY = Math.min(
      centerY,
      snapRenderedY(wx + 0.35, wz, centerY),
      snapRenderedY(wx - 0.35, wz, centerY),
      snapRenderedY(wx, wz + 0.35, centerY),
      snapRenderedY(wx, wz - 0.35, centerY)
    );

    if (heroThumper) {
      clearGroup(heroThumper.root, scene);
      heroThumper = null;
    }

    heroThumper = createThumperMarker(outpostAssets, wx, collarMinY - 0.18, wz, 1.35);
    scene.add(heroThumper.root);
    introMark = heroThumper;
    introHeroWorld.set(wx, heroThumper.root.position.y, wz);

    introFwdDir.copy(fwd);
    introSideDir.copy(right);

    const camX = wx - fwd.x * 5.6 + right.x * 1.95;
    const camZ = wz - fwd.z * 5.6 + right.z * 1.95;
    const camY = Math.max(introHeroWorld.y + 1.48, camYGround + 1.0);

    introCamBase.set(camX, camY, camZ);
    const lookDir = fwd.clone().setY(0.018).normalize();
    introTargetBase.copy(introCamBase).addScaledVector(lookDir, 28);

    introActive = true;
    if (!preserveTiming) {
      introElapsed = 0.34;
      introLastBeatIdx = -1;
      introShockElapsed = 0.04;
      heroThumper.triggerImpact();
    }
    controls.enabled = false;
    fly = null;

    camera.position.copy(introCamBase);
    camera.lookAt(introTargetBase);
    setShadowFrustumSpan(18);
  }

  function finishIntro() {
    if (!introActive) return;
    introActive = false;
    introMark = null;
    controls.target.copy(introCamBase).addScaledVector(introFwdDir, 12);
    controls.enabled = true;
    controls.update();
    setShadowFrustumSpan(SHADOW_SPAN);
    focusOverview(true);
    heighlinerSystem.triggerFoldArrival();
  }

  function syncSietches() {
    while (sietchGroups.length) {
      clearGroup(sietchGroups.pop(), scene);
    }
    const mesas = terrain.getMesas();
    for (let i = 0; i < mesas.length; i++) {
      const sg = createSietchForMesa(sietchAssets, mesas[i], terrain.worldTerrainHeight);
      scene.add(sg);
      sietchGroups.push(sg);
    }
  }

  function attachDormantEffects(s, group, stagger = false) {
    if (s.forgotten > 0) {
      s.squall = createDormantSquallForSong(s, dustCloudTex, terrain.worldTerrainHeight);
      group.add(s.squall.group);
      const initT = stagger ? 3.8 + (s.seed % 14) : 4.4;
      s.worm = createSandwormInstance(wormAssets, dustCloudTex, terrain.worldTerrainHeight, s, initT, isRockBlocked);
      group.add(s.worm.group);
    } else {
      s.squall = null;
      s.worm = null;
    }
  }

  function buildSongEntity(s, refresh = true) {
    const prevBounds = s.bounds || null;
    if (s.group) clearGroup(s.group, scene);

    s.seed = s.duneSeed || hash(s.title);
    s.maturity = clamp(s.minutes / 360, 0, 1);
    s.forgotten = clamp((s.ago - 10) / 55, 0, 1);
    s.R = 40 + s.maturity * 30;
    s.H = 16 + s.maturity * 22;
    s.morphology = s.morphology || DUNE_TYPES[s.seed % DUNE_TYPES.length];
    s.heightField = makeDuneField(s.seed, s.R, s.H, s.maturity, s.x, s.z, s.morphology, s.forgotten);
    s.mastered = s.minutes >= 120 && s.ago < 7;

    const group = new THREE.Group();
    s.marks = [];
    const anchors = s.heightField.anchors(s.passages.length);
    s.passages.forEach((pass, i) => {
      const [x, z] = anchors[i];
      const y = s.heightField(x, z);
      const sink = s.forgotten * 0.2;
      const thumper = createThumperMarker(outpostAssets, x, y - 0.04 - sink, z);
      if (s.forgotten > 0.08) {
        const tiltSeed = (((s.seed + i * 71) % 100) / 100) - 0.5;
        thumper.root.rotation.z = tiltSeed * s.forgotten * 0.48;
        thumper.root.rotation.x = -tiltSeed * 0.6 * s.forgotten * 0.42;
      }
      group.add(thumper.root);
      s.marks.push(thumper);
    });

    group.position.set(s.x, 0, s.z);
    s.group = group;
    scene.add(group);

    let mesasChanged = false;
    if (refresh) {
      mesasChanged = terrain.rebuildFieldIndex(orderedSongs);
      terrain.refreshGround(orderedSongs, s, prevBounds);
      if (mesasChanged) {
        syncSietches();
        if (roamingWorm.pathHitsRock()) roamingWorm.pickTarget();
        if (elderWorm.pathHitsRock()) elderWorm.pickTarget();
        for (const os of orderedSongs) {
          if (os.worm && os.worm.pathHitsRock()) os.worm.pickTarget();
        }
      }
    }

    if (terrain.isStaticIndexed()) {
      if (s.mastered) {
        s.outpost = createFremenOutpost(outpostAssets, s, terrain.worldTerrainHeight);
        group.add(s.outpost);
        s.spiceMist = createSpiceMistForSong(s, dustCloudTex);
        group.add(s.spiceMist.pts);
      } else {
        s.outpost = null;
        s.spiceMist = null;
      }
      attachDormantEffects(s, group, false);
      rebuildWindSources(orderedSongs);
      routeSystem.sync(orderedSongs, terrain.getMesas(), terrain.sampleTerrainInfo, terrain.worldTerrainHeight);
      harvesterSystem.sync(orderedSongs, routeSystem.getRoutes(), terrain.getMesas());
      ornithopterFleet.sync(orderedSongs, harvesterSystem.getEscortTargets());
      yardangSystem.sync(orderedSongs, terrain.getMesas(), terrain.worldTerrainHeight, terrain.getIntroDune());
    } else {
      s.outpost = null;
      s.spiceMist = null;
      s.squall = null;
      s.worm = null;
    }
  }

  function findFreeSongSpot(startIdx, placedList) {
    const mesas = terrain.getMesas();
    for (let k = startIdx; k < startIdx + 240; k++) {
      const [cx, cz] = spiral(k);
      let ok = true;
      for (let i = 0; i < placedList.length; i++) {
        const p = placedList[i];
        if (Math.hypot(cx - p.x, cz - p.z) < 420) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (let i = 0; i < mesas.length; i++) {
          const m = mesas[i];
          if (Math.hypot(cx - m.x, cz - m.z) < m.limit + 70 * 4.2 + 160) {
            ok = false;
            break;
          }
        }
      }
      if (ok) return [cx, cz];
    }
    return spiral(startIdx);
  }

  function planNewSongSpot(title) {
    const existing = orderedSongs.map((s) => ({ x: s.x, z: s.z }));
    const [x, z] = findFreeSongSpot(existing.length, existing);
    return { x, z, duneSeed: hash(title) };
  }

  function syncSongs(reactSongs, changedSongId = null) {
    const incomingIds = new Set(reactSongs.map((s) => s.id));
    const removedBounds = [];
    for (const [id, es] of engineSongs.entries()) {
      if (!incomingIds.has(id)) {
        if (es.bounds) removedBounds.push(es.bounds);
        if (es.group) clearGroup(es.group, scene);
        engineSongs.delete(id);
      }
    }

    const isInitial = !terrain.isStaticIndexed();

    const placedSoFar = [];
    orderedSongs = reactSongs.map((rs, idx) => {
      let es = engineSongs.get(rs.id);
      const isNew = !es;
      if (!es) {
        const [sx, sz] = rs.x !== undefined && rs.z !== undefined ? [rs.x, rs.z] : findFreeSongSpot(idx, placedSoFar);
        es = {
          id: rs.id,
          title: rs.title,
          artist: rs.artist,
          minutes: rs.minutes,
          ago: rs.ago,
          dur: rs.dur,
          duneSeed: rs.duneSeed || hash(rs.title),
          morphology: rs.morphology || pickBalancedMorphology(rs.title, reactSongs.slice(0, idx)),
          passages: rs.passages || [],
          x: sx,
          z: sz,
        };
        engineSongs.set(rs.id, es);
      } else {
        es.title = rs.title;
        es.artist = rs.artist;
        es.minutes = rs.minutes;
        es.ago = rs.ago;
        es.dur = rs.dur;
        es.morphology = rs.morphology || es.morphology;
        es.passages = rs.passages || [];
      }
      placedSoFar.push(es);
      return { es, isNew };
    });

    const listOnly = orderedSongs.map((o) => o.es);
    if (isInitial) {
      orderedSongs = listOnly;
      orderedSongs.forEach((es) => buildSongEntity(es, false));
      terrain.rebuildFieldIndex(orderedSongs);
      terrain.refreshGround(orderedSongs);
      syncSietches();
      if (roamingWorm.pathHitsRock()) roamingWorm.pickTarget();
      if (elderWorm.pathHitsRock()) elderWorm.pickTarget();
      orderedSongs.forEach((es) => {
        if (es.mastered && !es.outpost) {
          es.outpost = createFremenOutpost(outpostAssets, es, terrain.worldTerrainHeight);
          es.group.add(es.outpost);
          es.spiceMist = createSpiceMistForSong(es, dustCloudTex);
          es.group.add(es.spiceMist.pts);
        }
        if (es.forgotten > 0 && !es.squall) {
          attachDormantEffects(es, es.group, true);
        }
      });
      rebuildWindSources(orderedSongs);
      routeSystem.sync(orderedSongs, terrain.getMesas(), terrain.sampleTerrainInfo, terrain.worldTerrainHeight);
      harvesterSystem.sync(orderedSongs, routeSystem.getRoutes(), terrain.getMesas());
      ornithopterFleet.sync(orderedSongs, harvesterSystem.getEscortTargets());
      yardangSystem.sync(orderedSongs, terrain.getMesas(), terrain.worldTerrainHeight, terrain.getIntroDune());
      if (!windInitialized) {
        windInitialized = true;
        for (let i = 0; i < WIND_COUNT; i++) spawnWindParticle(i, true);
      }
    } else {
      const items = orderedSongs;
      orderedSongs = listOnly;
      items.forEach(({ es, isNew }) => {
        if (isNew || es.id === changedSongId) {
          buildSongEntity(es, true);
        }
      });
      if (removedBounds.length > 0) {
        const union = removedBounds.reduce(
          (acc, b) => ({
            minX: Math.min(acc.minX, b.minX),
            maxX: Math.max(acc.maxX, b.maxX),
            minZ: Math.min(acc.minZ, b.minZ),
            maxZ: Math.max(acc.maxZ, b.maxZ),
          }),
          { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
        );
        const mesasChanged = terrain.rebuildFieldIndex(orderedSongs);
        terrain.refreshGround(orderedSongs, { bounds: union }, null);
        if (mesasChanged) syncSietches();
        rebuildWindSources(orderedSongs);
        routeSystem.sync(orderedSongs, terrain.getMesas(), terrain.sampleTerrainInfo, terrain.worldTerrainHeight);
        harvesterSystem.sync(orderedSongs, routeSystem.getRoutes(), terrain.getMesas());
        ornithopterFleet.sync(orderedSongs, harvesterSystem.getEscortTargets());
        yardangSystem.sync(orderedSongs, terrain.getMesas(), terrain.worldTerrainHeight, terrain.getIntroDune());
      }
      if (introActive) {
        setupIntroPose(true);
      } else if (heroThumper) {
        const groundAtHero = terrain.worldTerrainHeight(introHeroWorld.x, introHeroWorld.z);
        if (Math.abs(heroThumper.root.position.y - (groundAtHero - 0.18)) > 0.4) {
          heroThumper.root.position.y = groundAtHero - 0.18;
          introHeroWorld.y = heroThumper.root.position.y;
        }
      }
    }
  }

  function flyTo(s) {
    const d = s.R * 2.95;
    fly = {
      position: new THREE.Vector3(s.x + d * 0.72, Math.max(s.H + 16, d * 0.72), s.z + d * 0.88),
      target: new THREE.Vector3(s.x, s.H * 0.22, s.z),
    };
  }

  function overviewPose() {
    if (!orderedSongs.length) {
      return { position: new THREE.Vector3(0, 275, 760), target: new THREE.Vector3(0, 125, -240) };
    }
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const s of orderedSongs) {
      const extent = { barchan: 3.25, seif: 3.85, transverse: 4.15, parabolic: 3.45, draa: 4.15 }[s.morphology] || 4.0;
      const r = (s.R || 55) * extent;
      minX = Math.min(minX, s.x - r);
      maxX = Math.max(maxX, s.x + r);
      minZ = Math.min(minZ, s.z - r);
      maxZ = Math.max(maxZ, s.z + r);
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(260, maxX - minX);
    const spanZ = Math.max(260, maxZ - minZ);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const distance = Math.max(spanX / (2 * tan * camera.aspect), spanZ / (2 * tan)) * 1.08 + 55;
    const direction = new THREE.Vector3(0.3, 0.43, 1).normalize();
    const target = new THREE.Vector3(cx, 0, cz);
    return { position: target.clone().add(direction.multiplyScalar(distance)), target };
  }

  function focusOverview(animate = true) {
    const pose = overviewPose();
    if (animate) {
      fly = { position: pose.position, target: pose.target };
    } else {
      fly = null;
      camera.position.copy(pose.position);
      controls.target.copy(pose.target);
      controls.update();
    }
  }

  function selectSong(songId, shouldFly = true) {
    selectedId = songId;
    if (songId && shouldFly) {
      const es = engineSongs.get(songId);
      if (es) flyTo(es);
    }
  }

  function setPlayback(state) {
    if (state.playing !== undefined) playing = state.playing;
    if (state.speed !== undefined) speed = state.speed;
    if (state.currentPassageIndex !== undefined) currentPassageIndex = state.currentPassageIndex;
    if (state.time !== undefined) playTime = state.time;
    if (state.bpm !== undefined) bpm = state.bpm;
    if (state.metronomeActive !== undefined) metronomeActive = state.metronomeActive;
  }

  function setLabelElement(id, el) {
    if (el) labelElements.set(id, el);
    else labelElements.delete(id);
  }

  function applySolarToScene(hourOverride = null) {
    evaluateSolarState(hourOverride !== null ? hourOverride : solarHour, solarState);
    sun.color.copy(solarState.keyLightColor);
    sun.intensity = solarState.keyLightIntensity;
    hemiLight.color.copy(solarState.hemiSkyColor);
    hemiLight.groundColor.copy(solarState.hemiGroundColor);
    hemiLight.intensity = solarState.hemiIntensity;
    fillLight.color.copy(solarState.fillColor);
    fillLight.intensity = solarState.fillIntensity;

    scene.background.copy(solarState.backgroundColor);
    scene.fog.color.copy(solarState.horizonColor);
    scene.fog.density = solarState.fogDensity;
    renderer.toneMappingExposure = solarState.exposure;

    sky.skyUniforms.uSunDir.value.copy(solarState.sunDir);
    sky.skyUniforms.uMoon1Dir.value.copy(solarState.moon1Dir);
    sky.skyUniforms.uMoon2Dir.value.copy(solarState.moon2Dir);
    sky.skyUniforms.uDayFactor.value = solarState.dayFactor;
    sky.skyUniforms.uNightFactor.value = solarState.nightFactor;
    sky.skyUniforms.uNoonFactor.value = solarState.noonFactor;
    sky.skyUniforms.uColHorizon.value.copy(solarState.horizonColor);

    desert.desertUniforms.uSunDir.value.copy(solarState.sunDir);
    desert.desertUniforms.uLightDir.value.copy(solarState.keyLightDir);
    desert.desertUniforms.uDayFactor.value = solarState.dayFactor;
    desert.desertUniforms.uNightFactor.value = solarState.nightFactor;
    desert.desertUniforms.uNoonFactor.value = solarState.noonFactor;

    sietchAssets.amberSlitMat.emissiveIntensity = 0.85 + solarState.nightFactor * 1.45;
    routeSystem.updateNightFactor(solarState.nightFactor);
  }

  function setSolarCycle({ hour, auto } = {}) {
    if (typeof hour === 'number' && !Number.isNaN(hour)) {
      solarHour = ((hour % 24) + 24) % 24;
      lastReportedHour = solarHour;
    }
    if (typeof auto === 'boolean') {
      solarAuto = auto;
    }
    applySolarToScene();
  }

  const onControlsStart = () => {
    fly = null;
  };
  controls.addEventListener('start', onControlsStart);

  // Clique em qualquer duna para selecionar; raymarch com refinamento binário contra o terreno.
  let pointerDown = null;
  const onPointerDown = (e) => {
    pointerDown = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e) => {
    if (!pointerDown || Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 5) {
      pointerDown = null;
      return;
    }
    pointerDown = null;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1), camera);
    const ro = ray.ray.origin;
    const rd = ray.ray.direction;
    const point = new THREE.Vector3();
    let tLow = 0,
      tHigh = 0,
      hit = false;
    for (let dist = 8; dist <= 9500; dist += 14) {
      point.copy(ro).addScaledVector(rd, dist);
      const y = terrain.worldTerrainHeight(point.x, point.z);
      if (point.y <= y) {
        tHigh = dist;
        tLow = Math.max(0, dist - 14);
        hit = true;
        break;
      }
    }
    if (!hit) return;
    for (let i = 0; i < 8; i++) {
      const mid = (tLow + tHigh) * 0.5;
      point.copy(ro).addScaledVector(rd, mid);
      if (point.y <= terrain.worldTerrainHeight(point.x, point.z)) tHigh = mid;
      else tLow = mid;
    }
    point.copy(ro).addScaledVector(rd, (tLow + tHigh) * 0.5);
    let chosen = null;
    let bestLift = 1.8;
    for (const s of orderedSongs) {
      const lift = s.heightField(point.x - s.x, point.z - s.z) - groundHeight(point.x, point.z);
      if (lift > bestLift) {
        bestLift = lift;
        chosen = s;
      }
    }
    if (chosen && callbacks.onSelectSong) {
      callbacks.onSelectSong(chosen.id);
    }
  };
  const onContextMenu = (e) => e.preventDefault();
  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  const projected = new THREE.Vector3();
  const sunTargetSnapped = new THREE.Vector3();
  const _frustum = new THREE.Frustum();
  const _projScreenMatrix = new THREE.Matrix4();
  let elapsed = 0;
  let frameIdx = 0;
  let rafId = 0;
  let disposed = false;

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    frameIdx++;

    desert.desertUniforms.uTime.value = elapsed;
    sky.skyUniforms.uTime.value = elapsed;

    if (solarAuto) {
      solarHour = (solarHour + dt * 0.45) % 24;
      if (Math.abs(solarHour - lastReportedHour) >= 0.04 || solarHour < lastReportedHour) {
        lastReportedHour = solarHour;
        if (callbacks.onSolarHourUpdate) callbacks.onSolarHourUpdate(solarHour);
      }
    }
    applySolarToScene(introActive ? INTRO_SOLAR_HOUR : null);
    if (introActive) {
      // Rebote quente da areia iluminando diretamente a frente do Thumper contra o Sol de fundo
      fillLight.color.setHex(0xF6B05C);
      fillLight.intensity = 1.9;
      fillLight.position.copy(introCamBase).addScaledVector(introSideDir, 2.5).add(new THREE.Vector3(0, 2.8, 0));
      fillLight.target.position.copy(introHeroWorld).add(new THREE.Vector3(0, 1.2, 0));
      fillLight.target.updateMatrixWorld();
    } else {
      fillLight.position.set(760, 260, 640);
      fillLight.target.position.set(0, 0, 0);
      fillLight.target.updateMatrixWorld();
    }

    if (introActive && introMark) {
      introElapsed += dt;
      // Leve drift horizontal mantendo o Sol centralizado e o Thumper na esquerda (sem OrbitControls clampando o ângulo!)
      const drift = Math.min(1, introElapsed / 3.4);
      camera.position
        .copy(introCamBase)
        .addScaledVector(introFwdDir, drift * 0.25);
      camera.lookAt(introTargetBase);
    } else {
      if (fly) {
        const k = 1 - Math.exp(-4.4 * dt);
        camera.position.lerp(fly.position, k);
        controls.target.lerp(fly.target, k);
        if (camera.position.distanceTo(fly.position) < 0.35) fly = null;
      }
      controls.update();

      // Mantém alvo e câmera dentro do último círculo externo de montanhas (permite cruzar o primeiro anel, barra sair do mapa)
      const maxTargetR = 11400;
      const tr = Math.hypot(controls.target.x, controls.target.z);
      if (tr > maxTargetR) {
        const s = maxTargetR / tr;
        controls.target.x *= s;
        controls.target.z *= s;
      }
      controls.target.y = Math.max(-20, Math.min(950, controls.target.y));

      const maxCamR = 12600;
      const cr = Math.hypot(camera.position.x, camera.position.z);
      if (cr > maxCamR) {
        const s = maxCamR / cr;
        camera.position.x *= s;
        camera.position.z *= s;
      }
      const floorCamY = terrain.worldTerrainHeight(camera.position.x, camera.position.z) + 4.5;
      if (camera.position.y < floorCamY) camera.position.y = floorCamY;
      if (camera.position.y > 2400) camera.position.y = 2400;
    }
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
    sky.skyMesh.position.copy(camera.position);

    if (introActive && introMark) {
      sunTargetSnapped.copy(introHeroWorld);
      sun.target.position.copy(introHeroWorld);
      sun.position.copy(introHeroWorld).addScaledVector(solarState.keyLightDir, 420);
      sun.target.updateMatrixWorld();
      terrain.updateShadowCulling(introHeroWorld.x, introHeroWorld.z, 260);
    } else {
      const snap = 32;
      sunTargetSnapped.set(Math.round(controls.target.x / snap) * snap, 0, Math.round(controls.target.z / snap) * snap);
      sun.target.position.copy(sunTargetSnapped);
      sun.position.copy(sunTargetSnapped).addScaledVector(solarState.keyLightDir, 2200);
      sun.target.updateMatrixWorld();
      terrain.updateShadowCulling(sunTargetSnapped.x, sunTargetSnapped.z, SHADOW_SPAN);
    }

    const selectedSong = selectedId ? engineSongs.get(selectedId) : null;
    if (selectedSong && playing) {
      const audioTime = callbacks.getAudioTime ? callbacks.getAudioTime(selectedSong.id) : null;
      if (typeof audioTime === 'number' && Number.isFinite(audioTime) && audioTime >= 0) {
        playTime = audioTime;
      } else {
        playTime += dt * speed;
      }
      const activePass = currentPassageIndex >= 0 ? selectedSong.passages[currentPassageIndex] : null;
      if (activePass) {
        if (playTime >= activePass.b) {
          playTime = activePass.a;
          if (callbacks.onLoopWrap) callbacks.onLoopWrap(selectedSong.id);
        }
      } else if (playTime >= selectedSong.dur) {
        playTime = 0;
        if (callbacks.onSongEnd) callbacks.onSongEnd(selectedSong.id);
      }
      selectedSong.minutes += dt / 60;
      if (callbacks.onTimeUpdate) {
        callbacks.onTimeUpdate(selectedSong.id, playTime, selectedSong.minutes);
      }
    }

    const arr = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST_COUNT; i++) {
      arr[i * 3] += dustVel[i] * dt;
      if (arr[i * 3] > 1600) arr[i * 3] = -1600;
    }
    dustGeo.attributes.position.needsUpdate = true;

    for (let i = 0; i < WIND_COUNT; i++) {
      windLife[i] += dt * windSeed[i];
      if (windLife[i] >= 1) {
        spawnWindParticle(i, false);
      } else {
        windPos[i * 3] += windVel[i * 3] * dt;
        windPos[i * 3 + 1] += (windVel[i * 3 + 1] - windLife[i] * 1.8) * dt;
        windPos[i * 3 + 2] += windVel[i * 3 + 2] * dt;
      }
    }
    windGeo.attributes.position.needsUpdate = true;
    windGeo.attributes.aLife.needsUpdate = true;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    if (heroThumper) {
      const isIntroHero = introActive && introMark === heroThumper;
      heroThumper.gemMat.emissive.setHex(isIntroHero ? 0xF2A81D : 0x591616);
      heroThumper.gemMat.emissiveIntensity = isIntroHero ? 1.35 : 0.35 + solarState.nightFactor * 0.55;
      if (isIntroHero) {
        const cycle = introElapsed * 0.96;
        const cycleIdx = Math.floor(cycle);
        const phase = cycle - cycleIdx;
        let lift = 0;
        if (phase < 0.56) {
          const p = phase / 0.56;
          lift = 1 - Math.pow(1 - p, 2.4);
        } else if (phase < 0.72) {
          lift = 1;
        } else if (phase < 0.84) {
          const p = (phase - 0.72) / 0.12;
          lift = Math.pow(1 - p, 2.8);
        } else {
          lift = 0;
          if (cycleIdx > introLastBeatIdx) {
            introLastBeatIdx = cycleIdx;
            introShockElapsed = 0.001;
            heroThumper.triggerImpact();
          }
        }
        heroThumper.hammer.position.y = heroThumper.hammerBaseY + lift * 0.58;
        if (introShockElapsed > 0) {
          introShockElapsed += dt;
          const sp = Math.min(1, introShockElapsed / 0.86);
          const strength = Math.pow(1 - sp, 1.35);
          heroThumper.ringMat.uniforms.uProgress.value = sp;
          heroThumper.ringMat.uniforms.uOpacity.value = strength * 0.88;
          desert.desertUniforms.uThumperPulse.value.set(introHeroWorld.x, introHeroWorld.z, sp, strength);
          if (sp >= 1) introShockElapsed = -1;
        } else {
          heroThumper.ringMat.uniforms.uOpacity.value = 0;
        }
      } else {
        heroThumper.hammer.position.y = heroThumper.hammerBaseY;
        heroThumper.ringMat.uniforms.uOpacity.value = 0;
      }
      heroThumper.updateBurst(dt);
      if (!introActive && !fly) {
        clearGroup(heroThumper.root, scene);
        heroThumper = null;
      }
    }

    for (let si = 0; si < orderedSongs.length; si++) {
      const s = orderedSongs[si];
      const dx = s.x - camera.position.x;
      const dz = s.z - camera.position.z;
      const camDistSq = dx * dx + dz * dz;

      s.marks.forEach((m, i) => {
        const isIntroHero = introActive && introMark === m;
        const active =
          selectedId === s.id &&
          (currentPassageIndex === i || (currentPassageIndex === -1 && metronomeActive && i === 0));
        m.gemMat.emissive.setHex(active || isIntroHero ? 0xF2A81D : 0x591616);
        m.gemMat.emissiveIntensity = isIntroHero ? 1.35 : active ? 1.8 : 0.35 + solarState.nightFactor * 0.55;

        if (isIntroHero) {
          const cycle = introElapsed * 0.96;
          const cycleIdx = Math.floor(cycle);
          const phase = cycle - cycleIdx;
          let lift = 0;
          if (phase < 0.56) {
            const p = phase / 0.56;
            lift = 1 - Math.pow(1 - p, 2.4);
          } else if (phase < 0.72) {
            lift = 1;
          } else if (phase < 0.84) {
            const p = (phase - 0.72) / 0.12;
            lift = Math.pow(1 - p, 2.8);
          } else {
            lift = 0;
            if (cycleIdx > introLastBeatIdx) {
              introLastBeatIdx = cycleIdx;
              introShockElapsed = 0.001;
              m.triggerImpact();
            }
          }
          m.hammer.position.y = m.hammerBaseY + lift * 0.58;
          if (introShockElapsed > 0) {
            introShockElapsed += dt;
            const sp = Math.min(1, introShockElapsed / 0.86);
            const strength = Math.pow(1 - sp, 1.35);
            m.ringMat.uniforms.uProgress.value = sp;
            m.ringMat.uniforms.uOpacity.value = strength * 0.88;
            desert.desertUniforms.uThumperPulse.value.set(introHeroWorld.x, introHeroWorld.z, sp, strength);
            if (sp >= 1) introShockElapsed = -1;
          } else {
            m.ringMat.uniforms.uOpacity.value = 0;
          }
        } else if (active && (playing || metronomeActive)) {
          const beatFreq = (clamp(bpm || 120, 40, 240) / 60) * speed;
          const beat = (elapsed * beatFreq) % 1;
          const lift = beat < 0.78 ? beat / 0.78 : Math.pow(1 - (beat - 0.78) / 0.22, 2.2);
          m.hammer.position.y = m.hammerBaseY + lift * 0.52;
          const shock = (beat + 0.03) % 1;
          const beatStep = Math.floor(elapsed * beatFreq);
          if (shock < 0.08 && m.lastBeatShock !== beatStep) {
            m.lastBeatShock = beatStep;
            m.triggerImpact();
          }
          m.ringMat.uniforms.uProgress.value = shock;
          m.ringMat.uniforms.uOpacity.value = (1 - shock) * 0.68;
          desert.desertUniforms.uThumperPulse.value.set(
            s.x + m.root.position.x,
            s.z + m.root.position.z,
            shock,
            (1 - shock) * 0.55
          );
        } else if (active) {
          m.hammer.position.y = m.hammerBaseY;
          m.ringMat.uniforms.uProgress.value = 0.35;
          m.ringMat.uniforms.uOpacity.value = 0.25;
        } else {
          m.hammer.position.y = m.hammerBaseY;
          m.ringMat.uniforms.uOpacity.value = 0;
        }
        m.updateBurst(dt);
      });

      if (!introActive && !(selectedId && playing)) {
        const pulse = desert.desertUniforms.uThumperPulse.value;
        if (pulse.w > 0.001) {
          pulse.w = Math.max(0, pulse.w - dt * 2.2);
        }
      }

      if (s.spiceMist) {
        const sm = s.spiceMist;
        sm.pts.visible = camDistSq < 1750 * 1750;
        if (sm.pts.visible) {
          for (let pi = 0; pi < sm.count; pi++) {
            sm.life[pi] += dt * 0.42;
            if (sm.life[pi] >= 1) {
              sm.life[pi] = 0;
              const [cx, cz] = sm.samples[pi % sm.samples.length];
              const lx = cx + (Math.random() - 0.5) * s.R * 0.85;
              const lz = cz + (Math.random() - 0.5) * s.R * 0.85;
              sm.pos[pi * 3] = lx;
              sm.pos[pi * 3 + 1] = s.heightField(lx, lz) + 0.25;
              sm.pos[pi * 3 + 2] = lz;
            } else {
              sm.pos[pi * 3] += sm.vel[pi * 3] * dt;
              sm.pos[pi * 3 + 1] += sm.vel[pi * 3 + 1] * dt;
              sm.pos[pi * 3 + 2] += sm.vel[pi * 3 + 2] * dt;
            }
          }
          sm.geo.attributes.position.needsUpdate = true;
        }
      }

      if (s.squall) {
        const visSq = camDistSq < 2600 * 2600;
        s.squall.group.visible = visSq;
        if (visSq) {
          const clouds = s.squall.clouds;
          for (let ci = 0; ci < clouds.length; ci++) {
            const c = clouds[ci];
            c.phase += dt * 0.35;
            c.u0 += dt * c.spd * 0.72;
            c.v0 += dt * c.spd * 0.69;
            let wrapped = false;
            if (c.u0 > s.R * 1.4) {
              c.u0 = -s.R * 1.4;
              wrapped = true;
            }
            if (c.v0 > s.R * 1.3) {
              c.v0 = -s.R * 1.3;
              wrapped = true;
            }
            if (wrapped || (ci + frameIdx) % 8 === 0) c.wy = terrain.worldTerrainHeight(s.x + c.u0, s.z + c.v0);
            c.sp.position.set(c.u0, c.wy + 4.5 + Math.sin(c.phase) * 1.6, c.v0);
            c.sp.material.rotation += c.rotSpd * dt;
            const fadeEdge = 1 - smoothstep(s.R * 0.9, s.R * 1.4, Math.hypot(c.u0, c.v0));
            c.sp.material.opacity = c.baseOpacity * (0.45 + 0.55 * fadeEdge);
          }
        }
      }

      const labelEl = labelElements.get(s.id);
      if (labelEl) {
        projected.set(s.x, s.H * 0.92 + 3.5, s.z).project(camera);
        const visible = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 1.18 && Math.abs(projected.y) < 1.15;
        labelEl.style.display = visible ? 'inline-flex' : 'none';
        if (visible) {
          labelEl.style.left = (projected.x + 1) * 0.5 * w + 'px';
          labelEl.style.top = (1 - projected.y) * 0.5 * h + 'px';
        }
      }
    }

    // Atualização dos Shai-Hulud e dos Ornithopters de Arrakis
    const activeWorms = [];
    for (const s of orderedSongs) if (s.worm) activeWorms.push(s.worm);
    if (!activeWorms.length) {
      roamingWorm.group.visible = true;
      activeWorms.push(roamingWorm);
    } else {
      roamingWorm.group.visible = false;
    }

    const slots = desert.desertUniforms.uWormCraters.value;
    for (let k = 0; k < MAX_WORM_CRATERS; k++) slots[k].set(0, 0, 0, 0);
    for (let wi = 0; wi < activeWorms.length; wi++) {
      const sw = activeWorms[wi];
      updateSandworm(wormAssets, sw, dt, elapsed, camera, _frustum, sunTargetSnapped, SHADOW_SPAN);
      if (wi * 2 + 1 < MAX_WORM_CRATERS) {
        slots[wi * 2].copy(sw.craterA);
        slots[wi * 2 + 1].copy(sw.craterB);
      }
    }
    updateSandworm(wormAssets, elderWorm, dt, elapsed, camera, _frustum, sunTargetSnapped, SHADOW_SPAN);

    harvesterSystem.update(dt, elapsed, activeWorms, terrain.worldTerrainHeight, solarState.nightFactor);
    ornithopterFleet.update(elapsed, sunTargetSnapped, SHADOW_SPAN, terrain.worldTerrainHeight);
    heighlinerSystem.update(dt, elapsed, solarState.nightFactor, camera);
    horizonEvents.update(dt, elapsed, camera, solarState.nightFactor);
    carryallFleet.update(dt, elapsed, {
      worldTerrainHeight: terrain.worldTerrainHeight,
      mesas: terrain.getMesas(),
      harvesters: harvesterSystem.getEscortTargets(),
      sunTargetSnapped,
      shadowSpan: SHADOW_SPAN,
      nightFactor: solarState.nightFactor,
    });
    dustDevilSystem.update(elapsed, terrain.worldTerrainHeight, orderedSongs, terrain.getMesas());
    sietchAssets.setNightFactor(solarState.nightFactor, elapsed);

    // Micro-tremor sísmico na câmera sincronizado ao impacto do Thumper na abertura
    let shakeY = 0;
    let shakeX = 0;
    if (introActive && introShockElapsed > 0 && introShockElapsed < 0.42) {
      const env = Math.exp(-introShockElapsed * 8.5);
      shakeY = Math.sin(introShockElapsed * 74) * env * 0.065;
      shakeX = Math.cos(introShockElapsed * 53) * env * 0.025;
      camera.position.y += shakeY;
      camera.position.x += shakeX;
    }
    renderer.render(scene, camera);
    if (shakeY !== 0 || shakeX !== 0) {
      camera.position.y -= shakeY;
      camera.position.x -= shakeX;
    }
    if (!readyNotified) {
      readyNotified = true;
      if (callbacks.onReady) callbacks.onReady();
    }
  }

  function start() {
    readyNotified = false;
    setupIntroPose();
    animate();
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(rafId);
    controls.removeEventListener('start', onControlsStart);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('resize', onResize);

    for (const es of engineSongs.values()) {
      if (es.group) clearGroup(es.group, scene);
    }
    engineSongs.clear();
    orderedSongs = [];
    labelElements.clear();

    while (sietchGroups.length) {
      clearGroup(sietchGroups.pop(), scene);
    }
    clearGroup(roamingWorm.group, scene);
    clearGroup(elderWorm.group, scene);
    if (heroThumper) clearGroup(heroThumper.root, scene);
    ornithopterFleet.dispose();
    ornithopterAssets.dispose();
    carryallFleet.dispose();
    heighlinerSystem.dispose();
    horizonEvents.dispose();
    yardangSystem.dispose();
    dustDevilSystem.dispose();
    harvesterSystem.dispose();
    harvesterAssets.dispose();
    wormAssets.dispose();
    routeSystem.dispose();
    routeAssets.dispose();
    sietchAssets.dispose();
    outpostAssets.dispose();
    terrain.dispose();
    sky.dispose();
    desert.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    windGeo.dispose();
    windMat.dispose();
    dustCloudTex.dispose();

    controls.dispose();
    renderer.dispose();
    if (import.meta.env.DEV && typeof window !== 'undefined' && window.__BALISET_DEBUG__?.elderWorm === elderWorm) {
      delete window.__BALISET_DEBUG__;
    }
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  return {
    start,
    syncSongs,
    planNewSongSpot,
    selectSong,
    focusOverview,
    finishIntro,
    setPlayback,
    setSolarCycle,
    setLabelElement,
    dispose,
  };
}
