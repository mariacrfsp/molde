// 3D of the pieces: one big view (VesselView) and the home page grid (GridView).
// Glossy glaze with studio reflections (RoomEnvironment).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KINDS, SLAB, RAW_CLAY, flatShape, fullOutline, roundProfile, handleSpec, rippleShape, rippleTop } from './vessel.js';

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
  if (s.wrap) return buildWrap(s);
  const outline = s.outline;
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hole of s.holes) {
    const h = new THREE.Path();
    h.absellipse(hole.x, hole.y, hole.r, hole.ry || hole.r, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  // the rounded edge is cut inside the outline, so the 3D has exactly the measures of the pattern
  const bev = 0.25;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, s.D - bev * 2),
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelOffset: -bev,
    bevelSegments: 4,
    curveSegments: 40,
  });
  geo.translate(0, 0, -s.D / 2 + bev);
  geo.computeVertexNormals();

  // the opening at the top: the inside seen from above, with the slab walls around it
  const mw = Math.max(0.5, s.top * 2 - SLAB * 2);
  const md = Math.max(0.5, s.D - SLAB * 2);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(mw, md), new THREE.MeshBasicMaterial({ color: 0x15110e }));
  slot.rotation.x = -Math.PI / 2;
  slot.position.set(s.mouthX || 0, s.H + 0.012, 0);
  slot.userData.keep = true;
  slot.userData.mouth = true;
  return { body: [geo], extra: [slot], H: s.H };
}

// The moon vase: a curved strip round the outside of the panels at the top,
// the panels set 8 mm in, standing on the table, and the base between them.
function buildWrap(s) {
  const { R, cut, sx, sy } = s.wrap;
  const t = SLAB;
  const inset = 0.8;
  const a0 = Math.asin(-cut / R);
  const arc = (r, n = 90) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((Math.PI - 2 * a0) * i) / n;
      out.push(new THREE.Vector2(r * Math.cos(a) * sx, Math.max(0, (r * Math.sin(a) + cut) * sy)));
    }
    return out;
  };
  const outer = arc(R);
  const inner = arc(R - t);
  const band = new THREE.Shape(outer);
  band.holes.push(new THREE.Path(inner.slice().reverse()));
  const bandGeo = new THREE.ExtrudeGeometry(band, { depth: s.D, bevelEnabled: false, curveSegments: 90 });
  bandGeo.translate(0, 0, -s.D / 2);
  const body = [bandGeo];
  for (const side of [-1, 1]) {
    const p = new THREE.ExtrudeGeometry(new THREE.Shape(inner), { depth: t, bevelEnabled: false, curveSegments: 90 });
    p.translate(0, 0, side > 0 ? s.D / 2 - inset - t : -s.D / 2 + inset);
    body.push(p);
  }
  const bw = 2 * Math.sqrt(Math.max(0.1, (R - t) ** 2 - cut * cut)) * sx;
  const base = new THREE.BoxGeometry(bw, t, Math.max(0.5, s.D - 2 * inset - 2 * t));
  base.translate(0, t / 2, 0);
  body.push(base);
  const H = (R + cut) * sy;
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(s.top * 2, Math.max(0.5, s.D - 2 * inset - 2 * t)), new THREE.MeshBasicMaterial({ color: 0x15110e }));
  slot.rotation.x = -Math.PI / 2;
  slot.position.y = H + 0.02;
  slot.userData.keep = true;
  slot.userData.mouth = true;
  return { body, extra: [slot], H };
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
  // a spout: the rim rises a little at the front
  if (form.spout) {
    for (const g of body) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > H - 0.01) pos.setY(i, pos.getY(i) + form.spout * form.adj.h * Math.pow(Math.max(0, Math.cos(Math.atan2(pos.getZ(i), pos.getX(i)))), 6));
      }
      g.computeVertexNormals();
    }
  }
  const hs = handleSpec(form);
  if (hs && hs.strap) {
    const curve = new THREE.CatmullRomCurve3(hs.strap.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const tube = new THREE.TubeGeometry(curve, 48, 0.32, 14, false);
    tube.scale(1, 1, 2.4);
    body.push(tube);
  } else if (hs && hs.tab) {
    const { len, w, hole, y, r } = hs.tab;
    const sh = new THREE.Shape();
    sh.moveTo(-0.6, -w / 2);
    sh.lineTo(len - w / 2, -w / 2);
    sh.absarc(len - w / 2, 0, w / 2, -Math.PI / 2, Math.PI / 2, false);
    sh.lineTo(-0.6, w / 2);
    sh.lineTo(-0.6, -w / 2);
    const hp = new THREE.Path();
    hp.absarc(len - w / 2, 0, hole, 0, Math.PI * 2, true);
    sh.holes.push(hp);
    const tab = new THREE.ExtrudeGeometry(sh, { depth: SLAB, bevelEnabled: false, curveSegments: 32 });
    tab.rotateX(-Math.PI / 2);
    tab.translate(r - 0.1, y - SLAB / 2, 0);
    body.push(tab);
  } else if (hs) {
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

// A rolled slab with a wavy top: outer wall, inner wall, the rim between them, and the base.
function buildRipple(form) {
  const rp = rippleShape(form);
  const t = SLAB;
  const N = 160;
  const pos = [];
  const nor = [];
  const idx = [];
  const add = (x, y, z, nx, ny, nz) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    return pos.length / 3 - 1;
  };
  const ring = (r, yFn, ny, flip) => {
    const ids = [];
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      const s2 = flip ? -1 : 1;
      ids.push(add(r * c, yFn(th), r * sn, ny === null ? c * s2 : 0, ny ?? 0, ny === null ? sn * s2 : 0));
    }
    return ids;
  };
  const strip = (a, b) => {
    for (let i = 0; i < N; i++) idx.push(a[i], b[i], a[i + 1], a[i + 1], b[i], b[i + 1]);
  };
  const top = (th) => rippleTop(rp, th);
  // outer wall
  strip(ring(rp.r, () => 0, null, false), ring(rp.r, top, null, false));
  // inner wall
  strip(ring(rp.r - t, top, null, true), ring(rp.r - t, () => t, null, true));
  // rim (normals up)
  strip(ring(rp.r, top, 1), ring(rp.r - t, top, 1));
  // bottom outside and floor inside
  const c0 = add(0, 0, 0, 0, -1, 0);
  const bot = ring(rp.r, () => 0, -1);
  for (let i = 0; i < N; i++) idx.push(c0, bot[i + 1], bot[i]);
  const c1 = add(0, t, 0, 0, 1, 0);
  const fl = ring(rp.r - t, () => t, 1);
  for (let i = 0; i < N; i++) idx.push(c1, fl[i], fl[i + 1]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return { body: [geo], extra: [], H: rp.h + rp.amp };
}

// Returns { group, center, size }. The group's meshes get their material from the caller.
export function buildVessel(form) {
  const fam = KINDS[form.type].family;
  const b = fam === 'flat' ? buildFlat(form) : fam === 'ripple' ? buildRipple(form) : buildRound(form);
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

// Glazed clay. In the shader: a crisp dipping line (uLine), a bare clay foot (uFoot),
// small dark speckles of the clay showing through, and a faint unevenness of a hand-made surface.
const NOISE = `
float mHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float mNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mHash(i), mHash(i + vec3(1,0,0)), f.x), mix(mHash(i + vec3(0,1,0)), mHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(mHash(i + vec3(0,0,1)), mHash(i + vec3(1,0,1)), f.x), mix(mHash(i + vec3(0,1,1)), mHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

export function glazeMaterial(finish, H = 10) {
  const f = finish || { kind: 'single', a: 0xf3efe6 };
  const satin = f.satin;
  const m = new THREE.MeshPhysicalMaterial({
    color: f.a,
    roughness: satin ? 0.45 : 0.16,
    metalness: 0,
    clearcoat: satin ? 0.3 : 1,
    clearcoatRoughness: satin ? 0.35 : 0.05,
    envMapIntensity: 1.05,
    side: THREE.DoubleSide,
  });
  const line = f.kind === 'dip' ? H * f.line : -1e6;
  const foot = f.kind === 'foot' ? Math.min(1.2, H * 0.09) : 0.3; // every glazed piece has a bare foot
  const uniforms = {
    uB: { value: new THREE.Color(f.b ?? f.a) },
    uLine: { value: line },
    uFoot: { value: foot },
    uClay: { value: new THREE.Color(RAW_CLAY) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vLocal;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader =
      'uniform vec3 uB;\nuniform float uLine;\nuniform float uFoot;\nuniform vec3 uClay;\nvarying vec3 vLocal;\nfloat mRaw = 0.0;\n' +
      NOISE +
      '\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wobble = (mNoise(vLocal * 1.7) - 0.5) * 0.35;
          if (vLocal.y < uLine + wobble) diffuseColor.rgb = uB;
          // glaze is thinner and lighter on edges, thicker in hollows
          diffuseColor.rgb *= 0.94 + 0.12 * mNoise(vLocal * 3.0);
          // speckles
          float sp = mNoise(vLocal * 11.0);
          if (sp > 0.88) diffuseColor.rgb *= 0.6 + (1.0 - sp) * 2.5;
          if (vLocal.y < uFoot + wobble * 0.3) { diffuseColor.rgb = uClay * (0.9 + 0.2 * mNoise(vLocal * 9.0)); mRaw = 1.0; }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.9, mRaw);`
        )
        .replace(
          '#include <clearcoat_normal_fragment_begin>',
          `#include <clearcoat_normal_fragment_begin>
          {
            vec3 q = vLocal * 1.6;
            vec3 g = vec3(mNoise(q + vec3(0.1, 0.0, 0.0)) - mNoise(q - vec3(0.1, 0.0, 0.0)),
                          mNoise(q + vec3(0.0, 0.1, 0.0)) - mNoise(q - vec3(0.0, 0.1, 0.0)),
                          mNoise(q + vec3(0.0, 0.0, 0.1)) - mNoise(q - vec3(0.0, 0.0, 0.1)));
            normal = normalize(normal + g * 0.22);
            clearcoatNormal = normalize(clearcoatNormal + g * 0.15);
          }`
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
          material.clearcoat *= (1.0 - mRaw);`
        );
  };
  m.customProgramCacheKey = () => 'molde-glaze-2';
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
  constructor(container, { autoRotate = false, transparent = false } = {}) {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: transparent }));
    setupRenderer(r);
    r.setClearColor(0xffffff, transparent ? 0 : 1);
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
