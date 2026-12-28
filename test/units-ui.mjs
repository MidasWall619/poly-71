// Units: every size on screen names its unit, the units button by the view cube and the panel's switch
// change it (mm, cm, in), sizes are shown converted, and a typed size in another unit is turned into this one.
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
await p.keyboard.type('box 40 30 20');
await p.keyboard.press('Enter');
await p.waitForTimeout(1200);
const btn = p.locator('#viewtools [data-v=units]');
ok('a units button by the view cube says mm', (await btn.textContent()) === 'mm');
const width = p.locator('#panel [data-f="p.w"]').first();
const tag = async () => (await width.locator('xpath=following-sibling::i').textContent()) || '';
ok('the width box shows mm', (await tag()) === 'mm', await tag());
ok('the width is 40', (await width.inputValue()) === '40', await width.inputValue());
const handles = await p.locator('.dim .u').allTextContents();
ok('the size handles name their unit', handles.length > 0 && handles.every(t => t === 'mm' || t === ''), JSON.stringify(handles));
ok('the panel has a units switch', (await p.locator('#panel [data-a="units:cm"]').count()) === 1);
await btn.click();
await p.waitForTimeout(400);
ok('the button goes to cm', (await btn.textContent()) === 'cm');
ok('the width box now says cm', (await tag()) === 'cm', await tag());
ok('and shows 4', (await width.inputValue()) === '4', await width.inputValue());
await width.fill('2 in');
await width.press('Enter');
await p.waitForTimeout(900);
ok('typing 2 in makes it 5.08 cm', (await width.inputValue()) === '5.08', await width.inputValue());
await p.click('#panel [data-a="units:in"]');
await p.waitForTimeout(400);
ok('the panel switch goes to inches', (await btn.textContent()) === 'in' && (await tag()) === 'in');
ok('and the width is 2', (await width.inputValue()) === '2', await width.inputValue());
await btn.click();
await p.waitForTimeout(400);
ok('the button goes round to mm', (await btn.textContent()) === 'mm');
ok('the width is 50.8 mm', (await width.inputValue()) === '50.8', await width.inputValue());
await p.screenshot({ path: 'test/out/units.png' });
ok('no page errors', !errs.length, errs.join(' | '));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
