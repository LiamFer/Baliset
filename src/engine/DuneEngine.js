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

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 38000);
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

  // Céu, material do deserto e terreno
  const sky = createSkyDome(solarState.sunDir);
  scene.add(sky.skyMesh);

  const desert = createDesertMaterial(solarState.sunDir);
  const terrain = createTerrainSystem(scene, desert.desertMaterial);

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

  const ornithopterAssets = createOrnithopterAssets();
  const ornithopterFleet = createOrnithopterFleet(scene, ornithopterAssets);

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
  let fly = null;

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

    s.seed = hash(s.title);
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
    } else {
      s.outpost = null;
      s.spiceMist = null;
      s.squall = null;
      s.worm = null;
    }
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
    const findFreeSongSpot = (startIdx, placedList) => {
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
    };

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
      return { position: new THREE.Vector3(0, 520, 760), target: new THREE.Vector3(0, 0, 0) };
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
  }

  function setLabelElement(id, el) {
    if (el) labelElements.set(id, el);
    else labelElements.delete(id);
  }

  function applySolarToScene() {
    evaluateSolarState(solarHour, solarState);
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
    applySolarToScene();

    if (fly) {
      const k = 1 - Math.exp(-4.4 * dt);
      camera.position.lerp(fly.position, k);
      controls.target.lerp(fly.target, k);
      if (camera.position.distanceTo(fly.position) < 0.35) fly = null;
    }

    controls.update();
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
    sky.skyMesh.position.copy(camera.position);

    const snap = 32;
    sunTargetSnapped.set(Math.round(controls.target.x / snap) * snap, 0, Math.round(controls.target.z / snap) * snap);
    sun.target.position.copy(sunTargetSnapped);
    sun.position.copy(sunTargetSnapped).addScaledVector(solarState.keyLightDir, 2200);
    sun.target.updateMatrixWorld();
    terrain.updateShadowCulling(sunTargetSnapped.x, sunTargetSnapped.z, SHADOW_SPAN);

    const selectedSong = selectedId ? engineSongs.get(selectedId) : null;
    if (selectedSong && playing) {
      playTime += dt * speed;
      const activePass = currentPassageIndex >= 0 ? selectedSong.passages[currentPassageIndex] : null;
      if (activePass) {
        if (playTime >= activePass.b) playTime = activePass.a;
      } else if (playTime >= selectedSong.dur) {
        playTime = 0;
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

    for (let si = 0; si < orderedSongs.length; si++) {
      const s = orderedSongs[si];
      const dx = s.x - camera.position.x;
      const dz = s.z - camera.position.z;
      const camDistSq = dx * dx + dz * dz;

      s.marks.forEach((m, i) => {
        const active = selectedId === s.id && currentPassageIndex === i;
        m.gemMat.emissive.setHex(active ? 0xF2A81D : 0x591616);
        m.gemMat.emissiveIntensity = active ? 1.8 : 0.35 + solarState.nightFactor * 0.55;
        if (active && playing) {
          const beat = (elapsed * 1.45) % 1;
          const lift = beat < 0.78 ? beat / 0.78 : Math.pow(1 - (beat - 0.78) / 0.22, 2.2);
          m.hammer.position.y = 1.06 + lift * 0.34;
          m.spring.scale.y = 1 + lift * 0.35;
          const shock = (beat + 0.03) % 1;
          m.ringMat.uniforms.uProgress.value = shock;
          m.ringMat.uniforms.uOpacity.value = (1 - shock) * 0.68;
        } else if (active) {
          m.hammer.position.y = 1.08;
          m.spring.scale.y = 1;
          m.ringMat.uniforms.uProgress.value = 0.35;
          m.ringMat.uniforms.uOpacity.value = 0.25;
        } else {
          m.hammer.position.y = 1.08;
          m.spring.scale.y = 1;
          m.ringMat.uniforms.uOpacity.value = 0;
        }
      });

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

    harvesterSystem.update(dt, elapsed, activeWorms, terrain.worldTerrainHeight, solarState.nightFactor);
    ornithopterFleet.update(elapsed, sunTargetSnapped, SHADOW_SPAN);
    renderer.render(scene, camera);
  }

  function start() {
    focusOverview(false);
    animate();
    if (callbacks.onReady) callbacks.onReady();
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
    ornithopterFleet.dispose();
    ornithopterAssets.dispose();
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
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  return {
    start,
    syncSongs,
    selectSong,
    focusOverview,
    setPlayback,
    setSolarCycle,
    setLabelElement,
    dispose,
  };
}
