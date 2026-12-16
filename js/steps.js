// Every section is a walk-through: one thing at a time, in plain words.
// sectionSteps() builds the list fresh from the job each time, so adding a
// room or answering "two story" changes what comes next.

import { DEFAULTS as C, COMPASS } from './calc.js';
import { QUESTIONS, visible, titleOf, answerText, atticR } from './questions.js';

export const SECTIONS = [
  { id: 'job', title: 'Job info' },
  { id: 'house', title: 'The house' },
  { id: 'rooms', title: 'Rooms' },
  { id: 'windows', title: 'Windows' },
  { id: 'doors', title: 'Outside doors' }
];

const filled = (v) => v !== undefined && v !== null && v !== '';
const uid = () => Math.random().toString(36).slice(2, 9);

export function newRoom(job) {
  const r = { id: uid(), name: '', height: '', level: 'down' };
  job.rooms.push(r);
  job.roomsDone = false;
  return r;
}

export function newWindow(job, from) {
  const w = { id: uid(), roomId: from?.roomId ?? null, roomSet: !!from?.roomId, qty: '', width_in: '', height_in: '',
    shading: job.a.shading || 'blinds', glass: job.a.glass || 'double_clear' };
  job.windows.push(w);
  job.windowsDone = false;
  return w;
}

const roomName = (r) => r?.name || 'this room';
const twoStory = (job) => job.a.stories === '2';
const mixed = (job) => job.a.sameFoundation === 'no';

export function sectionSteps(sec, job, env) {
  if (sec === 'job') return [
    { key: 'job:customer', kind: 'text', title: "Let's start with the customer's name.", why: 'This goes on the report.',
      get: () => job.customer, set: (v) => { job.customer = v; } },
    { key: 'job:address', kind: 'text', title: "What's the address?", why: 'Street, city and ZIP.',
      get: () => job.address, set: (v) => { job.address = v; } },
    { key: 'job:jobNumber', kind: 'text', title: "What's the job number?", why: 'From FSA, so the report matches the ticket.',
      inputmode: 'numeric', get: () => job.jobNumber, set: (v) => { job.jobNumber = v; } }
  ];

  if (sec === 'house') return visible(job).map((q) => ({
    key: 'house:' + q.id, q,
    kind: q.kind === 'depth' ? 'depth' : 'choice',
    title: titleOf(q, job), why: q.why, options: q.options, help: q.help, suggest: q.suggest?.(job),
    get: () => q.kind === 'depth' ? (job.a.atticInches > 0 || job.a.atticNone ? job.a.atticInches : undefined) : job.a[q.id],
    set: (v) => { job.a[q.id] = v; }
  }));

  if (sec === 'rooms') return roomSteps(job, env);
  if (sec === 'windows') return windowSteps(job, env);

  if (sec === 'doors') {
    const s = [{
      key: 'doors:count', kind: 'number', title: 'How many solid outside doors are there?',
      why: 'Front door, back door, and the door from the house into the garage. Glass sliders and French doors go in the window list instead.',
      quick: [0, 1, 2, 3, 4, 5].map((n) => [n, String(n)]),
      get: () => job.doorCount, set: (v) => { job.doorCount = Number(v); }
    }];
    if (Number(job.doorCount) > 0) s.push({
      key: 'doors:type', kind: 'choice', title: 'What are most of the outside doors?',
      why: 'Knock on it. A hollow, thin sound is an uninsulated door.',
      options: [
        { v: 'uninsulated', label: 'Wood or hollow metal', desc: 'Most older doors. Feels warm in summer.' },
        { v: 'insulated', label: 'Insulated steel or fiberglass', desc: 'Solid, heavy, usually with a magnetic weatherstrip.' }
      ],
      get: () => job.doorType, set: (v) => { job.doorType = v; }
    });
    return s;
  }
  return [];
}

function roomSteps(job, env) {
  const s = [];
  if (!job.rooms.length) {
    s.push({ key: 'rooms:start', kind: 'action', title: "Now let's go room by room.",
      why: 'Every room that is heated and cooled counts. Closets, halls and small baths can be lumped into the room next to them. Start with the biggest room.',
      actions: [{ label: 'Add the first room', go: () => 'room:' + newRoom(job).id + ':name' }],
      get: () => undefined, count: false });
    return s;
  }
  job.rooms.forEach((r, i) => {
    const n = roomName(r);
    const p = `room:${r.id}:`;
    s.push({ key: p + 'name', kind: 'text', room: r, title: `Room ${i + 1}: what do you call it?`,
      why: 'Use whatever the homeowner calls it.',
      quick: ['Living room', 'Kitchen', 'Dining', 'Master bedroom', 'Bedroom', 'Game room', 'Office', 'Converted garage', 'Halls and baths'].map((x) => [x, x]),
      get: () => r.name, set: (v) => { r.name = v; } });

    if (env.arOk && !r.points) s.push({ key: p + 'method', kind: 'choice', room: r,
      title: `How do you want to measure the ${n}?`,
      why: 'The camera measures the floor and windows for you. Typing works on any tablet.',
      options: [
        { v: 'ar', label: 'Use the tablet camera (AR)', desc: 'Tap the floor corners, then the window corners.' },
        { v: 'manual', label: 'Type in the measurements', desc: 'Use a tape or laser.' }
      ],
      get: () => r.method, set: (v) => { r.method = v; }, after: (v) => v === 'ar' ? env.runAR(r) : null });

    if (r.points) {
      s.push({ key: p + 'plan', kind: 'plan', room: r, title: `Check the ${n}'s outline.`,
        why: 'Tap a wall to switch it: red = outside wall, gray dashed = inside wall. Then tell me which way wall ① faces, so every window gets its direction.',
        get: () => r.refBearing, set: (v) => { r.refBearing = Number(v); } });
    } else if (r.method !== 'ar') {
      s.push({ key: p + 'size', kind: 'fields', room: r, title: `How big is the ${n}? Measure the floor, wall to wall.`,
        why: 'L-shaped room? Measure the two parts as separate rooms, like "Living room front" and "Living room back".',
        fields: [{ f: 'len', label: 'Length', unit: 'ft' }, { f: 'wid', label: 'Width', unit: 'ft' }],
        get: () => filled(r.len) && filled(r.wid) ? r : undefined,
        set: (v) => { r.len = Number(v.len); r.wid = Number(v.wid); r.area = Math.round(r.len * r.wid); } });

      const L = Number(r.len) || 0, W = Number(r.wid) || 0;
      const quick = [[0, 'No outside walls (inside room)']];
      if (L && W) {
        const long = Math.max(L, W), short = Math.min(L, W);
        quick.push([long, `One long wall (${long} ft)`], [short, `One short wall (${short} ft)`],
          [long + short, `A corner: one long + one short (${long + short} ft)`],
          [2 * long + short, `Three walls (${2 * long + short} ft)`], [2 * (long + short), `All four walls (${2 * (long + short)} ft)`]);
      }
      s.push({ key: p + 'ext', kind: 'number', room: r, unit: 'ft', title: `Which of the ${n}'s walls touch the outside?`,
        why: 'Only count walls with the outdoors, or the garage, on the other side. Walls between rooms don\'t count.',
        quick, get: () => r.exteriorWall, set: (v) => { r.exteriorWall = Number(v); } });
    }

    if (r.method !== 'ar' || r.points) s.push({ key: p + 'height', kind: 'number', room: r, unit: 'ft',
      title: `How tall is the ceiling in the ${n}?`,
      why: 'Vaulted? Use the middle: halfway between the low side and the peak.',
      quick: [[8, '8 ft'], [9, '9 ft'], [10, '10 ft'], [12, '12 ft']],
      get: () => r.height, set: (v) => { r.height = Number(v); } });

    if (twoStory(job)) s.push({ key: p + 'level', kind: 'choice', room: r, title: `Is the ${n} upstairs or downstairs?`,
      options: [{ v: 'down', label: 'Downstairs' }, { v: 'up', label: 'Upstairs' }],
      get: () => r.levelSet ? r.level : undefined,
      set: (v) => { r.level = v; r.levelSet = true; if (r.topSet !== true) r.top = v === 'up'; } });

    if (twoStory(job) && r.level === 'up') s.push({ key: p + 'under', kind: 'choice', room: r, title: `What's under the ${n}?`,
      why: 'A room over the garage gets hot and cold from below.',
      options: [{ v: 'living', label: 'Living space' }, { v: 'garage', label: 'The garage' }],
      get: () => r.under, set: (v) => { r.under = v; } });

    if (mixed(job) && r.level !== 'up') s.push({ key: p + 'foundation', kind: 'choice', room: r,
      title: `What does the ${n} sit on?`,
      why: 'A converted garage is almost always on slab, even when the house is pier-and-beam.',
      options: [{ v: 'slab', label: 'Slab' }, { v: 'crawl', label: 'Crawlspace' },
        { v: 'basement_fin', label: 'Finished basement' }, { v: 'basement_unfin', label: 'Unfinished basement' }],
      get: () => r.foundation, set: (v) => { r.foundation = v; } });

    s.push({ key: p + 'top', kind: 'choice', room: r, title: `Is the attic right above the ${n}?`,
      why: 'If another room is upstairs over it, the ceiling doesn\'t take heat from the attic.',
      options: [{ v: 'yes', label: 'Yes, attic above' }, { v: 'no', label: 'No, a room is above it' }],
      get: () => r.topSet ? (r.top ? 'yes' : 'no') : undefined,
      set: (v) => { r.top = v === 'yes'; r.topSet = true; } });
  });

  s.push({ key: 'rooms:more', kind: 'action', title: 'Is there another room?',
    why: `${job.rooms.length} room${job.rooms.length > 1 ? 's' : ''} so far. Every heated and cooled room should be on the list.`,
    actions: [
      { label: 'Add another room', go: () => 'room:' + newRoom(job).id + ':name' },
      { label: "That's every room", primary: true, go: () => { job.roomsDone = true; return null; } }
    ],
    get: () => job.roomsDone ? 'done' : undefined });
  return s;
}

function windowSteps(job, env) {
  const s = [];
  if (!job.windows.length) {
    s.push({ key: 'win:start', kind: 'action', title: "Next, the windows.",
      why: 'Go room by room. Windows that are the same size and face the same way in one room can be counted together. Glass sliders and French doors count as windows.',
      actions: [{ label: 'Add the first window', go: () => 'win:' + newWindow(job).id + ':room' }],
      get: () => undefined, count: false });
    return s;
  }
  job.windows.forEach((w, i) => {
    const p = `win:${w.id}:`;
    const room = job.rooms.find((r) => r.id === w.roomId);
    const auto = env.autoFacing(w);
    s.push({ key: p + 'room', kind: 'choice', win: w, title: `Window ${i + 1}: which room is it in?`,
      options: [...job.rooms.map((r) => ({ v: r.id, label: r.name || 'Unnamed room' })), { v: 'none', label: 'Not in the list' }],
      get: () => w.roomSet || w.segIndex != null ? (w.roomId || 'none') : undefined,
      set: (v) => { w.roomId = v === 'none' ? null : v; w.roomSet = true; } });

    if (!auto) s.push({ key: p + 'faces', kind: 'choice', win: w, cols: 4,
      title: `Which way does this ${room ? room.name + ' ' : ''}window face?`,
      why: 'Stand inside and look out the window. The direction you are looking is the way it faces. The tablet\'s compass app or Google Maps will tell you.',
      options: [...COMPASS.map((d) => ({ v: d, label: d })), { v: 'H', label: 'Skylight' }],
      help: [{ q: 'No compass? Use the sun. Which is true for this window?',
        options: [
          { label: 'Sun comes in during the morning', answer: 'E' },
          { label: 'Sun comes in during the afternoon', answer: 'W' },
          { label: 'Sun most of the day', answer: 'S' },
          { label: 'Never gets direct sun', answer: 'N' }
        ] }],
      get: () => w.facesSet ? w.orientation : undefined,
      set: (v) => { w.orientation = v; w.orientAuto = false; w.facesSet = true; } });

    s.push({ key: p + 'size', kind: 'fields', win: w, title: 'How big is the window?',
      why: 'Measure the glass and sash, frame edge to frame edge, in inches. A typical bedroom window is about 36 wide by 60 tall.',
      fields: [{ f: 'width_in', label: 'Width', unit: 'in' }, { f: 'height_in', label: 'Height', unit: 'in' }],
      get: () => filled(w.width_in) && filled(w.height_in) ? w : undefined,
      set: (v) => { w.width_in = Number(v.width_in); w.height_in = Number(v.height_in); } });

    s.push({ key: p + 'qty', kind: 'number', win: w, title: 'How many windows exactly like this one?',
      why: 'Same size, same room, facing the same way. Saves you from entering each one.',
      quick: [1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]),
      get: () => w.qty, set: (v) => { w.qty = Number(v); } });

    const houseGlass = job.a.glass || 'double_clear';
    s.push({ key: p + 'glass', kind: 'choice', win: w, title: 'What kind of glass is it?',
      why: `You said most windows are ${(C.glass[houseGlass]?.label || '').toLowerCase()}. Pick that unless this one is different.`,
      suggest: houseGlass,
      options: Object.entries(C.glass).map(([v, g]) => ({ v, label: g.label })),
      get: () => w.glassSet ? w.glass : undefined,
      set: (v) => { w.glass = v; w.glassSet = true; } });
  });

  const last = job.windows[job.windows.length - 1];
  s.push({ key: 'win:more', kind: 'action', title: 'Any more windows?',
    why: `${job.windows.reduce((n, w) => n + (Number(w.qty) || 1), 0)} windows so far.`,
    actions: [
      { label: 'Add another window in the same room', go: () => 'win:' + newWindow(job, last).id + (last?.roomId ? ':faces' : ':room') },
      { label: 'Add a window in a different room', go: () => 'win:' + newWindow(job).id + ':room' },
      { label: "That's every window", primary: true, go: () => { job.windowsDone = true; return null; } }
    ],
    get: () => job.windowsDone ? 'done' : undefined });
  return s;
}

export function sectionStatus(sec, job, env) {
  const steps = sectionSteps(sec, job, env).filter((s) => s.count !== false);
  const done = steps.filter((s) => filled(s.get())).length;
  const skipped = steps.filter((s) => !filled(s.get()) && job.skipped?.[s.key]).length;
  return { total: steps.length, done, skipped, complete: steps.length > 0 && done === steps.length };
}

export { filled };
