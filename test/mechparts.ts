// The maker library's parts: every one builds with its own sizes and with each of its choices, sits on the bed,
// and says so plainly when a size can't work. Sizes that must match bought parts are checked against their tables.
import init from 'replicad-opencascadejs';
import * as R from 'replicad';
import { readFileSync } from 'fs';
import v8 from 'v8';
import vm from 'vm';
import { build } from '../src/kernel/build';
import { SHAPES } from '../src/kernel/shapes';
import { MECH, NEMA, BOARDS, WASHERS, GT2 } from '../src/kernel/mechparts';
import { solid } from '../src/kernel/build';
import { KITS } from '../src/app/makerkits';
const raw = (f: string) => {
  const b = readFileSync(f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
};
R.setOC(await (init as any)({ wasmBinary: raw('node_modules/replicad-opencascadejs/dist/replicad_single.wasm') }));
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const N = (type: string, params = {}) =>
  ({
    id: type,
    type,
    name: type,
    params: { ...SHAPES[type]?.params, ...params },
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: '#fff',
    hole: false,
    steps: [],
  }) as any;
const size = (r: any) => r.max.map((v: number, i: number) => v - r.min[i]);
const one = (t: string, params: any = {}, what = '') => {
  const s = performance.now();
  let r: any;
  try {
    r = build(N(t, params));
  } catch (e: any) {
    r = { fatal: e.message || String(e) };
  }
  ok(
    `${SHAPES[t].label}${what}`,
    !r.fatal && r.volume > 0.05 && r.min[2] > -0.02,
    r.fatal ||
      `${(performance.now() - s) | 0}ms ${size(r)
        .map((v: number) => v.toFixed(1))
        .join(' x ')}`,
  );
  return r;
};
ok(
  'every library part has a description and a section',
  MECH.every(t => SHAPES[t]?.lib && SHAPES[t]?.about),
);
for (const t of MECH) {
  one(t);
  // every choice of every choice field builds too
  for (const f of SHAPES[t].fields)
    if (f[4]?.startsWith('choice:'))
      for (const c of f[4].slice(7).split(','))
        if (c.split('=')[0] !== String(SHAPES[t].params[f[0]]))
          one(t, { [f[0]]: c.split('=')[0] }, `, ${f[1]}: ${c.split('=')[1]}`);
}
// sizes that have to fit bought parts
const plate = build(N('nemamount', { size: '17', slot: 0 }));
ok('a NEMA 17 plate is wider than its 31 mm bolt square', size(plate)[0] > 31 + 2 * 3.4);
ok('NEMA bolt squares are the ICS 16 ones', NEMA['17'][0] === 31 && NEMA['23'][0] === 47.14 && NEMA['17'][1] === 22);
ok(
  'a Raspberry Pi has its holes 58 by 49 apart',
  BOARDS.pi.holes[1][0] - BOARDS.pi.holes[0][0] === 58 && BOARDS.pi.holes[2][1] - BOARDS.pi.holes[0][1] === 49,
);
const pi = build(N('boardmount', { board: 'pi', margin: 3 }));
ok('the Pi mount is the board plus its border', Math.abs(size(pi)[0] - 91) < 0.01 && Math.abs(size(pi)[1] - 62) < 0.01);
const w = build(N('washer', { size: '5' }));
ok(
  'an M5 washer is 10 mm across and 1 mm thick',
  Math.abs(size(w)[0] - WASHERS['5'][1]) < 0.01 && Math.abs(size(w)[2] - 1) < 0.01,
);
const g = build(N('gt2pulley', { teeth: 20, hub: 0, m: 0 }));
// flanges are 1.6 mm beyond the teeth; the teeth sit on the GT2 outside diameter
ok(
  'a 20 tooth GT2 pulley has the GT2 outside diameter',
  Math.abs(size(g)[0] - ((20 * GT2.pitch) / Math.PI - 2 * GT2.pld + 3.2)) < 0.05,
);
const rk = build(N('rack', { teeth: 10, module: 2 }));
ok('a rack is its teeth times the circular pitch long', Math.abs(size(rk)[0] - 10 * Math.PI * 2) < 0.05);
// impossible sizes say what's wrong
const err = (t: string, p: any) => {
  try {
    const r = build(N(t, p));
    return r.fatal || '';
  } catch (e: any) {
    return e.message;
  }
};
ok('a shaft too big for its collar says so', /too big/.test(err('collar', { bore: 30, w: 18 })));
ok('a cam whose hole swallows it says so', /too wide/.test(err('cam', { base: 6, bore: 8 })));
ok('a grid plate with thousands of holes says so', /400 holes/.test(err('gridplate', { w: 1000, d: 1000, pitch: 5 })));
// kits: every part builds, and the parts that must fit together do
const placed = (p: any) => {
  let sh = solid(N(p.type, p.params)).shape.clone();
  if (p.rx) sh = sh.rotate(p.rx, [0, 0, 0], [1, 0, 0]);
  if (p.rz) sh = sh.rotate(p.rz, [0, 0, 0], [0, 0, 1]);
  return sh.translate(p.at);
};
const clash = (a: any, b: any) => {
  const x = a.intersect(b);
  return x.isEmpty?.() ? 0 : R.measureVolume(x);
};
// OpenCascade's objects are freed when JavaScript collects their handles, which only happens between tasks: a
// long run of builds in one go fills its memory. Collect and yield between kits, as the app's worker does between
// messages.
v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc') as () => void;
for (const k of KITS) {
  gc();
  await new Promise(r => setTimeout(r, 0));
  let bad = '';
  for (const p of k.parts) {
    let r: any;
    try {
      r = build(N(p.type, p.params));
    } catch (e: any) {
      r = { fatal: e?.message || String(e) };
    }
    if (r.fatal) bad = `${p.type}: ${r.fatal}`;
  }
  ok(`kit ${k.name}: every part builds`, !bad, bad);
}
const kit = (id: string) => KITS.find(k => k.id === id)!.parts;
{
  const g = kit('geartrain').filter(p => p.type === 'gear'),
    [a, b, c] = g.map(placed);
  const ab = clash(a, b),
    bc = clash(b, c);
  ok(
    'gear train: the gears mesh without overlapping',
    ab < 0.05 && bc < 0.05,
    `${ab.toFixed(3)}, ${bc.toFixed(3)} mm³`,
  );
  // and they really are in mesh: half a tooth's turn jams them
  const jam = clash(placed({ ...g[1], rz: (g[1].rz || 0) + 180 / 24 }), a);
  ok('gear train: turned half a tooth, they jam (so they are in mesh)', jam > 1, `${jam.toFixed(1)} mm³`);
}
{
  const [rk, pin] = kit('rackpinion').map(placed),
    v = clash(rk, pin),
    jam = clash(rk, placed({ ...kit('rackpinion')[1], rz: (kit('rackpinion')[1].rz || 0) + 180 / 12 }));
  ok(
    'rack and pinion mesh without overlapping, and jam half a tooth out',
    v < 0.05 && jam > 1,
    `${v.toFixed(3)} / ${jam.toFixed(1)} mm³`,
  );
}
for (const id of ['lever', 'pulleystand']) {
  const ps = kit(id).map(placed),
    pin = ps[ps.length - 1];
  let worst = 0;
  for (const s2 of ps.slice(0, -1)) worst = Math.max(worst, clash(pin, s2));
  ok(`${id}: the pin passes through every hole without touching`, worst < 0.05, `${worst.toFixed(3)} mm³`);
}
{
  const [w1, w2, axle, c1, c2] = kit('wheelaxle').map(placed);
  const t = Math.max(clash(axle, w1), clash(axle, w2), clash(axle, c1), clash(axle, c2), clash(w1, c1), clash(w2, c2));
  ok('wheel and axle: the axle runs through wheels and collars without touching', t < 0.05, `${t.toFixed(3)} mm³`);
}
{
  const [cm, follower] = kit('camfollower').map(placed),
    gap = clash(cm, follower);
  ok('cam and follower: the follower rests on the cam without cutting into it', gap < 0.05, `${gap.toFixed(3)} mm³`);
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
