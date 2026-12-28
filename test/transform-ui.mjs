// Handles on every kind of part (TinkerCAD's): resize from the corners and top, Shift to keep proportions, even scaling for
// parts with no width of their own, handles round several parts at once, and the two-ring protractor for turning.
import { open } from './browser.mjs';
const { p, errs } = await open({ width: 1440, height: 900 });
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 90000 });
const settle = async () => {
  await p.waitForTimeout(200); // let the rebuild start
  await p.waitForFunction(() => !cub.S.busy, null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(600);
};
const box = id => p.evaluate(id => {
  const b = cub.bounds(cub.S.node(id));
  return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
}, id);
const keys = () => p.evaluate(() => [...document.querySelectorAll('#hud [data-k]')].filter(e => !e.hidden).map(e => e.dataset.k).sort());
const at = k => p.evaluate(k => {
  const e = document.querySelector(`#hud [data-k="${k}"]`);
  if (!e || e.hidden) return null;
  const r = e.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, k);
const drag = async (k, dx, dy, mods = []) => {
  const s = await at(k);
  if (!s) return false;
  if (/^(size|all):/.test(k) && !/:0|0:/.test(k.slice(k.indexOf(':')))) {
    // corners: pull straight outward, away from the middle of the picked parts, by the length asked for
    const c = await p.evaluate(() => {
        const b = cub.bounds(cub.S.picked[0]);
        for (const n of cub.S.picked.slice(1)) b.union(cub.bounds(n));
        const s = cub.V.screen(b.getCenter(b.min.clone()).setZ(b.min.z)),
          r = cub.V.el.getBoundingClientRect();
        return [s.x + r.left, s.y + r.top];
      }),
      L = Math.hypot(dx, dy),
      l = Math.hypot(s[0] - c[0], s[1] - c[1]) || 1;
    dx = ((s[0] - c[0]) / l) * L;
    dy = ((s[1] - c[1]) / l) * L;
  }
  for (const m of mods) await p.keyboard.down(m);
  await p.mouse.move(s[0], s[1]);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(s[0] + (dx * i) / 10, s[1] + (dy * i) / 10);
  drag.said = await p.evaluate(() => document.querySelector('#hud .readout')?.textContent || '');
  await p.mouse.up();
  for (const m of mods) await p.keyboard.up(m);
  await settle();
  return true;
};
const size = b => [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

// 1. a library part with no width of its own: a gear
await p.evaluate(() => {
  cub.S.select([]);
  const n = cub.add('gear');
  cub.S.select([n.id]);
  cub.run('home');
});
await settle();
const gid = await p.evaluate(() => cub.S.sel[0]);
let k = await keys();
ok('a gear gets corner handles and a top handle', ['size:-1:-1', 'size:1:-1', 'size:1:1', 'size:-1:1', 'high'].every(x => k.includes(x)), k.join(' '));
const g0 = await box(gid),
  own = await p.evaluate(id => JSON.stringify(cub.S.node(id).params), gid);
await drag('size:1:1', 60, 40);
const g1 = await box(gid),
  sc = await p.evaluate(id => cub.S.node(id).params.scaleAll, gid),
  r = size(g1).map((v, i) => v / size(g0)[i]);
ok('dragging a corner scales it evenly in all three directions', sc > 1.05 && r.every(v => near(v, sc, 0.01)), `scaleAll ${sc}, ratios ${r.map(v => v.toFixed(3))}`);
const own2 = await p.evaluate(id => {
  const { scaleAll, ...rest } = cub.S.node(id).params;
  return JSON.stringify(rest);
}, gid);
ok('its own sizes stay what they were', own2 === own, own2);
ok('the opposite corner stays put', near(g1[0], g0[0], 0.01) && near(g1[1], g0[1], 0.01) && near(g1[2], g0[2], 0.01), JSON.stringify([g0.slice(0, 3), g1.slice(0, 3)].map(a => a.map(v => +v.toFixed(2)))));
const panel = await p.evaluate(() => document.querySelector('#panel, .panel, aside')?.innerText || document.body.innerText);
ok('the panel shows the overall scale', /Overall scale/.test(panel) && /Scaled evenly to/.test(panel));
await drag('high', 0, -40);
const g2 = await box(gid);
ok('its top handle changes only its own height', size(g2)[2] > size(g1)[2] * 1.02 && near(size(g2)[0], size(g1)[0], 0.001), size(g2).map(v => v.toFixed(2)).join('×'));
await drag('high', 0, -30, ['Shift']);
const g3 = await box(gid),
  gr = size(g3).map((v, i) => v / size(g2)[i]);
ok('with Shift the top handle scales it evenly', gr[2] > 1.02 && gr.every(v => near(v, gr[2], 0.01)), gr.map(v => v.toFixed(3)).join(' '));

// a screw (a mesh-built thread) scales the same way
await p.evaluate(() => {
  cub.S.select([]);
  const n = cub.add('bolt');
  cub.S.select([n.id]);
  cub.run('home');
});
await settle();
const bid = await p.evaluate(() => cub.S.sel[0]),
  b0 = await box(bid);
await drag('size:1:1', 50, 30);
const b1 = await box(bid),
  bs = await p.evaluate(id => cub.S.node(id).params.scaleAll, bid),
  br = size(b1).map((v, i) => v / size(b0)[i]);
ok('a screw scales evenly, thread and all', bs > 1.05 && br.every(v => near(v, bs, 0.01)), `scaleAll ${bs}, ratios ${br.map(v => v.toFixed(3))}`);
ok('and is flagged as no longer its standard size', /no longer the standard size/.test(await p.evaluate(() => document.body.innerText)));

// the other kernel paths: a Sony E adapter (its thread is cut in afterwards) and a fursuit part (built as a mesh)
for (const t of ['pk2e', 'headbase']) {
  const id = await p.evaluate(t => {
    cub.S.select([]);
    const n = cub.add(t);
    cub.S.select([n.id]);
    return n.id;
  }, t);
  await settle();
  const a = size(await box(id));
  await p.evaluate(id => cub.S.set(cub.S.patch(id, { params: { ...cub.S.node(id).params, scaleAll: 1.25 } })), id);
  await settle();
  const b = size(await box(id)),
    rr = b.map((v, i) => v / a[i]),
    bad = await p.evaluate(id => cub.S.built.get(id)?.fatal || '', id);
  ok(`a ${t} scales evenly too`, !bad && rr.every(v => near(v, 1.25, 0.005)), bad || rr.map(v => v.toFixed(4)).join(' '));
  await p.evaluate(id => { cub.S.select([id]); cub.run('delete'); }, id);
}

// 2. a plain box: corners stretch, Shift keeps proportions
await p.evaluate(() => {
  cub.S.select([]);
  cub.run('box 40 20 10');
  cub.run('home');
});
await settle();
const xid = await p.evaluate(() => cub.S.sel[0]),
  x0 = size(await box(xid));
await drag('size:1:1', 50, 0);
const x1 = size(await box(xid));
ok('a box corner stretches it without changing its height', near(x1[2], x0[2], 0.001) && (Math.abs(x1[0] - x0[0]) > 2 || Math.abs(x1[1] - x0[1]) > 2), x1.map(v => v.toFixed(1)).join('×'));
await drag('size:1:1', 50, 30, ['Shift']);
const x2 = size(await box(xid)),
  xr = x2.map((v, i) => v / x1[i]);
ok('with Shift it keeps its proportions in all three directions', xr[0] > 1.05 && xr.every(v => near(v, xr[0], 0.01)), xr.map(v => v.toFixed(3)).join(' '));
await drag('high', 0, -30, ['Shift']);
const x3 = size(await box(xid)),
  xr3 = x3.map((v, i) => v / x2[i]);
ok('Shift on the top handle keeps proportions too', xr3[2] > 1.05 && xr3.every(v => near(v, xr3[2], 0.01)), xr3.map(v => v.toFixed(3)).join(' ') + ' / ' + drag.said + ' / ' + x2.map(v => v.toFixed(2)) + ' → ' + x3.map(v => v.toFixed(2)));
await p.evaluate(() => cub.run('undo'));
await settle();
ok('one drag is one undo step', size(await box(xid)).every((v, i) => near(v, x2[i], 0.001)));

// 3. two parts picked together: handles round both
const both = await p.evaluate(([a, b]) => {
  cub.S.select([a, b]);
  cub.run('home');
  return cub.S.sel.length;
}, [gid, xid]);
await settle();
k = await keys();
ok('two picked parts get shared corner and top handles', both === 2 && ['all:-1:-1', 'all:1:1', 'alltop'].every(x => k.includes(x)), k.filter(x => /all/.test(x)).join(' '));
const arcs = await p.evaluate(() => [...document.querySelectorAll('.arcgrip')].filter(e => !e.hidden).map(e => e.dataset.k).sort());
ok('and shared turn arrows', ['spin:0', 'spin:1', 'spin:2'].every(x => arcs.includes(x)), arcs.join(' '));
const A0 = await box(gid),
  B0 = await box(xid);
await drag('all:1:1', 60, 40);
const A1 = await box(gid),
  B1 = await box(xid),
  ra = size(A1)[0] / size(A0)[0],
  rb = size(B1)[0] / size(B0)[0],
  gapr = (B1[0] - A1[0]) / (B0[0] - A0[0]);
ok('dragging a shared corner scales both evenly, spacing included', ra > 1.05 && near(ra, rb, 0.01) && near(gapr, ra, 0.02), `${ra.toFixed(3)} ${rb.toFixed(3)} ${gapr.toFixed(3)}`);

// 4. the two-ring protractor
const sweepRing = async (key, deg, which) => {
  // grab the arrow, then sweep round on the inner or outer ring
  const a = await p.evaluate(k => {
    const e = document.querySelector(`.arcgrip[data-k="${k}"] .line`),
      d = e.getAttribute('d').slice(1).split('L').map(s => s.split(' ').map(Number)),
      r = cub.V.el.getBoundingClientRect();
    for (const i of [14, 10, 18, 6, 22]) {
      const m = d[i],
        top = document.elementFromPoint(m[0] + r.left, m[1] + r.top);
      if (top?.closest('[data-k]')?.dataset.k === k) return [m[0] + r.left, m[1] + r.top];
    }
    return null;
  }, key);
  if (!a) return null;
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  await p.mouse.move(a[0] + 2, a[1] + 5);
  const [R, Ro] = await p.evaluate(() => cub.rings());
  // where the grab was, as an angle round the circle
  const start = await p.evaluate(([k, x, y]) => {
    let best = 0, bd = 1e9;
    const R = cub.rings()[0];
    for (let t = -180; t < 180; t += 0.5) {
      const s = cub.arcScreen(k, t, R),
        d = Math.hypot(s[0] - x, s[1] - y);
      if (d < bd) (bd = d), (best = t);
    }
    return best;
  }, [key, a[0], a[1]]);
  const r = which === 'outer' ? Ro + (Ro - R) * 0.15 : R * 0.97;
  for (let i = 0; i <= 14; i++) {
    const s = await p.evaluate(([k, t, r]) => cub.arcScreen(k, t, r), [key, start + (deg * i) / 14, r]);
    await p.mouse.move(s[0], s[1]);
  }
  const fine = await p.evaluate(() => cub.fine()),
    label = await p.evaluate(() => document.querySelector('#hud .readout')?.textContent || '');
  await p.mouse.up();
  await settle();
  return { fine, label, R, Ro };
};
await p.evaluate(id => {
  cub.S.select([id]);
  cub.run('home');
}, xid);
await settle();
const q0 = await p.evaluate(id => cub.S.node(id).q, xid);
const inner = await sweepRing('turn:2', 37, 'inner');
const ang = q => 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * (180 / Math.PI);
const ai = await p.evaluate(id => cub.S.node(id).q, xid).then(q => {
  const a = new Float64Array(q);
  return ang(q) ;
});
ok('there are two rings, the outer one further out', inner && inner.Ro > inner.R * 1.1, inner && `${inner.R.toFixed(1)} / ${inner.Ro.toFixed(1)} mm`);
ok('on the inner ring the turn snaps to 15°', inner && !inner.fine && Math.abs(ai / 15 - Math.round(ai / 15)) < 1e-3 && ai > 1, `${ai.toFixed(2)}°, label ${inner?.label}`);
await p.evaluate(id => cub.S.set(cub.S.patch(id, { q: [0, 0, 0, 1] })), xid);
await settle();
const outer = await sweepRing('turn:2', 37, 'outer');
const ao = ang(await p.evaluate(id => cub.S.node(id).q, xid));
ok('on the outer ring it turns by single degrees', outer && outer.fine && Math.abs(ao - Math.round(ao)) < 1e-3 && Math.abs(ao / 15 - Math.round(ao / 15)) > 1e-3, `${ao.toFixed(2)}°, label ${outer?.label}`);
ok('the box still rests on the plate after turning', Math.abs((await box(xid))[2]) < 0.01);

// turning two together, on the plate
await p.evaluate(([a, b]) => {
  cub.S.select([a, b]);
  cub.run('home');
}, [gid, xid]);
await settle();
const before = await p.evaluate(([a, b]) => [cub.S.node(a).q, cub.S.node(b).q], [gid, xid]),
  sp = await sweepRing('spin:0', 40, 'inner');
const after = await p.evaluate(([a, b]) => [cub.S.node(a).q, cub.S.node(b).q], [gid, xid]);
ok('the shared X arrow turns both', sp && JSON.stringify(before[0]) !== JSON.stringify(after[0]) && JSON.stringify(before[1]) !== JSON.stringify(after[1]));
const low = Math.min((await box(gid))[2], (await box(xid))[2]);
ok('and the pair lands back on the plate', Math.abs(low) < 0.01, `lowest point ${low.toFixed(3)} mm`);

ok('no errors on the page', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`transform: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
