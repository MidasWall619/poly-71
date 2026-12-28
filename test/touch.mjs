import { open } from './browser.mjs';
const h = await open({ width: 390, height: 780 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const { p, settle, c } = h;
let pass = 0,
  fail = 0;
const ok = (n, q, x = '') => {
  q ? pass++ : fail++;
  console.log((q ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const q = (f, a) => p.evaluate(f, a);
const cdp = await c.newCDPSession(p),
  T = (type, pts) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
const stroke = async (...paths) => {
  const n = 10;
  await T('touchStart', [paths[0][0]]);
  if (paths[1])
    await T(
      'touchStart',
      paths.map(a => a[0]),
    );
  for (let i = 1; i <= n; i++) {
    await T(
      'touchMove',
      paths.map(([a, b]) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]),
    );
    await p.waitForTimeout(12);
  }
  if (paths[1]) await T('touchEnd', [paths[0][1]]);
  await T('touchEnd', []);
  await settle(200);
};
const cam = () => q(() => ({ d: cub.V.cam.position.distanceTo(cub.V.orbit.target), x: cub.V.cam.position.x })),
  at = () =>
    q(() => {
      const V = cub.V,
        n = cub.S.doc.nodes[0],
        v = V.cam.position.clone().set(n.pos[0] - 3, n.pos[1] - 5, n.pos[2] + 7),
        s = V.screen(v),
        r = V.el.getBoundingClientRect();
      return [s.x + r.left, s.y + r.top];
    }),
  pos = () => q(() => cub.S.doc.nodes[0].pos.join());
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 90000 });
await q(() => cub.Files.fresh());
await settle(600);
await p.locator('[data-t=paw]').tap();
await settle(400);
ok('tap the shelf adds a part', await q(() => cub.S.doc.nodes.length === 1));
await q(() => cub.S.select([]));
await settle(300);
let a = await at(),
  c0 = await cam(),
  p0 = await pos();
await stroke([a, [a[0] + 70, a[1] + 10]]);
ok('one finger on an unselected part looks around', (await pos()) === p0 && (await cam()).x !== c0.x);
a = await at();
await p.touchscreen.tap(...a);
await settle(400);
ok('tap selects', await q(() => cub.S.sel.length === 1));
a = await at();
const panel = await p.locator('#panel').boundingBox();
ok('the panel stays clear of the part', a[1] < panel.y - 10, `part ${a[1] | 0}, panel ${panel.y | 0}`);
await stroke([a, [a[0] + 50, a[1] - 10]]);
ok('one finger drags the selected part', (await pos()) !== p0, await pos());
p0 = await pos();
c0 = await cam();
a = await at();
await stroke(
  [a, [a[0] - 40, a[1]]],
  [
    [a[0] + 40, a[1]],
    [a[0] + 120, a[1]],
  ],
);
ok('two fingers never move a part', (await pos()) === p0);
await q(() => cub.S.select([]));
await settle(200);
c0 = await cam();
a = await at();
await stroke(
  [
    [a[0] - 20, a[1]],
    [a[0] - 100, a[1]],
  ],
  [
    [a[0] + 20, a[1]],
    [a[0] + 100, a[1]],
  ],
);
ok('pinch zooms in', (await cam()).d < c0.d * 0.8, `${c0.d | 0} to ${(await cam()).d | 0}`);
ok('pinch selects nothing', (await q(() => cub.S.sel.length === 0)) && (await pos()) === p0);
await q(() => {
  cub.S.set({ ...cub.S.doc, nodes: [] });
});
await p.locator('#bar [data-a=sketch]').tap();
await p.waitForTimeout(600);
await p.locator('[data-a="sk:rect"]').tap();
await p.touchscreen.tap(150, 300);
await p.waitForTimeout(80);
c0 = await cam();
await stroke(
  [
    [120, 350],
    [60, 350],
  ],
  [
    [200, 350],
    [290, 350],
  ],
);
ok(
  'pinch zooms while sketching, and draws nothing',
  (await cam()).d < c0.d * 0.85 && (await q(() => cub.Sk.ents.length === 0)),
);
await p.touchscreen.tap(260, 420);
await settle(200);
ok('two taps make a rectangle', await q(() => cub.Sk.ents.length === 4));
await p.locator('[data-a="sk:ok"]').tap();
await settle(500);
ok('extrude by touch', await q(() => cub.S.op?.kind === 'height'));
await p.locator('.pill [data-m=ok]').tap();
await settle(300);
await p.locator('#pal button').tap();
ok('boop works with a finger', (await p.locator('.heart').count()) > 0);
const small = await q(
  () =>
    [...document.querySelectorAll('input[type=text]')].filter(
      i => i.offsetParent && parseFloat(getComputedStyle(i).fontSize) < 16,
    ).length,
);
ok('no text box small enough to make iPhones zoom', small === 0, small);
ok(
  'the page itself never zoomed',
  await q(() => Math.abs(visualViewport.scale - 1) < 0.01),
  await q(() => visualViewport.scale),
);
ok('nothing spills sideways', await q(() => document.documentElement.scrollWidth <= innerWidth));
await p.screenshot({ path: 'test/out/phone.png' });
console.log(h.errs.join('\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
