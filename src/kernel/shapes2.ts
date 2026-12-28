import type { ShapeDef } from './shapes';
// The second shelf of the maker library: linear motion, more drives, extrusion, panel cutouts, cable management and
// camera parts. Built in mechparts2.ts.
type F = ShapeDef['fields'][0];
const lib = (sec: string, label: string, color: string, about: string, rest: Partial<ShapeDef>): ShapeDef => ({
  label,
  color,
  maker: true,
  shelf: false,
  lib: sec,
  about,
  params: {},
  fields: [],
  ...rest,
});
const M = (key = 'm', label = 'Screws, M', min = 0): F => [key, label, min, 30];
const GAP: F = ['gap', 'Printing gap', 0, 2];
const MOUNT_CHOICE =
  'choice:k=Pentax K,m42=M42 screw,ef=Canon EF,f=Nikon F,e=Sony E,x=Fujifilm X,mft=Micro Four Thirds,rf=Canon RF,z=Nikon Z,l=Leica L,efm=Canon EF-M';

export const SHAPES2: Record<string, ShapeDef> = {
  // ---- linear motion
  rodclamp: lib(
    'Linear motion',
    'Rod clamp',
    '#5f7f99',
    'Holds a smooth rod (8 mm by default) at a set height, squeezed shut by a screw.',
    {
      params: { bore: 8, gap: 0.1, w: 12, t: 4, h: 15, base: 42, m: 3, cm: 3 },
      x: 'base',
      y: 'w',
      z: 'h',
      fields: [
        ['bore', 'Rod', 1],
        GAP,
        ['w', 'Length along the rod', 2],
        ['t', 'Wall', 0.8],
        ['h', 'Centre height', 1],
        ['base', 'Base length', 2],
        M('m', 'Base screws, M (0 for none)'),
        M('cm', 'Clamp screw, M (0 for none)'),
      ],
    },
  ),
  lmholder: lib(
    'Linear motion',
    'LM8UU bearing holder',
    '#4e6f8a',
    'Grips an LM8UU linear bearing (8 × 15 × 24 mm) on a screw-down base.',
    {
      params: { bearing: 'lm8uu', gap: 0.1, t: 3, h: 13, base: 48, m: 3, cm: 3 },
      x: 'base',
      z: 'h',
      fields: [
        ['bearing', 'Bearing', undefined, undefined, 'choice:lm8uu=LM8UU'],
        GAP,
        ['t', 'Wall', 0.8],
        ['h', 'Centre height', 1],
        ['base', 'Base length', 2],
        M('m', 'Base screws, M (0 for none)'),
        M('cm', 'Clamp screw, M (0 for none)'),
      ],
    },
  ),
  t8mount: lib(
    'Linear motion',
    'T8 nut mount',
    '#3f6079',
    'A plate that takes the flange nut of a T8 lead screw (22 mm flange, M3 screws on a 16 mm circle).',
    {
      params: { w: 26, t: 5, hole: 10.5, m: 3 },
      x: 'w',
      z: 't',
      fields: [
        ['w', 'Width', 26],
        ['t', 'Thickness', 1],
        ['hole', 'Centre hole', 0.5],
        M('m', 'Mounting screws, M (0 for none)'),
      ],
    },
  ),
  mgn12: lib(
    'Linear motion',
    'MGN12 rail and carriage',
    '#6c8aa3',
    'The MGN12 rail, the outline of its H block for fitting parts to, or a plate that bolts onto the block.',
    {
      params: { style: 'plate', h: 200, w: 40, d: 50, t: 5 },
      fields: [
        ['style', 'Piece', undefined, undefined, 'choice:plate=Carriage plate,block=Block outline,rail=Rail'],
        ['h', 'Rail length', 25],
        ['w', 'Plate width', 28],
        ['d', 'Plate length', 28],
        ['t', 'Plate thickness', 1],
      ],
    },
  ),
  // ---- more drives
  worm: lib(
    'Gears and motion',
    'Worm',
    '#b77a2c',
    'A screw that turns a worm wheel of the same module: a big slow-down that holds its place.',
    {
      params: { module: 1.5, starts: 1, w: 16, h: 24, bore: 5 },
      x: 'w',
      z: 'h',
      fields: [
        ['module', 'Module', 0.3, 10],
        ['starts', 'Starts', 1, 6, 'int'],
        ['w', 'Pitch width', 3],
        ['h', 'Length', 1],
        ['bore', 'Centre hole', 0],
      ],
    },
  ),
  wormwheel: lib(
    'Gears and motion',
    'Worm wheel',
    '#a86b20',
    'The gear a worm turns, its teeth leaning at the worm’s lead angle.',
    {
      params: { teeth: 30, module: 1.5, h: 8, wormw: 16, starts: 1, bore: 5 },
      z: 'h',
      fields: [
        ['teeth', 'Teeth', 8, 200, 'int'],
        ['module', 'Module', 0.3, 10],
        ['h', 'Face width', 1],
        ['wormw', 'Worm pitch width', 3],
        ['starts', 'Worm starts', 1, 6, 'int'],
        ['bore', 'Centre hole', 0],
      ],
    },
  ),
  bevelgear: lib(
    'Gears and motion',
    'Bevel gear',
    '#99601c',
    'Turns a drive through a right angle with its mate. Set both gears’ tooth counts.',
    {
      params: { teeth: 20, mate: 20, module: 1.5, h: 5, bore: 5 },
      fields: [
        ['teeth', 'Teeth', 6, 200, 'int'],
        ['mate', 'Mating gear teeth', 6, 200, 'int'],
        ['module', 'Module', 0.3, 10],
        ['h', 'Face width', 0.5],
        ['bore', 'Centre hole', 0],
      ],
    },
  ),
  geneva: lib(
    'Gears and motion',
    'Geneva drive',
    '#8a5718',
    'Turns steady spinning into a step at a time: one slot per turn, locked still between steps.',
    {
      params: { style: 'wheel', slots: 4, w: 40, pin: 4, h: 5, gap: 0.3, bore: 5 },
      z: 'h',
      fields: [
        ['style', 'Piece', undefined, undefined, 'choice:wheel=Star wheel,drive=Drive with pin'],
        ['slots', 'Slots', 3, 12, 'int'],
        ['w', 'Centre distance', 5],
        ['pin', 'Pin width', 0.5],
        ['h', 'Thickness', 0.5],
        ['gap', 'Moving gap', 0, 2],
        ['bore', 'Centre hole', 0],
      ],
    },
  ),
  idler: lib(
    'Gears and motion',
    'Belt idler',
    '#7e8a4a',
    'A pulley the belt runs round, with a ball bearing pressed in. Smooth, or with GT2 teeth.',
    {
      params: { style: 'smooth', bearing: '623', belt: 6, gap: 0.05, w: 14, teeth: 30 },
      fields: [
        ['style', 'Face', undefined, undefined, 'choice:smooth=Smooth,toothed=GT2 teeth'],
        [
          'bearing',
          'Bearing',
          undefined,
          undefined,
          'choice:623=623 (3 × 10 × 4 mm),625=625 (5 × 16 × 5 mm),608=608 (8 × 22 × 7 mm)',
        ],
        ['belt', 'Belt width', 1],
        ['gap', 'Press fit (less is tighter)', -0.2, 1],
        ['w', 'Smooth face width', 1],
        ['teeth', 'GT2 teeth', 12, 120, 'int'],
      ],
    },
  ),
  tensioner: lib(
    'Gears and motion',
    'Belt tensioner',
    '#6f7a3f',
    'A slotted plate for an idler’s bolt, pulled along by a screw to tighten the belt.',
    {
      params: { m: 3, travel: 12, w: 12, t: 5, sm: 3 },
      fields: [
        M('m', 'Idler bolt, M', 1),
        ['travel', 'Travel', 1],
        ['w', 'Width', 2],
        ['t', 'Thickness', 1],
        M('sm', 'Pull screw, M', 1),
      ],
    },
  ),
  sprocket: lib(
    'Gears and motion',
    'Chain sprocket',
    '#6b5a43',
    'For ANSI roller chain (25, 35, 40, 41). Pitch circle and tips by ASME B29.1; simplified teeth.',
    {
      params: { chain: '25', teeth: 15, gap: 0.2, bore: 5, hub: 4 },
      fields: [
        [
          'chain',
          'Chain',
          undefined,
          undefined,
          'choice:25=ANSI 25 (1/4 in),35=ANSI 35 (3/8 in),40=ANSI 40 (1/2 in),41=ANSI 41 (1/2 in light)',
        ],
        ['teeth', 'Teeth', 9, 120, 'int'],
        GAP,
        ['bore', 'Centre hole', 0],
        ['hub', 'Hub length', 0],
      ],
    },
  ),
  // ---- aluminium extrusion
  vslot: lib(
    'Extrusion',
    'V-slot extrusion',
    '#a9b4bd',
    'OpenBuilds V-Slot 2020 or 2040 profile, for laying out frames. Geometry from OpenBuilds (CC BY-SA 4.0).',
    {
      params: { size: '2020', h: 100, bore: 4.6 },
      z: 'h',
      fields: [
        ['size', 'Size', undefined, undefined, 'choice:2020=20 × 20,2040=20 × 40'],
        ['h', 'Length', 1],
        ['bore', 'Centre hole', 0, 7],
      ],
    },
  ),
  tnut: lib(
    'Extrusion',
    'Slide-in T-nut',
    '#8f9aa3',
    'Printed nut for 20 series slots: a hex pocket for a steel nut, or a tapped hole.',
    {
      params: { m: 5, h: 10, gap: 0.15, style: 'pocket' },
      fields: [
        M('m', 'Screw, M', 1),
        ['h', 'Length', 2],
        GAP,
        ['style', 'Nut', undefined, undefined, 'choice:pocket=Pocket for a hex nut,tapped=Tapped hole'],
      ],
    },
  ),
  extbracket: lib(
    'Extrusion',
    'Extrusion corner bracket',
    '#77838c',
    'A 90° bracket for 20 series extrusion, with a key that sits in the slot to square it up.',
    {
      params: { w: 20, t: 4, holes: 1, m: 5, key: 'yes' },
      fields: [
        ['w', 'Leg length', 5],
        ['t', 'Thickness', 1],
        ['holes', 'Holes per leg', 1, 6, 'int'],
        M('m', 'Screws, M', 1),
        ['key', 'Slot key', undefined, undefined, 'choice:yes=Yes,no=No'],
      ],
    },
  ),
  // ---- panel cutouts (holes)
  panelcut: lib(
    'Panel cutouts',
    'Panel cutout',
    '#4a90c2',
    'A hole for a part in a panel: buttons, rockers, USB-C, screens and fan grilles, at the makers’ sizes.',
    {
      hole: true,
      sink: true,
      params: { kind: 'rocker', h: 3, t: 2, gap: 0.1, size: 12, flat: 11, d: 10, r: 0, fan: '40' },
      fields: [
        [
          'kind',
          'For',
          undefined,
          undefined,
          'choice:round=Round hole (button or barrel jack),dflat=Round with a flat,rect=Rectangle,rocker=Rocker switch (snap-in),kcd1=KCD1 rocker switch,usbc=USB-C socket,oled096=0.96 in OLED window,lcd1602=16×2 LCD window and screws,fan=Fan grille and screws',
        ],
        ['h', 'Depth', 0.1],
        ['t', 'Panel thickness (rockers)', 0.1],
        ['gap', 'Extra room', 0, 3],
        ['size', 'Hole size or width', 0.5],
        ['flat', 'Across the flat', 0.5],
        ['d', 'Rectangle height', 0.5],
        ['r', 'Corner or border', 0],
        [
          'fan',
          'Fan',
          undefined,
          undefined,
          'choice:40=40 mm,50=50 mm,60=60 mm,80=80 mm,92=92 mm,120=120 mm,140=140 mm',
        ],
      ],
    },
  ),
  // ---- cable management
  dragchain: lib(
    'Cable management',
    'Drag chain link',
    '#3d3d45',
    'Print as many as you need: each link’s pins snap into the next, and the cables run inside.',
    {
      params: { w: 15, ih: 10, pitch: 20, t: 1.6, pin: 3, gap: 0.25 },
      fields: [
        ['w', 'Inside width', 2],
        ['ih', 'Inside height', 2],
        ['pitch', 'Link length', 4],
        ['t', 'Wall', 0.8],
        ['pin', 'Pin width', 1],
        ['gap', 'Moving gap', 0, 1],
      ],
    },
  ),
  cableclip: lib('Cable management', 'Cable clip', '#55555f', 'Snaps round a cable or bundle and screws down.', {
    params: { size: 6, gap: 0.2, t: 1.6, w: 8, m: 3 },
    fields: [
      ['size', 'Bundle width', 0.5],
      GAP,
      ['t', 'Thickness', 0.6],
      ['w', 'Width', 1],
      M('m', 'Screw, M (0 for none)'),
    ],
  }),
  tieanchor: lib(
    'Cable management',
    'Zip-tie anchor',
    '#6a6a74',
    'A pad with a tunnel for a cable tie, to screw or glue down.',
    {
      params: { tie: 3.6, tiet: 1.1, w: 14, h: 5, m: 3 },
      fields: [
        ['tie', 'Tie width', 0.5],
        ['tiet', 'Tie thickness', 0.2],
        ['w', 'Base size', 4],
        ['h', 'Height', 1],
        M('m', 'Screw, M (0 for none)'),
      ],
    },
  ),
  grommet: lib(
    'Cable management',
    'Grommet',
    '#2f2f36',
    'Lines a hole in a panel so cables don’t rub. Print it in a flexible plastic to push it in.',
    {
      params: { hole: 12, panel: 2, cable: 6, flange: 2 },
      fields: [
        ['hole', 'Panel hole', 1],
        ['panel', 'Panel thickness', 0.2],
        ['cable', 'Cable', 0],
        ['flange', 'Flange', 0.4],
      ],
    },
  ),
  // ---- camera
  bayonet: lib(
    'Camera mounts',
    'Bayonet mount',
    '#2d2a26',
    'A Sony E-mount to fit an E camera, or a Pentax K-mount that takes K lenses: the halves of a lens adapter.',
    {
      params: { kind: 'elens', w: 62, t: 6, bore: 40, gap: 62, fit: 0.05 },
      fields: [
        [
          'kind',
          'Mount',
          undefined,
          undefined,
          'choice:elens=Sony E (goes on the camera),kbody=Pentax K (takes the lens)',
        ],
        ['w', 'Width', 50],
        ['t', 'Flange or plate thickness', 1],
        ['bore', 'Light hole', 5],
        ['gap', 'K lens lug gaps', 61, 100, 'deg'],
        ['fit', 'K lip gap', 0, 0.5],
      ],
    },
  ),
  pk2e: lib(
    'Camera mounts',
    'Sony E adapter',
    '#3a352f',
    'Goes on a Sony E camera, with a Pentax K, M42 or T-mount front, or an open face to build anything onto, at the length that keeps infinity focus.',
    {
      params: { front: 'k', flange: 45, w: 62, bore: 40, gap: 62, fit: 0.05, tgap: 0.15 },
      fields: [
        [
          'front',
          'Front',
          undefined,
          undefined,
          'choice:k=Pentax K bayonet,m42=M42 × 1 screw,t2=T-mount (M42 × 0.75),open=Open face',
        ],
        ['flange', 'Open face: flange distance', 21, 200],
        ['w', 'Width', 60],
        ['bore', 'Light hole', 5],
        ['gap', 'K lens lug gaps', 61, 100, 'deg'],
        ['fit', 'K lip gap', 0, 0.5],
        ['tgap', 'Thread gap', 0, 0.3],
      ],
    },
  ),
  goprotab: lib(
    'Camera mounts',
    'GoPro-style mount',
    '#46464f',
    'The two- or three-prong action camera mount with an M5 thumb screw, on a base plate.',
    {
      params: { style: '3', h: 12, w: 20, d: 20, t: 3, gap: 0.2, hole: 0.15 },
      fields: [
        ['style', 'Prongs', undefined, undefined, 'choice:3=Three (a mount),2=Two (like the camera)'],
        ['h', 'Height to the hole', 7.5],
        ['w', 'Base width', 15],
        ['d', 'Base depth', 5],
        ['t', 'Base thickness', 0.5],
        ['gap', 'Printing gap', 0, 1],
        ['hole', 'Hole gap', 0, 1],
      ],
    },
  ),
  lensspacer: lib(
    'Camera mounts',
    'Lens adapter spacer',
    '#2d2a26',
    'A tube as long as the two mounts’ flange distances differ, so an old lens still focuses to infinity.',
    {
      params: { lens: 'k', body: 'e', t: 3 },
      fields: [
        ['lens', 'Lens mount', undefined, undefined, MOUNT_CHOICE],
        ['body', 'Camera mount', undefined, undefined, MOUNT_CHOICE],
        ['t', 'Wall', 0.8],
      ],
    },
  ),
};
