// Drives contact sets and the clash check: overlaps found exactly and shown in red, parts in a contact set stopping
// where they meet (moved by hand and driven by a joint), and contact switched off again.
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
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(300);
};
const nodes = () => p.evaluate(() => cub.S.doc.nodes.map(n => ({ id: n.id, pos: n.pos })));
const button = name => p.locator('#ctx button', { hasText: name }).first();
const pickBoth = () => p.evaluate(() => cub.S.select(cub.S.doc.nodes.map(n => n.id)));

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await cmd('box 20 20 10');
await p.keyboard.press('Escape');
await cmd('box 20 20 10');
await p.keyboard.press('Escape');
await settle(300);
const [A, B] = (await nodes()).map(n => n.id);
// A at the origin, B 50 mm along x
await p.evaluate(
  ([a, b]) =>
    cub.S.set({
      ...cub.S.doc,
      nodes: cub.S.doc.nodes.map(n => ({ ...n, pos: n.id === b ? [50, 0, 0] : n.id === a ? [0, 0, 0] : n.pos })),
    }),
  [A, B],
);
await settle(300);

// clash check: apart, then overlapping by 10 mm
await pickBoth();
await settle(100);
await button('Clash check').click();
await p.waitForFunction(
  () =>
    /overlap/i.test(document.querySelector('#toast').textContent) &&
    !/Checking/.test(document.querySelector('#toast').textContent),
  null,
  { timeout: 30000 },
);
ok('apart: no overlaps', /No overlaps/.test(await p.locator('#toast').textContent()));
await p.evaluate(id => cub.S.select([id]), B);
await cmd('move -40 0 0');
await pickBoth();
await settle(100);
await button('Clash check').click();
await p.waitForFunction(() => /in red/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
const t = await p.locator('#toast').textContent();
ok('overlapping by 10 mm: one overlap of exactly 2 cm³', /1 overlap/.test(t) && /2 cm³/.test(t), t);
await h.shot('c1');
await p.keyboard.press('Escape');
await settle(100);

// contact: put B back, then push it into A by command: it stops where the faces meet
await p.evaluate(id => cub.S.select([id]), B);
await cmd('move 40 0 0');
await pickBoth();
await settle(100);
await button('Contact').click();
await settle(200);
ok(
  'contact is on for both parts',
  await p.evaluate(() => cub.S.doc.contact?.on && cub.S.doc.contact.parts.length === 2),
);
await p.evaluate(id => cub.S.select([id]), B);
await cmd('move -40 0 0');
let b = (await nodes())[1];
ok('pushed into A, B stops where the faces meet', near(b.pos[0], 20, 0.05), JSON.stringify(b.pos));
// slide it the other way: free to go
await cmd('move 15 0 0');
b = (await nodes())[1];
ok('moving away is not held back', near(b.pos[0], 35, 0.05), JSON.stringify(b.pos));
await p.keyboard.press('Escape');

// a slider joint driven down into A stops on A's top
await p.evaluate(
  ([a, b]) => {
    const d = cub.S.doc;
    cub.S.set({
      ...d,
      joints: [
        {
          id: 'J',
          name: 'Joint 1',
          type: 'slider',
          a,
          oa: { p: [0, 0, 10], z: [0, 0, 1] },
          b,
          ob: { p: [0, 0, 0], z: [0, 0, -1] },
          v: [5],
        },
      ],
    });
  },
  [A, B],
);
await settle(300);
b = (await nodes())[1];
ok('the slider puts B 5 mm above A', near(b.pos[2], 15, 1e-6) && near(b.pos[0], 0, 1e-6), JSON.stringify(b.pos));
await p.locator('.jbadge').click();
const dist = p.locator('#opts input[aria-label="Distance"]');
await dist.fill('-5');
await dist.press('Enter');
await settle(300);
let v = await p.evaluate(() => cub.S.doc.joints[0].v[0]);
ok('driven down, the slider stops where B meets A', near(v, 0, 0.02), String(v));
await cmd('contact off');
await p.locator('.jbadge').click();
await dist.fill('-5');
await dist.press('Enter');
await settle(300);
v = await p.evaluate(() => cub.S.doc.joints[0].v[0]);
ok('with contact off it goes into A', near(v, -5), String(v));
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
