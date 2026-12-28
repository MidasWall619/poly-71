import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const st = () =>
  p.evaluate(() => {
    const S = cub.S;
    return {
      n: S.doc.nodes.map(n => ({
        id: n.id,
        t: n.type,
        nm: n.name,
        p: n.params.brep ? {} : n.params,
        pos: n.pos,
        q: n.q,
        hole: n.hole,
        steps: n.steps.map(s => ({ ...s, refs: s.refs?.length })),
        v: S.built.get(n.id)?.volume,
        e: S.built.get(n.id)?.errors,
        f: S.built.get(n.id)?.fatal,
        kids: n.children?.length,
      })),
      sel: S.sel,
      sub: S.sub,
      op: S.op && { ...S.op },
      tool: S.tool,
      undo: S.canUndo,
    };
  });
const last = async () => {
  const s = await st();
  return s.n[s.n.length - 1];
};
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
const drag = async (a, b, o = {}) => {
  await p.mouse.move(...a);
  if (o.key) await p.keyboard.down(o.key);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8);
  await p.waitForTimeout(40);
  if (o.mid) await o.mid();
  await p.mouse.up();
  if (o.key) await p.keyboard.up(o.key);
  await settle(120);
};
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(200);
};
const grip = async k => {
  if (k.startsWith('turn'))
    // a turn arrow is a curve: grab the middle of it
    return p.evaluate(k => {
      const d = document
          .querySelector(`.arcgrip[data-k="${k}"] .line`)
          .getAttribute('d')
          .slice(1)
          .split('L')
          .map(s => s.split(' ').map(Number)),
        m = d[Math.floor(d.length / 2)],
        r = cub.V.el.getBoundingClientRect();
      return [m[0] + r.left, m[1] + r.top];
    }, k);
  const b = await p.locator(`[data-k="${k}"]`).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => {
  cub.Files.fresh();
});
await settle(500);
// shelf drag
let s = await p.locator('[data-t=box]').boundingBox();
await drag([s.x + 30, s.y + 30], await scr(0, 0, 0));
let n = await last();
ok('drag box from shelf', n?.t === 'box' && near(n.v, 8000), JSON.stringify(n?.pos));
await h.shot('b1');
// resize corner
await drag(await grip('size:1:-1'), await scr(30, -30, 0));
n = await last();
ok(
  'corner resize',
  n.p.w > 30 && n.p.d > 30 && near(n.v, n.p.w * n.p.d * 20),
  JSON.stringify(n.p) + JSON.stringify(n.pos),
);
ok('opposite corner stayed put', near(n.pos[0] - n.p.w / 2, -10) && near(n.pos[1] + n.p.d / 2, 10));
const t0 = await grip('high');
await drag(t0, [t0[0], t0[1] - 60]);
n = await last();
ok('height handle', n.p.h > 21, n.p.h);
// typed dim
await p.locator('[data-k=dimx] input').click();
await p.keyboard.type('1.5in');
await p.keyboard.press('Enter');
await settle();
n = await last();
ok('type 1.5in on the label', near(n.p.w, 38.1), n.p.w);
await cmd('size 40 40 20');
n = await last();
ok('size command', near(n.v, 32000));
const l0 = await grip('lift');
await drag(l0, [l0[0], l0[1] - 50]);
n = await last();
ok('lift', n.pos[2] > 3, n.pos[2]);
await cmd('drop');
n = await last();
ok('drop', n.pos[2] === 0);
const r0 = await grip('turn:2'),
  rc = await p.evaluate(() => {
    const s = cub.V.screen(cub.arcCentre('turn:2')),
      r = cub.V.el.getBoundingClientRect();
    return [s.x + r.left, s.y + r.top];
  }),
  ra = Math.atan2(r0[1] - rc[1], r0[0] - rc[0]) + 0.7,
  rr = Math.hypot(r0[0] - rc[0], r0[1] - rc[1]);
// round the ring, staying close to it (where it snaps)
await drag(r0, [rc[0] + rr * Math.cos(ra), rc[1] + rr * Math.sin(ra)]);
n = await last();
ok(
  'turn handle snaps to 15',
  Math.abs(n.q[2]) > 0.01 &&
    near((Math.round(((2 * Math.asin(Math.abs(n.q[2])) * 180) / Math.PI) * 10) / 10) % 15, 0, 0.01),
  ((2 * Math.asin(n.q[2]) * 180) / Math.PI).toFixed(2),
);
ok('turn keeps middle', Math.abs(n.pos[2]) < 1e-6);
await p.keyboard.press('Control+z');
await settle();
n = await last();
ok('undo turn', Math.abs(n.q[2]) < 1e-9);
// place on face
await cmd('home');
await p.waitForTimeout(500);
n = await last();
s = await p.locator('[data-t=cylinder]').boundingBox();
await drag([s.x + 30, s.y + 30], await scr(n.pos[0], n.pos[1], 20));
n = await last();
ok('cylinder lands on top of box', n.t === 'cylinder' && near(n.pos[2], 20), JSON.stringify(n.pos));
await h.shot('b2');
await p.locator('#panel [data-a=hole]').click();
await settle();
await cmd('size 12 12 40');
await cmd('move 0 0 -30');
await h.shot('b3');
await p.keyboard.press('Control+a');
await settle();
await p.locator('#ctx [data-a=group]').click();
await settle();
n = await last();
ok('group cuts the hole', n.t === 'group' && near(n.v, 32000 - Math.PI * 36 * 20), n.v);
await h.shot('b4');
// pick edge: click top-front edge
let b = await p.evaluate(() => {
  const n = cub.S.picked[0],
    b = cub.S.built.get(n.id);
  const top = b.max[2];
  const e = b.edges.filter(e => e.kind === 'line' && e.m[2] > top - 0.01).sort((a, b) => a.m[1] - b.m[1])[0];
  return [e.m[0] + n.pos[0] + 8, e.m[1] + n.pos[1], e.m[2] + n.pos[2]];
});
await p.mouse.click(...(await scr(...b)));
await settle();
let S = await st();
ok('second click picks the edge', S.sub?.kind === 'edge', JSON.stringify(S.sub));
await h.shot('b5');
await p.locator('#ctx [data-a=round]').click();
await settle(300);
await h.shot('b6');
await p.keyboard.type('5');
await settle(300);
await p.keyboard.press('Enter');
await settle(300);
n = await last();
ok(
  'round typed 5',
  n.steps[0]?.type === 'round' &&
    n.steps[0].v === 5 &&
    near(n.v, 32000 - Math.PI * 36 * 20 - (25 - (Math.PI * 25) / 4) * 40, 0.001),
  n.v + JSON.stringify(n.steps),
);
// pick top face, push by drag
const g = n;
await p.mouse.click(...(await scr(g.pos[0] - 14, g.pos[1] + 12, 20)));
await settle();
S = await st();
ok('click picks face', S.sub?.kind === 'face', JSON.stringify(S.sub));
await h.shot('b7');
const a0 = await grip('arrow');
await drag(a0, [a0[0], a0[1] - 40]);
await h.shot('b8');
S = await st();
ok('push op open after drag', S.op?.kind === 'push' && S.op.v > 0, JSON.stringify(S.op));
await p.keyboard.press('Enter');
await settle(300);
n = await last();
ok('push committed', n.steps.length === 2 && n.v > g.v, JSON.stringify(n.steps) + (n.e || ''));
await cmd('undo');
n = await last();
ok('undo push is one step', n.steps.length === 1);
// impossible round
await p.keyboard.press('Escape');
await p.mouse.click(...(await scr(g.pos[0] - 14, g.pos[1] + 12, 20)));
await settle();
await cmd('round 90');
await settle(400);
n = await last();
ok(
  'impossible round refused, model intact',
  n.steps.length === 1 && near(n.v, g.v),
  await p.locator('#toast').textContent(),
);
// hollow
await cmd('hollow 2');
await settle(500);
n = await last();
ok('hollow', n.steps.some(s => s.type === 'hollow') && n.v < g.v, JSON.stringify(n.e));
await h.shot('b9');
console.log(h.errs.join('\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
