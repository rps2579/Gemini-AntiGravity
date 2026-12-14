import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSharedTextures } from './textures.js';
import { buildArchitectureAndRoof } from './architecture.js';
import { createFurnitureMesh } from './furniture.js';
import { TapeMeasure, fmtFt } from './measure.js';

const STORAGE_KEY = 'keeana_flat201_v2';

let plan, catalog, defaultLayout;
let FLAT_W, FLAT_L, OFFSET_X, OFFSET_Z;
let scene, camera, renderer, controls, flatGroup;
let sunLight, hemiLight, ambientLight;
let archRefs;
let textures;
let tapeMeasure;

let cabinetLedMeshes = [];
let furnitureItems = [];
let selectedItem = null;
let selectionBox = null;

let roofMode = 'smart';
let wallMode = 'full';
let camMode = 'orbit';
let savedOrbitState = { roofMode: 'smart', wallMode: 'full' };
let lightPreset = 'morning';
let coveBright = 0.80;
let coveTemp = 3000;
let cabBright = 0.85;
let snapGrid = true;
let showLabels = true;
let activeRoom = 'whole';

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();
let isDraggingItem = false;
let dragOffset = new THREE.Vector3();

let camTweenPos = null;
let camTweenLook = null;
let walkYaw = -Math.PI / 2;
let walkPitch = 0;
let isWalkLooking = false;
let lastWalkX = 0;
let lastWalkY = 0;
let walkDownX = 0;
let walkDownY = 0;
let walkMoved = false;
const walkKeys = { fwd: false, back: false, left: false, right: false };

const labelEls = [];
let toastTimer = null;

async function init() {
  [plan, catalog, defaultLayout] = await Promise.all([
    fetch('./data/plan.json').then(r => r.json()),
    fetch('./data/catalog.json').then(r => r.json()),
    fetch('./data/layouts/recommended.json').then(r => r.json())
  ]);

  FLAT_W = plan.constants.flatW;
  FLAT_L = plan.constants.flatL;
  OFFSET_X = -FLAT_W / 2;
  OFFSET_Z = -FLAT_L / 2;

  textures = createSharedTextures();

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141820);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.15, 220);
  camera.position.set(27, 26, 24);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.getElementById('canvas-container').appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minDistance = 4;
  controls.maxDistance = 175;
  controls.target.set(0, 3.0, 1.0);
  controls.addEventListener('start', () => {
    camTweenPos = null;
    camTweenLook = null;
  });

  hemiLight = new THREE.HemisphereLight(0xfffaf0, 0x3a4150, 0.65);
  scene.add(hemiLight);

  ambientLight = new THREE.AmbientLight(0xffffff, 0.28);
  scene.add(ambientLight);

  sunLight = new THREE.DirectionalLight(0xfff4df, 1.15);
  sunLight.position.set(36, 32, 4);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -32;
  sunLight.shadow.camera.right = 32;
  sunLight.shadow.camera.top = 32;
  sunLight.shadow.camera.bottom = -32;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  flatGroup = new THREE.Group();
  flatGroup.position.set(OFFSET_X, 0, OFFSET_Z);
  scene.add(flatGroup);

  archRefs = buildArchitectureAndRoof(flatGroup, plan, textures);
  tapeMeasure = new TapeMeasure(scene, document.getElementById('measure-badge'));

  buildRoomLabels();
  setupUI();
  setupInteractions();

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      loadLayout(Array.isArray(parsed) ? parsed : parsed.items);
      showToast('Restored your saved layout');
    } catch {
      loadLayout(defaultLayout.items);
    }
  } else {
    loadLayout(defaultLayout.items);
  }

  applyRoofMode('smart');
  applyWallMode('full');
  updateLighting();
  animate();
}

function applyRoofMode(mode) {
  roofMode = mode;
  document.querySelectorAll('.roof-btn').forEach(b => b.classList.toggle('active', b.dataset.roof === mode));
  if (mode === 'off') {
    archRefs.smartRoofGroup.visible = false;
    archRefs.solidRoofGroup.visible = false;
  } else if (mode === 'smart') {
    archRefs.smartRoofGroup.visible = true;
    archRefs.solidRoofGroup.visible = false;
  } else {
    archRefs.smartRoofGroup.visible = true;
    archRefs.solidRoofGroup.visible = true;
  }
}

function applyWallMode(mode) {
  wallMode = mode;
  document.querySelectorAll('.wall-btn').forEach(b => b.classList.toggle('active', b.dataset.wall === mode));
  archRefs.wallObjects.forEach(obj => {
    obj.visible = true;
    if (mode === 'half') {
      if (obj.userData.isLintel) {
        obj.visible = false;
      } else if (obj.userData.isWindow) {
        const avail = Math.max(0.2, 4.0 - obj.userData.sillH);
        obj.scale.y = Math.min(1, avail / (obj.userData.topH - obj.userData.sillH));
      } else if (obj.userData.isDoor) {
        obj.scale.y = 4.0 / 7.0;
      } else {
        const origH = obj.userData.fullH - obj.userData.baseH;
        const clampH = Math.min(origH, Math.max(0.1, 4.0 - obj.userData.baseH));
        obj.scale.y = clampH / origH;
      }
    } else {
      obj.scale.y = 1;
    }
  });

  // Hide 10' beams/coves/fans in Half 4' mode so they don't float across the view
  if (mode === 'half') {
    archRefs.smartRoofGroup.visible = false;
    archRefs.solidRoofGroup.visible = false;
  } else {
    applyRoofMode(roofMode);
  }
}

function segmentsIntersect2D(ax, az, bx, bz, cx, cz, dx, dz) {
  const ccw = (p1x, p1z, p2x, p2z, p3x, p3z) => (p3z - p1z) * (p2x - p1x) > (p2z - p1z) * (p3x - p1x);
  return ccw(ax, az, cx, cz, dx, dz) !== ccw(bx, bz, cx, cz, dx, dz) &&
    ccw(ax, az, bx, bz, cx, cz) !== ccw(ax, az, bx, bz, dx, dz);
}

function updateAutoHideWalls() {
  if (wallMode !== 'autohide' || camMode === 'walk') return;
  const cx = camera.position.x;
  const cz = camera.position.z;
  const tx = controls.target.x;
  const tz = controls.target.z;

  archRefs.wallObjects.forEach(obj => {
    const { x1, z1, x2, z2, extSide } = obj.userData;
    let hide = false;
    if (extSide === 'east' && cx > FLAT_W / 2) hide = true;
    if (extSide === 'west' && cx < -FLAT_W / 2) hide = true;
    if (extSide === 'south' && cz > FLAT_L / 2) hide = true;
    if (extSide === 'north' && cz < -FLAT_L / 2) hide = true;
    if (!hide && x1 !== undefined) {
      hide = segmentsIntersect2D(cx, cz, tx, tz, x1 + OFFSET_X, z1 + OFFSET_Z, x2 + OFFSET_X, z2 + OFFSET_Z);
    }
    obj.visible = !hide;
  });
}

function addFurniture(cfg) {
  const id = 'f_' + Math.random().toString(36).slice(2, 9);
  const data = {
    id,
    type: cfg.type || 'custom_cab',
    name: cfg.name || 'Custom Cabinet',
    w: cfg.w || 3.0,
    d: cfg.d || 1.8,
    h: cfg.h || 2.8,
    x: cfg.x ?? 10.0,
    z: cfg.z ?? 25.0,
    rot: cfg.rot || 0,
    color: cfg.color || '#f3efe6',
    special: Boolean(cfg.special),
    specialState: Boolean(cfg.specialState)
  };

  const wrapper = new THREE.Group();
  wrapper.position.set(data.x, 0, data.z);
  wrapper.rotation.y = THREE.MathUtils.degToRad(data.rot);
  wrapper.userData = { furnitureId: id };
  wrapper.add(createFurnitureMesh(data, { texOak: textures.oak, cabBright, cabinetLedMeshes }));
  flatGroup.add(wrapper);

  const rec = { ...data, group: wrapper };
  furnitureItems.push(rec);
  return rec;
}

function rebuildFurniture(item) {
  while (item.group.children.length > 0) item.group.remove(item.group.children[0]);
  item.group.add(createFurnitureMesh(item, { texOak: textures.oak, cabBright, cabinetLedMeshes }));
  if (selectedItem && selectedItem.id === item.id) {
    updateSelectionBox();
    syncInspector();
  }
}

function selectItem(item) {
  selectedItem = item;
  if (selectionBox) {
    scene.remove(selectionBox);
    selectionBox = null;
  }
  if (item) {
    selectionBox = new THREE.BoxHelper(item.group, 0xf3dbb2);
    scene.add(selectionBox);
    document.getElementById('inspector-panel').classList.remove('hidden');
    syncInspector();
  } else {
    document.getElementById('inspector-panel').classList.add('hidden');
  }
}

function updateSelectionBox() {
  if (selectionBox && selectedItem) selectionBox.setFromObject(selectedItem.group);
}

function clearAllFurniture() {
  furnitureItems.forEach(f => flatGroup.remove(f.group));
  furnitureItems = [];
  cabinetLedMeshes = [];
  selectItem(null);
}

function loadLayout(arr) {
  clearAllFurniture();
  arr.forEach(addFurniture);
  updateLighting();
}

function serializeLayout() {
  return furnitureItems.map(({ group, id, ...rest }) => rest);
}

function setCameraMode(mode) {
  if (camMode === 'orbit' && mode !== 'orbit') {
    savedOrbitState = { roofMode, wallMode };
  }
  camMode = mode;
  document.querySelectorAll('.cammode-btn').forEach(b => b.classList.toggle('active', b.dataset.cammode === mode));
  document.getElementById('walk-pad').classList.toggle('hidden', mode !== 'walk');

  if (mode === 'walk') {
    controls.enabled = false;
    camera.fov = 65;
    camera.updateProjectionMatrix();
    applyRoofMode('solid');
    applyWallMode('full');
    jumpToRoom(activeRoom === 'whole' ? 'hall' : activeRoom);
    showToast('Walkthrough: WASD / Arrows to walk, drag to look, tap furniture to select');
  } else if (mode === 'top') {
    controls.enabled = true;
    camera.fov = 20;
    camera.updateProjectionMatrix();
    applyRoofMode('off');
    applyWallMode(savedOrbitState.wallMode);
    controls.minAzimuthAngle = 0;
    controls.maxAzimuthAngle = 0;
    camTweenPos = null;
    camTweenLook = null;
    camera.position.set(0, 145, 0.01);
    controls.target.set(0, 0, 0);
    controls.update();
  } else {
    controls.enabled = true;
    camera.fov = 45;
    camera.updateProjectionMatrix();
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    applyRoofMode(savedOrbitState.roofMode);
    applyWallMode(savedOrbitState.wallMode);
    jumpToRoom(activeRoom);
  }
}

function jumpToRoom(room) {
  activeRoom = room;
  document.querySelectorAll('.room-btn').forEach(b => b.classList.toggle('active', b.dataset.room === room));

  const wx = x => x + OFFSET_X;
  const wz = z => z + OFFSET_Z;

  if (camMode === 'walk') {
    const walkPts = {
      whole: { p: [wx(10.0), 5.5, wz(25.0)], yaw: Math.PI / 2 },
      hall: { p: [wx(13.0), 5.5, wz(25.0)], yaw: Math.PI / 2 },
      kitchen: { p: [wx(16.6), 5.5, wz(31.5)], yaw: Math.PI },
      master: { p: [wx(11.0), 5.5, wz(34.0)], yaw: Math.PI / 2.2 },
      dress: { p: [wx(3.5), 5.5, wz(42.0)], yaw: Math.PI },
      bed2: { p: [wx(11.5), 5.5, wz(16.5)], yaw: Math.PI / 2.4 },
      study: { p: [wx(17.5), 5.5, wz(13.0)], yaw: 0.35 }
    };
    const wp = walkPts[room] || walkPts.hall;
    camera.position.set(...wp.p);
    walkYaw = wp.yaw;
    walkPitch = -0.05;
    updateWalkLook();
    return;
  }

  if (camMode === 'top') {
    const [sx, sz] = plan.spawnCenters[room] || [FLAT_W / 2, FLAT_L / 2];
    const tx = room === 'whole' ? 0 : wx(sx);
    const tz = room === 'whole' ? 0 : wz(sz);
    const h = room === 'whole' ? 145 : 75;
    camTweenPos = new THREE.Vector3(tx, h, tz + 0.01);
    camTweenLook = new THREE.Vector3(tx, 0, tz);
    return;
  }

  const orbitPts = {
    whole: { p: [27, 26, 24], l: [0, 3.0, 1.0] },
    hall: { p: [wx(17.2), 7.5, wz(29.0)], l: [wx(5.5), 2.5, wz(24.5)] },
    kitchen: { p: [wx(16.6), 7.5, wz(31.2)], l: [wx(16.6), 2.5, wz(38.5)] },
    master: { p: [wx(11.8), 7.5, wz(32.0)], l: [wx(4.5), 2.5, wz(37.0)] },
    dress: { p: [wx(4.5), 7.5, wz(40.5)], l: [wx(3.0), 2.5, wz(45.0)] },
    bed2: { p: [wx(11.8), 7.5, wz(17.8)], l: [wx(5.5), 2.5, wz(13.5)] },
    study: { p: [wx(18.5), 7.5, wz(13.2)], l: [wx(14.8), 2.5, wz(8.8)] }
  };
  const op = orbitPts[room] || orbitPts.whole;
  camTweenPos = new THREE.Vector3(...op.p);
  camTweenLook = new THREE.Vector3(...op.l);
}

function updateWalkLook() {
  const euler = new THREE.Euler(walkPitch, walkYaw, 0, 'YXZ');
  camera.quaternion.setFromEuler(euler);
}

function updateLighting() {
  const t = (coveTemp - 2700) / 1300;
  const coveCol = new THREE.Color(0xffb85c).lerp(new THREE.Color(0xfff4e0), t);

  if (lightPreset === 'morning') {
    scene.background.setHex(0x171c26);
    sunLight.intensity = 1.25;
    sunLight.color.setHex(0xfff3db);
    hemiLight.intensity = 0.72;
    ambientLight.intensity = 0.30;
  } else if (lightPreset === 'daylight') {
    scene.background.setHex(0x1c212b);
    sunLight.intensity = 0.85;
    sunLight.color.setHex(0xffffff);
    hemiLight.intensity = 0.85;
    ambientLight.intensity = 0.42;
  } else {
    scene.background.setHex(0x0c0f15);
    sunLight.intensity = 0.12;
    hemiLight.intensity = 0.22;
    ambientLight.intensity = 0.16;
  }

  const eveningBoost = lightPreset === 'evening' ? 1.55 : 0.75;
  archRefs.coveMeshes.forEach(m => {
    m.material.color.copy(coveCol);
    m.material.emissive.copy(coveCol);
    m.material.emissiveIntensity = coveBright * 2.1 * eveningBoost;
  });
  archRefs.coveLights.forEach(pl => {
    pl.color.copy(coveCol);
    pl.intensity = coveBright * 0.95 * eveningBoost;
  });
  archRefs.cobLights.forEach(b => {
    b.material.emissive.copy(coveCol);
    b.material.emissiveIntensity = coveBright * 1.4;
  });
  cabinetLedMeshes.forEach(m => {
    if (m.material && m.material.emissive) {
      m.material.emissive.copy(coveCol);
      m.material.emissiveIntensity = cabBright * 2.0;
    }
  });
}

function getPointerNDC(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}

function findItem(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData && cur.userData.furnitureId) {
      return furnitureItems.find(f => f.id === cur.userData.furnitureId);
    }
    cur = cur.parent;
  }
  return null;
}

function setupInteractions() {
  const dom = renderer.domElement;

  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (tapeMeasure.active) {
      getPointerNDC(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(flatGroup, true);
      let pt = null;
      if (hits.length > 0) {
        pt = hits[0].point;
      } else if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
        pt = hitPt;
      }
      if (pt) {
        const dist = tapeMeasure.addPoint(pt);
        if (dist !== null) showToast(`Measured: ${fmtFt(dist)}`);
      }
      return;
    }

    if (camMode === 'walk') {
      isWalkLooking = true;
      lastWalkX = e.clientX;
      lastWalkY = e.clientY;
      walkDownX = e.clientX;
      walkDownY = e.clientY;
      walkMoved = false;
      return;
    }

    getPointerNDC(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(furnitureItems.map(f => f.group), true);
    if (hits.length > 0) {
      const item = findItem(hits[0].object);
      if (item) {
        selectItem(item);
        isDraggingItem = true;
        controls.enabled = false;
        if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
          const local = hitPt.clone().sub(flatGroup.position);
          dragOffset.set(item.x - local.x, 0, item.z - local.z);
        }
        updateDragHud(true);
      }
    } else {
      selectItem(null);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (camMode === 'walk' && isWalkLooking) {
      const dx = e.clientX - lastWalkX;
      const dy = e.clientY - lastWalkY;
      lastWalkX = e.clientX;
      lastWalkY = e.clientY;
      if (Math.hypot(e.clientX - walkDownX, e.clientY - walkDownY) > 5) {
        walkMoved = true;
      }
      walkYaw -= dx * 0.0045;
      walkPitch = Math.max(-1.1, Math.min(1.1, walkPitch - dy * 0.0045));
      updateWalkLook();
      return;
    }
    if (!isDraggingItem || !selectedItem) return;
    getPointerNDC(e);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
      const local = hitPt.clone().sub(flatGroup.position);
      let nx = local.x + dragOffset.x;
      let nz = local.z + dragOffset.z;
      if (snapGrid) {
        nx = Math.round(nx * 4) / 4;
        nz = Math.round(nz * 4) / 4;
      }
      nx = Math.max(0.4, Math.min(FLAT_W - 0.4, nx));
      nz = Math.max(0.4, Math.min(FLAT_L - 0.4, nz));
      selectedItem.x = nx;
      selectedItem.z = nz;
      selectedItem.group.position.set(nx, 0, nz);
      updateSelectionBox();
      updateDragHud(true);
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (camMode === 'walk' && isWalkLooking && !walkMoved) {
      getPointerNDC(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(furnitureItems.map(f => f.group), true);
      selectItem(hits.length > 0 ? findItem(hits[0].object) : null);
    }
    isWalkLooking = false;
    if (isDraggingItem) {
      isDraggingItem = false;
      if (camMode !== 'walk') controls.enabled = true;
      updateDragHud(false);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') walkKeys.fwd = true;
    if (k === 's' || e.key === 'ArrowDown') walkKeys.back = true;
    if (k === 'a' || e.key === 'ArrowLeft') walkKeys.left = true;
    if (k === 'd' || e.key === 'ArrowRight') walkKeys.right = true;
    if (e.key === 'Escape') {
      selectItem(null);
      if (tapeMeasure.active) {
        tapeMeasure.setActive(false);
        document.getElementById('btn-measure').classList.remove('active');
      }
    }
    if (selectedItem && k === 'r') rotateSelected(90);
    if (selectedItem && (e.key === 'Delete' || e.key === 'Backspace')) {
      flatGroup.remove(selectedItem.group);
      furnitureItems = furnitureItems.filter(f => f.id !== selectedItem.id);
      selectItem(null);
      showToast('Item deleted');
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') walkKeys.fwd = false;
    if (k === 's' || e.key === 'ArrowDown') walkKeys.back = false;
    if (k === 'a' || e.key === 'ArrowLeft') walkKeys.left = false;
    if (k === 'd' || e.key === 'ArrowRight') walkKeys.right = false;
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function updateDragHud(show) {
  const hud = document.getElementById('drag-hud');
  if (!show || !selectedItem) {
    hud.classList.add('hidden');
    return;
  }
  hud.classList.remove('hidden');
  document.getElementById('hud-name').textContent = selectedItem.name;
  document.getElementById('hud-dims').textContent = `${fmtFt(selectedItem.w)} × ${fmtFt(selectedItem.d)} × ${fmtFt(selectedItem.h)}`;
  document.getElementById('hud-pos').textContent = `X: ${fmtFt(selectedItem.x)}  Z: ${fmtFt(selectedItem.z)}`;
}

function rotateSelected(deg) {
  if (!selectedItem) return;
  selectedItem.rot = (selectedItem.rot + deg + 360) % 360;
  selectedItem.group.rotation.y = THREE.MathUtils.degToRad(selectedItem.rot);
  updateSelectionBox();
  syncInspector();
}

function syncInspector() {
  if (!selectedItem) return;
  document.getElementById('insp-name').textContent = selectedItem.name;
  document.getElementById('insp-dims-text').textContent = `${fmtFt(selectedItem.w)} × ${fmtFt(selectedItem.d)} × ${fmtFt(selectedItem.h)}`;
  document.getElementById('insp-w-lbl').textContent = fmtFt(selectedItem.w);
  document.getElementById('insp-d-lbl').textContent = fmtFt(selectedItem.d);
  document.getElementById('insp-h-lbl').textContent = fmtFt(selectedItem.h);
  document.getElementById('insp-w-sl').value = selectedItem.w;
  document.getElementById('insp-d-sl').value = selectedItem.d;
  document.getElementById('insp-h-sl').value = selectedItem.h;
  document.getElementById('insp-rot-lbl').textContent = `${Math.round(selectedItem.rot)}°`;

  const box = document.getElementById('insp-state-box');
  if (selectedItem.special) {
    box.classList.remove('hidden');
    const btn = document.getElementById('insp-state-btn');
    const badge = document.getElementById('insp-state-badge');
    const st = selectedItem.specialState;
    if (selectedItem.type === 'sofa_bed') {
      badge.textContent = st ? "6'×5' Guest Bed" : '3-Seater Sofa';
      btn.textContent = st ? 'Fold Back to Sofa' : "Unfold to 6'×5' Guest Bed";
    } else if (selectedItem.type === 'dining_table') {
      badge.textContent = st ? 'Expanded 6-Seater' : 'Slim Console';
      btn.textContent = st ? 'Fold to Slim Console' : 'Expand to 6-Seater';
    } else if (selectedItem.type === 'sit_stand') {
      badge.textContent = st ? "Standing (3.8')" : "Seated (2.5')";
      btn.textContent = st ? "Lower to Seated (2.5')" : "Raise to Standing (3.8')";
    } else {
      badge.textContent = st ? 'Doors Open + LEDs' : 'Closed';
      btn.textContent = st ? 'Close Wardrobe Doors' : 'Open Doors / Interior LEDs';
    }
  } else {
    box.classList.add('hidden');
  }
}

function getFinishName(hex) {
  const found = plan.finishes.find(f => f.hex.toLowerCase() === hex.toLowerCase());
  return found ? found.name : hex;
}

function openCutListModal() {
  const tbody = document.getElementById('cutlist-tbody');
  tbody.innerHTML = '';
  furnitureItems.forEach((item, idx) => {
    const tr = document.createElement('tr');
    tr.className = 'border-b border-white/5 hover:bg-white/5';
    tr.innerHTML = `
      <td class="py-2 pr-2 text-slate-400 font-mono">${idx + 1}</td>
      <td class="py-2 pr-2 font-medium text-white">${item.name}</td>
      <td class="py-2 pr-2 font-mono text-amber-200 whitespace-nowrap">${fmtFt(item.w)} × ${fmtFt(item.d)} × ${fmtFt(item.h)}</td>
      <td class="py-2 flex items-center gap-1.5 whitespace-nowrap">
        <span class="w-3 h-3 rounded-full border border-white/25 inline-block shrink-0" style="background:${item.color}"></span>
        <span class="text-slate-300">${getFinishName(item.color)}</span>
      </td>
    `;
    tbody.appendChild(tr);
  });
  document.getElementById('cutlist-count').textContent = `${furnitureItems.length} items`;
  document.getElementById('cutlist-modal').classList.remove('hidden');
}

function setupUI() {
  document.querySelectorAll('.roof-btn').forEach(b => b.addEventListener('click', () => applyRoofMode(b.dataset.roof)));
  document.querySelectorAll('.wall-btn').forEach(b => b.addEventListener('click', () => applyWallMode(b.dataset.wall)));
  document.querySelectorAll('.cammode-btn').forEach(b => b.addEventListener('click', () => setCameraMode(b.dataset.cammode)));
  document.querySelectorAll('.room-btn').forEach(b => b.addEventListener('click', () => jumpToRoom(b.dataset.room)));

  // Mobile Controls Panel Toggle
  const ctrlPanel = document.getElementById('controls-panel');
  document.getElementById('btn-mobile-controls').addEventListener('click', (e) => {
    e.stopPropagation();
    ctrlPanel.classList.toggle('hidden');
  });

  // Catalog Drawer
  const drawer = document.getElementById('catalog-drawer');
  document.getElementById('btn-toggle-catalog').addEventListener('click', () => drawer.classList.toggle('-translate-x-[115%]'));
  document.getElementById('btn-close-catalog').addEventListener('click', () => drawer.classList.add('-translate-x-[115%]'));

  const catList = document.getElementById('catalog-list');
  catalog.forEach(item => {
    const el = document.createElement('button');
    el.className = 'w-full text-left p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 hover:border-amber-200/30 flex items-center gap-2.5 transition';
    el.innerHTML = `
      <div class="w-8 h-8 rounded-lg bg-black/30 flex items-center justify-center text-base shrink-0">${item.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-medium text-white truncate">${item.name}</div>
        <div class="text-[10px] text-slate-400 font-mono">${fmtFt(item.w)} × ${fmtFt(item.d)} × ${fmtFt(item.h)}</div>
      </div>
      <span class="text-amber-200 text-xs font-bold">+</span>
    `;
    el.addEventListener('click', () => {
      const [sx, sz] = plan.spawnCenters[activeRoom] || [10, 25];
      const created = addFurniture({ ...item, x: sx, z: sz });
      selectItem(created);
      showToast(`Added ${created.name}`);
    });
    catList.appendChild(el);
  });

  // Lighting Popover
  const lPop = document.getElementById('lighting-popover');
  document.getElementById('btn-light-panel').addEventListener('click', (e) => {
    e.stopPropagation();
    lPop.classList.toggle('hidden');
  });
  document.getElementById('close-light-panel').addEventListener('click', () => lPop.classList.add('hidden'));
  document.querySelectorAll('.lpreset-btn').forEach(b => b.addEventListener('click', () => {
    lightPreset = b.dataset.lpreset;
    document.querySelectorAll('.lpreset-btn').forEach(x => x.classList.toggle('active', x === b));
    updateLighting();
  }));
  document.getElementById('sl-cove-bright').addEventListener('input', (e) => {
    coveBright = e.target.value / 100;
    document.getElementById('val-cove-bright').textContent = `${e.target.value}%`;
    updateLighting();
  });
  document.getElementById('sl-cove-temp').addEventListener('input', (e) => {
    coveTemp = Number(e.target.value);
    document.getElementById('val-cove-temp').textContent = `${coveTemp}K`;
    updateLighting();
  });
  document.getElementById('sl-cab-bright').addEventListener('input', (e) => {
    cabBright = e.target.value / 100;
    document.getElementById('val-cab-bright').textContent = `${e.target.value}%`;
    updateLighting();
  });

  // Measure Tool
  document.getElementById('btn-measure').addEventListener('click', (e) => {
    const next = !tapeMeasure.active;
    tapeMeasure.setActive(next);
    e.currentTarget.classList.toggle('active', next);
    showToast(next ? 'Tape Measure: Click any 2 points' : 'Tape Measure off');
  });

  // Cut-List Modal
  document.getElementById('btn-cutlist').addEventListener('click', openCutListModal);
  document.getElementById('close-cutlist').addEventListener('click', () => {
    document.getElementById('cutlist-modal').classList.add('hidden');
  });
  document.getElementById('btn-copy-cutlist-csv').addEventListener('click', async () => {
    const header = 'Item,Width,Depth,Height,Finish,X,Z,Rotation';
    const rows = furnitureItems.map(f =>
      `"${f.name.replace(/"/g, '""')}",${fmtFt(f.w)},${fmtFt(f.d)},${fmtFt(f.h)},"${getFinishName(f.color)}",${fmtFt(f.x)},${fmtFt(f.z)},${Math.round(f.rot)}°`
    );
    await navigator.clipboard.writeText([header, ...rows].join('\n'));
    showToast('Copied CSV to clipboard');
  });

  // Snap, Labels, Save, Export, Import, Reset
  document.getElementById('btn-snap').addEventListener('click', (e) => {
    snapGrid = !snapGrid;
    e.currentTarget.classList.toggle('active', snapGrid);
  });
  document.getElementById('btn-labels').addEventListener('click', (e) => {
    showLabels = !showLabels;
    document.getElementById('labels-layer').style.display = showLabels ? 'block' : 'none';
    e.currentTarget.classList.toggle('active', showLabels);
  });
  document.getElementById('btn-save').addEventListener('click', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeLayout()));
    showToast('Layout saved to browser!');
  });
  document.getElementById('btn-export').addEventListener('click', () => {
    const payload = {
      name: 'Keeana Eleve Flat 201 Custom Layout',
      exportedAt: new Date().toISOString(),
      items: serializeLayout()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'keeana-flat201-layout.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported layout JSON');
  });
  const importInput = document.getElementById('import-file-input');
  document.getElementById('btn-import').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const items = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(items)) throw new Error('Invalid layout');
      loadLayout(items);
      showToast(`Imported ${items.length} items`);
    } catch {
      showToast('Invalid JSON layout file');
    }
    importInput.value = '';
  });
  document.getElementById('btn-reset').addEventListener('click', () => {
    loadLayout(defaultLayout.items);
    showToast('Reset to recommended minimalist layout');
  });

  // Inspector Controls
  document.getElementById('insp-close').addEventListener('click', () => selectItem(null));
  document.getElementById('insp-state-btn').addEventListener('click', () => {
    if (!selectedItem || !selectedItem.special) return;
    selectedItem.specialState = !selectedItem.specialState;
    rebuildFurniture(selectedItem);
  });
  ['w', 'd', 'h'].forEach(ax => {
    document.getElementById(`insp-${ax}-sl`).addEventListener('input', (e) => {
      if (!selectedItem) return;
      selectedItem[ax] = parseFloat(e.target.value);
      rebuildFurniture(selectedItem);
    });
  });
  document.querySelectorAll('.rot-btn').forEach(b => b.addEventListener('click', () => rotateSelected(parseFloat(b.dataset.rot))));
  document.getElementById('insp-dup').addEventListener('click', () => {
    if (!selectedItem) return;
    const { group, id, ...rest } = selectedItem;
    const copy = addFurniture({ ...rest, x: rest.x + 1.0, z: rest.z + 1.0 });
    selectItem(copy);
    showToast('Duplicated item');
  });
  document.getElementById('insp-del').addEventListener('click', () => {
    if (!selectedItem) return;
    flatGroup.remove(selectedItem.group);
    furnitureItems = furnitureItems.filter(f => f.id !== selectedItem.id);
    selectItem(null);
    showToast('Item deleted');
  });

  // Swatches
  const swBox = document.getElementById('insp-swatches');
  plan.finishes.forEach(f => {
    const b = document.createElement('button');
    b.className = 'w-7 h-7 rounded-full border-2 border-white/25 hover:scale-110 transition';
    b.style.background = f.hex;
    b.title = f.name;
    b.addEventListener('click', () => {
      if (!selectedItem) return;
      selectedItem.color = f.hex;
      rebuildFurniture(selectedItem);
    });
    swBox.appendChild(b);
  });

  // Walkthrough On-Screen D-Pad
  document.querySelectorAll('.wpad-btn').forEach(b => {
    const dir = b.dataset.dir;
    b.addEventListener('pointerdown', () => { walkKeys[dir] = true; });
    b.addEventListener('pointerup', () => { walkKeys[dir] = false; });
    b.addEventListener('pointerleave', () => { walkKeys[dir] = false; });
  });
}

function buildRoomLabels() {
  const layer = document.getElementById('labels-layer');
  plan.roomLabels.forEach(r => {
    const el = document.createElement('div');
    el.className = 'room-label';
    el.innerHTML = `${r.name}<span>${r.dims}</span>`;
    layer.appendChild(el);
    labelEls.push({ el, pos: new THREE.Vector3(r.x + OFFSET_X, 0.3, r.z + OFFSET_Z) });
  });
}

function updateRoomLabels() {
  if (!showLabels || camMode === 'walk') {
    document.getElementById('labels-layer').style.opacity = camMode === 'walk' ? '0' : '1';
    return;
  }
  document.getElementById('labels-layer').style.opacity = '1';
  const w = window.innerWidth;
  const h = window.innerHeight;
  labelEls.forEach(({ el, pos }) => {
    const p = pos.clone().project(camera);
    if (p.z > 1) {
      el.style.opacity = '0';
    } else {
      el.style.opacity = '1';
      el.style.left = `${(p.x * 0.5 + 0.5) * w}px`;
      el.style.top = `${(-p.y * 0.5 + 0.5) * h}px`;
    }
  });
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function collidesWithWall(wx, wz) {
  const lx = wx - OFFSET_X;
  const lz = wz - OFFSET_Z;
  for (const c of archRefs.colliders) {
    const dx = c.x2 - c.x1;
    const dz = c.z2 - c.z1;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((lx - c.x1) * dx + (lz - c.z1) * dz) / lenSq));
    const px = c.x1 + t * dx;
    const pz = c.z1 + t * dz;
    if (Math.hypot(lx - px, lz - pz) < c.pad) return true;
  }
  return false;
}

function animate() {
  requestAnimationFrame(animate);

  archRefs.ceilingFans.forEach(r => { r.rotation.y += 0.045; });

  if (camMode === 'walk') {
    const speed = 0.16;
    const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), walkYaw);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), walkYaw);
    let moveX = 0;
    let moveZ = 0;
    if (walkKeys.fwd) { moveX += fwd.x * speed; moveZ += fwd.z * speed; }
    if (walkKeys.back) { moveX -= fwd.x * speed; moveZ -= fwd.z * speed; }
    if (walkKeys.right) { moveX += right.x * speed; moveZ += right.z * speed; }
    if (walkKeys.left) { moveX -= right.x * speed; moveZ -= right.z * speed; }

    const nextX = Math.max(OFFSET_X + 0.8, Math.min(OFFSET_X + FLAT_W - 0.8, camera.position.x + moveX));
    if (!collidesWithWall(nextX, camera.position.z)) camera.position.x = nextX;

    const nextZ = Math.max(OFFSET_Z + 0.8, Math.min(OFFSET_Z + FLAT_L - 0.8, camera.position.z + moveZ));
    if (!collidesWithWall(camera.position.x, nextZ)) camera.position.z = nextZ;

    camera.position.y = 5.5;
  } else {
    if (camTweenPos && camTweenLook) {
      camera.position.lerp(camTweenPos, 0.08);
      controls.target.lerp(camTweenLook, 0.08);
      if (camera.position.distanceTo(camTweenPos) < 0.15) {
        camTweenPos = null;
        camTweenLook = null;
      }
    }
    controls.update();
    updateAutoHideWalls();
  }

  updateRoomLabels();
  tapeMeasure.updateBadgePosition(camera);
  renderer.render(scene, camera);
}

window.addEventListener('load', init);
