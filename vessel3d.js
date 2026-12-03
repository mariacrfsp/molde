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
  const outline = fullOutline(s.pts);
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hole of s.holes) {
    const h = new THREE.Path();
    h.absarc(hole.x, hole.y, hole.r, 0, Math.PI * 2, true);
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
  slot.position.y = s.H + 0.012;
  slot.userData.keep = true;
  slot.userData.mouth = true;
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
    for (let i = 0; i
