// Checks the assembly joints: parts meet face to face, each joint type moves only the ways it should, dragging a
// jointed part is turned into joint values, limits hold, children follow their parents, and loops are refused.
import { placeB, valuesFor, settleJoints, cantJoin, clampValues, type Joint } from '../src/shared/joints';
import { about, compose, type Pose } from '../src/shared/pose';
import type { Doc, Node, V3 } from '../src/shared/types';
import { penetrates } from '../src/shared/collide';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
const nearV = (a: number[], b: number[], e = 1e-6) => a.every((x, i) => near(x, b[i], e));
const at: Pose = { pos: [0, 0, 0], q: [0, 0, 0, 1] };
const part = (id: string, pos: V3 = [0, 0, 0], q: [number, number, number, number] = [0, 0, 0, 1]): Node => ({
  id,
  type: 'box',
  name: id,
  params: { w: 20, d: 20, h: 10 },
  pos,
  q,
  color: '#fff',
  hole: false,
  steps: [],
});
// A: a 20x20x10 box sitting on the mat (its own frame: centre of the bottom at 0). B: same size.
const top = { p: [0, 0, 10] as V3, z: [0, 0, 1] as V3 },
  bottom = { p: [0, 0, 0] as V3, z: [0, 0, -1] as V3 },
  side = { p: [10, 0, 5] as V3, z: [1, 0, 0] as V3 },
  otherSide = { p: [-10, 0, 5] as V3, z: [-1, 0, 0] as V3 };
const J = (type: Joint['type'], extra: Partial<Joint> = {}): Joint => ({
  id: 'j',
  name: 'j',
  type,
  a: 'A',
  oa: top,
  b: 'B',
  ob: bottom,
  v: [],
  ...extra,
});

// rigid: B sits square on top of A
let b = placeB(J('rigid'), at);
ok('rigid: B sits on top of A', nearV(b.pos, [0, 0, 10]), JSON.stringify(b.pos));
ok('rigid: B is not turned', nearV(b.q, [0, 0, 0, 1]), JSON.stringify(b.q));
// side faces meet without spinning
b = placeB(J('rigid', { oa: side, ob: otherSide }), at);
ok('side to side: B sits beside A', nearV(b.pos, [20, 0, 0]) && nearV(b.q, [0, 0, 0, 1]), JSON.stringify(b));
// hinge on top: 90° turns B about the vertical axis through the joint
const hinge = J('revolute', { v: [90] });
b = placeB(hinge, at);
ok('hinge at 90° turns B a quarter turn', nearV(b.q, about([0, 0, 1], 90)), JSON.stringify(b.q));
ok('reading the hinge back gives 90°', near(valuesFor(hinge, at, b)[0], 90));
// slider: 12 mm up
const sl = J('slider', { v: [12] });
b = placeB(sl, at);
ok('slider 12 lifts B by 12', nearV(b.pos, [0, 0, 22]));
ok('reading the slider back gives 12', near(valuesFor(sl, at, b)[0], 12));
// cylindrical, planar and ball read back what they were given
for (const [t, v] of [
  ['cylindrical', [30, 7]],
  ['planar', [4, -6, 45]],
  ['ball', [20, -15, 60]],
] as [Joint['type'], number[]][]) {
  const j = J(t, { v }),
    p = placeB(j, at);
  ok(`${t} reads back its values`, nearV(valuesFor(j, at, p), v, 1e-6), JSON.stringify(valuesFor(j, at, p)));
}
// a joint on a part that is itself placed and turned
const aPose: Pose = { pos: [50, -20, 0], q: about([0, 0, 1], 30) },
  j2 = J('revolute', { v: [-40] }),
  b2 = placeB(j2, aPose);
ok('joints work on a moved, turned part', near(valuesFor(j2, aPose, b2)[0], -40));

// limits
ok('limits clamp values', clampValues(J('slider', { lo: [0], hi: [10] }), [14])[0] === 10);
ok('a free hinge keeps to ±180°', near(clampValues(J('revolute'), [270])[0], -90));

// dragging: B moved by hand to a spot off the slider's line keeps only the part along it
const doc = (nodes: Node[], joints: Joint[]): Doc => ({
  v: 1,
  name: 't',
  nodes,
  units: 'mm',
  snap: 1,
  mat: 200,
  joints,
});
let d0 = settleJoints(null, doc([part('A'), part('B', [70, 0, 0])], [J('slider', { v: [0] })]));
ok('settling puts B on A', nearV(d0.nodes[1].pos, [0, 0, 10]));
const dragged = { ...d0, nodes: [d0.nodes[0], { ...d0.nodes[1], pos: [6, 3, 25] as V3 }] },
  d1 = settleJoints(d0, dragged);
ok(
  'dragging a slider part moves it only along the slider',
  nearV(d1.nodes[1].pos, [0, 0, 25]),
  JSON.stringify(d1.nodes[1].pos),
);
ok('and its value follows', near(d1.joints![0].v[0], 15));
// hinge drag: B turned by hand and nudged sideways is read as a turn only
const h0 = settleJoints(null, doc([part('A'), part('B')], [J('revolute', { v: [0] })])),
  turned = compose({ pos: [0, 0, 10], q: about([0, 0, 1], 33) }, { pos: [0, 0, 0], q: [0, 0, 0, 1] }),
  h1 = settleJoints(h0, { ...h0, nodes: [h0.nodes[0], { ...h0.nodes[1], pos: [2, 2, 12], q: turned.q }] });
ok(
  'turning a hinged part by hand sets the hinge angle',
  near(h1.joints![0].v[0], 33, 1e-6),
  String(h1.joints![0].v[0]),
);
ok('and puts it back on the hinge', nearV(h1.nodes[1].pos, [0, 0, 10]));
// moving the parent: the child follows and keeps its value
const m1 = settleJoints(d1, { ...d1, nodes: [{ ...d1.nodes[0], pos: [100, 0, 0] as V3 }, d1.nodes[1]] });
ok('moving A takes B with it', nearV(m1.nodes[1].pos, [100, 0, 25]) && near(m1.joints![0].v[0], 15));
// a chain: C on B on A
const chain = settleJoints(
  null,
  doc([part('A'), part('B'), part('C')], [J('rigid'), J('slider', { id: 'k', a: 'B', b: 'C', v: [5] })]),
);
ok('a chain stacks up', nearV(chain.nodes[2].pos, [0, 0, 25]));
const moved = settleJoints(chain, {
  ...chain,
  nodes: [{ ...chain.nodes[0], pos: [0, 40, 0] as V3 }, ...chain.nodes.slice(1)],
});
ok('moving the bottom of a chain moves it all', nearV(moved.nodes[2].pos, [0, 40, 25]));
// nothing to do: the same design comes back
ok('a settled design is left as it is', settleJoints(chain, chain) === chain);
// loops are allowed (the solver closes them); only a part joined to itself is refused
ok('a part cannot be joined to itself', !!cantJoin([], 'A', 'A'));
ok('loops can be made', cantJoin([J('rigid')], 'B', 'A') === null);

// ---------- closed loops: a four-bar linkage ----------
// Ground G (locked), crank C (20) hinged at the origin, rocker R (40) hinged at (50, 0), coupler K (45) joining the
// crank's end to the rocker's end. Crank 20 + ground 50 <= rocker 40 + coupler 45, so the crank can turn all the way.
{
  const z: V3 = [0, 0, 1],
    o = (x: number) => ({ p: [x, 0, 0] as V3, z }),
    hingeJ = (id: string, a: string, oa: number, b: string, ob: number, v: number): Joint => ({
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
  const G = { ...part('G'), locked: true },
    js = [
      hingeJ('crank', 'G', 0, 'C', 0, 60),
      hingeJ('rocker', 'G', 50, 'R', 0, 100),
      hingeJ('c1', 'C', 20, 'K', 0, -40),
      hingeJ('c2', 'R', 40, 'K', 45, 0),
    ];
  const world = (d: Doc, id: string, x: number): V3 => {
    const n = d.nodes.find(k => k.id === id)!,
      p = compose({ pos: n.pos, q: n.q }, { pos: [x, 0, 0], q: [0, 0, 0, 1] });
    return p.pos;
  };
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // the textbook answer: where the rocker's end is for a crank angle (the upper of the two ways it can close)
  const rockerEnd = (deg: number, branch = 1): V3 => {
    const t = (deg * Math.PI) / 180,
      c: V3 = [20 * Math.cos(t), 20 * Math.sin(t), 0],
      P: V3 = [50, 0, 0],
      d = dist(c, P),
      a = (40 * 40 - 45 * 45 + d * d) / (2 * d),
      h = Math.sqrt(40 * 40 - a * a),
      u = [(c[0] - P[0]) / d, (c[1] - P[1]) / d],
      m = [P[0] + u[0] * a, P[1] + u[1] * a];
    return [m[0] - branch * u[1] * h, m[1] + branch * u[0] * h, 0].map(v => +v.toFixed(12)) as V3;
  };
  let d = settleJoints(null, doc([G, part('C'), part('R'), part('K')], js));
  // drive the crank to 60° (a value typed in)
  d = settleJoints(d, { ...d, joints: d.joints!.map(j => (j.id === 'crank' ? { ...j, v: [60] } : j)) });
  const closes = (d: Doc) =>
    dist(world(d, 'C', 20), world(d, 'K', 0)) < 1e-5 && dist(world(d, 'R', 40), world(d, 'K', 45)) < 1e-5;
  ok('a four-bar linkage closes', closes(d));
  ok('the ground link stays put', nearV(d.nodes[0].pos, [0, 0, 0]));
  ok('the crank is at 60°', near(d.joints![0].v[0], 60, 1e-6), String(d.joints![0].v[0]));
  // a four-bar closes two ways; the solver keeps whichever it started in
  const r60 = world(d, 'R', 40),
    branch = dist(r60, rockerEnd(60, 1)) < dist(r60, rockerEnd(60, -1)) ? 1 : -1;
  ok(
    'the rocker is where the textbook puts it at 60°',
    dist(r60, rockerEnd(60, branch)) < 1e-4,
    `${JSON.stringify(r60)} vs ${JSON.stringify(rockerEnd(60, branch))}`,
  );
  // drive the crank all the way round in steps: the loop stays closed and the rocker matches every time
  let worst = 0,
    allClosed = true;
  for (let deg = 60; deg <= 420; deg += 15) {
    const before = d;
    d = settleJoints(before, { ...d, joints: d.joints!.map(j => (j.id === 'crank' ? { ...j, v: [deg] } : j)) });
    allClosed &&= closes(d);
    worst = Math.max(worst, dist(world(d, 'R', 40), rockerEnd(deg, branch)));
  }
  ok('turning the crank all the way round keeps the loop closed', allClosed);
  ok('the rocker follows the textbook all the way round', worst < 1e-4, `worst ${worst.toExponential(2)} mm`);
  // a coupler moved by hand: the crank and rocker follow, as far as the joints allow
  const K = d.nodes.find(n => n.id === 'K')!,
    dragged = settleJoints(d, {
      ...d,
      nodes: d.nodes.map(n => (n.id === 'K' ? { ...n, pos: [K.pos[0] + 4, K.pos[1] + 3, 0] as V3 } : n)),
    });
  ok(
    'dragging the coupler moves the linkage and keeps it closed',
    closes(dragged) && !near(dragged.joints![0].v[0], d.joints![0].v[0], 1e-3),
  );
  // a rocker limit stops the crank where the rocker reaches it
  const limited = {
    ...dragged,
    joints: dragged.joints!.map(j => (j.id === 'rocker' ? { ...j, lo: [80], hi: [110] } : j)),
  };
  let L = settleJoints(dragged, limited);
  for (let deg = 0; deg <= 360; deg += 20)
    L = settleJoints(L, { ...L, joints: L.joints!.map(j => (j.id === 'crank' ? { ...j, v: [deg] } : j)) });
  const rv = L.joints!.find(j => j.id === 'rocker')!.v[0];
  ok(
    'a limit on the rocker holds while the crank is driven',
    rv >= 80 - 1e-6 && rv <= 110 + 1e-6 && closes(L),
    String(rv),
  );
  // a loop that can't close: a coupler too short to reach leaves the parts where they were
  const short = { ...d, joints: d.joints!.map(j => (j.id === 'c2' ? { ...j, ob: o(200) } : j)) },
    s2 = settleJoints(d, short);
  ok(
    "a loop that can't close leaves the parts as they were",
    nearV(s2.nodes[3].pos, d.nodes[3].pos),
    JSON.stringify(s2.nodes[3].pos),
  );
}

// ---------- contact: do two parts pass into each other? ----------
{
  // a 20 x 20 x 10 box mesh, bottom centre at its origin (12 triangles)
  const boxMesh = (w: number, d: number, h: number) => {
    const x = w / 2,
      y = d / 2,
      v = [
        [-x, -y, 0],
        [x, -y, 0],
        [x, y, 0],
        [-x, y, 0],
        [-x, -y, h],
        [x, -y, h],
        [x, y, h],
        [-x, y, h],
      ],
      f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    return { pos: Float32Array.from(v.flat()), idx: Uint32Array.from(f) };
  };
  const A = boxMesh(20, 20, 10),
    B = boxMesh(20, 20, 10),
    P = (pos: V3, q: [number, number, number, number] = [0, 0, 0, 1]) => ({ pos, q });
  ok('a box resting flat on another is touching, not passing in', !penetrates(A, P([0, 0, 0]), B, P([0, 0, 10])));
  ok('side by side, faces touching: not passing in', !penetrates(A, P([0, 0, 0]), B, P([20, 0, 0])));
  ok('apart: not passing in', !penetrates(A, P([0, 0, 0]), B, P([0, 0, 15])));
  ok('sunk 1 mm into it: passing in', penetrates(A, P([0, 0, 0]), B, P([0, 0, 9])));
  ok('half sunk and off to one side: passing in', penetrates(A, P([0, 0, 0]), B, P([7, 5, 5])));
  ok(
    'turned 45° and touching on an edge only: not passing in',
    !penetrates(A, P([0, 0, 0]), B, P([10 + 10 * Math.SQRT2, 0, 0], about([0, 0, 1], 45))),
  );
  ok(
    'turned 45° and pushed in by 1 mm: passing in',
    penetrates(A, P([0, 0, 0]), B, P([9 + 10 * Math.SQRT2, 0, 0], about([0, 0, 1], 45))),
  );
  ok('the same size box sunk 1 mm in, edges lined up: passing in', penetrates(A, P([0, 0, 0]), B, P([0, 0, 9])));
  ok(
    'a small box wholly inside a big one: passing in',
    penetrates(boxMesh(60, 60, 60), P([0, 0, 0]), B, P([0, 0, 20])),
  );
  // a big mesh still answers quickly
  const n = 120,
    pos: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) pos.push(i - n / 2, k - n / 2, Math.sin(i / 7) * 2);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      const a = i * (n + 1) + k;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  const sheet = { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) },
    t0 = performance.now(),
    hit = penetrates(sheet, P([0, 0, 0]), B, P([0, 0, -5])),
    t1 = performance.now();
  ok('a 28,800-triangle sheet through a box is caught, quickly', hit && t1 - t0 < 400, `${(t1 - t0).toFixed(0)} ms`);
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
