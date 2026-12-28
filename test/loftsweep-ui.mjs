// Loft and sweep with a real mouse and keyboard: draw a path and keep it as lines, pick it by its line, sweep a
// circle along it, edit the path inside the sweep, take it apart, and loft two squares with straight sides.
// Volumes are checked against their formulas.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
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
/** Screen position of a world point. */
const scr = (x, y, z) =>
  p.evaluate(
    ([x, y, z]) => {
      const v = cub.V.cam.position.clone().set(x, y, z),
        s = cub.V.screen(v),
        r = cub.V.el.getBoundingClientRect();
      return [s.x + r.left, s.y + r.top];
    },
    [x, y, z],
  );
const top = () =>
  p.evaluate(() => cub.S.doc.nodes.map(n => ({ id: n.id, type: n.type, op: n.params.op, kids: n.children?.length })));
const part = id =>
  p.evaluate(id => {
    const b = cub.S.built.get(id);
    return {
      v: b?.volume,
      fatal: b?.fatal,
      f: b?.fatal || b?.errors?.filter(Boolean).join(' '),
      wire: !!b?.wire,
      lines: b?.lines.length,
    };
  }, id);

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);

// 1. a path: an L drawn on the mat, kept as lines
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);
await p.keyboard.press('l');
await clk(0, 0);
await clk(40, 0);
await clk(40, 30);
await p.keyboard.press('Escape');
await p.locator('#ctx [data-a="sk:lines"]').click();
await settle(400);
let n = await top();
const path = n.at(-1);
ok('the drawing is kept as lines', n.length === 1 && path.type === 'sketch' && path.op === 'lines', JSON.stringify(n));
let b = await part(path.id);
ok(
  'a sketch kept as lines is drawn as lines, with nothing solid',
  b.wire && b.lines > 0 && b.v === 0 && !b.fatal,
  JSON.stringify(b),
);

// 2. picking it by clicking right on its line, away from anything solid
await p.keyboard.press('Escape');
await p.evaluate(() => cub.S.select([]));
const onLine = await scr(20, 0, 0);
await p.mouse.click(...onLine);
await p.waitForTimeout(150);
ok('clicking on the line picks the path', (await p.evaluate(() => cub.S.sel.join())) === path.id);

// 3. a circle profile, radius 3, standing up at the start of the path (facing along it)
await p.evaluate(() => {
  const d = cub.S.doc;
  cub.S.set({
    ...d,
    nodes: [
      ...d.nodes,
      {
        id: 'prof',
        type: 'sketch',
        name: 'Ring',
        params: { entities: [{ t: 'circle', c: [0, 0], r: 3 }], h: 10, op: 'extrude', taper: 1, twist: 0, angle: 360 },
        pos: [0, 0, 0],
        q: [0.5, 0.5, 0.5, 0.5], // its flat face looks along x, the way the path starts
        color: '#3d6fe0',
        hole: false,
        steps: [],
      },
    ],
  });
});
await settle(500);
// pick the profile, then shift-click the path (on its second leg, clear of the profile's handles)
await p.evaluate(() => cub.S.select(['prof']));
await p.waitForTimeout(150);
const leg = await scr(40, 15, 0);
await p.keyboard.down('Shift');
await p.mouse.click(...leg);
await p.keyboard.up('Shift');
await p.waitForTimeout(150);
ok('shift-clicking the line adds the path', (await p.evaluate(() => cub.S.sel.join())) === 'prof,' + path.id);
ok('both are sketches, so Sweep is offered', await p.locator('#ctx [data-a=sweep]').isVisible());
await p.locator('#ctx [data-a=sweep]').click();
await settle(800);
n = await top();
const sw = n.find(x => x.type === 'sweep');
ok('the sweep holds the profile and the path', n.length === 1 && sw?.kids === 2, JSON.stringify(n));
b = await part(sw?.id);
// the path is 40 + 30 with a sharp corner: the pipe is mitred there, so its volume is area × length
ok('the sweep volume is πr² × the path length', near(b.v, Math.PI * 9 * 70, 0.05), JSON.stringify(b));
await h.shot('sw1');

// 4. the panel: sweep only half way
const half = p.locator('#panel input[data-f="p.dist"]');
await half.fill('0.5');
await half.press('Enter');
await settle(800);
b = await part(sw.id);
ok('How far along 0.5 makes half the pipe', near(b.v, Math.PI * 9 * 35, 0.05), JSON.stringify(b));

// 5. edit the path from inside the sweep: the sketcher opens on it, Done keeps it as lines
await p.locator('#ctx [data-a=sketches]').click();
await p.locator('.menu button', { hasText: 'Path' }).click();
await p.waitForTimeout(400);
const e = await p.evaluate(() => ({ on: cub.Sk.on, n: cub.Sk.ents.length, ed: cub.Sk.editing }));
ok('Edit sketch → Path opens the path in the sketcher', e.on && e.n === 2 && e.ed === path.id, JSON.stringify(e));
// make the second line longer: 30 → 50 (the point is dragged)
const from = await sk(40, 30),
  to = await sk(40, 50);
await p.keyboard.press('v');
await p.mouse.move(...from);
await p.mouse.down();
await p.mouse.move(...to, { steps: 6 });
await p.mouse.up();
await p.waitForTimeout(100);
const drawn = await p.evaluate(() =>
  cub.Sk.ents.map(e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1])).reduce((a, b) => a + b),
);
await p.locator('#ctx [data-a="sk:ok"]').click();
await settle(800);
n = await top();
b = await part(sw.id);
ok('the path was made longer', drawn > 80, String(drawn));
ok(
  'the changed path goes back into the sweep, and the sweep follows it',
  n.length === 1 && near(b.v, Math.PI * 9 * (drawn / 2), 0.05),
  JSON.stringify({ n, b }),
);

// 6. take it apart: the sketches come back in place
await p.evaluate(id => cub.S.select([id]), sw.id);
await p.waitForTimeout(100);
await p.locator('#ctx [data-a=ungroup]').click();
await settle(500);
n = await top();
ok(
  'Take apart gives back the profile and the path',
  n.length === 2 && n.every(x => x.type === 'sketch'),
  JSON.stringify(n),
);

// 7. a loft between two squares, 20 mm at the bottom and 10 mm 30 mm up, with straight sides
await p.evaluate(() => {
  const sq = (s, z, id) => ({
    id,
    type: 'sketch',
    name: 'Square',
    params: {
      entities: [
        [-s, -s],
        [s, -s],
        [s, s],
        [-s, s],
      ].map((a, i, l) => ({ t: 'line', a, b: l[(i + 1) % 4] })),
      h: 2,
      op: 'extrude',
      taper: 1,
      twist: 0,
      angle: 360,
    },
    pos: [80, 0, z],
    q: [0, 0, 0, 1],
    color: '#3d6fe0',
    hole: false,
    steps: [],
  });
  cub.S.set({ ...cub.S.doc, nodes: [sq(10, 0, 'low'), sq(5, 30, 'high')] });
  cub.S.select(['low', 'high']);
});
await settle(500);
await p.locator('#ctx [data-a=loft]').click();
await settle(800);
n = await top();
const lf = n.find(x => x.type === 'loft');
ok('Loft makes one part from the two sketches', n.length === 1 && lf?.kids === 2, JSON.stringify(n));
await p.locator('#panel select[data-ch="ruled"]').selectOption('1');
await settle(800);
b = await part(lf.id);
ok('a straight-sided loft of the two squares is the frustum, 7000 mm³', near(b.v, 7000, 0.01), JSON.stringify(b));
await h.shot('lf1');
ok('the loft is in the history', (await p.locator('#history .hf[aria-label^="Loft"]').count()) === 1);

// 8. carry on from the part: a box, a square on its top and a circle above, lofted; Start set to carry on
await p.evaluate(() => {
  const sk = (ents, z, id) => ({
    id,
    type: 'sketch',
    name: id,
    params: { entities: ents, h: 2, op: 'extrude', taper: 1, twist: 0, angle: 360 },
    pos: [0, 0, z],
    q: [0, 0, 0, 1],
    color: '#3d6fe0',
    hole: false,
    steps: [],
  });
  const square = [
    [-15, -15],
    [15, -15],
    [15, 15],
    [-15, 15],
  ].map((a, i, l) => ({ t: 'line', a, b: l[(i + 1) % 4] }));
  cub.S.set({
    ...cub.S.doc,
    nodes: [
      {
        id: 'base',
        type: 'box',
        name: 'Base',
        params: { w: 30, d: 30, h: 10 },
        pos: [0, 0, 0],
        q: [0, 0, 0, 1],
        color: '#888',
        hole: false,
        steps: [],
      },
      sk(square, 10, 'on top'),
      sk([{ t: 'circle', c: [0, 0], r: 8 }], 40, 'above'),
    ],
  });
  cub.S.select(['on top', 'above']);
});
await settle(800);
await p.locator('#ctx [data-a=loft]').click();
await settle(800);
const lf2 = (await top()).find(x => x.type === 'loft');
const freeV = (await part(lf2.id)).v;
ok(
  'the panel offers how it starts and ends',
  (await p.locator('#panel select[data-ch="start"]').count()) === 1 &&
    (await p.locator('#panel [data-ch="lines"]').count()) === 0,
);
await p.locator('#panel select[data-ch="start"]').selectOption('face');
await settle(1500);
const linked = await p.evaluate(id => {
  const n = cub.S.doc.nodes.find(x => x.id === id);
  return { on: n.params.startOn, body: !!n.params.startBody };
}, lf2.id);
ok(
  'Carry on from the part finds the box it sits on by itself',
  linked.on === 'base' && linked.body,
  JSON.stringify(linked),
);
const faceV = (await part(lf2.id)).v;
ok(
  'and the loft swells to carry on up its walls (more volume than free)',
  faceV > freeV * 1.02,
  `${faceV?.toFixed(0)} vs ${freeV?.toFixed(0)}`,
);
// moving the box away unlinks nothing but updates the copy: the loft now says its profile isn't on the part
await p.evaluate(() => cub.S.set(cub.S.patch('base', { pos: [100, 0, 0] })));
await settle(1500);
const moved = await part(lf2.id);
ok(
  'moving the box away updates the loft, which says its profile is no longer on it',
  /isn't on a face/.test(moved.f || ''),
  moved.f,
);
ok(
  'the start strength is offered once the start is set',
  (await p.locator('#panel').textContent()).includes('Start strength'),
);
await h.shot('lf2');

// 9. a guide rail: one lines sketch chosen as a rail from the panel
await p.evaluate(() => {
  const up = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
  const sk = (ents, z, id, x = {}) => ({
    id,
    type: 'sketch',
    name: id,
    params: { entities: ents, h: 2, op: 'extrude', taper: 1, twist: 0, angle: 360, ...x },
    pos: [0, 0, z],
    q: [0, 0, 0, 1],
    color: '#3d6fe0',
    hole: false,
    steps: [],
  });
  cub.S.set({
    ...cub.S.doc,
    nodes: [
      sk([{ t: 'circle', c: [0, 0], r: 10 }], 0, 'bottom'),
      sk([{ t: 'circle', c: [0, 0], r: 10 }], 40, 'top'),
      { ...sk([{ t: 'arc', a: [10, 0], m: [16, 20], b: [10, 40] }], 0, 'rail', { op: 'lines' }), q: up },
    ],
  });
  cub.S.select(['bottom', 'top', 'rail']);
});
await settle(800);
await p.locator('#ctx [data-a=loft]').click();
await settle(800);
const lf3 = (await top()).find(x => x.type === 'loft');
await p.locator('#panel select[data-ch="lines"]').selectOption('rails');
await settle(1500);
const railed = await p.evaluate(id => cub.S.built.get(id), lf3.id);
ok(
  'choosing "A guide rail" pulls the loft out to the rail',
  Math.abs(railed.max[0] - 16) < 0.05,
  `x to ${railed.max[0].toFixed(3)} ${railed.fatal || ''}`,
);
await h.shot('lf3');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
