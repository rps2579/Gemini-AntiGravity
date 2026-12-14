import * as THREE from 'three';

/**
 * Create a detailed multi-mesh Three.js group for a furniture item.
 */
export function createFurnitureMesh(item, { texOak, cabBright, cabinetLedMeshes }) {
  const g = new THREE.Group();
  const { type, w, d, h, color, specialState = false } = item;

  const isOak = color.toLowerCase() === '#d4b48c';
  const mainMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    map: isOak ? texOak : null,
    roughness: 0.58,
    metalness: 0.04
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x232730, roughness: 0.48, metalness: 0.22 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.22, metalness: 0.85 });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0xd4b48c, map: texOak, roughness: 0.6 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0xffe4b5, emissive: 0xffc878, emissiveIntensity: cabBright * 1.8 });

  const box = (bw, bh, bd, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  if (type === 'sofa_bed') {
    const effD = specialState ? 5.6 : d;
    box(w, 0.75, effD, mainMat, 0, 0.52, 0);
    box(w, h - 0.85, 0.65, mainMat, 0, 0.85 + (h - 0.85) / 2, -effD / 2 + 0.32);
    box(0.42, 1.55, effD, mainMat, -w / 2 + 0.21, 0.92, 0);
    box(0.42, 1.55, effD, mainMat, w / 2 - 0.21, 0.92, 0);
    const cushMat = new THREE.MeshStandardMaterial({
      color: specialState ? 0xf3efe6 : new THREE.Color(color).offsetHSL(0, 0, 0.05),
      roughness: 0.85
    });
    box(w - 0.9, 0.36, effD - 0.7, cushMat, 0, 1.08, 0.3);
  } else if (type === 'tv_unit') {
    box(w, 1.15, d, mainMat, 0, 1.25, 0);
    box(0.32, 0.95, 0.72, whiteMat, -w * 0.28, 1.25, 0.12);
    box(4.3, 2.45, 0.12, darkMat, 0, 3.8, -d / 2 + 0.12);
    const led = box(4.0, 0.08, 0.06, ledMat, 0, 2.45, -d / 2 + 0.08);
    cabinetLedMeshes.push(led);
  } else if (type === 'dining_table') {
    const effD = specialState ? 3.2 : d;
    box(w, 0.16, effD, mainMat, 0, h - 0.08, 0);
    const lx = w / 2 - 0.25;
    const lz = effD / 2 - 0.2;
    [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].forEach(([x, z]) => box(0.15, h - 0.16, 0.15, darkMat, x, (h - 0.16) / 2, z));
  } else if (type === 'kitchen_east') {
    box(w, h - 0.15, d, mainMat, 0, (h - 0.15) / 2, 0);
    box(w + 0.08, 0.15, d + 0.05, whiteMat, 0, h - 0.075, 0);
    box(w * 0.65, 0.06, 1.9, metalMat, 0, h + 0.02, -d * 0.28);
    box(w * 0.65, 0.06, 2.2, darkMat, 0, h + 0.02, d * 0.28);
    box(1.15, 2.4, d * 0.55, whiteMat, w / 2 - 0.58, 6.2, d * 0.2);
    const led = box(0.08, 0.06, d * 0.54, ledMat, w / 2 - 1.05, 4.97, d * 0.2);
    cabinetLedMeshes.push(led);
  } else if (type === 'kitchen_west') {
    box(w, h - 0.15, d, mainMat, 0, (h - 0.15) / 2, 0);
    box(w + 0.06, 0.15, d + 0.04, whiteMat, 0, h - 0.075, 0);
    box(0.85, 0.12, d * 0.85, oakMat, -w / 2 + 0.42, 5.2, 0);
  } else if (type === 'fridge') {
    box(w, h, d, mainMat, 0, h / 2, 0);
    box(0.06, h * 0.42, 0.08, metalMat, -w * 0.3, h * 0.65, d / 2 + 0.04);
    box(0.06, h * 0.28, 0.08, metalMat, -w * 0.3, h * 0.25, d / 2 + 0.04);
  } else if (type === 'washbasin_vanity') {
    box(w, 1.4, d, mainMat, 0, 2.0, 0);
    box(w * 0.75, 0.35, d * 0.75, whiteMat, 0, 2.85, 0);
    const mir = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.05, metalness: 0.9 })
    );
    mir.rotation.x = Math.PI / 2;
    mir.scale.set(0.72, 1, 1.15);
    mir.position.set(0, 5.0, -d / 2 + 0.1);
    g.add(mir);
    const halo = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.04, 24), ledMat);
    halo.rotation.x = Math.PI / 2;
    halo.scale.set(0.72, 1, 1.15);
    halo.position.set(0, 5.0, -d / 2 + 0.05);
    g.add(halo);
    cabinetLedMeshes.push(halo);
  } else if (type === 'king_bed' || type === 'queen_bed') {
    box(w, 1.05, d, oakMat, 0, 0.525, 0);
    box(w - 0.2, 0.65, d - 0.25, whiteMat, 0, 1.38, 0.08);
    box(w + 0.15, h, 0.32, mainMat, 0, h / 2, -d / 2 + 0.16);
    box(w * 0.36, 0.35, 1.2, mainMat, -w * 0.24, 1.88, -d / 2 + 1.05);
    box(w * 0.36, 0.35, 1.2, mainMat, w * 0.24, 1.88, -d / 2 + 1.05);
  } else if (type === 'l_wardrobe') {
    const dep = 1.85;
    box(dep, h, d, mainMat, -w / 2 + dep / 2, h / 2, 0);
    box(w - dep, h, dep, mainMat, dep / 2, h / 2, d / 2 - dep / 2);
    if (specialState) {
      const led = box(0.08, h - 0.8, 0.08, ledMat, -w / 2 + dep + 0.06, h / 2, 0);
      cabinetLedMeshes.push(led);
    }
  } else if (type === 'wardrobe_slide') {
    box(w, h, d, mainMat, 0, h / 2, 0);
    const shift = specialState ? w * 0.22 : 0;
    box(w * 0.49, h - 0.1, 0.08, oakMat, -w * 0.24 + shift, h / 2, d / 2 + 0.05);
    if (specialState) {
      const led = box(w * 0.4, 0.08, 0.08, ledMat, -w * 0.24, h - 0.6, d / 2 + 0.01);
      cabinetLedMeshes.push(led);
    }
  } else if (type === 'sit_stand') {
    const dh = specialState ? 3.8 : h;
    box(w, 0.14, d, mainMat, 0, dh - 0.07, 0);
    box(0.2, dh - 0.14, 0.2, darkMat, -w / 2 + 0.35, (dh - 0.14) / 2, 0);
    box(0.2, dh - 0.14, 0.2, darkMat, w / 2 - 0.35, (dh - 0.14) / 2, 0);
    box(2.35, 1.35, 0.08, darkMat, -0.85, dh + 1.15, -d * 0.28);
    box(1.1, 1.65, 0.08, darkMat, 1.25, dh + 1.25, -d * 0.22);
  } else if (type === 'printer_3d') {
    box(w, 2.7, d, oakMat, 0, 1.35, 0);
    box(1.55, 1.6, 1.55, darkMat, 0, 3.55, 0);
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.1, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.45 })
    );
    win.position.set(0, 3.55, 0.78);
    g.add(win);
  } else if (type === 'treadmill') {
    box(w, 0.25, d, darkMat, 0, 0.125, 0);
    box(w * 0.86, 0.06, d * 0.74, new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9 }), 0, 0.28, 0);
  } else if (type === 'folding_chair' || type === 'armchair' || type === 'ergo_chair') {
    box(w, 0.18, d, mainMat, 0, 1.45, 0);
    box(w, h - 1.45, 0.16, mainMat, 0, 1.45 + (h - 1.45) / 2, -d / 2 + 0.08);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
      box(0.11, 1.4, 0.11, darkMat, sx * (w / 2 - 0.12), 0.7, sz * (d / 2 - 0.12))
    );
  } else if (type === 'plant') {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 1.2, 14), whiteMat);
    pot.position.y = 0.6;
    pot.castShadow = true;
    g.add(pot);
    const leaf = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.88, 1),
      new THREE.MeshStandardMaterial({ color: 0x4b7b59, roughness: 0.85 })
    );
    leaf.position.y = 2.3;
    leaf.scale.set(0.9, 1.5, 0.9);
    leaf.castShadow = true;
    g.add(leaf);
  } else if (type === 'floor_lamp') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 16), darkMat);
    base.position.y = 0.06;
    g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h - 0.8, 10), darkMat);
    pole.position.y = (h - 0.8) / 2;
    g.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 0.75, 16), ledMat);
    shade.position.y = h - 0.45;
    g.add(shade);
    cabinetLedMeshes.push(shade);
  } else if (type === 'split_ac') {
    box(w, h, d, whiteMat, 0, 7.8, 0);
  } else {
    box(w, h, d, mainMat, 0, h / 2, 0);
  }

  return g;
}
