// Main app: pages, navigation and flow.

import { Viewer } from './viewer.js';
import * as store from './store.js';
import * as ai from './ai.js';
import { normalizeObject, normalizeSteps, scaleObject, objectHeight, partDims, round1 } from './objects.js';
import { demoGenerate, demoEdit, demoInstructions, EXAMPLES } from './demo.js';

// Change the name of the app here.
const APP_NAME = 'Feitio';

const $view = document.getElementById('view');
document.title = APP_NAME;
document.getElementById('brand').textContent = APP_NAME;

/* ---------- small helpers ---------- */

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (hash) => (location.hash = hash);

function aiSettings() {
  const s = store.loadSettings();
  return s.apiKey ? s : null;
}

function compressImage(file, max = 1024, quality = 0.82) {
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

// Renders an object in a hidden viewer and gives back an image (for thumbnails and PDF).
function withOffscreenViewer(fn) {
  const div = document.createElement('div');
  div.className = 'offscreen';
  document.body.appendChild(div);
  const v = new Viewer(div, { interactive: false });
  try {
    return fn(v);
  } finally {
    v.dispose();
    div.remove();
  }
}

/* ---------- AI or demo ---------- */

async function makeObject(form) {
  const s = aiSettings();
  if (!s) {
    await sleep(1200);
    return demoGenerate(form);
  }
  const raw = await ai.generateObject(s, form);
  return { ...normalizeObject(raw), reply: String(raw.reply || 'Here is a first version.') };
}

async function changeObject(form, obj, message) {
  const s = aiSettings();
  if (!s) {
    await sleep(700);
    return demoEdit(obj, message);
  }
  const raw = await ai.editObject(s, form, obj, message);
  return { object: normalizeObject(raw), reply: String(raw.reply || 'Updated.') };
}

async function makeSteps(form, obj) {
  const s = aiSettings();
  if (!s) return demoInstructions(obj);
  const raw = await ai.generateSteps(s, form, obj);
  return normalizeSteps(raw, obj);
}

/* ---------- router ---------- */

function route() {
  leave();
  closeModal();
  const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
  document.body.dataset.page = page || 'home';
  window.scrollTo(0, 0);
  switch (page) {
    case 'gallery':
      return viewGallery();
    case 'new':
      return viewNew();
    case 'project':
      return viewBoard(id);
    case 'build':
      return viewBuild(id);
    case 'done':
      return viewDone(id);
    default:
      return viewHome();
  }
}

function notFound() {
  $view.innerHTML = `<section class="page narrow"><h1>Project not found</h1><p class="lead">It may have been made in another browser.</p><a class="btn primary" href="#/new">Start a new project</a></section>`;
}

/* ---------- home ---------- */

function viewHome() {
  $view.innerHTML = `
  <section class="home">
    <div class="hero">
      <p class="eyebrow">Design and build objects with what you have at home</p>
      <h1>Describe an object.<br>See it in 3D.<br>Build it by hand.</h1>
      <p class="lead">Tell ${APP_NAME} what you need and which materials you have: boxes, jars, fabric, string, wood scraps.
      It shapes the object with you in 3D, then turns it into clear, step-by-step instructions.
      Along the way, some steps stop and ask you to decide.</p>
      <a class="btn primary large" href="#/new">Let's start building</a>
    </div>
    <ol class="how">
      <li>
        <span class="how-n">01</span>
        <h3>Describe</h3>
        <p>What you want to make, the materials you have and the look you like. You can add a reference image.</p>
      </li>
      <li>
        <span class="how-n">02</span>
        <h3>Shape it together</h3>
        <p>See the object in 3D and adjust it by chatting. Every version is saved, so you can always go back.</p>
      </li>
      <li>
        <span class="how-n">03</span>
        <h3>Build it</h3>
        <p>Follow the steps, each with a 3D view of the parts involved. Some steps pause so you can make a choice.</p>
      </li>
    </ol>
    <p class="tools-note">Basic tools only: scissors, craft knife, ruler, glue, tape, needle and thread.</p>
  </section>`;
}

/* ---------- new project ---------- */

function viewNew() {
  let image = null;
  $view.innerHTML = `
  <section class="page narrow">
    <p class="eyebrow">New project</p>
    <h1>What do you want to make?</h1>
    <form class="form" id="new-form">
      <label>Project name
        <input name="name" required maxlength="60" placeholder="e.g. Bedside lamp">
      </label>
      <label>What do you want to make?
        <textarea name="what" required rows="3" placeholder="e.g. A small lamp for my bedside table, to read at night"></textarea>
      </label>
      <label>What materials do you have?
        <textarea name="materials" required rows="3" placeholder="e.g. A glass jar, toilet roll tubes, an old t-shirt, string, a shoebox"></textarea>
      </label>
      <label>What look do you like? <span class="optional">optional</span>
        <input name="look" placeholder="e.g. simple and soft, natural colours">
      </label>
      <div class="field">
        <span>Reference image <span class="optional">optional</span></span>
        <label class="upload" id="upload">
          <input type="file" accept="image/*" hidden>
          <span class="upload-text">Click to add an image</span>
        </label>
      </div>
      <div class="form-actions">
        <a class="btn ghost" href="#/">Cancel</a>
        <button class="btn primary" type="submit">Create project</button>
      </div>
    </form>
  </section>`;

  const upload = $view.querySelector('#upload');
  upload.querySelector('input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    image = await compressImage(file, 1024);
    upload.innerHTML = `<img src="${image}" alt="Reference image"><button type="button" class="btn ghost small upload-remove">Remove</button>`;
    upload.querySelector('.upload-remove').addEventListener('click', (ev) => {
      ev.preventDefault();
      image = null;
      viewNew();
    });
  });

  $view.querySelector('#new-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const project = {
      id: store.uid(),
      name: f.get('name').trim(),
      createdAt: Date.now(),
      form: { what: f.get('what').trim(), materials: f.get('materials').trim(), look: f.get('look').trim(), image },
      versions: [],
      current: -1,
      steps: null,
      stepsFor: null,
      decisions: {},
      scale: 1,
      photo: null,
      saved: false,
    };
    if (!store.upsertProject(project)) {
      alert('Could not save the project. Your browser storage may be full.');
      return;
    }
    go(`#/project/${project.id}`);
  });
}

/* ---------- project board (3D + chat + history) ---------- */

function viewBoard(id) {
  const p = store.getProject(id);
  if (!p) return notFound();
  let alive = true;
  onLeave(() => (alive = false));

  $view.innerHTML = `
  <section class="board">
    <div class="board-main">
      <div class="board-head">
        <div>
          <p class="eyebrow">Project</p>
          <h2>${esc(p.name)}</h2>
        </div>
        <div class="board-actions">
          <button class="btn ghost small" data-act="explode" type="button">Exploded view</button>
          <button class="btn ghost small" data-act="reset" type="button">Reset view</button>
          <button class="btn primary small" data-act="build" type="button" disabled>Ready to build</button>
        </div>
      </div>
      <div class="canvas-wrap">
        <div class="canvas" id="canvas"></div>
        <div class="canvas-status" id="status" hidden></div>
        <div class="canvas-info" id="info"></div>
      </div>
      <form class="chatbar" id="chat">
        <input id="msg" autocomplete="off" placeholder="Ask for a change, e.g. make it taller, use the jar as the base">
        <button class="btn primary small" type="submit">Send</button>
      </form>
      ${aiSettings() ? '' : `<p class="demo-note">Demo mode: simple templates and edits. Add an AI key in About to generate any object.</p>`}
    </div>
    <aside class="history">
      <h3>History</h3>
      <ol id="hist"></ol>
    </aside>
  </section>`;

  const viewer = new Viewer($view.querySelector('#canvas'));
  onLeave(() => viewer.dispose());

  const $status = $view.querySelector('#status');
  const $info = $view.querySelector('#info');
  const $hist = $view.querySelector('#hist');
  const $build = $view.querySelector('[data-act="build"]');
  const $explode = $view.querySelector('[data-act="explode"]');
  const $chat = $view.querySelector('#chat');
  const $msg = $view.querySelector('#msg');
  let busy = false;

  function status(html) {
    $status.hidden = !html;
    $status.innerHTML = html || '';
  }

  function renderHistory(pendingText) {
    $hist.innerHTML =
      p.versions
        .map(
          (v, i) => `
      <li class="hist-item ${i === p.current ? 'active' : ''}" data-i="${i}">
        <span class="hist-n">v${i + 1}</span>
        <p class="hist-prompt">${esc(v.prompt)}</p>
        <p class="hist-reply">${esc(v.reply)}</p>
      </li>`
        )
        .join('') +
      (pendingText ? `<li class="hist-item pending"><p class="hist-prompt">${esc(pendingText)}</p><p class="hist-reply">Thinking…</p></li>` : '');
    $hist.scrollTop = $hist.scrollHeight;
  }

  function show(i) {
    p.current = i;
    store.upsertProject(p);
    const obj = p.versions[i].object;
    viewer.setObject(obj);
    $info.textContent = `${obj.parts.length} parts · ${round1(objectHeight(obj))} cm tall`;
    $build.disabled = false;
    renderHistory();
  }

  $hist.addEventListener('click', (e) => {
    const li = e.target.closest('.hist-item[data-i]');
    if (li && !busy) show(Number(li.dataset.i));
  });

  async function first() {
    busy = true;
    status('<span class="spinner"></span> Shaping your object…');
    renderHistory('Initial brief');
    try {
      const obj = await makeObject(p.form);
      if (!alive) return;
      const { reply, ...object } = obj;
      p.versions.push({ prompt: `Initial brief: ${p.form.what}`, reply, object, at: Date.now() });
      status('');
      show(0);
    } catch (err) {
      if (!alive) return;
      renderHistory();
      status(`<p>${esc(err.message)}</p><button class="btn primary small" id="retry" type="button">Try again</button>`);
      $status.querySelector('#retry').addEventListener('click', first);
    } finally {
      busy = false;
    }
  }

  $chat.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $msg.value.trim();
    if (!text || busy || p.current < 0) return;
    busy = true;
    $msg.value = '';
    $msg.disabled = true;
    renderHistory(text);
    try {
      const { object, reply } = await changeObject(p.form, p.versions[p.current].object, text);
      if (!alive) return;
      p.versions.push({ prompt: text, reply, object, at: Date.now() });
      show(p.versions.length - 1);
    } catch (err) {
      if (!alive) return;
      renderHistory();
      status(`<p>${esc(err.message)}</p><button class="btn ghost small" id="ok" type="button">OK</button>`);
      $status.querySelector('#ok').addEventListener('click', () => status(''));
      $msg.value = text;
    } finally {
      busy = false;
      $msg.disabled = false;
      $msg.focus();
    }
  });

  $explode.addEventListener('click', () => {
    const on = viewer.explode === 0;
    viewer.setExplode(on ? 0.6 : 0);
    $explode.classList.toggle('on', on);
  });
  $view.querySelector('[data-act="reset"]').addEventListener('click', () => viewer.frame());
  $build.addEventListener('click', () => go(`#/build/${p.id}`));

  if (!p.versions.length) first();
  else show(p.current >= 0 ? p.current : p.versions.length - 1);
}

/* ---------- build: thinking + steps + decisions ---------- */

function buildObject(p) {
  const base = p.versions[p.current].object;
  return p.scale && p.scale !== 1 ? scaleObject(base, 1, p.scale, 1) : base;
}

async function viewBuild(id) {
  const p = store.getProject(id);
  if (!p) return notFound();
  if (p.current < 0) return go(`#/project/${id}`);
  let alive = true;
  onLeave(() => (alive = false));

  if (!p.steps || p.stepsFor !== p.current) {
    const phrases = [
      'Reading your materials…',
      'Splitting the object into parts…',
      'Working out the order…',
      'Finding the choices that are yours to make…',
      'Preparing each step…',
    ];
    $view.innerHTML = `
    <section class="thinking">
      <span class="spinner large"></span>
      <p id="phrase">${phrases[0]}</p>
    </section>`;
    let k = 0;
    const timer = setInterval(() => {
      k = (k + 1) % phrases.length;
      const el = document.getElementById('phrase');
      if (el) el.textContent = phrases[k];
    }, 1100);
    onLeave(() => clearInterval(timer));

    try {
      const [steps] = await Promise.all([makeSteps(p.form, p.versions[p.current].object), sleep(3000)]);
      clearInterval(timer);
      if (!alive) return;
      p.steps = steps;
      p.stepsFor = p.current;
      p.decisions = {};
      p.scale = 1;
      store.upsertProject(p);
    } catch (err) {
      clearInterval(timer);
      if (!alive) return;
      $view.innerHTML = `
      <section class="page narrow">
        <h1>Something went wrong</h1>
        <p class="lead">${esc(err.message)}</p>
        <div class="form-actions">
          <a class="btn ghost" href="#/project/${p.id}">Back to the model</a>
          <button class="btn primary" id="retry" type="button">Try again</button>
        </div>
      </section>`;
      $view.querySelector('#retry').addEventListener('click', () => viewBuild(id));
      return;
    }
  }
  renderSteps(p);
}

function renderSteps(p) {
  let alive = true;
  onLeave(() => (alive = false));
  const steps = p.steps;
  const total = steps.length;
  const realSteps = steps.filter((s) => s.type === 'step').length;
  let index = 0;

  $view.innerHTML = `
  <section class="steps">
    <div class="steps-view">
      <div class="canvas" id="canvas"></div>
    </div>
    <div class="steps-panel">
      <a class="back-link" href="#/project/${p.id}">← Back to the model</a>
      <p class="eyebrow" id="count"></p>
      <h2 id="title"></h2>
      <p class="step-text" id="text"></p>
      <ul class="partlist" id="partlist"></ul>
      <div class="steps-nav">
        <button class="btn ghost" id="prev" type="button">Back</button>
        <button class="btn primary" id="next" type="button">Next</button>
      </div>
      <ol class="step-dots" id="dots"></ol>
    </div>
  </section>
  <div class="decision" id="decision" hidden></div>`;

  const viewer = new Viewer($view.querySelector('#canvas'));
  onLeave(() => viewer.dispose());
  viewer.setObject(buildObject(p));

  const $ = (sel) => $view.querySelector(sel);
  const $decision = $('#decision');
  let dViewer = null;
  const closeDecisionViewer = () => {
    dViewer?.dispose();
    dViewer = null;
  };
  onLeave(closeDecisionViewer);

  function dots() {
    $('#dots').innerHTML = steps
      .map((s, i) => `<li class="${i === index ? 'current' : ''} ${s.type === 'decision' ? 'decision-dot' : ''} ${i < index ? 'past' : ''}" data-i="${i}"></li>`)
      .join('');
  }
  $('#dots').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) showStep(Number(li.dataset.i));
  });

  function stepNumber(i) {
    return steps.slice(0, i + 1).filter((s) => s.type === 'step').length;
  }

  function showStep(i) {
    if (!alive) return;
    index = Math.max(0, Math.min(total - 1, i));
    const s = steps[index];
    dots();
    if (s.type === 'decision') return showDecision(s);

    $decision.hidden = true;
    document.body.classList.remove('no-scroll');
    closeDecisionViewer();

    const obj = buildObject(p);
    viewer.setObject(obj, { fit: false });
    viewer.setHighlight(s.parts.length && s.parts.length < obj.parts.length ? s.parts : null);
    $('#count').textContent = `Step ${stepNumber(index)} of ${realSteps}`;
    $('#title').textContent = s.title;
    $('#text').textContent = s.text;
    const parts = obj.parts.filter((pt) => s.parts.includes(pt.id));
    $('#partlist').innerHTML = parts
      .map((pt) => `<li><strong>${esc(pt.name)}</strong><span>${esc(pt.material)}</span><span class="dims">${esc(partDims(pt))}</span></li>`)
      .join('');
    $('#prev').disabled = index === 0;
    $('#next').textContent = index === total - 1 ? 'Finish' : 'Next';
  }

  function showDecision(s) {
    const i = index;
    const saved = p.decisions[i];
    const base = p.versions[p.current].object;
    const baseH = objectHeight(base);
    document.body.classList.add('no-scroll');
    $decision.hidden = false;
    $decision.innerHTML = `
      <div class="decision-inner ${s.kind === 'slider' ? 'with-canvas' : ''}">
        <div class="decision-text">
          <p class="eyebrow">Your call</p>
          <h2>${esc(s.title)}</h2>
          <p class="decision-q">${esc(s.question)}</p>
          ${
            s.kind === 'slider'
              ? `<div class="decision-slider">
                   <input type="range" id="range" min="${s.param.min}" max="${s.param.max}" step="0.01" value="${p.scale || 1}">
                   <output id="out"></output>
                 </div>`
              : `<textarea id="answer" rows="4" placeholder="Write your decision…">${esc(saved?.answer || '')}</textarea>`
          }
          <div class="decision-nav">
            <button class="btn outline-light" id="d-back" type="button">Back</button>
            <button class="btn light" id="d-next" type="button" ${saved ? '' : 'disabled'}>Continue</button>
          </div>
        </div>
        ${s.kind === 'slider' ? '<div class="decision-canvas" id="dcanvas"></div>' : ''}
      </div>`;

    const $next = $decision.querySelector('#d-next');
    $decision.querySelector('#d-back').addEventListener('click', () => showStep(i - 1));

    let answer = saved?.answer || '';
    if (s.kind === 'slider') {
      closeDecisionViewer();
      dViewer = new Viewer($decision.querySelector('#dcanvas'));
      dViewer.setObject(buildObject(p));
      const $range = $decision.querySelector('#range');
      const $out = $decision.querySelector('#out');
      const update = (refit) => {
        const f = Number($range.value);
        $out.textContent = `${Math.round(baseH * f)} cm tall`;
        answer = $out.textContent;
        dViewer.setObject(scaleObject(base, 1, f, 1), { fit: refit });
      };
      update(true);
      $range.addEventListener('input', () => {
        update(false);
        $next.disabled = false;
      });
      $next.addEventListener('click', () => {
        p.scale = Number($range.value);
        p.decisions[i] = { title: s.title, question: s.question, answer };
        store.upsertProject(p);
        showStep(i + 1);
      });
    } else {
      const $answer = $decision.querySelector('#answer');
      $answer.addEventListener('input', () => {
        $next.disabled = !$answer.value.trim();
      });
      $next.addEventListener('click', () => {
        p.decisions[i] = { title: s.title, question: s.question, answer: $answer.value.trim() };
        store.upsertProject(p);
        showStep(i + 1);
      });
      setTimeout(() => $answer.focus(), 50);
    }
    $('#count').textContent = '';
  }

  $('#prev').addEventListener('click', () => showStep(index - 1));
  $('#next').addEventListener('click', () => {
    if (index === total - 1) go(`#/done/${p.id}`);
    else showStep(index + 1);
  });
  onLeave(() => document.body.classList.remove('no-scroll'));

  showStep(0);
  viewer.frame();
}

/* ---------- done ---------- */

function viewDone(id) {
  const p = store.getProject(id);
  if (!p) return notFound();
  if (p.current < 0) return go(`#/project/${id}`);
  const obj = buildObject(p);
  const materials = [...new Set(obj.parts.map((pt) => pt.material).filter(Boolean))];
  const decisions = Object.entries(p.decisions || {}).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
  const realSteps = (p.steps || []).filter((s) => s.type === 'step').length;

  $view.innerHTML = `
  <section class="page done">
    <p class="eyebrow">Ready</p>
    <h1>${esc(p.name)}</h1>
    <p class="lead">${esc(obj.summary)}</p>

    <div class="compare">
      <figure>
        <div class="canvas" id="canvas"></div>
        <figcaption>Generated model</figcaption>
      </figure>
      <figure>
        <label class="photo-slot" id="photo">
          <input type="file" accept="image/*" hidden>
          ${p.photo ? `<img src="${p.photo}" alt="Photo of the built object">` : '<span>Add a photo of the object you built</span>'}
        </label>
        <figcaption>Built object</figcaption>
      </figure>
    </div>

    <div class="summary-cols">
      <div>
        <h3>Generated</h3>
        <ul class="plain">
          <li>${obj.parts.length} parts, ${realSteps} steps</li>
          <li>${round1(objectHeight(obj))} cm tall</li>
          ${materials.map((m) => `<li>${esc(m)}</li>`).join('')}
        </ul>
      </div>
      <div>
        <h3>Your choices</h3>
        ${
          decisions.length
            ? `<ul class="plain choices">${decisions.map((d) => `<li><strong>${esc(d.title)}</strong>${esc(d.answer)}</li>`).join('')}</ul>`
            : '<p class="muted">No choices recorded yet.</p>'
        }
      </div>
    </div>

    <div class="form-actions">
      <a class="btn ghost" href="#/project/${p.id}">Back to the model</a>
      <a class="btn ghost" href="#/build/${p.id}">Back to the steps</a>
      <button class="btn ghost" id="pdf" type="button">Export PDF</button>
      <button class="btn primary" id="save" type="button">${p.saved ? 'Saved to gallery ✓' : 'Save to gallery'}</button>
    </div>
  </section>`;

  const viewer = new Viewer($view.querySelector('#canvas'));
  onLeave(() => viewer.dispose());
  viewer.setObject(obj);

  const $photo = $view.querySelector('#photo');
  $photo.querySelector('input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    p.photo = await compressImage(file, 900, 0.8);
    if (!store.upsertProject(p)) {
      alert('Could not save the photo. Your browser storage may be full.');
      return;
    }
    viewDone(id);
  });

  $view.querySelector('#save').addEventListener('click', (e) => {
    p.saved = true;
    if (store.upsertProject(p)) e.target.textContent = 'Saved to gallery ✓';
    else alert('Could not save. Your browser storage may be full.');
  });

  $view.querySelector('#pdf').addEventListener('click', () => exportPdf(p));
}

/* ---------- PDF (print) ---------- */

function exportPdf(p) {
  const obj = buildObject(p);
  const steps = p.steps || [];
  const images = withOffscreenViewer((v) => {
    v.setObject(obj);
    const out = { cover: v.snapshot(1000, 700) };
    steps.forEach((s, i) => {
      if (s.type !== 'step') return;
      v.setHighlight(s.parts.length && s.parts.length < obj.parts.length ? s.parts : null);
      out[i] = v.snapshot(900, 620);
    });
    return out;
  });

  let n = 0;
  const body = steps
    .map((s, i) => {
      if (s.type === 'decision') {
        const d = p.decisions?.[i];
        return `<div class="p-decision"><p class="p-label">Your call · ${esc(s.title)}</p><p>${esc(s.question)}</p>${
          d ? `<p class="p-answer">${esc(d.answer)}</p>` : '<p class="p-blank"></p>'
        }</div>`;
      }
      n += 1;
      const parts = obj.parts.filter((pt) => s.parts.includes(pt.id));
      return `<div class="p-step"><img src="${images[i]}" alt=""><div><p class="p-label">Step ${n}</p><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p><ul>${parts
        .map((pt) => `<li>${esc(pt.name)}: ${esc(pt.material)}, ${esc(partDims(pt))}</li>`)
        .join('')}</ul></div></div>`;
    })
    .join('');

  const root = document.getElementById('print-root');
  root.innerHTML = `
    <div class="p-cover">
      <p class="p-label">${APP_NAME}</p>
      <h1>${esc(p.name)}</h1>
      <p>${esc(obj.summary)}</p>
      <img src="${images.cover}" alt="">
      <h3>Materials</h3>
      <ul>${obj.parts.map((pt) => `<li>${esc(pt.name)}: ${esc(pt.material)}, ${esc(partDims(pt))}</li>`).join('')}</ul>
    </div>
    ${body}`;
  const done = () => {
    root.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 100);
}

/* ---------- gallery ---------- */

function viewGallery() {
  const saved = store.loadProjects().filter((p) => p.saved && p.current >= 0);
  $view.innerHTML = `
  <section class="page">
    <h1>Gallery</h1>
    <p class="lead">Objects made with ${APP_NAME}. Open one of your saved projects, or start from an example.</p>
    ${saved.length ? '<h3 class="section-title">Your objects</h3><div class="cards" id="saved"></div>' : ''}
    <h3 class="section-title">Examples</h3>
    <div class="cards" id="examples"></div>
  </section>`;

  const thumbs = withOffscreenViewer((v) => {
    const shot = (o) => {
      v.setObject(o);
      return v.snapshot(600, 450);
    };
    return {
      saved: saved.map((p) => (p.photo ? null : shot(buildObject(p)))),
      examples: EXAMPLES.map((e) => shot(e.object)),
    };
  });

  const card = (img, title, text, attrs) =>
    `<button class="card" type="button" ${attrs}><img src="${img}" alt=""><div><h4>${esc(title)}</h4><p>${esc(text)}</p></div></button>`;

  if (saved.length) {
    const $saved = $view.querySelector('#saved');
    $saved.innerHTML = saved
      .map((p, i) => card(p.photo || thumbs.saved[i], p.name, p.versions[p.current].object.summary, `data-id="${p.id}"`))
      .join('');
    $saved.addEventListener('click', (e) => {
      const c = e.target.closest('.card');
      if (c) go(`#/done/${c.dataset.id}`);
    });
  }

  const $ex = $view.querySelector('#examples');
  $ex.innerHTML = EXAMPLES.map((e, i) => card(thumbs.examples[i], e.object.name, e.form.what, `data-i="${i}"`)).join('');
  $ex.addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (!c) return;
    const ex = EXAMPLES[Number(c.dataset.i)];
    const { reply, ...object } = ex.object;
    const project = {
      id: store.uid(),
      name: object.name,
      createdAt: Date.now(),
      form: { ...ex.form, image: null },
      versions: [{ prompt: `Example: ${ex.form.what}`, reply: 'Example loaded. Ask for changes, or press Ready to build.', object, at: Date.now() }],
      current: 0,
      steps: null,
      stepsFor: null,
      decisions: {},
      scale: 1,
      photo: null,
      saved: false,
    };
    store.upsertProject(project);
    go(`#/project/${project.id}`);
  });
}

/* ---------- about + settings ---------- */

function closeModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = '';
  document.removeEventListener('keydown', onModalKey);
}

function onModalKey(e) {
  if (e.key === 'Escape') closeModal();
}

function openAbout() {
  const s = store.loadSettings();
  const root = document.getElementById('modal-root');
  root.innerHTML = `
  <div class="modal-backdrop" id="backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-label="About">
      <button class="modal-close" id="close" type="button" aria-label="Close">×</button>
      <h2>About ${APP_NAME}</h2>
      <p>${APP_NAME} helps anyone design and build simple objects with materials they already have at home, using only basic tools.</p>
      <p>Describe what you need, list your materials and the look you like. ${APP_NAME} shapes the object with you in 3D, then turns it into step-by-step instructions. Some steps pause so you can make the choices that depend on you.</p>
      <p class="muted">A product design and vibe coding project.</p>

      <details class="settings" ${s.apiKey ? '' : 'open'}>
        <summary>AI settings</summary>
        <p class="muted">Without a key, ${APP_NAME} runs in demo mode with simple templates.
        Add an Anthropic API key to generate any object. The key is saved only in this browser. Never put it in your code on GitHub.</p>
        <label>API key<input type="password" id="key" value="${esc(s.apiKey || '')}" placeholder="sk-ant-…" autocomplete="off"></label>
        <label>Model<input id="model" value="${esc(s.model || ai.DEFAULT_MODEL)}"></label>
        <div class="row">
          <button class="btn primary small" id="save" type="button">Save</button>
          <button class="btn ghost small" id="clear" type="button">Remove key</button>
          <span class="muted" id="saved-msg"></span>
        </div>
      </details>
    </div>
  </div>`;

  root.querySelector('#close').addEventListener('click', closeModal);
  root.querySelector('#backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'backdrop') closeModal();
  });
  root.querySelector('#save').addEventListener('click', () => {
    store.saveSettings({ apiKey: root.querySelector('#key').value.trim(), model: root.querySelector('#model').value.trim() });
    root.querySelector('#saved-msg').textContent = 'Saved. Reload the page to apply.';
  });
  root.querySelector('#clear').addEventListener('click', () => {
    store.saveSettings({});
    root.querySelector('#key').value = '';
    root.querySelector('#saved-msg').textContent = 'Key removed. Demo mode is on.';
  });
  document.addEventListener('keydown', onModalKey);
}

document.getElementById('about-btn').addEventListener('click', openAbout);

/* ---------- start ---------- */

window.addEventListener('hashchange', route);
route();
