// Photos to 3D in the app: open Scan, save the mat to print, choose 32 photos of a sphere on the mat (made by
// test/photo.ts), make the part, and check it arrives in the design at its true size, and saves as STL. Then the
// same without the mat: 48 handheld photos of a patterned cylinder (made by test/freehand.ts) and its height.
import { open } from './browser.mjs';
import { readFileSync, readdirSync, statSync } from 'fs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const photos = readdirSync('test/out/photos')
  .filter(f => /^sphere-\d+\.png$/.test(f))
  .map(f => ({ name: f, mimeType: 'image/png', buffer: readFileSync('test/out/photos/' + f) }));
ok('the test photos are there (made by the photo test)', photos.length === 32, String(photos.length));

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await p.locator('#bar [data-a=scan]').click();
await p.waitForSelector('dialog.scan');
ok('Scan opens Photos to 3D', await p.locator('dialog.scan').isVisible());

// the mat, to print
const dl = p.waitForEvent('download');
await p.locator('dialog.scan [data-k=print]').click();
const mat = await dl,
  svg = readFileSync(await mat.path(), 'utf8');
ok(
  'the mat saves as an A4 SVG to print at true size',
  /width="210mm"/.test(svg) && (svg.match(/fill="#000"/g) || []).length === 20,
  mat.suggestedFilename(),
);

ok('Make is off until there are photos', await p.locator('dialog [data-k=go]').isDisabled());
await p.locator('dialog.scan input[type=file]').setInputFiles(photos);
await p.waitForTimeout(300);
ok('the photos are taken in', (await p.locator('dialog.scan .count').textContent()) === '32 photos');
await p.locator('dialog.scan select[data-k=detail]').selectOption('draft');
await p.locator('dialog [data-k=go]').click();
await p.waitForSelector('dialog.scan .prog:not([hidden])');
ok('it shows its progress', await p.locator('dialog.scan .bar').isVisible());
await p.waitForSelector('dialog.scan .result:not([hidden])', { timeout: 240000 });
const said = await p.locator('dialog.scan .result').textContent();
ok(
  'it reports a closed part, all photos placed',
  /closed and ready to print/.test(said) && /32 of 32 photos placed/.test(said),
  said.slice(0, 160),
);
await settle(1500);
const part = await p.evaluate(() => {
  const n = cub.S.doc.nodes.at(-1),
    b = cub.S.built.get(n.id);
  return { type: n.type, name: n.name, v: b?.volume, size: b && [0, 1, 2].map(i => b.max[i] - b.min[i]) };
});
const want = (4 / 3) * Math.PI * 27000;
ok('the scan is in the design as a part', part.type === 'mesh' && /Photo scan/.test(part.name), JSON.stringify(part));
ok(
  'at its true size: 60 mm across, to within 1 mm',
  part.size?.every(v => Math.abs(v - 60) < 1),
  JSON.stringify(part.size),
);
ok(
  'and its true volume, to within 2%',
  Math.abs(part.v / want - 1) < 0.02,
  `${part.v?.toFixed(0)} vs ${want.toFixed(0)}`,
);
await h.shot('scan1');

const dl2 = p.waitForEvent('download');
await p.locator('dialog.scan [data-k=stl]').click();
const f = await dl2;
ok(
  'Save STL gives the file',
  f.suggestedFilename().endsWith('.stl') && statSync(await f.path()).size > 10000,
  f.suggestedFilename(),
);

// ---------- without the mat ----------
const free = readdirSync('test/out/free')
  .filter(f => /^cyl-\d+\.png$/.test(f))
  .sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4)))
  .map(f => ({ name: f, mimeType: 'image/png', buffer: readFileSync('test/out/free/' + f) }));
ok('the freehand test photos are there (made by the freehand test)', free.length === 48, String(free.length));
await p.keyboard.press('Escape');
await settle(300);
await p.locator('#bar [data-a=scan]').click();
await p.waitForSelector('dialog.scan');
await p.locator('dialog.scan [data-w=free]').click();
ok(
  'Without the mat asks for the height instead of the mat',
  (await p.locator('dialog.scan .freerow').isVisible()) &&
    !(await p.locator('dialog.scan .matrow').isVisible()) &&
    (await p.locator('dialog.scan [data-w=free]').getAttribute('aria-checked')) === 'true',
);
ok(
  'and says the object needs markings of its own',
  /markings/.test(await p.locator('dialog.scan .lead:not([hidden])').textContent()),
);
await p.locator('dialog.scan input[type=file]').setInputFiles(free);
await p.waitForTimeout(500);
await p.locator('dialog [data-k=go]').click();
await settle(300);
ok('it wants the height before it starts', await p.locator('dialog.scan .prog').isHidden());
await p.locator('dialog.scan [data-k=height]').fill('55');
await p.locator('dialog.scan select[data-k=detail]').selectOption('draft');
await p.locator('dialog [data-k=go]').click();
await p.waitForSelector('dialog.scan .result:not([hidden])', { timeout: 600000 });
const said2 = await p.locator('dialog.scan .result').textContent(),
  placed = +(said2.match(/(\d+) of 48 photos placed/) || [])[1];
ok(
  'it places the photos and makes a closed part',
  placed >= 46 && /closed and ready to print/.test(said2),
  said2.slice(0, 160),
);
await settle(1500);
const part2 = await p.evaluate(() => {
  const n = cub.S.doc.nodes.at(-1),
    b = cub.S.built.get(n.id);
  return { name: n.name, v: b?.volume, size: b && [0, 1, 2].map(i => b.max[i] - b.min[i]) };
});
ok('the freehand scan is in the design', /freehand/.test(part2.name), part2.name);
ok(
  'at the height given and its true width, to within 2 mm',
  Math.abs(part2.size?.[2] - 55) < 2 && Math.abs(part2.size?.[0] - 44) < 2 && Math.abs(part2.size?.[1] - 44) < 2,
  JSON.stringify(part2.size?.map(v => +v.toFixed(1))),
);
await h.shot('scan2');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
