// Do the maker parts really work? Threads must turn and hold, hinges must swing, and dense meshes must survive a round trip.
import init from 'replicad-opencascadejs';
import * as R from 'replicad';
import { readFileSync } from 'fs';
import { build, solid } from '../src/kernel/build';
import { SHAPES } from '../src/kernel/shapes';
import {
  body,
  buildMesh,
  isMesh,
  manifoldReady,
  parseSTL,
  parseOBJ,
  intake,
  put,
  skin,
  toSTL,
  toOBJ,
  meshed,
} from '../src/kernel/mesh';
import { pitchOf } from '../src/kernel/threads';
const raw = (f: string) => {
  const b = readFileSync(f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
};
R.setOC(await (init as any)({ wasmBinary: raw('node_modules/replicad-opencascadejs/dist/replicad_single.wasm') }));
const M = await manifoldReady(raw('node_modules/manifold-3d/manifold.wasm'));
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const N = (type: string, params = {}, x: any = {}) =>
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
      ...x,
    }) as any,
  vol = (b: any) => (b.isEmpty() ? 0 : b.volume());
// the maker library's own parts are checked in mechparts.ts
for (const t of Object.keys(SHAPES).filter(k => SHAPES[k].maker && SHAPES[k].shelf !== false)) {
  const n = N(t),
    s = performance.now();
  let r: any;
  try {
    r = isMesh(n) ? buildMesh(n) : build(n);
  } catch (e: any) {
    r = { fatal: e.message || String(e) };
  }
  const ex = isMesh(n) ? build(n) : r;
  ok(
    t,
    !r.fatal && r.volume > 1 && r.min[2] > -0.02 && !ex.fatal,
    r.fatal ||
      ex.fatal ||
      `${(performance.now() - s) | 0}ms ${r.max.map((v: number, i: number) => (v - r.min[i]).toFixed(1)).join(' x ')} ${r.mesh ? r.mesh + ' triangles' : r.faces.length + ' faces'}`,
  );
}
for (const m of [3, 5, 8, 12, 20]) {
  const b = body(N('bolt', { m, h: m * 3, head: 'hex' })).body,
    n = body(N('nut', { m, h: m * 0.8 })).body,
    P = pitchOf({ m }),
    at = P * 2,
    free = vol(b.intersect(n.translate([0, 0, at]))),
    half = [0.25, 0.5, 0.75].map(q => vol(b.intersect(n.rotate([0, 0, q * 360]).translate([0, 0, at + q * P])))),
    grip = vol(b.intersect(n.translate([0, 0, at + P / 2])));
  ok(
    `M${m} nut turns on its bolt and can't slide off`,
    free < 1e-3 && Math.max(...half) < 1e-3 && grip > m * 0.05,
    `rub ${Math.max(free, ...half).toFixed(4)} mm³, grip ${grip.toFixed(1)} mm³`,
  );
}
{
  const g = N(
      'group',
      { scale: 1, op: 'union' },
      { type: 'group', children: [N('box', { w: 20, d: 20, h: 15 }), N('tap', { m: 8, h: 15 }, { hole: true })] },
    ),
    k = body(g).body,
    b = body(N('bolt', { m: 8, h: 25 })).body;
  ok(
    'bolt screws into a threaded hole in a box',
    vol(k.intersect(b.translate([0, 0, -P0(8)]))) < 1e-3 && vol(k) < 6000 - Math.PI * 9 * 15,
    vol(k).toFixed(0),
  );
  function P0(m: number) {
    return pitchOf({ m }) * 2;
  }
}
for (const h of ['socket', 'hex', 'dome', 'flat', 'thumb', 'none']) {
  const b = body(N('bolt', { head: h })).body;
  ok(
    `${h} head is one sealed body`,
    b.status() === 'NoError' && b.decompose().length === 1 && b.genus() === 0,
    `genus ${b.genus()}`,
  );
}
for (const s of ['hex', 'round', 'wing']) {
  const b = body(N('nut', { style: s })).body;
  ok(`${s} nut`, b.decompose().length === 1 && b.genus() === 1);
}
{
  const s = solid(N('hinge')).shape as any,
    l = s.solids.map((x: any) => meshed(x));
  const ov = l[0].intersect(l[1]);
  ok(
    'hinge prints as two free leaves',
    l.length === 2 && vol(ov) < 1e-3,
    `${l.length} pieces, overlap ${vol(ov).toFixed(4)} ${ov.isEmpty() ? '' : JSON.stringify(ov.boundingBox())}`,
  );
  const z = 3.3;
  let worst = 0;
  for (const a of [15, 45, 90, 135, 175])
    worst = Math.max(
      worst,
      (o => {
        if (vol(o) > 0.05) console.log('     at', a, vol(o).toFixed(2), JSON.stringify(o.boundingBox()));
        return vol(o);
      })(l[1].translate([0, 0, -z]).rotate([-a, 0, 0]).translate([0, 0, z]).intersect(l[0])),
    );
  ok('hinge swings from flat to shut without catching', worst < 0.05, `worst overlap ${worst.toFixed(3)} mm³`);
  const pull = vol(l[1].translate([3, 0, 0]).intersect(l[0])),
    off = vol(l[1].translate([0, -2.5, 0]).intersect(l[0]));
  ok("hinge can't be pulled apart", pull > 1 && off > 0.5, `${pull.toFixed(1)}, ${off.toFixed(1)}`);
}
{
  // a bumpy sphere with more than a million triangles, as STL and OBJ
  const U = 1024,
    V = 512,
    p = new Float32Array(U * V * 2 * 9);
  let o = 0;
  const P = (i: number, j: number) => {
      const a = (i / U) * 2 * Math.PI,
        b = (j / V) * Math.PI,
        r = 30 + Math.sin(a * 20) * Math.sin(b * 18) * 0.8;
      return [r * Math.sin(b) * Math.cos(a), r * Math.sin(b) * Math.sin(a), r * Math.cos(b)].map(Math.fround);
    },
    tri = (...q: number[][]) => {
      for (const z of q) {
        p[o++] = z[0];
        p[o++] = z[1];
        p[o++] = z[2];
      }
    };
  for (let i = 0; i < U; i++)
    for (let j = 0; j < V; j++) {
      const i2 = (i + 1) % U,
        a = P(i, j),
        b = P(i2, j),
        c = j === V - 1 ? [0, 0, Math.fround(-30)] : P(i2, j + 1),
        d = j === V - 1 ? [0, 0, Math.fround(-30)] : P(i, j + 1),
        A = j === 0 ? [0, 0, 30] : a,
        B = j === 0 ? [0, 0, 30] : b;
      tri(A, d, c);
      tri(A, c, B);
    }
  const n0 = o / 9,
    b = new ArrayBuffer(84 + n0 * 50),
    d = new DataView(b);
  d.setUint32(80, n0, true);
  for (let i = 0; i < n0; i++) for (let k = 0; k < 9; k++) d.setFloat32(84 + i * 50 + 12 + k * 4, p[i * 9 + k], true);
  let t = performance.now();
  const s = parseSTL(b),
    T1 = performance.now() - t;
  t = performance.now();
  const r = intake(s),
    T2 = performance.now() - t;
  ok(
    'a million-triangle STL comes in whole',
    r.closed && r.tris > 1.04e6,
    `${(b.byteLength / 1e6) | 0} MB, ${r.tris.toLocaleString()} triangles, read ${T1 | 0}ms, checked ${T2 | 0}ms`,
  );
  put('big', r.data);
  t = performance.now();
  const part = N('mesh', { asset: 'big', scale: 1 }),
    B = buildMesh(part);
  ok(
    'ready to show',
    B.mesh! > 1.04e6 && Math.abs(B.volume / ((4 / 3) * Math.PI * 27000) - 1) < 0.02,
    `${(performance.now() - t) | 0}ms`,
  );
  t = performance.now();
  const cut = N(
      'group',
      { scale: 1, op: 'union' },
      {
        children: [
          part,
          N('cylinder', { w: 20, d: 20, h: 100 }, { hole: true }),
          N('tap', { m: 30, h: 20, pitch: 3 }, { hole: true, pos: [0, 0, 45] }),
        ],
      },
    ),
    C = buildMesh(cut);
  ok(
    'drilled and threaded at full detail',
    C.mesh! > 7e5 && C.volume < B.volume - 15000,
    `${(performance.now() - t) | 0}ms, ${C.mesh!.toLocaleString()} triangles`,
  );
  t = performance.now();
  const out = toSTL(skin([cut])),
    back = intake(parseSTL(out));
  ok(
    'exports sealed, at full detail',
    back.closed && back.tris === C.mesh,
    `${(out.byteLength / 1e6) | 0} MB in ${(performance.now() - t) | 0}ms`,
  );
  t = performance.now();
  const obj = toOBJ(skin([part]), 'ball'),
    ob = intake(parseOBJ(obj));
  ok(
    'OBJ out and back in',
    ob.closed && ob.tris === B.mesh,
    `${(obj.byteLength / 1e6) | 0} MB in ${(performance.now() - t) | 0}ms`,
  );
  const thin = buildMesh({ ...part, steps: [{ type: 'thin', v: 0.05 }] });
  ok(
    'simplify thins it out',
    thin.mesh! < B.mesh! * 0.6 && Math.abs(thin.volume / B.volume - 1) < 0.003,
    thin.mesh!.toLocaleString(),
  );
  const half = buildMesh({ ...part, steps: [{ type: 'slice', axis: 'z', v: (B.max[2] - B.min[2]) / 2, keep: 'low' }] });
  ok(
    'cut flat',
    Math.abs(half.volume / B.volume - 0.5) < 0.01,
    (half.volume / B.volume).toFixed(3) + ' ' + half.errors.join(),
  );
  const leak = new ArrayBuffer(84 + (n0 - 40) * 50);
  new Uint8Array(leak).set(new Uint8Array(b, 0, leak.byteLength));
  new DataView(leak).setUint32(80, n0 - 40, true);
  const L = intake(parseSTL(leak));
  ok('a leaky mesh gets mended', L.closed && L.mended > 0, `${L.mended} gaps`);
}
{
  const q = parseOBJ(
      new TextEncoder().encode(
        '# cube\nv 0 0 0\nv 10 0 0\nv 10 10 0\nv 0 10 0\nv 0 0 1e1\nv 10 0 10\nv 10 10 10\nv 0 10 10\nvt 0 0\nf 4/1 3/1 2/1 1/1\nf 5//1 6//1 7//1 8//1\nf 1 2 6 5\nf 2 3 7 6\nf -6 -5 -1 -2\nf 4 1 5 8\n',
      ).buffer as ArrayBuffer,
    ),
    r = intake(q);
  put('cube', r.data);
  ok(
    'OBJ with squares, slashes and negative numbers',
    r.closed && Math.abs(buildMesh(N('mesh', { asset: 'cube', scale: 1 })).volume - 1000) < 1e-3,
    `${r.tris} triangles`,
  );
}
{
  // fursuit parts: sealed, and a real head has to fit inside the head base
  const seal = (n: any) => {
    const b = body(n).body;
    return { b, ok: b.status() === 'NoError' && b.volume() > 100 };
  };
  for (const t of Object.keys(SHAPES).filter(k => SHAPES[k].suit)) {
    const s = performance.now(),
      n = N(t),
      r = buildMesh(n),
      q = seal(n);
    ok(
      SHAPES[t].label,
      q.ok && !r.fatal && Math.abs(r.min[2]) < 0.02 && q.b.decompose().length === (t === 'jawhinge' ? 3 : 1),
      `${(performance.now() - s) | 0}ms ${r.max.map((v: number, i: number) => (v - r.min[i]).toFixed(0)).join(' x ')}`,
    );
  }
  for (const kind of ['cat', 'dog', 'fox', 'bear', 'deer', 'dragon'])
    for (const around of kind === 'cat' ? [520, 580, 640] : [580]) {
      const p = { around, kind, fine: 4 },
        b = body(N('headbase', p)).body,
        k = around / 580,
        bb = b.boundingBox(),
        back = bb.max[1] - (103.5 * k + 14 + 3),
        head = M.Manifold.sphere(1, 96)
          .scale([80.6 * k, 103.6 * k, 112 * k])
          .translate([0, back, 128 * k]),
        neck = M.Manifold.cylinder(60 * k, 72 * k, 72 * k, 64).translate([0, back, -20]);
      ok(
        `a ${around} mm head fits in the ${kind}`,
        vol(b.intersect(head)) < 0.5 && vol(b.intersect(neck)) < 0.5,
        `touching ${vol(b.intersect(head)).toFixed(2)} mm3`,
      );
    }
  for (const [t, p] of [
    ['eyeblank', { kind: 'almond', slit: 'slit', side: 'left' }],
    ['eyeblank', { kind: 'sleepy' }],
    ['eyeblank', { kind: 'round', flange: 0 }],
    ['suitnose', { kind: 'dog' }],
    ['suitnose', { kind: 'bear', w: 70 }],
    ['jawset', { row: 'lower', teeth: 4 }],
    ['fanmount', { size: '120', grill: 'rings', lip: 25 }],
    ['fanmount', { size: '25', grill: 'none' }],
    ['footsole', { shoe: 230, toes: 3, tread: 0, rim: 0 }],
    ['sewclaw', { flange: 0 }],
    ['suithorn', { ridges: 0, curve: 0 }],
    ['headbase', { cover: 'face', mouth: 0, vents: 'none', eyes: 0 }],
  ] as any)
    ok(`${t} ${Object.values(p).join(' ')}`, seal(N(t, p)).ok);
}
console.log(pass, 'passed', fail, 'failed');
if (fail) process.exit(1);
