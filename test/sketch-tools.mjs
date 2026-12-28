// Drives the sketch editing tools with a real mouse and keyboard: fillet, trim, extend, polygon, slot, centre
// rectangle, tangent arc, offset, construction, mirror, and projecting a part's edges into a sketch on its face.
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
const ents = () => p.evaluate(() => cub.Sk.ents);
const cons = () => p.evaluate(() => cub.Sk.cons);
const setBox = async (ask, v) => {
  const i = p.locator(`#opts form[data-ask=${ask}] input`);
  await i.fill(String(v));
  await i.press('Enter');
  await p.waitForTimeout(60);
};
const button = name => p.locator('#ctx button', { hasText: name }).first();

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);
// a 40 x 20 rectangle from the origin
await p.keyboard.press('r');
await clk(0, 0);
await p.mouse.move(...(await sk(12, 9)));
await p.keyboard.type('40,20');
await p.keyboard.press('Enter');
await p.waitForTimeout(100);

// Fillet a corner, radius 4
await p.keyboard.press('f');
ok('fillet shows its radius box', (await p.locator('#opts form[data-ask=fillet]').count()) === 1);
await setBox('fillet', 4);
await clk(40, 0);
let e = await ents();
const arc = e.find(x => x.t === 'arc');
ok('fillet adds an arc', !!arc && e.length === 5);
ok(
  'fillet comes with its radius as a size',
  (await cons()).some(c => c.t === 'radius' && near(c.v, 4)),
);

// Trim: a line across the rectangle, trimmed outside on the left
await p.keyboard.press('l');
await clk(-10, 10);
await clk(50, 10);
await p.keyboard.press('Escape');
const before = (await ents()).length;
await p.keyboard.press('t');
await clk(-5, 10);
e = await ents();
ok(
  'trim cuts the piece outside the rectangle',
  !e.some(x => x.t === 'line' && Math.min(x.a[0], x.b[0]) < -1 && near(x.a[1], 10)),
);
ok('trim leaves the rest of the line', e.length === before, `${before} -> ${e.length}`);

// Extend a short line on the left until it meets the rectangle
await p.keyboard.press('l');
await clk(-20, 5);
await clk(-15, 5);
await p.keyboard.press('Escape');
await p.keyboard.press('e');
await clk(-15.5, 5);
e = await ents();
ok(
  'extend runs the line on to the rectangle',
  e.some(x => x.t === 'line' && near(x.a[1], 5) && near(Math.max(x.a[0], x.b[0]), 0)),
);

// Polygon with 5 sides
await p.keyboard.press('p');
await setBox('sides', 5);
const n0 = (await ents()).length;
await clk(-35, 25);
await clk(-28, 25);
e = await ents();
ok('a 5-sided polygon and its guide circle', e.length === n0 + 6 && e.at(-1).con === true && near(e.at(-1).r, 7));

// Slot
await p.keyboard.press('s');
await clk(45, 30);
await clk(60, 30);
await p.mouse.move(...(await sk(60, 33)));
await p.keyboard.type('8');
await p.keyboard.press('Enter');
await p.waitForTimeout(60);
e = await ents();
const slotTop = e.length - 5;
ok(
  'a slot: two sides, two round ends and its centre line',
  e
    .slice(-5)
    .map(x => x.t)
    .join() === 'line,arc,line,arc,line',
);
ok('slot is 8 wide', near(Math.abs(e.at(-5).a[1] - e.at(-3).a[1]), 8, 1e-3));

// Centre rectangle and tangent arc, from the menus
await p.locator('#ctx [data-a="sk:shapes"]').click();
await p.locator('.menu button[data-a=crect], [role=menu] button[data-a=crect], button[data-a=crect]').first().click();
await clk(-40, -15);
await p.mouse.move(...(await sk(-34, -11)));
await p.keyboard.type('12,8');
await p.keyboard.press('Enter');
await p.waitForTimeout(60);
e = await ents();
ok(
  'rectangle from its centre is 12 by 8',
  near(Math.abs(e.at(-6).b[0] - e.at(-6).a[0]), 12) && near(Math.abs(e.at(-5).b[1] - e.at(-5).a[1]), 8),
);
await p.locator('#ctx [data-a="sk:shapes"]').click();
await p.locator('button[data-a=tarc]').first().click();
await clk(-25, -22);
ok(
  'tangent arc refuses to start away from an end',
  (await p.locator('#toast').textContent()).includes('end of a line'),
);
const rightEdge = e.at(-5);
await clk(...rightEdge.b);
await clk(rightEdge.b[0] + 6, rightEdge.b[1] + 6);
e = await ents();
ok(
  'tangent arc carries on from the end',
  e.at(-1).t === 'arc' && (await cons()).some(c => c.t === 'tangent' && c.e2 === e.length - 1),
);

// Offset the polygon outward by 2
await p.keyboard.press('v');
const poly = Array.from({ length: 5 }, (_, k) => n0 + k);
for (const i of poly) {
  const l = e[i];
  await clk((l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2, ['Shift']);
}
ok('five polygon sides picked', (await p.evaluate(() => cub.Sk.pickedEnts.length)) === 5);
await button('Offset').click();
await setBox('offset', 2);
const e2 = await ents();
ok('offset adds a bigger polygon', e2.length === e.length + 5);

// Construction: the trimmed line becomes a guide, and the sketch's areas change with it
const lineIdx = e2.findIndex(x => x.t === 'line' && near(x.a[1], 10) && near(x.b[1], 10));
const L = e2[lineIdx];
const areasBefore = await p.evaluate(() => cub.Sk.areas.regions.length);
await clk((L.a[0] + L.b[0]) / 2 + 3, 10);
await p.keyboard.press('x');
ok('X turns a line into construction', (await ents())[lineIdx].con === true);
ok('construction lines make no areas', (await p.evaluate(() => cub.Sk.areas.regions.length)) < areasBefore);
await h.shot('t1');

// Mirror the slot's top side across the rectangle's left edge
await p.keyboard.press('Escape');
const e3 = await ents();
const top = slotTop,
  ty = (e3[top].a[1] + e3[top].b[1]) / 2;
const left = e3.findIndex(x => x.t === 'line' && near(x.a[0], 0) && near(x.b[0], 0) && !x.con);
await clk((e3[top].a[0] + e3[top].b[0]) / 2, ty);
await clk(0, 15, ['Shift']);
await button('Mirror').click();
await p.waitForTimeout(80);
const e4 = await ents();
ok(
  'mirror copies across the line',
  e4.length === e3.length + 1 &&
    near(Math.max(e4.at(-1).a[0], e4.at(-1).b[0]), -Math.min(e3[top].a[0], e3[top].b[0]), 1e-3),
  left + ' ' + JSON.stringify(e4.at(-1)),
);

// Extrude, then sketch on its top face and project the edges
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.type('5');
await settle();
await p.keyboard.press('Enter');
await settle(800);
const part = await p.evaluate(() => {
  const n = cub.S.doc.nodes.at(-1);
  return { id: n.id, v: cub.S.built.get(n.id)?.volume, fatal: cub.S.built.get(n.id)?.fatal };
});
ok('the sketch with every tool extrudes', part.v > 0 && !part.fatal, JSON.stringify(part));
await p.evaluate(id => {
  const b = cub.S.built.get(id),
    f = b.faces.findIndex(x => x.kind === 'flat' && x.n[2] > 0.99);
  cub.S.select([id]);
  cub.S.sub = { kind: 'face', id, ids: [f] };
  cub.Sk.begin();
}, part.id);
await p.waitForTimeout(400);
ok('Project shows on a face sketch', (await button('Project').count()) === 1);
await button('Project').click();
await p.waitForTimeout(150);
const pr = await p.evaluate(() => ({
  n: cub.Sk.ents.length,
  fix: cub.Sk.cons.filter(c => c.t === 'fix').length,
  status: cub.Sk.status,
}));
ok('projected edges come in pinned', pr.n > 10 && pr.fix === pr.n && pr.status === 'Fully set', JSON.stringify(pr));
await h.shot('t2');
// Named sizes: a sketch size typed as a name follows the name, even after the part is made
await p.keyboard.press('Escape');
await p.keyboard.press('Escape');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(250);
};
await cmd('sizes width 30');
ok(
  'a named size is set from the command bar',
  (await p.evaluate(() => JSON.stringify(cub.S.doc.params))) === '[{"name":"width","expr":"30"}]',
);
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);
await p.keyboard.press('r');
await clk(0, 0);
await p.mouse.move(...(await sk(12, 9)));
await p.keyboard.type('20,10');
await p.keyboard.press('Enter');
await p.waitForTimeout(100);
await p.keyboard.press('v');
const wbox = p.locator('[data-k="dimsk4"] input');
await wbox.click();
await wbox.fill('width');
await wbox.press('Enter');
await p.waitForTimeout(120);
let w = await p.evaluate(() => cub.Sk.ents[0]);
ok('typing a name sets the size', near(Math.abs(w.b[0] - w.a[0]), 30), JSON.stringify(w));
ok('the size remembers its name', await p.evaluate(() => cub.Sk.cons.some(c => c.x === 'width')));
ok('a tied size is marked', (await p.locator('.dim.linked').count()) === 1);
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.type('4');
await settle();
await p.keyboard.press('Enter');
await settle(600);
const vol = () => p.evaluate(() => cub.S.built.get(cub.S.doc.nodes.at(-1).id)?.volume);
ok('the part is 30 x 10 x 4', near(await vol(), 1200, 1e-3), String(await vol()));
await p.keyboard.press('Escape');
await cmd('sizes width 45');
await settle(600);
ok('changing the name resizes the part', near(await vol(), 1800, 1e-3), String(await vol()));
await p.locator('#bar [data-a=file]').click();
await p.locator('button[data-a=named]').click();
await p.waitForTimeout(200);
ok('the list of named sizes opens from File', (await p.locator('dialog.named tr[data-i]').count()) === 1);
const val = p.locator('dialog.named tr[data-i="0"] input[data-f=expr]');
await val.fill('width0 + 1');
await val.press('Tab');
await p.waitForTimeout(150);
ok(
  'a bad value is reported in the list',
  /isn't there/.test(await p.locator('dialog.named td.bad').first().textContent()),
);
await val.fill('25');
await val.press('Tab');
await p.waitForTimeout(400);
await h.shot('t3');
await p.locator('dialog.named [data-x]').click();
await settle(500);
ok('a change in the list resizes the part', near(await vol(), 1000, 1e-3), String(await vol()));
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
