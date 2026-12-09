// PDF files made in the browser with jsPDF: the pattern (with instructions) and the certificate.
// Everything is in millimetres on A4 paper.

const A4 = { w: 210, h: 297 };
const M = 12; // page margin
const INK = [17, 17, 17];
const GREY = [120, 120, 120];
const LINE = [225, 225, 222];
const RED = [255, 0, 0];

async function newDoc() {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setFont('helvetica', 'normal');
  return doc;
}

// The standard PDF fonts only know basic Latin characters.
const clean = (s) =>
  String(s ?? '')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[↑↓↕→←]/g, '')
    .replace(/…/g, '...');

function text(doc, str, x, y, { size = 10, color = INK, bold = false, align = 'left', maxW } = {}) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const lines = maxW ? doc.splitTextToSize(clean(str), maxW) : [clean(str)];
  doc.text(lines, x, y, { align, baseline: 'top' });
  return lines.length * size * 0.3528 * 1.35; // height used, in mm
}

function rule(doc, y, x0 = M, x1 = A4.w - M) {
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.2);
  doc.line(x0, y, x1, y);
}

function dots(doc, n, x, y) {
  doc.setLineWidth(0.25);
  doc.setDrawColor(...INK);
  for (let i = 0; i < 5; i++) {
    doc.setFillColor(...(i < n ? INK : [255, 255, 255]));
    doc.circle(x + 1.3 + i * 3.6, y + 1.6, 1.25, 'FD');
  }
}

function header(doc, left, right) {
  text(doc, left, M, 8, { size: 8, color: GREY });
  if (right) text(doc, right, A4.w - M, 8, { size: 8, color: GREY, align: 'right' });
}

function image(doc, url, x, y, maxW, maxH) {
  if (!url) return 0;
  try {
    const props = doc.getImageProperties(url);
    const k = Math.min(maxW / props.width, maxH / props.height);
    const w = props.width * k;
    const h = props.height * k;
    doc.addImage(url, url.startsWith('data:image/png') ? 'PNG' : 'JPEG', x + (maxW - w) / 2, y, w, h);
    return h;
  } catch {
    return 0;
  }
}

// a table of label / value rows; returns the new y
function table(doc, rows, y, { labelW = 38, size = 9.5 } = {}) {
  for (const [label, value, extra] of rows) {
    rule(doc, y);
    const h1 = text(doc, label, M, y + 2, { size, color: GREY });
    let h2;
    if (extra === 'dots') {
      dots(doc, value.n, M + labelW, y + 2.2);
      h2 = text(doc, value.label, M + labelW + 20, y + 2, { size });
    } else h2 = text(doc, value, M + labelW, y + 2, { size, maxW: A4.w - 2 * M - labelW });
    y += Math.max(h1, h2) + 3;
  }
  rule(doc, y);
  return y + 4;
}

function ensureSpace(doc, y, need, headLeft) {
  if (y + need <= A4.h - M) return y;
  doc.addPage();
  header(doc, headLeft);
  return M + 8;
}

/* ---------- the pattern ---------- */

// Draws one pattern part with its top-left corner at (x, y).
// A tile is a piece of a part too big for one sheet: only its window is drawn.
function drawPart(doc, part, x, y) {
  text(doc, part.caption, x + 10, y + 3, { size: 7, maxW: part.capW });
  y += part.dy || 0;
  if (part.tile) {
    const tl = part.tile;
    doc.saveGraphicsState();
    doc.rect(x, y + 7, part.w, part.h - 7, null);
    doc.clip();
    doc.discardPath();
    x -= tl.ox;
    y -= tl.oy;
  }
  drawShapes(doc, part.shapes, x, y);
  if (part.tile) {
    doc.restoreGraphicsState();
    drawTileMarks(doc, part, x + part.tile.ox, y + part.tile.oy);
  }
}

// Dashed bands show where two sheets overlap: glue them so the marks line up.
function drawTileMarks(doc, part, x, y) {
  const { col, row, cols, rows } = part.tile;
  doc.setDrawColor(...GREY);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([2, 2], 0);
  doc.rect(x, y + 7, part.w, part.h - 7, 'S');
  if (col < cols - 1) doc.line(x + part.w - OVERLAP, y + 7, x + part.w - OVERLAP, y + part.h);
  if (row < rows - 1) doc.line(x, y + part.h - OVERLAP, x + part.w, y + part.h - OVERLAP);
  doc.setLineDashPattern([], 0);
  // registration crosses in the overlap corners
  const cross = (cx, cy) => {
    doc.setDrawColor(...INK);
    doc.line(cx - 3, cy, cx + 3, cy);
    doc.line(cx, cy - 3, cx, cy + 3);
  };
  if (col < cols - 1) {
    cross(x + part.w - OVERLAP / 2, y + 7 + (part.h - 7) / 3);
    cross(x + part.w - OVERLAP / 2, y + 7 + (2 * (part.h - 7)) / 3);
  }
  if (row < rows - 1) {
    cross(x + part.w / 3, y + part.h - OVERLAP / 2);
    cross(x + (2 * part.w) / 3, y + part.h - OVERLAP / 2);
  }
}

function drawShapes(doc, shapes, x, y) {
  doc.setLineWidth(0.3);
  for (const s of shapes) {
    doc.setDrawColor(...RED);
    if (s.t === 'path') {
      const [x0, y0] = s.pts[0];
      const deltas = [];
      for (let i = 1; i < s.pts.length; i++) deltas.push([s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]]);
      doc.lines(deltas, x + x0, y + y0, [1, 1], 'S', true);
    } else if (s.t === 'circle') {
      doc.circle(x + s.cx, y + s.cy, s.r, 'S');
    } else if (s.t === 'rect') {
      if (s.rx) doc.roundedRect(x + s.x, y + s.y, s.w, s.h, s.rx, s.rx, 'S');
      else doc.rect(x + s.x, y + s.y, s.w, s.h, 'S');
    } else if (s.t === 'dash') {
      doc.setDrawColor(...INK);
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(x + s.x1, y + s.y1, x + s.x2, y + s.y2);
      doc.setLineDashPattern([], 0);
      doc.setLineWidth(0.3);
    } else if (s.t === 'cross') {
      doc.setDrawColor(...INK);
      doc.setLineWidth(0.2);
      doc.line(x + s.cx - 3, y + s.cy, x + s.cx + 3, y + s.cy);
      doc.line(x + s.cx, y + s.cy - 3, x + s.cx, y + s.cy + 3);
      doc.setLineWidth(0.3);
    } else if (s.t === 'label') {
      text(doc, s.text, x + s.x, y + s.y - 2.2, { size: s.size || 6, align: s.align || 'left' });
    } else if (s.t === 'dim') {
      // a measure line with small end ticks and its length written on it
      doc.setDrawColor(...GREY);
      doc.setLineWidth(0.15);
      const vertical = Math.abs(s.x1 - s.x2) < 0.01;
      doc.line(x + s.x1, y + s.y1, x + s.x2, y + s.y2);
      if (vertical) {
        doc.line(x + s.x1 - 1.5, y + s.y1, x + s.x1 + 1.5, y + s.y1);
        doc.line(x + s.x2 - 1.5, y + s.y2, x + s.x2 + 1.5, y + s.y2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...GREY);
        doc.text(clean(s.text), x + s.x1 + 2.2, y + (s.y1 + s.y2) / 2, { angle: 90, align: 'center' });
      } else {
        doc.line(x + s.x1, y + s.y1 - 1.5, x + s.x1, y + s.y1 + 1.5);
        doc.line(x + s.x2, y + s.y2 - 1.5, x + s.x2, y + s.y2 + 1.5);
        text(doc, s.text, x + (s.x1 + s.x2) / 2, y + s.y1 + 0.8, { size: 7, color: GREY, align: 'center' });
      }
      doc.setLineWidth(0.3);
    }
  }
}

// 50 mm bar to check that the page was printed at real size
function scaleBar(doc, x, y) {
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  doc.line(x, y, x + 50, y);
  doc.line(x, y - 1.5, x, y + 1.5);
  doc.line(x + 50, y - 1.5, x + 50, y + 1.5);
  text(doc, '50 mm - check with a ruler', x + 52, y - 1.4, { size: 7, color: GREY });
}

const OVERLAP = 12; // mm shared by two sheets of a big part
const SHEET_W = A4.w - 2 * 6;
const SHEET_H = A4.h - 5 - 16;

// A part bigger than one sheet is cut into tiles that overlap by OVERLAP mm.
function tile(part) {
  if (part.w <= SHEET_W && part.h <= SHEET_H) return [part];
  const cols = Math.max(1, Math.ceil((part.w - OVERLAP) / (SHEET_W - OVERLAP)));
  const rows = Math.max(1, Math.ceil((part.h - 7 - OVERLAP) / (SHEET_H - 7 - OVERLAP)));
  const tw = Math.min(SHEET_W, (part.w - OVERLAP) / cols + OVERLAP);
  const th = Math.min(SHEET_H, (part.h - 7 - OVERLAP) / rows + OVERLAP + 7);
  const out = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      out.push({
        w: tw,
        h: th,
        caption: `${part.caption} · sheet ${r * cols + c + 1} of ${rows * cols} (glue on the dashed band)`,
        shapes: part.shapes,
        tile: { ox: c * (tw - OVERLAP), oy: r * (th - 7 - OVERLAP), col: c, row: r, cols, rows },
      });
    }
  return out;
}

// Shelf packing of the parts on A4 pages.
function layoutParts(doc, parts) {
  // the caption wraps inside its part; the drawing moves down to make room
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  parts = parts.flatMap(tile).map((p) => {
    const w = Math.max(p.w, 90);
    const capW = w - 14;
    const lines = doc.splitTextToSize(clean(p.caption), capW).length;
    const dy = Math.max(0, lines - 1) * 7 * 0.3528 * 1.25;
    return { ...p, w, h: p.h + dy, capW, dy };
  });
  const W = SHEET_W;
  const top = 16;
  const bottom = A4.h - 5;
  const pages = [];
  let page = [];
  let x = 6;
  let y = top;
  let shelfH = 0;
  const sorted = [...parts].sort((a, b) => b.h - a.h);
  for (const p of sorted) {
    if (x + p.w > 6 + W && x > 6) {
      x = 6;
      y += shelfH;
      shelfH = 0;
    }
    if (y + p.h > bottom && page.length) {
      pages.push(page);
      page = [];
      x = 6;
      y = top;
      shelfH = 0;
    }
    page.push({ part: p, x, y });
    x += p.w;
    shelfH = Math.max(shelfH, p.h);
  }
  if (page.length) pages.push(page);
  return pages;
}

/*
 data = {
   app, name, image, level: { n, label }, rows: [[label, value]], tools: [], instructions: [{ title, steps: [] }],
   stages: [{ title, wait, text }], parts
 }
*/
export async function patternPDF(data) {
  const doc = await newDoc();
  const head = `${data.app} · ${data.name}`;

  // cover
  header(doc, data.app, 'Pattern and instructions');
  text(doc, data.name, M, M + 6, { size: 24, bold: true });
  let y = M + 20;
  y += image(doc, data.image, M, y, A4.w - 2 * M, 95) + 6;
  y = table(doc, [['Difficulty', data.level, 'dots'], ...data.rows, ['Tools', data.tools.join(' · ')]], y);
  y += text(doc, 'Print the pattern pages at 100% ("Actual size"), not "Fit to page". Check the 50 mm bar on each page with a ruler before you cut.', M, y, { size: 9, maxW: A4.w - 2 * M });
  y += 2;
  text(doc, 'Red lines: cut. Dashed lines: do not cut.', M, y, { size: 9, color: GREY });

  // instructions
  doc.addPage();
  header(doc, head, 'How to build it');
  y = M + 6;
  y += text(doc, 'How to build it', M, y, { size: 18, bold: true }) + 3;
  let n = 1;
  for (const sec of data.instructions) {
    y = ensureSpace(doc, y, 20, head);
    y += text(doc, sec.title, M, y, { size: 11, bold: true }) + 1.5;
    for (const step of sec.steps) {
      const h = doc.splitTextToSize(clean(step), A4.w - 2 * M - 9).length * 9.5 * 0.3528 * 1.35;
      y = ensureSpace(doc, y, h + 2, head);
      text(doc, `${n}.`, M, y, { size: 9.5, color: GREY });
      y += text(doc, step, M + 9, y, { size: 9.5, maxW: A4.w - 2 * M - 9 }) + 2;
      n++;
    }
    y += 3;
  }

  // the slow part
  y = ensureSpace(doc, y, 40, head);
  y += text(doc, 'After building: the waits', M, y, { size: 11, bold: true }) + 1.5;
  for (const st of data.stages) {
    const line = `${st.title}${st.wait ? ` - at least ${st.wait} h` : ''}: ${st.text}`;
    const h = doc.splitTextToSize(clean(line), A4.w - 2 * M - 9).length * 9.5 * 0.3528 * 1.35;
    y = ensureSpace(doc, y, h + 2, head);
    text(doc, '-', M + 2, y, { size: 9.5, color: GREY });
    y += text(doc, line, M + 9, y, { size: 9.5, maxW: A4.w - 2 * M - 9 }) + 1.5;
  }

  // pattern pages
  const pages = layoutParts(doc, data.parts);
  pages.forEach((items, i) => {
    doc.addPage();
    header(doc, `${head} · pattern ${i + 1} of ${pages.length}`);
    if (data.patternNote) text(doc, data.patternNote, M, 11.5, { size: 7, color: GREY });
    scaleBar(doc, A4.w - M - 88, 9.5);
    for (const it of items) drawPart(doc, it.part, it.x, it.y);
  });

  doc.save(`${data.name.replace(/[^\w\- .]+/g, '')} - pattern.pdf`);
}

/* ---------- the certificate ---------- */

/*
 data = {
   app, name, image, maker, rows: [[label, value]], level,
   stages: [{ title, start, end, took, photo }], photos: [dataURL]
 }
*/
export async function certificatePDF(data) {
  const doc = await newDoc();
  const head = `${data.app} · ${data.name}`;
  header(doc, data.app, 'Receipt');

  let y = M + 10;
  text(doc, 'This piece exists.', A4.w / 2, y, { size: 11, color: GREY, align: 'center' });
  y += 7;
  text(doc, data.name, A4.w / 2, y, { size: 26, bold: true, align: 'center' });
  y += 13;
  if (data.maker) {
    text(doc, `Made by hand by ${data.maker}`, A4.w / 2, y, { size: 11, align: 'center' });
    y += 8;
  }

  // the render and the real piece, side by side
  const half = (A4.w - 2 * M - 6) / 2;
  const h1 = image(doc, data.image, M, y, half, 80);
  const h2 = image(doc, data.photos[0], M + half + 6, y, half, 80);
  if (h1 || h2) {
    const yy = y + Math.max(h1, h2) + 1.5;
    text(doc, 'Chosen on screen', M + half / 2, yy, { size: 8, color: GREY, align: 'center' });
    if (h2) text(doc, 'Made in clay', M + half + 6 + half / 2, yy, { size: 8, color: GREY, align: 'center' });
    y = yy + 8;
  }

  // the two numbers
  const box = (label, value, x) => {
    text(doc, label, x, y, { size: 9, color: GREY });
    text(doc, value, x, y + 5, { size: 16, bold: true });
  };
  box('Time to choose', data.chosenIn, M);
  box('Time to exist', data.madeIn, A4.w / 2);
  y += 16;

  y = table(doc, [['Difficulty', data.level, 'dots'], ...data.rows], y);

  // stages with dates
  y = ensureSpace(doc, y, 30, head);
  y += text(doc, 'Timeline', M, y, { size: 11, bold: true }) + 2;
  const cols = [M, M + 46, M + 96, M + 146];
  ['Stage', 'Started', 'Finished', 'Took'].forEach((c, i) => text(doc, c, cols[i], y, { size: 8.5, color: GREY }));
  y += 5;
  for (const st of data.stages) {
    y = ensureSpace(doc, y, 7, head);
    rule(doc, y);
    text(doc, st.title, cols[0], y + 1.6, { size: 9 });
    text(doc, st.start, cols[1], y + 1.6, { size: 9 });
    text(doc, st.end, cols[2], y + 1.6, { size: 9 });
    text(doc, st.took, cols[3], y + 1.6, { size: 9 });
    y += 6.5;
  }
  rule(doc, y);
  y += 8;

  // archive of photos
  const shots = [
    ...data.stages.filter((s) => s.photo).map((s) => ({ url: s.photo, caption: s.note || '' })),
    ...data.photos.slice(1).map((url, i) => ({ url, caption: (data.photoNotes || [])[i + 1] || '' })),
  ];
  if (shots.length) {
    y = ensureSpace(doc, y, 60, head);
    y += text(doc, 'Photos', M, y, { size: 11, bold: true }) + 3;
    const cw = (A4.w - 2 * M - 8) / 3;
    let col = 0;
    let rowH = 0;
    for (const s of shots) {
      if (col === 0) y = ensureSpace(doc, y, cw + 8, head);
      const x = M + col * (cw + 4);
      const h = image(doc, s.url, x, y, cw, cw);
      if (s.caption) text(doc, s.caption, x + cw / 2, y + h + 1.2, { size: 8, color: GREY, align: 'center', maxW: cw });
      rowH = Math.max(rowH, h + 7);
      col++;
      if (col === 3) {
        col = 0;
        y += rowH;
        rowH = 0;
      }
    }
  }

  doc.save(`${data.name.replace(/[^\w\- .]+/g, '')} - receipt.pdf`);
}
