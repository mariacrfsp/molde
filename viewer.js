// 3D viewer built with three.js. Shows an object made of simple parts.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { materialStyle } from './materials.js';

const DEG = Math.PI / 180;

function geometryFor(p) {
  const s = p.size || {};
  switch (p.shape) {
    case 'rod': {
      const len = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]) || 0.01;
      return new THREE.CylinderGeometry(s.r, s.r, len, 12);
    }
    case 'cylinder':
      return new THREE.CylinderGeometry(s.r, s.r, s.h, 48);
    case 'tube':
      return new THREE.CylinderGeometry(s.r, s.r, s.h, 48, 1, true);
    case 'cone':
      return new THREE.CylinderGeometry(Math.max(0.01, s.rTop || 0), s.r, s.h, 48, 1, true);
    case 'sphere':
      return new THREE.SphereGeometry(s.r, 32, 16);
    default:
      return new THREE.BoxGeometry(s.w, s.h, s.d);
  }
}

export class Viewer {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = { interactive: true, ...opts };

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setClearColor(0xffffff, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 10000);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e2da, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(60, 120, 80);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-80, 40, -60);
    this.scene.add(fill);

    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.meshes = new Map();
    this.grid = null;
    this.highlight = null;
    this.explode = 0;

    if (this.opts.interactive) {
      this.controls = new OrbitControls(this.camera, r.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
    }

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();

    this._alive = true;
    const loop = () => {
      if (!this._alive) return;
      this.controls?.update();
      r.render(this.scene, this.camera);
      this._raf = requestAnimationFrame(loop);
    };
    loop();
  }

  setObject(obj, { fit = true } = {}) {
    this._clear();
    if (!obj || !Array.isArray(obj.parts)) return;

    for (const p of obj.parts) {
      const geo = geometryFor(p);
      const st = materialStyle(p.material);
      const open = p.shape === 'tube' || p.shape === 'cone';
      const mat = new THREE.MeshStandardMaterial({
        color: st.color,
        roughness: st.roughness ?? 0.7,
        metalness: st.metalness ?? 0,
        transparent: st.opacity < 1,
        opacity: st.opacity ?? 1,
        side: open ? THREE.DoubleSide : THREE.FrontSide,
        emissive: st.emissive ?? 0x000000,
        emissiveIntensity: st.emissive ? 0.6 : 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const edges = new THREE.LineSegments(
        p.shape === 'rod' ? new THREE.BufferGeometry() : new THREE.EdgesGeometry(geo, 25),
        new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.35 })
      );
      mesh.add(edges);
      mesh.position.set(...p.position);
      if (p.shape === 'rod') {
        const dir = new THREE.Vector3(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]).normalize();
        if (dir.lengthSq() > 0) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      } else {
        mesh.rotation.set(p.rotation[0] * DEG, p.rotation[1] * DEG, p.rotation[2] * DEG);
      }
      mesh.userData = { id: p.id, base: mesh.position.clone(), opacity: mat.opacity, transparent: mat.transparent, edges };
      this.group.add(mesh);
      this.meshes.set(p.id, mesh);
    }

    const box = new THREE.Box3().setFromObject(this.group);
    this.center = box.getCenter(new THREE.Vector3());
    this.size = box.getSize(new THREE.Vector3());
    this._addGrid(box);
    this.setExplode(this.explode);
    this.setHighlight(this.highlight ? [...this.highlight] : null);
    if (fit) this.frame();
  }

  // Show only some parts strongly; the rest become faint.
  setHighlight(ids) {
    this.highlight = ids && ids.length ? new Set(ids) : null;
    for (const [id, m] of this.meshes) {
      const on = !this.highlight || this.highlight.has(id);
      const u = m.userData;
      m.material.transparent = on ? u.transparent : true;
      m.material.opacity = on ? u.opacity : 0.1;
      m.material.depthWrite = on;
      m.material.needsUpdate = true;
      u.edges.material.opacity = on ? (this.highlight ? 0.9 : 0.35) : 0.07;
    }
  }

  // 0 = assembled, ~0.6 = parts pulled apart.
  setExplode(f) {
    this.explode = f;
    if (!this.center) return;
    for (const m of this.meshes.values()) {
      const base = m.userData.base;
      m.position.copy(base).addScaledVector(base.clone().sub(this.center), f);
    }
  }

  frame() {
    if (!this.size) return;
    const maxDim = Math.max(this.size.x, this.size.y, this.size.z, 10);
    const dist = (maxDim / (2 * Math.tan((this.camera.fov * DEG) / 2))) * 1.9;
    const dir = new THREE.Vector3(1, 0.75, 1.2).normalize();
    this.camera.position.copy(this.center).addScaledVector(dir, dist);
    this.camera.near = dist / 100;
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.center);
    if (this.controls) {
      this.controls.target.copy(this.center);
      this.controls.update();
    }
  }

  // Returns a PNG image of the current view.
  snapshot(w = 900, h = 650) {
    const prev = new THREE.Vector2();
    this.renderer.getSize(prev);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setSize(prev.x, prev.y, false);
    this.resize();
    return url;
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this._alive = false;
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    this.controls?.dispose();
    this._clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }

  _addGrid(box) {
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
      this.grid.material.dispose();
    }
    const span = Math.max(this.size.x, this.size.z, 20) * 3;
    const size = Math.ceil(span / 10) * 10;
    this.grid = new THREE.GridHelper(size, size / 5, 0xdedede, 0xf0f0f0);
    this.grid.position.set(this.center.x, Math.min(0, box.min.y), this.center.z);
    this.scene.add(this.grid);
  }

  _clear() {
    for (const m of this.meshes.values()) {
      m.geometry.dispose();
      m.material.dispose();
      m.userData.edges.geometry.dispose();
      m.userData.edges.material.dispose();
      this.group.remove(m);
    }
    this.meshes.clear();
  }
}
