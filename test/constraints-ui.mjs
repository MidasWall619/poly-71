// Drives sketch rules with a real mouse and keyboard: rules made while drawing, dragging a ruled shape, putting rules
// and sizes on picked lines, clashes refused, deleting a rule, undo, and the rules saved with the part and reloaded.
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
const clk = async (x, y, mods = []) => {
  const s = await sk(x, y);
  await p.mouse.move(...s);
  for (const m of mods) await p.keyboard.down(m);
  await p.mouse.click(...s);
  for (const m of mods) await p.keyboard.up(m);
  await p.waitForTimeout(40);
};
const drag = async (from, to) => {
  const a = await sk(...from),
    b = await sk(...to);
  await p.mouse.move(...a);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8);
  await p.mouse.up();
  await p.waitForTimeout(60);
};
const state = () =>
  p.evaluate(() => ({
    ents: cub.Sk.ents,
    cons: cub.Sk.cons,
    status: cub.Sk.status,
    picks: cub.Sk.picks,
  }));
const button = name => p.locator('#ctx button', { hasText: name }).first();
const toast = () => p.locator('#toast').textContent();
const len = e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);

// A rectangle with a typed size comes with its rules: level, upright and both sizes.
await p.keyboard.press('r');
await clk(0, 0);
await p.mouse.move(...(await sk(12, 9)));
await p.keyboard.type('40,20');
await p.keyboard.press('Enter');
await p.waitForTimeout(150);
let s = await state();
const kinds = s.cons
  .map(c => c.t)
  .sort()
  .join();
ok(
  'rectangle comes with level, upright and size rules',
  kinds === 'horizontal,horizontal,length,length,vertical,vertical',
  kinds,
);
ok('a rectangle with its sizes has 2 ways left (where it sits)', s.status === '2 ways left to move', s.status);
await p.keyboard.press('v');
await p.waitForTimeout(80);
ok('size boxes are shown on the sketch', (await p.locator('[data-k^="dimsk"]').count()) === 2);
ok('rule badges are shown in Edit', (await p.locator('.skc').count()) >= 4);
await h.shot('k1');

// Dragging a corner moves the whole rectangle, which keeps its shape and sizes.
await drag([40, 20], [55, 30]);
s = await state();
ok('dragged rectangle keeps its width', near(len(s.ents[0]), 40), len(s.ents[0]));
ok('dragged rectangle keeps its height', near(len(s.ents[1]), 20), len(s.ents[1]));
ok('dragged rectangle stays square', near(s.ents[0].a[1], s.ents[0].b[1]) && near(s.ents[1].a[0], s.ents[1].b[0]));
ok(
  'the corner went where it was dragged',
  near(s.ents[1].b[0], 55, 0.6) && near(s.ents[1].b[1], 30, 0.6),
  JSON.stringify(s.ents[1].b),
);
const corner = s.ents[0].a;

// Changing a size in its box resizes the drawing.
const box = p.locator('[data-k="dimsk4"] input');
await box.click();
await box.fill('60');
await box.press('Enter');
await p.waitForTimeout(120);
s = await state();
ok('typing 60 in the width box makes it 60 wide', near(len(s.ents[0]), 60), len(s.ents[0]));

// A circle below the rectangle; pick it and the bottom edge, and make them tangent.
await p.keyboard.press('c');
await clk(corner[0] + 20, corner[1] - 16);
await p.mouse.move(...(await sk(corner[0] + 26, corner[1] - 16)));
await p.keyboard.type('10');
await p.keyboard.press('Enter');
await p.waitForTimeout(120);
await p.keyboard.press('v');
s = await state();
const top = s.ents[0],
  ci = s.ents.length - 1,
  c = s.ents[ci];
await clk(c.c[0], c.c[1] + c.r);
await clk((top.a[0] + top.b[0]) / 2, top.a[1], ['Shift']);
s = await state();
ok('shift-click picks two things', s.picks.length === 2, JSON.stringify(s.picks));
await h.shot('k2');
await button('Tangent').click();
await p.waitForTimeout(150);
s = await state();
{
  const t = s.ents[0],
    q = s.ents[ci];
  ok('circle now touches the bottom edge', near(Math.abs(q.c[1] - t.a[1]), q.r), `${q.c[1] - t.a[1]} vs ${q.r}`);
}
ok(
  'the typed diameter became a size rule',
  s.cons.some(c => c.t === 'radius' && c.dia && near(c.v, 10)),
);

// Level and upright on one line clash: the second is refused with a reason.
await clk(s.ents[0].a[0] + 0.15 * (s.ents[0].b[0] - s.ents[0].a[0]), s.ents[0].a[1]);
const nBefore = (await state()).cons.length;

ok('an edge that is already level offers no clash-free Upright', (await button('Upright').count()) === 1);
await button('Upright').click();
await p.waitForTimeout(100);
ok(
  'a clashing rule is refused',
  (await state()).cons.length === nBefore && /fights|already/.test(await toast()),
  await toast(),
);

// Pin a corner, and pick the circle's size with the keyboard (D) to set it.
await p.keyboard.press('Escape');
s = await state();
await clk(...s.ents[0].a);
ok('clicking a corner picks the point', s && (await state()).picks.some(x => 'p' in x));
await button('Pin').click();
await p.waitForTimeout(120);
s = await state();
ok(
  'pinned',
  s.cons.some(c => c.t === 'fix'),
);
ok('only the circle can still slide', s.status === '1 way left to move', s.status);
await h.shot('k3');

// Picking a rule's badge and pressing Delete removes it.
const badges = await p.locator('.skc').count();
await p.locator('.skc').filter({ hasText: 'T' }).first().click();
await p.waitForTimeout(80);
ok(
  'clicking a badge picks the rule',
  (await state()).picks.some(x => 'c' in x),
);
await p.keyboard.press('Delete');
await p.waitForTimeout(80);
s = await state();
ok('Delete removes the rule', !s.cons.some(c => c.t === 'tangent') && (await p.locator('.skc').count()) < badges);
await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
await p.waitForTimeout(80);
ok(
  'undo brings it back',
  (await state()).cons.some(c => c.t === 'tangent'),
);

// The rules are saved with the part and come back when the sketch is edited again.
const saved = (await state()).cons.length;
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.type('5');
await settle();
await p.keyboard.press('Enter');
await settle(500);
const node = await p.evaluate(() => {
  const n = cub.S.doc.nodes.at(-1);
  return { t: n.type, cons: n.params.constraints?.length, id: n.id, v: cub.S.built.get(n.id)?.volume };
});
ok('extruded sketch keeps its rules', node.t === 'sketch' && node.cons === saved, JSON.stringify(node));
await p.evaluate(id => cub.Sk.edit(id), node.id);
await p.waitForTimeout(400);
s = await state();
ok('editing the sketch brings its rules back', s.cons.length === saved && s.status === '1 way left to move', s.status);
const errs = h.errs.filter(e => !/favicon/.test(e));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
