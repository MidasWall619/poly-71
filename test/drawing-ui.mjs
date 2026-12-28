// Drawings with dimensions placed by hand: a level size between two corners, a diameter on a hole, an angle at a
// corner, dragging one, deleting one, and the dimensions finding their places again after the design changes.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
/** Page position of a point in a view's own millimetres. */
const at = (view, x, y) =>
  p.evaluate(
    ([view, x, y]) => {
      const pl = cub.drawing.place()[view],
        svg = document.querySelector('dialog.drawing .paper svg'),
        m = svg.getScreenCTM(),
        P = new DOMPoint(pl.x + (x - pl.min[0]) * pl.k, pl.y - (y - pl.min[1]) * pl.k).matrixTransform(m);
      return [P.x, P.y];
    },
    [view, x, y],
  );
const clickAt = async (view, x, y) => {
  const s = await at(view, x, y);
  await p.mouse.move(s[0], s[1], { steps: 3 });
  await p.mouse.click(s[0], s[1]);
  await p.waitForTimeout(60);
};
const texts = () =>
  p.evaluate(() => [...document.querySelectorAll('dialog.drawing [data-dim] text')].map(t => t.textContent));
const block = w =>
  p.evaluate(w => {
    const base = { q: [0, 0, 0, 1], hole: false, steps: [], color: '#e0a030' };
    cub.S.set({
      ...cub.S.doc,
      nodes: [
        {
          ...base,
          id: 'blk',
          type: 'group',
          name: 'Block',
          params: { op: 'union', scale: 1 },
          pos: [0, 0, 0],
          children: [
            { ...base, id: 'b', type: 'box', name: 'Box', params: { w, d: 20, h: 10 }, pos: [0, 0, 0] },
            {
              ...base,
              id: 'c',
              type: 'cylinder',
              name: 'Hole',
              hole: true,
              params: { w: 10, d: 10, h: 30 },
              pos: [0, 0, -5],
            },
          ],
        },
      ],
    });
  }, w);

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await block(40);
await settle(800);
await p.locator('#bar [data-a=sheet]').click();
await p.waitForSelector('dialog.drawing .paper svg');
await p.waitForTimeout(300);
const fr = await p.evaluate(() => cub.drawing.views.find(v => v.name === 'Front'));
ok(
  'the front view is the block, 40 by 10',
  Math.abs(fr.max[0] - fr.min[0] - 40) < 1e-6 && Math.abs(fr.max[1] - fr.min[1] - 10) < 1e-6,
  JSON.stringify([fr.min, fr.max]),
);
const [x0, y0] = fr.min,
  [x1, y1] = fr.max;

// a level size between the two bottom corners of the front view, placed below it
await p.locator('dialog.drawing [data-k=lin]').click();
await clickAt('Front', x0, y0);
await clickAt('Front', x1, y0);
await clickAt('Front', (x0 + x1) / 2, y0 - 12);
let t = await texts();
ok('Size between the bottom corners reads 40', t.includes('40'), JSON.stringify(t));
let dims = await p.evaluate(() => cub.drawing.dims());
ok('it is a level size', dims[0]?.t === 'lin' && dims[0].dir === 'h', JSON.stringify(dims[0]));

// an upright size up the right side, placed to its right
await clickAt('Front', x1, y0);
await clickAt('Front', x1, y1);
await clickAt('Front', x1 + 12, (y0 + y1) / 2);
t = await texts();
ok('Size up the side reads 10', t.includes('10'), JSON.stringify(t));

// the hole's diameter, on the top view
const top = await p.evaluate(() => cub.drawing.views.find(v => v.name === 'Top'));
const cy = (top.min[1] + top.max[1]) / 2,
  cx = (top.min[0] + top.max[0]) / 2;
await p.locator('dialog.drawing [data-k=dia]').click();
await clickAt('Top', cx + 5, cy);
await clickAt('Top', cx + 14, cy + 14);
t = await texts();
ok('Diameter on the hole reads ⌀10', t.includes('⌀10'), JSON.stringify(t));

// the angle at the front view's bottom right corner
await p.locator('dialog.drawing [data-k=ang]').click();
await clickAt('Front', (x0 + x1) / 2 + 5, y0);
await clickAt('Front', x1, (y0 + y1) / 2);
await clickAt('Front', x1 - 4, y0 + 3);
t = await texts();
ok('Angle at the corner reads 90°', t.includes('90°'), JSON.stringify(t));
await h.shot('dr1');
await p.keyboard.press('Escape');
await p.waitForTimeout(100);
ok('Escape leaves the tool, not the drawing', await p.locator('dialog.drawing').isVisible());

// drag the level size further down
dims = await p.evaluate(() => cub.drawing.dims());
const lid = dims.find(d => d.t === 'lin' && d.dir === 'h').id;
const from = await at('Front', (x0 + x1) / 2 - 6, y0 - 12),
  to = await at('Front', (x0 + x1) / 2 - 6, y0 - 20);
await p.mouse.move(...from);
await p.mouse.down();
await p.mouse.move(...to, { steps: 6 });
await p.mouse.up();
await p.waitForTimeout(100);
dims = await p.evaluate(() => cub.drawing.dims());
const moved = dims.find(d => d.id === lid);
ok('dragging the size moves its line', Math.abs(moved.at - (y0 - 20)) < 0.5, String(moved.at));
ok('the dimensions are kept with the design', (await p.evaluate(() => cub.S.doc.sheet?.dims.length)) === 4);

// delete the angle: pick it, Delete
const aid = dims.find(d => d.t === 'ang').id;
await p.evaluate(id => {
  const g = document.querySelector(`dialog.drawing [data-dim="${id}"] .hit`);
  const r = g.getBoundingClientRect();
  window.__hit = [r.left + r.width / 2, r.top + r.height / 2];
}, aid);
const ang = await p.evaluate(id => {
  const d = cub.drawing.dims().find(x => x.id === id),
    pl = cub.drawing.place().Front,
    svg = document.querySelector('dialog.drawing .paper svg'),
    m = svg.getScreenCTM();
  // a point on the angle's arc: from the corner towards where it was placed
  const o = [d.l2[0][0], d.l1[0][1]],
    a = [d.at[0] - o[0], d.at[1] - o[1]],
    L = Math.hypot(...a),
    q = [o[0] + (a[0] / L) * L, o[1] + (a[1] / L) * L],
    P = new DOMPoint(pl.x + (q[0] - pl.min[0]) * pl.k, pl.y - (q[1] - pl.min[1]) * pl.k).matrixTransform(m);
  return [P.x, P.y];
}, aid);
await p.mouse.click(...ang);
await p.waitForTimeout(80);
await p.keyboard.press('Delete');
await p.waitForTimeout(100);
t = await texts();
ok('Delete removes the picked angle', !t.includes('90°') && t.length === 3, JSON.stringify(t));
await p.locator('dialog.drawing [data-x]').click();

// the design changes: the block is made 60 wide; the dimensions follow
await block(60);
await settle(800);
await p.locator('#bar [data-a=sheet]').click();
await p.waitForSelector('dialog.drawing .paper svg');
await p.waitForTimeout(300);
t = await texts();
ok('after the block is made wider, the size reads 60', t.includes('60') && !t.includes('40'), JSON.stringify(t));
ok('the hole and the height are still measured', t.includes('⌀10') && t.includes('10'), JSON.stringify(t));
ok('nothing lost', (await p.evaluate(() => cub.drawing.dims().filter(d => d.lost).length)) === 0);
await h.shot('dr2');
// the DXF has the dimensions on their own layer, with the numbers as text
const dxf = await p.evaluate(async () => cub.S.call('dxf', { layers: cub.drawing.layers() }));
ok('the DXF has a DIMENSIONS layer', /\nLAYER\n2\nDIMENSIONS\n/.test(dxf));
ok(
  'the DXF has the sizes as text: 60, 10 and the diameter',
  /\n1\n60\n/.test(dxf) && /\n1\n10\n/.test(dxf) && /\n1\n%%c10\n/.test(dxf),
);
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
