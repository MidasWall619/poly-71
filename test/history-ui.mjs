// Drives the history strip: features listed in order, rolling back by menu and by dragging the marker, editing while
// rolled back, rolling forward with later features replayed, switching off, editing a change's size, moving and
// deleting features, and undo.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 0.5) => Math.abs(a - b) <= t;
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(300);
};
const state = () =>
  p.evaluate(() => ({
    n: cub.S.doc.nodes.map(n => ({
      id: n.id,
      t: n.type,
      w: n.params.w,
      steps: n.steps.length,
      v: cub.S.built.get(n.id)?.volume,
    })),
    rolled: !!cub.S.doc.rolled,
  }));
const total = s => s.n.reduce((a, x) => a + (x.v || 0), 0);
const chips = () => p.locator('#history .hf');
const menuOn = async (i, item) => {
  await chips().nth(i).click({ button: 'right' });
  await p.locator('.menu button', { hasText: item }).first().click();
  await settle(500);
};

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
ok('an empty design shows no history', await p.locator('#history').isHidden());
await cmd('box 20 20 10');
await cmd('grid 3 1 30 30');
await p.keyboard.press('Escape');
await cmd('cylinder 10 10');
await settle(600);
let s = await state();
ok('three features are listed', (await chips().count()) === 3, String(await chips().count()));
ok('the grid makes three boxes', near(s.n[0].v, 12000), String(s.n[0].v));
await h.shot('h1');

// roll back to just after the box
await menuOn(0, 'Roll back to here');
s = await state();
ok(
  'rolled back: only the box, without its grid',
  s.rolled && s.n.length === 1 && s.n[0].steps === 0 && near(s.n[0].v, 4000),
  JSON.stringify(s),
);
ok('later features are greyed', (await p.locator('#history .hf.later').count()) === 2);
ok('the strip says it is rolled back', (await p.locator('#history .hsay').count()) === 1);
// change the box while rolled back
await chips().nth(0).click();
await cmd('size 30 20 10');
await settle(500);
s = await state();
ok('the box can be changed while rolled back', near(s.n[0].v, 6000), String(s.n[0].v));
await h.shot('h2');
// roll to the end: the grid and cylinder come back, on the wider box
await p.locator('#history [data-h=end]').click();
await settle(800);
s = await state();
ok('rolled to the end', !s.rolled && s.n.length === 2);
ok('the later grid is replayed on the wider box', near(s.n[0].v, 18000), String(s.n[0].v));

// drag the marker to the start of the timeline: nothing left
const mark = await p.locator('#history .mark').boundingBox(),
  first = await chips().nth(0).boundingBox();
await p.mouse.move(mark.x + 3, mark.y + 10);
await p.mouse.down();
await p.mouse.move(first.x - 4, mark.y + 10, { steps: 6 });
await p.mouse.up();
await settle(500);
s = await state();
ok('dragging the marker to the start rolls back everything', s.rolled && s.n.length === 0);
await p.locator('#history [data-h=end]').click();
await settle(800);

// switch the grid off and on
await menuOn(1, 'Switch off');
s = await state();
ok('a switched-off grid is skipped', near(s.n[0].v, 6000), String(s.n[0].v));
ok('it is shown as off', (await p.locator('#history .hf.off').count()) === 1);
await menuOn(1, 'Switch on');
s = await state();
ok('switched back on', near(s.n[0].v, 18000));

// a hollow on the cylinder, then edit its wall from the history
await p.evaluate(() => cub.S.select([cub.S.doc.nodes[1].id]));
await cmd('hollow 2');
await settle(600);
const before = (await state()).n[1].v;
await chips().nth(3).dblclick();
const box = p.locator('.menu form.hedit input');
ok('double-clicking a change asks for its size', (await box.count()) === 1);
await box.fill('3');
await box.press('Enter');
await settle(600);
const after = (await state()).n[1].v;
ok('editing the wall in the history changes the part', after > before + 10, `${before} -> ${after}`);

// a part can't move after its own change; the grid can move after the cylinder; delete the hollow; undo
await menuOn(0, 'Move later');
ok('a part cannot move after its own change', /after the part/.test(await p.locator('#toast').textContent()));
await menuOn(1, 'Move later');
let names = await chips().evaluateAll(l => l.map(b => b.getAttribute('aria-label')));
ok(
  'moving a feature later changes its place',
  names[1] === 'Cylinder' && names[2].startsWith('Grid'),
  names.join(' | '),
);
ok('moving it changes nothing about the parts', near((await state()).n[0].v, 18000));
await menuOn(3, 'Delete');
s = await state();
ok('deleting a change removes it', s.n[1].steps === 0 && (await chips().count()) === 3, JSON.stringify(s));
await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
await settle(500);
ok('undo brings it back', (await state()).n[1].steps === 1 && (await chips().count()) === 4);
await h.shot('h3');

// the history saves with the design
const saved = await p.evaluate(() => JSON.stringify(cub.S.doc));
ok(
  'every feature is numbered in the saved design',
  JSON.parse(saved).nodes.every(n => n.seq > 0 && n.steps.every(x => x.seq > 0)),
);
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
