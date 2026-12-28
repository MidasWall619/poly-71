// Section view: a 20 mm block with a 10 mm hole down through it, cut across Z, X, at a typed offset, from a picked
// face, flipped and closed. The cut faces' areas come from the geometry engine and are checked against geometry.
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
const PI = Math.PI;
const area = () =>
  p.evaluate(async () => {
    await new Promise(r => setTimeout(r, 400));
    await cub.S.settled();
    await new Promise(r => setTimeout(r, 600));
    return document.querySelector('#section p')?.textContent ?? '';
  });
const num = t => +(t.match(/Cut face ([\d.]+)/)?.[1] ?? NaN);

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await p.evaluate(() => {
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
          { ...base, id: 'b', type: 'box', name: 'Box', params: { w: 20, d: 20, h: 20 }, pos: [0, 0, 0] },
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
});
await settle(800);

await p.locator('#bar [data-a=section]').click();
ok('Section opens its card', await p.locator('#section').isVisible());
let t = await area();
ok('across Z through the middle: the block less the hole, 400 − 25π mm²', near(num(t), 400 - 25 * PI, 0.01), t);
ok('the view is cut', await p.evaluate(() => cub.V.clip.length === 1));
await h.shot('sec1');

await p.locator('#section [data-s=x]').click();
t = await area();
ok('across X through the middle: two strips either side of the hole, 200 mm²', near(num(t), 200, 0.01), t);

const box = p.locator('#section input[data-s=off]');
await box.fill('3');
await box.press('Enter');
t = await area();
ok('at x = 3 the hole is 8 mm wide there, so 400 − 160 = 240 mm²', near(num(t), 240, 0.01), t);
await h.shot('sec2');

const n0 = await p.evaluate(() => cub.V.clip[0].normal.x);
await p.locator('#section [data-s=flip]').click();
t = await area();
const n1 = await p.evaluate(() => cub.V.clip[0].normal.x);
ok('Flip keeps the other side', n0 === -n1 && near(num(t), 240, 0.01), `${n0} ${n1} ${t}`);

// a cut along a picked face: the top of the block, then 5 mm down into it
await p.evaluate(() => {
  const b = cub.S.built.get('blk'),
    i = b.faces.findIndex(f => f.kind === 'flat' && f.n[2] > 0.99 && f.c[2] > 19.9);
  cub.S.select(['blk']);
  cub.S.sub = { id: 'blk', kind: 'face', ids: [i] };
  cub.S.ping();
});
await p.waitForTimeout(200);
await p.locator('#ctx [data-a=section]').click();
await box.fill('-5');
await box.press('Enter');
t = await area();
ok('from the top face, 5 mm down: 400 − 25π mm²', near(num(t), 400 - 25 * PI, 0.01), t);
ok('the card shows the cut is along a face', await p.locator('#section [data-s=face].on').isVisible());

// the cut faces follow a change to the design
await p.evaluate(() =>
  cub.S.set({
    ...cub.S.doc,
    nodes: cub.S.doc.nodes.map(n => ({
      ...n,
      children: n.children.map(k => (k.id === 'c' ? { ...k, params: { ...k.params, w: 6, d: 6 } } : k)),
    })),
  }),
);
t = await area();
ok('a smaller hole: the cut face grows to 400 − 9π mm²', near(num(t), 400 - 9 * PI, 0.01), t);

await p.locator('#section [data-s=close]').click();
await p.waitForTimeout(200);
ok(
  'closing puts the view back whole',
  await p.evaluate(() => !cub.V.clip.length && !cub.V.scene.getObjectByName('section caps')),
);
ok(
  'the design itself never changed shape',
  await p.evaluate(() => Math.abs(cub.S.built.get('blk').volume - (8000 - 9 * Math.PI * 20)) < 1e-6),
);

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
