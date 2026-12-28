// Embroidery in the app: pick a sketch with a ring and a lines sketch, open Embroider, change a stitch type and a
// colour, see the size and hoop check, save a DST and a PES, and open the Game Boy machine window.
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
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(400);
await p.evaluate(() => {
  const d = cub.S.doc;
  cub.S.set({
    ...d,
    nodes: [
      ...d.nodes,
      {
        id: 'ring',
        type: 'sketch',
        name: 'Patch',
        // a ring 40 mm across with a 16 mm hole
        params: {
          entities: [
            { t: 'circle', c: [0, 0], r: 20 },
            { t: 'circle', c: [0, 0], r: 8 },
          ],
          h: 2,
          op: 'extrude',
          taper: 1,
          twist: 0,
          angle: 360,
        },
        pos: [0, 0, 0],
        q: [0, 0, 0, 1],
        color: '#e06a8c',
        hole: false,
        steps: [],
      },
      {
        id: 'line',
        type: 'sketch',
        name: 'Underline',
        params: {
          entities: [{ t: 'line', a: [-20, -26], b: [20, -26] }],
          h: 2,
          op: 'lines',
          taper: 1,
          twist: 0,
          angle: 360,
        },
        pos: [0, 0, 0],
        q: [0, 0, 0, 1],
        color: '#2a7fd4',
        hole: false,
        steps: [],
      },
    ],
  });
  cub.S.select(['ring', 'line']);
});
await settle(600);
ok('two sketches picked offer Embroider', await p.locator('#ctx [data-a=embroider]').isVisible());
await p.locator('#ctx [data-a=embroider]').click();
await p.waitForSelector('dialog.embroidery .eview svg');
const items = await p.locator('dialog.embroidery .eit').count();
ok('the ring is one area to fill and the line a line to stitch', items === 2, String(items));
const kinds = await p.locator('dialog.embroidery .eit [data-f=kind]').evaluateAll(s => s.map(x => x.value));
ok('the area is filled and the line run', kinds[0] === 'fill' && kinds[1] === 'run', kinds.join());
const stats = async () => p.locator('dialog.embroidery .stats').innerText();
ok(
  'it gives the size and stitch count',
  /40\.\d × 4\d\.\d mm, [\d,]+ stitches, 2 threads/.test(await stats()),
  await stats(),
);
await h.shot('emb1');

// the ring as a satin border instead; the line triple
await p.locator('dialog.embroidery .eit').nth(0).locator('[data-f=kind]').selectOption('satin');
await p.waitForTimeout(200);
const satinStats = await stats();
ok(
  'a satin border has far fewer stitches than the fill',
  +satinStats.match(/([\d,]+) stitches/)[1].replace(/,/g, '') < 2500,
  satinStats,
);
await p.locator('dialog.embroidery .eit').nth(0).locator('[data-f=kind]').selectOption('fill');
await p.locator('dialog.embroidery .eit').nth(1).locator('[data-f=triple]').check();
await p.waitForTimeout(200);

// too big for the hoop
await p.locator('dialog.embroidery [data-k=scale]').fill('300');
await p.waitForTimeout(300);
ok(
  'three times the size is too big for a 100 mm hoop, and it says so',
  /bigger than the 100 × 100 mm/.test(await p.locator('dialog.embroidery .bad').innerText()),
);
await p.locator('dialog.embroidery [data-k=hoop]').selectOption('4');
await p.waitForTimeout(300);
ok('a 200 × 300 mm hoop takes it', await p.locator('dialog.embroidery .bad').isHidden());
await p.locator('dialog.embroidery [data-k=scale]').fill('100');
await p.locator('dialog.embroidery [data-k=hoop]').selectOption('0');
await p.waitForTimeout(300);

// save DST and PES
const save = async ext => {
  const i = await p
    .locator('dialog.embroidery [data-k=fmt] option')
    .evaluateAll((o, e) => o.findIndex(x => x.textContent.includes('.' + e)), ext);
  await p.locator('dialog.embroidery [data-k=fmt]').selectOption(String(i));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('dialog.embroidery [data-k=save]').click()]);
  return { name: dl.suggestedFilename(), data: readFileSync(await dl.path()) };
};
const dst = await save('dst');
ok(
  'Save gives a DST file',
  dst.name.endsWith('.dst') && dst.data.slice(0, 3).toString() === 'LA:' && dst.data.length > 512,
  `${dst.name}, ${dst.data.length} bytes`,
);
const pes = await save('pes');
ok(
  'and a PES file',
  pes.name.endsWith('.pes') && pes.data.slice(0, 8).toString() === '#PES0001',
  `${pes.data.length} bytes`,
);

// the Game Boy machine window, without a bridge
await p.locator('dialog.embroidery [data-k=gb]').click();
await p.waitForSelector('dialog.gbdlg');
ok(
  'the Game Boy window opens and asks for calibration first',
  /calibration square/.test(await p.locator('dialog.gbdlg .sess').innerText()),
);
await p.locator('dialog.gbdlg [data-k=side]').fill('20');
await p.waitForTimeout(200);
ok(
  'with a step of 0.2 mm it plans one session per thread',
  /2 threads, [\d,]+ stitches/.test(await p.locator('dialog.gbdlg .sess').innerText()),
  await p.locator('dialog.gbdlg .sess').innerText(),
);
ok('sending waits for a connected bridge', await p.locator('dialog.gbdlg [data-k=send]').isDisabled());
const [fw] = await Promise.all([p.waitForEvent('download'), p.locator('dialog.gbdlg [data-k=fw]').click()]);
const ino = readFileSync(await fw.path(), 'utf8');
ok(
  'the bridge firmware can be saved from here',
  fw.suggestedFilename() === 'gb-embroidery-bridge.ino' && /void loop\(\)/.test(ino) && /KKGB 1/.test(ino),
);
await h.shot('emb2');
await p.keyboard.press('Escape');

// lettering: satin words in Sans, then filled words in Round
const before = +(await stats()).match(/([\d,]+) stitches/)[1].replace(/,/g, '');
await p.locator('dialog.embroidery [data-k=addtext]').click();
await p.locator('dialog.embroidery [data-l=text]').fill('Wild');
await p.locator('dialog.embroidery [data-l=height]').fill('8');
await p.locator('dialog.embroidery [data-l=add]').click();
await p.waitForTimeout(400);
ok(
  'words in satin are added to the list',
  (await p.locator('dialog.embroidery .eit').count()) === 3 &&
    /"Wild" \(Sans\)/.test(await p.locator('dialog.embroidery .eit').nth(2).innerText()),
);
ok(
  'as satin, and can be a line instead',
  (await p.locator('dialog.embroidery .eit').nth(2).locator('[data-f=kind] option').allInnerTexts()).join() ===
    'Satin,Running line',
);
const after = +(await stats()).match(/([\d,]+) stitches/)[1].replace(/,/g, '');
ok('and stitched under the patch', after > before, `${before} -> ${after}`);
await p.locator('dialog.embroidery [data-k=addtext]').click();
await p.locator('dialog.embroidery [data-l=text]').fill('OK');
await p.locator('dialog.embroidery [data-l=font]').selectOption('Round');
await p.locator('dialog.embroidery [data-l=height]').fill('5');
await p.locator('dialog.embroidery [data-l=add]').click();
await p.waitForTimeout(300);
ok(
  'filled letters too small are turned away with a reason',
  /at least 8 mm/.test(await p.locator('dialog.embroidery .eform .bad').innerText()),
);
await p.locator('dialog.embroidery [data-l=height]').fill('12');
await p.locator('dialog.embroidery [data-l=add]').click();
await p.waitForFunction(() => document.querySelectorAll('dialog.embroidery .eit').length === 4, null, {
  timeout: 15000,
});
ok(
  'filled letters in the Round font are added',
  /"OK" \(Round\)/.test(await p.locator('dialog.embroidery .eit').nth(3).innerText()),
);
ok('as a fill', (await p.locator('dialog.embroidery .eit').nth(3).locator('[data-f=kind]').inputValue()) === 'fill');
// move them up by 60 mm: the design grows to take them in
const hOf = async () => +(await stats()).match(/× ([\d.]+) mm/)[1];
const h0 = await hOf();
await p.locator('dialog.embroidery .eit').nth(3).locator('[data-f=dy]').fill('60');
await p.waitForTimeout(300);
ok('words can be moved', (await hOf()) > h0 + 30, `${h0} -> ${await hOf()}`);

// a picture: a red disc and a blue bar on white
const pic = await p.evaluate(async () => {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 150;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 300, 150);
  g.fillStyle = '#d03040';
  g.beginPath();
  g.arc(90, 75, 50, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2050c0';
  g.fillRect(170, 40, 100, 70);
  return c.toDataURL('image/png').split(',')[1];
});
const { writeFileSync } = await import('fs');
writeFileSync('test/out/emb-pic.png', Buffer.from(pic, 'base64'));
const [chooser] = await Promise.all([
  p.waitForEvent('filechooser'),
  p.locator('dialog.embroidery [data-k=addpic]').click(),
]);
await chooser.setFiles('test/out/emb-pic.png');
await p.waitForSelector('dialog.embroidery [data-p=add]');
await p.locator('dialog.embroidery [data-p=width]').fill('60');
await p.locator('dialog.embroidery [data-p=colors]').fill('3');
await p.locator('dialog.embroidery [data-p=add]').click();
await p.waitForFunction(() => document.querySelectorAll('dialog.embroidery .eit').length === 6, null, {
  timeout: 20000,
});
const labels = await p.locator('dialog.embroidery .eit b').allInnerTexts();
ok(
  'a picture becomes one entry per thread colour, the white background left out',
  labels.filter(l => /emb-pic\.png: colour/.test(l)).length === 2,
  labels.join(' | '),
);
const cols = await p.locator('dialog.embroidery .eit [data-f=color]').evaluateAll(x => x.slice(-2).map(i => i.value));
const close = (a, b) =>
  [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 4);
ok(
  "with the picture's own colours (to within the smoothing at their edges)",
  cols.some(c => close(c, '#d03040')) && cols.some(c => close(c, '#2050c0')),
  cols.join(),
);
await h.shot('emb3');
const dst2 = await save('dst');
ok('and it all saves to one file', dst2.data.length > dst.data.length * 2, `${dst2.data.length} bytes`);
await p.keyboard.press('Escape');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
