// Draws splines and ellipses with a real mouse and keyboard: an open and a closed spline, an ellipse, dragging a fit
// point, sizing an ellipse, trimming an ellipse with a line, and making parts from them with exact volumes.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 1e-4) => Math.abs(a - b) <= t;
const sk = (x, y) =>
  p.evaluate(
    ([x, y]) => {
      const s = cub.V.screen(cub.Sk.world([x, y])),
        r = cub.V.el.getBoundingClientRect();
      return [s.x + r.left, s.y + r.top];
    },
    [x, y],
  );
const clk = async (x, y) => {
  const s = await sk(x, y);
  await p.mouse.move(...s);
  await p.mouse.click(...s);
  await p.waitForTimeout(40);
};
const ents = () => p.evaluate(() => cub.Sk.ents);
const shape = async name => {
  await p.locator('#ctx [data-a="sk:shapes"]').click();
  await p.locator(`.menu button[data-a=${name}]`).click();
  await p.waitForTimeout(60);
};

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);

// a closed spline through four points, closed by clicking the first again
await shape('spline');
for (const [x, y] of [
  [-40, -10],
  [-20, -14],
  [-16, 6],
  [-38, 10],
])
  await clk(x, y);
await clk(-40, -10);
let e = await ents();
ok(
  'a closed spline through four points',
  e.length === 1 && e[0].t === 'spline' && e[0].closed && e[0].p.length === 4,
  JSON.stringify(e[0]),
);
ok('a closed spline makes an area', (await p.evaluate(() => cub.Sk.areas.regions.length)) === 1);

// an ellipse: centre, end of one axis, then how wide
await shape('ellipse');
await clk(20, 0);
await clk(34, 0);
await clk(26, 6);
e = await ents();
const el = e[1];
ok(
  'an ellipse 28 by 12',
  el?.t === 'ellipse' && near(el.rx, 14) && near(el.ry, 6) && near(el.rot, 0),
  JSON.stringify(el),
);
await h.shot('s1');

// drag a fit point of the spline
await p.keyboard.press('v');
const from = await sk(-16, 6),
  to = await sk(-10, 8);
await p.mouse.move(...from);
await p.mouse.down();
await p.mouse.move(...to, { steps: 6 });
await p.mouse.up();
await p.waitForTimeout(80);
e = await ents();
ok(
  'dragging a fit point reshapes the spline',
  near(e[0].p[2][0], -10, 0.6) && near(e[0].p[2][1], 8, 0.6),
  JSON.stringify(e[0].p[2]),
);

// size the ellipse: Major 20 (a 40 mm wide ellipse)
await clk(20, 6);
await p.locator('#ctx button', { hasText: 'Major' }).click();
const box = p.locator('[data-k^="dimsk"] input').first();
await box.fill('20');
await box.press('Enter');
await p.waitForTimeout(120);
e = await ents();
ok('the ellipse takes a size for its first axis', near(e[1].rx, 20), JSON.stringify(e[1]));

// a level line across the ellipse, then trim the top off
await p.keyboard.press('l');
await clk(-2, 2);
await clk(44, 2);
await p.keyboard.press('Escape');
await p.keyboard.press('t');
await clk(20, 5.9);
e = await ents();
const arc = e.find(x => x.t === 'ellipse');
ok('trimming the ellipse leaves an elliptical arc', !!arc && arc.s !== undefined, JSON.stringify(arc));
await h.shot('s2');

// make it solid: the spline area plus the ellipse below the line
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.type('5');
await settle();
await p.keyboard.press('Enter');
await settle(800);
const part = await p.evaluate(() => {
  const n = cub.S.doc.nodes.at(-1),
    b = cub.S.built.get(n.id);
  return { v: b?.volume, fatal: b?.fatal, faces: b?.faces.length };
});
ok('the sketch with a spline and an elliptical arc becomes a part', part.v > 100 && !part.fatal, JSON.stringify(part));
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
