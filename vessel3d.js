// 3D of the pieces: one big view (VesselView) and the home page grid (GridView).
// Glossy glaze with studio reflections (RoomEnvironment).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KINDS, SLAB, flatShape, fullOutline, roundProfile, handleSpec } from './vessel.js';

// How the clay looks at each stage of making.
export const LOOKS = {
  wet: { color: 0x8a6b57, roughness: 0.5 },
  leather: { color: 0xa58770, roughness: 0.85 },
  dry: { color: 0xd9cab6, roughness: 0.97 },
  firing: { color: 0xe7a46e, roughness: 0.8, emissive: 0xff5a14, emissiveIntensity: 0.45 },
  bisque: { color: 0xe6cdb5, roughness: 0.92 },
  airwet: { color: 0x9b958d, roughness: 0.6 },
  airdry: { color: 0xe2ddd4, roughness: 0.97 },
};

/* ---------- geometry ---------- */

function buildFlat(form) {
  const s = flatShape(form);
  const outline = fullOutline(s.pts);
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  if (s.hole) {
    const h = new THREE.Path();
    h.absarc(0, s.hole.y, s.hole.r, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  const bev = 0.28;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, s.D - bev * 2),
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 4,
    curveSegments: 40,
  });
  geo.translate(0, bev, -s.D / 2 + bev);
  geo.computeVertexNormals();

  // the opening at the top: a dark slot
  const mw = Math.max(0.6, s.top * 2 - SLAB * 1.6);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(mw, Math.max(0.6, s.D - SLAB * 1.6)), new THREE.MeshBasicMaterial({ color: 0x1a1714, transparent: true, opacity: 0.82 }));
  slot.rotation.x = -Math.PI / 2;
  slot.position.y = s.H + bev * 2 + 0.01;
  slot.userData.keep = true;
  return { body: [geo], extra: [slot], H: s.H };
}

// One lathe per straight piece of the section, so corners stay crisp.
function latheSegments(section, n = 96) {
  const parts = [];
  for (let i = 0; i < section.length - 1; i++) {
    const a = section[i];
    const b = section[i + 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) continue;
    parts.push(new THREE.LatheGeometry([new THREE.Vector2(a[0], a[1]), new THREE.Vector2(b[0], b[1])], n));
  }
  return parts;
}

function buildRound(form) {
  const p = roundProfile(form);
  const t = SLAB;
  const H = p[p.length - 1][1];
  // outside, from the centre of the bottom to the rim
  const outer = [[0.001, 0], ...p];
  // inside, from the rim back down to the centre of the floor
  const inner = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const [r, y] = p[i];
    let yy = Math.max(y, t);
    const prev = p[i - 1];
    const next = p[i + 1];
    const ledge = (prev && prev[1] === y && prev) || (next && next[1] === y && next);
    if (ledge && i > 0) {
      // step in: the inside of the ring is below it; step out: above it
      const lowerR = prev && prev[1] === y ? prev[0] : r;
      const upperR = next && next[1] === y ? next[0] : r;
      yy = upperR < lowerR ? y - t : y + t;
    }
    inner.push([Math.max(0.3, r - t), yy]);
  }
  inner[0][1] = H; // the rim is flat
  inner.push([0.001, t]);
  const section = [...outer, ...inner];
  const body = latheSegments(section);

  const extra = [];
  const hs = handleSpec(form);
  if (hs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hs.rTop - 0.2, hs.yTop, 0),
      new THREE.Vector3(hs.rTop + hs.out * 0.75, hs.yTop + 0.3, 0),
      new THREE.Vector3(Math.max(hs.rTop, hs.rBot) + hs.out, (hs.yTop + hs.yBot) / 2, 0),
      new THREE.Vector3(hs.rBot + hs.out * 0.6, hs.yBot - 0.2, 0),
      new THREE.Vector3(hs.rBot - 0.2, hs.yBot, 0),
    ]);
    const tube = new THREE.TubeGeometry(curve, 56, 0.34, 16, false);
    tube.scale(1, 1, 2.2); // a flat strap, wide around the mug
    body.push(tube);
  }
  return { body, extra, H };
}

// Returns { group, center, size }. The group's meshes get their material from the caller.
export function buildVessel(form) {
  const b = KINDS[form.type].family === 'flat' ? buildFlat(form) : buildRound(form);
  const parts = b.body.map((g) => (g.index ? g.toNonIndexed() : g));
  parts.forEach((g) => {
    if (g.attributes.uv) g.deleteAttribute('uv');
  });
  const geo = mergeGeometries(parts, false) || parts[0];
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo);
  mesh.userData.body = true;
  group.add(mesh);
  b.extra.forEach((m) => group.add(m));
  const box = new THREE.Box3().setFromObject(group);
  return { group, H: b.H, center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) };
}

/* ---------- materials, light, camera ---------- */

// Glossy glaze. Two-colour pieces get a crisp dipping line, drawn in the shader at height uLine.
export function glazeMaterial(finish, H = 10) {
  const f = finish || { kind: 'single', a: 0xf3efe6 };
  const satin = f.satin;
  const m = new THREE.MeshPhysicalMaterial({
    color: f.a,
    roughness: satin ? 0.5 : 0.2,
    metalness: 0,
    clearcoat: satin ? 0.25 : 1,
    clearcoatRoughness: satin ? 0.4 : 0.06,
    envMapIntensity: 1,
    side: THREE.DoubleSide,
  });
  const line = f.kind === 'single' ? -1e6 : f.kind === 'foot' ? Math.min(0.9, H * 0.07) : H * f.line;
  const uniforms = { uB: { value: new THREE.Color(f.b ?? f.a) }, uLine: { value: line } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uB = uniforms.uB;
    sh.uniforms.uLine = uniforms.uLine;
    sh.vertexShader = 'varying float vLocalY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = position.y;');
    sh.fragmentShader =
      'uniform vec3 uB;\nuniform float uLine;\nvarying float vLocalY;\n' +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (vLocalY < uLine) diffuseColor.rgb = uB;');
  };
  m.customProgramCacheKey = () => 'molde-glaze';
  return m;
}

function setMaterial(group, material) {
  group.traverse((o) => {
    if (o.isMesh && !o.userData.keep) o.material = material;
  });
}

function setupRenderer(r) {
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
}

function studio(scene, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe8e2d8, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(30, 60, 45);
  scene.add(key);
  return env;
}

let _shadowTex = null;
function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.30)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  return _shadowTex;
}
function makeShadow(size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  const span = Math.max(size.x, size.z, 6) * 1.5;
  m.scale.set(span, span, 1);
  m.position.y = 0.02;
  m.userData.keep = true;
  return m;
}

function fitCamera(camera, center, size, k = 1.5, dir = new THREE.Vector3(0.2, 0.32, 1)) {
  // the piece turns, so use its widest footprint
  const foot = Math.hypot(size.x, size.z);
  const maxDim = Math.max(foot * 0.85, size.y, 7);
  const vfov = (camera.fov * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const fov = Math.min(vfov, hfov);
  const dist = (maxDim / (2 * Math.tan(fov / 2))) * k;
  camera.position.copy(center).addScaledVector(dir.clone().normalize(), dist);
  camera.lookAt(center);
}

/* ---------- one big view ---------- */

export class VesselView {
  constructor(container, { autoRotate = false } = {}) {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    setupRenderer(r);
    r.setClearColor(0xffffff, 1);
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.env = studio(this.scene, r);
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 2000);
    this.clayMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.5 });
    this.glazeMat = null;
    this.look = 'glazed';
    this.group = null;

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.autoRotate = autoRotate;
    this.controls.autoRotateSpeed = 1.4;

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._alive = true;
    const loop = () => {
      if (!this._alive) return;
      this.controls.update();
      r.render(this.scene, this.camera);
      this._raf = requestAnimationFrame(loop);
    };
    loop();
  }

  setForm(form, { fit = true } = {}) {
    if (this.group) {
      this.group.traverse((o) => o.isMesh && o.geometry.dispose());
      this.scene.remove(this.group);
    }
    this.glazeMat?.dispose();
    const v = buildVessel(form);
    this.glazeMat = glazeMaterial(form.finish, v.H);
    this.group = v.group;
    this.center = v.center;
    this.size = v.size;
    this.group.add(makeShadow(v.size));
    this.scene.add(this.group);
    this.setLook(this.look);
    if (fit) this.frame();
  }

  // look: 'glazed' (the piece's own colours) or a stage of the clay
  setLook(look) {
    this.look = look;
    if (!this.group) return;
    if (look === 'glazed') {
      setMaterial(this.group, this.glazeMat);
      return;
    }
    const L = LOOKS[look] || LOOKS.dry;
    const m = this.clayMat;
    m.color.setHex(L.color);
    m.roughness = L.roughness ?? 0.8;
    m.metalness = 0;
    m.emissive.setHex(L.emissive ?? 0x000000);
    m.emissiveIntensity = L.emissiveIntensity ?? 0;
    m.needsUpdate = true;
    setMaterial(this.group, m);
  }

  frame() {
    if (!this.size) return;
    fitCamera(this.camera, this.center, this.size, 1.45);
    this.controls.target.copy(this.center);
    this.controls.update();
  }

  snapshot(w = 1000, h = 800) {
    const prev = new THREE.Vector2();
    this.renderer.getSize(prev);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.85);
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
    this.controls.dispose();
    this.group?.traverse((o) => o.isMesh && o.geometry.dispose());
    this.glazeMat?.dispose();
    this.clayMat.dispose();
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}

/* ---------- the home page grid: many pieces, one canvas ---------- */

// One transparent canvas fixed over the page draws every piece inside its own grid cell.
export class GridView {
  constructor() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    setupRenderer(r);
    r.setClearColor(0xffffff, 0);
    r.setScissorTest(true);
    r.domElement.className = 'grid-canvas';
    document.body.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.env = studio(this.scene, r);
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 2000);
    this.items = [];
    this._onResize = () => r.setSize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', this._onResize);
    this._onResize();
    this._alive = true;
    this._t0 = performance.now();
    const loop = (now) => {
      if (!this._alive) return;
      this.render((now - this._t0) / 1000);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  add(el, form, i) {
    const v = buildVessel(form);
    const material = glazeMaterial(form.finish, v.H);
    setMaterial(v.group, material);
    // spin around the piece's own centre
    const pivot = new THREE.Group();
    v.group.position.set(-v.center.x, 0, -v.center.z);
    pivot.add(v.group);
    pivot.add(makeShadow(v.size));
    pivot.visible = false;
    this.scene.add(pivot);
    this.items.push({ el, pivot, material, center: new THREE.Vector3(0, v.center.y, 0), size: v.size, speed: 0.3 + ((i * 37) % 10) / 40, phase: i * 0.9 });
  }

  render(t) {
    const r = this.renderer;
    const W = window.innerWidth;
    const H = window.innerHeight;
    r.setScissor(0, 0, W, H);
    r.setViewport(0, 0, W, H);
    r.clear();
    for (const it of this.items) {
      const rect = it.el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > H || rect.width < 2) continue;
      const target = it.el.closest('a')?.matches(':hover') ? 1.1 : 1;
      it.s = (it.s ?? 1) + (target - (it.s ?? 1)) * 0.15;
      it.pivot.rotation.y = it.phase + t * it.speed;
      it.pivot.scale.setScalar(it.s);
      it.pivot.visible = true;
      this.camera.aspect = rect.width / rect.height;
      this.camera.updateProjectionMatrix();
      fitCamera(this.camera, it.center, it.size, 1.6, new THREE.Vector3(0, 0.22, 1));
      const y = H - rect.bottom;
      r.setViewport(rect.left, y, rect.width, rect.height);
      r.setScissor(rect.left, y, rect.width, rect.height);
      r.render(this.scene, this.camera);
      it.pivot.visible = false;
    }
  }

  dispose() {
    this._alive = false;
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    for (const it of this.items) {
      it.pivot.traverse((o) => o.isMesh && o.geometry.dispose());
      it.material.dispose();
    }
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}
