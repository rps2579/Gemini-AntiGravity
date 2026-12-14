import * as THREE from 'three';

/**
 * Format decimal feet into feet & inches string, e.g. 5.5 -> 5'6".
 */
export function fmtFt(v) {
  const ft = Math.floor(v);
  const inch = Math.round((v - ft) * 12);
  return inch === 12 ? `${ft + 1}'0"` : `${ft}'${inch}"`;
}

/**
 * Point-to-point 3D tape measure controller.
 */
export class TapeMeasure {
  constructor(scene, badgeEl) {
    this.scene = scene;
    this.badgeEl = badgeEl;
    this.active = false;
    this.points = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.midPoint = null;
  }

  setActive(val) {
    this.active = val;
    if (!val) this.clear();
  }

  clear() {
    this.points = [];
    this.midPoint = null;
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.badgeEl.classList.add('hidden');
  }

  addPoint(worldPt) {
    if (this.points.length >= 2) {
      this.clear();
    }
    const pt = worldPt.clone();
    this.points.push(pt);

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    marker.position.copy(pt);
    this.group.add(marker);

    if (this.points.length === 2) {
      const [a, b] = this.points;
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfbbf24, linewidth: 2 }));
      this.group.add(line);

      const distFt = a.distanceTo(b);
      const distCm = Math.round(distFt * 30.48);
      this.midPoint = a.clone().add(b).multiplyScalar(0.5);
      this.badgeEl.textContent = `${fmtFt(distFt)} (${distCm} cm)`;
      this.badgeEl.classList.remove('hidden');
      return distFt;
    }
    return null;
  }

  updateBadgePosition(camera) {
    if (!this.midPoint || this.points.length < 2) return;
    const p = this.midPoint.clone().project(camera);
    if (p.z > 1) {
      this.badgeEl.style.opacity = '0';
      return;
    }
    this.badgeEl.style.opacity = '1';
    this.badgeEl.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
    this.badgeEl.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
}
