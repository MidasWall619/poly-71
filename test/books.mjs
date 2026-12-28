// Books: the person's manuals and data books, matched, searched, shown as the real page, and reached from a tube.
// Needs BOOKS_DIR (the PDFs) and BOOKS_TEXT (the text pack); without them it checks only what ships with the app.
import { open } from './browser.mjs';
import { existsSync, readdirSync } from 'fs';
const h = await open({ width: 1440, height: 900 });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? ' (' + x + ')' : ''}`);
};
const dir = process.env.BOOKS_DIR,
  pack = process.env.BOOKS_TEXT,
  files =
    dir && existsSync(dir)
      ? readdirSync(dir)
          .filter(f => /^(RC30\.pdf|369b88ee-6AS7G_CH\.PDF)$/.test(f))
          .map(f => dir + '/' + f)
      : [];
const ix = await p.evaluate(() => fetch('books/index.json').then(r => r.json()));
ok('the app ships the book list', ix.books.length >= 50, String(ix.books.length));
ok(
  'it knows the 6L6GC entry pages',
  (ix.types['6L6GC'] ?? []).some(([b, , r]) => r === 0 && /RC-30/.test(ix.books[b].t)),
);
ok('the shipped list holds no page text', !JSON.stringify(ix).includes('MAXIMUM RATINGS'));
await p.click('#bar [data-a="books"]');
await p.waitForSelector('dialog.books[open] .list button');
ok('Books opens from the toolbar', /books on this device/.test(await p.textContent('dialog.books .count')));
if (files.length && pack) {
  const fc = p.waitForEvent('filechooser');
  await p.click('dialog.books [data-add]');
  await (await fc).setFiles([...files, pack]);
  await p.waitForFunction(
    () => /2 of \d+ books on this device/.test(document.querySelector('dialog.books .count')?.textContent ?? ''),
    null,
    { timeout: 60000 },
  );
  ok(
    'the PDFs are matched to their books and the text comes in',
    /searchable/.test(await p.textContent('dialog.books .count')),
  );
  await p.fill('dialog.books header input', 'grid-No.2 input');
  await p.waitForFunction(
    () => /pages? in \d+ books/.test(document.querySelector('dialog.books .count')?.textContent ?? ''),
    null,
    { timeout: 60000 },
  );
  ok(
    'every page can be searched',
    (await p.locator('dialog.books .list mark').count()) > 0,
    await p.textContent('dialog.books .count'),
  );
  // from a tube in the circuit to its page
  await p.click('dialog.books [data-x]');
  await p.click('[data-a="circuit"]');
  await p.waitForSelector('.circ .pal button');
  await p.evaluate(() => {
    window.confirm = () => true;
  });
  await p.click('[data-example]');
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const c = cub.circuit.CS.c,
      v = c.parts.find(q => q.ref === 'V1');
    cub.circuit.CS.set({ ...c, parts: c.parts.map(q => (q.ref === 'V1' ? { ...q, value: '6AS7G' } : q)) });
  });
  await p.click('.circ .plist [data-go]:has-text("V1")').catch(() => {});
  await p.waitForTimeout(300);
  await p.click('.circ .insp [data-book]');
  await p.waitForSelector('dialog.books[open] .page canvas', { timeout: 60000 });
  ok(
    'Data sheet on a tube in the circuit opens its real page',
    /6AS7G/.test(await p.textContent('dialog.books .bkt')),
    await p.textContent('dialog.books .bkt'),
  );
  const px = await p.evaluate(() => {
    const c = document.querySelector('dialog.books .page canvas'),
      x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < x.length; i += 4 * 97) if (x[i] < 100) dark++;
    return dark;
  });
  ok('the scanned page is drawn', px > 200, String(px));
  await h.shot('books-page');
  const pg0 = +(await p.inputValue('dialog.books [data-pg]'));
  await p.click('dialog.books [data-next]');
  await p.waitForTimeout(800);
  ok('the next page turns', +(await p.inputValue('dialog.books [data-pg]')) === pg0 + 1);
  await p.click('dialog.books [data-txt]');
  await p.waitForSelector('dialog.books pre.ocr');
  ok('the page text can be read alongside', (await p.textContent('dialog.books pre.ocr')).length > 50);
  await p.fill('dialog.books header input', '6L6GC');
  await p.waitForTimeout(1500);
  await p.click('dialog.books [data-txt]');
  await p.click('dialog.books .list button:has-text("RC-30")');
  await p.waitForSelector('dialog.books .page canvas', { timeout: 60000 });
  await h.shot('books-6l6gc');
  ok(
    'a tube search lists its entries first and opens the RC-30 page',
    /RC-30/.test(await p.textContent('dialog.books .bkt')),
  );
  await p.click('dialog.books [data-x]');
  // from the Tube Lab
  await p.click('#bar [data-a="tubes"]');
  await p.waitForSelector('dialog.tlab[open] .list [data-t]');
  await p.fill('dialog.tlab header input', '6AS7G');
  await p.waitForTimeout(400);
  await p.click('dialog.tlab .list [data-t="6AS7G"]');
  await p.waitForSelector('dialog.tlab .bookpages .bkhit', { timeout: 20000 });
  ok(
    "the Tube Lab lists the tube's pages in the books",
    (await p.locator('dialog.tlab .bookpages .bkhit').count()) >= 3,
  );
  await h.shot('books-tubelab');
  await p.click('dialog.tlab .bookpages .bkhit >> nth=0');
  await p.waitForSelector('dialog.books[open] .page canvas', { timeout: 60000 });
  ok('and opens one', true);
}
const e = h.errs.filter(x => !/favicon|404/.test(x));
ok('no errors', !e.length, e.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
