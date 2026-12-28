// The 3D view's mouse controls (TinkerCAD's), the curved turn arrows and the rule that a turned part stays on the
// plate.
import { open } from './browser.mjs';
const { p, errs } = await open({ width: 1440, height: 900 });
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 90000 });
const cam = () =>
  p.evaluate(() => {
    const c = cub.V.cam.position,
      t = cub.V.orbit.target;
    return { c: [c.x, c.y, c.z], t: [t.x, t.y, t.z] };
  });
const drag = async (x0, y0, dx, dy, button = 'left', mods = []) => {
  for (const m of mods) await p.keyboard.down(m);
  await p.mouse.move(x0, y0);
  await p.mouse.down({ button });
  for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + (dx * i) / 12, y0 + (dy * i) / 12);
  await p.mouse.up({ button });
  for (const m of mods) await p.keyboard.up(m);
  await p.waitForTimeout(250);
};
const az = q => (Math.atan2(q.c[1] - q.t[1], q.c[0] - q.t[0]) * 180) / Math.PI;
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
// an empty patch of rug
const empty = await p.evaluate(() => {
  for (let y = 700; y > 300; y -= 20) for (let x = 250; x < 1100; x += 20) if (!cub.V.pick(x, y)) return [x, y];
});
ok('there is empty rug to drag', !!empty, JSON.stringify(empty));
let a = await cam();
await drag(empty[0], empty[1], 160, 0);
let b = await cam();
const turned = Math.abs(((az(b) - az(a) + 540) % 360) - 180);
ok('left-drag on the empty ground orbits the view', turned > 10, `${turned.toFixed(1)}°`);
ok('at TinkerCAD-like speed: 160 px turns well under 90°', turned < 60, `${turned.toFixed(1)}°`);
ok('nothing gets picked by orbiting', (await p.evaluate(() => cub.S.sel.length)) === 0);
a = b;
await drag(empty[0], empty[1], -160, 0, 'right');
b = await cam();
ok('right-drag orbits too', Math.abs(((az(b) - az(a) + 540) % 360) - 180) > 10);
a = b;
await drag(empty[0], empty[1], 120, 0, 'right', ['Shift']);
b = await cam();
const pan = dist(a.t, b.t),
  turn2 = Math.abs(((az(b) - az(a) + 540) % 360) - 180);
ok(
  'Shift with the right button pans instead',
  pan > 5 && turn2 < 2,
  `target moved ${pan.toFixed(1)} mm, turned ${turn2.toFixed(1)}°`,
);
a = b;
await drag(empty[0], empty[1], 0, 80, 'middle');
b = await cam();
ok('the middle button pans', dist(a.t, b.t) > 5);
// the turning point sits on the line of sight, at the design's mid-height: the view doesn't jump when a drag starts
const before = await p.evaluate(() => cub.V.screen(cub.V.orbit.target.clone())),
  look = await p.evaluate(() => {
    const c = cub.V.cam.position.clone(),
      d = cub.V.orbit.target.clone().sub(c).normalize();
    return d.toArray();
  });
await p.evaluate(() => cub.V.pivot());
const look2 = await p.evaluate(() => cub.V.orbit.target.clone().sub(cub.V.cam.position).normalize().toArray()),
  tz = await p.evaluate(() => cub.V.orbit.target.z),
  mid = await p.evaluate(() => cub.V.middleZ());
ok(
  'the turning point moves along the line of sight only',
  dist(look, look2) < 1e-6 && Math.abs(tz - mid) < 1e-6,
  `z ${tz.toFixed(2)} / ${mid.toFixed(2)}`,
);

// turn arrows on a fresh box
await p.evaluate(async () => {
  cub.run('home');
  cub.S.select([]);
});
await p.evaluate(() => cub.run('box 40 20 10'));
await p.waitForTimeout(1500);
await p.evaluate(() => cub.run('home'));
await p.waitForTimeout(500);
const id = await p.evaluate(() => cub.S.sel[0]);
ok('a new box is picked', !!id);
const arcs = await p.evaluate(() =>
  [...document.querySelectorAll('.arcgrip')].map(e => ({
    k: e.dataset.k,
    hidden: e.hidden,
    d: e.querySelector('.line').getAttribute('d')?.length || 0,
  })),
);
ok(
  'three curved turn arrows show round it',
  arcs.length === 3 && arcs.every(a => !a.hidden && a.d > 50),
  JSON.stringify(arcs.map(a => a.k + (a.hidden ? ' hidden' : ''))),
);
const mz = () =>
  p.evaluate(id => {
    const n = cub.S.node(id);
    return { q: n.q, z: cub.S.built ? null : null };
  }, id);
// drag the Z arrow round by grabbing a point on it and sweeping round its centre
const grabAt = async key =>
  p.evaluate(k => {
    const e = document.querySelector(`.arcgrip[data-k="${k}"] .line`),
      d = e
        .getAttribute('d')
        .slice(1)
        .split('L')
        .map(s => s.split(' ').map(Number)),
      r = cub.V.el.getBoundingClientRect();
    // a point of the arrow that is on top (arrows can cross where they meet)
    for (const i of [14, 10, 18, 6, 22, 3, 25]) {
      const m = d[i],
        top = document.elementFromPoint(m[0] + r.left, m[1] + r.top);
      if (top?.closest('[data-k]')?.dataset.k === k) return [m[0] + r.left, m[1] + r.top];
    }
    return null;
  }, key);
const sweep = async (key, deg, far = false) => {
  const at = await grabAt(key);
  if (!at) return false;
  const [x, y] = at,
    c = await p.evaluate(k => {
      const r = cub.V.el.getBoundingClientRect(),
        a = cub.__arcs?.get?.(k);
      return null;
    }, key);
  // the arc's centre on screen, from the arc's own circle
  const cs = await p.evaluate(
    ([X, Y]) => {
      const r = cub.V.el.getBoundingClientRect();
      return [X - r.left, Y - r.top];
    },
    [x, y],
  );
  await p.mouse.move(x, y);
  await p.mouse.down();
  const centre = await p.evaluate(() => {
    const r = cub.V.el.getBoundingClientRect(),
      s = cub.V.screen(cub.turnCentre());
    return [s.x + r.left, s.y + r.top];
  });
  const r0 = Math.hypot(x - centre[0], y - centre[1]) * (far ? 1.6 : 1),
    t0 = Math.atan2(y - centre[1], x - centre[0]);
  for (let i = 1; i <= 16; i++) {
    const t = t0 + ((deg * Math.PI) / 180) * (i / 16);
    await p.mouse.move(centre[0] + r0 * Math.cos(t), centre[1] + r0 * Math.sin(t));
  }
  const ring = await p.evaluate(() => !!cub.ringShown());
  await p.mouse.up();
  await p.waitForTimeout(400);
  return ring;
};
const ringZ = await sweep('turn:2', -38);
const q1 = await p.evaluate(id => cub.S.node(id).q, id),
  ang = 2 * Math.acos(Math.min(1, Math.abs(q1[3]))) * (180 / Math.PI);
ok('dragging the Z arrow shows the protractor ring', ringZ);
ok(
  'near the ring the turn snaps to 15°',
  Math.abs(ang / 15 - Math.round(ang / 15)) < 1e-3 && ang > 1,
  `${ang.toFixed(2)}°`,
);
// further out: whole degrees, and (over a few tries) not only multiples of 15
const fineSeen = [];
for (const deg of [-29, -17, -41]) {
  await sweep('turn:2', deg, true);
  const q2 = await p.evaluate(id => cub.S.node(id).q, id);
  fineSeen.push(+(2 * Math.acos(Math.min(1, Math.abs(q2[3]))) * (180 / Math.PI)).toFixed(3));
}
ok(
  'further out it turns by single degrees',
  fineSeen.every(a => Math.abs(a - Math.round(a)) < 1e-3) &&
    fineSeen.some(a => Math.abs(a / 15 - Math.round(a / 15)) > 1e-3),
  fineSeen.join('°, ') + '°',
);
// an X turn of a box on the plate: it stays on the plate
await sweep('turn:0', 40);
const zb = await p.evaluate(id => cub.boundsOf(id), id);
ok(
  'turned about X, the box still rests on the plate',
  Math.abs(zb[0]) < 0.01,
  `bottom at ${zb[0].toFixed(3)} mm, top ${zb[1].toFixed(2)}`,
);
// lifted on purpose, it stays lifted
await p.evaluate(
  id => cub.S.set(cub.S.patch(id, { pos: [cub.S.node(id).pos[0], cub.S.node(id).pos[1], cub.S.node(id).pos[2] + 15] })),
  id,
);
await p.waitForTimeout(300);
const lifted0 = (await p.evaluate(id => cub.boundsOf(id), id))[0];
const q3 = await p.evaluate(id => cub.S.node(id).q, id);
await sweep('turn:1', 35);
ok('the Y arrow turns it', JSON.stringify(q3) !== JSON.stringify(await p.evaluate(id => cub.S.node(id).q, id)));
const lifted1 = (await p.evaluate(id => cub.boundsOf(id), id))[0];
ok(
  "a part lifted off the plate isn't put back down on it",
  lifted0 > 10 && Math.abs(lifted1 - lifted0) > 0.01 && lifted1 > 1,
  `${lifted0.toFixed(2)} → ${lifted1.toFixed(2)} mm`,
);
// the typed turn keeps it on the plate too
await p.evaluate(
  id =>
    cub.S.set(
      cub.S.patch(id, {
        pos: [cub.S.node(id).pos[0], cub.S.node(id).pos[1], cub.S.node(id).pos[2] - cub.boundsOf(id)[0]],
      }),
    ),
  id,
);
await p.waitForTimeout(300);
await p.evaluate(() => cub.A.angles([30, 0, 0]));
await p.waitForTimeout(400);
ok('a typed turn keeps it on the plate', Math.abs((await p.evaluate(id => cub.boundsOf(id), id))[0]) < 0.01);
await p.screenshot({ path: 'test/out/viewturn.png' });
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`viewturn: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
