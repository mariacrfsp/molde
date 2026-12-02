// Demo mode: works without an AI key. Makes simple objects from templates
// and understands a few basic edits. Good for testing the interface.

import { normalizeObject, scaleObject, clone, partDims } from './objects.js';

const has = (text, re) => re.test(text || '');

function materialsFrom(form) {
  const m = (form.materials || '').toLowerCase();
  return {
    jar: has(m, /jar|frasco|glass|vidro/),
    tube: has(m, /tube|roll|rolo/),
    fabric: has(m, /fabric|tecido|cloth|pano|t-shirt/),
    wood: has(m, /wood|madeira|plank|tábua|tabua/),
    string: has(m, /string|cordel|cord|rope|corda|fio/),
    paper: has(m, /paper|papel|jornal|newspaper/),
    wire: has(m, /wire|arame/),
    sheet() {
      if (has(m, /cardboard|cartão|cartao|caixa|box/)) return 'Cardboard (from a box)';
      if (this.wood) return 'Wood scrap';
      return 'Cardboard';
    },
  };
}

function lamp(mt) {
  const parts = [];
  let baseH;
  if (mt.jar) {
    baseH = 10;
    parts.push({ id: 'base', name: 'Base', material: 'Glass jar', shape: 'cylinder', size: { r: 4.5, h: 10 }, position: [0, 5, 0] });
  } else {
    baseH = 4;
    parts.push({ id: 'base', name: 'Base', material: mt.sheet(), shape: 'box', size: { w: 14, h: 4, d: 14 }, position: [0, 2, 0] });
  }
  parts.push({ id: 'stem', name: 'Stem', material: 'Cardboard tube', shape: 'tube', size: { r: 2.2, h: 20 }, position: [0, baseH + 10, 0] });
  parts.push({ id: 'bulb', name: 'LED bulb and cable', material: 'LED bulb', shape: 'sphere', size: { r: 3 }, position: [0, baseH + 23, 0] });
  parts.push({
    id: 'shade',
    name: 'Shade',
    material: mt.fabric ? 'Fabric' : 'Paper',
    shape: 'cone',
    size: { r: 12, rTop: 6, h: 14 },
    position: [0, baseH + 24, 0],
  });
  return { name: 'Table lamp', summary: 'A small table lamp with a soft shade.', parts };
}

// A cube lamp: wire frame (12 edges) covered with fabric or paper panels.
function cubeLamp(mt) {
  const s = 20; // side in cm
  const h = s / 2;
  const wire = mt.wire ? 'Wire' : mt.wood ? 'Wooden stick' : 'Wire';
  const skin = mt.fabric ? 'Fabric' : mt.paper ? 'Paper' : 'Fabric';
  const c = [
    [-h, 0, -h], [h, 0, -h], [h, 0, h], [-h, 0, h],
    [-h, s, -h], [h, s, -h], [h, s, h], [-h, s, h],
  ];
  const edges = [
    [0, 1, 'Bottom back edge'], [1, 2, 'Bottom right edge'], [2, 3, 'Bottom front edge'], [3, 0, 'Bottom left edge'],
    [4, 5, 'Top back edge'], [5, 6, 'Top right edge'], [6, 7, 'Top front edge'], [7, 4, 'Top left edge'],
    [0, 4, 'Back left upright'], [1, 5, 'Back right upright'], [2, 6, 'Front right upright'], [3, 7, 'Front left upright'],
  ];
  const parts = edges.map(([a, b, name], i) => ({
    id: `edge_${i + 1}`,
    name,
    material: wire,
    group: i < 4 ? 'bottom square' : i < 8 ? 'top square' : 'four uprights',
    note: i < 4 ? 'part of the bottom square' : i < 8 ? 'part of the top square' : 'joins the two squares',
    shape: 'rod',
    from: c[a],
    to: c[b],
    size: { r: 0.15 },
  }));
  const t = 0.15;
  parts.push(
    { id: 'panel_front', name: 'Front panel', material: skin, group: `${skin.toLowerCase()} panels`, note: 'wrapped and sewn over the frame', shape: 'box', size: { w: s, h: s, d: t }, position: [0, h, h + t] },
    { id: 'panel_back', name: 'Back panel', material: skin, group: `${skin.toLowerCase()} panels`, note: 'wrapped and sewn over the frame', shape: 'box', size: { w: s, h: s, d: t }, position: [0, h, -h - t] },
    { id: 'panel_left', name: 'Left panel', material: skin, group: `${skin.toLowerCase()} panels`, note: 'wrapped and sewn over the frame', shape: 'box', size: { w: t, h: s, d: s }, position: [-h - t, h, 0] },
    { id: 'panel_right', name: 'Right panel', material: skin, group: `${skin.toLowerCase()} panels`, note: 'wrapped and sewn over the frame', shape: 'box', size: { w: t, h: s, d: s }, position: [h + t, h, 0] },
    { id: 'bulb', name: 'LED bulb and cable', material: 'LED bulb', note: 'battery LED or a cord set with an LED bulb', shape: 'sphere', size: { r: 3 }, position: [0, 6, 0] }
  );
  return { name: 'Cube lamp', summary: `A cube-shaped lamp: a ${wire.toLowerCase()} frame covered in ${skin.toLowerCase()}.`, parts };
}

function stool(mt) {
  const legMat = mt.tube ? 'Cardboard tube' : mt.sheet();
  const parts = [{ id: 'seat', name: 'Seat', material: mt.sheet(), shape: 'box', size: { w: 34, h: 2, d: 34 }, position: [0, 41, 0] }];
  [[-13, -13], [13, -13], [-13, 13], [13, 13]].forEach(([x, z], i) => {
    parts.push(
      mt.tube
        ? { id: `leg_${i + 1}`, name: `Leg ${i + 1}`, material: legMat, shape: 'tube', size: { r: 3, h: 40 }, position: [x, 20, z] }
        : { id: `leg_${i + 1}`, name: `Leg ${i + 1}`, material: legMat, shape: 'box', size: { w: 4, h: 40, d: 4 }, position: [x, 20, z] }
    );
  });
  parts.push({ id: 'brace_front', name: 'Front brace', material: mt.sheet(), shape: 'box', size: { w: 30, h: 4, d: 1.5 }, position: [0, 12, 13] });
  parts.push({ id: 'brace_back', name: 'Back brace', material: mt.sheet(), shape: 'box', size: { w: 30, h: 4, d: 1.5 }, position: [0, 12, -13] });
  return { name: 'Low stool', summary: 'A simple four-legged stool with two braces.', parts };
}

function shelf(mt) {
  const m = mt.sheet();
  return {
    name: 'Small shelf',
    summary: 'A two-level shelf made from flat panels.',
    parts: [
      { id: 'side_l', name: 'Left side', material: m, shape: 'box', size: { w: 2, h: 40, d: 20 }, position: [-20, 20, 0] },
      { id: 'side_r', name: 'Right side', material: m, shape: 'box', size: { w: 2, h: 40, d: 20 }, position: [20, 20, 0] },
      { id: 'bottom', name: 'Bottom shelf', material: m, shape: 'box', size: { w: 38, h: 2, d: 20 }, position: [0, 1, 0] },
      { id: 'middle', name: 'Middle shelf', material: m, shape: 'box', size: { w: 38, h: 2, d: 20 }, position: [0, 20, 0] },
      { id: 'top', name: 'Top shelf', material: m, shape: 'box', size: { w: 38, h: 2, d: 20 }, position: [0, 39, 0] },
    ],
  };
}

function vase(mt) {
  const parts = [{ id: 'jar', name: 'Vase body', material: mt.jar ? 'Glass jar' : 'Glass bottle', shape: 'cylinder', size: { r: 5, h: 14 }, position: [0, 7, 0] }];
  if (mt.fabric || !mt.string) parts.push({ id: 'wrap', name: 'Wrap', material: 'Fabric', shape: 'tube', size: { r: 5.3, h: 9 }, position: [0, 6, 0] });
  parts.push({ id: 'tie', name: 'Tie', material: 'String', shape: 'tube', size: { r: 5.5, h: 1 }, position: [0, 11, 0] });
  return { name: 'Wrapped vase', summary: 'A jar turned into a vase with a fabric wrap.', parts };
}

function organiser(mt) {
  const m = mt.sheet();
  const parts = [
    { id: 'base', name: 'Base', material: m, shape: 'box', size: { w: 30, h: 1, d: 18 }, position: [0, 0.5, 0] },
    { id: 'back', name: 'Back panel', material: m, shape: 'box', size: { w: 30, h: 12, d: 1 }, position: [0, 7, -8.5] },
  ];
  if (mt.jar) {
    parts.push({ id: 'jar_1', name: 'Pen jar', material: 'Glass jar', shape: 'cylinder', size: { r: 4, h: 10 }, position: [-9, 6, 1] });
    parts.push({ id: 'jar_2', name: 'Small jar', material: 'Glass jar', shape: 'cylinder', size: { r: 3.5, h: 7 }, position: [0, 4.5, 1] });
  } else {
    parts.push({ id: 'tube_1', name: 'Pen holder', material: 'Cardboard tube', shape: 'tube', size: { r: 3, h: 11 }, position: [-9, 6.5, 1] });
    parts.push({ id: 'tube_2', name: 'Small holder', material: 'Cardboard tube', shape: 'tube', size: { r: 3, h: 7 }, position: [0, 4.5, 1] });
  }
  parts.push({ id: 'tray', name: 'Tray wall', material: m, shape: 'box', size: { w: 10, h: 4, d: 1 }, position: [10, 3, 7] });
  parts.push({ id: 'divider', name: 'Divider', material: m, shape: 'box', size: { w: 1, h: 4, d: 15 }, position: [5, 3, 0] });
  return { name: 'Desk organiser', summary: 'A desk organiser with holders and a small tray.', parts };
}

function pickTemplate(form) {
  const t = `${form.what || ''}`.toLowerCase();
  const m = `${form.materials || ''}`.toLowerCase();
  if (has(t, /lamp|light|candeeiro|luz/)) {
    if (has(t, /cube|cubo|box|caixa|square|quadrad/) || has(m, /wire|arame/)) return cubeLamp;
    return lamp;
  }
  if (has(t, /stool|seat|bench|banco|chair|cadeira/)) return stool;
  if (has(t, /shelf|prateleira|estante|bookcase/)) return shelf;
  if (has(t, /vase|vaso|plant|planta|flower|flor/)) return vase;
  return organiser;
}

export function demoGenerate(form) {
  const mt = materialsFrom(form);
  const obj = normalizeObject(pickTemplate(form)(mt));
  return { ...obj, reply: `Here is a first version: ${obj.summary.toLowerCase()} (Demo mode uses simple templates.)` };
}

export function demoEdit(obj, message) {
  const m = message.toLowerCase();
  // A lamp asked to be cube-shaped: rebuild it as the cube lamp, with the materials named in the message.
  if (/lamp|light|candeeiro/.test(obj.name.toLowerCase() + ' ' + m) && /cube|cubo|box|caixa|square|quadrad/.test(m)) {
    const o = normalizeObject(cubeLamp(materialsFrom({ materials: message })));
    return { object: o, reply: `Done: ${o.summary.charAt(0).toLowerCase()}${o.summary.slice(1)}` };
  }
  let o = clone(obj);
  const did = [];
  if (/taller|higher|mais alt/.test(m)) {
    o = scaleObject(o, 1, 1.2, 1);
    did.push('made it taller');
  }
  if (/shorter|lower|mais baix/.test(m)) {
    o = scaleObject(o, 1, 0.83, 1);
    did.push('made it lower');
  }
  if (/wider|bigger|larger|maior|mais larg/.test(m)) {
    o = scaleObject(o, 1.15, 1, 1.15);
    did.push('made it wider');
  }
  if (/narrower|smaller|menor|mais estreit/.test(m)) {
    o = scaleObject(o, 0.87, 1, 0.87);
    did.push('made it narrower');
  }
  const rm = m.match(/(?:remove|delete|without|tira|sem)\s+(?:the\s+|o\s+|a\s+)?([a-zà-ú]+)/);
  if (rm) {
    const key = rm[1];
    const kept = o.parts.filter((p) => !p.name.toLowerCase().includes(key));
    if (kept.length && kept.length < o.parts.length) {
      o.parts = kept;
      did.push(`removed the ${key}`);
    }
  }
  const reply = did.length
    ? `Done: I ${did.join(' and ')}.`
    : 'In demo mode I only understand simple edits: taller, shorter, wider, smaller, "remove the …", or a cube-shaped lamp. Add a free AI key in About for a real conversation.';
  return { object: o, reply };
}

/* ---------- demo instructions ---------- */

function howTo(p) {
  const mat = p.material.toLowerCase();
  if (p.shape === 'rod' && /wire|arame/.test(mat)) {
    return {
      actions: [
        'Measure the length shown along the wire and mark it with a pen or a piece of tape.',
        'Cut it with pliers (or strong old scissors), holding the end so it does not spring.',
        'With pliers, bend 1 cm at each end into a small hook: you will use the hooks to join the pieces.',
        'Hook the ends to the corners they meet and squeeze each hook closed with the pliers.',
      ],
      tools: ['Ruler', 'Pliers', 'Tape'],
      tip: 'To bend wire neatly, grip it with the pliers exactly where the bend should be and turn the wire, not the pliers.',
      warning: 'Cut wire ends are sharp: bend them inwards or cover them with a little tape.',
      minutes: 15,
    };
  }
  if (p.shape === 'rod') {
    return {
      actions: [
        `Measure the length shown on the ${mat} and mark it.`,
        'Cut it straight with a craft knife or saw, turning it as you cut.',
        'Join it at both ends with glue and a few turns of thread or tape.',
      ],
      tools: ['Ruler', 'Craft knife', 'Glue'],
      tip: 'Wrap joints with thread in a figure of eight: it holds much better than glue alone.',
      minutes: 10,
    };
  }
  if (p.shape === 'box' && /fabric|tecido|cloth|pano/.test(mat)) {
    return {
      actions: [
        'Lay the fabric flat and mark the size shown, plus 1.5 cm extra on every side for folding.',
        'Cut along the marks with sharp scissors.',
        'Fold the extra 1.5 cm over the frame edges and pin or clip it in place.',
        'Sew it to the frame with small stitches, or glue it with fabric glue.',
      ],
      tools: ['Ruler', 'Scissors', 'Needle and thread', 'Pins or clips'],
      tip: 'Iron or press the fabric flat first, and pull it slightly tight before fixing it so it does not wrinkle.',
      minutes: 15,
    };
  }
  if (p.shape === 'box') {
    return {
      actions: [
        `Measure the size shown on the ${mat} and draw the lines with a ruler and pencil.`,
        'Cut along the lines with a craft knife on a safe surface, using the ruler as a guide.',
        'Test it in place before gluing; trim if needed.',
        'Glue it where it touches the other parts and hold it for a minute.',
      ],
      tools: ['Ruler', 'Pencil', 'Craft knife', 'Glue'],
      tip: 'For thick cardboard, make three light cuts rather than one hard one: the edge stays clean.',
      minutes: 10,
    };
  }
  if (p.shape === 'tube') {
    return {
      actions: [
        `Mark the length shown all around the ${mat}.`,
        'Cut along the mark with a sharp knife, turning the tube as you cut.',
        'Fix it in place with glue or tape where it touches the other parts.',
      ],
      tools: ['Ruler', 'Craft knife', 'Glue'],
      minutes: 8,
    };
  }
  if (p.shape === 'cone') {
    return {
      actions: [
        `Draw the opened-out shape of the cone on the ${mat} (a curved band), using the sizes shown.`,
        'Cut it out and roll it into a cone, overlapping the ends by 1 cm.',
        'Glue or sew the overlap and hold it until it sets.',
      ],
      tools: ['Ruler', 'Pencil', 'Scissors', 'Glue'],
      tip: 'Make a quick paper test first: it is easier to correct the shape on paper.',
      minutes: 20,
    };
  }
  if (p.shape === 'sphere' && /led|bulb/.test(mat)) {
    return {
      actions: ['Place the LED in the centre of the object.', 'Lead the cable out through the back or the bottom, and fix it with a little tape.'],
      tools: ['Tape'],
      warning: 'Use only an LED (it stays cool). Never put fabric or paper close to a hot bulb.',
      minutes: 5,
    };
  }
  return {
    actions: [`Prepare the ${mat}.`, 'Check that it stands steady.', 'Fix it in place with glue or tape where it touches the other parts.'],
    tools: ['Glue'],
    minutes: 5,
  };
}

const lower = (t) => t.split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');

function groupParts(parts) {
  const groups = [];
  const byKey = new Map();
  for (const p of parts) {
    const key = p.group ? `${p.material}|${p.group}` : p.id;
    if (!byKey.has(key)) {
      const g = { key, parts: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    byKey.get(key).parts.push(p);
  }
  return groups;
}

export function demoInstructions(obj) {
  const parts = obj.parts;
  const cutList = parts.slice(0, 12).map((p) => `${p.name}: ${p.material}, ${partDims(p)}.`);
  const steps = [
    {
      type: 'step',
      title: 'Prepare your materials',
      text: 'Clear a table and check that you have every piece before you start.',
      actions: [...cutList, ...(parts.length > 12 ? [`…and ${parts.length - 12} more parts (see the list below).`] : [])],
      tools: ['Ruler', 'Pencil'],
      tip: 'Label each piece with a small piece of tape as you cut it: it saves time when assembling.',
      warning: '',
      minutes: 10,
      parts: parts.map((p) => p.id),
    },
  ];
  const groups = groupParts(parts);
  const mid = Math.floor(groups.length / 2);
  groups.forEach((g, i) => {
    const first = g.parts[0];
    const how = howTo(first);
    const name = g.parts.length > 1 ? first.group || lower(first.name) : lower(first.name);
    steps.push({
      type: 'step',
      title: i === 0 ? `Start with the ${name}` : `${g.parts.length > 1 ? 'Make' : 'Add'} the ${name}`,
      text: g.parts.length > 1 ? `Make the ${g.parts.length} pieces of the ${name} and join them.` : `Make the ${name} and fix it in place.`,
      actions: how.actions,
      tools: how.tools,
      tip: how.tip || '',
      warning: how.warning || '',
      minutes: how.minutes * Math.max(1, Math.ceil(g.parts.length / 2)),
      parts: g.parts.map((p) => p.id),
    });
    if (i === 0) {
      steps.push({
        type: 'decision',
        kind: 'slider',
        title: 'Height',
        question: 'How tall should it be for the place where you will use it?',
        param: { min: 0.6, max: 1.5 },
      });
    }
    if (i === mid && groups.length > 2) {
      steps.push({
        type: 'decision',
        kind: 'text',
        title: 'Strength',
        question: 'Press gently on what you have built so far. Is it strong enough, or should something be doubled or reinforced?',
      });
    }
  });
  steps.push({
    type: 'decision',
    kind: 'text',
    title: 'Finish',
    question: 'Leave the materials as they are, or cover, paint or wrap them?',
  });
  steps.push({
    type: 'step',
    title: 'Check and place it',
    text: 'Make sure everything is firm and dry, then put the object where it will live.',
    actions: ['Let any glue dry fully (check the time on the glue).', 'Press each joint gently: fix anything that moves.', 'Place it where it will be used and test it.'],
    tools: [],
    tip: '',
    warning: '',
    minutes: 5,
    parts: parts.map((p) => p.id),
  });
  return steps;
}

// Examples shown in the gallery.
export const EXAMPLES = [
  { form: { what: 'A desk organiser for pens and small things', materials: 'shoebox, two jam jars', look: 'simple, raw cardboard' } },
  { form: { what: 'A small table lamp for my bedside', materials: 'glass jar, toilet roll tube, paper, LED bulb', look: 'soft and warm' } },
  { form: { what: 'A cube-shaped lamp to read at night', materials: 'wire, fabric, LED bulb', look: 'simple and light' } },
  { form: { what: 'A low stool', materials: 'cardboard boxes, cardboard tubes', look: 'sturdy, honest' } },
  { form: { what: 'A vase for dried flowers', materials: 'jam jar, old fabric, string', look: 'textile, soft' } },
].map((e) => ({ ...e, object: demoGenerate(e.form) }));
