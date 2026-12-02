// Helpers for the object data: cleaning AI output, scaling, measuring.
//
// An object looks like:
// {
//   name: "Desk organiser",
//   summary: "One sentence.",
//   parts: [
//     { id: "base", name: "Base", material: "Cardboard (shoebox lid)",
//       shape: "box" | "cylinder" | "tube" | "cone" | "sphere",
//       size: { w, h, d }  (box)  |  { r, h } (cylinder, tube)  |  { r, rTop, h } (cone)  |  { r } (sphere),
//       position: [x, y, z],   // centre of the part, in cm, y is up, floor is y = 0
//       rotation: [x, y, z] }  // degrees
//   ]
// }

const SHAPES = new Set(['box', 'cylinder', 'tube', 'cone', 'sphere']);

export const clone = (o) => JSON.parse(JSON.stringify(o));
export const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function normalizeObject(raw) {
  const parts = Array.isArray(raw?.parts) ? raw.parts : [];
  const seen = new Set();
  const num = (v, d) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : d;
  };
  const v3 = (a) => (Array.isArray(a) ? [0, 1, 2].map((k) => Number(a[k]) || 0) : [0, 0, 0]);

  const out = parts.slice(0, 40).map((p, i) => {
    let id = String(p?.id || `p${i + 1}`);
    while (seen.has(id)) id += '_';
    seen.add(id);
    const shape = SHAPES.has(p?.shape) ? p.shape : 'box';
    const s = p?.size || {};
    let size;
    if (shape === 'box') size = { w: num(s.w, 10), h: num(s.h, 10), d: num(s.d, 10) };
    else if (shape === 'sphere') size = { r: num(s.r, 5) };
    else if (shape === 'cone') size = { r: num(s.r, 5), rTop: Math.max(0, Number(s.rTop) || 0), h: num(s.h, 10) };
    else size = { r: num(s.r, 5), h: num(s.h, 10) };
    return {
      id,
      name: String(p?.name || `Part ${i + 1}`),
      material: String(p?.material || ''),
      shape,
      size,
      position: v3(p?.position),
      rotation: v3(p?.rotation),
    };
  });

  if (!out.length) throw new Error('The object came back empty. Try describing it differently.');
  return { name: String(raw?.name || 'Untitled object'), summary: String(raw?.summary || ''), parts: out };
}

export function normalizeSteps(raw, obj) {
  const ids = new Set(obj.parts.map((p) => p.id));
  const list = Array.isArray(raw?.steps) ? raw.steps : [];
  const steps = list.map((s) => {
    if (s?.type === 'decision') {
      const kind = s.kind === 'slider' ? 'slider' : 'text';
      const param =
        kind === 'slider'
          ? { min: clamp(Number(s.param?.min) || 0.6, 0.2, 1), max: clamp(Number(s.param?.max) || 1.5, 1, 3) }
          : undefined;
      return { type: 'decision', kind, title: String(s.title || 'Your call'), question: String(s.question || ''), param };
    }
    return {
      type: 'step',
      title: String(s?.title || 'Step'),
      text: String(s?.text || ''),
      parts: (Array.isArray(s?.parts) ? s.parts : []).map(String).filter((id) => ids.has(id)),
    };
  });

  // Only one slider decision per build.
  let sliderSeen = false;
  for (const s of steps) {
    if (s.type === 'decision' && s.kind === 'slider') {
      if (sliderSeen) {
        s.kind = 'text';
        delete s.param;
      }
      sliderSeen = true;
    }
  }
  if (!steps.length) throw new Error('No steps came back. Try again.');
  return steps;
}

export function scaleObject(obj, sx = 1, sy = 1, sz = 1) {
  const o = clone(obj);
  const sr = (sx + sz) / 2;
  for (const p of o.parts) {
    p.position = [p.position[0] * sx, p.position[1] * sy, p.position[2] * sz];
    const s = p.size;
    if (p.shape === 'box') {
      s.w *= sx;
      s.h *= sy;
      s.d *= sz;
    } else if (p.shape === 'sphere') {
      s.r *= sr;
    } else {
      s.r *= sr;
      if (s.rTop) s.rTop *= sr;
      s.h *= sy;
    }
  }
  return o;
}

function halfHeight(p) {
  return p.shape === 'sphere' ? p.size.r : (p.size.h || 0) / 2;
}

export function objectHeight(obj) {
  let top = 0;
  for (const p of obj.parts) top = Math.max(top, (p.position[1] || 0) + halfHeight(p));
  return top;
}

export function partDims(p) {
  const s = p.size;
  const f = round1;
  switch (p.shape) {
    case 'box':
      return `${f(s.w)} × ${f(s.h)} × ${f(s.d)} cm`;
    case 'sphere':
      return `Ø ${f(s.r * 2)} cm`;
    case 'cone':
      return `Ø ${f(s.r * 2)} → Ø ${f((s.rTop || 0) * 2)} cm, ${f(s.h)} cm high`;
    default:
      return `Ø ${f(s.r * 2)} cm, ${f(s.h)} cm long`;
  }
}
