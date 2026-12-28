// Motion studies with a real mouse and keyboard: a lid on a hinge, opened from the joint's bar; keys typed at
// moments on the timeline, scrubbing between them, playing, looping, changing the length, deleting a key,
// saving a video, and the design itself left as it was.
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
/** The lid's turn about the hinge, degrees, from its rotation as shown. */
const lidTurn = () =>
  p.evaluate(() => {
    const q = cub.S.doc.nodes.find(n => n.id === 'lid').q;
    return (2 * Math.atan2(Math.hypot(q[0], q[1], q[2]), q[3]) * 180) / Math.PI;
  });
const val = () => p.locator('#motion input[data-m=val]').first();
const scrub = async t => {
  await p.locator('#motion input[data-m=scrub]').fill(String(t));
  await p.waitForTimeout(120);
};

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
// a base and a lid, hinged along the lid's back edge (a hinge about x at the top of the base's back)
await p.evaluate(() => {
  const box = (id, z, locked) => ({
    id,
    type: 'box',
    name: id === 'base' ? 'Base' : 'Lid',
    params: { w: 40, d: 30, h: 10 },
    pos: [0, 0, z],
    q: [0, 0, 0, 1],
    color: id === 'base' ? '#3d6fe0' : '#e0a030',
    hole: false,
    steps: [],
    ...(locked ? { locked } : {}),
  });
  const d = cub.S.doc;
  cub.S.set({
    ...d,
    nodes: [box('base', 0, true), box('lid', 10, false)],
    joints: [
      {
        id: 'hinge',
        name: 'Hinge',
        type: 'revolute',
        a: 'base',
        oa: { p: [0, 15, 10], z: [1, 0, 0] },
        b: 'lid',
        ob: { p: [0, 15, 0], z: [1, 0, 0] },
        v: [0],
        flip: true,
      },
    ],
  });
});
await settle(600);
ok('the lid starts shut', near(await lidTurn(), 0, 1e-6));

// pick the joint by its badge, then Motion study
await p.locator('.jbadge').first().click();
await p.waitForTimeout(150);
await p.locator('#ctx [data-a="jt:motion"]').click();
await p.waitForTimeout(200);
ok('Motion study opens its strip', await p.locator('#motion').isVisible());
ok(
  'a new study has the hinge, keyed shut at 0 s',
  (await p.locator('#motion .lane').count()) === 1 && (await val().inputValue()) === '0',
);

// at 2 s, open it to 90°
await scrub(2);
await val().fill('90');
await val().press('Enter');
await p.waitForTimeout(200);
let st = await p.evaluate(() => cub.S.doc.motions[0]);
ok(
  'typing a value keys it at that moment',
  JSON.stringify(st.tracks[0].keys) ===
    JSON.stringify([
      { t: 0, v: 0 },
      { t: 2, v: 90 },
    ]),
  JSON.stringify(st.tracks[0].keys),
);
ok('the lid shows open at 2 s', near(await lidTurn(), 90, 1e-3), String(await lidTurn()));
await scrub(1);
ok(
  'half way there, at 1 s, the lid is at 45°',
  near(await lidTurn(), 45, 1e-3) && (await val().inputValue()) === '45',
  String(await lidTurn()),
);
await h.shot('mo1');
ok('the design itself still has the lid shut', await p.evaluate(() => cub.S.committed.joints[0].v[0] === 0));

// play from 1 s to the end (4 s): the lid ends open
await p.locator('#motion [data-m=play]').click();
await p.waitForTimeout(1200);
const mid = await p.evaluate(() => +document.querySelector('#motion .time').textContent.split(' ')[0]);
ok('playing moves the time on', mid > 1.5 && mid < 4, String(mid));
await p.waitForFunction(() => document.querySelector('#motion [data-m=play]').textContent === 'Play', null, {
  timeout: 8000,
});
ok(
  'it stops at the end, with the lid open',
  near(await lidTurn(), 90, 1e-3) && (await p.locator('#motion .time').textContent()) === '4.00 s',
);

// loop on, length 4 → 1 s: keys keep their share of the time
await p.locator('#motion [data-m=loop]').click();
await p.waitForTimeout(100);
const len = p.locator('#motion input[data-m=len]');
await len.fill('1');
await len.press('Enter');
await p.waitForTimeout(200);
st = await p.evaluate(() => cub.S.doc.motions[0]);
ok('Loop is kept with the study', st.loop === true);
ok('a shorter study keeps its keys in proportion', st.len === 1 && st.tracks[0].keys[1].t === 0.5, JSON.stringify(st));

// delete the 90° key: click its diamond, Delete key
await p.locator('#motion .lane i').nth(1).click();
await p.waitForTimeout(100);
await p.locator('#motion [data-m=dropkey]').click();
await p.waitForTimeout(150);
st = await p.evaluate(() => cub.S.doc.motions[0]);
ok('Delete key removes the picked key', st.tracks[0].keys.length === 1);
await p.keyboard.press('Control+z');
await p.waitForTimeout(200);
ok('undo brings the key back', (await p.evaluate(() => cub.S.committed.motions[0].tracks[0].keys.length)) === 2);

// a video of the study, once through (loop is ignored while recording)
const dl = p.waitForEvent('download', { timeout: 15000 });
await p.locator('#motion [data-m=video]').click();
const file = await dl;
const path = await file.path();
const { statSync, readFileSync } = await import('fs');
const head = readFileSync(path).subarray(0, 4);
ok(
  'Video saves a WebM of the study',
  file.suggestedFilename().endsWith('.webm') && statSync(path).size > 1000 && head.toString('hex') === '1a45dfa3',
  `${file.suggestedFilename()} ${statSync(path).size}`,
);

// clicking a part goes back to editing: the study closes and the lid is where the design has it
await scrub(0.5);
ok('scrubbed open again', near(await lidTurn(), 90, 1e-3));
const at = await p.evaluate(() => {
  const r = cub.V.el.getBoundingClientRect(),
    s = cub.V.screen(cub.V.cam.position.clone().set(0, -15, 5));
  return [r.left + s.x, r.top + s.y];
});
await p.mouse.click(...at);
await p.waitForTimeout(200);
ok('editing closes the study', await p.locator('#motion').isHidden());
ok('and the lid is back shut, as the design has it', near(await lidTurn(), 0, 1e-6));
ok('the study is kept with the design', await p.evaluate(() => cub.S.doc.motions.length === 1));

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
