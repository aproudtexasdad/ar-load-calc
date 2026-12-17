import { cleanOutline, polygonArea, findCrossing } from './js/calc.js';
// 22x15 room, slightly crooked taps, a spike at the top, and two extra taps that loop back across the start wall
const messy = [
  {x:0,z:15},{x:19,z:15.2},{x:21.6,z:14.2},{x:21.9,z:0.3},{x:11,z:0},{x:10.9,z:-2.4},{x:10.8,z:0.05},{x:0.2,z:0.2},
  {x:-0.1,z:14.9},{x:17,z:14.6},{x:4,z:15.6}
];
console.log('messy area', polygonArea(messy).toFixed(0), 'crossing', !!findCrossing(messy));
const r = cleanOutline(messy);
console.log(r.points, 'area', polygonArea(r.points).toFixed(0), 'ok', r.ok);
// a clean rectangle should come back unchanged in size
const rect = [{x:0,z:0},{x:20,z:0.3},{x:20.2,z:15},{x:0.1,z:14.8}];
const c = cleanOutline(rect); console.log('rect', c.points.length, polygonArea(c.points).toFixed(1), polygonArea(rect).toFixed(1));
