import assert from 'node:assert/strict';
import { calculate, polygonArea, segments, bearingOf, toCompass } from './js/calc.js';
let ars = null;
try { ({ calculate: ars } = await import('/tmp/ars-calc.mjs')); } catch {}

// Geometry
const sq = [{x:0,z:0},{x:10,z:0},{x:10,z:20},{x:0,z:20}];
assert.equal(polygonArea(sq), 200);
const segs = segments(sq);
assert.equal(segs[0].len, 10);
// segment 0 runs along z=0, centroid at z=10 → outward normal points -z
assert.ok(segs[0].nz < 0);
// Tell it segment 0 faces north (0°); segment 1 (x=10, normal +x) should be east
const ref = { nx: segs[0].nx, nz: segs[0].nz, bearing: 0 };
assert.equal(toCompass(bearingOf(segs[1].nx, segs[1].nz, ref)), 'E');
assert.equal(toCompass(bearingOf(segs[2].nx, segs[2].nz, ref)), 'S');
assert.equal(toCompass(bearingOf(segs[3].nx, segs[3].nz, ref)), 'W');

// Reference house: 2,000 ft² one-storey DFW slab, 8 ft, 190 ft perimeter,
// 300 ft² double clear glass split evenly, R-13, R-30, 3 bed.
const win = (o) => ({ orientation: o, glass: 'double_clear', shading: 'blinds', width_in: 36, height_in: 60, qty: 5 }); // 75 ft²
const job = {
  rooms: [{ area: 2000, exteriorWall: 190, height: 8 }],
  windows: ['N','E','S','W'].map(win),
  doors: [{ type: 'uninsulated', width_in: 36, height_in: 80, qty: 2 }],
  wallType: 'r13', ceilingType: 'r30', floorType: 'slab', roof: 'dark',
  tightness: 'average', ducts: 'attic_sealed', bedrooms: 3
};
const r = calculate(job);
for (const l of r.cool) console.log('C', l.group.padEnd(12), l.label.padEnd(48), Math.round(l.sensible), Math.round(l.latent));
console.log(`cool total ${Math.round(r.total)} (${r.tons.toFixed(2)} t, SHR ${r.shr.toFixed(2)}, ${Math.round(r.sqftPerTon)} ft²/t) suggest ${r.suggestedTons.tons} t; heat ${Math.round(r.heating)}`);

// Same house on the ARS worksheet
const toArs = (o) => ({ kind:'window', orientation: o==='N'?'north':o==='S'?'south':'east_west', glass_type:'double_clear', width_in:36, height_in:60, qty:5 });
const a = ars && ars({ openings: [...['N','E','S','W'].map(toArs), {kind:'door', door_type:'uninsulated', width_in:36, height_in:80, qty:2}],
  gross_wall_area: 1520, wall_type:'r13', ceiling_type:'r30', ceiling_area:2000, floor_type:'slab', floor_area:2000, bedrooms:3 });
if (a) console.log(`ARS sheet ${Math.round(a.total)} (${a.tons.toFixed(2)} t)`);
assert.ok(r.tons > 1.8 && r.tons < 3.5, 'reference house in a sane range');
if (a) assert.ok(r.tons < a.tons, 'tighter than the 1.83 sheet');

// Empty job doesn't throw
assert.equal(calculate({}).ready, false);
console.log('all tests pass');

// Zones: converted garage on slab, house on crawl — zone totals ≈ whole house
import { calculateZones } from './js/calc.js';
const zjob = { ...job, floorType: 'crawl_r0', rooms: [
  { id: 'a', area: 1600, exteriorWall: 150, height: 8 },
  { id: 'b', area: 400, exteriorWall: 40, height: 8, floorType: 'slab' } ] };
const whole = calculate(zjob);
const zones = calculateZones(zjob, (r) => r.floorType || 'main');
const sum = zones.reduce((s, z) => s + z.total, 0);
console.log('zones', zones.map((z) => `${z.name} ${z.tons.toFixed(2)}t`).join(', '), 'whole', whole.tons.toFixed(2));
// ducts are a % of each zone, so the sum matches within a few percent
assert.ok(Math.abs(sum - whole.total) / whole.total < 0.03);
assert.ok(whole.cool.some((l) => l.label.startsWith('Crawlspace')) || whole.heat.some((l) => l.label.startsWith('Crawlspace')));
console.log('zone tests pass');
