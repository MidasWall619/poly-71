import { open } from './browser.mjs';
import { writeFileSync, readFileSync } from 'fs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 0.001) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b)),
  P = Math.PI;
const st = () =>
  p.evaluate(() => {
    const S = cub.S;
    return {
      n: S.doc.nodes.map(n => ({
        id: n.id,
        t: n.type,
        nm: n.name,
        p: n.type === 'import' ? {} : n.params,
        pos: n.pos,
        q: n.q,
        hole: n.hole,
        steps: n.steps.length,
        v: S.built.get(n.id)?.volume,
        e: S.built.get(n.id)?.errors,
        f: S.built.get(n.id)?.fatal,
        kids: n.children?.length,
      })),
      sel: S.sel,
      sub: S.sub,
      op: S.op && { ...S.op },
      tool: S.tool,
    };
  });
const last = async () => {
  const s = await st();
  return s.n[s.n.length - 1];
};
const toast = () => p.locator('#toast').textContent();
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(220);
};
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
  await p.waitForTimeout(30);
};
const grip = async k => {
  const b = await p.locator(`[data-k="${k}"]`).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => {
  cub.Files.fresh();
});
await settle(500);
// sketch on mat: rect + circle hole, typed sizes
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);
await p.keyboard.press('r');
await clk(0, 0);
const q = await sk(12, 9);
await p.mouse.move(...q);
await p.keyboard.type('40,20');
await h.shot('c1');
await p.keyboard.press('Enter');
await p.keyboard.press('c');
await clk(20, 10);
await p.mouse.move(...(await sk(24, 10)));
await p.keyboard.type('8');
await p.keyboard.press('Enter');
await p.waitForTimeout(150);
await h.shot('c2');
await p.keyboard.press('Enter');
await settle(400);
let S = await st();
ok('extrude asks for height', S.op?.kind === 'height');
await h.shot('c3');
await p.keyboard.type('5');
await settle();
await p.keyboard.press('Enter');
await settle(500);
let n = await last();
ok('sketch plate 40x20x5 with hole', near(n.v, (800 - P * 16) * 5), n.v);
// sketch on top face, cut downward
await p.keyboard.press('Escape');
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
await cmd('fit');
await p.waitForTimeout(400);
let t = await scr(8, 6, 5);
await p.mouse.click(...t);
await settle();
await p.mouse.click(...t);
await settle();
S = await st();
ok('face picked', S.sub?.kind === 'face', JSON.stringify(S.sub));
await p.locator('#ctx [data-a=sketch]').click();
await p.waitForTimeout(500);
await p.keyboard.press('c');
await clk(-12, 0);
await p.mouse.move(...(await sk(-9, 0)));
await p.keyboard.type('6');
await p.keyboard.press('Enter');
await p.waitForTimeout(100);
await h.shot('c4');
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.type('-2');
await settle(300);
await h.shot('c5');
await p.keyboard.press('Enter');
await settle(500);
n = await last();
S = await st();
ok(
  'negative height cuts into the part and merges',
  S.n.length === 1 && n.t === 'group' && near(n.v, (800 - P * 16) * 5 - P * 9 * 2),
  S.n.length + ' ' + n.v,
);
await p.keyboard.press('Control+z');
await settle();
S = await st();
ok('one undo removes the whole cut', S.n.length === 1 && S.n[0].t === 'sketch', S.n.map(x => x.t).join());
// revolve
await cmd('new');
await settle(500);
await p.keyboard.press('Escape');
await p.locator('#bar [data-a=sketch]').click();
await p.waitForTimeout(500);
await p.keyboard.press('r');
await clk(5, 0);
await p.mouse.move(...(await sk(8, 8)));
await p.keyboard.type('5,5');
await p.keyboard.press('Enter');
await p.locator('[data-a="sk:rev"]').click();
await p.mouse.click(...(await sk(0, 15)));
await settle(500);
n = await last();
ok('revolve around grid axis', near(n.v, P * 75 * 5), n.v);
await h.shot('c6');
// polyline w/ lines closing
await p.keyboard.press('Escape');
await cmd('new');
await settle(400);
await cmd('line');
await p.waitForTimeout(500);
await clk(0, 0);
await p.mouse.move(...(await sk(10, 0)));
await p.keyboard.type('30');
await p.keyboard.press('Enter');
await p.mouse.move(...(await sk(30, 10)));
await p.keyboard.type('20<90');
await p.keyboard.press('Enter');
await clk(0, 0);
let a = await p.evaluate(() => cub.Sk.areas.regions.length);
ok('three lines close a triangle', a === 1);
await p.keyboard.press('Enter');
await settle(400);
await p.keyboard.press('Enter');
await settle(400);
n = await last();
ok('triangle volume', near(n.v, 300 * 10), n.v);
// commands
await p.keyboard.press('Escape');
await cmd('new');
await settle(300);
for (const [c, v] of [
  ['box 40 20 10', 8000],
  ['cyl 10 30', P * 25 * 30],
  ['sphere 10', (4 / 3) * P * 125],
  ['cone 20 10 10', ((P * 10) / 3) * (100 + 25 + 50)],
  ['hex 6 20 10', 6 * 0.5 * 100 * Math.sin(P / 3) * 10],
  ['tube 20 2 10', P * (100 - 64) * 10],
  ['box 1in', 25.4 ** 3],
  ['torus 30 6', 2 * P * P * 12 * 9],
]) {
  await cmd(c);
  n = await last();
  ok(c, near(n.v, v), n.v?.toFixed(1));
}
await h.shot('c7');
await cmd('new');
await settle(300);
await cmd('cyl 4 10');
await cmd('ring 6 20');
n = await last();
ok('ring command', near(n.v, 6 * P * 4 * 10));
await cmd('hole');
n = await last();
ok('hole command', n.hole);
const hid = n.id;
await cmd('cyl 60 5');
await p.evaluate(id => {
  const S = cub.S;
  const b = S.doc.nodes.find(n => n.id !== id);
  S.set(S.patch(b.id, { pos: [0, 0, 0] }));
  S.set(S.patch(id, { pos: [0, 0, -2] }));
  S.select([b.id, id]);
}, hid);
await settle();
await cmd('group');
n = await last();
ok('flange with 6 holes', near(n.v, P * 900 * 5 - 6 * P * 4 * 5), n.v);
await cmd('scale 2');
n = await last();
ok('scale group x2', near(n.v, 8 * (P * 900 * 5 - 6 * P * 4 * 5)), n.v);
await cmd('ungroup');
S = await st();
ok(
  'ungroup keeps scaled size',
  S.n.length === 2 && near(S.n.find(x => !x.hole).v, 8 * P * 900 * 5),
  S.n.map(x => x.v).join(),
);
await cmd('undo');
await cmd('flip x');
await cmd('copy');
await cmd('move 130 0 0');
await p.keyboard.press('Control+d');
await settle();
S = await st();
ok(
  'duplicate repeats the move',
  S.n.length === 3 && near(S.n[2].pos[0] - S.n[1].pos[0], 130),
  S.n.map(x => x.pos[0]).join(),
);
await cmd('all');
await cmd('align front');
await cmd('blorp 3');
ok('unknown command explains itself', /blorp/.test(await toast()), await toast());
await p.keyboard.press('Escape');
await cmd('box 0 5 5');
ok('zero size refused', /more than zero/.test(await toast()), await toast());
await p.keyboard.press('Escape');
// measure
await cmd('new');
await settle(400);
await p.keyboard.press('Escape');
await cmd('box 30 40 10');
await p.keyboard.press('Escape');
await cmd('fit');
await p.waitForTimeout(500);
await cmd('measure');
n = await last();
await p.mouse.move(...(await scr(n.pos[0] - 15, n.pos[1] - 20, 10)));
await p.mouse.click(...(await scr(n.pos[0] - 15, n.pos[1] - 20, 10)));
await p.mouse.move(...(await scr(n.pos[0] + 15, n.pos[1] + 20, 10)));
await p.mouse.click(...(await scr(n.pos[0] + 15, n.pos[1] + 20, 10)));
await p.waitForTimeout(150);
ok(
  'measure diagonal = 50',
  /^50 mm/.test(await p.locator('#ctx .say').innerText()),
  await p.locator('#ctx .say').innerText(),
);
await h.shot('c8');
await p.keyboard.press('Escape');
// export
await p.evaluate(async () => {
  await (
    await import('data:text/javascript,')
  ).default;
});
await p.evaluate(() => cub.S.load({ ...cub.S.doc, name: 'Test part', nodes: [] }));
await cmd('box 40 30 10');
await cmd('cyl 10 30');
await p.evaluate(() => {
  const S = cub.S,
    [b, c] = S.doc.nodes;
  S.set(S.patch(c.id, { pos: b.pos }));
  S.select([]);
});
await settle();
for (const [k, f] of [
  ['export stl', 'e.stl'],
  ['export step', 'e.step'],
]) {
  const [d] = await Promise.all([p.waitForEvent('download'), cmd(k)]);
  await d.saveAs('test/out/' + f);
  ok(k, true, d.suggestedFilename());
}
await cmd('drawing');
await p.waitForSelector('dialog .paper svg');
await p.waitForTimeout(200);
await h.shot('c9');
const [d2] = await Promise.all([p.waitForEvent('download'), p.locator('dialog [data-k=dxf]').click()]);
await d2.saveAs('test/out/sheet.dxf');
await p.keyboard.press('Escape');
const [d3] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]);
await d3.saveAs('test/out/t.cub');
ok('save', JSON.parse(readFileSync('test/out/t.cub', 'utf8')).nodes.length === 2, d3.suggestedFilename());
// reimport STEP
const bytes = [...readFileSync('test/out/e.step')];
await p.evaluate(b => cub.Files.take({ name: 'e.step', data: new Uint8Array(b).buffer }), bytes);
await settle();
n = await last();
ok('STEP comes back in at the same volume', n.t === 'import' && near(n.v, 12000 + P * 25 * 30, 0.02), n.v);
const sb = [...readFileSync('test/out/e.stl')];
await p.evaluate(b => cub.Files.take({ name: 'e.stl', data: new Uint8Array(b).buffer }), sb);
await settle();
n = await last();
ok('STL import', n.t === 'import' && near(n.v, 12000 + P * 25 * 20, 0.01), n.v + ' ' + (n.f || ''));
// reload restores
const cnt = (await st()).n.length;
await p.waitForTimeout(700);
await p.reload();
await p.waitForFunction(() => document.body.dataset.ready === '1');
await settle();
ok('reload brings the design back', (await st()).n.length === cnt);
console.log(h.errs.join('\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
