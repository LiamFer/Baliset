import * as THREE from 'three';
import { rand } from './noise.js';
import { markShared } from './outposts.js';

export function createSietchAssets() {
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x26110E, roughness: 0.9, metalness: 0.08 });
  const stoneMid = new THREE.MeshStandardMaterial({ color: 0x4B2118, roughness: 0.85, metalness: 0.1 });
  const metalTrim = new THREE.MeshStandardMaterial({ color: 0x3A241C, roughness: 0.44, metalness: 0.68 });
  const recessMat = new THREE.MeshBasicMaterial({ color: 0x100405 });
  const amberSlitMat = new THREE.MeshStandardMaterial({
    color: 0xF2A81D,
    emissive: 0xF28E13,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  // Monólito trapezoidal inclinado do portal do Sietch (extrudado fundo para penetrar o penhasco).
  const portalShape = new THREE.Shape();
  portalShape.moveTo(-10.5, 0);
  portalShape.lineTo(-7.2, 16.5);
  portalShape.lineTo(7.2, 16.5);
  portalShape.lineTo(10.5, 0);
  portalShape.closePath();
  const portalOuterGeo = new THREE.ExtrudeGeometry(portalShape, {
    depth: 18,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.45,
    bevelThickness: 0.45,
  });
  portalOuterGeo.translate(0, 0, -14);

  // Vão recuado escuro da entrada.
  const throatShape = new THREE.Shape();
  throatShape.moveTo(-4.6, 0);
  throatShape.lineTo(-3.1, 10.6);
  throatShape.lineTo(3.1, 10.6);
  throatShape.lineTo(4.6, 0);
  throatShape.closePath();
  const portalRecessGeo = new THREE.ExtrudeGeometry(throatShape, {
    depth: 4.5,
    bevelEnabled: false,
  });
  portalRecessGeo.translate(0, 0, 0.2);

  // Contrafortes laterais em ângulo brutalista.
  const pylonShape = new THREE.Shape();
  pylonShape.moveTo(-6, 0);
  pylonShape.lineTo(5.2, 0);
  pylonShape.lineTo(1.8, 15.2);
  pylonShape.lineTo(-6, 15.2);
  pylonShape.closePath();
  const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
    depth: 3.4,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.25,
    bevelThickness: 0.25,
  });
  pylonGeo.translate(0, 0, -1.7);
  pylonGeo.rotateY(-Math.PI * 0.5);

  const lintelGeo = new THREE.BoxGeometry(16.2, 2.2, 5.4);
  const slitGeo = new THREE.BoxGeometry(0.48, 3.8, 0.45);
  const windSlitGeo = new THREE.BoxGeometry(2.4, 0.34, 0.45);

  // Coletor de vento monumental (Windtrap) de Sietch.
  const wtBaseGeo = new THREE.CylinderGeometry(3.4, 4.6, 4.2, 6);
  const wtShaftShape = new THREE.Shape();
  wtShaftShape.moveTo(-2.5, 0);
  wtShaftShape.lineTo(2.5, 0);
  wtShaftShape.lineTo(1.8, 9.8);
  wtShaftShape.lineTo(-2.1, 9.8);
  wtShaftShape.closePath();
  const wtShaftGeo = new THREE.ExtrudeGeometry(wtShaftShape, {
    depth: 4.2,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.2,
    bevelThickness: 0.2,
  });
  wtShaftGeo.translate(0, 0, -2.1);

  const wtHoodGeo = new THREE.BoxGeometry(4.4, 2.1, 5.6);
  const wtFinGeo = new THREE.BoxGeometry(4.6, 0.24, 1.35);

  // Bastião / muralha de contenção brutalista na borda do platô.
  const bastionShape = new THREE.Shape();
  bastionShape.moveTo(-8, 0);
  bastionShape.lineTo(8, 0);
  bastionShape.lineTo(6.4, 6.8);
  bastionShape.lineTo(-6.4, 6.8);
  bastionShape.closePath();
  const bastionGeo = new THREE.ExtrudeGeometry(bastionShape, {
    depth: 9.5,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.28,
    bevelThickness: 0.28,
  });
  bastionGeo.translate(0, 0, -6.5);

  return {
    stoneDark,
    stoneMid,
    metalTrim,
    recessMat,
    amberSlitMat,
    portalOuterGeo,
    portalRecessGeo,
    pylonGeo,
    lintelGeo,
    slitGeo,
    windSlitGeo,
    wtBaseGeo,
    wtShaftGeo,
    wtHoodGeo,
    wtFinGeo,
    bastionGeo,
    setNightFactor(nightFactor = 0, elapsed = 0) {
      amberSlitMat.emissiveIntensity = 0.78 + nightFactor * 2.5 + Math.sin(elapsed * 2.1) * 0.14;
    },
    dispose() {
      [stoneDark, stoneMid, metalTrim, recessMat, amberSlitMat].forEach((m) => m.dispose());
      [
        portalOuterGeo,
        portalRecessGeo,
        pylonGeo,
        lintelGeo,
        slitGeo,
        windSlitGeo,
        wtBaseGeo,
        wtShaftGeo,
        wtHoodGeo,
        wtFinGeo,
        bastionGeo,
      ].forEach((g) => g.dispose());
    },
  };
}

export function createSietchForMesa(assets, mesa, worldTerrainHeight) {
  const random = rand(mesa.seed + 509);
  const group = new THREE.Group();
  group.position.set(mesa.x, 0, mesa.z);

  // 1. Portal brutalista encravado na escarpa da mesa
  const portalSpot = mesa.findPortalSpot();
  const pWx = mesa.x + portalSpot.lx;
  const pWz = mesa.z + portalSpot.lz;
  const pWy = worldTerrainHeight(pWx, pWz);
  const outYaw = Math.atan2(portalSpot.nx, portalSpot.nz);

  const portalGroup = new THREE.Group();
  portalGroup.position.set(portalSpot.lx, pWy - 2.2, portalSpot.lz);
  portalGroup.rotation.y = outYaw;

  const monolith = markShared(new THREE.Mesh(assets.portalOuterGeo, assets.stoneDark));
  monolith.castShadow = true;
  monolith.receiveShadow = true;
  portalGroup.add(monolith);

  const recess = markShared(new THREE.Mesh(assets.portalRecessGeo, assets.recessMat));
  portalGroup.add(recess);

  const lintel = markShared(new THREE.Mesh(assets.lintelGeo, assets.stoneMid));
  lintel.position.set(0, 12.2, 2.9);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  portalGroup.add(lintel);

  for (const side of [-1, 1]) {
    const pylon = markShared(new THREE.Mesh(assets.pylonGeo, assets.stoneMid));
    pylon.position.set(side * 9.8, 0, 1.8);
    pylon.rotation.y = side * -0.14;
    pylon.castShadow = true;
    pylon.receiveShadow = true;
    portalGroup.add(pylon);

    const slit = markShared(new THREE.Mesh(assets.slitGeo, assets.amberSlitMat));
    slit.position.set(side * 5.9, 6.2, 4.42);
    portalGroup.add(slit);
  }
  group.add(portalGroup);

  // 2. Coletores de vento monumentais (Windtraps) no topo rochoso sólido
  const summitSpots = mesa.findSummitSpots(3);
  const windAngle = Math.PI * 0.24;
  summitSpots.forEach((spot, idx) => {
    const wx = mesa.x + spot.lx;
    const wz = mesa.z + spot.lz;
    const wy = worldTerrainHeight(wx, wz);

    const wt = new THREE.Group();
    wt.position.set(spot.lx, wy - 1.4, spot.lz);
    wt.rotation.y = windAngle + (random() - 0.5) * 0.35;
    wt.scale.setScalar(idx === 0 ? 1.15 : 0.88 + random() * 0.16);

    const base = markShared(new THREE.Mesh(assets.wtBaseGeo, assets.stoneDark));
    base.position.y = 1.8;
    base.castShadow = true;
    base.receiveShadow = true;
    wt.add(base);

    const shaft = markShared(new THREE.Mesh(assets.wtShaftGeo, assets.stoneMid));
    shaft.position.y = 2.6;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    wt.add(shaft);

    const hood = markShared(new THREE.Mesh(assets.wtHoodGeo, assets.stoneDark));
    hood.position.set(0.3, 12.1, 0);
    hood.rotation.z = -0.18;
    hood.castShadow = true;
    wt.add(hood);

    for (let li = 0; li < 3; li++) {
      const fin = markShared(new THREE.Mesh(assets.wtFinGeo, assets.metalTrim));
      fin.position.set(0.45, 11.45 + li * 0.62, 2.35);
      fin.rotation.x = 0.38;
      wt.add(fin);
    }

    const wSlit = markShared(new THREE.Mesh(assets.windSlitGeo, assets.amberSlitMat));
    wSlit.position.set(0, 5.2, 2.18);
    wt.add(wSlit);

    group.add(wt);
  });

  // 3. Bastião brutalista na crista próxima ao portal com frestas âmbar discretas
  if (summitSpots.length > 0) {
    const bSpot = summitSpots[0];
    const bx = (bSpot.lx + portalSpot.lx) * 0.52;
    const bz = (bSpot.lz + portalSpot.lz) * 0.52;
    const by = worldTerrainHeight(mesa.x + bx, mesa.z + bz);

    const bastion = new THREE.Group();
    bastion.position.set(bx, by - 2.6, bz);
    bastion.rotation.y = outYaw + (random() - 0.5) * 0.25;

    const wall = markShared(new THREE.Mesh(assets.bastionGeo, assets.stoneDark));
    wall.castShadow = true;
    wall.receiveShadow = true;
    bastion.add(wall);

    for (const sx of [-3.4, 0, 3.4]) {
      const slit = markShared(new THREE.Mesh(assets.slitGeo, assets.amberSlitMat));
      slit.scale.set(0.72, 0.62, 1);
      slit.position.set(sx, 3.8, 3.05);
      bastion.add(slit);
    }
    group.add(bastion);
  }

  return group;
}
