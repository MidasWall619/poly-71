import { open } from './browser.mjs';
import { readFileSync } from 'fs';
const h = await open({ width: 1500, height: 900 });
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, q, x = '') => {
  q ? pass++ : fail++;
  console.log((q ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const q = (f, a) => p.evaluate(f, a),
  near = (a, b, t = 0.001) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(250);
};
const last = () =>
  q(() => {
    const n = cub.S.doc.nodes.at(-1),
      b = cub.S.built.get(n.id);
    return {
      t: n.type,
      pos: n.pos,
      q: n.q,
      v: b?.volume,
      mesh: b?.mesh,
      f: b?.fatal,
      e: b?.errors,
      sz: b && b.max.map((x, i) => x - b.min[i]),
      hole: n.hole,
    };
  });
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 120000 });
await q(() => cub.Files.fresh());
await settle(400);
// a dense sculpt, 720,000 triangles
const t0 = Date.now();
const r = await q(async () => {
  const U = 800,
    V = 450,
    n = U * (2 * V - 2),
    b = new ArrayBuffer(84 + n * 50),
    d = new DataView(b);
  d.setUint32(80, n, true);
  let o = 84;
  const P = (i, j) => {
    const a = ((i % U) / U) * 2 * Math.PI,
      c = (j / V) * Math.PI,
      r = 25 + Math.sin(a * 9) * Math.sin(c * 7) * 2;
    return j === 0
      ? [0, 0, 25]
      : j === V
        ? [0, 0, -25]
        : [r * Math.sin(c) * Math.cos(a), r * Math.sin(c) * Math.sin(a), r * Math.cos(c)];
  };
  const T = (...q) => {
    let k = o + 12;
    for (const z of q)
      for (const x of z) {
        d.setFloat32(k, x, true);
        k += 4;
      }
    o += 50;
  };
  for (let i = 0; i < U; i++)
    for (let j = 0; j < V; j++) {
      const a = P(i, j),
        b1 = P(i + 1, j),
        c = P(i + 1, j + 1),
        e = P(i, j + 1);
      if (j < V - 1) T(a, e, c);
      if (j > 0) T(a, c, b1);
    }
  const t = performance.now();
  await cub.Files.take({ name: 'Dragon egg.stl', data: b });
  return { n, ms: performance.now() - t };
});
await settle(300);
let n = await last();
ok('720,000-triangle STL', n.t === 'mesh' && n.mesh === r.n, `${n.mesh?.toLocaleString()} triangles in ${r.ms | 0}ms`);
console.log('      ', await p.locator('#toast').textContent());
const hover = await q(() => {
  const t = performance.now();
  for (let i = 0; i < 40; i++) cub.V.pick(600 + i * 5, 430);
  return (performance.now() - t) / 40;
});
ok('pointing at it is instant', hover < 5, hover.toFixed(2) + 'ms');
await h.p.screenshot({ path: 'test/out/egg.png' });
await cmd('thread 20 25');
await q(() => {
  const S = cub.S,
    [a, b] = S.doc.nodes,
    A = S.built.get(a.id);
  S.set(S.patch(b.id, { pos: [a.pos[0], a.pos[1], A.max[2] - 24] }));
  S.select([a.id, b.id]);
});
const t1 = Date.now();
await cmd('group');
await settle(200);
n = await last();
ok(
  'threaded hole cut into the sculpt',
  n.t === 'group' && n.mesh > 6e5 && !n.f && n.v < 65000,
  `${Date.now() - t1}ms ${n.v | 0}`,
);
await q(() => cub.S.select([]));
await settle(200);
await h.p.screenshot({ path: 'test/out/egg2.png' });
const [d] = await Promise.all([p.waitForEvent('download'), q(() => cub.Files.export('stl'))]);
await d.saveAs('test/out/egg.stl');
const tri = readFileSync('test/out/egg.stl').readUInt32LE(80);
ok('exports every triangle', tri === n.mesh, tri);
const [d2] = await Promise.all([p.waitForEvent('download'), q(() => cub.Files.save())]);
await d2.saveAs('test/out/egg.cub');
const size = readFileSync('test/out/egg.cub').length;
await p.waitForTimeout(800);
await p.reload();
await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
await settle(300);
n = await last();
ok('still there after a reload', n.mesh === tri && !n.f, n.f || '');
const fresh = await q(async () => {
  const r = indexedDB.deleteDatabase('cub');
  return 1;
});
void fresh;
const bytes = readFileSync('test/out/egg.cub').toString('base64');
await q(() => cub.S.load({ ...cub.S.doc, nodes: [] }));
await q(async b => {
  const u = Uint8Array.from(atob(b), c => c.charCodeAt(0));
  await cub.Files.take({ name: 'egg.cub', data: u.buffer });
}, bytes);
await settle(300);
n = await last();
ok('.cub file carries its mesh', n.mesh === tri, `${(size / 1e6).toFixed(1)} MB`);
await q(() => cub.Files.fresh());
await settle(300);
await q(() =>
  cub.Files.take({
    name: 'cube.obj',
    data: new TextEncoder().encode(
      'v 0 0 0\\nv 20 0 0\\nv 20 20 0\\nv 0 20 0\\nv 0 0 20\\nv 20 0 20\\nv 20 20 20\\nv 0 20 20\\nf 4 3 2 1\\nf 5 6 7 8\\nf 1 2 6 5\\nf 2 3 7 6\\nf 3 4 8 7\\nf 4 1 5 8\\n'.replaceAll(
        '\\n',
        '\n',
      ),
    ).buffer,
  }),
);
await settle(200);
n = await last();
ok(
  'simple OBJ becomes exact, with faces to push',
  n.t === 'import' && near(n.v, 8000) && (await q(() => cub.S.built.get(cub.S.doc.nodes[0].id).faces.length === 6)),
);
await cmd('round 3');
await settle(400);
n = await last();
ok('and its edges can be rounded', n.v < 8000 && !n.e[0], n.v?.toFixed(0));
// maker shelf: drop a screw hole on a part, it sinks in
await q(() => cub.Files.fresh());
await settle(300);
await cmd('box 40 40 12');
await cmd('home');
await p.waitForTimeout(500);
await p.keyboard.press('Escape');
const it = p.locator('[data-t=screwhole]');
await it.scrollIntoViewIfNeeded();
const b = await it.boundingBox(),
  at = await q(() => {
    const s = cub.V.screen(cub.V.cam.position.clone().set(cub.S.doc.nodes[0].pos[0], cub.S.doc.nodes[0].pos[1], 12)),
      r = cub.V.el.getBoundingClientRect();
    return [s.x + r.left, s.y + r.top];
  });
await p.mouse.move(b.x + 20, b.y + 20);
await p.mouse.down();
for (let i = 1; i < 9; i++)
  await p.mouse.move(b.x + 20 + ((at[0] - b.x - 20) * i) / 8, b.y + 20 + ((at[1] - b.y - 20) * i) / 8);
await p.waitForTimeout(60);
await p.mouse.up();
await settle(300);
n = await last();
ok(
  'screw hole drops into a face, not onto it',
  n.t === 'screwhole' && n.hole && near(n.pos[2], 0),
  JSON.stringify(n.pos),
);
await cmd('all');
await cmd('group');
n = await last();
ok('and stays exact', !n.mesh && n.v < 19200 && n.v > 18500, n.v?.toFixed(0));
await cmd('slice z 5');
let m = await q(() => cub.S.doc.nodes.map(x => cub.S.built.get(x.id).volume));
ok('cut in two, nothing lost', m.length === 2 && near(m[0] + m[1], n.v, 0.0005), m.map(x => x | 0).join(' + '));
await q(() => cub.Files.fresh());
await settle(300);
await cmd('projectbox 90 60 35');
await settle(800);
m = await q(() =>
  cub.S.doc.nodes.map(x => ({
    f: cub.S.built.get(x.id).fatal,
    e: cub.S.built.get(x.id).errors.filter(Boolean),
    v: cub.S.built.get(x.id).volume | 0,
    m: cub.S.built.get(x.id).mesh,
  })),
);
ok('project box with screw-on lid', m.length === 2 && m.every(x => !x.f && !x.e.length && !x.m), JSON.stringify(m));
await p.screenshot({ path: 'test/out/pbox.png' });
await q(() => cub.Files.fresh());
await settle(300);
for (const [c, k] of [
  ['bolt 10 30', 'bolt'],
  ['nut 10', 'nut'],
  ['hinge', 'hinge'],
  ['knob', 'knob'],
  ['snap', 'snap'],
  ['standoff', 'standoff'],
  ['rod 12 30', 'rod'],
  ['dovetail', 'dovetail'],
  ['hull 120 18 12', 'hull'],
]) {
  await cmd(c);
  n = await last();
  ok(k, n.t === k && !n.f, n.sz?.map(x => x.toFixed(1)).join(' x '));
}
await q(() => {
  cub.S.select([]);
  cub.V.fit([]);
});
await settle(700);
await p.screenshot({ path: 'test/out/maker.png' });
await q(() => {
  cub.S.select([cub.S.doc.nodes[0].id]);
});
await settle(200);
await p.locator('select[data-ch=head]').selectOption('hex');
await settle(300);
ok('choose a bolt head from a list', await q(() => cub.S.doc.nodes[0].params.head === 'hex'));
const [d3] = await Promise.all([
  p.waitForEvent('download'),
  q(() => {
    cub.S.select([]);
    return cub.Files.export('step');
  }),
]);
await d3.saveAs('test/out/maker.step');
ok('STEP export still works with threads in it', readFileSync('test/out/maker.step', 'utf8').includes('ISO-10303-21'));
console.log(h.errs.join('\\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
