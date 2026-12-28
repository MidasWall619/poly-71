// The maker library window: it opens from the shelf and the command bar, every card gets its picture, search
// narrows it, a part goes in where there's room, and a kit goes in with its parts tied together.
import { open } from './browser.mjs';
const { p } = await open({ width: 1440, height: 900 });
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 90000 });
const count = () =>
  p.evaluate(() => window.__store?.doc.nodes.length ?? document.querySelectorAll('#tree [data-id]').length);
await p.click('#shelf [data-mk=mlib]');
await p.waitForSelector('dialog.mlib');
const cards = await p.locator('dialog.mlib .card').count();
ok('the library opens from the shelf with its parts and kits', cards >= 80, `${cards} cards`);
const heads = await p.locator('dialog.mlib h3').allTextContents();
ok(
  'the new sections are there',
  ['Linear motion', 'Extrusion', 'Panel cutouts', 'Cable management', 'Camera mounts'].every(h => heads.includes(h)),
  JSON.stringify(heads),
);
await p.waitForFunction(() => !document.querySelector('dialog.mlib .card i.wait'), null, { timeout: 480000 });
ok('every card gets a picture', (await p.locator('dialog.mlib .card i.wait').count()) === 0);
await p.fill('dialog.mlib input', 'stepper');
await p.waitForTimeout(200);
const found = await p.locator('dialog.mlib .card b').allTextContents();
ok('searching "stepper" finds the motor mount', found.includes('Stepper motor mount'), JSON.stringify(found));
await p.fill('dialog.mlib input', 'tripod');
await p.waitForTimeout(200);
const tri = await p.locator('dialog.mlib .card b').allTextContents();
ok('searching "tripod" finds the tripod plate', tri.includes('Tripod mount plate'), JSON.stringify(tri));
await p.fill('dialog.mlib input', 'zzqq');
ok(
  'a search with no match says so',
  /Nothing in the maker library/.test(await p.locator('dialog.mlib .body').textContent()),
);
await p.fill('dialog.mlib input', '');
await p.click('dialog.mlib [data-go="part:gt2pulley"]');
await p.waitForTimeout(1500);
ok('picking a part closes the window', (await p.locator('dialog.mlib').count()) === 0);
await p
  .waitForFunction(() => /Belt width/.test(document.querySelector('#panel')?.textContent || ''), null, {
    timeout: 30000,
  })
  .catch(() => {});
const panel = await p.locator('#panel').textContent();
ok(
  'the part goes in, picked, with its sizes in the side panel',
  /Teeth/.test(panel) && /Belt width/.test(panel),
  panel.slice(0, 120),
);
await p.keyboard.type('makerlib');
await p.keyboard.press('Enter');
await p.waitForSelector('dialog.mlib');
ok('typing makerlib opens it too', true);
await p.click('dialog.mlib [data-go="kit:geartrain"]');
await p.waitForTimeout(3000);
const kitPanel = await p.locator('#panel').textContent();
ok('a kit goes in with all its parts picked', /7 parts/.test(kitPanel), kitPanel.slice(0, 80));
await p.keyboard.press('Escape');
await p.keyboard.type('makerlib');
await p.keyboard.press('Enter');
await p.waitForSelector('dialog.mlib');
await p.click('dialog.mlib [data-go="kit:wormdrive"]');
await p.waitForTimeout(4000);
const wormPanel = await p.locator('#panel').textContent();
ok('the worm drive goes in with its 4 parts, real worm teeth and all', /4 parts/.test(wormPanel), wormPanel.slice(0, 80));
await p.screenshot({ path: 'test/out/makerlib.png' });
ok('no page errors', !errs.length, errs.join(' | '));
console.log(`makerlib: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
