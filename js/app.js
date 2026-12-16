import { calculate, calculateZones, DEFAULTS as C, segments, polygonArea, bearingOf, toCompass, COMPASS, LABEL } from './calc.js';
import { ATTIC_TYPES, R_GUIDE, atticR, derive, visible, answerText } from './questions.js';
import { SECTIONS, sectionSteps, sectionStatus, filled } from './steps.js';

const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString();

// ---------- storage ----------
const KEY = 'alc.jobs.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(jobs)); } catch {} };

const newJob = () => ({
  id: uid(), created: new Date().toISOString(),
  customer: '', address: '', jobNumber: '',
  a: {}, rooms: [], windows: [], doors: [], skipped: {}
});

let jobs = load();
let job = null;
let wiz = null;          // { key, help: stepIndex | null }
let toast = '';
let arOk = false;

const SHORT = {
  stories: 'Stories', year: 'Built', sameFoundation: 'Same foundation everywhere', foundation: 'Foundation',
  crawlIns: 'Crawlspace floor insulation', walls: 'Wall insulation', attic: 'Attic insulation location',
  atticDepth: 'Attic insulation', roof: 'Roof', barrier: 'Radiant barrier', glass: 'Windows (most)',
  shading: 'Window coverings', tightness: 'Leakiness', ductWhere: 'Ducts', ductShape: 'Duct condition',
  freshAir: 'Fresh air', people: 'People', laundry: 'Laundry'
};

// ---------- house geometry ----------
const twoStory = () => job.a.stories === '2';
const mixed = () => job.a.sameFoundation === 'no';
const FOUND_LABEL = { slab: 'Slab', crawl: 'Crawlspace', basement_fin: 'Finished basement', basement_unfin: 'Unfinished basement' };

function roomFloorType(r) {
  if (twoStory() && r.level === 'up') return r.under === 'garage' ? 'over_garage' : 'over_living';
  const f = (mixed() && r.foundation) || job.a.foundation || 'slab';
  return f === 'crawl' ? (job.a.crawlIns === 'yes' ? 'crawl_r19' : 'crawl_r0') : f;
}

function zoneOf(r) {
  const parts = [];
  if (twoStory()) parts.push(r.level === 'up' ? 'Upstairs' : 'Downstairs');
  if (mixed() && r.level !== 'up') parts.push(FOUND_LABEL[(r.foundation || job.a.foundation || 'slab')]);
  return parts.join(' · ') || 'Whole house';
}

const roomSegs = (r) => r.points?.length >= 3 ? segments(r.points) : [];

function syncRoom(r) {
  if (r.points?.length >= 3) {
    r.area = Math.round(polygonArea(r.points));
    const segs = roomSegs(r);
    r.ext = r.ext?.length === segs.length ? r.ext : segs.map(() => true);
    r.exteriorWall = Math.round(segs.reduce((s, g, i) => s + (r.ext[i] ? g.len : 0), 0));
  }
}

function segBearing(r, i) {
  const segs = roomSegs(r);
  if (r.refBearing == null || !segs.length) return null;
  return bearingOf(segs[i].nx, segs[i].nz, { nx: segs[0].nx, nz: segs[0].nz, bearing: r.refBearing });
}

// Direction worked out from the AR outline, if the window was measured there.
function autoFacing(w) {
  if (w.facesSet) return null;
  const r = job.rooms.find((x) => x.id === w.roomId);
  return r && w.segIndex != null ? toCompass(segBearing(r, w.segIndex)) : null;
}
const facing = (w) => autoFacing(w) || w.orientation || 'N';

function calcInput() {
  const d = derive(job);
  const doors = job.doorCount != null
    ? (job.doorCount > 0 ? [{ type: job.doorType || 'uninsulated', width_in: 36, height_in: 80, qty: job.doorCount }] : [])
    : job.doors;
  return {
    ...d,
    rooms: job.rooms.map((r) => ({ ...r, height: r.height || 8, floorType: roomFloorType(r), top: r.top !== false })),
    windows: job.windows.filter((w) => w.width_in && w.height_in).map((w) => ({ ...w, qty: w.qty || 1, orientation: facing(w) })),
    doors
  };
}

const env = {
  get arOk() { return arOk; },
  autoFacing,
  runAR: (room) => arMeasure(room)
};

function results() {
  const input = calcInput();
  const r = calculate(input);
  const zones = calculateZones(input, (room) => zoneOf(job.rooms.find((x) => x.id === room.id)));
  return { r, zones };
}

// ---------- hub ----------
function render() {
  if (!job) return renderList();
  if (wiz) return renderStep();
  const { r, zones } = results();
  const stat = Object.fromEntries(SECTIONS.map((s) => [s.id, sectionStatus(s.id, job, env)]));
  const allDone = SECTIONS.every((s) => stat[s.id].complete);

  $('#app').innerHTML = `
  <header><button class="link" data-act="home">‹ Jobs</button><b>${esc(job.customer || 'New job')}</b><span></span></header>
  ${toast ? `<div class="toast">${esc(toast)}</div>` : ''}

  <section class="result ${r.ready ? '' : 'empty'}">
    ${r.ready ? `
      <div class="big"><span>${r.tons.toFixed(2)}</span> tons</div>
      <div class="pill">Suggested: <b>${r.suggestedTons.tons} ton</b>${r.suggestedTons.oversized ? ' <i>(over 115% of load)</i>' : ''}</div>
      ${ballpark(r)}
      ${zones.length ? zoneTable(zones) : ''}
      ${allDone ? '' : '<div class="warn">Still filling in. The number changes as you go.</div>'}`
      : '<div class="sub">The load shows up here as you go.</div>'}
    <div class="label">${LABEL}</div>
  </section>

  ${SECTIONS.map((s) => sectionCard(s, stat[s.id], r)).join('')}

  <section class="finish ${allDone ? 'ready' : ''}">
    <h2>${allDone ? 'All done. Save or send the report.' : 'Report'}</h2>
    ${allDone ? '' : `<div class="note">Finish the sections above for a complete report. You can still save what you have.</div>`}
    <div class="row">
      <button class="go" data-act="pdf-email">Email PDF</button>
      <button data-act="pdf-save">Save PDF</button>
      <button data-act="pdf-print">Print</button>
    </div>
    <details><summary>Where the load comes from</summary>
      ${breakdown('Cooling', r.cool)}${breakdown('Heating', r.heat)}</details>
    <div class="row"><span></span><button class="link danger" data-act="delete-job">Delete job</button></div>
  </section>`;
}

function sectionCard(s, st, r) {
  const label = st.complete ? 'Review' : st.done ? 'Continue' : 'Start';
  const status = st.complete ? '<span class="done">✓ Done</span>'
    : `${st.done} of ${st.total}${st.skipped ? ` · <span class="skip">${st.skipped} skipped</span>` : ''}`;
  return `<section class="sec ${st.complete ? 'complete' : ''}">
    <div class="sechead"><h2>${s.title}</h2><small>${status}</small>
      <button class="${st.complete ? '' : 'go'}" data-start="${s.id}">${label}</button></div>
    ${summary(s.id, r)}
  </section>`;
}

const row = (go, left, right, del) => `<div class="sumrow"><button class="ans" data-go="${go}"><span>${left}</span><b>${right}</b></button>${del ? `<button class="x" data-del="${del}" aria-label="Remove">×</button>` : ''}</div>`;
const pending = (key) => job.skipped?.[key] ? '<i class="skip">skipped</i>' : '<i>—</i>';

function summary(sec, r) {
  if (sec === 'job') return [
    ['job:customer', 'Customer', job.customer], ['job:address', 'Address', job.address], ['job:jobNumber', 'Job number', job.jobNumber]
  ].map(([k, l, v]) => row(k, l, v ? esc(v) : pending(k))).join('');

  if (sec === 'house') return visible(job).map((q) => {
    const t = answerText(q, job);
    return row('house:' + q.id, esc(SHORT[q.id]), t ? esc(t) : pending('house:' + q.id));
  }).join('');

  if (sec === 'rooms') return job.rooms.map((x) => row(`room:${x.id}:name`, esc(x.name || 'Unnamed room'),
    x.area ? `${fmt(x.area)} ft² · ${x.exteriorWall ?? '?'} ft outside · ${x.height || '?'} ft ceiling${zoneOf(x) !== 'Whole house' ? ' · ' + esc(zoneOf(x)) : ''}` : '<i>not measured</i>',
    'room:' + x.id)).join('') || '';

  if (sec === 'windows') {
    const rows = job.windows.map((w) => {
      const room = job.rooms.find((x) => x.id === w.roomId);
      const size = w.width_in && w.height_in ? `${w.width_in}×${w.height_in}"` : '?';
      return row(`win:${w.id}:room`, esc(room?.name || 'Room not set'),
        `${w.qty || 1} × ${size} · faces ${facing(w) === 'H' ? 'up (skylight)' : facing(w)} · ${esc(C.glass[w.glass]?.label || '')}`, 'win:' + w.id);
    }).join('');
    return rows + (job.windows.length ? `<div class="small">${Math.round(r.glassArea)} ft² of glass${r.glassPct ? ` · ${Math.round(r.glassPct * 100)}% of floor` : ''}</div>` : '');
  }

  if (sec === 'doors') return job.doorCount != null
    ? row('doors:count', 'Solid outside doors', `${job.doorCount}${job.doorCount ? ' · ' + esc(C.doors[job.doorType]?.label || pending('doors:type')) : ''}`)
    : '';
  return '';
}

function zoneTable(zones) {
  return `<table class="zones"><thead><tr><th>Zone</th><th>ft²</th><th>Tons</th><th>Suggested</th></tr></thead><tbody>
    ${zones.map((z) => `<tr><td>${esc(z.name)}</td><td>${fmt(z.floorArea)}</td><td>${z.tons.toFixed(2)}</td><td>${z.suggestedTons ? z.suggestedTons.tons + ' t' : '—'}</td></tr>`).join('')}
  </tbody></table>`;
}

function ballpark(r) {
  const ball = r.floorArea / 400;
  const diff = r.tons - ball;
  const groups = {};
  for (const l of r.cool) groups[l.group] = (groups[l.group] || 0) + l.sensible + l.latent;
  const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([g, v]) => `${g} ${Math.round(v / r.total * 100)}%`).join(' · ');
  const word = Math.abs(diff) < 0.25 ? 'about the same as' : diff > 0 ? `${diff.toFixed(1)} t over` : `${(-diff).toFixed(1)} t under`;
  return `<div class="sub">${fmt(r.floorArea)} ft² · 400 ft²/ton rule says ${ball.toFixed(1)} t. This house is ${word} that.<br>Biggest loads: ${top}</div>`;
}

function breakdown(title, lines) {
  const total = lines.reduce((s, l) => s + l.sensible + l.latent, 0);
  return `<table><thead><tr><th>${title}</th><th>Heat</th><th>Humidity</th></tr></thead><tbody>
    ${lines.map((l) => `<tr><td><b>${esc(l.group)}</b> ${esc(l.label)}</td><td>${fmt(l.sensible)}</td><td>${l.latent ? fmt(l.latent) : ''}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td><td colspan="2">${fmt(total)} Btuh</td></tr></tbody></table>`;
}

function renderList() {
  $('#app').innerHTML = `<header><h1>Load Calc</h1></header>
    <section><button class="go wide" data-act="new-job">New job</button>
    ${jobs.map((j) => `<div class="card job" data-open="${j.id}"><b>${esc(j.customer || j.name || 'No name')}</b>
        <span>${esc(j.address || '')}${j.jobNumber ? ` · Job ${esc(j.jobNumber)}` : ''}</span>
        <span>${new Date(j.created).toLocaleDateString()} · ${j.rooms.length} rooms</span></div>`).join('')}</section>
    <div class="label">${LABEL}</div>`;
}

// ---------- the walk-through ----------
const secOf = (key) => key.startsWith('room') ? 'rooms' : key.startsWith('win') ? 'windows' : key.split(':')[0];

function currentStep() {
  const sec = secOf(wiz.key);
  const steps = sectionSteps(sec, job, env);
  const i = steps.findIndex((s) => s.key === wiz.key);
  return { sec, steps, i, step: steps[i] };
}

function renderStep() {
  const { sec, steps, i, step } = currentStep();
  if (!step) { wiz = null; return render(); }
  const val = step.get();
  const secTitle = SECTIONS.find((s) => s.id === sec).title;

  let body = '';
  if (wiz.help != null) {
    const h = step.help[wiz.help];
    body = `<div class="helpbox"><div class="tag">Help me decide</div><p>${esc(h.q)}</p>
      ${h.options.map((o, k) => `<button class="opt" data-help="${k}"><b>${esc(o.label)}</b></button>`).join('')}
      <button class="link" data-act="help-off">‹ Back to the question</button></div>`;
  } else if (step.kind === 'choice') {
    body = `<div class="${step.cols ? 'optgrid' : ''}">${step.options.map((o) => `<button class="opt ${String(val) === String(o.v) ? 'on' : ''}" data-answer="${esc(o.v)}">
        <b>${esc(o.label)}${step.suggest === o.v ? ' <em>Suggested</em>' : ''}</b>${o.desc ? `<span>${esc(o.desc)}</span>` : ''}</button>`).join('')}</div>`
      + (step.help ? `<button class="helpbtn" data-act="help-on">Not sure? Help me decide</button>` : '');
  } else if (step.kind === 'text') {
    body = `<input class="bigtext" id="f-text" value="${esc(val ?? '')}" ${step.inputmode ? `inputmode="${step.inputmode}"` : ''} autocomplete="off" enterkeyhint="next">
      ${step.quick ? `<div class="quick">${step.quick.map(([v, t]) => `<button data-quick="${esc(v)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <button class="go wide" data-act="next-input">Next</button>`;
  } else if (step.kind === 'number') {
    body = `${step.quick ? `<div class="quick">${step.quick.map(([v, t]) => `<button class="${String(val) === String(v) ? 'on' : ''}" data-quick="${v}">${esc(t)}</button>`).join('')}</div>` : ''}
      <label class="bigin">${step.quick ? 'Or type it' : ''}<input type="number" inputmode="decimal" id="f-num" value="${esc(val ?? '')}" placeholder="${step.unit || ''}"></label>
      <button class="go wide" data-act="next-input">Next</button>`;
  } else if (step.kind === 'fields') {
    const cur = val || step.room || step.win || {};
    body = `<div class="grid2">${step.fields.map((f) => `<label class="bigin">${f.label}, ${f.unit}<input type="number" inputmode="decimal" data-field="${f.f}" value="${esc(cur[f.f] ?? '')}"></label>`).join('')}</div>
      <div class="rbox" id="calcbox"></div>
      <button class="go wide" data-act="next-input">Next</button>`;
  } else if (step.kind === 'depth') {
    const a = job.a;
    body = `<label class="bigin">Inches of insulation<input type="number" inputmode="decimal" id="f-depth" value="${a.atticInches > 0 ? esc(a.atticInches) : ''}" placeholder="e.g. 8"></label>
      <div class="ask-q">What kind is it?</div>
      ${ATTIC_TYPES.map((t) => `<button class="opt ${(a.atticType || 'blown_fg') === t.v ? 'on' : ''}" data-depth-type="${t.v}"><b>${t.label}</b><span>${t.desc}</span></button>`).join('')}
      <div class="rbox" id="calcbox"></div>
      <div class="note">Uneven? Low spots matter. If half the attic is 4" and half is 12", enter about 7.</div>
      <button class="go wide" data-act="next-input">Next</button>
      <button class="opt" data-act="attic-none"><b>There is no insulation in the attic</b><span>Bare drywall and joists. Only pick this if you looked.</span></button>`;
  } else if (step.kind === 'action') {
    body = step.actions.map((a, k) => `<button class="opt ${a.primary ? 'primary' : ''}" data-action="${k}"><b>${esc(a.label)}</b></button>`).join('');
  } else if (step.kind === 'plan') {
    body = roomSvg(step.room) + `<div class="ask-q">Which way does wall ① (blue) face?</div>
      <div class="optgrid">${COMPASS.map((d, k) => `<button class="opt ${step.room.refBearing === k * 45 ? 'on' : ''}" data-answer="${k * 45}"><b>${d}</b></button>`).join('')}</div>
      <div class="note">Stand inside facing wall ① and check the tablet's compass.</div>`;
  }

  $('#app').innerHTML = `
    <header class="wizhead"><button class="link" data-act="step-back">‹ Back</button>
      <span>${secTitle} · ${i + 1} of ${steps.length}</span><button class="link" data-act="step-exit">Sections</button></header>
    <div class="progress"><div style="width:${(i + 1) / steps.length * 100}%"></div></div>
    <section class="wiz">
      <h1>${esc(step.title)}</h1>
      ${step.why ? `<p class="why">${esc(step.why)}</p>` : ''}
      ${body}
      ${step.kind !== 'action' ? `<button class="skipbtn" data-act="skip">Not sure yet. Skip for now</button>` : ''}
    </section>`;

  liveCalc(step);
  updateNext();
  const first = document.querySelector('#f-text, #f-num, [data-field], #f-depth');
  if (first && !filled(val)) first.focus();
}

// Live feedback under multi-field steps.
function liveCalc(step) {
  const box = document.getElementById('calcbox');
  if (!box) return;
  if (step.kind === 'depth') {
    const inches = Number(document.getElementById('f-depth')?.value) || 0;
    box.innerHTML = `${inches ? `That's about <b>R-${atticR({ ...job.a, atticInches: inches })}</b>` : 'Enter the inches to see the R-value.'}<br><small>${R_GUIDE}</small>`;
  } else {
    const v = Object.fromEntries([...document.querySelectorAll('[data-field]')].map((i) => [i.dataset.field, Number(i.value) || 0]));
    if (step.room) box.innerHTML = v.len && v.wid ? `That's <b>${fmt(v.len * v.wid)} ft²</b>` : 'Enter both to see the square feet.';
    else if (step.win) box.innerHTML = v.width_in && v.height_in ? `That's <b>${(v.width_in * v.height_in / 144).toFixed(1)} ft²</b> of glass` : '';
  }
}

function roomSvg(r) {
  const segs = roomSegs(r);
  const xs = r.points.map((p) => p.x), zs = r.points.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const span = Math.max(maxX - minX, maxZ - minZ, 1), pad = span * 0.18;
  const sw = span / 45;
  return `<svg class="plan" viewBox="${minX - pad} ${minZ - pad} ${maxX - minX + 2 * pad} ${maxZ - minZ + 2 * pad}">
    <polygon points="${r.points.map((p) => `${p.x},${p.z}`).join(' ')}" fill="rgba(34,211,238,.08)"/>
    ${segs.map((g, i) => {
      const dir = toCompass(segBearing(r, i));
      return `<line x1="${g.a.x}" y1="${g.a.z}" x2="${g.b.x}" y2="${g.b.z}"
        stroke="${i === 0 && r.ext[i] ? '#22d3ee' : r.ext[i] ? '#f97316' : '#64748b'}" stroke-width="${sw * (r.ext[i] ? 1.6 : 0.8)}" stroke-linecap="round"
        ${r.ext[i] ? '' : `stroke-dasharray="${sw * 2}"`}/>
      <line data-wall="${i}" data-room="${r.id}" x1="${g.a.x}" y1="${g.a.z}" x2="${g.b.x}" y2="${g.b.z}" stroke="transparent" stroke-width="${sw * 6}"/>
      <text x="${g.mx + g.nx * pad * 0.5}" y="${g.mz + g.nz * pad * 0.5}" font-size="${span / 14}" text-anchor="middle" dominant-baseline="middle"
        fill="${i === 0 ? '#22d3ee' : '#cbd5e1'}">${i === 0 ? '① ' : ''}${g.len.toFixed(1)}′${r.ext[i] && dir ? ' ' + dir : ''}</text>`;
    }).join('')}
  </svg>
  <div class="small">${fmt(r.area)} ft² · ${r.exteriorWall} ft of outside wall</div>`;
}

async function answer(v) {
  const { step } = currentStep();
  step.set(v);
  delete job.skipped?.[step.key];
  save();
  if (step.after) { const p = step.after(v); if (p) await p; }
  next(step.key);
}

function next(fromKey) {
  const sec = secOf(fromKey);
  const steps = sectionSteps(sec, job, env);
  const i = steps.findIndex((s) => s.key === fromKey);
  const nxt = steps[i + 1];
  if (nxt) { wiz = { key: nxt.key, help: null }; }
  else {
    wiz = null;
    const st = sectionStatus(sec, job, env);
    toast = st.complete ? `${SECTIONS.find((s) => s.id === sec).title}: done.` : `${SECTIONS.find((s) => s.id === sec).title}: ${st.total - st.done} left to come back to.`;
    setTimeout(() => { toast = ''; }, 100);
  }
  save(); render(); window.scrollTo(0, 0);
}

function startSection(sec) {
  const steps = sectionSteps(sec, job, env);
  const st = sectionStatus(sec, job, env);
  const target = st.complete ? steps[0] : steps.find((s) => !filled(s.get()) && !job.skipped?.[s.key]) || steps.find((s) => !filled(s.get())) || steps[0];
  wiz = { key: target.key, help: null };
  render(); window.scrollTo(0, 0);
}

// Next stays grayed out until every box on the screen is filled. Tapping it
// anyway points at what's missing instead of moving on.
const REQUIRED = '#f-text, #f-num, [data-field], #f-depth';
const mustBePositive = (i) => i.id === 'f-depth' || i.dataset.field;
const emptyInputs = () => [...document.querySelectorAll(REQUIRED)]
  .filter((i) => i.value.trim() === '' || (mustBePositive(i) && !(Number(i.value) > 0)));

function updateNext() {
  const btn = $('[data-act="next-input"]');
  if (!btn) return;
  const missing = emptyInputs();
  btn.classList.toggle('off', missing.length > 0);
  btn.textContent = missing.length ? `Fill in ${missing.map(labelOf).join(' and ')} to continue` : 'Next';
}
const labelOf = (i) => i.id === 'f-depth' ? 'the inches (more than 0)'
  : i.dataset.field ? (i.closest('label')?.firstChild?.textContent || 'the box').split(',')[0].toLowerCase()
  : 'the answer';

function requireFilled() {
  const missing = emptyInputs();
  document.querySelectorAll(REQUIRED).forEach((i) => i.classList.toggle('missing', missing.includes(i)));
  if (missing.length) { missing[0].focus(); missing[0].scrollIntoView({ block: 'center', behavior: 'smooth' }); return false; }
  return true;
}

// ---------- events ----------
document.addEventListener('input', (e) => {
  if (!wiz) return;
  if (e.target.matches(REQUIRED)) { e.target.classList.remove('missing'); updateNext(); }
  if (e.target.matches('[data-field], #f-depth')) liveCalc(currentStep().step);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && wiz && e.target.matches('input')) { e.preventDefault(); $('[data-act="next-input"]')?.click(); }
});

document.addEventListener('click', async (e) => {
  const el = (s) => e.target.closest(s);

  if (el('[data-answer]')) return answer(el('[data-answer]').dataset.answer);
  if (el('[data-quick]')) return answer(el('[data-quick]').dataset.quick);
  if (el('[data-action]')) {
    const { step } = currentStep();
    const k = step.actions[+el('[data-action]').dataset.action].go();
    save();
    if (k) { wiz = { key: k, help: null }; render(); window.scrollTo(0, 0); } else next(step.key);
    return;
  }
  if (el('[data-help]')) {
    const { step } = currentStep();
    const o = step.help[wiz.help].options[+el('[data-help]').dataset.help];
    if (o.answer) return answer(o.answer);
    wiz.help = o.go; return render();
  }
  if (el('[data-depth-type]')) {
    job.a.atticType = el('[data-depth-type]').dataset.depthType;
    const inches = $('#f-depth')?.value; save(); render();
    if (inches) { $('#f-depth').value = inches; liveCalc(currentStep().step); updateNext(); }
    else $('#f-depth')?.focus();
    return;
  }
  if (el('[data-wall]')) {
    const r = job.rooms.find((x) => x.id === el('[data-wall]').dataset.room);
    const i = +el('[data-wall]').dataset.wall;
    r.ext[i] = !r.ext[i]; syncRoom(r); save(); return render();
  }
  if (el('[data-start]')) return startSection(el('[data-start]').dataset.start);
  if (el('[data-go]')) { wiz = { key: el('[data-go]').dataset.go, help: null }; render(); return window.scrollTo(0, 0); }
  if (el('[data-del]')) {
    const [kind, id] = el('[data-del]').dataset.del.split(':');
    if (!confirm(`Remove this ${kind === 'room' ? 'room' : 'window'}?`)) return;
    if (kind === 'room') {
      job.rooms = job.rooms.filter((r) => r.id !== id);
      job.windows.forEach((w) => { if (w.roomId === id) { w.orientation = facing(w); w.facesSet = true; w.roomId = null; w.segIndex = null; } });
    } else job.windows = job.windows.filter((w) => w.id !== id);
    save(); return render();
  }
  if (el('[data-open]')) { job = jobs.find((j) => j.id === el('[data-open]').dataset.open); return render(); }

  const act = el('[data-act]')?.dataset.act;
  if (!act) return;
  switch (act) {
    case 'home': job = null; wiz = null; render(); break;
    case 'new-job': job = newJob(); jobs.unshift(job); save(); startSection('job'); break;
    case 'delete-job':
      if (!confirm('Delete this job? This can\'t be undone.')) return;
      jobs = jobs.filter((j) => j !== job); job = null; save(); render(); break;
    case 'next-input': {
      const { step } = currentStep();
      if (!requireFilled()) return;
      if (step.kind === 'text') return answer($('#f-text').value.trim());
      if (step.kind === 'number') return answer(Number($('#f-num').value));
      if (step.kind === 'depth') {
        if (!requireFilled()) return;
        const v = Number($('#f-depth').value);
        job.a.atticInches = v; job.a.atticNone = false; job.a.atticType ||= 'blown_fg'; delete job.skipped?.[step.key]; save(); return next(step.key);
      }
      if (step.kind === 'fields') {
        return answer(Object.fromEntries([...document.querySelectorAll('[data-field]')].map((i) => [i.dataset.field, i.value])));
      }
      break;
    }
    case 'skip': {
      const { step } = currentStep();
      job.skipped ||= {}; job.skipped[step.key] = true; save(); next(step.key); break;
    }
    case 'step-back': {
      if (wiz.help != null) { wiz.help = wiz.help > 0 ? wiz.help - 1 : null; return render(); }
      const { steps, i } = currentStep();
      wiz = i > 0 ? { key: steps[i - 1].key, help: null } : null; render(); break;
    }
    case 'attic-none': {
      const { step } = currentStep();
      job.a.atticInches = 0; job.a.atticNone = true; delete job.skipped?.[step.key]; save(); next(step.key); break;
    }
    case 'step-exit': wiz = null; render(); window.scrollTo(0, 0); break;
    case 'help-on': wiz.help = 0; render(); break;
    case 'help-off': wiz.help = null; render(); break;
    case 'pdf-save': case 'pdf-print': case 'pdf-email': {
      const btn = el('[data-act]'); const old = btn.textContent; btn.textContent = 'Working…'; btn.disabled = true;
      try {
        const rep = await import('./report.js');
        const data = reportData();
        if (act === 'pdf-save') await rep.savePdf(data);
        else if (act === 'pdf-print') await rep.printPdf(data);
        else await rep.emailPdf(data);
      } catch (err) { alert('Could not make the PDF: ' + err.message); }
      btn.textContent = old; btn.disabled = false;
      break;
    }
  }
});

function reportData() {
  const { r, zones } = results();
  return {
    job, r, zones, label: LABEL,
    house: visible(job).map((q) => [SHORT[q.id], answerText(q, job) || '—']),
    rooms: job.rooms.map((x) => [x.name || '—', zoneOf(x), fmt(x.area || 0), `${x.exteriorWall ?? 0} ft`, `${x.height || 8} ft`]),
    windows: job.windows.map((w) => [job.rooms.find((x) => x.id === w.roomId)?.name || '—', facing(w) === 'H' ? 'Skylight' : facing(w),
      `${w.width_in || '?'} × ${w.height_in || '?'} in`, String(w.qty || 1), C.glass[w.glass]?.label || ''])
  };
}

// ---------- AR ----------
async function arMeasure(room) {
  const { measureRoom } = await import('./ar.js');
  let res;
  try { res = await measureRoom($('#overlay')); }
  catch (err) { alert(err.message); res = null; }
  if (!res || res.points.length < 3) { room.method = undefined; return; }
  room.points = res.points;
  if (res.height) room.height = res.height;
  syncRoom(room);
  const segs = roomSegs(room);
  for (const w of res.windows) {
    let best = 0, bestD = Infinity;
    segs.forEach((g, i) => {
      const dx = g.b.x - g.a.x, dz = g.b.z - g.a.z;
      const t = Math.max(0, Math.min(1, ((w.mx - g.a.x) * dx + (w.mz - g.a.z) * dz) / (g.len * g.len || 1)));
      const dist = Math.hypot(w.mx - (g.a.x + t * dx), w.mz - (g.a.z + t * dz));
      if (dist < bestD) { bestD = dist; best = i; }
    });
    job.windows.push({ id: uid(), roomId: room.id, roomSet: true, segIndex: best,
      width_in: w.width_in, height_in: w.height_in, qty: 1,
      glass: job.a.glass || 'double_clear', shading: job.a.shading || 'blinds' });
  }
  save();
}

// ---------- start ----------
(async () => {
  try { arOk = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch {}
  for (const j of jobs) {                 // jobs saved by earlier versions
    j.a ||= {}; j.skipped ||= {}; j.customer ??= j.name || '';
    j.rooms.forEach(syncRoom);
  }
  render();
})();
