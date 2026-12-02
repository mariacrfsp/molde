// Demo mode: works without an AI key. Makes simple objects from templates
// and understands a few basic edits. Good for testing the interface.

import { normalizeObject, scaleObject, clone } from './objects.js';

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
  if (has(t, /lamp|light|candeeiro|luz/)) return lamp;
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
    : 'In demo mode I only understand simple edits: taller, shorter, wider, smaller, or "remove the …". Add an AI key in About for a real conversation.';
  return { object: o, reply };
}

function prepText(p) {
  switch (p.shape) {
    case 'box':
      return `Measure and cut a piece of ${p.material.toLowerCase()} to the size shown.`;
    case 'tube':
      return `Cut the ${p.material.toLowerCase()} to length with a sharp knife, turning it as you cut.`;
    case 'cone':
      return `Draw the shape on the ${p.material.toLowerCase()}, cut it out and roll it into a cone. Glue the overlap.`;
    case 'cylinder':
      return `Clean the ${p.material.toLowerCase()} and check that it stands steady.`;
    default:
      return `Get the ${p.material.toLowerCase()} ready.`;
  }
}

export function demoInstructions(obj) {
  const parts = obj.parts;
  const steps = [
    {
      type: 'step',
      title: 'Gather your materials',
      text: 'Clear a table and lay out everything you need. Check each piece against the list.',
      parts: parts.map((p) => p.id),
    },
  ];
  const mid = Math.floor(parts.length / 2);
  parts.forEach((p, i) => {
    steps.push({
      type: 'step',
      title: i === 0 ? `Start with the ${p.name.toLowerCase()}` : `Add the ${p.name.toLowerCase()}`,
      text: i === 0 ? prepText(p) : `${prepText(p)} Fix it in place with glue or tape where it touches the other parts.`,
      parts: [p.id],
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
    if (i === mid && parts.length > 2) {
      steps.push({
        type: 'decision',
        kind: 'text',
        title: 'Strength',
        question: 'Press on what you have built so far. Is it strong enough, or should something be doubled or reinforced?',
      });
    }
  });
  steps.push({
    type: 'decision',
    kind: 'text',
    title: 'Finish',
    question: 'Leave the materials as they are, or cover, paint or wrap them?',
  });
  steps.push({ type: 'step', title: 'Check and place it', text: 'Let the glue dry, then put the object where it will live.', parts: parts.map((p) => p.id) });
  return steps;
}

// Examples shown in the gallery.
export const EXAMPLES = [
  { form: { what: 'A desk organiser for pens and small things', materials: 'shoebox, two jam jars', look: 'simple, raw cardboard' } },
  { form: { what: 'A small table lamp for my bedside', materials: 'glass jar, toilet roll tube, paper, LED bulb', look: 'soft and warm' } },
  { form: { what: 'A low stool', materials: 'cardboard boxes, cardboard tubes', look: 'sturdy, honest' } },
  { form: { what: 'A vase for dried flowers', materials: 'jam jar, old fabric, string', look: 'textile, soft' } },
].map((e) => ({ ...e, object: demoGenerate(e.form) }));
