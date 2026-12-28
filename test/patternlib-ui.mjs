// The fursuit pattern library in the app: open it from the shelf, make handpaws from measurements and save them, see
// a mistake named, list makers' patterns, and resize an SVG pattern by two measurements.
import { open } from './browser.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => localStorage.removeItem('kk.parts'));
await settle(300);
await p.locator('#shelf [data-mk=patlib]').click();
await p.waitForSelector('dialog.patlib');
ok('the library opens from the shelf', true);
ok(
  'it offers handpaws, tail, ears, feetpaws and the bodysuit',
  (await p.locator('dialog.patlib .card').count()) === 5,
  String(await p.locator('dialog.patlib .card').count()),
);

// handpaws from measurements
await p.locator('dialog.patlib [data-p=handpaws]').click();
const fill = async (k, v) => p.locator(`dialog.patlib [data-f=${k}]`).fill(String(v));
ok('measurements start empty', (await p.locator('dialog.patlib [data-f=hand]').inputValue()) === '');
ok(
  'a missing measurement is named',
  /Hand length is missing/.test(await p.locator('dialog.patlib .bad').innerText()),
  await p.locator('dialog.patlib .bad').innerText(),
);
await fill('hand', 190);
await fill('finger', 80);
await fill('round', 210);
await fill('wrist', 165);
await p.waitForSelector('dialog.patlib .pview svg');
ok('the pattern draws as soon as the numbers are in', (await p.locator('dialog.patlib .pview svg path').count()) > 4);
const said = await p.locator('dialog.patlib .checks').innerText();
ok(
  'it says the pieces and that back and palm match',
  /2 pieces/.test(said) && /Back of paw against palm/.test(said),
  said,
);
await h.shot('plib1');
const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('dialog.patlib [data-k=svg]').click()]);
const svg = readFileSync(await dl.path(), 'utf8');
ok('Save SVG gives the pattern in millimetres', /width="[\d.]+mm"/.test(svg) && svg.includes('Back of paw'));
await fill('finger', 300);
ok(
  'a finger longer than the hand is refused',
  /shorter than the whole hand/.test(await p.locator('dialog.patlib .bad').innerText()),
);
await fill('finger', 80);
ok(
  'the measurements are kept on this device',
  (await p.evaluate(() => JSON.parse(localStorage.getItem('kk.parts')).handpaws.hand)) === 190,
);

// makers' patterns
await p.locator('dialog.patlib [data-t=makers]').click();
const n = await p.locator('dialog.patlib .lk').count();
ok(
  "makers' patterns are listed with a link and Resize",
  n >= 5 && (await p.locator('dialog.patlib .lk [data-r]').count()) === n,
  String(n),
);

// resize an SVG
mkdirSync('test/out', { recursive: true });
writeFileSync(
  'test/out/plib-test.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 200 100"><rect x="10" y="10" width="180" height="80" fill="none" stroke="#000"/></svg>',
);
await p.locator('dialog.patlib [data-t=resize]').click();
const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator('dialog.patlib [data-k=open]').click()]);
await chooser.setFiles('test/out/plib-test.svg');
await p.waitForFunction(() => /plib-test/.test(document.querySelector('dialog.patlib .fname')?.textContent || ''));
ok(
  'until measurements are typed, it asks for them',
  /Type at least one/.test(await p.locator('dialog.patlib .bad').innerText()),
);
const g = async (k, v) => p.locator(`dialog.patlib [data-g=${k}]`).fill(String(v));
await g('a0', 200);
await g('a1', 220);
await g('b0', 500);
await g('b1', 450);
const res = await p.locator('dialog.patlib .res').innerText();
ok('110% across and 90% along', /110\.0% across, 90\.0% along/.test(res), res);
ok(
  'the preview is the new size',
  (await p.locator('dialog.patlib .pview > svg').getAttribute('viewBox')) === '0 0 220.00 90.00',
);
const [dl2] = await Promise.all([p.waitForEvent('download'), p.locator('dialog.patlib [data-k=svg]').click()]);
const out = readFileSync(await dl2.path(), 'utf8');
ok('the resized SVG is 220 mm wide', /width="220\.00mm"/.test(out));
await h.shot('plib2');

// a PDF pattern: one A4 page (595 × 842 points), resized 110% across and 90% along
const content = '0 0 0 RG 2 w 50 50 495 742 re S';
const objs = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>',
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
];
let pdf = '%PDF-1.4\n';
const at = [];
objs.forEach((o, i) => {
  at.push(pdf.length);
  pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
});
const xref = pdf.length;
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
writeFileSync('test/out/plib-test.pdf', pdf);
const [ch2] = await Promise.all([p.waitForEvent('filechooser'), p.locator('dialog.patlib [data-k=open]').click()]);
await ch2.setFiles('test/out/plib-test.pdf');
await p.waitForFunction(
  () => /plib-test\.pdf/.test(document.querySelector('dialog.patlib .fname')?.textContent || ''),
  null,
  {
    timeout: 30000,
  },
);
const vb = (await p.locator('dialog.patlib .pview > svg').getAttribute('viewBox')).split(' ').map(Number);
// 595 × 842 points is 209.90 × 297.04 mm: at 110% × 90%, 230.89 × 267.34
const want = [((595 / 72) * 25.4 * 1.1).toFixed(2), ((842 / 72) * 25.4 * 0.9).toFixed(2)].map(Number);
ok(
  'a PDF page is read at its true size and resized',
  Math.abs(vb[2] - want[0]) < 0.01 && Math.abs(vb[3] - want[1]) < 0.01,
  `${vb[2]} × ${vb[3]}`,
);
ok('and drawn', (await p.locator('dialog.patlib .pview image').count()) === 1);
ok('a PDF has no SVG to save, so that button hides', await p.locator('dialog.patlib [data-k=svg]').isHidden());
await p.keyboard.press('Escape');

const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
