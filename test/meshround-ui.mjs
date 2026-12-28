// Rounding a mesh's edges in the app: import a dense STL box (kept as a mesh), Round every edge with a typed radius,
// then pick a single edge on another copy and round just that one. Volumes against the exact answers.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const last = () =>
  p.evaluate(() => {
    const n = cub.S.doc.nodes.at(-1),
      b = cub.S.built.get(n.id);
    return {
      id: n.id,
      t: n.type,
      pos: n.pos,
      steps: n.steps.map(s => ({ type: s.type, v: s.v, refs: s.refs?.length })),
      v: b?.volume,
      e: b?.errors,
      edges: b?.edges.length,
      min: b?.min,
      max: b?.max,
    };
  });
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

/** A binary STL of a 30 × 20 × 10 box, each face a fine grid of triangles (so it stays a mesh). */
function denseBox(X, Y, Z, n) {
  const tris = [];
  const face = (o, u, v) => {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const P = (a, b) => [0, 1, 2].map(k => o[k] + u[k] * (a / n) + v[k] * (b / n));
        tris.push([P(i, j), P(i + 1, j), P(i + 1, j + 1)], [P(i, j), P(i + 1, j + 1), P(i, j + 1)]);
      }
  };
  face([0, 0, 0], [0, Y, 0], [X, 0, 0]);
  face([0, 0, Z], [X, 0, 0], [0, Y, 0]);
  face([0, 0, 0], [X, 0, 0], [0, 0, Z]);
  face([0, Y, 0], [0, 0, Z], [X, 0, 0]);
  face([0, 0, 0], [0, 0, Z], [0, Y, 0]);
  face([X, 0, 0], [0, Y, 0], [0, 0, Z]);
  const b = new ArrayBuffer(84 + tris.length * 50),
    d = new DataView(b);
  d.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.flat().forEach((x, k) => d.setFloat32(84 + i * 50 + 12 + k * 4, x, true)));
  return [...new Uint8Array(b)];
}
const stl = denseBox(30, 20, 10, 20);

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(400);
await p.evaluate(b => cub.Files.take({ name: 'block.stl', data: new Uint8Array(b).buffer }), stl);
await settle(800);
let n = await last();
ok(
  'a dense STL comes in as a mesh, its 12 sharp edges ready to pick',
  n.t === 'mesh' && n.edges === 12,
  JSON.stringify({ t: n.t, edges: n.edges }),
);

// every edge: the part is picked, so Round rounds all of them
await p.locator('#ctx [data-a=round]').click();
await settle(300);
await p.keyboard.type('2');
await settle(300);
await p.keyboard.press('Enter');
await p
  .waitForFunction(() => cub.S.doc.nodes.at(-1).steps.length === 1 && !cub.S.busy, null, { timeout: 120000 })
  .catch(() => {});
await settle(3000);
n = await last();
const r = 2,
  [a, b, c] = [30 - 2 * r, 20 - 2 * r, 10 - 2 * r],
  want = a * b * c + 2 * r * (a * b + b * c + c * a) + Math.PI * r * r * (a + b + c) + (4 / 3) * Math.PI * r ** 3;
ok(
  'Round with 2 typed rounds every edge of the mesh, 2 mm (volume of a box grown by a ball)',
  n.steps[0]?.type === 'round' && n.steps[0].v === 2 && Math.abs(n.v / want - 1) < 0.005,
  `${n.v?.toFixed(0)} vs ${want.toFixed(0)} ${JSON.stringify(n.steps)} ${n.e}`,
);
await h.shot('mround1');

// one edge: a fresh copy, click on its top front edge, round 3
await p.evaluate(() => cub.Files.fresh());
await settle(400);
await p.evaluate(b => cub.Files.take({ name: 'block.stl', data: new Uint8Array(b).buffer }), stl);
await settle(800);
n = await last();
// the top edge along x at the front (y = min): its middle, in the world
const at = [n.pos[0] + (n.min[0] + n.max[0]) / 2, n.pos[1] + n.min[1], n.pos[2] + n.max[2]];
await p.mouse.click(...(await scr(...at)));
await settle(400);
const sub = await p.evaluate(() => cub.S.sub);
ok(
  'clicking a sharp edge of the selected mesh picks just that edge',
  sub?.kind === 'edge' && sub.ids.length === 1,
  JSON.stringify(sub),
);
await p.locator('#ctx [data-a=round]').click();
await settle(300);
await p.keyboard.type('3');
await p.keyboard.press('Enter');
await p.waitForFunction(() => cub.S.doc.nodes.at(-1).steps.length === 1, null, { timeout: 120000 }).catch(() => {});
await settle(3000);
n = await last();
const want1 = 6000 - (1 - Math.PI / 4) * 9 * 30;
ok(
  'rounding that one edge 3 mm takes off a quarter circle along its 30 mm',
  Math.abs(n.v / want1 - 1) < 0.001,
  `${n.v?.toFixed(1)} vs ${want1.toFixed(1)}`,
);
await h.shot('mround2');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
