// Editing early, in the app: a round on a hole's rim keeps working when the hole is moved across the part (with a
// note), and a round that can't tell which of two holes was meant asks to be picked again; Pick again shows the part
// as it was before the round, and Use these puts the picked edge on it.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(400);

// a plate with two holes, the left hole's rim rounded
await p.evaluate(() => {
  const N = (id, type, params, x = {}) => ({
    id,
    type,
    name: id,
    params,
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: '#ee88aa',
    hole: false,
    steps: [],
    ...x,
  });
  const d = cub.S.doc;
  cub.S.set({
    ...d,
    nodes: [
      N(
        'plate',
        'group',
        { op: 'union', scale: 1 },
        {
          children: [
            N('base', 'box', { w: 80, d: 30, h: 10 }),
            N('h1', 'cylinder', { w: 8, d: 8, h: 30 }, { hole: true, pos: [-30, 0, -10] }),
            N('h2', 'cylinder', { w: 8, d: 8, h: 30 }, { hole: true, pos: [10, 0, -10] }),
          ],
        },
      ),
    ],
  });
});
await settle(1500);
const rimRef = await p.evaluate(() => {
  const b = cub.S.built.get('plate');
  return b.edges.find(e => e.kind === 'circle' && Math.abs(e.m[2] - 10) < 1e-3 && e.m[0] < -20).ref;
});
await p.evaluate(ref => {
  const d = cub.S.doc;
  cub.S.set({
    ...d,
    nodes: d.nodes.map(n => (n.id === 'plate' ? { ...n, steps: [{ type: 'round', refs: [ref], v: 2 }] } : n)),
  });
}, rimRef);
await settle(1500);
const vol = () => p.evaluate(() => cub.S.built.get('plate').volume);
const v0 = await vol();
ok('the rim is rounded', v0 < 80 * 30 * 10 - 2 * Math.PI * 16 * 10 - 1, v0.toFixed(1));

// move the left hole a little: still the same rim, no note
const moveHole = x =>
  p.evaluate(x => {
    const d = cub.S.doc;
    cub.S.set({
      ...d,
      nodes: d.nodes.map(n =>
        n.id === 'plate'
          ? { ...n, children: n.children.map(c => (c.id === 'h1' ? { ...c, pos: [x, 0, -10] } : c)) }
          : n,
      ),
    });
  }, x);
await moveHole(-26);
await settle(1500);
await p.evaluate(() => cub.S.select(['plate']));
await settle(300);
ok(
  'moved a little, the round stays without a note',
  !(await p.locator('#panel .step .note').count()) && !(await p.locator('#panel .step.bad').count()),
);

// move it right next to the other hole: two alike rims, too far to tell by place -> it asks
await moveHole(30);
await settle(1500);
await p.evaluate(() => cub.S.select(['plate']));
await settle(300);
const bad = p.locator('#panel .step.bad');
ok(
  'two alike rims and a long move: the step asks to be picked again',
  (await bad.count()) === 1 && /Pick again/.test(await bad.innerText()),
  await bad.innerText().catch(() => ''),
);
ok('with a Pick again button', await p.locator('#panel [data-repick]').isVisible());
await h.shot('refs1');

// Pick again: rolled back to before the round, pick the left rim (now at x 30... the hole that moved), Use these
await p.locator('#panel [data-repick]').click();
await settle(1200);
ok(
  'Pick again shows the part as it was before the round',
  await p.evaluate(() => !!cub.S.doc.rolled && !cub.S.doc.nodes[0].steps.length),
);
ok('and says what to click', /Click the edges to round/.test(await p.locator('.repick').innerText()));
await p.evaluate(() => {
  const b = cub.S.built.get('plate'),
    i = b.edges.findIndex(e => e.kind === 'circle' && Math.abs(e.m[2] - 10) < 1e-3 && e.m[0] > 25);
  cub.S.sub = { id: 'plate', kind: 'edge', ids: [i] };
});
await p.locator('.repick [data-k=use]').click();
await settle(1500);
await p.evaluate(() => cub.S.select(['plate']));
await settle(300);
ok(
  'Use these rolls forward and puts the edge on the round',
  await p.evaluate(() => !cub.S.doc.rolled && cub.S.doc.nodes[0].steps.length === 1),
);
ok(
  'the round works again, with no warning',
  !(await p.locator('#panel .step.bad').count()) && !(await p.locator('#panel .step .note').count()),
);
ok(
  'and the volume is the same rounded rim as before',
  Math.abs((await vol()) - v0) < 1e-3,
  `${(await vol()).toFixed(3)} vs ${v0.toFixed(3)}`,
);
await h.shot('refs2');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
