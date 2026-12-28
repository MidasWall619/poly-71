// Editing early: a change (round, bevel, push, hollow) remembers the edges and faces it was made on, and finds them
// again after anything earlier changes. Each case makes a part, picks edges on it, changes something earlier, and
// compares the result with the same part built fresh with the right edges picked on it directly.
import init from 'replicad-opencascadejs';
import * as r from 'replicad';
import { readFileSync } from 'fs';
import { build } from '../src/kernel/build';
import { SHAPES } from '../src/kernel/shapes';
import type { Ref } from '../src/shared/types';

const oc = await (init as any)({
  wasmBinary: readFileSync('node_modules/replicad-opencascadejs/dist/replicad_single.wasm'),
});
r.setOC(oc);

let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name} ${info}`);
  cond ? pass++ : fail++;
};
let id = 0;
const N = (type: string, params = {}, x: any = {}) =>
  ({
    id: type + ++id,
    type,
    name: type,
    params: { ...SHAPES[type].params, ...params },
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: '#fff',
    hole: false,
    steps: [],
    ...x,
  }) as any;
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= Math.max(tol, Math.abs(b) * 1e-6);
/** The edges of a built part that match a test, as references. */
const edges = (n: any, f: (e: any) => boolean): Ref[] =>
  build(n)
    .edges.filter(f)
    .map(e => e.ref);
const v = (n: any) => build(n).volume;

// a plate with a round hole; the hole's top rim rounded
const plate = (x: number, steps: any[] = []) =>
  N(
    'group',
    {},
    {
      steps,
      children: [
        N('box', { w: 60, d: 30, h: 10 }),
        N('cylinder', { w: 8, d: 8, h: 30 }, { hole: true, pos: [x, 0, -10] }),
      ],
    },
  );
const rimAt = (x: number) => (e: any) => e.kind === 'circle' && near(e.m[2], 10, 1e-3) && Math.abs(e.m[0] - x) < 6;
{
  const before = plate(-18),
    rim = edges(before, rimAt(-18));
  ok('the hole has one top rim to pick', rim.length === 1);
  // move the hole from one end of the plate to the other: 36 mm, more than half the plate
  const moved = plate(18, [{ type: 'round', refs: rim, v: 2 }]),
    fresh = plate(18, [{ type: 'round', refs: edges(plate(18), rimAt(18)), v: 2 }]),
    b = build(moved);
  ok(
    'a rounded hole rim moved across the part is still rounded',
    !b.errors[0] && near(v(moved), v(fresh)),
    `${v(moved).toFixed(3)} vs ${v(fresh).toFixed(3)}`,
  );
  ok(
    'and the history says it was found by its shape',
    /found again by its shape/.test(b.notes?.[0] ?? ''),
    b.notes?.[0] ?? '',
  );
  const still = plate(-18, [{ type: 'round', refs: rim, v: 2 }]);
  ok('left where it was, nothing is noted', !build(still).notes?.[0]);
}

// two holes the same: moving both far can't say which was meant, so it asks instead of guessing
{
  const two = (x: number, steps: any[] = []) =>
    N(
      'group',
      {},
      {
        steps,
        children: [
          N('box', { w: 80, d: 30, h: 10 }),
          N('cylinder', { w: 8, d: 8, h: 30 }, { hole: true, pos: [x, 0, -10] }),
          N('cylinder', { w: 8, d: 8, h: 30 }, { hole: true, pos: [x + 40, 0, -10] }),
        ],
      },
    );
  const rim = edges(two(-30), rimAt(-30));
  const b = build(two(-10, [{ type: 'round', refs: rim, v: 2 }]));
  ok(
    'two alike holes moved far: the step asks to be picked again, rather than guess',
    !!b.errors[0] && /Pick again/.test(b.errors[0]!),
    b.errors[0] ?? 'no error',
  );
  const small = two(-28, [{ type: 'round', refs: rim, v: 2 }]),
    fresh = two(-28, [{ type: 'round', refs: edges(two(-28), rimAt(-28)), v: 2 }]);
  ok('moved a little, the nearer one is still the one', !build(small).errors[0] && near(v(small), v(fresh)));
}

// an edge cut in two by something added earlier in the part: both pieces are rounded
{
  const block = (notch: boolean, steps: any[] = []) =>
    N(
      'group',
      {},
      {
        steps,
        children: [
          N('box', { w: 60, d: 30, h: 20 }),
          ...(notch ? [N('box', { w: 10, d: 10, h: 10 }, { hole: true, pos: [0, -15, 15] })] : []),
        ],
      },
    );
  const top = (e: any) => e.kind === 'line' && near(e.m[2], 20, 1e-3) && near(e.m[1], -15, 1e-3);
  const ref = edges(block(false), top);
  ok('the block has one front top edge', ref.length === 1);
  const after = block(true, [{ type: 'round', refs: ref, v: 3 }]),
    pieces = edges(block(true), top),
    fresh = block(true, [{ type: 'round', refs: pieces, v: 3 }]);
  ok('a notch added earlier cuts it in two', pieces.length === 2);
  ok(
    'and the round goes on along both pieces',
    !build(after).errors[0] && near(v(after), v(fresh)),
    `${v(after).toFixed(3)} vs ${v(fresh).toFixed(3)}`,
  );
}

// resizing earlier still works as it did: the edge keeps its place relative to the part
{
  const vE = edges(N('box'), e => e.kind === 'line' && Math.abs(e.ref.d[2]) > 0.99);
  const big = N('box', { w: 50, d: 30, h: 8 }, { steps: [{ type: 'round', refs: vE, v: 3 }] });
  ok(
    'a box made wider keeps its four rounded corners',
    !build(big).errors[0] && near(v(big), 50 * 30 * 8 - 4 * (9 - (Math.PI * 9) / 4) * 8),
  );
}

// a push changed earlier: the round after it still finds the top edges of the pushed face
{
  const box = N('box', { w: 20, d: 20, h: 20 }),
    topF = build(box).faces.find(f => near(f.c[2], 20, 1e-3))!.ref,
    pushed = (by: number, steps: any[] = []) =>
      N('box', { w: 20, d: 20, h: 20 }, { steps: [{ type: 'push', refs: [topF], v: by }, ...steps] }),
    topAt = (z: number) => (e: any) => e.kind === 'line' && near(e.m[2], z, 1e-3),
    topE = edges(pushed(10), topAt(30)),
    longer = pushed(25, [{ type: 'round', refs: topE, v: 2 }]),
    fresh = pushed(25, [{ type: 'round', refs: edges(pushed(25), topAt(45)), v: 2 }]);
  ok(
    'pushing the top further, the top edges stay rounded',
    topE.length === 4 && !build(longer).errors[1] && near(v(longer), v(fresh)),
    `${v(longer).toFixed(2)} vs ${v(fresh).toFixed(2)}`,
  );
}

// faces: a hollow made through a face that moved
{
  const tall = (h: number, steps: any[] = []) => N('box', { w: 30, d: 30, h }, { steps });
  const topF = build(tall(20)).faces.find(f => near(f.c[2], 20, 1e-3))!.ref,
    t = tall(50, [{ type: 'hollow', refs: [topF], v: 2 }]);
  ok(
    'a box made taller is still hollowed through its top',
    !build(t).errors[0] && near(v(t), 30 * 30 * 50 - 26 * 26 * 48, 1e-3),
    v(t).toFixed(2),
  );
}

// old designs (references without the new details) still find their edges as before
{
  const old = edges(N('box'), e => e.kind === 'line' && Math.abs(e.ref.d[2]) > 0.99).map(({ k, n, p, d }) => ({
    k,
    n,
    p,
    d,
  }));
  const b = N('box', { w: 50, d: 30, h: 8 }, { steps: [{ type: 'round', refs: old, v: 3 }] });
  ok(
    'references saved by older versions still work',
    !build(b).errors[0] && near(v(b), 50 * 30 * 8 - 4 * (9 - (Math.PI * 9) / 4) * 8),
  );
}

console.log(`Editing early: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
