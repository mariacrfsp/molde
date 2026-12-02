// The slow part: the stages a piece goes through, at the speed of clay.
// kind: "work"    = you do something, then press Done.
//       "wait"    = a real countdown that cannot be skipped; when it ends, you confirm.
//       "present" = upload photos of the finished piece.

import { KINDS } from './vessel.js';

function buildStage(form) {
  if (KINDS[form.type].family === 'flat') {
    return {
      id: 'build',
      kind: 'work',
      look: 'wet',
      title: 'Building',
      text: 'Roll the clay into slabs about 7 mm thick. Cut the front and the back with the paper pattern, and cut the side strip. Stand the strip on the edge of the back panel, all the way round, leaving the opening free. Then put the front on top.',
      tip: form.hole
        ? 'Join the hole strip first, round the hole of the back panel. Score and add slip on every edge you join, and smooth the joins inside and out.'
        : 'Let the slabs firm up for 20–30 minutes before joining, so the strip stands up on its own. Score and add slip on every edge you join.',
    };
  }
  return {
    id: 'build',
    kind: 'work',
    look: 'wet',
    title: 'Building',
    text: 'Roll the clay into slabs about 7 mm thick. Cut the base, the walls and any rings with the paper pattern. Wrap each wall into a tube or cone, join it, and set it on the base. Add the next wall or ring on top.',
    tip: 'Score both edges and add slip before joining. A tube of paper or a cardboard roll inside helps a wall keep its shape while it firms up.',
  };
}

function refineStage(form, look) {
  const parts = ['smooth the edges and joins', 'clean the opening'];
  if (KINDS[form.type].handle) parts.push('attach the handle');
  if (form.hole) parts.push('smooth the inside of the hole');
  return {
    id: 'refine',
    kind: 'work',
    look,
    title: 'Refining',
    text: `Now that it is firm: ${parts.join(', ')}.`,
    tip: KINDS[form.type].handle ? 'Bend the handle strip into shape, score and add slip on both surfaces, and blend the joins well.' : 'A metal kidney or an old card is great for smoothing.',
  };
}

export function stagesFor(form, clay) {
  if (clay === 'air') {
    return [
      buildStage(form),
      { id: 'firm', kind: 'wait', hours: 12, look: 'airwet', title: 'Leather-hard', text: 'Cover it loosely with plastic and let it firm up.' },
      refineStage(form, 'airwet'),
      { id: 'dry', kind: 'wait', hours: 48, look: 'airdry', title: 'Bone dry', text: 'Uncover it and let it dry slowly, away from heat. Turn it once a day.' },
      { id: 'finish', kind: 'work', look: 'airdry', title: 'Painting', text: 'Sand gently, then paint it like the model (or your own way) and seal it.', tip: 'Air-dry clay is not waterproof: varnish the inside if it will hold water.' },
      { id: 'cure', kind: 'wait', hours: 24, look: 'glazed', title: 'Curing', text: 'Leave the paint and varnish to cure.' },
      { id: 'present', kind: 'present', look: 'glazed', title: 'Finished', text: 'Upload photos of your piece to complete it.' },
    ];
  }
  return [
    buildStage(form),
    { id: 'firm', kind: 'wait', hours: 24, look: 'leather', title: 'Leather-hard', text: 'Cover it loosely with plastic and let it firm up until it feels like leather.' },
    refineStage(form, 'leather'),
    { id: 'dry', kind: 'wait', hours: 72, look: 'dry', title: 'Bone dry', text: 'Uncover it and let it dry slowly. It is ready when it is pale and no longer cold to the touch.' },
    { id: 'bisque', kind: 'wait', hours: 24, look: 'firing', title: 'Bisque firing', text: 'Into the kiln for the first firing (about 950 °C), then let it cool down completely.' },
    { id: 'glaze', kind: 'work', look: 'bisque', title: 'Glazing', text: 'Glaze it like the model, or your own way: dip or brush, and wipe the foot clean.', tip: 'Leave the bottom 5 mm unglazed, or it will stick to the kiln shelf.' },
    { id: 'glazefire', kind: 'wait', hours: 24, look: 'firing', title: 'Glaze firing', text: 'Back into the kiln for the glaze firing, then let it cool down.' },
    { id: 'present', kind: 'present', look: 'glazed', title: 'Finished', text: 'Upload photos of your piece to complete it.' },
  ];
}

// Test mode: add ?fast to the address and every hour of waiting lasts one second.
export const FAST = new URLSearchParams(location.search).has('fast');
export const hourMs = () => (FAST ? 1000 : 3600 * 1000);

export function formatDuration(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (d > 0) return `${d} d ${pad(h)} h ${pad(m)} min`;
  if (h > 0) return `${h} h ${pad(m)} min ${pad(sec)} s`;
  if (m > 0) return `${m} min ${pad(sec)} s`;
  return `${sec} s`;
}

export function formatLong(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  return `${Math.round(h / 24)} days`;
}
