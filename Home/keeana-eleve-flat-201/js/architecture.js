import * as THREE from 'three';

/**
 * Build the architectural shell, roof, beams, cove LEDs, COB lights, and ceiling fans
 * from the JSON floor-plan specification.
 */
export function buildArchitectureAndRoof(flatGroup, plan, textures) {
  const { flatW, flatL, ceilH } = plan.constants;
  const wallObjects = [];
  const extWallGroups = { north: [], south: [], east: [], west: [] };
  const colliders = [];
  const coveMeshes = [];
  const coveLights = [];
  const cobLights = [];
  const ceilingFans = [];

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.85, metalness: 0.02 });
  const skirtingMat = new THREE.MeshStandardMaterial({ color: 0x9fa4ad, roughness: 0.35 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1e, roughness: 0.52 });
  const upvcMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.25 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.38, metalness: 0.72 });

  // Floors
  plan.floors.forEach(({ x1, z1, x2, z2, type, y = 0 }) => {
    const w = x2 - x1;
    const d = z2 - z1;
    const base = type === 'marble' ? textures.marble : (type === 'wood' ? textures.woodBalcony : textures.toilet);
    const tex = base.clone();
    tex.needsUpdate = true;
    tex.repeat.set(w / 4, d / 4);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: type === 'marble' ? 0.20 : 0.72,
      metalness: type === 'marble' ? 0.08 : 0.02
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), mat);
    m.position.set(x1 + w / 2, y - 0.125, z1 + d / 2);
    m.receiveShadow = true;
    flatGroup.add(m);
  });

  // Base plinth
  const basePlinth = new THREE.Mesh(
    new THREE.BoxGeometry(flatW + 3, 0.5, flatL + 3),
    new THREE.MeshStandardMaterial({ color: 0x1b1f28, roughness: 0.9 })
  );
  basePlinth.position.set(flatW / 2, -0.5, flatL / 2);
  flatGroup.add(basePlinth);

  // MCB Box near main entrance
  const mcb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 1.0), upvcMat);
  mcb.position.set(0.28, 5.6, 24.4);
  flatGroup.add(mcb);

  function addWall(x1, z1, x2, z2, extSide = null, t = 0.4, fullH = ceilH, baseH = 0) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;

    const grp = new THREE.Group();
    grp.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    grp.rotation.y = -Math.atan2(dz, dx);

    const bodyH = fullH - baseH;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, bodyH, t), wallMat);
    mesh.position.y = baseH + bodyH / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    if (baseH === 0) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.33, t + 0.04), skirtingMat);
      skirt.position.y = 0.165;
      grp.add(skirt);
    }

    grp.userData = { fullH, baseH, isLintel: baseH >= 4.0, bodyMesh: mesh, extSide, x1, z1, x2, z2 };
    flatGroup.add(grp);
    wallObjects.push(grp);
    if (extSide) extWallGroups[extSide].push(grp);
    if (baseH < 4.5 && fullH > 1.5) {
      colliders.push({ x1, z1, x2, z2, pad: t / 2 + 0.55 });
    }
  }

  plan.walls.forEach(w => {
    addWall(w.x1, w.z1, w.x2, w.z2, w.extSide ?? null, w.t ?? 0.4, w.fullH ?? ceilH, w.baseH ?? 0);
  });

  // Windows
  plan.windows.forEach(({ x1, z1, x2, z2, extSide = null, sillH = 2.8, topH = 7.6, t = 0.4 }) => {
    addWall(x1, z1, x2, z2, extSide, t, sillH, 0);
    addWall(x1, z1, x2, z2, extSide, t, ceilH, topH);

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const winH = topH - sillH;

    const grp = new THREE.Group();
    grp.position.set((x1 + x2) / 2, sillH, (z1 + z2) / 2);
    grp.rotation.y = -Math.atan2(dz, dx);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.14, winH - 0.14, 0.08), glassMat);
    glass.position.y = winH / 2;
    grp.add(glass);

    const frameParts = [
      [len, 0.12, 0.24, 0, 0.06],
      [len, 0.12, 0.24, 0, winH - 0.06],
      [0.12, winH, 0.24, -len / 2 + 0.06, winH / 2],
      [0.12, winH, 0.24, len / 2 - 0.06, winH / 2],
      [0.08, winH, 0.18, 0, winH / 2]
    ];
    frameParts.forEach(([fw, fh, fd, fx, fy]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), upvcMat);
      b.position.set(fx, fy, 0);
      grp.add(b);
    });

    grp.userData = { isWindow: true, sillH, topH, extSide, x1, z1, x2, z2 };
    flatGroup.add(grp);
    wallObjects.push(grp);
    if (extSide) extWallGroups[extSide].push(grp);
  });

  // Doors
  plan.doors.forEach(({ x1, z1, x2, z2, extSide = null, isUPVC = false, ajarDir = -0.35 }) => {
    addWall(x1, z1, x2, z2, extSide, 0.4, ceilH, 7.0);

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const mat = isUPVC ? upvcMat : walnutMat;

    const grp = new THREE.Group();
    grp.position.set(x1, 0, z1);
    grp.rotation.y = -Math.atan2(dz, dx);

    const j1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 7.0, 0.46), mat);
    j1.position.set(0.08, 3.5, 0);
    grp.add(j1);
    const j2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 7.0, 0.46), mat);
    j2.position.set(len - 0.08, 3.5, 0);
    grp.add(j2);
    const head = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.46), mat);
    head.position.set(len / 2, 6.92, 0);
    grp.add(head);

    const pivot = new THREE.Group();
    pivot.position.set(0.14, 0, 0);
    pivot.rotation.y = ajarDir;
    const leafW = len - 0.28;
    if (isUPVC) {
      const bot = new THREE.Mesh(new THREE.BoxGeometry(leafW, 3.2, 0.12), upvcMat);
      bot.position.set(leafW / 2, 1.6, 0);
      pivot.add(bot);
      const topG = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.2, 3.4, 0.08), glassMat);
      topG.position.set(leafW / 2, 5.0, 0);
      pivot.add(topG);
    } else {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6.85, 0.12), walnutMat);
      leaf.position.set(leafW / 2, 3.425, 0);
      leaf.castShadow = true;
      pivot.add(leaf);
    }
    grp.add(pivot);

    grp.userData = { isDoor: true, extSide, x1, z1, x2, z2 };
    flatGroup.add(grp);
    wallObjects.push(grp);
    if (extSide) extWallGroups[extSide].push(grp);
  });

  // Railings
  plan.railings.forEach(({ x1, z1, x2, z2, parapetH = 1.0, totalH = 3.4 }) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const grp = new THREE.Group();
    grp.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    grp.rotation.y = -Math.atan2(dz, dx);

    const para = new THREE.Mesh(new THREE.BoxGeometry(len, parapetH, 0.35), wallMat);
    para.position.y = parapetH / 2;
    para.castShadow = true;
    grp.add(para);

    const topR = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.12), railMat);
    topR.position.y = totalH;
    grp.add(topR);

    const count = Math.max(2, Math.floor(len * 2));
    for (let i = 0; i <= count; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, totalH - parapetH, 0.06), railMat);
      post.position.set(-len / 2 + (len * i) / count, parapetH + (totalH - parapetH) / 2, 0);
      grp.add(post);
    }
    flatGroup.add(grp);
    colliders.push({ x1, z1, x2, z2, pad: 0.65 });
  });

  // Bathroom sanitaryware
  const cerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14 });
  const shGlass = new THREE.MeshStandardMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.25, roughness: 0.08 });
  plan.bathroomFixtures.forEach(({ wcX, wcZ, wcRot, sinkX, sinkZ, glassX, glassZ, gW, gD }) => {
    const wc = new THREE.Group();
    wc.position.set(wcX, 0, wcZ);
    wc.rotation.y = wcRot;
    const bowl = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.3, 1.8), cerMat);
    bowl.position.y = 0.65;
    wc.add(bowl);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.15, 0.55), cerMat);
    tank.position.set(0, 1.75, -0.62);
    wc.add(tank);
    flatGroup.add(wc);

    const sink = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 1.2), cerMat);
    sink.position.set(sinkX, 2.7, sinkZ);
    flatGroup.add(sink);

    const part = new THREE.Mesh(new THREE.BoxGeometry(gW, 6.8, gD), shGlass);
    part.position.set(glassX, 3.4, glassZ);
    flatGroup.add(part);
  });

  // Roof & Ceiling
  const smartRoofGroup = new THREE.Group();
  const solidRoofGroup = new THREE.Group();
  flatGroup.add(smartRoofGroup);
  flatGroup.add(solidRoofGroup);

  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ef, roughness: 0.9, side: THREE.FrontSide });
  const ceilPlane = new THREE.Mesh(new THREE.PlaneGeometry(flatW, flatL - 4.5), ceilMat);
  ceilPlane.rotation.x = Math.PI / 2;
  ceilPlane.position.set(flatW / 2, ceilH, 4.5 + (flatL - 4.5) / 2);
  smartRoofGroup.add(ceilPlane);

  const beamMat = new THREE.MeshStandardMaterial({ color: 0xefece4, roughness: 0.88 });
  plan.beams.forEach(({ x1, z1, x2, z2, w = 0.8, h = 0.85 }) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), beamMat);
    m.position.set((x1 + x2) / 2, ceilH - h / 2, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    smartRoofGroup.add(m);
  });

  plan.coves.forEach(({ x1, z1, x2, z2 }) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffd28e, emissive: 0xffb85c, emissiveIntensity: 1.5, roughness: 0.2
    });
    const s = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.12), mat);
    s.position.set((x1 + x2) / 2, 9.25, (z1 + z2) / 2);
    s.rotation.y = -Math.atan2(dz, dx);
    smartRoofGroup.add(s);
    coveMeshes.push(s);
  });

  const cobRingMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.4 });
  const cobBulbMat = new THREE.MeshStandardMaterial({ color: 0xfff5e0, emissive: 0xffdfaa, emissiveIntensity: 1.2 });
  plan.roomLightCenters.forEach(([lx, lz]) => {
    const pl = new THREE.PointLight(0xffcf88, 0.7, 20, 1.5);
    pl.position.set(lx, 8.8, lz);
    flatGroup.add(pl);
    coveLights.push(pl);

    [-2.2, 2.2].forEach(off => {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), cobRingMat);
      ring.position.set(lx + off * 0.5, ceilH - 0.05, lz);
      smartRoofGroup.add(ring);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.09, 16), cobBulbMat);
      bulb.position.set(lx + off * 0.5, ceilH - 0.06, lz);
      smartRoofGroup.add(bulb);
      cobLights.push(bulb);
    });
  });

  const fanMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.4, metalness: 0.35 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd4b48c, roughness: 0.6 });
  plan.fans.forEach(([fx, fz]) => {
    const fan = new THREE.Group();
    fan.position.set(fx, ceilH - 0.9, fz);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), fanMat);
    rod.position.y = 0.45;
    fan.add(rod);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 16), fanMat);
    fan.add(hub);
    const rotor = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.03, 0.28), bladeMat);
      b.position.x = 0.95;
      const arm = new THREE.Group();
      arm.rotation.y = (i * Math.PI * 2) / 3;
      arm.add(b);
      rotor.add(arm);
    }
    fan.add(rotor);
    smartRoofGroup.add(fan);
    ceilingFans.push(rotor);
  });

  const extRoofMat = new THREE.MeshStandardMaterial({ color: 0xd6d9df, roughness: 0.85 });
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(flatW + 0.4, 0.45, flatL - 4.1), extRoofMat);
  topSlab.position.set(flatW / 2, ceilH + 0.225, 4.5 + (flatL - 4.5) / 2);
  solidRoofGroup.add(topSlab);

  const capMat = new THREE.MeshStandardMaterial({ color: 0x4b525e, roughness: 0.7 });
  const capN = new THREE.Mesh(new THREE.BoxGeometry(flatW + 0.6, 0.6, 0.4), capMat);
  capN.position.set(flatW / 2, ceilH + 0.6, 4.5);
  solidRoofGroup.add(capN);
  const capS = new THREE.Mesh(new THREE.BoxGeometry(flatW + 0.6, 0.6, 0.4), capMat);
  capS.position.set(flatW / 2, ceilH + 0.6, flatL);
  solidRoofGroup.add(capS);

  return {
    wallObjects,
    extWallGroups,
    colliders,
    smartRoofGroup,
    solidRoofGroup,
    coveMeshes,
    coveLights,
    cobLights,
    ceilingFans
  };
}
