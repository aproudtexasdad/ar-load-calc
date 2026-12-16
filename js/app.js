import { calculate, DEFAULTS as C, segments, polygonArea, bearingOf, toCompass, COMPASS, LABEL } from './calc.js';

const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString();

// ---------- storage ----------
const KEY = 'alc.jobs.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(jobs)); } catch {} };

const newJob = () => ({
  id: uid(), name: '', created: new Date().toISOString(),
  rooms: [], windows: [], doors: [],
  wallType: 'r11', ceilingType: 'r19', floorType: 'slab', roof: 'dark',
  tightness: 'average', ducts: 'attic_leaky', bedrooms: 3, people: '',
  laundry: true, ventCfm: 0, defGlass: 'double_clear', defShading: 'blinds'
});

let jobs = load();
let job = null;
let arOk = false;

// ---------- derived room/window data ----------
function roomSegs(r) { return r.points?.length >= 3 ? segments(r.points) : []; }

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
  const ref = { nx: segs[0].nx, nz: segs[0].nz, bearing: r.refBearing };
  return bearingOf(segs[i].nx, segs[i].nz, ref);
}

function windowOrientation(w) {
  if (w.orientation && !w.orientAuto) return w.orientation;
  const r = job.rooms.find((x) => x.id === w.roomId);
  if (r && w.segIndex != null) return toCompass(segBearing(r, w.segIndex)) || w.orientation || 'N';
  return w.orientation || 'N';
}

function calcJob() {
  return calculate({
    ...job,
    windows: job.windows.map((w) => ({ ...w, orientation: windowOrientation(w) }))
  });
}

// ---------- rendering ----------
const opts = (table, sel) => Object.entries(table)
  .map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
const dirOpts = (sel, extra = true) => [...COMPASS, ...(extra ? ['H'] : [])]
  .map((d) => `<option value="${d}" ${d === sel ? 'selected' : ''}>${d === 'H' ? 'Skylight' : d}</option>`).join('');

function render() {
  if (!job) return renderList();
  const r = calcJob();
  $('#app').innerHTML = `
  <header><button class="link" data-act="home">‹ Jobs</button>
    <input class="title" data-f="name" placeholder="Customer or address" value="${esc(job.name)}"></header>

  <section class="result ${r.ready ? '' : 'empty'}">
    ${r.ready ? `
      <div class="big"><span>${r.tons.toFixed(2)}</span> tons</div>
      <div class="sub">${fmt(r.total)} Btuh cooling · ${fmt(r.heating)} Btuh heating</div>
      <div class="pill">Suggested: <b>${r.suggestedTons.tons} ton</b>${r.suggestedTons.oversized ? ' <i>(over 115% of load)</i>' : ''}</div>
      ${ballpark(r)}
      <div class="sub">${fmt(r.floorArea)} ft² · ${Math.round(r.sqftPerTon)} ft² per ton · SHR ${r.shr.toFixed(2)} · ${r.cfm} CFM</div>
      ${warnings(r)}`
      : `<div class="sub">Add a room to see the load.</div>`}
    <div class="label">${LABEL}</div>
  </section>

  <section>
    <h2>Rooms <small>${job.rooms.length}</small></h2>
    ${job.rooms.map(roomCard).join('')}
    <div class="row">
      ${arOk ? `<button class="go" data-act="ar-room">Measure a room in AR</button>` : `<div class="note">AR isn't available in this browser. Use Chrome on an ARCore Android tablet, or enter rooms by hand.</div>`}
      <button data-act="add-room">Add room by hand</button>
    </div>
  </section>

  <section>
    <h2>Windows and skylights <small>${Math.round(r.glassArea)} ft²${r.glassPct ? ` · ${Math.round(r.glassPct * 100)}% of floor` : ''}</small></h2>
    ${job.windows.map(windowRow).join('') || '<div class="note">Windows measured in AR land here with their direction filled in.</div>'}
    <button data-act="add-window">Add window by hand</button>
  </section>

  <section>
    <h2>Exterior doors</h2>
    ${job.doors.map(doorRow).join('')}
    <button data-act="add-door">Add door</button>
  </section>

  <section class="grid">
    <h2>House</h2>
    ${sel('Walls', 'wallType', C.walls)}
    ${sel('Attic insulation', 'ceilingType', C.ceilings)}
    ${sel('Roof', 'roof', C.attic)}
    ${sel('Floor', 'floorType', C.floors)}
    ${sel('Air tightness', 'tightness', C.infiltration)}
    ${sel('Ducts', 'ducts', C.ducts)}
    ${sel('Glass (default for new windows)', 'defGlass', C.glass)}
    ${sel('Window shading (default)', 'defShading', C.shading)}
    <label>Bedrooms<input type="number" inputmode="numeric" data-f="bedrooms" value="${esc(job.bedrooms)}"></label>
    <label>People <small>blank = bedrooms + 1</small><input type="number" inputmode="numeric" data-f="people" value="${esc(job.people)}"></label>
    <label>Fresh-air CFM<input type="number" inputmode="numeric" data-f="ventCfm" value="${esc(job.ventCfm)}"></label>
    <label class="check"><input type="checkbox" data-f="laundry" ${job.laundry ? 'checked' : ''}> Laundry inside the house</label>
  </section>

  <section>
    <h2>Where the load comes from</h2>
    ${breakdown('Cooling', r.cool)}
    ${breakdown('Heating', r.heat)}
    <div class="row"><button data-act="print">Print or save PDF</button>
    <button class="danger" data-act="delete-job">Delete job</button></div>
  </section>`;
}

const sel = (label, f, table) => `<label>${label}<select data-f="${f}">${opts(table, job[f])}</select></label>`;

// Compare against the 400 ft²-per-ton field rule and say what moved it.
function ballpark(r) {
  const diff = r.tons - r.ballparkTons;
  const groups = {};
  for (const l of r.cool) groups[l.group] = (groups[l.group] || 0) + l.sensible + l.latent;
  const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([g, v]) => `${g} ${Math.round(v / r.total * 100)}%`).join(' · ');
  const word = Math.abs(diff) < 0.25 ? 'about the same as' : diff > 0 ? `${diff.toFixed(1)} t over` : `${(-diff).toFixed(1)} t under`;
  return `<div class="sub">400 ft²/ton rule: ${r.ballparkTons.toFixed(1)} t — this house is ${word} that.<br>Biggest loads: ${top}</div>`;
}

function warnings(r) {
  const w = [];
  if (r.glassPct != null && (r.glassPct < 0.08 || r.glassPct > 0.25)) w.push(`Glass is ${Math.round(r.glassPct * 100)}% of floor area. Most homes run 10–18%. Check the window list.`);
  if (r.sqftPerTon && (r.sqftPerTon < 400 || r.sqftPerTon > 1200)) w.push(`${Math.round(r.sqftPerTon)} ft² per ton is unusual. Check room sizes and insulation.`);
  for (const room of job.rooms) {
    if (room.points && room.refBearing == null && job.windows.some((x) => x.roomId === room.id && x.orientAuto !== false)) {
      w.push(`Set which way wall ① faces in ${room.name || 'a room'} so its windows get the right direction.`);
    }
  }
  return w.map((t) => `<div class="warn">${esc(t)}</div>`).join('');
}

function breakdown(title, lines) {
  const total = lines.reduce((s, l) => s + l.sensible + l.latent, 0);
  return `<table><thead><tr><th>${title}</th><th>Sensible</th><th>Latent</th></tr></thead><tbody>
    ${lines.map((l) => `<tr><td><b>${esc(l.group)}</b> ${esc(l.label)}</td><td>${fmt(l.sensible)}</td><td>${l.latent ? fmt(l.latent) : ''}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td><td colspan="2">${fmt(total)} Btuh</td></tr></tbody></table>`;
}

function roomCard(r) {
  const segs = roomSegs(r);
  return `<div class="card" data-room="${r.id}">
    <div class="row"><input data-rf="name" value="${esc(r.name)}" placeholder="Room name">
      <button class="link danger" data-act="del-room">Remove</button></div>
    ${segs.length ? roomSvg(r, segs) : ''}
    <div class="grid3">
      <label>Area ft²<input type="number" inputmode="decimal" data-rf="area" value="${esc(r.area)}" ${segs.length ? 'readonly' : ''}></label>
      <label>Outside wall length, ft <small>all outside walls added</small><input type="number" inputmode="decimal" data-rf="exteriorWall" value="${esc(r.exteriorWall)}" ${segs.length ? 'readonly' : ''}></label>
      <label>Ceiling ft<input type="number" inputmode="decimal" data-rf="height" value="${esc(r.height)}"></label>
    </div>
    <div class="row">
      <label class="check"><input type="checkbox" data-rf="top" ${r.top !== false ? 'checked' : ''}> Attic above</label>
      <label class="check"><input type="checkbox" data-rf="ground" ${r.ground !== false ? 'checked' : ''}> On ground floor</label>
    </div>
  </div>`;
}

function roomSvg(r, segs) {
  const xs = r.points.map((p) => p.x), zs = r.points.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const span = Math.max(maxX - minX, maxZ - minZ, 1), pad = span * 0.18;
  const vb = `${minX - pad} ${minZ - pad} ${maxX - minX + 2 * pad} ${maxZ - minZ + 2 * pad}`;
  const sw = span / 45;
  return `<svg class="plan" viewBox="${vb}">
    <polygon points="${r.points.map((p) => `${p.x},${p.z}`).join(' ')}" fill="rgba(34,211,238,.08)"/>
    ${segs.map((g, i) => {
      const dir = toCompass(segBearing(r, i));
      return `<line data-seg="${i}" x1="${g.a.x}" y1="${g.a.z}" x2="${g.b.x}" y2="${g.b.z}"
        stroke="${r.ext[i] ? '#f97316' : '#64748b'}" stroke-width="${sw * (r.ext[i] ? 1.6 : 0.8)}" stroke-linecap="round"
        ${r.ext[i] ? '' : `stroke-dasharray="${sw * 2}"`}/>
      <line data-seg="${i}" x1="${g.a.x}" y1="${g.a.z}" x2="${g.b.x}" y2="${g.b.z}" stroke="transparent" stroke-width="${sw * 6}"/>
      <text x="${g.mx + g.nx * pad * 0.5}" y="${g.mz + g.nz * pad * 0.5}" font-size="${span / 14}" text-anchor="middle" dominant-baseline="middle"
        fill="${i === 0 ? '#22d3ee' : '#cbd5e1'}">${i === 0 ? '① ' : ''}${g.len.toFixed(1)}′${r.ext[i] && dir ? ' ' + dir : ''}</text>`;
    }).join('')}
  </svg>
  <div class="row small">
    <span>Tap a wall to switch exterior (orange) or interior (gray).</span>
    <label>Wall ① faces <select data-rf="refBearing"><option value="">pick…</option>
      ${COMPASS.map((d, i) => `<option value="${i * 45}" ${r.refBearing === i * 45 ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
  </div>`;
}

function windowRow(w) {
  const auto = w.roomId && w.orientAuto !== false;
  const room = job.rooms.find((r) => r.id === w.roomId);
  return `<div class="card win" data-win="${w.id}">
    <div class="grid4">
      <label>Width in<input type="number" inputmode="numeric" data-wf="width_in" value="${esc(w.width_in)}"></label>
      <label>Height in<input type="number" inputmode="numeric" data-wf="height_in" value="${esc(w.height_in)}"></label>
      <label>Qty<input type="number" inputmode="numeric" data-wf="qty" value="${esc(w.qty ?? 1)}"></label>
      <label>Faces ${auto ? '<small>from wall</small>' : ''}<select data-wf="orientation">${auto ? `<option value="">${windowOrientation(w)} (auto)</option>` : ''}${dirOpts(auto ? null : w.orientation)}</select></label>
      <label>Glass<select data-wf="glass">${opts(C.glass, w.glass)}</select></label>
      <label>Shading<select data-wf="shading">${opts(C.shading, w.shading)}</select></label>
    </div>
    <div class="row small"><span>${room ? esc(room.name || 'Room') : 'Entered by hand'}</span>
      <button class="link danger" data-act="del-win">Remove</button></div>
  </div>`;
}

function doorRow(d) {
  return `<div class="card" data-door="${d.id}"><div class="grid4">
    <label>Width in<input type="number" data-df="width_in" value="${esc(d.width_in)}"></label>
    <label>Height in<input type="number" data-df="height_in" value="${esc(d.height_in)}"></label>
    <label>Qty<input type="number" data-df="qty" value="${esc(d.qty ?? 1)}"></label>
    <label>Type<select data-df="type">${opts(C.doors, d.type)}</select></label></div>
    <button class="link danger" data-act="del-door">Remove</button></div>`;
}

function renderList() {
  $('#app').innerHTML = `<header><h1>Load Calc</h1></header>
    <section><button class="go" data-act="new-job">New job</button>
    ${jobs.map((j) => {
      const r = calculate({ ...j });
      return `<div class="card job" data-open="${j.id}"><b>${esc(j.name || 'Untitled job')}</b>
        <span>${new Date(j.created).toLocaleDateString()} · ${j.rooms.length} rooms${r.ready ? ` · ${r.tons.toFixed(1)} t` : ''}</span></div>`;
    }).join('')}</section>
    <div class="label">${LABEL}</div>`;
}

// ---------- events ----------
const num = (v) => v === '' ? '' : Number(v);

document.addEventListener('change', (e) => {
  const t = e.target;
  const val = t.type === 'checkbox' ? t.checked : t.value;
  if (t.dataset.f) {
    job[t.dataset.f] = ['bedrooms', 'ventCfm'].includes(t.dataset.f) ? num(val) : val;
  } else if (t.dataset.rf) {
    const r = job.rooms.find((x) => x.id === t.closest('[data-room]').dataset.room);
    const f = t.dataset.rf;
    r[f] = f === 'name' || t.type === 'checkbox' ? val : f === 'refBearing' ? (val === '' ? null : Number(val)) : num(val);
  } else if (t.dataset.wf) {
    const w = job.windows.find((x) => x.id === t.closest('[data-win]').dataset.win);
    const f = t.dataset.wf;
    if (f === 'orientation') { w.orientAuto = val === ''; if (val) w.orientation = val; }
    else w[f] = ['glass', 'shading'].includes(f) ? val : num(val);
  } else if (t.dataset.df) {
    const d = job.doors.find((x) => x.id === t.closest('[data-door]').dataset.door);
    d[t.dataset.df] = t.dataset.df === 'type' ? val : num(val);
  } else return;
  save(); render();
});

document.addEventListener('click', async (e) => {
  const seg = e.target.closest('[data-seg]');
  if (seg) {
    const r = job.rooms.find((x) => x.id === seg.closest('[data-room]').dataset.room);
    const i = +seg.dataset.seg;
    r.ext[i] = !r.ext[i]; syncRoom(r); save(); render(); return;
  }
  const open = e.target.closest('[data-open]');
  if (open) { job = jobs.find((j) => j.id === open.dataset.open); render(); return; }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  const card = (k) => e.target.closest(`[data-${k}]`)?.dataset[k];
  switch (act) {
    case 'home': job = null; render(); break;
    case 'new-job': job = newJob(); jobs.unshift(job); save(); render(); break;
    case 'delete-job':
      if (!confirm('Delete this job?')) return;
      jobs = jobs.filter((j) => j !== job); job = null; save(); render(); break;
    case 'add-room':
      job.rooms.push({ id: uid(), name: `Room ${job.rooms.length + 1}`, area: '', exteriorWall: '', height: 8 });
      save(); render(); break;
    case 'del-room': {
      const id = card('room');
      job.rooms = job.rooms.filter((r) => r.id !== id);
      job.windows.forEach((w) => { if (w.roomId === id) { w.orientation = windowOrientation(w); w.roomId = null; w.orientAuto = false; } });
      save(); render(); break;
    }
    case 'add-window':
      job.windows.push({ id: uid(), width_in: 36, height_in: 60, qty: 1, orientation: 'N', glass: job.defGlass, shading: job.defShading });
      save(); render(); break;
    case 'del-win': job.windows = job.windows.filter((w) => w.id !== card('win')); save(); render(); break;
    case 'add-door': job.doors.push({ id: uid(), width_in: 36, height_in: 80, qty: 1, type: 'uninsulated' }); save(); render(); break;
    case 'del-door': job.doors = job.doors.filter((d) => d.id !== card('door')); save(); render(); break;
    case 'print': window.print(); break;
    case 'ar-room': await arRoom(); break;
  }
});

async function arRoom() {
  const { measureRoom } = await import('./ar.js');
  let res;
  try { res = await measureRoom($('#overlay')); }
  catch (err) { alert(err.message); return; }
  if (!res || res.points.length < 3) return;
  const room = { id: uid(), name: `Room ${job.rooms.length + 1}`, points: res.points, height: res.height || 8, refBearing: null };
  syncRoom(room);
  job.rooms.push(room);
  // Match each window to the nearest wall of this room.
  const segs = roomSegs(room);
  for (const w of res.windows) {
    let best = 0, bestD = Infinity;
    segs.forEach((g, i) => {
      const dx = g.b.x - g.a.x, dz = g.b.z - g.a.z;
      const t = Math.max(0, Math.min(1, ((w.mx - g.a.x) * dx + (w.mz - g.a.z) * dz) / (g.len * g.len || 1)));
      const d = Math.hypot(w.mx - (g.a.x + t * dx), w.mz - (g.a.z + t * dz));
      if (d < bestD) { bestD = d; best = i; }
    });
    job.windows.push({ id: uid(), roomId: room.id, segIndex: best, orientAuto: true,
      width_in: w.width_in, height_in: w.height_in, qty: 1, glass: job.defGlass, shading: job.defShading });
  }
  save(); render();
  document.querySelector(`[data-room="${room.id}"]`)?.scrollIntoView({ behavior: 'smooth' });
}

// ---------- start ----------
(async () => {
  try { arOk = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch {}
  jobs.forEach((j) => j.rooms.forEach(syncRoom));
  render();
})();
