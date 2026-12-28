// Lofts with guide rails and start/end conditions (src/kernel/loftguide.ts), checked against shapes worked out by
// hand: a frustum whose ends leave straight out, a cylinder pulled out to one curved rail and swollen to two, a
// loft carrying on up the walls of the box it starts on, and one rising out of a face with no crease.
import init from 'replicad-opencascadejs';
import * as r from 'replicad';
import { readFileSync } from 'fs';
import { build, solid } from '../src/kernel/build';
import { SHAPES } from '../src/kernel/shapes';
const oc = await (init as any)({
  wasmBinary: readFileSync('node_modules/replicad-opencascadejs/dist/replicad_single.wasm'),
});
r.setOC(oc);

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const N = (type: string, params = {}, x: any = {}) =>
  ({
    id: type + Math.random(),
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
const P = Math.PI;
const sk = (e: any, x: any = {}) => N('sketch', { entities: e }, x);
const lines = (e: any, x: any = {}) => N('sketch', { entities: e, op: 'lines' }, x);
const circ = (rr: number) => ({ t: 'circle', c: [0, 0], r: rr });
const rect = (x: number, y: number, w: number, h: number) =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map((p, i, a) => ({ t: 'line', a: p, b: a[(i + 1) % 4] }));
const at = (e: any, z: number) => sk(e, { pos: [0, 0, z] });
const up: [number, number, number, number] = [Math.SQRT1_2, 0, 0, Math.SQRT1_2]; // stood up: the sketch's y is z
const L = (params: any, kids: any[]) => N('loft', params, { children: kids });
/** Area of the solid's cut at height z (a thin slab's volume over its thickness). */
const areaAt = (n: any, z: number) => {
  const s = solid(n).shape,
    t = 0.01,
    slab = r.makeBox([-500, -500, z - t / 2], [500, 500, z + t / 2]);
  return r.measureVolume(s.intersect(slab)) / t;
};
const vol = (n: any) => {
  const b = build(n);
  if (b.fatal || b.errors.some(Boolean)) console.log('   ', b.fatal, b.errors);
  return b.volume;
};

// ---------- straight out at both ends ----------
{
  const free = L({}, [at([circ(10)], 0), at([circ(5)], 30)]),
    out = L({ start: 'out', end: 'out' }, [at([circ(10)], 0), at([circ(5)], 30)]),
    // radius 10 − 5·(3t² − 2t³) over 30 mm: the ends leave and arrive straight up
    want = 30 * P * (100 - 100 * 0.5 + 25 * (13 / 35)),
    vf = vol(free),
    vo = vol(out);
  ok(
    'a free loft from ⌀20 to ⌀10 is a cone frustum',
    Math.abs(vf / ((P * 30 * (100 + 50 + 25)) / 3) - 1) < 1e-3,
    vf.toFixed(1),
  );
  ok(
    'Straight out at both ends: the sides leave and arrive upright (smooth-step radius)',
    Math.abs(vo / want - 1) < 0.003,
    `${vo.toFixed(1)} vs ${want.toFixed(1)}`,
  );
  const r1 = Math.sqrt(areaAt(out, 0.6) / P);
  ok(
    'just above the start it is still ⌀20 across',
    Math.abs(r1 - 10) < 0.02,
    `r ${r1.toFixed(3)} at 0.6 mm (free: ${Math.sqrt(areaAt(free, 0.6) / P).toFixed(3)})`,
  );
  const tilt = vol(L({ start: 'out', starta: 30 }, [at([circ(10)], 0), at([circ(5)], 30)]));
  ok('tilting the start outward makes it fuller', tilt > vo * 0.98 && tilt > vf, tilt.toFixed(0));
}

// ---------- one rail, two rails ----------
{
  // a rail bulging out to x = 16 halfway up: the circle through (10, 0), (16, 20), (10, 40) in the x–z plane
  const arc = (x: number) => ({ t: 'arc', a: [x * 10, 0], m: [x * 16, 20], b: [x * 10, 40] }),
    c = -61 / 3,
    rho = Math.hypot(10 - c, 20),
    R = (z: number) => c + Math.sqrt(rho * rho - (z - 20) ** 2);
  const one = L({ lines: 'rails' }, [at([circ(10)], 0), at([circ(10)], 40), lines([arc(1)], { q: up })]),
    b1 = build(one);
  ok(
    'one rail: the loft is pulled out to it (16 mm out halfway up)',
    Math.abs(b1.max[0] - 16) < 0.05 && Math.abs(b1.min[0] + 10) < 0.05,
    `x ${b1.min[0].toFixed(3)} to ${b1.max[0].toFixed(3)} ${b1.fatal || ''}`,
  );
  const two = L({}, [at([circ(10)], 0), at([circ(10)], 40), lines([arc(1)], { q: up }), lines([arc(-1)], { q: up })]),
    b2 = build(two);
  let want = 0;
  for (let i = 0; i < 4000; i++) {
    const z = (i + 0.5) / 100;
    want += P * R(z) ** 2 * 0.01;
  }
  ok(
    'two rails: it swells round to touch both (a circle of radius R(z) at every height)',
    Math.abs(b2.volume / want - 1) < 0.004,
    `${b2.volume.toFixed(0)} vs ${want.toFixed(0)}`,
  );
  ok('and as wide across as along', Math.abs(b2.max[1] - 16) < 0.08, `y up to ${b2.max[1].toFixed(3)}`);
  const miss = build(
    L({ lines: 'rails' }, [
      at([circ(10)], 0),
      at([circ(10)], 40),
      lines([{ t: 'line', a: [30, 0], b: [30, 40] }], { q: up }),
    ]),
  );
  ok(
    'a rail that misses a profile is turned away with a reason',
    /doesn't touch profile 1/.test(miss.fatal || ''),
    miss.fatal,
  );
}

// ---------- carrying on from the part it starts on ----------
{
  const box = N('box', { w: 30, d: 30, h: 10 }, { pos: [0, 0, 0] }),
    bb = build(box),
    // the box as a body in the loft's space (the loft sits at the origin)
    body = { n: box, pos: [0, 0, 0], q: [0, 0, 0, 1] },
    z0 = bb.max[2],
    lo = bb.min,
    hi = bb.max,
    sq = rect(lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]);
  const free = L({}, [at(sq, z0), at([circ(8)], z0 + 30)]),
    face = L({ start: 'face', startBody: body }, [at(sq, z0), at([circ(8)], z0 + 30)]),
    a0 = (hi[0] - lo[0]) * (hi[1] - lo[1]),
    af = areaAt(free, z0 + 0.5),
    ac = areaAt(face, z0 + 0.5);
  ok(
    "carrying on from a box: half a mm up, the loft is still the box's full size",
    ac > a0 * 0.995,
    `${ac.toFixed(1)} of ${a0.toFixed(1)} mm² (free: ${af.toFixed(1)})`,
  );
  ok('where a free loft has already narrowed', af < a0 * 0.995);
  // a smaller circle drawn in the middle of a big face: it rises out of the face with no crease
  const plate = N('box', { w: 60, d: 60, h: 10 }),
    pb = build(plate),
    top = pb.max[2],
    mid = [(pb.min[0] + pb.max[0]) / 2, (pb.min[1] + pb.max[1]) / 2],
    disc = (rr: number, z: number) => sk([{ t: 'circle', c: mid, r: rr }], { pos: [0, 0, z] }),
    blend = L({ start: 'face', startBody: { n: plate, pos: [0, 0, 0], q: [0, 0, 0, 1] } }, [
      disc(10, top),
      disc(5, top + 20),
    ]),
    ab = areaAt(blend, top + 0.3);
  const bl = build(blend);
  ok(
    'a profile inside a face flares out to meet it smoothly (wider just above than the profile)',
    ab > P * 100 * 1.02,
    `${ab.toFixed(1)} vs ${(P * 100).toFixed(1)} mm²`,
  );
  ok('without dipping below the face', bl.min[2] > top - 0.02, `lowest ${(bl.min[2] - top).toFixed(3)} mm`);
  const off = build(L({ start: 'face', startBody: body }, [at([circ(5)], z0 + 5), at([circ(3)], z0 + 30)]));
  ok("a profile that isn't on the part says so", /isn't on a face/.test(off.fatal || ''), off.fatal);
}

console.log(`Loft rails and ends: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
