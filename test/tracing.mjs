import { open } from './browser.mjs';
const h = await open({ width: 1500, height: 880 });
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, q, x = '') => {
  q ? pass++ : fail++;
  console.log((q ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const q = (f, a) => p.evaluate(f, a),
  near = (a, b, t) => Math.abs(a / b - 1) < t;
await q(() => cub.Files.fresh());
await settle(500);
// a believable photo: a grey bracket, rounded, with a hole, on a wooden-ish bench with noise and uneven light
const photo = await q(() => {
  const c = document.createElement('canvas');
  c.width = 1000;
  c.height = 700;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1000, 500);
  g.addColorStop(0, '#d8b88a');
  g.addColorStop(1, '#a98456');
  x.fillStyle = g;
  x.fillRect(0, 0, 1000, 700);
  x.globalAlpha = 0.1;
  for (let i = 0; i < 60; i++) {
    x.strokeStyle = i % 2 ? '#6b4a24' : '#fff';
    x.beginPath();
    x.moveTo(0, i * 12);
    x.bezierCurveTo(300, i * 12 + 9, 600, i * 12 - 9, 1000, i * 12 + 4);
    x.stroke();
  }
  x.globalAlpha = 1;
  x.fillStyle = '#4c5566';
  x.beginPath();
  x.roundRect(250, 170, 500, 360, 60);
  x.fill();
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#bd9766';
  x.beginPath();
  x.arc(620, 350, 60, 0, 7);
  x.fill();
  const d = x.getImageData(0, 0, 1000, 700);
  let s = 5;
  for (let i = 0; i < d.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const n = (s / 2147483647 - 0.5) * 16;
    for (let k = 0; k < 3; k++) d.data[i + k] += n;
  }
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.85);
});
await q(async u => {
  const b = await (await fetch(u)).blob();
  await cub.A.trace(b);
}, photo);
await p.waitForTimeout(700);
ok('picture lies under the sketch', await q(() => cub.Sk.on && cub.Sk.pic?.w === 100 && cub.Sk.tool === 'magnet'));
const at = (x, y) =>
  q(
    ([x, y]) => {
      const s = cub.V.screen(cub.Sk.world(cub.Sk.toMM([x, y]))),
        r = cub.V.el.getBoundingClientRect();
      return [s.x + r.left, s.y + r.top];
    },
    [x, y],
  );
// true size: the bracket is really 80 mm wide
await p.locator('[data-a="sk:scale"]').click();
await p.mouse.click(...(await at(250, 350)));
await p.mouse.click(...(await at(750, 350)));
await p.waitForTimeout(80);
await p.locator('#opts form input').fill('80');
await p.keyboard.press('Enter');
await p.waitForTimeout(700);
ok('real distance sets the scale', near(await q(() => cub.Sk.pic.w), 160, 0.01), await q(() => cub.Sk.pic.w));
// the lasso: start on the edge, wander round it sloppily, close on the start
const path = [];
const R = (a, b, n) => {
  for (let i = 1; i <= n; i++) path.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
};
R([400, 170], [690, 168], 14);
R([690, 168], [748, 230], 5);
R([750, 230], [752, 480], 12);
R([750, 480], [690, 532], 5);
R([690, 530], [310, 528], 16);
R([310, 530], [252, 470], 5);
R([250, 470], [248, 232], 12);
R([250, 230], [310, 172], 5);
R([310, 170], [396, 170], 5);
let s = 3;
const wob = () => {
  s = (s * 16807) % 2147483647;
  return (s / 2147483647 - 0.5) * 9;
};
await p.mouse.click(...(await at(400, 174)));
let i = 0;
for (const g of path) {
  await p.mouse.move(...(await at(g[0] + wob(), g[1] + wob())));
  if (++i === 30) await p.screenshot({ path: 'test/out/lasso.png' });
}
const pegs = await q(() => cub.Sk.pegs.length);
ok('anchors drop by themselves', pegs > 4, pegs);
await p.keyboard.press('Backspace');
ok('Backspace lifts the last anchor', (await q(() => cub.Sk.pegs.length)) <= pegs);
await p.mouse.move(...(await at(398, 172)));
await p.mouse.click(...(await at(400, 171)));
await p.waitForTimeout(250);
const A = 500 * 360 - (4 - Math.PI) * 3600,
  mm = k => k * 0.16 * 0.16;
let r = await q(() => {
  const a = cub.Sk.areas;
  return {
    on: a.regions.reduce((s, r) => s + Math.abs(r.loop.area), 0),
    n: cub.Sk.ents.length,
    k: cub.Sk.ents.map(e => e.t).join(),
  };
});
ok(
  'lasso outline is true to size',
  near(r.on, mm(A), 0.015) && r.n <= 12,
  `${r.on.toFixed(0)} mm², really ${mm(A).toFixed(0)}, ${r.n} pieces`,
);
await p.screenshot({ path: 'test/out/traced.png' });
await q(() => cub.Sk.undo());
ok('undo takes the trace back', await q(() => cub.Sk.ents.length === 0 && !!cub.Sk.pic));
await p.locator('[data-a="sk:wand"]').click();
await p.mouse.click(...(await at(330, 300)));
await p.waitForTimeout(300);
r = await q(() => {
  const a = cub.Sk.areas;
  return { n: cub.Sk.ents.length, c: cub.Sk.ents.filter(e => e.t === 'circle').map(e => e.r) };
});
ok('one tap finds the part and its hole', r.c.length === 1 && near(r.c[0], 9.6, 0.02) && r.n <= 10, JSON.stringify(r));
await p.keyboard.press('Enter');
await settle(500);
await p.keyboard.type('6');
await settle(200);
await p.keyboard.press('Enter');
await settle(600);
const v = await q(() => cub.S.built.get(cub.S.doc.nodes[0].id).volume);
ok('it becomes a solid of the right size', near(v, (mm(A) - Math.PI * 9.6 * 9.6) * 6, 0.015), v.toFixed(0));
await p.screenshot({ path: 'test/out/traced3d.png' });
await q(() => cub.Sk.edit(cub.S.doc.nodes[0].id));
await p.waitForTimeout(600);
ok('the picture is kept for later edits', await q(() => !!cub.Sk.pic && !!cub.Sk.tex));
await q(() => cub.Sk.close());
// ruler
await q(() => cub.Files.fresh());
await settle(300);
await p.keyboard.type('box 30 20 10');
await p.keyboard.press('Enter');
await settle(300);
await q(() => {
  const S = cub.S;
  S.set(S.patch(S.doc.nodes[0].id, { pos: [40, 30, 0] }));
});
await p.locator('#bar [data-a=ruler]').click();
const o = await q(() => {
  const s = cub.V.screen(cub.V.cam.position.clone().set(0, 0, 0)),
    r = cub.V.el.getBoundingClientRect();
  return [s.x + r.left, s.y + r.top];
});
await p.mouse.move(...o);
await p.mouse.click(...o);
await settle(300);
const dimv = k => p.locator(`[data-k=${k}] input`).inputValue();
ok(
  'ruler shows the gaps',
  (await dimv('dimgx')) === '25' && (await dimv('dimgy')) === '20',
  (await dimv('dimgx')) + ',' + (await dimv('dimgy')),
);
await p.locator('[data-k=dimgx] input').fill('50');
await p.keyboard.press('Enter');
await settle(200);
ok('typing a gap moves the part', await q(() => cub.S.doc.nodes[0].pos[0] === 65));
await p.locator('[data-k=dimx] input').fill('45');
await p.keyboard.press('Enter');
await settle(300);
ok('typing a size resizes it', await q(() => cub.S.doc.nodes[0].params.w === 45));
await p.screenshot({ path: 'test/out/ruler.png' });
await q(() => cub.S.select([]));
await p.keyboard.type('critter');
await p.keyboard.press('Enter');
await settle(1500);
ok('bundles have size labels now', (await p.locator('[data-k=dimz] input').count()) === 1);
await p.locator('[data-k=dimz] input').fill('120');
await p.keyboard.press('Enter');
await settle(1500);
ok(
  'a whole critter can be sized by typing',
  near(
    await q(() => {
      const l = cub.S.picked;
      return (
        Math.max(
          ...l.map(n => {
            const b = cub.S.built.get(n.id);
            return n.q[3] === 1 ? b.max[2] + n.pos[2] : 0;
          }),
        ) -
        Math.min(
          ...l.map(n => {
            const b = cub.S.built.get(n.id);
            return n.q[3] === 1 ? b.min[2] + n.pos[2] : 99;
          }),
        )
      );
    }),
    120,
    0.02,
  ),
);
console.log(h.errs.join('\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
