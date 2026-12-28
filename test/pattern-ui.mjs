// Sewing patterns in the app: make a body form from measurements, open a sleeve's pattern, add a seam, leave a piece
// out, see the torso as pairs, and save the pattern as SVG.
import { open } from './browser.mjs';
import { readFileSync } from 'fs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const M = {
  chest: 960,
  waist: 820,
  hips: 1000,
  neck: 380,
  shoulders: 440,
  armhole: 440,
  upperArm: 300,
  elbow: 260,
  wrist: 170,
  shoulderToElbow: 340,
  armLength: 600,
  thigh: 560,
  knee: 380,
  calf: 360,
  ankle: 240,
  crotchHeight: 800,
  hipHeight: 900,
  waistHeight: 1050,
  chestHeight: 1250,
  shoulderHeight: 1420,
  neckHeight: 1470,
  kneeHeight: 480,
  ankleHeight: 80,
  head: 570,
  headHeight: 230,
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await p.evaluate(() => localStorage.removeItem('kk.body'));
await settle(400);
await p.locator('#shelf [data-mk=body]').click();
await p.waitForSelector('dialog.bodyform');
ok(
  'the shelf opens the Body form window, with empty boxes to fill',
  (await p.locator('dialog.bodyform input[data-m]').count()) === 25 &&
    (await p.locator('dialog.bodyform input[data-m=chest]').inputValue()) === '',
);
await p.locator('dialog.bodyform [data-k=make]').click();
ok(
  'it asks for every measurement before making anything',
  /Chest needs a measurement/.test(await p.locator('dialog.bodyform .bad').textContent()),
);
for (const [k, v] of Object.entries(M)) await p.locator(`dialog.bodyform input[data-m=${k}]`).fill(String(v));
await p.locator('dialog.bodyform [data-k=make]').click();
await p.waitForFunction(() => cub.S.doc.nodes.length === 6 && !cub.S.busy, null, { timeout: 120000 });
await settle(1500);
const nodes = await p.evaluate(() =>
  cub.S.doc.nodes.map(n => ({
    id: n.id,
    name: n.name,
    piece: n.params.piece,
    v: cub.S.built.get(n.id)?.volume,
    f: cub.S.built.get(n.id)?.fatal,
    max: cub.S.built.get(n.id)?.max,
    min: cub.S.built.get(n.id)?.min,
    pos: n.pos,
  })),
);
ok(
  'six pieces: torso, two arms, two legs and a head, all solid',
  nodes.length === 6 && nodes.every(n => n.v > 0 && !n.f),
  nodes.map(n => n.piece).join(','),
);
const torso = nodes.find(n => n.piece === 'torso');
ok(
  'standing where they belong: the torso from the crotch to the neck',
  Math.abs(torso.pos[2] - 800) < 0.5 && Math.abs(torso.max[2] - torso.min[2] - 670) < 0.5,
  `z ${torso.pos[2]}, ${(torso.max[2] - torso.min[2]).toFixed(1)} tall`,
);
await h.shot('pat1');

// the left arm's pattern
const arm = nodes.find(n => n.piece === 'armL');
await p.evaluate(id => cub.S.select([id]), arm.id);
await settle(300);
await p.locator('#ctx [data-a=pattern]').click();
await p.waitForSelector('dialog.pattern .pview svg', { timeout: 120000 });
const said = () => p.locator('dialog.pattern .pres').textContent();
ok(
  'Pattern on the arm: one sleeve piece, with the fabric it needs',
  /^1 piece/.test(await said()) && / m of 150 cm wide fabric/.test(await said()),
  (await said()).slice(0, 80),
);
ok(
  'and its seam is drawn on the part',
  await p.evaluate(() => cub.V.overlay.children.some(g => g.children.length > 0)),
);
await h.shot('pat2');
// a ring seam at the elbow (260 mm up from the wrist end): two pieces
await p.locator('dialog.pattern [data-ring]').fill('260');
await p.locator('dialog.pattern [data-add=ring]').click();
await p
  .waitForFunction(() => /^2 pieces/.test(document.querySelector('dialog.pattern .pres')?.textContent || ''), null, {
    timeout: 120000,
  })
  .catch(() => {});
ok('a ring seam round the elbow splits the sleeve in two', /^2 pieces/.test(await said()), (await said()).slice(0, 40));
// leave the lower piece out by clicking it
await p.locator('dialog.pattern .pview [data-pc]').first().click();
await p
  .waitForFunction(() => /^1 piece/.test(document.querySelector('dialog.pattern .pres')?.textContent || ''), null, {
    timeout: 120000,
  })
  .catch(() => {});
ok(
  'clicking a piece leaves it out',
  /^1 piece/.test(await said()) && (await p.locator('dialog.pattern [data-l=skip] li').count()) === 1,
);
const kept = await p.evaluate(id => cub.S.doc.nodes.find(n => n.id === id).pattern, arm.id);
ok(
  'the seams are kept with the part',
  kept.plan.planes.length === 1 && kept.plan.skip.length === 1 && kept.plan.lines.length === 1,
);
const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('dialog.pattern [data-k=svg]').click()]);
const svg = readFileSync(await dl.path(), 'utf8');
ok(
  'Save SVG gives a full-size pattern in millimetres',
  /width="[\d.]+mm"/.test(svg) && svg.includes('100 mm'),
  dl.suggestedFilename(),
);
await p.keyboard.press('Escape');
await settle(300);
ok(
  'closing the window takes the seam lines off the part',
  await p.evaluate(() => !cub.V.overlay.children.some(g => g.children.length > 0)),
);

// the torso: front and back pairs
await p.evaluate(id => cub.S.select([id]), torso.id);
await settle(300);
await p.locator('#ctx [data-a=pattern]').click();
await p.waitForSelector('dialog.pattern .pview svg', { timeout: 120000 });
ok(
  'the torso is two pieces, each cut twice (front and back)',
  /^2 pieces \(4 to cut\)/.test(await said()),
  (await said()).slice(0, 60),
);
await h.shot('pat3');
await p.keyboard.press('Escape');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
