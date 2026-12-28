// Motion studies without a browser: values between keys, keys set and taken away, and a four-bar linkage driven
// through a study, checked against the textbook position of its rocker at every frame.
import { valueAt, setKey, dropKey, newMotion, poseAt, frames, type Motion } from '../src/shared/motion';
import { settleJoints, jointsHold, type Joint } from '../src/shared/joints';
import { compose } from '../src/shared/pose';
import type { Doc, Node, V3 } from '../src/shared/types';
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a: number, b: number, e = 1e-9) => Math.abs(a - b) <= e;

const tr = {
  joint: 'j',
  dof: 0,
  keys: [
    { t: 0, v: 10 },
    { t: 2, v: 30 },
    { t: 3, v: 30 },
    { t: 4, v: 0 },
  ],
};
ok('before the first key the value holds', valueAt(tr, -1) === 10);
ok('half way between keys it is half way', near(valueAt(tr, 1), 20));
ok('between two equal keys it stays', valueAt(tr, 2.5) === 30);
ok('a quarter of the way down from 30 to 0', near(valueAt(tr, 3.25), 22.5));
ok('after the last key the value holds', valueAt(tr, 9) === 0);
let m: Motion = { id: 'm', name: 'M', len: 4, tracks: [tr] };
m = setKey(m, 'j', 0, 1, 50);
ok(
  'a key in the middle goes in its place in time',
  m.tracks[0].keys.map(k => k.t).join() === '0,1,2,3,4' && valueAt(m.tracks[0], 1) === 50,
);
m = setKey(m, 'j', 0, 1, 60);
ok('keying the same moment again replaces it', m.tracks[0].keys.length === 5 && valueAt(m.tracks[0], 1) === 60);
m = setKey(m, 'j', 0, 9, 1);
ok('a key past the end goes at the end', m.tracks[0].keys.at(-1)!.t === 4 && m.tracks[0].keys.at(-1)!.v === 1);
m = dropKey(m, 'j', 0, 1);
ok('a key can be taken away', m.tracks[0].keys.length === 4 && near(valueAt(m.tracks[0], 1), 20));
m = setKey(m, 'k', 1, 2, 5);
ok('keying a joint with no track yet starts one', m.tracks.length === 2 && m.tracks[1].dof === 1);
ok(
  'frames run from 0 to the end at 30 a second',
  frames({ ...m, len: 2 }).length === 61 && frames({ ...m, len: 2 }).at(-1) === 2,
);

// a four-bar linkage: ground G (locked), crank C 20, rocker R 40 hinged at 50, coupler K 45
const z: V3 = [0, 0, 1],
  o = (x: number) => ({ p: [x, 0, 0] as V3, z }),
  part = (id: string, locked = false): Node => ({
    id,
    type: 'box',
    name: id,
    params: { w: 20, d: 20, h: 10 },
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: '#fff',
    hole: false,
    steps: [],
    ...(locked ? { locked } : {}),
  }),
  hinge = (id: string, a: string, oa: number, b: string, ob: number, v: number): Joint => ({
    id,
    name: id,
    type: 'revolute',
    a,
    oa: o(oa),
    b,
    ob: o(ob),
    v: [v],
    flip: true,
  });
let design: Doc = {
  v: 1,
  name: 'linkage',
  nodes: [part('G', true), part('C'), part('R'), part('K')],
  units: 'mm',
  snap: 0,
  mat: 200,
  joints: [
    hinge('crank', 'G', 0, 'C', 0, 60),
    hinge('rocker', 'G', 50, 'R', 0, 100),
    hinge('c1', 'C', 20, 'K', 0, -40),
    hinge('c2', 'R', 40, 'K', 45, 0),
  ],
};
design = settleJoints(null, design);
// drive the crank to 60° (as typing it would)
design = settleJoints(design, {
  ...design,
  joints: design.joints!.map(j => (j.id === 'crank' ? { ...j, v: [60] } : j)),
});
const world = (d: Doc, id: string, x: number): V3 => {
  const n = d.nodes.find(k => k.id === id)!;
  return compose({ pos: n.pos, q: n.q }, { pos: [x, 0, 0], q: [0, 0, 0, 1] }).pos;
};
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rockerEnd = (deg: number, branch: number): V3 => {
  const t = (deg * Math.PI) / 180,
    c: V3 = [20 * Math.cos(t), 20 * Math.sin(t), 0],
    P: V3 = [50, 0, 0],
    d = dist(c, P),
    a = (40 * 40 - 45 * 45 + d * d) / (2 * d),
    h = Math.sqrt(40 * 40 - a * a),
    u = [(c[0] - P[0]) / d, (c[1] - P[1]) / d],
    mm = [P[0] + u[0] * a, P[1] + u[1] * a];
  return [mm[0] - branch * u[1] * h, mm[1] + branch * u[0] * h, 0];
};
const r60 = world(design, 'R', 40),
  branch = dist(r60, rockerEnd(60, 1)) < dist(r60, rockerEnd(60, -1)) ? 1 : -1;
// the study: the crank turns from 60° to 420° (once round) over 3 seconds
let study = newMotion(
  's',
  'Turn',
  (design.joints ?? []).filter(j => j.id === 'crank'),
  3,
);
study = setKey(study, 'crank', 0, 3, 420);
ok(
  'a new study starts each joint where the design has it',
  study.tracks.length === 1 && study.tracks[0].keys[0].v === 60,
);
let prev: Doc | null = null,
  worst = 0,
  closed = true,
  crankOk = true;
for (const t of frames(study, 30)) {
  const d = poseAt(design, study, t, prev);
  prev = d;
  closed &&= jointsHold(d);
  // the same turn, however many times round it has gone
  const got = d.joints!.find(j => j.id === 'crank')!.v[0],
    want = 60 + (360 * t) / 3,
    off = ((((got - want) % 360) + 540) % 360) - 180;
  if (!near(off, 0, 1e-6)) console.log('crank', t, got, want);
  crankOk &&= near(off, 0, 1e-6);
  worst = Math.max(worst, dist(world(d, 'R', 40), rockerEnd(60 + (360 * t) / 3, branch)));
}
ok('every frame the crank is where the keys put it', crankOk);
ok('every frame the linkage stays closed', closed);
ok('every frame the rocker is where the textbook puts it', worst < 1e-4, `worst ${worst.toExponential(2)} mm`);
ok('playing the study leaves the design as it was', design.joints!.find(j => j.id === 'crank')!.v[0] === 60);
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
