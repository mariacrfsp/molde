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
      text: 'Roll the slabs, cut the front, the back and the side strip with the paper pattern, and build it as the PDF explains: the strip stands on the edge of the back panel, all the way round except the opening, and the front goes on top.',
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
    text: 'Roll the slabs, cut the base, the walls and any rings with the paper pattern, and build it as the PDF explains: each wall is wrapped into a tube or a cone, joined, and set on the part below.',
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
      { id: 'present', kind: 'present', look: 'glazed', title: 'Finished', text: 'Add photos of the finished piece if you like, then press Finish.' },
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
    { id: 'present', kind: 'present', look: 'glazed', title: 'Finished', text: 'Add photos of the finished piece if you like, then press Finish.' },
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

/* ---------- detailed building instructions (for the PDF) ---------- */

// info comes from pattern(): strip sizes for flat vases, walls and rings for round pieces.
export function buildInstructions(form, clay, info, grams) {
  const flat = KINDS[form.type].family === 'flat';
  const prep = {
    title: 'Prepare',
    steps: [
      'Print the pattern pages at real size and check the 50 mm bar with a ruler. Cut out every paper piece along the red line.',
      `Wedge about ${grams} g of clay to push out the air: press and fold it 20 to 30 times.`,
      'Roll the clay into slabs about 7 mm thick. Put a wooden strip on each side of the clay and let the rolling pin run on the strips, so the slab is even. Turn the slab over now and then so it does not stick.',
      'Let the slabs rest for 20 to 30 minutes, until you can pick them up without them bending (soft leather-hard). Cover them loosely with plastic if the room is dry.',
    ],
  };

  if (flat && info.wrap) {
    return [
      prep,
      {
        title: 'Cut',
        steps: [
          'Cut the two panels A with the paper pattern, the knife held straight up. They are a little smaller than the finished piece: the curved strip goes round them.',
          `Cut the curved strip B in one piece: ${Math.round(info.wrap.D)} mm wide and ${Math.round(info.wrap.stripLen)} mm long${info.wrap.lay > 1 ? `. Tape its ${info.wrap.lay} papers end to end first` : ''}.`,
          'Cut the base C.',
          'Let everything firm up for 20 to 30 minutes, so the panels stand up on their own.',
        ],
      },
      {
        title: 'Build',
        steps: [
          'Stand the two panels on the board, facing each other, with the base C between them. The panels stand on the board too: the base fits inside, level with their bottom edges. Score, slip and press the joins.',
          'Score and slip the curved edges of both panels. Wrap the strip B round the curve, on the outside of the panels, from the board on one side, over the top, to the board on the other side. Leave the strip standing out about 8 mm past each panel: the panels sit inside it.',
          'Leave the opening at the top free: do not close the strip over it.',
          'Smooth every join from the inside through the opening as far as you can reach, and from the outside with a wooden tool. Cover it loosely with plastic.',
        ],
      },
    ];
  }

  if (flat) {
    const cut = {
      title: 'Cut',
      steps: [
        'Lay piece A on a slab and cut round it with the knife held straight up. Cut it twice: one is the front, one is the back.',
        ...(form.hole ? ['Cut the round hole in both panels, in the same place. Turn the knife slowly round the paper circle.'] : []),
        `Cut the side strip B in one piece: ${Math.round(info.strip.wid)} mm wide and ${Math.round(info.strip.len)} mm long${info.strip.lay > 1 ? `. Tape its ${info.strip.lay} papers end to end first` : ''}.`,
        ...(form.hole ? ['Cut the hole strip C. It lines the inside of the hole.'] : []),
        'Keep the cut pieces under plastic while you work, so they do not dry out.',
      ],
    };
    const build = {
      title: 'Build',
      steps: [
        'Lay the back panel flat on a board. With a fork or a scoring tool, scratch a band about 1 cm wide all along its edge (not along the opening), then brush on slip (clay mixed with water to a thick cream).',
        ...(form.hole
          ? ['Bend strip C into a ring, score and slip the ends and join them. Stand the ring inside the hole of the back panel, on the scored edge, and press it down gently.']
          : []),
        'Score and slip one long edge of strip B. Starting at one side of the opening, stand the strip on its edge on the back panel and follow the outline all the way round to the other side of the opening. Bend it gently at curves and corners. If a corner is very sharp, cut the strip there and join the two ends with slip.',
        'Cut the ends of the strip level with the opening. Press the strip down along its length so it sticks well to the panel.',
        'Score and slip the top edge of the strip (and of the hole ring), and the edge of the front panel. Lay the front panel on top, lined up with the back, and press it down gently all round.',
        'Through the opening, press a thin coil of soft clay into the inside joins you can reach. Outside, smooth every join with a wooden tool or your finger, so you cannot see where the pieces meet.',
        'Check the piece from the front and the side: it should stand straight. Then cover it loosely with plastic.',
      ],
    };
    return [prep, cut, build];
  }

  if (form.type === 'ripple') {
    const n = info.pieces?.[0]?.parts || 1;
    const lay = info.pieces?.[0]?.lay || 1;
    return [
      prep,
      {
        title: 'Cut',
        steps: [
          'Cut the round base with the paper circle, the knife held straight up.',
          `Cut the wall: a long strip with a wavy top edge${n > 1 ? `, in ${n} parts that join end to end` : lay > 1 ? `, in one piece. Tape its ${lay} papers end to end first, so the waves follow on` : ''}. Follow the wave slowly with the tip of the knife.`,
          'Let the wall firm up until it bends without cracking but does not sag.',
        ],
      },
      {
        title: 'Build',
        steps: [
          'Score and slip a band about 1 cm wide along the edge of the base.',
          `Stand the wall on its straight edge and wrap it round the base${n > 1 ? ', joining the parts as you go' : ''}. The wavy edge is the top.`,
          'Where the two ends meet, cut them at an angle, score, slip and press them together, so the wave carries on round the join.',
          'Press a thin coil of soft clay into the inside corner between the base and the wall, and smooth all the joins.',
          'Smooth the wavy top edge with a damp sponge. Check that the piece stands straight, then cover it loosely with plastic.',
        ],
      },
    ];
  }
  const walls = info.pieces || [];
  const wallSteps = [];
  for (const w of walls) {
    if (w.kind === 'ring') {
      wallSteps.push(`Ring ${w.n}: score and slip the top edge of the wall below and the ${w.inward ? 'outer' : 'inner'} edge of the ring. Lay the ring on top and press it down, then smooth the join.`);
    } else if (w.kind === 'tube') {
      wallSteps.push(`Wall ${w.n}: cut it in one piece${w.lay > 1 ? ` (tape its ${w.lay} papers end to end first)` : ''} and wrap it into a tube. Cut the two short ends at an angle, score and slip them, and press them together. Stand the tube on the part below it, on a scored and slipped edge.`);
    } else {
      wallSteps.push(`Wall ${w.n}: it is a cone, cut in one piece${w.lay > 1 ? ` (tape its ${w.lay} papers side by side first, straight edges together)` : ''}. The ${w.widerTop ? 'long curve goes at the top' : 'long curve goes at the bottom'}. Roll it into a cone, cut the joining edges at an angle, score, slip and press them together. Then stand it on the part below it.`);
    }
  }
  const cut = {
    title: 'Cut',
    steps: [
      'Cut the base, every wall and every ring with the paper pieces, the knife held straight up.',
      ...(KINDS[form.type].handle ? ['Cut the handle strip too and keep it under plastic: you will attach it later, when the mug is firmer.'] : []),
      'Let the walls firm up a little more if they are floppy. A wall should hold its shape when you bend it into a curve.',
    ],
  };
  const build = {
    title: 'Build',
    steps: [
      'Put the base on a board. Score and slip a band about 1 cm wide along its edge.',
      ...wallSteps,
      'Wrap a sheet of paper or a cardboard tube inside narrow walls to hold their shape while they firm up. Pull it out before the clay is leather-hard.',
      'Smooth every join inside and out. Press a thin coil of soft clay into the inside corner between the base and the first wall.',
      ...(form.spout ? ['Pinch a small spout at the front of the rim with two fingers, opposite the handle.'] : []),
      ...(form.tab ? ['When the cup is firmer, press the flat ring handle against the wall just below the rim, scored and slipped, and smooth the join underneath.'] : []),
      'Check that the piece stands straight, then cover it loosely with plastic.',
    ],
  };
  return [prep, cut, build];
}
