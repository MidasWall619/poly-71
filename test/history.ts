// Checks the design history: numbering, rolling back and forward, edits made while rolled back, groups taken apart
// and put back together, switching features off, and moving them.
import {
  numberFeatures,
  rollBack,
  rollForward,
  features,
  toggleFeature,
  moveFeature,
  cutAt,
} from '../src/shared/history';
import type { Doc, Node } from '../src/shared/types';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const box = (id: string, w = 10): Node => ({
  id,
  type: 'box',
  name: id,
  params: { w, d: 10, h: 10 },
  pos: [0, 0, 0],
  q: [0, 0, 0, 1],
  color: '#fff',
  hole: false,
  steps: [],
});
const doc = (nodes: Node[]): Doc => ({ v: 1, name: 't', nodes, units: 'mm', snap: 1, mat: 200 });
const find = (d: Doc, id: string): Node | undefined => {
  const walk = (l: Node[]): Node | undefined => {
    for (const n of l) {
      if (n.id === id) return n;
      const k = n.children && walk(n.children);
      if (k) return k;
    }
  };
  return walk(d.nodes);
};

// Build a history: A (1), round on A (2), B (3), a group of A and B made later (4), a bevel on B inside it (5).
let d = numberFeatures(doc([box('A')]));
ok('a first part gets feature 1', d.nodes[0].seq === 1 && d.next === 1);
d = numberFeatures({ ...d, nodes: [{ ...d.nodes[0], steps: [{ type: 'round', refs: [], v: 2 }] }] });
d = numberFeatures({ ...d, nodes: [...d.nodes, box('B')] });
ok('features number in order', d.nodes[0].steps[0].seq === 2 && d.nodes[1].seq === 3);
const g: Node = {
  ...box('G'),
  type: 'group',
  params: { op: 'join', scale: 1 },
  pos: [5, 0, 0],
  children: d.nodes.map(n => ({ ...n, pos: [n.pos[0] - 5, n.pos[1], n.pos[2]] as any })),
};
d = numberFeatures({ ...d, nodes: [g] });
d = numberFeatures({
  ...d,
  nodes: [
    {
      ...d.nodes[0],
      children: d.nodes[0].children!.map(k =>
        k.id === 'B' ? { ...k, steps: [{ type: 'bevel', refs: [], v: 1 }] } : k,
      ),
    },
  ],
});
ok('a group and a change inside it are numbered', d.nodes[0].seq === 4 && find(d, 'B')!.steps[0].seq === 5);
const list = features(d);
ok(
  'the timeline lists all five in order',
  list.map(f => f.seq).join() === '1,2,3,4,5' && list[3].kind === 'group',
  list.map(f => f.name).join(' | '),
);

// Roll back to after feature 2: only A with its round, in its place in the world (the group taken apart)
let r = rollBack(d, 2);
ok('rolled back to 2 shows only A', r.nodes.length === 1 && r.nodes[0].id === 'A' && r.nodes[0].steps.length === 1);
ok(
  'a part taken out of a later group is back in its own place',
  near(r.nodes[0].pos[0], 0),
  JSON.stringify(r.nodes[0].pos),
);
ok('the timeline marks later features', features(r).filter(f => f.later).length === 3);
ok('rolling back keeps the full design', r.rolled?.full === d.nodes && r.rolled.from === 2);

// While rolled back: make A wider, and add a hollow to A (goes in at the marker)
r = numberFeatures({ ...r, nodes: [{ ...r.nodes[0], params: { ...r.nodes[0].params, w: 30 } }] });
r = numberFeatures({
  ...r,
  nodes: [{ ...r.nodes[0], steps: [...r.nodes[0].steps, { type: 'hollow', refs: [], v: 1 }] }],
});
const hs = r.nodes[0].steps[1].seq!;
ok('a change made while rolled back goes in at the marker', hs > 2 && hs < 3, String(hs));

// Roll forward: A is 30 wide, keeps round and hollow, and sits back inside the group with B and its bevel
let f = rollForward(r);
const A = find(f, 'A')!,
  G = find(f, 'G')!;
ok('rolling forward keeps the edit', A.params.w === 30);
ok('rolling forward keeps changes in history order', A.steps.map(s => s.type).join() === 'round,hollow');
ok('the later group is put back together', !!G && G.children!.map(k => k.id).join() === 'A,B');
ok('pieces go back to their place in the group', near(A.pos[0], -5), JSON.stringify(A.pos));
ok('later changes come back', find(f, 'B')!.steps[0].type === 'bevel');
ok('no longer rolled back', !f.rolled && f.nodes.length === 1);
ok(
  'the timeline is in order with the new feature',
  features(f)
    .map(x => x.name.split(' ')[0])
    .join() === 'A,Round,Hollow,B,Join,Bevel',
  features(f)
    .map(x => x.name)
    .join(' | '),
);

// Moving a part while rolled back moves it inside the group afterwards
r = rollBack(f, 3);
ok('rolled back to 3 shows A and B loose', r.nodes.map(n => n.id).join() === 'A,B');
r = { ...r, nodes: r.nodes.map(n => (n.id === 'B' ? { ...n, pos: [20, 0, 0] } : n)) };
f = rollForward(r);
ok(
  'a part moved while rolled back is moved in the group',
  near(find(f, 'B')!.pos[0], 15),
  JSON.stringify(find(f, 'B')!.pos),
);

// Deleting a part while rolled back deletes it and its later changes
r = rollBack(f, 3);
r = { ...r, nodes: r.nodes.filter(n => n.id !== 'B') };
f = rollForward(r);
ok('a part deleted while rolled back stays deleted', !find(f, 'B') && find(f, 'G')!.children!.length === 1);

// A part added while rolled back is kept
r = rollBack(f, 1);
r = numberFeatures({ ...r, nodes: [...r.nodes, box('C')] });
f = rollForward(r);
ok('a part made while rolled back is kept', !!find(f, 'C') && find(f, 'C')!.seq! > 1 && find(f, 'C')!.seq! < 2);

// Switching off, and moving
let t = numberFeatures(
  doc([
    {
      ...box('P'),
      steps: [
        { type: 'round', refs: [], v: 1 },
        { type: 'bevel', refs: [], v: 2 },
      ],
    },
  ]),
);
const t2 = toggleFeature(t, { id: 'P', step: 0 });
ok('a change can be switched off', t2.nodes[0].steps[0].off === true && features(t2)[1].off);
const t3 = toggleFeature(t, { id: 'P' });
ok('a part switched off is hidden', t3.nodes[0].off === true && t3.nodes[0].hidden === true);
const mv = moveFeature(t, 3, -1);
ok(
  'moving a change earlier swaps the order changes are made',
  'doc' in mv && mv.doc.nodes[0].steps.map(s => s.type).join() === 'bevel,round',
);
const bad = moveFeature(t, 2, -1);
ok('a change cannot move before its part', 'why' in bad);
ok('cutting at 0 leaves nothing', cutAt(t.nodes, 0).length === 0);

// joints are features too: numbered, rolled back and forward, switched off
{
  let j = numberFeatures(doc([box('A'), box('B')]));
  j = numberFeatures({
    ...j,
    joints: [
      {
        id: 'J',
        name: 'Joint 1',
        type: 'revolute',
        a: 'A',
        oa: { p: [0, 0, 10], z: [0, 0, 1] },
        b: 'B',
        ob: { p: [0, 0, 0], z: [0, 0, -1] },
        v: [30],
      },
    ],
  });
  ok('a joint gets the next number', j.joints![0].seq === 3);
  ok(
    'a joint shows in the timeline',
    features(j)
      .map(f => f.kind)
      .join() === 'part,part,joint',
  );
  const r = rollBack(j, 2);
  ok('rolling back before a joint takes it out', r.joints!.length === 0 && r.rolled!.joints!.length === 1);
  const f = rollForward({
    ...r,
    nodes: r.nodes.map(n => (n.id === 'B' ? { ...n, params: { ...n.params, w: 40 } } : n)),
  });
  ok(
    'rolling forward puts the joint back',
    f.joints!.length === 1 && f.joints![0].v[0] === 30 && find(f, 'B')!.params.w === 40,
  );
  ok('a joint can be switched off', toggleFeature(j, { id: 'J', kind: 'joint' }).joints![0].off === true);
  ok('a joint cannot move before its parts', 'why' in moveFeature(j, 3, -1));
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
