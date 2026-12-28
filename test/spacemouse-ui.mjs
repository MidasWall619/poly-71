// The SpaceMouse: made-up HID reports, as a 3Dconnexion device sends them, fly the view, press its buttons, and in
// part mode move the picked part as one undo step. Plus the settings window.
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
// one report: id, then signed 16-bit values; held for ms, then let go (all zero)
const feed = (id, vals, ms = 400) =>
  p.evaluate(
    async ([id, vals, ms]) => {
      const dv = v => new DataView(new Int16Array(v).buffer);
      cub.SM.report(id, dv(vals));
      await new Promise(r => setTimeout(r, ms));
      cub.SM.report(id, dv(vals.map(() => 0)));
      await new Promise(r => setTimeout(r, 120));
    },
    [id, vals, ms],
  );
const az = q => (Math.atan2(q.c[1] - q.t[1], q.c[0] - q.t[0]) * 180) / Math.PI;
const el = q => (Math.atan2(q.c[2] - q.t[2], Math.hypot(q.c[0] - q.t[0], q.c[1] - q.t[1])) * 180) / Math.PI;
const len = q => Math.hypot(...q.c.map((v, i) => v - q.t[i]));
await p.evaluate(() => localStorage.removeItem('kk.spacemouse'));
let a = await cam();
await feed(1, [0, 0, 0, 0, 0, 300]); // twist, in the all-six report newer models send
let b = await cam();
const spun = Math.abs(((az(b) - az(a) + 540) % 360) - 180);
ok('twisting the cap spins the view round the plate', spun > 10, `${spun.toFixed(1)}°`);
ok('and stops when the cap is let go', JSON.stringify(b) === JSON.stringify(await cam()));
a = b;
await feed(2, [300, 0, 0]); // tilt, in the separate turns report older models send
b = await cam();
ok('tilting swings the view over the top', Math.abs(el(b) - el(a)) > 3, `${el(a).toFixed(1)}° → ${el(b).toFixed(1)}°`);
a = b;
await feed(1, [0, -300, 0]); // pull towards you: the design comes closer
b = await cam();
ok('pushing and pulling zooms', Math.abs(len(b) / len(a) - 1) > 0.1, `${len(a).toFixed(0)} → ${len(b).toFixed(0)} mm`);
a = b;
await feed(1, [300, 0, 0]);
b = await cam();
ok('sliding pans', Math.hypot(...a.t.map((v, i) => v - b.t[i])) > 3);
const before = Math.abs(el(b));
await feed(2, [350, 0, 0], 4000); // tilt hard for a long time
ok('the view never tips over the top', Math.abs(el(await cam())) < 89.9, `${el(await cam()).toFixed(1)}°`);
// a tiny wobble does nothing
a = await cam();
await feed(1, [10, 8, -12, 0, 9, 0]);
ok('a small wobble of the cap does nothing', JSON.stringify(a) === JSON.stringify(await cam()));
// buttons: right switches to moving the part
await p.evaluate(() => cub.SM.report(3, new DataView(new Uint8Array([2, 0]).buffer)));
await p.evaluate(() => cub.SM.report(3, new DataView(new Uint8Array([0, 0]).buffer)));
ok(
  'the right button switches to moving the part',
  (await p.evaluate(() => JSON.parse(localStorage.getItem('kk.spacemouse')).mode)) === 'part',
);
await p.evaluate(() => cub.run('box 20 20 20'));
await p.waitForTimeout(1500);
const id = await p.evaluate(() => cub.S.sel[0]),
  pos0 = await p.evaluate(id => cub.S.node(id).pos, id),
  undo0 = await p.evaluate(() => cub.S.undoCount?.() ?? cub.S.past?.length ?? null);
await feed(1, [300, 0, 0, 0, 0, 0], 500);
await feed(1, [0, 0, -300, 0, 0, 0], 300); // lift
await p.waitForTimeout(400);
const pos1 = await p.evaluate(id => cub.S.node(id).pos, id);
ok(
  'in part mode, sliding moves the picked part',
  Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1]) > 3,
  `${pos0.map(v => v.toFixed(1))} → ${pos1.map(v => v.toFixed(1))}`,
);
ok('and lifting raises it', pos1[2] > pos0[2] + 1);
await p.evaluate(() => cub.A.undo?.() ?? cub.run('undo'));
await p.waitForTimeout(300);
const pos2 = await p.evaluate(id => cub.S.node(id)?.pos, id);
ok('one undo puts back the last stretch of moving', pos2 && Math.abs(pos2[2] - pos0[2]) < 0.01, JSON.stringify(pos2));
// the left button fits the view
await p.evaluate(() => cub.run('home'));
a = await cam();
await p.evaluate(() => cub.SM.report(3, new DataView(new Uint8Array([1, 0]).buffer)));
await p.evaluate(() => cub.SM.report(3, new DataView(new Uint8Array([0, 0]).buffer)));
await p.waitForTimeout(600);
ok('the left button fits the view', JSON.stringify(a) !== JSON.stringify(await cam()));
// the window
await p.click('[data-a="file"]');
await p.click('.menu [data-a="spacemouse"]');
await p.waitForSelector('dialog .smw');
const txt = await p.locator('dialog .smw').textContent();
ok('the SpaceMouse window opens from the File menu', /SpaceMouse/.test(txt) && /Twist/.test(txt), txt.slice(0, 60));
await p.evaluate(() => cub.SM.report(1, new DataView(new Int16Array([0, 0, 0, 0, 0, 350]).buffer)));
await p.waitForTimeout(100);
const bar = await p.evaluate(() => document.querySelector('.smw [data-a="5"]').style.width);
await p.evaluate(() => cub.SM.report(1, new DataView(new Int16Array([0, 0, 0, 0, 0, 0]).buffer)));
ok('its bars show the cap moving', parseFloat(bar) > 40, bar);
await p.click('.smw [data-inv="5"]');
ok(
  'an axis can be turned round',
  (await p.evaluate(() => JSON.parse(localStorage.getItem('kk.spacemouse')).invert[5])) === true,
);
await p.screenshot({ path: 'test/out/spacemouse.png' });
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`spacemouse: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
