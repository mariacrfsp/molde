// Feitio: fast to choose, slow to exist.

import * as store from './store.js';
import { KINDS, CLAYS, ADJ_LIMITS, makeForm, drawnForm, newSeed, randomKind, formName, measures, difficulty, pattern, fitsSheet, clayGrams, builtHeight } from './vessel.js';
import { VesselView, GridView } from './vessel3d.js';
import { stagesFor, buildInstructions, FAST, hourMs, formatDuration, formatLong } from './timeline.js';
import { patternPDF, certificatePDF } from './pdf.js';

const APP_NAME = 'Feitio';
const FIRST_BATCH = 32;
const MORE_BATCH = 16;
const MAX_PIECES = 160;

const $view = document.getElementById('view');
document.title = APP_NAME;
document.getElementById('brand').textContent = APP_NAME;

/* ---------- helpers ---------- */

let cleanup = [];
const onLeave = (fn) => cleanup.push(fn);
function leave() {
  cleanup.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
  cleanup = [];
}
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};
const r1 = (n) => Math.round(n * 10) / 10;
const LEVELS = ['', 'Very easy', 'Easy', 'Medium', 'Hard', 'Very hard'];

function dots(n) {
  return `<span class="dots" title="${LEVELS[n] || ''}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
}

function compressImage(file, max = 1000, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = fr.result;
    };
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}

// jsPDF needs images as data URLs; photos in the cloud are web addresses.
async function asDataUrl(src) {
  if (!src || src.startsWith('data:')) return src;
  try {
    const blob = await (await fetch(src)).blob();
    return await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function save(p) {
  try {
    await store.savePiece(p);
    return true;
  } catch (e) {
    console.error(e);
    toast('Could not save. Check your connection and try again.');
    return false;
  }
}

/* ---------- the piece being made (one at a time, per person) ---------- */

let mine = []; // my pieces, refreshed on every page

async function refreshMine() {
  try {
    mine = await store.myPieces();
  } catch (e) {
    console.error(e);
    mine = [];
  }
  return mine;
}

const activePiece = () => mine.find((p) => p.source !== 'upload' && !p.completedAt && !p.broken && !p.archived) || null;

function stagesOf(p) {
  return stagesFor(p.form, p.clay);
}

function waitEnds(p) {
  const st = stagesOf(p)[p.stage];
  return st.kind === 'wait' ? p.stageStartedAt + st.hours * hourMs() : null;
}

// When a piece enters a wait, remember when it ends: the email goes out then.
function markWait(p) {
  const st = stagesOf(p)[p.stage];
  if (st && st.kind === 'wait') {
    p.waitEndsAt = p.stageStartedAt + st.hours * hourMs();
    p.waitLabel = st.title;
    p._resetNotify = true;
  } else {
    p.waitEndsAt = null;
    p.waitLabel = null;
  }
}

/* ---------- top bar ---------- */

// The round button top right: the picture the person chose, or their first letter.
function avatarHtml(pr) {
  if (pr?.avatar) return `<img src="${esc(pr.avatar)}" alt="">`;
  const letter = (pr?.name || pr?.email || '').trim()[0];
  return letter ? `<span>${esc(letter.toUpperCase())}</span>` : '<span class="avatar-empty"></span>';
}

function updateTopbar() {
  const signedIn = !store.CLOUD || store.currentUser();
  const b = document.getElementById('account-btn');
  b.innerHTML = avatarHtml(signedIn ? store.profile() : null);
  b.title = signedIn ? 'My account' : 'Sign in';
}

// Archive and account belong to a person: without an account, ask to sign in.
function needAccount(title, text) {
  if (!store.CLOUD || store.currentUser()) return false;
  $view.innerHTML = `
  <section class="account-empty">
    <h1 class="archive-title">${esc(title)}</h1>
    <p>${esc(text)}</p>
    <button class="btn primary large" id="signin" type="button">Sign in with Google</button>
  </section>`;
  $view.querySelector('#signin').addEventListener('click', () => store.signIn());
  return true;
}

/* ---------- router ---------- */

let session = null; // the forms shown on the home page: { forms, startedAt }
let routeSeq = 0;

async function route() {
  const seq = ++routeSeq;
  leave();
  closeModal();
  window.scrollTo(0, 0);
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  updateTopbar();
  await refreshMine();
  if (seq !== routeSeq) return;

  // While a piece is being made, the site shows that piece (the account and other people's pieces stay open).
  const active = activePiece();
  if (active && !['done', 'me', 'p', 'archive'].includes(page)) return viewMaking(active.id, seq);

  switch (page) {
    case 'piece':
      return viewPiece(Number(arg));
    case 'draw':
      return viewDraw();
    case 'done':
      return viewDone(arg, seq);
    case 'p':
      return viewShared(arg, seq);
    case 'archive':
      return viewArchive(seq);
    case 'me':
      return viewAccount(seq);
    default:
      return viewHome(seq);
  }
}

const stale = (seq) => seq !== routeSeq;

/* ---------- home: dozens of pieces, all turning ---------- */

function newForms(n) {
  return Array.from({ length: n }, () => makeForm(randomKind(), newSeed()));
}

let ready = Promise.resolve(); // accounts: set at the start, the home page does not wait for it

async function viewHome(seq) {
  if (!session) session = { forms: newForms(FIRST_BATCH), startedAt: Date.now() };
  document.body.dataset.page = 'home';
  $view.innerHTML = `
  <section class="shelf">
    <div class="shelf-intro">
      <p>Choose a piece. It takes a second.<br><span class="muted">Making it will take days.</span></p>
      <button class="btn" id="random" type="button">Random</button>
    </div>
    <div class="shelf-grid" id="grid">
      <a class="cell cell-draw" href="#/draw" data-n="draw"><div class="cell-3d"></div><div class="cell-info"><span>Draw your own</span><span class="plus">+</span></div></a>
    </div>
    <div class="sentinel" id="sentinel"></div>
  </section>`;

  const grid = new GridView();
  onLeave(() => grid.dispose());
  const $grid = $view.querySelector('#grid');
  grid.add($grid.querySelector('.cell-draw .cell-3d'), 'outline', 0);

  function addCells(forms, offset) {
    $grid.insertAdjacentHTML(
      'beforeend',
      forms.map((form, i) => `<a class="cell" href="#/piece/${offset + i}" data-n="${offset + i}"><div class="cell-3d"></div><div class="cell-info"><span>${esc(formName(form))}</span>${dots(difficulty(form))}</div></a>`).join('')
    );
    forms.forEach((form, i) => {
      const el = $grid.querySelector(`.cell[data-n="${offset + i}"] .cell-3d`);
      if (el) grid.add(el, form, offset + i + 1);
    });
  }
  addCells(session.forms, 0);

  // more pieces appear as you scroll: the machine never runs out
  const io = new IntersectionObserver((entries) => {
    if (!entries[0].isIntersecting || session.forms.length >= MAX_PIECES) return;
    const more = newForms(MORE_BATCH);
    const offset = session.forms.length;
    session.forms.push(...more);
    addCells(more, offset);
  }, { rootMargin: '400px' });
  io.observe($view.querySelector('#sentinel'));
  onLeave(() => io.disconnect());

  $view.querySelector('#random').addEventListener('click', () => {
    const k = Math.floor(Math.random() * session.forms.length);
    showRandom({ form: session.forms[k], k, shuffle: true });
  });
}

// One piece, big, turning. Click it to open it; click outside to go back.
function showRandom(item) {
  const root = document.getElementById('modal-root');
  const p = null;
  const href = `#/piece/${item.k}`;
  const form = item.form;
  const photo = null;
  const name = formName(item.form);
  root.innerHTML = `<div class="random-backdrop" id="rb">
    <div class="random-stage" id="rs">${photo ? `<img src="${esc(photo)}" alt="">` : ''}</div>
    <p class="random-name">${esc(name)}${p?.maker ? ` · ${esc(p.maker)}` : ''}<br><span class="muted small">Click the piece to open it</span></p>
  </div>`;
  let view = null;
  let shuffling = false;
  let timer = null;
  if (!photo && form) {
    view = new VesselView(root.querySelector('#rs'), { autoRotate: true, transparent: true });
    view.controls.enabled = false;
    view.setForm(form);
    view.setLook('glazed');
  }
  // the shuffle: pieces flash by quickly, slow down, and stop on the chosen one
  if (view && item.shuffle && session?.forms?.length > 1) {
    shuffling = true;
    const $name = root.querySelector('.random-name');
    const hint = $name.innerHTML;
    const T = 2400;
    const t0 = performance.now();
    view.controls.autoRotateSpeed = 9;
    const step = () => {
      if (!view) return;
      const e = performance.now() - t0;
      if (e >= T) {
        view.setForm(form);
        view.setLook('glazed');
        view.controls.autoRotateSpeed = 1.4;
        $name.innerHTML = hint;
        shuffling = false;
        return;
      }
      const other = session.forms[Math.floor(Math.random() * session.forms.length)];
      view.setForm(other);
      view.setLook('glazed');
      $name.textContent = formName(other);
      view.controls.autoRotateSpeed = 9 - 7.6 * (e / T);
      timer = setTimeout(step, 40 + Math.pow(e / T, 3) * 420);
    };
    step();
  }
  const close = () => {
    clearTimeout(timer);
    view?.dispose();
    view = null;
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', onKey);
  root.querySelector('#rb').addEventListener('click', (e) => {
    const stage = root.querySelector('#rs');
    const r = stage.getBoundingClientRect();
    const inside = e.clientX > r.left + r.width * 0.2 && e.clientX < r.right - r.width * 0.2 && e.clientY > r.top && e.clientY < r.bottom;
    if (shuffling) return;
    close();
    if (inside) go(href);
  });
  onLeave(close);
}

/* ---------- a piece: render + small table ---------- */

// Small drawings of the paper pattern pieces, shown on the piece page.
function patternPreview(form, clay) {
  // papers that are the same shape (one piece printed on a few sheets) are shown once
  const { parts } = pattern(form, clay, '');
  return parts
    .filter((pt) => !pt.gi)
    .map((pt) => {
      const sc = Math.min(70 / pt.w, 70 / pt.h);
      const shapes = pt.shapes
        .map((q) => {
          if (q.t === 'path') return `<path d="M${q.pts.map((v) => v[0].toFixed(1) + ' ' + v[1].toFixed(1)).join('L')}Z"/>`;
          if (q.t === 'circle') return `<circle cx="${q.cx}" cy="${q.cy}" r="${q.r}"/>`;
          if (q.t === 'rect') return `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}"/>`;
          return '';
        })
        .join('');
      const cap = pt.caption.replace(/^\s*·\s*/, '').replace(/ · paper 1 of (\d+)/, ' · $1 papers').replace(/ · [\d.]+ cm of [\d.]+ cm/, '').replace(/ · tape the papers [^·]*/, ' · tape them together, cut the clay in one piece ');
      return `<figure><svg viewBox="0 0 ${pt.w} ${pt.h}" width="${(pt.w * sc).toFixed(0)}" height="${(pt.h * sc).toFixed(0)}"><g fill="none" stroke="#111" stroke-width="${(1.4 / sc).toFixed(2)}" stroke-dasharray="${(4 / sc).toFixed(1)} ${(3 / sc).toFixed(1)}">${shapes}</g></svg><figcaption>${esc(cap)}</figcaption></figure>`;
    })
    .join('');
}

// Can this size step be taken? Only if every paper piece still fits on an A4 sheet.
function canStep(form, key, value) {
  const f = { ...form, adj: { ...form.adj, [key]: value } };
  return fitsSheet(f, 'kiln');
}

function viewPiece(k) {
  const base = session?.forms?.[k];
  if (!base) return go('#/');
  document.body.dataset.page = 'piece';
  const form = JSON.parse(JSON.stringify(base));
  let clay = 'kiln';
  const STEP = 0.05;
  const LIM = ADJ_LIMITS;
  const lim = (key) => (key === 'd' ? [0.6, 1.2] : LIM); // flat vases can be made much thinner
  const flat = KINDS[form.type].family === 'flat';
  const ripple = form.type === 'ripple';
  const hasHole = Boolean(form.hole || form.holes?.length);

  $view.innerHTML = `
  <section class="detail">
    <div class="detail-view"><div class="canvas" id="canvas"></div><p class="hint">Drag to turn</p></div>
    <div class="detail-panel">
      <a class="back-link" href="#/">← All pieces</a>
      <p class="eyebrow">Cut from slabs of clay</p>
      <h1 class="piece-name">${esc(formName(form))}</h1>

      <table class="spec">
        <tr><th>Difficulty</th><td colspan="2" id="diff"></td></tr>
        <tr><th>Height</th><td id="v-h"></td><td>${stepper('h')}</td></tr>
        <tr><th>Width</th><td id="v-w"></td><td>${stepper('w')}</td></tr>
        <tr><th>${ripple ? 'Waves' : 'Opening'}</th><td id="v-open"></td><td>${stepper('open')}</td></tr>
        ${hasHole ? `<tr><th>Hole</th><td id="v-hole"></td><td>${stepper('hole')}</td></tr>` : ''}
        ${flat ? `<tr><th>Depth</th><td id="v-d"></td><td>${stepper('d')}</td></tr>` : ''}
        <tr><th>Clay</th><td colspan="2">
          <div class="seg" id="clay">
            <button type="button" data-v="kiln" class="on">Kiln</button>
            <button type="button" data-v="air">Air-dry</button>
          </div></td></tr>
        <tr><th>You need</th><td colspan="2" id="need"></td></tr>
      </table>
      <p class="eyebrow">The pattern</p>
      <div class="pattern-preview" id="parts"></div>

      <button class="btn primary large block" id="download" type="button">Download pattern</button>
      <p class="muted small center">${store.CLOUD && !store.currentUser() ? 'Sign in with Google to begin. ' : ''}Once you download it, the making begins. One piece at a time.</p>
    </div>
  </section>`;

  function stepper(key) {
    return `<span class="stepper"><button type="button" data-k="${key}" data-d="-1" aria-label="Less">−</button><button type="button" data-k="${key}" data-d="1" aria-label="More">+</button></span>`;
  }

  const view = new VesselView($view.querySelector('#canvas'));
  onLeave(() => view.dispose());
  view.setForm(form);
  view.setLook('glazed');

  function refresh(refit = false) {
    view.setForm(form, { fit: refit });
    const m = measures(form);
    $view.querySelector('#v-h').textContent = `${r1(m.height)} cm`;
    $view.querySelector('#v-w').textContent = `${flat ? '' : 'Ø '}${r1(m.width)} cm`;
    $view.querySelector('#v-open').textContent = ripple ? `${r1(m.open)} cm high` : `${flat ? '' : 'Ø '}${r1(m.open)} cm`;
    if (m.hole) $view.querySelector('#v-hole').textContent = `Ø ${r1(m.hole)} cm`;
    if (flat) $view.querySelector('#v-d').textContent = `${r1(m.depth)} cm`;
    const lv = difficulty(form);
    $view.querySelector('#diff').innerHTML = `${dots(lv)} <span class="muted">${LEVELS[lv]}</span>`;
    const g = clayGrams(form, clay);
    const n = pattern(form, clay).parts.length;
    $view.querySelector('#need').textContent = `about ${g >= 1000 ? (g / 1000).toFixed(1) + ' kg' : g + ' g'} of clay · ${n} paper pattern${n === 1 ? '' : 's'}`;
    $view.querySelector('#parts').innerHTML = patternPreview(form, clay);
    $view.querySelectorAll('.stepper button').forEach((b) => {
      const v = form.adj[b.dataset.k] ?? 1;
      const L = lim(b.dataset.k);
      b.disabled = b.dataset.d === '1' ? v >= L[1] - 1e-6 || !canStep(form, b.dataset.k, Math.round((v + STEP) * 100) / 100) : v <= L[0] + 1e-6;
    });
  }
  refresh(true);

  $view.querySelector('.spec').addEventListener('click', (e) => {
    const b = e.target.closest('.stepper button');
    if (b) {
      const k2 = b.dataset.k;
      const L = lim(k2);
      form.adj[k2] = Math.min(L[1], Math.max(L[0], Math.round(((form.adj[k2] ?? 1) + STEP * Number(b.dataset.d)) * 100) / 100));
      refresh(false);
    }
    const c = e.target.closest('#clay button');
    if (c) {
      clay = c.dataset.v;
      $view.querySelectorAll('#clay button').forEach((x) => x.classList.toggle('on', x === c));
      refresh(false);
    }
  });

  $view.querySelector('#download').addEventListener('click', () => beginPiece(form, clay, view, $view.querySelector('#download')));
}

// The minimum time a piece takes: the waits of the clay, which cannot be skipped.
function minimumTime(form, clay) {
  const hours = stagesFor(form, clay).filter((s) => s.kind === 'wait').reduce((a, s) => a + s.hours, 0);
  return { hours, days: Math.ceil(hours / 24) };
}

// Download the pattern and begin the piece: from now on the site follows the clay.
function beginPiece(form, clay, view, $btn) {
  if (store.CLOUD && !store.currentUser()) return askSignIn();
  const t = minimumTime(form, clay);
  confirmModal(
    `This will take at least ${t.days} days.`,
    `The clay needs ${t.hours} hours of waiting before this piece exists, and none of them can be skipped. When you download the pattern, ${APP_NAME} starts making it with you, step by step, at the speed of clay. Your account stays on this piece until it is finished.`,
    'Download and begin',
    async () => {
      const label = $btn.textContent;
      $btn.disabled = true;
      $btn.textContent = 'Preparing the PDF…';
      const now = Date.now();
      const p = {
        id: store.uid(),
        source: 'molde',
        title: formName(form),
        form,
        clay,
        method: 'slab',
        genStartedAt: session?.startedAt || now,
        chosenAt: now,
        formsSeen: session?.forms.length || 0,
        stage: 0,
        stageStartedAt: now,
        log: {},
        photos: [],
        photoNotes: [],
        completedAt: null,
        broken: false,
        maker: store.userName() || store.loadSettings().maker || '',
        image: view.snapshot(1000, 800),
        fast: FAST,
      };
      try {
        await downloadPattern(p);
      } catch (err) {
        console.error(err);
        alert('Could not make the PDF. Check your internet connection and try again.');
        $btn.disabled = false;
        $btn.textContent = label;
        return;
      }
      try {
        p.image = await store.keepFile(p.id, p.image, 'render');
      } catch (e) {
        console.warn(e);
      }
      markWait(p);
      if (!(await save(p))) {
        $btn.disabled = false;
        $btn.textContent = label;
        return;
      }
      session = null;
      drawState = null;
      go('#/');
    }
  );
}

/* ---------- draw your own: a 2D shape becomes a piece with its pattern ---------- */

let drawState = null; // kept while you move around the site

function viewDraw() {
  document.body.dataset.page = 'piece';
  if (!drawState) drawState = { mode: 'round', pts: [[3.5, 0], [4.8, 6], [2, 13], [2.4, 16]], depth: 4, seed: newSeed() };
  const st = drawState;
  st.adj ??= { h: 1, w: 1, open: 1, hole: 1, d: 1 };
  const STEP = 0.05;
  const MAX_PTS = 6;
  const MIN_PTS = 3;
  if (st.pts.length > MAX_PTS) st.pts = st.pts.slice(0, MAX_PTS);
  const stepper = (key) => `<span class="stepper"><button type="button" data-k="${key}" data-d="-1" aria-label="Less">−</button><button type="button" data-k="${key}" data-d="1" aria-label="More">+</button></span>`;
  let clay = 'kiln';
  // editor area: 1 cm = S px
  const S = 13, AX = 26, BY = 300, W = 160, MAXH = 22;

  $view.innerHTML = `
  <section class="detail">
    <div class="detail-view"><div class="canvas" id="canvas"></div><p class="hint">Drag to turn</p></div>
    <div class="detail-panel">
      <a class="back-link" href="#/">← All pieces</a>
      <p class="eyebrow">Draw your own</p>
      <h1 class="piece-name" id="dname"></h1>
      <div class="seg wide" id="mode">
        <button type="button" data-v="round">Round</button>
        <button type="button" data-v="flat">Flat</button>
      </div>
      <p class="muted small" id="dhint"></p>
      <svg class="draw-pad" id="pad" width="${W + AX + 10}" height="${BY + 14}"></svg>
      <table class="spec pts">
        <tr><th>Points</th><td id="pt-count"></td><td><span class="stepper"><button type="button" id="pt-less" aria-label="Less">−</button><button type="button" id="pt-more" aria-label="More">+</button></span></td></tr>
      </table>
      <table class="spec">
        <tr><th>Difficulty</th><td colspan="2" id="diff"></td></tr>
        <tr><th>Height</th><td id="v-h"></td><td>${stepper('h')}</td></tr>
        <tr><th>Width</th><td id="v-w"></td><td>${stepper('w')}</td></tr>
        <tr><th>Opening</th><td id="v-open"></td><td>${stepper('open')}</td></tr>
        <tr class="depth-row"><th>Depth</th><td id="v-d"></td><td><span class="stepper"><button type="button" data-k="depth" data-d="-1" aria-label="Less">−</button><button type="button" data-k="depth" data-d="1" aria-label="More">+</button></span></td></tr>
        <tr><th>Clay</th><td colspan="2">
          <div class="seg" id="clay">
            <button type="button" data-v="kiln" class="on">Kiln</button>
            <button type="button" data-v="air">Air-dry</button>
          </div></td></tr>
        <tr><th>You need</th><td colspan="2" id="need"></td></tr>
      </table>
      <p class="muted small" id="toobig" hidden>Too big for the A4 pattern sheets. Make it a little smaller.</p>
      <p class="eyebrow">The pattern</p>
      <div class="pattern-preview" id="parts"></div>
      <button class="btn primary large block" id="download" type="button">Download pattern</button>
      <p class="muted small center">${store.CLOUD && !store.currentUser() ? 'Sign in with Google to begin. ' : ''}Once you download it, the making begins. One piece at a time.</p>
    </div>
  </section>`;
  const $ = (q) => $view.querySelector(q);
  const view = new VesselView($('#canvas'));
  onLeave(() => view.dispose());
  let form = null;
  let fitted = false;

  const NS = 'http://www.w3.org/2000/svg';
  const pad = $('#pad');
  const toS = ([x, y]) => [AX + x * S, BY - y * S];
  const maxX = () => (st.mode === 'flat' ? 7 : 9);
  const toC = (sx, sy) => [Math.max(0.6, Math.min(maxX(), (sx - AX) / S)), Math.max(0, Math.min(MAXH, (BY - sy) / S))];
  const el = (t, a) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, a[k]);
    return e;
  };
  const local = (ev) => {
    const r = pad.getBoundingClientRect();
    return toC(ev.clientX - r.left, ev.clientY - r.top);
  };

  function drawPad() {
    pad.innerHTML = '';
    for (let i = 0; i <= MAXH; i += 2) pad.appendChild(el('line', { x1: AX, x2: AX + W, y1: BY - i * S, y2: BY - i * S, stroke: '#eee' }));
    for (let i = 2; i <= 12; i += 2) pad.appendChild(el('line', { x1: AX + i * S, x2: AX + i * S, y1: BY - MAXH * S, y2: BY, stroke: '#f2f2f2' }));
    pad.appendChild(el('line', { x1: AX, x2: AX, y1: 4, y2: BY, stroke: '#111', 'stroke-dasharray': '4 3' }));
    pad.appendChild(el('line', { x1: AX, x2: AX + W, y1: BY, y2: BY, stroke: '#bbb' }));
    const t = el('text', { x: AX + W, y: BY + 12, 'font-size': 10, fill: '#999', 'text-anchor': 'end' });
    t.textContent = '1 square = 2 cm';
    pad.appendChild(t);
    const line = el('path', { d: `M${AX} ${BY} L` + st.pts.map((q) => toS(q).join(' ')).join(' L'), fill: 'none', stroke: '#111', 'stroke-width': 2, class: 'pad-line' });
    pad.appendChild(line);
    line.addEventListener('dblclick', (ev) => {
      if (st.pts.length >= MAX_PTS) return;
      const c = local(ev);
      let i = st.pts.findIndex((q) => q[1] > c[1]);
      if (i <= 0) i = st.pts.length;
      st.pts.splice(i, 0, c);
      update(true);
    });
    st.pts.forEach((q, i) => {
      const [x, y] = toS(q);
      const c = el('circle', { cx: x, cy: y, r: 7, class: 'pad-pt' });
      c.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        c.setPointerCapture(ev.pointerId);
        const move = (e) => {
          let [cx, cy] = local(e);
          if (i === 0) cy = 0;
          const lo = i > 0 ? st.pts[i - 1][1] + 0.6 : 0;
          const hi = i < st.pts.length - 1 ? st.pts[i + 1][1] - 0.6 : MAXH;
          st.pts[i] = [cx, Math.max(lo, Math.min(hi, cy))];
          const [nx, ny] = toS(st.pts[i]);
          c.setAttribute('cx', nx);
          c.setAttribute('cy', ny);
          line.setAttribute('d', `M${AX} ${BY} L` + st.pts.map((qq) => toS(qq).join(' ')).join(' L'));
          update(false);
        };
        const up = () => {
          c.removeEventListener('pointermove', move);
          c.removeEventListener('pointerup', up);
          update(true);
        };
        c.addEventListener('pointermove', move);
        c.addEventListener('pointerup', up);
      });
      c.addEventListener('dblclick', () => {
        if (st.pts.length > MIN_PTS && i > 0) {
          st.pts.splice(i, 1);
          update(true);
        }
      });
      pad.appendChild(c);
    });
  }

  const partsPreview = () => { $('#parts').innerHTML = patternPreview(form, clay); };

  function update(full) {
    form = drawnForm(st.mode, st.pts, st.depth, st.seed);
    form.adj = { ...st.adj };
    view.setForm(form, { fit: !fitted });
    view.setLook('glazed');
    fitted = true;
    if (full) {
      const np = st.pts.length;
      $('#pt-count').textContent = np;
      $('#pt-less').disabled = np <= MIN_PTS;
      $('#pt-more').disabled = np >= MAX_PTS;
      drawPad();
      partsPreview();
    }
    const m = measures(form);
    $('#dname').textContent = formName(form);
    const flat = st.mode === 'flat';
    $('#v-h').textContent = `${r1(m.height)} cm`;
    $('#v-w').textContent = `${flat ? '' : 'Ø '}${r1(m.width)} cm`;
    $('#v-open').textContent = `${flat ? '' : 'Ø '}${r1(m.open)} cm`;
    $('#v-d').textContent = `${r1(m.depth ?? st.depth)} cm`;
    const fits = fitsSheet(form, 'kiln');
    $('#toobig').hidden = fits;
    $('#download').disabled = !fits;
    $view.querySelectorAll('.spec:not(.pts) .stepper button').forEach((b) => {
      const key = b.dataset.k;
      const up = b.dataset.d === '1';
      if (key === 'depth') {
        b.disabled = up ? st.depth >= 8 || !fitsSheet(drawnForm(st.mode, st.pts, st.depth + 0.5, st.seed), 'kiln') : st.depth <= 2;
        return;
      }
      const v = st.adj[key];
      b.disabled = up ? v >= ADJ_LIMITS[1] - 1e-6 || !canStep(form, key, Math.round((v + STEP) * 100) / 100) : v <= ADJ_LIMITS[0] + 1e-6;
    });
    const lv = difficulty(form);
    $('#diff').innerHTML = `${dots(lv)} <span class="muted">${LEVELS[lv]}</span>`;
    const g = clayGrams(form, clay);
    const n = pattern(form, clay).parts.length;
    $('#need').textContent = `about ${g >= 1000 ? (g / 1000).toFixed(1) + ' kg' : g + ' g'} of clay · ${n} paper pattern${n === 1 ? '' : 's'}`;
  }

  function setMode(m) {
    st.mode = m;
    if (m === 'flat') st.pts = st.pts.map(([x, y]) => [Math.min(x, 7), y]);
    $view.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.v === m));
    $('.depth-row').hidden = m !== 'flat';
    $('#dhint').textContent = m === 'flat' ? 'Draw half of the outline. It is mirrored on the dashed line, front and back.' : 'Draw half of the profile. It turns around the dashed line.';
    fitted = false;
    update(true);
  }
  $('#mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setMode(b.dataset.v);
  });
  $('.spec:not(.pts)').addEventListener('click', (e) => {
    const b = e.target.closest('.stepper button');
    if (!b || b.disabled) return;
    const key = b.dataset.k;
    if (key === 'depth') st.depth = Math.max(2, Math.min(8, st.depth + 0.5 * Number(b.dataset.d)));
    else st.adj[key] = Math.min(ADJ_LIMITS[1], Math.max(ADJ_LIMITS[0], Math.round((st.adj[key] + STEP * Number(b.dataset.d)) * 100) / 100));
    update(true);
  });
  // + point: in the middle of the longest line. − point: the one that changes the shape least.
  $('#pt-more').addEventListener('click', () => {
    if (st.pts.length >= MAX_PTS) return;
    let best = 0;
    let bestLen = -1;
    for (let i = 0; i < st.pts.length - 1; i++) {
      const [x1, y1] = st.pts[i];
      const [x2, y2] = st.pts[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (y2 - y1 >= 1.2 && len > bestLen) { bestLen = len; best = i; }
    }
    if (bestLen < 0) return;
    const [x1, y1] = st.pts[best];
    const [x2, y2] = st.pts[best + 1];
    st.pts.splice(best + 1, 0, [Math.round(((x1 + x2) / 2) * 10) / 10, Math.round(((y1 + y2) / 2) * 10) / 10]);
    update(true);
  });
  $('#pt-less').addEventListener('click', () => {
    if (st.pts.length <= MIN_PTS) return;
    let best = 1;
    let bestD = Infinity;
    for (let i = 1; i < st.pts.length - 1; i++) {
      const [ax, ay] = st.pts[i - 1];
      const [bx, by] = st.pts[i + 1];
      const [px, py] = st.pts[i];
      const d = Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / Math.hypot(bx - ax, by - ay);
      if (d < bestD) { bestD = d; best = i; }
    }
    st.pts.splice(best, 1);
    update(true);
  });
  $('#clay').addEventListener('click', (e) => {
    const c = e.target.closest('button');
    if (!c) return;
    clay = c.dataset.v;
    $view.querySelectorAll('#clay button').forEach((x) => x.classList.toggle('on', x === c));
    update(true);
  });
  $('#download').addEventListener('click', () => beginPiece(JSON.parse(JSON.stringify(form)), clay, view, $('#download')));
  setMode(st.mode);
}

function askSignIn() {
  const root = modal(`<h2>Sign in to begin</h2><p>Your pieces, photos and timings are kept in your account. You get an email when each wait is over.</p><div class="modal-actions"><button class="btn ghost" id="mcancel" type="button">Not now</button><button class="btn primary" id="mok" type="button">Sign in with Google</button></div>`);
  root.querySelector('#mcancel').addEventListener('click', closeModal);
  root.querySelector('#mok').addEventListener('click', () => store.signIn());
}

/* ---------- making: the slow part ---------- */

async function viewMaking(id, seq) {
  const p = mine.find((x) => x.id === id) || (await store.getPiece(id));
  if (stale(seq)) return;
  if (!p || !p.form) return go('#/');
  if (p.completedAt) return viewDone(id, seq);
  document.body.dataset.page = 'making';
  const stages = stagesOf(p);
  const name = formName(p.form);
  const lv = difficulty(p.form);
  const own = store.isMine(p);

  $view.innerHTML = `
  <section class="making">
    <div class="making-view">
      <div class="canvas" id="canvas"></div>
      <div class="badge" id="badge"></div>
    </div>
    <div class="making-panel">
      <p class="eyebrow">${esc(CLAYS[p.clay].label)} · cut from slabs</p>
      <h2>${esc(name)}</h2>
      <p class="diff-line">${dots(lv)} <span class="muted">${LEVELS[lv]}</span></p>

      <div class="stats">
        <div><span>Chosen in</span><strong>${esc(formatLong(p.chosenAt - p.genStartedAt))}</strong><em>out of ${p.formsSeen} pieces</em></div>
        <div><span id="making-label">Making for</span><strong id="making"></strong><em id="making-sub"></em></div>
      </div>

      <ol class="timeline" id="tl"></ol>
      <div class="stage-card" id="card"></div>

      <div class="making-foot">
        <button class="link-btn" id="again" type="button">Download the pattern again</button>
        ${p.completedAt || p.broken || !own ? '' : '<button class="link-btn" id="broke" type="button">It broke</button>'}
      </div>
    </div>
  </section>`;

  const view = new VesselView($view.querySelector('#canvas'));
  onLeave(() => view.dispose());
  view.setForm(p.form);
  const $ = (s) => $view.querySelector(s);

  $('#again').addEventListener('click', () => downloadPattern(p).catch(() => alert('Could not make the PDF. Check your internet connection.')));
  $('#broke')?.addEventListener('click', () =>
    confirmModal('Did it break?', 'It happens to every potter: pieces crack while drying or in the kiln. The piece will be kept as broken, and your account will unlock.', 'Yes, it broke', async () => {
      p.broken = true;
      p.brokenAt = Date.now();
      p.brokenStage = stages[p.stage]?.title;
      p.waitEndsAt = null;
      await save(p);
      go('#/');
    })
  );

  function renderTimeline() {
    $('#tl').innerHTML = stages
      .map((st, i) => {
        const done = p.completedAt || i < p.stage;
        const cur = !p.completedAt && i === p.stage;
        const log = p.log[st.id];
        const dur = done && log ? formatLong(log.end - log.start) : st.kind === 'wait' ? `${st.hours} h` : '';
        const thumb = log?.photo ? `<img class="tl-photo" src="${esc(log.photo)}" alt="">` : '';
        return `<li class="${done ? 'done' : ''} ${cur ? 'current' : ''}"><span class="dot"></span><span class="tl-title">${esc(st.title)}</span>${thumb}<span class="tl-time">${esc(dur)}</span></li>`;
      })
      .join('');
  }

  function renderCard() {
    renderTimeline();
    const $card = $('#card');
    if (!own) {
      $card.innerHTML = '<p class="muted">This piece is still being made.</p>';
      tick();
      return;
    }

    const st = stages[p.stage];
    view.setLook(st.look);
    const log = p.log[st.id] || {};
    let body = `<p class="eyebrow">Step ${p.stage + 1} of ${stages.length}</p><h3>${esc(st.title)}</h3><p>${esc(st.text)}</p>`;
    if (st.tip) body += `<p class="tip"><strong>Tip</strong>${esc(st.tip)}</p>`;
    if (st.kind === 'wait') {
      body += `<div class="countdown"><strong id="cd"></strong><div class="bar"><span id="bar"></span></div><p class="muted small" id="cd-note"></p></div>`;
      if (store.CLOUD) body += `<p class="muted small">You will get an email when this wait is over.</p>`;
    }
    if (st.kind === 'present') {
      body += `<div class="photos" id="photos">${p.photos.map((ph) => `<img src="${esc(ph)}" alt="">`).join('')}</div>
        <label class="photo-in"><input type="file" accept="image/*" multiple hidden><span>Add photos of your piece (optional)</span></label>
        <label class="name-in"><span>Made by</span><input type="text" id="maker" maxlength="60" value="${esc(p.maker || '')}"></label>
        <label class="name-in"><span>What did you think? (optional)</span><textarea id="notes" rows="3" maxlength="600">${esc(p.notes || '')}</textarea></label>
        <button class="btn primary block" id="finish" type="button">Finish</button>`;
    } else {
      body += `<label class="photo-in">${log.photo ? `<img src="${esc(log.photo)}" alt="">` : ''}<input type="file" accept="image/*" hidden><span>${log.photo ? 'Change the photo' : 'Add a photo of this step (optional)'}</span></label>
        ${log.photo ? `<label class="name-in"><span>A note about this photo (optional)</span><input type="text" id="pnote" maxlength="200" value="${esc(log.note || '')}"></label>` : ''}
        <button class="btn primary block" id="next" type="button">${st.kind === 'wait' ? 'Ready, next step' : 'Done, next step'}</button>`;
    }
    $card.innerHTML = body;

    $card.querySelector('.photo-in input')?.addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      $card.querySelector('.photo-in span').textContent = 'Uploading…';
      try {
        if (st.kind === 'present') {
          for (const f of files.slice(0, 6 - p.photos.length)) p.photos.push(await store.keepFile(p.id, await compressImage(f, 1200, 0.8)));
        } else {
          p.log[st.id] = { ...(p.log[st.id] || {}), photo: await store.keepFile(p.id, await compressImage(files[0], 900, 0.78), st.id) };
        }
      } catch (err) {
        console.error(err);
        toast('Could not upload the photo.');
      }
      await save(p);
      renderCard();
    });
    $card.querySelector('#next')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      const now = Date.now();
      p.log[st.id] = { ...(p.log[st.id] || {}), start: p.stageStartedAt, end: now };
      p.stage += 1;
      p.stageStartedAt = now;
      markWait(p);
      await save(p);
      renderCard();
    });
    $card.querySelector('#maker')?.addEventListener('input', (e) => {
      p.maker = e.target.value.trim();
      store.saveSettings({ ...store.loadSettings(), maker: p.maker });
    });
    let noteTimer = null;
    $card.querySelector('#pnote')?.addEventListener('input', (e) => {
      p.log[st.id] = { ...(p.log[st.id] || {}), note: e.target.value };
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => save(p), 700);
    });
    $card.querySelector('#notes')?.addEventListener('input', (e) => {
      p.notes = e.target.value;
    });
    $card.querySelector('#finish')?.addEventListener('click', async () => {
      const now = Date.now();
      p.log[st.id] = { start: p.stageStartedAt, end: now };
      p.completedAt = now;
      p.waitEndsAt = null;
      p.public = false;
      p.photoNotes = p.photoNotes || [];
      await save(p);
      go(`#/done/${p.id}`);
    });
    tick();
  }

  function tick() {
    const end = p.completedAt || p.brokenAt || Date.now();
    $('#making').textContent = formatDuration(end - p.chosenAt);
    $('#making-label').textContent = p.completedAt ? 'Made in' : 'Making for';
    $('#making-sub').textContent = p.completedAt ? 'finished' : p.broken ? 'broke' : 'and counting';
    if (p.completedAt) {
      $('#badge').textContent = 'Finished';
      return;
    }
    const st = stages[p.stage];
    if (st.kind === 'wait') {
      const total = st.hours * hourMs();
      const left = waitEnds(p) - Date.now();
      $('#badge').textContent = left > 0 ? `${st.title} · ${formatDuration(left)} left` : `${st.title} · ready`;
      const $cd = $view.querySelector('#cd');
      if ($cd) {
        $cd.textContent = left > 0 ? formatDuration(left) : 'Ready';
        $view.querySelector('#bar').style.width = `${Math.min(100, (100 * (total - Math.max(0, left))) / total)}%`;
        $view.querySelector('#cd-note').textContent = left > 0 ? "The clay needs this time. You can't skip it." : 'Check the piece. If it is ready, move on.';
      }
      const $next = $view.querySelector('#next');
      if ($next) $next.disabled = left > 0;
    } else {
      $('#badge').textContent = st.title;
    }
  }

  renderCard();
  const timer = setInterval(tick, 1000);
  onLeave(() => clearInterval(timer));
}

/* ---------- a finished piece: its receipt and its photos (the archive page of a piece) ---------- */

async function viewDone(id, seq) {
  const p = mine.find((x) => x.id === id) || (await store.getPiece(id));
  if (stale(seq)) return;
  if (!p || !p.form) return go('#/');
  if (!p.completedAt) return viewMaking(id, seq);
  document.body.dataset.page = 'done';
  const own = store.isMine(p);
  const stages = stagesOf(p).filter((st) => st.kind !== 'present');
  const g = clayGrams(p.form, p.clay);
  const chooseMs = Math.max(0, p.chosenAt - p.genStartedAt);
  const makeMs = p.completedAt - p.chosenAt;
  p.photoNotes = p.photoNotes || [];

  const row = (a, b) => `<div class="rc-row"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
  const receipt = `
    <div class="receipt">
      <div class="rc-head">${APP_NAME.toUpperCase()}<br><span>receipt</span></div>
      <hr>
      ${row('Piece', formName(p.form))}
      ${p.maker ? row('Made by', p.maker) : ''}
      ${row('Clay', `${g} g · ${p.clay === 'air' ? 'air-dry' : 'kiln'}`)}
      <hr>
      ${row('Chosen', fmtDate(p.chosenAt))}
      ${row('Finished', fmtDate(p.completedAt))}
      <hr>
      ${stages.map((st) => { const l = p.log[st.id]; return row(st.title, l && l.start && l.end ? formatLong(l.end - l.start) : '-'); }).join('')}
      <hr>
      ${row('Time to choose', formatLong(chooseMs))}
      ${row('Time to exist', formatLong(makeMs))}
      <hr>
      <div class="rc-foot">fast to choose<br>slow to exist</div>
    </div>`;

  $view.innerHTML = `
  <section class="detail done-top">
    <div class="detail-view"><div class="canvas" id="canvas"></div><p class="hint">Drag to turn</p></div>
    <div class="detail-panel">
      <a class="back-link" href="#/archive">← Archive</a>
      <p class="eyebrow">${esc(formName(p.form))}</p>
      <h1 class="piece-name">It exists.</h1>
      ${receipt}
      <button class="btn primary block" id="cert" type="button">Download receipt</button>
      <button class="btn block" id="again" type="button" style="margin-top:8px">Download the pattern again</button>
    </div>
  </section>
  <section class="done-photos">
    <p class="eyebrow">Photos</p>
    <div class="photo-grid" id="pgrid"></div>
  </section>`;
  const $ = (q) => $view.querySelector(q);
  const view = new VesselView($('#canvas'));
  onLeave(() => view.dispose());
  view.setForm(p.form);
  view.setLook('glazed');

  function renderPhotos() {
    const items = [
      ...stagesOf(p).filter((st) => p.log[st.id]?.photo).map((st) => ({ src: p.log[st.id].photo, note: p.log[st.id].note || '', set: (v) => (p.log[st.id].note = v) })),
      ...p.photos.map((src, i) => ({ src, note: p.photoNotes[i] || '', set: (v) => (p.photoNotes[i] = v) })),
    ];
    $('#pgrid').innerHTML =
      items
        .map(
          (it, i) => `<figure><img src="${esc(it.src)}" alt="">${
            own ? `<textarea data-i="${i}" rows="2" maxlength="200" placeholder="Write a note (optional)">${esc(it.note)}</textarea>` : it.note ? `<figcaption>${esc(it.note)}</figcaption>` : ''
          }</figure>`
        )
        .join('') + (own ? `<label class="photo-add"><input type="file" accept="image/*" multiple hidden><span>+ Add photos</span></label>` : '');
    if (!own) return;
    let timer = null;
    $view.querySelectorAll('#pgrid textarea').forEach((ta) =>
      ta.addEventListener('input', () => {
        items[Number(ta.dataset.i)].set(ta.value);
        clearTimeout(timer);
        timer = setTimeout(() => save(p), 700);
      })
    );
    $('#pgrid .photo-add input').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      $('#pgrid .photo-add span').textContent = 'Uploading…';
      try {
        for (const f of files.slice(0, 12)) {
          p.photos.push(await store.keepFile(p.id, await compressImage(f, 1200, 0.8)));
          p.photoNotes.push('');
        }
      } catch (err) {
        console.error(err);
        toast('Could not upload the photo.');
      }
      await save(p);
      renderPhotos();
    });
  }
  renderPhotos();

  $('#again').addEventListener('click', () => downloadPattern(p).catch(() => alert('Could not make the PDF. Check your internet connection.')));
  $('#cert').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Preparing…';
    try {
      await downloadCertificate(p);
    } catch (err) {
      console.error(err);
      alert('Could not make the PDF. Check your internet connection and try again.');
    }
    b.disabled = false;
    b.textContent = 'Download receipt';
  });
}

/* ---------- a piece someone shared (or one I uploaded) ---------- */

async function viewShared(id, seq) {
  const p = mine.find((x) => x.id === id) || (await store.getPiece(id));
  if (stale(seq)) return;
  if (!p) return go('#/');
  if (p.source !== 'upload' && p.form && store.isMine(p)) return viewDone(id, seq);
  document.body.dataset.page = 'shared';
  const own = store.isMine(p);
  const lv = p.form ? difficulty(p.form) : p.difficulty || 0;
  const photos = p.photos || [];

  $view.innerHTML = `
  <section class="detail">
    <div class="detail-view">${p.form ? '<div class="canvas" id="canvas"></div><p class="hint">Drag to turn</p>' : `<div class="shared-photo">${photos[0] ? `<img src="${esc(photos[0])}" alt="">` : ''}</div>`}</div>
    <div class="detail-panel">
      <a class="back-link" href="${own ? '#/archive' : '#/'}">← ${own ? 'Archive' : 'All pieces'}</a>
      <p class="eyebrow">${p.form ? `${esc(formName(p.form))} · made with ${APP_NAME}` : 'Made by hand'}</p>
      <h1 class="piece-name">${esc(p.title || 'Untitled')}</h1>
      <table class="spec">
        ${p.maker ? `<tr><th>Made by</th><td>${esc(p.maker)}</td></tr>` : ''}
        ${lv ? `<tr><th>Difficulty</th><td>${dots(lv)} <span class="muted">${LEVELS[lv]}</span></td></tr>` : ''}
        ${p.form ? `<tr><th>Size</th><td>${esc(sizeLine(p.form))}</td></tr>` : ''}
        ${p.completedAt && p.chosenAt ? `<tr><th>Made in</th><td>${esc(formatLong(p.completedAt - p.chosenAt))}</td></tr>` : ''}
      </table>
      ${p.notes ? `<p class="quote">“${esc(p.notes)}”</p>` : ''}
      <div class="photos">${photos.map((ph) => `<img src="${esc(ph)}" alt="">`).join('')}</div>
      ${p.form ? '<button class="btn primary large block" id="make" type="button">Make this one</button>' : ''}
      ${p.patternUrl ? `<a class="btn block" href="${esc(p.patternUrl)}" target="_blank" rel="noopener" style="margin-top:8px">Their pattern</a>` : ''}
      ${
        own
          ? `<button class="link-btn" id="delete" type="button">Delete</button>`
          : ''
      }
    </div>
  </section>`;

  if (p.form) {
    const view = new VesselView($view.querySelector('#canvas'));
    onLeave(() => view.dispose());
    view.setForm(p.form);
    view.setLook('glazed');
    $view.querySelector('#make').addEventListener('click', () => {
      if (!session) session = { forms: newForms(FIRST_BATCH), startedAt: Date.now() };
      session.forms.push(JSON.parse(JSON.stringify(p.form)));
      go(`#/piece/${session.forms.length - 1}`);
    });
  }
  $view.querySelector('#delete')?.addEventListener('click', () =>
    confirmModal('Delete this piece?', 'It will be removed from your collection and from the home page. This cannot be undone.', 'Delete', async () => {
      try {
        await store.deletePiece(p.id);
      } catch (e) {
        console.error(e);
        toast('Could not delete it.');
        return;
      }
      go('#/archive');
    })
  );
}

/* ---------- archive: what I made ---------- */

async function viewArchive(seq) {
  document.body.dataset.page = 'archive';
  if (needAccount('Archive', 'Your archive is the collection of the pieces you made. Sign in to see it.')) return;
  // broken pieces leave the archive
  const list = mine.filter((p) => !p.archived && !p.broken);
  const active = activePiece();
  $view.innerHTML = `
  <section class="shelf">
    <div class="shelf-intro">
      <p>Archive<br><span class="muted">${list.length} piece${list.length === 1 ? '' : 's'} made by you. Only you can see them.</span></p>
    </div>
    ${active ? `<a class="now-making" href="#/done/${active.id}"><strong>Now making:</strong> ${esc(formName(active.form))} · ${esc(stagesOf(active)[active.stage].title)} →</a>` : ''}
    <div class="shelf-grid" id="grid"></div>
  </section>`;
  if (stale(seq)) return;

  const grid = new GridView();
  onLeave(() => grid.dispose());
  const $grid = $view.querySelector('#grid');
  $grid.innerHTML =
    list
      .map((p, i) => {
        const photo = p.photos?.[0];
        const lv = p.form ? difficulty(p.form) : p.difficulty || 0;
        const status = p.source !== 'upload' && !p.completedAt ? 'in progress' : p.completedAt && p.chosenAt ? formatLong(p.completedAt - p.chosenAt) : '';
        const href = p.source === 'upload' ? `#/p/${p.id}` : `#/done/${p.id}`;
        const title = p.form ? formName(p.form) : p.title || 'Untitled';
        const cover = p.form ? '<div class="cell-3d"></div>' : `<div class="cell-photo"><img src="${esc(photo)}" alt="" loading="lazy"></div>`;
        return `<a class="cell" href="${href}" data-n="${i}">${cover}<div class="cell-info"><span>${esc(title)}${status ? `<br><em>${esc(status)}</em>` : ''}</span>${dots(lv)}</div></a>`;
      })
      .join('');
  list.forEach((p, i) => {
    const el = $grid.querySelector(`.cell[data-n="${i}"] .cell-3d`);
    if (el && p.form) grid.add(el, p.form, i);
  });
}

/* ---------- my account ---------- */

// Average of a list of durations, in a readable form.
function average(ms) {
  if (!ms.length) return '-';
  return formatLong(ms.reduce((a, b) => a + b, 0) / ms.length);
}

async function viewAccount(seq) {
  document.body.dataset.page = 'account';
  if (needAccount('My account', 'Sign in to keep your pieces, your photos and your timings, and to get an email when each wait is over.')) return;
  const pr = store.profile();
  const made = mine.filter((p) => p.source !== 'upload' && p.chosenAt && !p.archived);
  const finished = made.filter((p) => p.completedAt);
  const choose = made.map((p) => p.chosenAt - p.genStartedAt).filter((x) => x >= 0);
  const make = finished.map((p) => p.completedAt - p.chosenAt);
  const broken = made.filter((p) => p.broken).length;
  // pictures to choose from: the renders and photos of my pieces
  const pics = [];
  mine.forEach((p) => {
    if (p.photos?.[0]) pics.push(p.photos[0]);
    if (p.image && !p.image.startsWith('data:')) pics.push(p.image);
  });

  $view.innerHTML = `
  <section class="account">
    <div class="profile">
      <button class="avatar-big" id="avatar" type="button" title="Change picture">${avatarHtml(pr)}</button>
      <div class="profile-text">
        <input class="profile-name" id="name" type="text" maxlength="60" value="${esc(pr.name)}" placeholder="Your name">
        ${pr.email ? `<p class="muted small">${esc(pr.email)} · only you see this</p>` : ''}
      </div>
    </div>
    <div class="avatar-pick" id="pick" hidden>
      <p class="muted small">Choose one of your pieces as your picture.</p>
      <div class="pick-grid">${pics.length ? pics.map((u) => `<button type="button" data-u="${esc(u)}"><img src="${esc(u)}" alt=""></button>`).join('') : '<p class="muted small">Make or add a piece first.</p>'}</div>
    </div>

    <div class="stats big">
      <div><span>Average time to choose</span><strong>${esc(average(choose))}</strong><em>until the pattern was downloaded</em></div>
      <div><span>Average time to make</span><strong>${esc(average(make))}</strong><em>the clay, from pattern to finished</em></div>
    </div>
    <table class="spec">
      <tr><th>Pieces chosen</th><td>${made.length}</td></tr>
      <tr><th>Finished</th><td>${finished.length}</td></tr>
      <tr><th>Broken</th><td>${broken}</td></tr>
      <tr><th>Total making</th><td>${esc(make.length ? formatLong(make.reduce((a, b) => a + b, 0)) : '-')}</td></tr>
    </table>
    <div class="account-actions">
      <a class="btn" href="#/archive">Archive</a>
      ${store.CLOUD ? '<button class="link-btn" id="signout" type="button">Sign out</button>' : ''}
    </div>
  </section>`;
  if (stale(seq)) return;
  const $ = (q) => $view.querySelector(q);
  $('#avatar').addEventListener('click', () => ($('#pick').hidden = !$('#pick').hidden));
  $('#pick').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-u]');
    if (!b) return;
    try {
      await store.updateProfile({ avatar: b.dataset.u });
    } catch (err) {
      console.error(err);
      return toast('Could not save the picture.');
    }
    $('#avatar').innerHTML = avatarHtml(store.profile());
    $('#pick').hidden = true;
    updateTopbar();
  });
  let timer = null;
  $('#name').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        await store.updateProfile({ name: e.target.value.trim() });
        updateTopbar();
      } catch (err) {
        console.error(err);
      }
    }, 700);
  });
  $('#signout')?.addEventListener('click', async () => {
    await store.signOut();
    go('#/');
  });
}

/* ---------- PDFs: the pattern and the certificate ---------- */

function sizeLine(form) {
  const m = measures(form);
  if (KINDS[form.type].family === 'flat') return `${r1(m.height)} cm tall · ${r1(m.width)} cm wide · ${r1(m.depth)} cm deep`;
  return `${r1(m.height)} cm tall · Ø ${r1(m.width)} cm`;
}

async function downloadPattern(p) {
  const name = formName(p.form);
  const lv = difficulty(p.form);
  const { parts, info } = pattern(p.form, p.clay, name);
  const g = clayGrams(p.form, p.clay);
  const shrink = Math.round(CLAYS[p.clay].shrink * 100);
  return patternPDF({
    app: APP_NAME,
    name,
    image: await asDataUrl(p.image),
    level: { n: lv, label: LEVELS[lv] },
    rows: [
      ['Method', 'Slab building: every part is cut flat from the paper pattern, then joined.'],
      ['Finished size', sizeLine(p.form)],
      ['Pattern size', `${builtHeight(p.form, p.clay)} cm tall when you build it. Clay shrinks about ${shrink}% as it dries and fires, so the pattern and the wet piece are ${shrink}% bigger than the finished size. All measures written on the pattern are these bigger, wet-clay sizes.`],
      ['Clay', `${CLAYS[p.clay].label} · about ${g} g`],
      ['Pattern', `${parts.length} paper pieces to cut`],
    ],
    tools: ['Rolling pin', 'Two wooden strips about 7 mm thick', 'Craft knife or needle tool', 'Fork or scoring tool', 'Slip (clay and water)', 'Sponge', 'Wooden modelling tool', 'Plastic bag or sheet'],
    instructions: buildInstructions(p.form, p.clay, info, g),
    stages: stagesOf(p).filter((s) => s.id !== 'build' && s.kind !== 'present').map((s) => ({ title: s.title, wait: s.kind === 'wait' ? s.hours : 0, text: s.text })),
    parts,
    patternNote: `Wet-clay sizes: ${shrink}% bigger than the finished piece. Slabs 7 mm.`,
  });
}

const fmtDate = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');

async function downloadCertificate(p) {
  const name = formName(p.form);
  const lv = difficulty(p.form);
  const stages = [];
  for (const st of stagesOf(p)) {
    const log = p.log[st.id] || {};
    stages.push({ title: st.title, start: fmtDate(log.start), end: fmtDate(log.end), took: log.start && log.end ? formatLong(log.end - log.start) : '-', photo: await asDataUrl(log.photo), note: log.note || '' });
  }
  const photos = [];
  for (const ph of p.photos) photos.push(await asDataUrl(ph));
  const notes = (p.photoNotes || []).filter((_, i) => photos[i]);
  return certificatePDF({
    app: APP_NAME,
    name,
    maker: p.maker,
    image: await asDataUrl(p.image),
    photos: photos.filter(Boolean),
    photoNotes: notes,
    chosenIn: formatLong(p.chosenAt - p.genStartedAt),
    madeIn: formatLong(p.completedAt - p.chosenAt),
    level: { n: lv, label: LEVELS[lv] },
    rows: [
      ['Chosen', `${fmtDate(p.chosenAt)}, out of ${p.formsSeen} pieces`],
      ['Finished', fmtDate(p.completedAt)],
      ['Size', sizeLine(p.form)],
      ['Clay', CLAYS[p.clay].label],
      ...(p.notes ? [['Notes', p.notes]] : []),
    ],
    stages,
  });
}

/* ---------- modals ---------- */

function closeModal() {
  document.getElementById('modal-root').innerHTML = '';
  document.removeEventListener('keydown', onModalKey);
}
function onModalKey(e) {
  if (e.key === 'Escape') closeModal();
}
function modal(inner) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="backdrop"><div class="modal" role="dialog" aria-modal="true"><button class="modal-close" id="mclose" type="button" aria-label="Close">×</button>${inner}</div></div>`;
  root.querySelector('#mclose').addEventListener('click', closeModal);
  root.querySelector('#backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'backdrop') closeModal();
  });
  document.addEventListener('keydown', onModalKey);
  return root;
}
function confirmModal(title, text, okLabel, onOk) {
  const root = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="modal-actions"><button class="btn ghost" id="mcancel" type="button">Not yet</button><button class="btn primary" id="mok" type="button">${esc(okLabel)}</button></div>`);
  root.querySelector('#mcancel').addEventListener('click', closeModal);
  root.querySelector('#mok').addEventListener('click', () => {
    closeModal();
    onOk();
  });
}
function openAbout() {
  modal(`
    <h2>About ${APP_NAME}</h2>
    <p class="muted"><i>Feitio</i> (Portuguese): the shape of a thing, and the way it is made.</p>
    <p>Most things on a screen happen at once. Clay doesn't.</p>
    <p>${APP_NAME} is a website with a collection of ceramic pieces, or one you draw yourself. You choose one, adjust its size and download the paper patterns to build it from slabs of clay. Choosing takes a second; making it takes days.</p>
    <p>From that moment the site follows the clay. Each stage has its own time: it has to rest, dry slowly, go into the kiln twice. The waits are real and none of them can be skipped. One piece at a time. At the end you get a receipt with the time of every stage, and your piece stays in your archive, with your photos if you add them.</p>
    <p class="muted">Made in the Vibe Coding course at Elisava, written with the help of AI.</p>`);
}
document.getElementById('about-btn').addEventListener('click', openAbout);
document.getElementById('account-btn').addEventListener('click', () => go('#/me'));
document.getElementById('archive-btn').addEventListener('click', () => go('#/archive'));

/* ---------- hidden reset: click the logo 5 times quickly ---------- */

let logoClicks = [];
document.getElementById('brand').addEventListener('click', () => {
  const now = Date.now();
  logoClicks = [...logoClicks.filter((t) => now - t < 2500), now];
  if (logoClicks.length >= 5) {
    logoClicks = [];
    const p = activePiece();
    confirmModal('Reset', p ? `Forget ${formName(p.form)} and unlock?` : 'Nothing is being made right now.', p ? 'Reset' : 'OK', async () => {
      if (p) {
        p.archived = true;
        p.waitEndsAt = null;
        await save(p);
      }
      go('#/');
    });
  }
});

/* ---------- start ---------- */

if (FAST) document.body.classList.add('fast');
window.addEventListener('hashchange', route);
// Opening or refreshing the site always starts at the beginning.
if (location.hash && location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search);
ready = store.init().catch((e) => console.error('Accounts are not available:', e));
// show the pieces at once, without waiting for the account
route();
ready.then(async () => {
  updateTopbar();
  await refreshMine();
  // signed in with a piece being made, or on another page: show it now
  if (activePiece() || (location.hash && location.hash !== '#/')) route();
});
