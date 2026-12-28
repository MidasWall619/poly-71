// The command bar. Type what you want in plain words or AutoCAD shorthand: "box 40 20 10", "f 3", "ring 6 20".
import { choose, quality } from './graphics';
import { photoScan } from './photoscan';
import { bodyForm, patternFor } from './pattern';
import { patternLibrary } from './patternlib';
import { embroideryFor } from './embroidery';
import { motionUi, openMotion, closeMotion } from './motion';
import { section, toggleSection, setAxis, fromFace } from './section';
import { docStore, unitFactor, fmt, UNIT_WORD } from './store';
import { viewport } from './view';
import { actions, Files, addShape, projectBox } from './actions';
import { sketcher } from './sketchmode';
import { toast } from './tools';
import { setOp } from './tools/ops';
import { evalExpr, validName } from '../shared/expr';
import { namedSizes, setNamed } from './named';
import { startJoint } from './joints';
import { clashCheck, contactOn, toggleContact } from './inspect';
import type { V3 } from '../shared/types';

/** A typed command: name n, short forms a, an example, a description, and what it runs with the typed words. */
export interface Cmd {
  n: string;
  a: string[];
  eg: string;
  d: string;
  run: (w: string[], raw: string) => void;
}
const num = (s: string | undefined, len = true): number | undefined =>
  s === undefined ? undefined : evalExpr(s) * (len && !/[a-z"']/i.test(s) ? unitFactor() : 1);
const lengthArg = (w: string[], i: number) => num(w[i]),
  N = (w: string[], i: number) => num(w[i], false);
const shape = (
  n: string,
  a: string[],
  eg: string,
  d: string,
  map: (w: string[]) => Record<string, any>,
  type = n,
): Cmd => ({
  n,
  a,
  eg,
  d,
  run: w => {
    const p = map(w);
    for (const k in p) {
      if (p[k] === undefined) delete p[k];
      else if (typeof p[k] === 'number' && k !== 'top' && k !== 'gap' && !(p[k] > 0))
        throw new Error('Sizes must be more than zero.');
    }
    addShape(type, p);
  },
});
const axis = (s: string | undefined): 'x' | 'y' | 'z' => {
  const a = (s || 'x').toLowerCase();
  if (a !== 'x' && a !== 'y' && a !== 'z') throw new Error('Use x, y or z.');
  return a;
};
const COLORS: Record<string, string> = {
  red: '#e5483d',
  orange: '#f08a24',
  yellow: '#f2c12e',
  green: '#3aa356',
  teal: '#1f9e93',
  cyan: '#2bb7c4',
  blue: '#3d6fe0',
  purple: '#7a55c7',
  pink: '#d95fa8',
  white: '#f1f3f2',
  grey: '#8d97a0',
  gray: '#8d97a0',
  black: '#2a3033',
  brown: '#8a5a35',
};

/** Every command the command bar knows, in the order help lists them. */
export const CMDS: Cmd[] = [
  shape('box', ['cube', 'b'], 'box 40 20 10', 'Box: width, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1) ?? lengthArg(w, 0),
    h: lengthArg(w, 2) ?? lengthArg(w, 0),
  })),
  shape('cylinder', ['cyl', 'cy'], 'cylinder 10 30', 'Cylinder: diameter, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 0),
    h: lengthArg(w, 1),
  })),
  shape('sphere', ['ball', 'sph'], 'sphere 20', 'Sphere: diameter', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 0),
    h: lengthArg(w, 0),
  })),
  shape('cone', [], 'cone 20 5 30', 'Cone: base, top, height', w =>
    w.length < 3
      ? { w: lengthArg(w, 0), h: lengthArg(w, 1) }
      : { w: lengthArg(w, 0), top: lengthArg(w, 1), h: lengthArg(w, 2) },
  ),
  shape('tube', ['pipe'], 'tube 20 2 30', 'Tube: outer width, wall, height', w => ({
    w: lengthArg(w, 0),
    wall: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('torus', ['donut'], 'torus 30 6', 'Ring shape: outer width, thickness', w => ({
    w: lengthArg(w, 0),
    tube: lengthArg(w, 1),
  })),
  shape('polygon', ['pol', 'hex'], 'polygon 6 20 10', 'Polygon: sides, width, height', w => ({
    sides: N(w, 0),
    w: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('pyramid', [], 'pyramid 20 18', 'Pyramid: width, height', w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) })),
  shape('wedge', ['we'], 'wedge 20 20 14', 'Wedge: width, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('roof', [], 'roof 20 20 14', 'Roof: width, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('dome', [], 'dome 20 10', 'Dome: width, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 0),
    h: lengthArg(w, 1) ?? (w[0] ? lengthArg(w, 0)! / 2 : undefined),
  })),
  shape('star', [], 'star 5 24 6', 'Star: points, width, height', w => ({
    points: N(w, 0),
    w: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('gear', [], 'gear 18 1.5 6', 'Gear: teeth, module, height', w => ({
    teeth: N(w, 0),
    module: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('spring', [], 'spring 16 2 24', 'Spring: width, wire, height', w => ({
    w: lengthArg(w, 0),
    wire: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('bolt', [], 'bolt 8 25', 'Bolt with a real thread: size M, length', w => ({ m: N(w, 0), h: lengthArg(w, 1) })),
  shape('nut', [], 'nut 8', 'Nut that fits it: size M', w => ({
    m: N(w, 0),
    ...(w[0] ? { h: +(N(w, 0)! * 0.84).toFixed(2) } : {}),
  })),
  shape(
    'thread',
    ['tap'],
    'thread 8 15',
    'Threaded hole: size M, depth',
    w => ({ m: N(w, 0), h: lengthArg(w, 1) }),
    'tap',
  ),
  shape('rod', [], 'rod 10 40', 'Threaded rod: size M, length', w => ({ m: N(w, 0), h: lengthArg(w, 1) })),
  shape('screwhole', ['screw'], 'screwhole 3 12', 'Screw hole with a sunk head: size M, depth', w => ({
    m: N(w, 0),
    h: lengthArg(w, 1),
  })),
  shape('insert', [], 'insert 3 6', 'Hole for a heat-set insert: size M, depth', w => ({
    m: N(w, 0),
    h: lengthArg(w, 1),
  })),
  shape('standoff', ['post'], 'standoff 3 10', 'Screw post: size M, height', w => ({ m: N(w, 0), h: lengthArg(w, 1) })),
  shape('hinge', [], 'hinge 50 22 3', 'Hinge that prints assembled: length, leaf width, thickness', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    t: lengthArg(w, 2),
  })),
  shape('snap', ['clip'], 'snap 14 2', 'Snap clip: length, thickness', w => ({
    h: lengthArg(w, 0),
    t: lengthArg(w, 1),
  })),
  shape('bearing', [], 'bearing', 'Pocket for a ball bearing', () => ({})),
  shape('knob', [], 'knob 18 14', 'Control knob: width, height', w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) })),
  shape('dovetail', [], 'dovetail 10 6 20', 'Dovetail joint: neck, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('hull', ['ship', 'boat'], 'hull 160 22 14', 'Ship hull: length, beam, depth', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  {
    n: 'projectbox',
    a: ['enclosure', 'case'],
    eg: 'projectbox 90 60 35',
    d: 'Box with a screw-on lid: width, depth, height',
    run: w => actions.bring(o => projectBox(lengthArg(w, 0), lengthArg(w, 1), lengthArg(w, 2), o), 210, 70),
  },
  {
    n: 'slice',
    a: ['saw', 'half'],
    eg: 'slice z 10',
    d: 'Cut a part in two with a flat cut',
    run: w => actions.slice(axis(w[0] || 'z'), lengthArg(w, 1)),
  },
  {
    n: 'simplify',
    a: ['decimate', 'thin'],
    eg: 'simplify 0.05',
    d: 'Thin out a dense mesh, by how far it may stray',
    run: w => actions.thin(lengthArg(w, 0)),
  },
  {
    n: 'text',
    a: ['t', 'dt'],
    eg: 'text "Hello" 12 4',
    d: 'Text: words, letter height, depth',
    run: (_, raw) => {
      const match = /^\s*(?:"([^"]*)"|(\S+))\s*(.*)$/.exec(raw),
        r = (match?.[3] || '').split(/[\s,]+/).filter(Boolean);
      addShape('text', {
        ...(match ? { text: match[1] ?? match[2] } : {}),
        ...(r[0] ? { size: lengthArg(r, 0) } : {}),
        ...(r[1] ? { h: lengthArg(r, 1) } : {}),
      });
    },
  },
  shape(
    'ear',
    ['earpoint'],
    'ear 20 26',
    'Pointy ear: width, height',
    w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) }),
    'earpoint',
  ),
  shape(
    'roundear',
    ['earround'],
    'roundear 20 17',
    'Round ear: width, height',
    w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) }),
    'earround',
  ),
  shape('paw', ['beans'], 'paw 30 8', 'Paw with toe beans: size, thickness', w => ({
    w: lengthArg(w, 0),
    h: lengthArg(w, 1),
  })),
  shape('nose', ['snoot', 'boopable'], 'nose 16 12 8', 'Nose: width, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  shape('claw', [], 'claw 8 22', 'Claw: base width, length', w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) })),
  shape('tail', [], 'tail 16 48', 'Tail: fattest part, length', w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) })),
  shape('bone', [], 'bone 34 14 6', 'Bone: width, depth, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
    h: lengthArg(w, 2),
  })),
  {
    n: 'makerlib',
    a: ['maker', 'mechanical', 'machines', 'mech'],
    eg: 'makerlib',
    d: 'Maker library: simple machines, gears, brackets, motor and board mounts',
    run: () => commands.makerlib(),
  },
  {
    n: 'library',
    a: ['lib', 'fursuit', 'parts'],
    eg: 'library',
    d: 'Fursuit library: heads, protogens, claws, fans and your own files',
    run: () => commands.library(),
  },
  shape(
    'head',
    ['headbase', 'fursuithead'],
    'head 580',
    'Fursuit head base: measure around your head',
    w => ({ around: lengthArg(w, 0) }),
    'headbase',
  ),
  shape(
    'eye',
    ['eyeblank', 'followme'],
    'eye 62 66',
    'Follow-me eye: width, height',
    w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) }),
    'eyeblank',
  ),
  shape(
    'teeth',
    ['jawset', 'fangs'],
    'teeth 66 58 18',
    'Row of teeth: width, depth, fang length',
    w => ({ w: lengthArg(w, 0), d: lengthArg(w, 1), fang: lengthArg(w, 2) }),
    'jawset',
  ),
  shape(
    'horn',
    [],
    'horn 34 130',
    'Ridged horn: base width, length',
    w => ({ w: lengthArg(w, 0), h: lengthArg(w, 1) }),
    'suithorn',
  ),
  shape('fanmount', ['fan'], 'fanmount 40', 'Mount for a cooling fan: fan size', w => {
    if (w[0] && !['25', '30', '40', '50', '60', '70', '80', '92', '120'].includes(w[0]))
      throw new Error('Fans come in 25, 30, 40, 50, 60, 70, 80, 92 and 120 mm.');
    return { size: w[0] as any };
  }),
  shape(
    'sole',
    ['footpaw', 'feetpaw'],
    'sole 285',
    'Footpaw sole: the length of the shoe inside',
    w => ({ shoe: lengthArg(w, 0) }),
    'footsole',
  ),
  shape('sewclaw', [], 'sewclaw 12 30', 'Claw with holes for sewing on: base width, length', w => ({
    w: lengthArg(w, 0),
    h: lengthArg(w, 1),
  })),
  shape('jawhinge', ['jaw'], 'jawhinge 46', 'Hinge for a moving jaw: arm length', w => ({ l: lengthArg(w, 0) })),
  shape('snout', ['suitnose'], 'snout 40', 'Hollow suit nose: width', w => ({ w: lengthArg(w, 0) }), 'suitnose'),
  shape('tailclip', ['beltplate'], 'tailclip 90 62', 'Plate that holds a tail on a belt: width, height', w => ({
    w: lengthArg(w, 0),
    d: lengthArg(w, 1),
  })),
  {
    n: 'fluffy',
    a: ['fur', 'fluff', 'floof'],
    eg: 'fluffy 3',
    d: 'Grow fluff on the selection. 0 shaves it',
    run: w => actions.fluff(lengthArg(w, 0)),
  },
  {
    n: 'marks',
    a: ['pattern'],
    eg: 'marks spots',
    d: 'Paint the fluff: plain, spots, stripes or tips',
    run: w => {
      const m = (w[0] || '').toLowerCase();
      if (!['plain', 'spots', 'stripes', 'tips'].includes(m)) throw new Error('Use plain, spots, stripes or tips.');
      actions.marks({ mark: m as any });
    },
  },
  { n: 'critter', a: ['figure'], eg: 'critter', d: 'Add your critter as a 3D figure', run: () => commands.figure() },
  { n: 'badge', a: [], eg: 'badge', d: 'Add a con badge with your name on it', run: () => commands.badge() },
  {
    n: 'fursona',
    a: ['sona', 'theme', 'species'],
    eg: 'fursona',
    d: 'Choose or design who lives here',
    run: () => commands.sona(),
  },
  { n: 'boop', a: [], eg: 'boop', d: 'Boop the snoot', run: () => commands.boop() },
  {
    n: 'stick',
    a: ['tie', 'link'],
    eg: 'stick',
    d: 'Stick parts together so they move as one, or unstick them',
    run: () => actions.tie(),
  },
  {
    n: 'sketch',
    a: ['sk', 'draw'],
    eg: 'sketch',
    d: 'Draw on the mat or the picked face',
    run: () => actions.sketch(),
  },
  {
    n: 'line',
    a: ['l', 'pl'],
    eg: 'line',
    d: 'Sketch lines',
    run: () => {
      if (!sketcher.on) actions.sketch();
      sketcher.use('line');
    },
  },
  {
    n: 'rectangle',
    a: ['rec', 'rect'],
    eg: 'rectangle',
    d: 'Sketch a rectangle',
    run: () => {
      if (!sketcher.on) actions.sketch();
      sketcher.use('rect');
    },
  },
  {
    n: 'circle',
    a: ['c'],
    eg: 'circle',
    d: 'Sketch a circle',
    run: () => {
      if (!sketcher.on) actions.sketch();
      sketcher.use('circle');
    },
  },
  {
    n: 'arc',
    a: ['a'],
    eg: 'arc',
    d: 'Sketch an arc through three points',
    run: () => {
      if (!sketcher.on) actions.sketch();
      sketcher.use('arc');
    },
  },
  {
    n: 'extrude',
    a: ['ext', 'e'],
    eg: 'extrude 10',
    d: 'Give the sketch, or picked face, some height',
    run: w => {
      const v = lengthArg(w, 0);
      if (sketcher.on) {
        sketcher.solid();
        if (v !== undefined && docStore.op) {
          setOp(v);
        }
      } else actions.push(v);
    },
  },
  {
    n: 'revolve',
    a: ['rev'],
    eg: 'revolve',
    d: 'Spin the sketch around a line',
    run: () => (sketcher.on ? sketcher.solid('revolve') : toast('Start a sketch first.')),
  },
  {
    n: 'push',
    a: ['pull', 'pp', 'presspull'],
    eg: 'push 5',
    d: 'Push or pull the picked face',
    run: w => actions.push(lengthArg(w, 0)),
  },
  {
    n: 'round',
    a: ['fillet', 'f', 'r'],
    eg: 'round 3',
    d: 'Round the picked edges, or all of them',
    run: w => actions.edge('round', lengthArg(w, 0)),
  },
  {
    n: 'bevel',
    a: ['chamfer', 'cha'],
    eg: 'bevel 2',
    d: 'Bevel the picked edges, or all of them',
    run: w => actions.edge('bevel', lengthArg(w, 0)),
  },
  {
    n: 'hollow',
    a: ['shell'],
    eg: 'hollow 2',
    d: 'Hollow out, leaving walls this thick',
    run: w => actions.hollow(lengthArg(w, 0)),
  },
  {
    n: 'move',
    a: ['m'],
    eg: 'move 10 0 5',
    d: 'Move by x, y, z',
    run: w => actions.move([lengthArg(w, 0) ?? 0, lengthArg(w, 1) ?? 0, lengthArg(w, 2) ?? 0]),
  },
  {
    n: 'turn',
    a: ['rotate', 'ro'],
    eg: 'turn z 45',
    d: 'Turn around an axis, in degrees',
    run: w => {
      const named = /^[xyz]$/i.test(w[0] || ''),
        a = named ? axis(w[0]) : 'z',
        v = N(w, named ? 1 : 0);
      if (v === undefined) throw new Error('Say how far, like "turn z 45".');
      actions.turn([+(a === 'x'), +(a === 'y'), +(a === 'z')] as V3, v);
    },
  },
  {
    n: 'scale',
    a: ['sc'],
    eg: 'scale 1.5',
    d: 'Scale evenly',
    run: w => {
      const v = N(w, 0);
      if (v === undefined) throw new Error('Say how much, like "scale 1.5".');
      actions.scale(v);
    },
  },
  {
    n: 'size',
    a: ['s'],
    eg: 'size 40 20 10',
    d: 'Set the exact width, depth, height',
    run: w => actions.size([lengthArg(w, 0), lengthArg(w, 1), lengthArg(w, 2)]),
  },
  {
    n: 'copy',
    a: ['co', 'cp', 'duplicate'],
    eg: 'copy',
    d: 'Duplicate. Again repeats the last move',
    run: () => actions.dup(),
  },
  { n: 'delete', a: ['del', 'erase'], eg: 'delete', d: 'Delete the selection', run: () => actions.del() },
  {
    n: 'grid',
    a: ['array', 'ar'],
    eg: 'grid 4 3 10 10',
    d: 'Repeat in rows: across, up, spacing x, spacing y',
    run: w => actions.grid(N(w, 0), N(w, 1), lengthArg(w, 2), lengthArg(w, 3)),
  },
  {
    n: 'ring',
    a: ['polar', 'arraypolar'],
    eg: 'ring 6 20',
    d: 'Repeat in a circle: how many, radius',
    run: w => actions.ring(N(w, 0), lengthArg(w, 1)),
  },
  { n: 'flip', a: ['mirror', 'mi'], eg: 'flip x', d: 'Mirror across x, y or z', run: w => actions.flip(axis(w[0])) },
  {
    n: 'group',
    a: ['g', 'union', 'uni', 'join'],
    eg: 'group',
    d: 'Join parts. Holes cut through solids',
    run: () => actions.group(),
  },
  { n: 'ungroup', a: ['ug', 'explode', 'x'], eg: 'ungroup', d: 'Take a group apart', run: () => actions.ungroup() },
  {
    n: 'cut',
    a: ['subtract', 'su'],
    eg: 'cut',
    d: 'Cut the others out of the first part picked',
    run: () => actions.cut(),
  },
  {
    n: 'overlap',
    a: ['intersect', 'in'],
    eg: 'overlap',
    d: 'Keep only where parts overlap',
    run: () => actions.overlap(),
  },
  { n: 'hole', a: ['h'], eg: 'hole', d: 'Turn the selection into a hole', run: () => actions.hole(true) },
  { n: 'solid', a: ['so'], eg: 'solid', d: 'Turn the selection back into a solid', run: () => actions.hole(false) },
  {
    n: 'color',
    a: ['colour', 'col'],
    eg: 'color blue',
    d: 'Paint the selection',
    run: w => {
      const c = COLORS[(w[0] || '').toLowerCase()] ?? (/^#[0-9a-f]{6}$/i.test(w[0] || '') ? w[0] : null);
      if (!c)
        throw new Error(
          `Try ${Object.keys(COLORS)
            .filter(k => k !== 'gray')
            .join(', ')}.`,
        );
      actions.color(c);
    },
  },
  { n: 'drop', a: ['d'], eg: 'drop', d: 'Set the selection down on the mat', run: () => actions.drop() },
  {
    n: 'align',
    a: ['al'],
    eg: 'align center',
    d: 'Line up: left, center, right, front, middle, back, bottom, top',
    run: w => {
      const m: Record<string, [0 | 1 | 2, -1 | 0 | 1]> = {
          left: [0, -1],
          center: [0, 0],
          centre: [0, 0],
          right: [0, 1],
          front: [1, -1],
          middle: [1, 0],
          back: [1, 1],
          bottom: [2, -1],
          top: [2, 1],
        },
        q = m[(w[0] || 'center').toLowerCase()];
      if (!q) throw new Error('Use left, center, right, front, middle, back, bottom or top.');
      actions.align(...q);
    },
  },
  { n: 'hide', a: [], eg: 'hide', d: 'Hide the selection', run: () => actions.hide() },
  { n: 'show', a: [], eg: 'show', d: 'Show everything hidden', run: () => actions.showAll() },
  { n: 'all', a: ['selectall'], eg: 'all', d: 'Select everything', run: () => actions.all() },
  {
    n: 'trace',
    a: ['picture', 'image', 'lasso'],
    eg: 'trace',
    d: 'Load a picture and trace it into a shape',
    run: () => void actions.trace(),
  },
  {
    n: 'ruler',
    a: ['rule'],
    eg: 'ruler',
    d: 'Put down a ruler: distances and sizes you can type over',
    run: () => actions.ruler(),
  },
  { n: 'measure', a: ['di', 'dist'], eg: 'measure', d: 'Measure between two points', run: () => actions.measure() },
  {
    n: 'scan',
    a: ['photos', 'photogrammetry', 'photoscan'],
    eg: 'scan',
    d: 'Photos of a real object, made into a 3D part',
    run: () => photoScan(),
  },
  {
    n: 'pattern',
    a: ['sewing', 'sew', 'flatten', 'unwrap'],
    eg: 'pattern',
    d: 'A sewing pattern of the picked part: seams, flat pieces to print at full size',
    run: () => patternFor(),
  },
  {
    n: 'bodyform',
    a: ['body', 'measurements', 'mannequin', 'dummy'],
    eg: 'bodyform',
    d: 'A body form from your measurements, to make sewing patterns on',
    run: () => bodyForm(),
  },
  {
    n: 'embroider',
    a: ['embroidery', 'stitch', 'dst', 'pes', 'jef', 'exp', 'vp3', 'machine embroidery', 'game boy sewing'],
    eg: 'embroider',
    d: 'Embroidery from the picked sketches: fill, satin and lines, saved for any machine or sent to a Game Boy one',
    run: () => embroideryFor(),
  },
  {
    n: 'patterns',
    a: ['pattern library', 'sewing', 'handpaws', 'tail', 'ears', 'feetpaws', 'resize pattern'],
    eg: 'patterns',
    d: 'Fursuit patterns: made to your size, from makers, or resize a pattern file you have',
    run: () => patternLibrary(),
  },
  {
    n: 'motion',
    a: ['study', 'animate'],
    eg: 'motion',
    d: 'Motion study: joint values over time, played on the assembly',
    run: () => (motionUi.on ? closeMotion() : openMotion()),
  },
  {
    n: 'section',
    a: ['cutaway', 'sec'],
    eg: 'section x',
    d: 'Cut the view open to see inside (x, y, z, or the picked face)',
    run: w => {
      const a = w[0]?.toLowerCase();
      if (a === 'x' || a === 'y' || a === 'z') {
        if (!section.on) toggleSection(true);
        setAxis(a);
      } else if (a === 'face') fromFace();
      else if (a === 'off') toggleSection(false);
      else toggleSection();
    },
  },
  {
    n: 'volume',
    a: ['massprop', 'vol'],
    eg: 'volume',
    d: 'Volume and surface of the selection',
    run: () => {
      const l = docStore.picked.length ? docStore.picked : docStore.doc.nodes.filter(node => !node.hole),
        v = l.reduce((a, node) => a + (docStore.built.get(node.id)?.volume || 0), 0),
        s = l.reduce((a, node) => a + (docStore.built.get(node.id)?.area || 0), 0);
      toast(`${+(v / 1000).toFixed(3)} cm³, surface ${+(s / 100).toFixed(2)} cm²`);
    },
  },
  { n: 'fit', a: ['zoom', 'z'], eg: 'fit', d: 'Zoom to the selection, or everything', run: () => viewport.fit() },
  {
    n: 'spacemouse',
    a: ['3dmouse', 'spacenav'],
    eg: 'spacemouse',
    d: 'Connect a 3Dconnexion SpaceMouse and set how it moves the view or the part',
    run: () => void import('./spacedlg').then(m => m.spaceMouseDialog()),
  },
  {
    n: 'joint',
    a: ['jo', 'assemble', 'hinge'],
    eg: 'joint',
    d: 'Join two parts so one moves on the other: click the spot on the moving part, then on the other',
    run: () => startJoint(),
  },
  {
    n: 'contact',
    a: ['contactset'],
    eg: 'contact',
    d: 'Picked parts stop where they meet instead of passing through each other ("contact off" lets them)',
    run: w => (w[0] === 'off' ? contactOn(false) : w[0] === 'on' ? contactOn(true) : toggleContact()),
  },
  {
    n: 'clash',
    a: ['interference', 'overlaps'],
    eg: 'clash',
    d: 'Find where parts overlap (the picked ones, or all), shown in red with the volume',
    run: () => void clashCheck(),
  },
  {
    n: 'sizes',
    a: ['named', 'parameters', 'param', 'let'],
    eg: 'sizes width 40',
    d: 'Named sizes to use in any box ("width/2"): open the list, or set one',
    run: w => {
      const name = w[0]?.replace(/=$/, ''),
        expr = w
          .slice(1)
          .filter(x => x !== '=')
          .join(' ');
      if (!name) return namedSizes(() => sketcher.on && sketcher.relinkNames());
      if (!validName(name)) throw new Error('A name starts with a letter and has only letters, digits and _.');
      if (!expr) throw new Error(`Say what ${name} equals, like: sizes ${name} 40`);
      const list = [...(docStore.doc.params ?? [])],
        at = list.findIndex(n => n.name.toLowerCase() === name.toLowerCase());
      if (at >= 0) list[at] = { name: list[at].name, expr };
      else list.push({ name, expr });
      setNamed(list, () => sketcher.on && sketcher.relinkNames());
      toast(`${name} = ${expr}`);
    },
  },
  ...(
    [
      ['top', [0, -0.0015, 1]],
      ['front', [0, -1, 0]],
      ['right', [1, 0, 0]],
      ['left', [-1, 0, 0]],
      ['back', [0, 1, 0]],
      ['bottom', [0, -0.0015, -1]],
      ['home', [0.5, -0.87, 0.68]],
    ] as [string, V3][]
  ).map(([n, d]): Cmd => ({
    n,
    a: [],
    eg: n,
    d: n === 'home' ? 'Back to the usual view' : `Look from the ${n}`,
    run: () => viewport.look(d),
  })),
  {
    n: 'graphics',
    a: ['gfx'],
    eg: 'graphics light',
    d: 'How hard the 3D view works: light for slow machines, full, or auto',
    run: w => {
      const c = (w[0] || '').toLowerCase();
      if (c !== 'light' && c !== 'full' && c !== 'auto') {
        const now = quality();
        toast(`Graphics are ${now.q} (${now.why}). Type "graphics light", "graphics full" or "graphics auto".`);
        return;
      }
      choose(c);
      viewport.applyGraphics();
      const now = quality();
      toast(
        `Graphics set to ${now.q}${c === 'auto' ? ` (${now.why})` : ''}. Smoothed edges change next time FurForm starts.`,
      );
    },
  },
  {
    n: 'units',
    a: ['un'],
    eg: 'units in',
    d: 'Work in mm, cm or in',
    run: w => {
      const u = (w[0] || '').toLowerCase();
      if (u !== 'mm' && u !== 'cm' && u !== 'in') throw new Error('Use "units mm", "units cm" or "units in".');
      docStore.set({ ...docStore.doc, units: u, snap: u === 'in' ? 25.4 / 16 : 1 });
      toast(`Measuring in ${UNIT_WORD[u]}.`);
      viewport.sync();
    },
  },
  {
    n: 'snap',
    a: ['sn'],
    eg: 'snap 0.5',
    d: 'Grid step for dragging. 0 turns it off',
    run: w => {
      const v = lengthArg(w, 0);
      if (v === undefined || v < 0) throw new Error('Like "snap 0.5", or "snap 0" for none.');
      docStore.set({ ...docStore.doc, snap: v });
      toast(v ? `Snapping to ${fmt(v)} ${docStore.doc.units}.` : 'Snapping is off.');
    },
  },
  {
    n: 'mat',
    a: [],
    eg: 'mat 300',
    d: 'Size of the cutting mat',
    run: w => {
      const v = lengthArg(w, 0);
      if (!v || v < 20 || v > 2000) throw new Error('Choose between 20 and 2000 mm.');
      docStore.set({ ...docStore.doc, mat: v });
    },
  },
  {
    n: 'drawing',
    a: ['sheet', 'layout'],
    eg: 'drawing',
    d: 'Dimensioned drawing with front, top and side views',
    run: () => commands.sheet(),
  },
  {
    n: 'export',
    a: ['out'],
    eg: 'export stl',
    d: 'Export stl, obj, step or dxf',
    run: w => {
      const k = (w[0] || 'stl').toLowerCase();
      if (k === 'stl' || k === 'step' || k === 'obj') void Files.export(k);
      else if (k === 'dxf') docStore.sub?.kind === 'face' ? void Files.outline() : commands.sheet();
      else throw new Error('Use stl, step or dxf.');
    },
  },
  { n: 'save', a: ['qsave'], eg: 'save', d: 'Save this design', run: () => void Files.save() },
  {
    n: 'open',
    a: ['import', 'insert'],
    eg: 'open',
    d: 'Open a design, or bring in STEP or STL',
    run: () => void Files.open(),
  },
  { n: 'new', a: [], eg: 'new', d: 'Start an empty design', run: () => void Files.fresh() },
  { n: 'undo', a: ['u'], eg: 'undo', d: 'Undo', run: () => (sketcher.on ? sketcher.undo() : docStore.undo()) },
  { n: 'redo', a: [], eg: 'redo', d: 'Redo', run: () => (sketcher.on ? sketcher.redo() : docStore.redo()) },
  { n: 'help', a: ['?'], eg: 'help', d: 'All commands and shortcuts', run: () => commands.help() },
];
/** Windows the command bar can open. Empty here; the modules that own them fill them in (see ui.ts), so this file needn't import them. */
export const commands = {
  sheet: () => {},
  help: () => {},
  sona: () => {},
  figure: () => {},
  badge: () => {},
  boop: () => {},
  library: (_view?: string): any => {},
  makerlib: (): any => {},
  tubes: (_n?: string): any => {},
  coils: (): any => {},
};
const find = (w: string) => {
  const k = w.toLowerCase();
  return (
    CMDS.find(c => c.n === k) ??
    CMDS.find(c => c.a.includes(k)) ??
    (k.length > 1 ? CMDS.find(c => c.n.startsWith(k)) : undefined)
  );
};
/** Commands that match what's been typed so far, best first. */
export function suggest(s: string): Cmd[] {
  const w = s
    .trim()
    .split(/[\s,]+/)[0]
    ?.toLowerCase();
  if (!w) return ['critter', 'trace', 'fluffy', 'box', 'ruler', 'badge'].map(n => CMDS.find(c => c.n === n)!);
  const top = find(w),
    l = CMDS.filter(
      c =>
        c !== top &&
        (c.n.startsWith(w) || c.a.some(a => a.startsWith(w)) || (w.length > 2 && c.d.toLowerCase().includes(w))),
    );
  return [...(top ? [top] : []), ...l].slice(0, 6);
}
/** Runs a typed line. Returns false when it wasn't understood, so the text stays put for fixing. */
export function run(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  const match = /^(\S+)\s*([\s\S]*)$/.exec(t)!,
    c = find(match[1]);
  if (!c) {
    if (/^[-\d.(]/.test(t) && sketcher.on) {
      sketcher.exact(t);
      return true;
    }
    toast(`No command called "${match[1]}". Type ? to see them all.`, 'bad');
    return false;
  }
  try {
    c.run(match[2].split(/[\s,]+/).filter(Boolean), match[2]);
    return true;
  } catch (e: any) {
    toast(e.message, 'bad');
    return false;
  }
}
