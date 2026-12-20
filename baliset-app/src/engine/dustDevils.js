import * as THREE from 'three';
import { rand } from './noise.js';

// Redemoinhos sutis de poeira (Dust Devils) vagando pelas planícies abertas do deserto.
export function createDustDevilSystem(scene, dustCloudTex, worldSeed = 0) {
  const group = new THREE.Group();
  scene.add(group);

  const r = rand((Number(worldSeed) >>> 0) + 8821);
  const DEVIL_COUNT = 3;
  const PARTICLES = 44;
  const devils = [];

  for (let i = 0; i < DEVIL_COUNT; i++) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(PARTICLES * 3);
    const meta = [];
    for (let p = 0; p < PARTICLES; p++) {
      const hNorm = p / PARTICLES;
      meta.push({
        hNorm,
        angle: r() * Math.PI * 2,
        speed: 3.4 + (1 - hNorm) * 2.2,
        radius: 1.6 + Math.pow(hNorm, 1.35) * 9.5 + (r() - 0.5) * 1.4,
      });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    const mat = new THREE.PointsMaterial({
      map: dustCloudTex,
      color: i % 2 === 0 ? 0xF2A81D : 0xF28E13,
      size: 6.5,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);

    devils.push({
      pts,
      geo,
      mat,
      pos,
      meta,
      phase: r() * Math.PI * 2,
      radX: 380 + i * 260,
      radZ: 310 + i * 220,
      rotOff: r() * Math.PI * 2,
      orbitSpeed: 0.028 + i * 0.006,
      height: 22 + i * 4,
    });
  }

  function update(elapsed, worldTerrainHeight, songs = [], mesas = []) {
    for (let i = 0; i < devils.length; i++) {
      const d = devils[i];
      const a = elapsed * d.orbitSpeed + d.phase;
      const lx = Math.cos(a) * d.radX + Math.sin(a * 2.3) * 95;
      const lz = Math.sin(a) * d.radZ + Math.cos(a * 1.7) * 85;
      const cs = Math.cos(d.rotOff);
      const sn = Math.sin(d.rotOff);
      const wx = lx * cs - lz * sn;
      const wz = lx * sn + lz * cs;

      const groundY = worldTerrainHeight(wx, wz);
      d.pts.position.set(wx, groundY, wz);

      // Suaviza caso passe perto de alguma mesa rochosa ou duna de música
      let fade = 1;
      for (let m = 0; m < mesas.length; m++) {
        const dist = Math.hypot(wx - mesas[m].x, wz - mesas[m].z);
        if (dist < mesas[m].limit + 55) {
          fade = 0.05;
          break;
        }
      }
      if (fade > 0.1) {
        for (let s = 0; s < songs.length; s++) {
          const dist = Math.hypot(wx - songs[s].x, wz - songs[s].z);
          if (dist < (songs[s].R || 50) * 2.5) {
            fade = 0.35;
            break;
          }
        }
      }
      d.mat.opacity = 0.24 * fade;

      for (let p = 0; p < PARTICLES; p++) {
        const pm = d.meta[p];
        const pa = pm.angle + elapsed * pm.speed;
        const sway = Math.sin(elapsed * 1.6 + pm.hNorm * 3.1) * (1.2 * pm.hNorm);
        d.pos[p * 3] = Math.cos(pa) * pm.radius + sway;
        d.pos[p * 3 + 1] = 0.8 + pm.hNorm * d.height;
        d.pos[p * 3 + 2] = Math.sin(pa) * pm.radius;
      }
      d.geo.attributes.position.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(group);
    devils.forEach((d) => {
      d.geo.dispose();
      d.mat.dispose();
    });
  }

  return { update, dispose };
}
