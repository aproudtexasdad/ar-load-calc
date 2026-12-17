// Block load estimate — whole house, cooling and heating.
//
// This is a heat-balance estimate built from standard engineering relations
// (U × A × ΔT, solar gain through glass, infiltration, internal gains, duct
// gain). It is NOT an ACCA Manual J calculation and must never be labeled one.
//
// What it replaces: the ARS worksheet's single 1.83 multiplier, which stood in
// for latent load, ducts and safety margin all at once. Here each of those is
// its own line, so the result shows where the load actually comes from.
//
// Every coefficient lives in DEFAULTS so it can be tuned without touching the
// math. Design conditions default to Dallas–Fort Worth.

export const DEFAULTS = {
  design: {
    coolOutdoor: 99,   // °F dry bulb, DFW ~1% cooling design
    coolIndoor: 75,
    heatOutdoor: 22,   // °F, DFW ~99% heating design
    heatIndoor: 70,
    grainsDiff: 40     // outdoor minus indoor moisture at design, gr/lb
  },

  // Assembly U-values, Btuh/ft²·°F (framing and air films included).
  walls: {
    frame_r0:   { label: 'Frame, no insulation', u: 0.25 },
    masonry_r0: { label: 'Block or brick, no insulation', u: 0.30 },
    r11: { label: 'R-11', u: 0.090 },
    r13: { label: 'R-13', u: 0.082 },
    r15: { label: 'R-15', u: 0.075 },
    r19: { label: 'R-19', u: 0.060 },
    r21: { label: 'R-21', u: 0.057 }
  },
  ceilings: {
    r0:  { label: 'R-0',  u: 0.30 },
    r11: { label: 'R-11', u: 0.080 },
    r19: { label: 'R-19', u: 0.050 },
    r30: { label: 'R-30', u: 0.032 },
    r38: { label: 'R-38', u: 0.026 },
    r49: { label: 'R-49', u: 0.020 }
  },
  doors: {
    uninsulated: { label: 'Wood or hollow metal', u: 0.40 },
    insulated:   { label: 'Insulated steel or fiberglass', u: 0.20 },
    slider:      { label: 'Glass slider (enter as window)', u: 0.55 }
  },
  floors: {
    slab:            { label: 'Slab', kind: 'slab', edgeF: 0.73 },
    crawl_r0:        { label: 'Crawlspace, no floor insulation', kind: 'crawl', u: 0.25 },
    crawl_r19:       { label: 'Crawlspace, insulated floor', kind: 'crawl', u: 0.05 },
    basement_fin:    { label: 'Finished basement', kind: 'none' },
    basement_unfin:  { label: 'Unfinished basement', kind: 'crawl', u: 0.05 },
    over_garage:     { label: 'Over the garage', kind: 'garage', u: 0.06 },
    over_living:     { label: 'Over living space', kind: 'none' }
  },

  // Glass: conduction U and solar heat gain coefficient.
  glass: {
    single_clear:  { label: 'Single, clear',    u: 1.10, shgc: 0.80 },
    single_tinted: { label: 'Single, tinted',   u: 1.10, shgc: 0.60 },
    double_clear:  { label: 'Double, clear',    u: 0.55, shgc: 0.70 },
    double_lowe:   { label: 'Double, low-E',    u: 0.35, shgc: 0.30 }
  },
  // Day-averaged solar gain at SHGC 1.0, Btuh/ft², ~32°N summer design day.
  solar: { N: 20, NE: 45, E: 65, SE: 50, S: 35, SW: 50, W: 65, NW: 45, H: 140 },
  shading: {
    none:     { label: 'No blinds or shade', f: 1.0 },
    blinds:   { label: 'Blinds or drapes',   f: 0.85 },
    exterior: { label: 'Screens, overhang or trees', f: 0.60 }
  },

  // Sun on the roof heats the attic well past outdoor air.
  attic: {
    dark:    { label: 'Dark shingle', add: 45 },  // ~144°F attic at design
    light:   { label: 'Light or tile', add: 32 },
    barrier: { label: 'Radiant barrier', add: 20 },
    foam:    { label: 'Spray foam roof deck', add: 5 }
  },
  wallSunAdd: 5,   // °F added to ΔT on walls for averaged sun exposure
  doorSunAdd: 5,

  // Natural air changes per hour (cooling); heating uses × heatAchFactor.
  infiltration: {
    tight:   { label: 'Tight (newer, sealed)', ach: 0.20 },
    average: { label: 'Average',               ach: 0.35 },
    loose:   { label: 'Loose (older, drafty)', ach: 0.60 }
  },
  heatAchFactor: 1.5,

  // Duct gain/loss as a fraction of the room sensible load.
  ducts: {
    conditioned:   { label: 'Inside conditioned space', cool: 0.00, heat: 0.00 },
    attic_sealed:  { label: 'Attic, sealed and insulated', cool: 0.15, heat: 0.12 },
    attic_leaky:   { label: 'Attic, leaky or poorly insulated', cool: 0.30, heat: 0.20 },
    crawl:         { label: 'Crawlspace', cool: 0.05, heat: 0.15 },
    foam_attic:    { label: 'Foamed attic', cool: 0.03, heat: 0.03 }
  },
  ductLatentFrac: 0.10, // leaky attic ducts also pull in humid air

  people: { sensible: 230, latent: 200 },
  appliances: 1200,     // kitchen and household sensible
  laundry: 400
};

const num = (v) => {
  const x = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(x) ? x : 0;
};

// ---- geometry helpers (shared with the AR screen) ----

export function polygonArea(pts = []) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}

export function segments(pts = []) {
  const c = pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, z: s.z + p.z / pts.length }), { x: 0, z: 0 });
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const dx = q.x - p.x, dz = q.z - p.z;
    const len = Math.hypot(dx, dz);
    // Outward normal: perpendicular that points away from the centroid.
    let nx = dz / (len || 1), nz = -dx / (len || 1);
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
    if ((mx - c.x) * nx + (mz - c.z) * nz < 0) { nx = -nx; nz = -nz; }
    return { i, a: p, b: q, len, nx, nz, mx, mz };
  });
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// Bearing (degrees from north, clockwise) of a direction in the room's local
// frame, given the bearing the tech assigned to one reference wall.
export function bearingOf(nx, nz, ref) {
  if (!ref) return null;
  const local = (v) => Math.atan2(v.nx, -v.nz) * 180 / Math.PI;
  const b = ref.bearing + (local({ nx, nz }) - local(ref));
  return ((b % 360) + 360) % 360;
}

export const toCompass = (deg) => deg == null ? null : DIRS[Math.round(deg / 45) % 8];
export const COMPASS = DIRS;

// ---- the calculation ----

export function calculate(job = {}, C = DEFAULTS) {
  const d = { ...C.design, ...(job.design || {}) };
  const dtC = d.coolOutdoor - d.coolIndoor;
  const dtH = d.heatIndoor - d.heatOutdoor;

  const rooms = job.rooms || [];
  const windows = job.windows || [];
  const doors = job.doors || [];
  const share = job.share ?? 1;   // a zone carries its share of the household

  const cool = [], heat = [];
  const line = (arr, group, label, sens, lat = 0) => {
    if (sens || lat) arr.push({ group, label, sensible: sens, latent: lat });
  };

  // Areas from rooms. Each room: area, exteriorWall (ft), height, top (has attic
  // above), ground (sits on slab or crawl).
  let floorArea = 0, volume = 0, grossWall = 0, ceilingArea = 0;
  for (const r of rooms) {
    const a = num(r.area), h = num(r.height) || 8, ext = num(r.exteriorWall);
    floorArea += a;
    volume += a * h;
    grossWall += ext * h;
    if (r.top !== false) ceilingArea += a;
  }

  const winArea = (w) => (num(w.width_in) * num(w.height_in) * (num(w.qty) || 1)) / 144;
  const glassArea = windows.filter((w) => w.orientation !== 'H').reduce((s, w) => s + winArea(w), 0);
  const doorArea = doors.reduce((s, x) => s + winArea(x), 0);
  const netWall = Math.max(0, grossWall - glassArea - doorArea);

  // Walls
  const wall = C.walls[job.wallType] || C.walls.r13;
  line(cool, 'Walls', `${wall.label} · ${Math.round(netWall)} ft²`, netWall * wall.u * (dtC + C.wallSunAdd));
  line(heat, 'Walls', `${wall.label} · ${Math.round(netWall)} ft²`, netWall * wall.u * dtH);

  // Ceiling under attic
  const ceil = C.ceilings[job.ceilingType] || C.ceilings.r30;
  const attic = C.attic[job.roof] || C.attic.dark;
  line(cool, 'Ceiling', `${ceil.label}, ${attic.label.toLowerCase()} roof · ${Math.round(ceilingArea)} ft²`,
    ceilingArea * ceil.u * (dtC + attic.add));
  line(heat, 'Ceiling', `${ceil.label} · ${Math.round(ceilingArea)} ft²`, ceilingArea * ceil.u * dtH);

  // Floor, room by room — a converted garage on slab and a house on a
  // crawlspace each carry their own floor.
  const floorAcc = new Map();
  for (const r of rooms) {
    const key = r.floorType || job.floorType || 'slab';
    const fl = C.floors[key] || C.floors.slab;
    const a = num(r.area), ext = num(r.exteriorWall);
    const acc = floorAcc.get(key) || { fl, area: 0, edge: 0, cool: 0, heat: 0 };
    acc.area += a; acc.edge += ext;
    if (fl.kind === 'slab') acc.heat += ext * fl.edgeF * dtH;
    else if (fl.kind === 'crawl') acc.heat += a * fl.u * dtH * 0.5;   // crawl runs about halfway
    else if (fl.kind === 'garage') { acc.cool += a * fl.u * (dtC + 10); acc.heat += a * fl.u * dtH * 0.7; }
    floorAcc.set(key, acc);
  }
  for (const acc of floorAcc.values()) {
    const what = acc.fl.kind === 'slab' ? `${Math.round(acc.edge)} ft edge` : `${Math.round(acc.area)} ft²`;
    line(cool, 'Floor', `${acc.fl.label} · ${what}`, acc.cool);
    line(heat, 'Floor', `${acc.fl.label} · ${what}`, acc.heat);
  }

  // Glass: conduction + solar, grouped by orientation and type
  const groups = new Map();
  for (const w of windows) {
    const a = winArea(w);
    if (!a) continue;
    const k = `${w.orientation || 'N'}|${w.glass || 'double_clear'}|${w.shading || 'blinds'}`;
    groups.set(k, (groups.get(k) || 0) + a);
  }
  for (const [k, a] of groups) {
    const [o, g, s] = k.split('|');
    const gl = C.glass[g] || C.glass.double_clear;
    const sh = C.shading[s] || C.shading.blinds;
    const solar = a * gl.shgc * (C.solar[o] ?? C.solar.N) * sh.f;
    const label = `${o === 'H' ? 'Skylight' : o} · ${gl.label} · ${Math.round(a)} ft²`;
    line(cool, 'Glass', label, solar + a * gl.u * dtC);
    line(heat, 'Glass', label, a * gl.u * dtH);
  }

  // Doors
  for (const x of doors) {
    const a = winArea(x);
    const t = C.doors[x.type] || C.doors.uninsulated;
    line(cool, 'Doors', `${t.label} · ${Math.round(a)} ft²`, a * t.u * (dtC + C.doorSunAdd));
    line(heat, 'Doors', `${t.label} · ${Math.round(a)} ft²`, a * t.u * dtH);
  }

  // Infiltration
  const inf = C.infiltration[job.tightness] || C.infiltration.average;
  const cfmC = inf.ach * volume / 60;
  const cfmH = cfmC * C.heatAchFactor;
  line(cool, 'Air leakage', `${inf.label} · ${Math.round(cfmC)} CFM`, 1.1 * cfmC * dtC, 0.68 * cfmC * d.grainsDiff);
  line(heat, 'Air leakage', `${inf.label} · ${Math.round(cfmH)} CFM`, 1.1 * cfmH * dtH);

  // Mechanical ventilation, if any
  const vent = num(job.ventCfm) * share;
  line(cool, 'Ventilation', `${Math.round(vent)} CFM fresh air`, 1.1 * vent * dtC, 0.68 * vent * d.grainsDiff);
  line(heat, 'Ventilation', `${Math.round(vent)} CFM fresh air`, 1.1 * vent * dtH);

  // Internal gains (cooling only)
  const bedrooms = num(job.bedrooms);
  const people = (job.people === '' || job.people == null ? bedrooms + 1 : num(job.people)) * share;
  line(cool, 'People', `${+people.toFixed(1)} people`, people * C.people.sensible, people * C.people.latent);
  line(cool, 'Appliances', 'Kitchen and household', C.appliances * share);
  if (job.laundry) line(cool, 'Appliances', 'Laundry inside the house', C.laundry * share);

  // Ducts on top of everything above
  const duct = C.ducts[job.ducts] || C.ducts.attic_sealed;
  const sumS = (arr) => arr.reduce((s, l) => s + l.sensible, 0);
  const sumL = (arr) => arr.reduce((s, l) => s + l.latent, 0);
  const roomS = sumS(cool), roomL = sumL(cool), roomH = sumS(heat);
  const ductLat = job.ducts === 'attic_leaky' ? roomL * C.ductLatentFrac : 0;
  line(cool, 'Ducts', `${duct.label} · +${Math.round(duct.cool * 100)}%`, roomS * duct.cool, ductLat);
  line(heat, 'Ducts', `${duct.label} · +${Math.round(duct.heat * 100)}%`, roomH * duct.heat);

  const sensible = sumS(cool), latent = sumL(cool);
  const total = sensible + latent;
  const heating = sumS(heat);
  const tons = total / 12000;

  return {
    cool, heat, sensible, latent, total, heating, tons,
    shr: total ? sensible / total : 0,
    suggestedTons: suggestSize(total),
    cfm: Math.round(tons * 400),
    floorArea, volume, grossWall, netWall, glassArea, doorArea, ceilingArea,
    sqftPerTon: tons ? floorArea / tons : null,
    glassPct: floorArea ? glassArea / floorArea : null,
    people,
    ballparkTons: floorArea / 400,
    ready: floorArea > 0
  };
}

// Smallest half-ton size that covers at least 95% of the total load. Flags a
// size that would run more than 115% of load as oversized.
export function suggestSize(total) {
  if (!total) return null;
  for (let t = 1.5; t <= 5; t += 0.5) {
    if (t * 12000 >= total * 0.95) {
      return { tons: t, pct: t * 12000 / total, oversized: t * 12000 > total * 1.15 };
    }
  }
  return { tons: 5, pct: 60000 / total, oversized: false, overMax: true };
}

// Split the house into zones (upstairs/downstairs, or parts on different
// foundations). Windows tied to a room go with that room; windows and doors
// entered without a room, and household gains, are shared by wall and floor area.
export function calculateZones(job, zoneOf, C = DEFAULTS) {
  const groups = new Map();
  for (const r of job.rooms || []) {
    const z = zoneOf(r);
    if (!groups.has(z)) groups.set(z, []);
    groups.get(z).push(r);
  }
  if (groups.size < 2) return [];
  const totArea = (job.rooms || []).reduce((s, r) => s + num(r.area), 0) || 1;
  const totWall = (job.rooms || []).reduce((s, r) => s + num(r.exteriorWall) * (num(r.height) || 8), 0) || 1;
  return [...groups].map(([name, rooms]) => {
    const ids = new Set(rooms.map((r) => r.id));
    const area = rooms.reduce((s, r) => s + num(r.area), 0);
    const wall = rooms.reduce((s, r) => s + num(r.exteriorWall) * (num(r.height) || 8), 0);
    const wShare = wall / totWall;
    const windows = (job.windows || []).flatMap((w) =>
      w.roomId ? (ids.has(w.roomId) ? [w] : []) : [{ ...w, qty: (num(w.qty) || 1) * wShare }]);
    const doors = (job.doors || []).map((d) => ({ ...d, qty: (num(d.qty) || 1) * wShare }));
    const r = calculate({ ...job, rooms, windows, doors, share: area / totArea }, C);
    return { name, ...r };
  });
}

export const LABEL = 'Block load estimate — not an ACCA Manual J® calculation';

// ---- cleaning up an AR outline ----
// Tablet tracking drifts and techs double-tap. This removes the usual junk:
// near-duplicate taps, loops where the path crosses itself, spikes, and
// almost-straight corners, then squares walls that are within a few degrees
// of square. Returns the cleaned points and whether anything is still wrong.

const sub = (a, b) => ({ x: a.x - b.x, z: a.z - b.z });
const cross2 = (a, b) => a.x * b.z - a.z * b.x;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function turnDeg(prev, p, next) {
  const a = sub(p, prev), b = sub(next, p);
  const la = Math.hypot(a.x, a.z), lb = Math.hypot(b.x, b.z);
  if (!la || !lb) return 0;
  const cos = Math.max(-1, Math.min(1, (a.x * b.x + a.z * b.z) / (la * lb)));
  return Math.acos(cos) * 180 / Math.PI;          // 0 = straight on, 180 = doubles back
}

function segHit(p1, p2, p3, p4) {
  const d1 = sub(p2, p1), d2 = sub(p4, p3);
  const den = cross2(d1, d2);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross2(sub(p3, p1), d2) / den, u = cross2(sub(p3, p1), d1) / den;
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
  return { x: p1.x + t * d1.x, z: p1.z + t * d1.z };
}

export function findCrossing(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;              // neighbours around the end
      const x = segHit(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]);
      if (x) return { i, j, x };
    }
  }
  return null;
}

export function cleanOutline(input) {
  let pts = input.map((p) => ({ x: p.x, z: p.z }));
  const area0 = polygonArea(pts);

  // 1. Taps within a foot of the one before (including back at the start).
  pts = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1);
  while (pts.length > 3 && dist(pts[0], pts[pts.length - 1]) < 1) pts.pop();

  // 2. Loops: where the outline crosses itself, keep the bigger piece.
  for (let guard = 0; guard < 10 && pts.length > 3; guard++) {
    const c = findCrossing(pts);
    if (!c) break;
    const outer = [...pts.slice(0, c.i + 1), c.x, ...pts.slice(c.j + 1)];
    const loop = [c.x, ...pts.slice(c.i + 1, c.j + 1)];
    pts = polygonArea(outer) >= polygonArea(loop) ? outer : loop;
  }

  // 3. Spikes (path goes out and comes straight back), near-straight corners,
  //    and stubs shorter than 1.5 ft.
  for (let changed = true, guard = 0; changed && guard < 50 && pts.length > 3; guard++) {
    changed = false;
    for (let k = 0; k < pts.length && pts.length > 3; k++) {
      const prev = pts[(k - 1 + pts.length) % pts.length], p = pts[k], next = pts[(k + 1) % pts.length];
      const t = turnDeg(prev, p, next);
      if (t > 150 || t < 22 || (dist(p, next) < 1.5 && t < 60)) { pts.splice(k, 1); changed = true; break; }
    }
    if (!changed) {
      // a short stub between two real turns: merge its two ends into one corner
      for (let k = 0; k < pts.length && pts.length > 3; k++) {
        const q = (k + 1) % pts.length;
        if (dist(pts[k], pts[q]) < 1.5) {
          pts[k] = { x: (pts[k].x + pts[q].x) / 2, z: (pts[k].z + pts[q].z) / 2 };
          pts.splice(q, 1); changed = true; break;
        }
      }
    }
  }

  // 3b. A short angled wall (under 3½ ft) between two walls that are close to
  //     square is almost always a missed corner. Put the real corner back.
  for (let guard = 0; guard < 10 && pts.length > 3; guard++) {
    let fixed = false;
    for (let k = 0; k < pts.length; k++) {
      const n = pts.length, a0 = pts[(k - 1 + n) % n], a = pts[k], b = pts[(k + 1) % n], b1 = pts[(k + 2) % n];
      if (dist(a, b) >= 3.5) continue;
      const d1 = sub(a, a0), d2 = sub(b1, b);
      const ang = Math.abs(Math.atan2(cross2(d1, d2), d1.x * d2.x + d1.z * d2.z)) * 180 / Math.PI;
      if (ang < 70 || ang > 110) continue;
      const den = cross2(d1, d2);
      const t = cross2(sub(b, a0), d2) / den;
      const corner = { x: a0.x + t * d1.x, z: a0.z + t * d1.z };
      const trial = pts.slice(); trial.splice(k, 2, corner);
      if (k === n - 1) { trial.splice(0, 1); }
      if (Math.abs(polygonArea(trial) - polygonArea(pts)) / polygonArea(pts) < 0.05 && !findCrossing(trial)) { pts = trial; fixed = true; break; }
    }
    if (!fixed) break;
  }

  // 4. Square it up: walls within 12° of square to the longest wall get snapped.
  const segs = pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));
  const longest = segs.reduce((m, s) => dist(s.a, s.b) > dist(m.a, m.b) ? s : m, segs[0]);
  const base = Math.atan2(longest.b.z - longest.a.z, longest.b.x - longest.a.x);
  const lines = segs.map((s) => {
    let ang = Math.atan2(s.b.z - s.a.z, s.b.x - s.a.x);
    const rel = ang - base;
    const snapped = Math.round(rel / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(rel - snapped) < 12 * Math.PI / 180) ang = base + snapped;
    return { m: { x: (s.a.x + s.b.x) / 2, z: (s.a.z + s.b.z) / 2 }, d: { x: Math.cos(ang), z: Math.sin(ang) } };
  });
  const squared = pts.map((p, k) => {
    const L1 = lines[(k - 1 + lines.length) % lines.length], L2 = lines[k];
    const den = cross2(L1.d, L2.d);
    if (Math.abs(den) < 0.05) return p;
    const t = cross2(sub(L2.m, L1.m), L2.d) / den;
    return { x: L1.m.x + t * L1.d.x, z: L1.m.z + t * L1.d.z };
  });
  const aSq = polygonArea(squared), aPts = polygonArea(pts);
  if (aPts && Math.abs(aSq - aPts) / aPts < 0.1 && !findCrossing(squared)) pts = squared;

  const round = (v) => Math.round(v * 100) / 100;
  pts = pts.map((p) => ({ x: round(p.x), z: round(p.z) }));
  return {
    points: pts,
    removed: input.length - pts.length,
    areaChange: area0 ? (polygonArea(pts) - area0) / area0 : 0,
    crossing: !!findCrossing(pts),
    ok: pts.length >= 3 && !findCrossing(pts)
  };
}
