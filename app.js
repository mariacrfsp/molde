// Molde: fast to choose, slow to exist.

import * as store from './store.js';
import { KINDS, CLAYS, ADJ_LIMITS, makeForm, newSeed, randomKind, formName, measures, difficulty, pattern, clayGrams, builtHeight } from './vessel.js';
import { VesselView, GridView } from './vessel3d.js';
import { stagesFor, FAST, hourMs, formatDuration, formatLong } from './timeline.js';

const APP_NAME = 'Molde';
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
  return `<span class="dots" title="${LEVELS[n]}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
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

/* ---------- the piece being made (one at a time) ---------- */

function activePiece() {
  return store.loadProjects().find((p) => !p.completedAt && !p.broken && !p.archived) || null;
}

function stagesOf(p) {
  return stagesFor(p.form, p.clay);
}

function waitEnds(p) {
  const st = stagesOf(p)[p.stage];
  return st.kind === 'wait' ? p.stageStartedAt + st.hours * hourMs() : null;
}

/* ---------- router ---------- */

let session = null; // the forms shown on the home page: { forms, startedAt }

function route() {
  leave();
  closeModal();
  window.scrollTo(0, 0);
  document.body.classList.remove('no-scroll');
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');

  // While a piece is being made, the site only shows that piece.
  const active = activePiece();
  if (active && page !== 'done') return viewMaking(active.id);

  switch (page) {
    case 'piece':
      return viewPiece(Number(arg));
    case 'done':
      return viewMaking(arg);
    default:
      return viewHome();
  }
}

/* ---------- home: dozens of pieces, all turning ---------- */

function newForms(n) {
  return Array.from({ length: n }, () => makeForm(randomKind(), newSeed()));
}

function viewHome() {
  if (!session) session = { forms: newForms(FIRST_BATCH), startedAt: Date.now() };
  document.body.dataset.page = 'home';
  $view.innerHTML = `
  <section class="shelf">
    <div class="shelf-intro">
      <p>Choose a piece. It takes a second.<br><span class="muted">Making it will take days.</span></p>
    </div>
    <div class="shelf-grid" id="grid"></div>
    <div class="sentinel" id="sentinel"></div>
  </section>`;

  const grid = new GridView();
  onLeave(() => grid.dispose());
  const $grid = $view.querySelector('#grid');

  function addCells(forms, offset) {
    const html = forms
      .map((f, i) => {
        const k = offset + i;
        return `<a class="cell" href="#/piece/${k}" data-k="${k}"><div class="cell-3d"></div><div class="cell-info"><span>${esc(formName(f))}</span>${dots(difficulty(f))}</div></a>`;
      })
      .join('');
    $grid.insertAdjacentHTML('beforeend', html);
    forms.forEach((f, i) => {
      const el = $grid.querySelector(`.cell[data-k="${offset + i}"] .cell-3d`);
      grid.add(el, f, offset + i);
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
}

/* ---------- a piece: render + small table ---------- */

function viewPiece(k) {
  const base = session?.forms?.[k];
  if (!base) return go('#/');
  document.body.dataset.page = 'piece';
  const form = JSON.parse(JSON.stringify(base));
  let clay = 'kiln';
  const STEP = 0.05;
  const LIM = ADJ_LIMITS;
  const flat = KINDS[form.type].family === 'flat';

  $view.innerHTML = `
  <section class="detail">
    <div class="detail-view"><div class="canvas" id="canvas"></div><p class="hint">Drag to turn</p></div>
    <div class="detail-panel">
      <a class="back-link" href="#/">← All pieces</a>
      <p class="eyebrow">${esc(KINDS[form.type].label)} · cut from slabs</p>
      <h1 class="piece-name">${esc(formName(form))}</h1>

      <table class="spec">
        <tr><th>Difficulty</th><td colspan="2" id="diff"></td></tr>
        <tr><th>Height</th><td id="v-h"></td><td>${stepper('h')}</td></tr>
        <tr><th>Width</th><td id="v-w"></td><td>${stepper('w')}</td></tr>
        <tr><th>Opening</th><td id="v-open"></td><td>${stepper('open')}</td></tr>
        ${form.hole ? `<tr><th>Hole</th><td id="v-hole"></td><td>${stepper('hole')}</td></tr>` : ''}
        ${flat ? `<tr><th>Depth</th><td colspan="2">${r1(form.D)} cm</td></tr>` : ''}
        <tr><th>Clay</th><td colspan="2">
          <div class="seg" id="clay">
            <button type="button" data-v="kiln" class="on">Kiln</button>
            <button type="button" data-v="air">Air-dry</button>
          </div></td></tr>
        <tr><th>You need</th><td colspan="2" id="need"></td></tr>
      </table>

      <button class="btn primary large block" id="download" type="button">Download pattern</button>
      <p class="muted small center">Once you download it, the making begins. One piece at a time.</p>
    </div>
  </section>`;

  function stepper(key) {
    return `<span class="stepper"><button type="button" data-k="${key}" data-d="-1" aria-label="Less">−</button><button type="button" data-k="${key}" data-d="1" aria-label="More">+</button></span>`;
  }

  const view = new VesselView($view.querySelector('#canvas'), { autoRotate: true });
  onLeave(() => view.dispose());
  view.setForm(form);
  view.setLook('glazed');

  function refresh(refit = false) {
    view.setForm(form, { fit: refit });
    const m = measures(form);
    const d = flat ? '' : 'Ø ';
    $view.querySelector('#v-h').textContent = `${r1(m.height)} cm`;
    $view.querySelector('#v-w').textContent = `${d}${r1(m.width)} cm`;
    $view.querySelector('#v-open').textContent = `${d}${r1(m.open)} cm`;
    if (m.hole) $view.querySelector('#v-hole').textContent = `Ø ${r1(m.hole)} cm`;
    const lv = difficulty(form);
    $view.querySelector('#diff').innerHTML = `${dots(lv)} <span class="muted">${LEVELS[lv]}</span>`;
    const g = clayGrams(form, clay);
    const n = pattern(form, clay).blocks.length;
    $view.querySelector('#need').textContent = `about ${g >= 1000 ? (g / 1000).toFixed(1) + ' kg' : g + ' g'} of clay · ${n} paper pattern${n === 1 ? '' : 's'}`;
    $view.querySelectorAll('.stepper button').forEach((b) => {
      const v = form.adj[b.dataset.k] ?? 1;
      b.disabled = b.dataset.d === '1' ? v >= LIM[1] - 1e-6 : v <= LIM[0] + 1e-6;
    });
  }
  refresh(true);

  $view.querySelector('.spec').addEventListener('click', (e) => {
    const b = e.target.closest('.stepper button');
    if (b) {
      const k2 = b.dataset.k;
      form.adj[k2] = Math.min(LIM[1], Math.max(LIM[0], Math.round(((form.adj[k2] ?? 1) + STEP * Number(b.dataset.d)) * 100) / 100));
      refresh(false);
    }
    const c = e.target.closest('#clay button');
    if (c) {
      clay = c.dataset.v;
      $view.querySelectorAll('#clay button').forEach((x) => x.classList.toggle('on', x === c));
      refresh(false);
    }
  });

  $view.querySelector('#download').addEventListener('click', () => {
    confirmModal(
      'Begin this piece?',
      `When you download the pattern, ${APP_NAME} starts making it with you, step by step, at the speed of clay. The site stays locked on this piece until it exists.`,
      'Download and begin',
      () => {
        const now = Date.now();
        const p = {
          id: store.uid(),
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
          completedAt: null,
          broken: false,
          image: view.snapshot(1000, 800),
        };
        if (!store.upsertProject(p)) {
          alert('Could not save. Your browser storage may be full.');
          return;
        }
        session = null;
        printPattern(p, () => go('#/'));
      }
    );
  });
}

/* ---------- making: the slow part ---------- */

function viewMaking(id) {
  const p = store.getProject(id);
  if (!p) return go('#/');
  document.body.dataset.page = 'making';
  const stages = stagesOf(p);
  const name = formName(p.form);
  const lv = difficulty(p.form);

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
        ${p.completedAt || p.broken ? '' : '<button class="link-btn" id="broke" type="button">It broke</button>'}
      </div>
    </div>
  </section>`;

  const view = new VesselView($view.querySelector('#canvas'));
  onLeave(() => view.dispose());
  view.setForm(p.form);
  const $ = (s) => $view.querySelector(s);

  $('#again').addEventListener('click', () => printPattern(p));
  $('#broke')?.addEventListener('click', () =>
    confirmModal('Did it break?', 'It happens to every potter: pieces crack while drying or in the kiln. The piece will be kept as broken, and the site will unlock.', 'Yes, it broke', () => {
      p.broken = true;
      p.brokenAt = Date.now();
      p.brokenStage = stages[p.stage]?.title;
      store.upsertProject(p);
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
        return `<li class="${done ? 'done' : ''} ${cur ? 'current' : ''}"><span class="dot"></span><span class="tl-title">${esc(st.title)}</span><span class="tl-time">${esc(dur)}</span></li>`;
      })
      .join('');
  }

  function renderCard() {
    renderTimeline();
    const $card = $('#card');
    if (p.completedAt) {
      view.setLook('glazed');
      $card.innerHTML = `
        <p class="eyebrow">Finished</p>
        <h3>It exists.</h3>
        <p class="big-line">Chosen in ${esc(formatLong(p.chosenAt - p.genStartedAt))}.<br>Made in ${esc(formatLong(p.completedAt - p.chosenAt))}.</p>
        <div class="photos">${p.photos.map((ph) => `<img src="${ph}" alt="">`).join('')}</div>
        <a class="btn primary block" href="#/">Choose another piece</a>`;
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
    }
    if (st.kind === 'present') {
      body += `<div class="photos" id="photos">${p.photos.map((ph) => `<img src="${ph}" alt="">`).join('')}</div>
        <label class="photo-in"><input type="file" accept="image/*" multiple hidden><span>Add photos of your piece</span></label>
        <button class="btn primary block" id="finish" type="button" ${p.photos.length ? '' : 'disabled'}>Finish</button>`;
    } else {
      body += `<label class="photo-in">${log.photo ? `<img src="${log.photo}" alt="">` : ''}<input type="file" accept="image/*" hidden><span>Add a photo of this step (optional)</span></label>
        <button class="btn primary block" id="next" type="button">${st.kind === 'wait' ? 'Ready, next step' : 'Done, next step'}</button>`;
    }
    $card.innerHTML = body;

    $card.querySelector('.photo-in input')?.addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      if (st.kind === 'present') {
        for (const f of files.slice(0, 6 - p.photos.length)) p.photos.push(await compressImage(f, 900, 0.78));
      } else {
        p.log[st.id] = { ...(p.log[st.id] || {}), photo: await compressImage(files[0], 700, 0.75) };
      }
      if (!store.upsertProject(p)) alert('Could not save the photo. Your browser storage may be full.');
      renderCard();
    });
    $card.querySelector('#next')?.addEventListener('click', () => {
      const now = Date.now();
      p.log[st.id] = { ...(p.log[st.id] || {}), start: p.stageStartedAt, end: now };
      p.stage += 1;
      p.stageStartedAt = now;
      store.upsertProject(p);
      renderCard();
    });
    $card.querySelector('#finish')?.addEventListener('click', () => {
      const now = Date.now();
      p.log[st.id] = { start: p.stageStartedAt, end: now };
      p.completedAt = now;
      store.upsertProject(p);
      go(`#/done/${p.id}`);
    });
    tick();
  }

  function tick() {
    const end = p.completedAt || p.brokenAt || Date.now();
    $('#making').textContent = formatDuration(end - p.chosenAt);
    $('#making-label').textContent = p.completedAt ? 'Made in' : 'Making for';
    $('#making-sub').textContent = p.completedAt ? 'finished' : 'and counting';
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

/* ---------- the pattern PDF (printed from the browser) ---------- */

function printPattern(p, after) {
  const name = formName(p.form);
  const m = measures(p.form);
  const flat = KINDS[p.form.type].family === 'flat';
  const lv = difficulty(p.form);
  const stages = stagesOf(p);
  const { blocks } = pattern(p.form, p.clay, name);
  const g = clayGrams(p.form, p.clay);
  const shrink = Math.round(CLAYS[p.clay].shrink * 100);
  const tools = ['Rolling pin', 'Two wooden strips about 7 mm thick (to roll even slabs)', 'Craft knife or needle tool', 'Scoring tool or fork, and slip', 'Sponge', 'Scissors and the printed pattern'];
  const size = flat
    ? `${r1(m.height)} cm tall · ${r1(m.width)} cm wide · ${r1(m.depth)} cm deep`
    : `${r1(m.height)} cm tall · Ø ${r1(m.width)} cm`;

  const html = `
    <div class="p-page">
      <p class="p-label">${APP_NAME}</p>
      <h1 class="p-title">${esc(name)}</h1>
      ${p.image ? `<img class="p-img" src="${p.image}" alt="">` : ''}
      <table class="p-spec">
        <tr><th>Difficulty</th><td>${'●'.repeat(lv)}${'○'.repeat(5 - lv)} ${LEVELS[lv]}</td></tr>
        <tr><th>Method</th><td>Slab building: every part is cut flat from the paper pattern, then joined.</td></tr>
        <tr><th>Finished size</th><td>${size}</td></tr>
        <tr><th>Built size</th><td>${builtHeight(p.form, p.clay)} cm tall. The patterns are already ${shrink}% bigger, for shrinkage.</td></tr>
        <tr><th>Clay</th><td>${esc(CLAYS[p.clay].label)} · about ${g} g</td></tr>
        <tr><th>Pattern</th><td>${blocks.length} pieces of paper to cut</td></tr>
        <tr><th>Tools</th><td>${tools.map(esc).join(' · ')}</td></tr>
      </table>
      <p class="p-note">Print at 100% (“Actual size”), not “fit to page”. Cut the paper along the red lines, lay it on the slab and cut round it.</p>
    </div>
    <div class="p-page p-flow">
      <p class="p-label">${APP_NAME} · ${esc(name)} · pattern</p>
      ${blocks.map((b) => `<div class="p-block">${b}</div>`).join('')}
      <p class="p-note">Roll slabs about 7 mm thick. Score and add slip on every edge you join.</p>
    </div>
    <div class="p-page">
      <p class="p-label">${APP_NAME} · ${esc(name)} · steps</p>
      <ol class="p-steps">${stages.map((s) => `<li><strong>${esc(s.title)}</strong>${s.kind === 'wait' ? ` · wait at least ${s.hours} h` : ''}<br>${esc(s.text)}${s.tip ? `<br><em>${esc(s.tip)}</em>` : ''}</li>`).join('')}</ol>
    </div>`;

  const root = document.getElementById('print-root');
  root.innerHTML = html;
  let called = false;
  const done = () => {
    if (called) return;
    called = true;
    root.innerHTML = '';
    window.removeEventListener('afterprint', done);
    after?.();
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => {
    window.print();
    setTimeout(done, 500); // some browsers do not fire afterprint
  }, 200);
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
    <p>Machines make forms in seconds. Clay takes days.</p>
    <p>${APP_NAME} shows dozens of ceramic pieces, generated by rules, all at once. Every one of them can be cut from flat slabs of clay. Choose one, adjust it a little, and download its pattern: real-size paper templates, already enlarged for the shrinkage of the clay.</p>
    <p>From that moment the website slows down to the speed of the material. Building, leather-hard, bone dry, firing: each wait is a real countdown that cannot be skipped. One piece at a time. It only exists when you show the real one.</p>
    <p class="muted">A product design and vibe coding project.</p>`);
}
document.getElementById('about-btn').addEventListener('click', openAbout);

/* ---------- hidden reset: click the logo 5 times quickly ---------- */

let logoClicks = [];
document.getElementById('brand').addEventListener('click', () => {
  const now = Date.now();
  logoClicks = [...logoClicks.filter((t) => now - t < 2500), now];
  if (logoClicks.length >= 5) {
    logoClicks = [];
    const p = activePiece();
    confirmModal('Reset', p ? `Forget ${formName(p.form)} and unlock the site?` : 'Nothing is being made right now.', p ? 'Reset' : 'OK', () => {
      if (p) {
        p.archived = true;
        store.upsertProject(p);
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
route();
