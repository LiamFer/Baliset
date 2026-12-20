import * as THREE from 'three';
import { HORIZON_COLOR, PALETTE } from './constants.js';
import { clamp, mix, smoothstep } from './noise.js';

export const DEFAULT_SOLAR_HOUR = 16.4;

export const SOLAR_PRESETS = [
  { id: 'dawn', label: 'Alvorada', hour: 6.45 },
  { id: 'noon', label: 'Dia', hour: 12.0 },
  { id: 'dusk', label: 'Crepúsculo', hour: 16.4 },
  { id: 'night', label: 'Noite', hour: 22.5 },
];

// Bases ortonormais para o arco do Sol (alinhado ao horizonte canônico no crepúsculo)
// e das duas luas de Arrakis (Krelln e Muad'Dib).
const SUN_WEST = new THREE.Vector3(-0.46, 0, -0.832).normalize();
const SUN_EAST = SUN_WEST.clone().negate();
const SUN_PERP = new THREE.Vector3(SUN_EAST.z, 0, -SUN_EAST.x).normalize();
// Elevação máxima ~46° (y = 0.72): mantém sombras escultóricas nas cristas mesmo ao meio-dia.
const SUN_NOON = new THREE.Vector3().addScaledVector(SUN_PERP, 0.694).setY(0.72).normalize();

const M1_RISE = new THREE.Vector3(0.86, 0.04, -0.5).normalize();
const M1_APEX = new THREE.Vector3(-0.24, 0.52, -0.82).normalize();
M1_APEX.addScaledVector(M1_RISE, -M1_APEX.dot(M1_RISE)).normalize();

const M2_RISE = new THREE.Vector3(0.62, 0.06, -0.78).normalize();
const M2_APEX = new THREE.Vector3(0.38, 0.68, -0.62).normalize();
M2_APEX.addScaledVector(M2_RISE, -M2_APEX.dot(M2_RISE)).normalize();

// Paletas atmosféricas derivadas da paleta obrigatória de Arrakis:
// #F2A81D, #F28E13, #F27B13, #BF491F, #591616
const COL_HORIZON_NOON = new THREE.Color(0xA63C19);
const COL_HORIZON_GOLD = new THREE.Color(HORIZON_COLOR); // 0x9C3517
const COL_HORIZON_NIGHT = new THREE.Color(0x3D1112);

const COL_BG_DAY = new THREE.Color(PALETTE.wine);
const COL_BG_NIGHT = new THREE.Color(0x280A0B);

const COL_SUN_NOON = new THREE.Color(0xF5BE58);
const COL_SUN_GOLD = new THREE.Color(PALETTE.gold);
const COL_SUN_LOW = new THREE.Color(PALETTE.hot);
const COL_MOON_KEY = new THREE.Color(0xE8B268); // Luz lunar âmbar-pálida legível na noite de Arrakis

const COL_HEMI_SKY_DAY = new THREE.Color(PALETTE.orange);
const COL_HEMI_SKY_NIGHT = new THREE.Color(0x9E4A24);
const COL_HEMI_GND_DAY = new THREE.Color(PALETTE.wine);
const COL_HEMI_GND_NIGHT = new THREE.Color(0x361010);

const COL_FILL_DAY = new THREE.Color(PALETTE.rust);
const COL_FILL_NIGHT = new THREE.Color(0x7D2D1B);

export function formatSolarHour(hour) {
  const hNorm = ((hour % 24) + 24) % 24;
  const hh = Math.floor(hNorm);
  const mm = Math.floor((hNorm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getSolarPhaseLabel(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5.2 && h < 8.5) return 'ALVORADA';
  if (h >= 8.5 && h < 15.5) return 'SOL ALTO';
  if (h >= 15.5 && h < 18.6) return 'CREPÚSCULO';
  return 'NOITE DAS DUAS LUAS';
}

export function createSolarState() {
  return {
    hour: DEFAULT_SOLAR_HOUR,
    sunDir: new THREE.Vector3(),
    moon1Dir: new THREE.Vector3(),
    moon2Dir: new THREE.Vector3(),
    keyLightDir: new THREE.Vector3(),
    keyLightColor: new THREE.Color(),
    keyLightIntensity: 2.95,
    hemiSkyColor: new THREE.Color(),
    hemiGroundColor: new THREE.Color(),
    hemiIntensity: 0.58,
    fillColor: new THREE.Color(),
    fillIntensity: 0.36,
    horizonColor: new THREE.Color(),
    backgroundColor: new THREE.Color(),
    fogDensity: 0.000068,
    exposure: 1.08,
    dayFactor: 1,
    nightFactor: 0,
    noonFactor: 0,
  };
}

export function evaluateSolarState(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  out.hour = h;

  // Sol: nasce às 06:00, atinge o zênite às 12:00, se põe às 18:00.
  const sunPhi = ((h - 6) / 12) * Math.PI;
  out.sunDir
    .set(0, 0, 0)
    .addScaledVector(SUN_EAST, Math.cos(sunPhi))
    .addScaledVector(SUN_NOON, Math.sin(sunPhi))
    .normalize();

  // Lua 1 (Krelln, maior) e Lua 2 (Muad'Dib, menor) cruzando o céu noturno.
  const m1Phi = ((h - 18) / 12) * Math.PI;
  out.moon1Dir
    .set(0, 0, 0)
    .addScaledVector(M1_RISE, Math.cos(m1Phi))
    .addScaledVector(M1_APEX, Math.sin(m1Phi))
    .normalize();

  const m2Phi = ((h - 17.1) / 13.2) * Math.PI;
  out.moon2Dir
    .set(0, 0, 0)
    .addScaledVector(M2_RISE, Math.cos(m2Phi))
    .addScaledVector(M2_APEX, Math.sin(m2Phi))
    .normalize();

  const sunY = out.sunDir.y;
  const dayFactor = smoothstep(-0.08, 0.16, sunY);
  const nightFactor = 1 - dayFactor;
  const noonFactor = smoothstep(0.32, 0.72, sunY);
  const lowSunFactor = smoothstep(0.32, -0.02, sunY) * dayFactor;

  out.dayFactor = dayFactor;
  out.nightFactor = nightFactor;
  out.noonFactor = noonFactor;

  // Luz principal: transição suave do Sol para a Lua Krelln sem perder leitura nem sombras.
  if (sunY > 0.04) {
    out.keyLightDir.copy(out.sunDir);
  } else {
    const lunarAnchor = out.moon1Dir.clone();
    lunarAnchor.y = Math.max(0.28, lunarAnchor.y);
    lunarAnchor.normalize();
    const blend = smoothstep(0.04, -0.08, sunY);
    const safeSun = out.sunDir.clone();
    safeSun.y = Math.max(0.06, safeSun.y);
    safeSun.normalize();
    out.keyLightDir.lerpVectors(safeSun, lunarAnchor, blend).normalize();
  }

  // Cor e intensidade compensadas pela elevação solar: evita estourar a areia ao meio-dia.
  out.keyLightColor.copy(COL_SUN_GOLD).lerp(COL_SUN_NOON, noonFactor * 0.25);
  out.keyLightColor.lerp(COL_SUN_LOW, lowSunFactor * 0.55);
  out.keyLightColor.lerp(COL_MOON_KEY, nightFactor);

  const elevForIrradiance = Math.max(0.26, sunY);
  const dayIntensity = clamp(0.96 / elevForIrradiance, 1.32, 2.95) - lowSunFactor * 0.45;
  const nightIntensity = 1.18;
  out.keyLightIntensity = mix(dayIntensity, nightIntensity, nightFactor);

  // Luz hemisférica mais contida ao meio-dia preserva o contraste vinho nas faces de sombra.
  out.hemiSkyColor.copy(COL_HEMI_SKY_DAY).lerp(COL_HEMI_SKY_NIGHT, nightFactor);
  out.hemiGroundColor.copy(COL_HEMI_GND_DAY).lerp(COL_HEMI_GND_NIGHT, nightFactor);
  out.hemiIntensity = mix(mix(0.58, 0.38, noonFactor), 0.72, nightFactor);

  out.fillColor.copy(COL_FILL_DAY).lerp(COL_FILL_NIGHT, nightFactor);
  out.fillIntensity = mix(mix(0.36, 0.22, noonFactor), 0.44, nightFactor);

  // Horizonte, fundo e neblina sincronizados com o sky shader.
  out.horizonColor.copy(COL_HORIZON_GOLD).lerp(COL_HORIZON_NOON, noonFactor);
  out.horizonColor.lerp(COL_HORIZON_NIGHT, nightFactor);

  out.backgroundColor.copy(COL_BG_DAY).lerp(COL_BG_NIGHT, nightFactor);
  out.fogDensity = mix(mix(0.000068, 0.000060, noonFactor), 0.000056, nightFactor);
  out.exposure = mix(mix(1.08, 0.94, noonFactor), 1.18, nightFactor);

  return out;
}
