// The house interview. One question per screen, plain words, and a
// "Help me decide" walk-through behind every question a tech might guess at.
//
// Answers live in job.a. derive() turns them into the fields calc.js reads, so
// the math never depends on how a question is worded.

const year = (job) => job.a.year;

export const QUESTIONS = [
  {
    id: 'stories',
    title: 'Is the house one story or two?',
    why: 'Upstairs and downstairs get their own load, so you can size two systems if the house needs them.',
    options: [
      { v: '1', label: 'One story', desc: 'Everything is on the ground floor.' },
      { v: '2', label: 'Two story', desc: 'Includes a one-story house with a bonus room or game room upstairs.' }
    ]
  },
  {
    id: 'year',
    title: 'About when was the house built?',
    why: 'Age tells us what is probably in the walls and how leaky the house is. Your later answers win if they are different.',
    options: [
      { v: 'pre75', label: 'Before 1975' },
      { v: '75_89', label: '1975 to 1989' },
      { v: '90_05', label: '1990 to 2005' },
      { v: '06up', label: '2006 or newer' },
      { v: 'unknown', label: 'No idea', desc: 'Ask the homeowner, or check the county appraisal site.' }
    ]
  },
  {
    id: 'sameFoundation',
    title: 'Does the whole house sit on the same kind of foundation?',
    why: 'A floor on a crawlspace loses more heat than a slab. If parts are different, each part gets its own zone.',
    options: [
      { v: 'yes', label: 'Yes, all the same' },
      { v: 'no', label: 'No, part of it is different',
        desc: 'Example: the garage was turned into a room and sits on slab, but the house is pier-and-beam. Or an addition was built on a different foundation.' }
    ]
  },
  {
    id: 'foundation',
    title: (job) => job.a.sameFoundation === 'no' ? 'What does MOST of the house sit on?' : 'What does the house sit on?',
    why: 'You will pick the foundation for the odd rooms when you add them.',
    options: [
      { v: 'slab', label: 'Concrete slab', desc: 'House sits low to the ground. No vents or access door around the bottom of the outside walls. Most DFW homes.' },
      { v: 'crawl', label: 'Crawlspace (pier-and-beam)', desc: 'Vents or a small access door along the bottom of the brick or siding. Floors may feel springy or creak.' },
      { v: 'basement_fin', label: 'Basement, finished', desc: 'Stairs down to living space that is heated and cooled.' },
      { v: 'basement_unfin', label: 'Basement, unfinished', desc: 'Stairs down to storage or mechanical space that is not heated or cooled.' }
    ],
    help: [
      { q: 'Walk around the outside. Look at the bottom of the outside walls, just above the dirt.',
        options: [
          { label: 'I see vents or a small door', go: 1 },
          { label: 'Solid brick or siding all the way down, house sits low', answer: 'slab' }
        ] },
      { q: 'Is there a staircase inside going down below ground level?',
        options: [
          { label: 'Yes', go: 2 },
          { label: 'No', answer: 'crawl' }
        ] },
      { q: 'Is the room down there finished like the rest of the house, with supply vents?',
        options: [
          { label: 'Yes, it is living space', answer: 'basement_fin' },
          { label: 'No, it is storage or equipment', answer: 'basement_unfin' }
        ] }
    ]
  },
  {
    id: 'crawlIns',
    when: (job) => job.a.foundation === 'crawl',
    title: 'Is there insulation under the floor in the crawlspace?',
    why: 'An uninsulated floor over a crawlspace loses a lot of heat in winter.',
    options: [
      { v: 'yes', label: 'Yes', desc: 'Pink, yellow or white batts between the floor joists.' },
      { v: 'no', label: 'No', desc: 'You see bare wood subfloor from below, or the batts have fallen down.' }
    ],
    help: [
      { q: 'Open the crawlspace access door and shine a flashlight at the underside of the floor. What do you see between the wood joists?',
        options: [
          { label: 'Fluffy batts mostly in place', answer: 'yes' },
          { label: 'Bare wood, or batts hanging down or on the ground', answer: 'no' },
          { label: "I can't see in", answer: 'no' }
        ] }
    ]
  },
  {
    id: 'walls',
    title: "What's inside the outside walls?",
    why: 'You can\'t see inside the walls, so use age and wall thickness. When in doubt, pick the one the app suggests.',
    suggest: (job) => ({ pre75: 'none', '75_89': 'r11', '90_05': 'r13', '06up': 'r13' })[year(job)],
    options: [
      { v: 'none', label: 'Nothing', desc: 'Older homes. Outside walls feel cold in winter and hot in summer.' },
      { v: 'r11', label: 'Thin batts (2x4 wall, R-11)', desc: 'Common 1975–1989.' },
      { v: 'r13', label: 'Standard batts (2x4 wall, R-13)', desc: 'Most homes 1990 and newer.' },
      { v: 'r19', label: '2x6 walls (R-19 or R-21)', desc: 'Wall is about 6½" thick at a door jamb.' },
      { v: 'foam', label: 'Spray foam in the walls', desc: 'Only if you know it was foamed, or the homeowner has the paperwork.' }
    ],
    help: [
      { q: 'Measure the wall thickness at an outside door jamb, from inside trim to outside trim.',
        options: [
          { label: 'About 4½ inches', go: 1 },
          { label: 'About 6½ inches', answer: 'r19' },
          { label: "Can't tell", go: 1 }
        ] },
      { q: 'With the breaker off, take the cover off an outlet on an outside wall and shine a light beside the box. What do you see?',
        options: [
          { label: 'Pink, yellow or white fiberglass', go: 2 },
          { label: 'Hard foam or sprayed foam', answer: 'foam' },
          { label: 'Empty space or just the back of the brick', answer: 'none' },
          { label: "Didn't check", go: 2 }
        ] },
      { q: 'About when was the house built?',
        options: [
          { label: 'Before 1975', answer: 'none' },
          { label: '1975 to 1989', answer: 'r11' },
          { label: '1990 or newer', answer: 'r13' }
        ] }
    ]
  },
  {
    id: 'attic',
    title: 'Go in the attic. Where is the insulation?',
    why: 'This is one of the biggest numbers in the load.',
    options: [
      { v: 'floor', label: 'On the attic floor', desc: 'Blown-in or batts lying on top of the ceiling. The attic is hot in summer. Most homes.' },
      { v: 'foam', label: 'Spray foam on the underside of the roof', desc: 'Foam sprayed on the roof decking and rafters. The attic is close to house temperature.' }
    ]
  },
  {
    id: 'atticDepth',
    when: (job) => job.a.attic !== 'foam',
    kind: 'depth',
    title: 'How many inches of attic insulation, and what kind?',
    why: 'Stick a tape measure straight down to the drywall in 3 or 4 spots, away from the attic hatch. Use a typical spot, not the deepest pile.'
  },
  {
    id: 'roof',
    when: (job) => job.a.attic !== 'foam',
    title: 'What does the roof look like?',
    why: 'A dark roof makes the attic much hotter, and that heat comes through the ceiling.',
    options: [
      { v: 'dark', label: 'Dark shingles', desc: 'Black, charcoal, dark brown or dark gray. Most DFW roofs.' },
      { v: 'light', label: 'Light shingles, tile or metal', desc: 'White, tan or light gray shingles, clay or concrete tile, or a metal roof.' }
    ]
  },
  {
    id: 'barrier',
    when: (job) => job.a.attic !== 'foam',
    title: 'Is there shiny foil on the underside of the roof?',
    why: 'A radiant barrier keeps the attic noticeably cooler.',
    options: [
      { v: 'yes', label: 'Yes', desc: 'Looking up from the attic, the roof decking is silver or foil-faced.' },
      { v: 'no', label: 'No', desc: 'Plain wood (OSB or plywood).' }
    ]
  },
  {
    id: 'glass',
    title: 'What are most of the windows?',
    why: 'Windows are usually the biggest single load. You can change this for any one window later.',
    suggest: (job) => ({ pre75: 'single_clear', '75_89': 'single_clear', '90_05': 'double_clear', '06up': 'double_lowe' })[year(job)],
    options: [
      { v: 'single_clear', label: 'Single pane', desc: 'One sheet of glass, often in aluminum frames. Common before 1990.' },
      { v: 'single_tinted', label: 'Single pane, tinted', desc: 'One sheet of glass with a dark tint or film.' },
      { v: 'double_clear', label: 'Double pane, clear', desc: 'Two sheets of glass with a gap, no special coating.' },
      { v: 'double_lowe', label: 'Double pane, low-E', desc: 'Two sheets of glass with a coating. Most windows 2006 and newer, and most replacement windows.' }
    ],
    help: [
      { q: 'Hold a lighter or phone flashlight close to the glass and look at the reflections. How many do you see?',
        options: [
          { label: '2 reflections', answer: 'single_clear' },
          { label: '4 reflections, all the same color', answer: 'double_clear' },
          { label: '4 reflections, one is a different color', answer: 'double_lowe' }
        ] }
    ]
  },
  {
    id: 'shading',
    title: 'What covers most of the windows?',
    why: 'Blinds and shade cut the sun coming in.',
    options: [
      { v: 'none', label: 'Nothing', desc: 'Bare windows, blinds always open.' },
      { v: 'blinds', label: 'Blinds or curtains', desc: 'Most homes.' },
      { v: 'exterior', label: 'Shade outside', desc: 'Solar screens, deep porch or overhang, or big trees shading the west and south sides.' }
    ]
  },
  {
    id: 'tightness',
    title: 'How leaky is the house?',
    why: 'Outside air sneaking in through gaps adds heat and humidity.',
    suggest: (job) => ({ pre75: 'loose', '75_89': 'loose', '90_05': 'average', '06up': 'tight' })[year(job)],
    options: [
      { v: 'tight', label: 'Tight', desc: 'Built 2006 or newer, or recently air-sealed. Doors and windows seal well and you feel no drafts.' },
      { v: 'average', label: 'Average', desc: 'A typical 1990s–2000s house. A little light or draft around a door or two, but windows close tight and there are no obvious gaps.' },
      { v: 'loose', label: 'Leaky', desc: 'Older house. Drafts at windows, doors or outlets, gaps in trim, a fireplace with no damper, or an attic hatch with no seal.' }
    ],
    help: [
      { q: 'Check these. How many are true? (1) You can see daylight around an outside door. (2) You can feel air at outlets on outside walls. (3) Windows rattle or don\'t latch tight. (4) The fireplace damper is missing or won\'t close. (5) The attic hatch is just a board with no seal.',
        options: [
          { label: 'None of them', answer: 'tight' },
          { label: '1 or 2', answer: 'average' },
          { label: '3 or more', answer: 'loose' }
        ] }
    ]
  },
  {
    id: 'ductWhere',
    when: (job) => job.a.attic !== 'foam',
    title: 'Where are most of the ducts?',
    why: 'Ducts in a 140° attic pick up a lot of heat before the air reaches the rooms.',
    options: [
      { v: 'attic', label: 'In the attic', desc: 'Most DFW homes.' },
      { v: 'inside', label: 'Inside the house', desc: 'Between floors, in soffits or chases. You can\'t see them from the attic.' },
      { v: 'crawl', label: 'In the crawlspace', desc: 'Under the floor.' }
    ]
  },
  {
    id: 'ductShape',
    when: (job) => job.a.attic !== 'foam' && job.a.ductWhere === 'attic',
    title: 'What shape are the attic ducts in?',
    why: 'Leaky ducts lose cool air into the attic and pull hot, humid attic air in.',
    options: [
      { v: 'sealed', label: 'Good', desc: 'Joints sealed with mastic (gray paste), insulation intact, flex runs straight and not crushed. Usually less than 15 years old.' },
      { v: 'leaky', label: 'Rough', desc: 'Old duct tape peeling, torn or crushed flex, disconnected runs, thin or missing insulation, or you can feel air blowing at joints.' }
    ],
    help: [
      { q: 'With the system running, walk the main trunk and a few runs. Any of these? Peeling tape, torn jacket, crushed or kinked flex, air blowing at a joint, a run lying loose.',
        options: [
          { label: 'None or one small thing', answer: 'sealed' },
          { label: 'Two or more', answer: 'leaky' }
        ] }
    ]
  },
  {
    id: 'freshAir',
    title: 'Does the house bring in fresh outside air on purpose?',
    why: 'Some newer homes have a duct that pulls outside air into the system. That air has to be cooled and dried too. Most DFW homes do NOT have this. Leaks don\'t count; those were the last question.',
    options: [
      { v: 'none', label: 'No', desc: 'Most homes. No outside air duct into the return or furnace.' },
      { v: 'duct', label: 'Yes, an outside air duct', desc: 'A small duct (usually 6") from a roof or soffit vent into the return plenum, often with a damper.' },
      { v: 'erv', label: 'Yes, a fresh-air machine (ERV/HRV)', desc: 'A separate box in the attic or closet with its own fan, usually labeled ERV or HRV.' }
    ],
    help: [
      { q: 'Look at the return plenum and the duct going into the return side of the unit. Is there a smaller duct coming in from outside (roof, soffit or wall)?',
        options: [
          { label: 'Yes, just a duct', answer: 'duct' },
          { label: 'Yes, it goes to its own box with a fan', answer: 'erv' },
          { label: 'No', answer: 'none' }
        ] }
    ]
  },
  {
    id: 'people',
    title: 'How many people live in the house?',
    why: 'Each person adds heat and moisture.',
    options: ['1', '2', '3', '4', '5', '6', '7', '8'].map((v) => ({ v, label: v === '8' ? '8 or more' : v }))
  },
  {
    id: 'laundry',
    title: 'Is the washer and dryer inside the house?',
    why: 'A dryer inside conditioned space adds heat.',
    options: [
      { v: 'yes', label: 'Yes, inside', desc: 'Laundry room or closet inside the house.' },
      { v: 'no', label: 'No', desc: 'In the garage, or none.' }
    ]
  }
];

// ---- attic depth to R-value ----
export const ATTIC_TYPES = [
  { v: 'blown_fg', label: 'Blown fiberglass', desc: 'Loose, fluffy, white, pink or yellow', rPerIn: 2.5 },
  { v: 'batts', label: 'Fiberglass batts', desc: 'Rolls or blankets, often with paper backing', rPerIn: 3.1 },
  { v: 'cellulose', label: 'Blown cellulose', desc: 'Gray, looks like shredded newspaper', rPerIn: 3.5 },
  { v: 'rockwool', label: 'Rock wool', desc: 'Gray-brown or greenish, older homes', rPerIn: 3.0 }
];

export function atticR(a) {
  const t = ATTIC_TYPES.find((x) => x.v === a.atticType) || ATTIC_TYPES[0];
  return Math.round((Number(a.atticInches) || 0) * t.rPerIn);
}

export function ceilingKey(r) {
  if (r < 5) return 'r0';
  if (r < 15) return 'r11';
  if (r < 25) return 'r19';
  if (r < 34) return 'r30';
  if (r < 44) return 'r38';
  return 'r49';
}

export const R_GUIDE = 'R-19 ≈ 7½" blown fiberglass · R-30 ≈ 12" blown fiberglass or 10" batts · R-38 ≈ 15" blown fiberglass';

// ---- answers to calc fields ----
export function derive(job) {
  const a = job.a || {};
  const foundation = a.foundation === 'crawl' ? (a.crawlIns === 'yes' ? 'crawl_r19' : 'crawl_r0') : (a.foundation || 'slab');
  const foam = a.attic === 'foam';
  return {
    floorType: foundation,
    wallType: ({ none: 'frame_r0', r11: 'r11', r13: 'r13', r19: 'r19', foam: 'r21' })[a.walls] || 'r13',
    ceilingType: foam ? 'r19' : a.atticNone ? 'r0' : (a.atticInches > 0 ? ceilingKey(atticR(a)) : 'r19'),
    roof: foam ? 'foam' : a.barrier === 'yes' ? 'barrier' : a.roof === 'light' ? 'light' : 'dark',
    tightness: a.tightness || 'average',
    ducts: foam ? 'foam_attic'
      : a.ductWhere === 'inside' ? 'conditioned'
      : a.ductWhere === 'crawl' ? 'crawl'
      : a.ductShape === 'sealed' ? 'attic_sealed' : 'attic_leaky',
    defGlass: a.glass || 'double_clear',
    defShading: a.shading || 'blinds',
    ventCfm: ({ none: 0, duct: 50, erv: 80 })[a.freshAir] ?? 0,
    people: a.people ? Number(a.people) : '',
    laundry: a.laundry ? a.laundry === 'yes' : true
  };
}

export const visible = (job) => QUESTIONS.filter((q) => !q.when || q.when(job));
export const titleOf = (q, job) => typeof q.title === 'function' ? q.title(job) : q.title;

export function answerText(q, job) {
  const a = job.a || {};
  if (q.kind === 'depth') {
    if (a.atticNone) return 'None';
    if (!(a.atticInches > 0)) return null;
    const t = ATTIC_TYPES.find((x) => x.v === a.atticType) || ATTIC_TYPES[0];
    return `${a.atticInches}" ${t.label.toLowerCase()} ≈ R-${atticR(a)}`;
  }
  const o = q.options.find((x) => x.v === a[q.id]);
  return o ? o.label : null;
}
