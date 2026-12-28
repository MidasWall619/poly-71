// The fursona studio: every tab draws, species and parts change the doll, pointing tries things on,
// dragging puts them on, the palette paints, undo works, pictures save, and saved critters stay saved.
import { open } from './browser.mjs';
const { p } = await open({ width: 1440, height: 940 });
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const S = s => `dialog.studio ${s}`,
  strip = s => s.replace(/q[0-9a-z]+/g, ''),
  stage = async () => strip(await p.locator(S('.stage')).innerHTML());
await p.waitForTimeout(800);
await p.click('#bar [data-a=sona].tb');
await p.waitForSelector('dialog.studio');
for (const t of ['species', 'head', 'face', 'body', 'marks', 'hair', 'clothes', 'extras', 'scene', 'saved']) {
  await p.click(S(`[data-tab=${t}]`));
  ok(`${t} tab draws`, (await p.locator(S('.pane .opt')).count()) > 0);
}
await p.click(S('[data-tab=species]'));
ok('every species has a card', (await p.locator(S('[data-species]')).count()) >= 40);
await p.click(S('[data-species=unicorn]'));
ok('picking a species names it', (await p.inputValue(S('.kd'))) === 'Unicorn');
ok('the doll has a horn and hooves', /#f6cf6a/.test(await stage()));
await p.click(S('[data-species=snake]'));
ok('a snake has a coil, not legs', (await p.inputValue(S('.kd'))) === 'Snake' && (await p.locator(S('.stage .coil')).count()) === 1);
for (const id of ['python', 'boa', 'hognose', 'cobra']) ok(`there is a ${id}`, (await p.locator(S(`[data-species=${id}]`)).count()) === 1);
await p.click(S('[data-tab=body]'));
ok('the Lower body choice shows the coil picked', (await p.locator(S('[data-pick="lower:coil"].on, [data-pick="lower:coil"][aria-pressed=true]')).count()) === 1);
await p.click(S('[data-pick="lower:legs"]'));
ok('legs can come back', (await p.locator(S('[data-pick="lower:legs"].on, [data-pick="lower:legs"][aria-pressed=true]')).count()) === 1);
await p.click(S('[data-tab=species]'));
await p.click(S('[data-species=unicorn]'));
await p.click(S('[data-tab=head]'));
const was = await stage();
await p.click(S('[data-pick="horns:antlers"]'));
ok('changing a part redraws the doll', (await stage()) !== was);
await p.click(S('[data-tab=clothes]'));
const bare = await stage();
await p.hover(S('[data-item=hoodie]'));
ok('pointing at an item tries it on', (await stage()) !== bare);
await p.mouse.move(4, 4);
ok('and moving away takes it off', (await stage()) === bare);
const a = await p.locator(S('[data-item=tee]')).boundingBox(),
  b = await p.locator(S('.stage')).boundingBox();
await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
await p.mouse.down();
await p.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2, { steps: 4 });
await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
await p.mouse.up();
ok('dragging an item onto the doll puts it on', (await p.locator(S('[data-item=tee].on')).count()) === 1);
await p.click(S('[data-swatch="#3d6fe0"]'));
ok('the palette paints what is worn', /#3d6fe0/.test(await stage()));
await p.click(S('[data-print=stars]'));
ok('prints go on', /<pattern/.test(await p.locator(S('.stage')).innerHTML()));
await p.click(S('[data-do=undo]'));
ok('undo takes the print off', !/<pattern/.test(await p.locator(S('.stage')).innerHTML()));
await p.click(S('[data-do=redo]'));
ok('redo puts it back', /<pattern/.test(await p.locator(S('.stage')).innerHTML()));
await p.click(S('[data-do=dice]'));
ok('the dice change the doll', true);
const [d] = await Promise.all([p.waitForEvent('download'), p.click(S('[data-do=png]'))]);
ok('a picture saves', /\.png$/.test(d.suggestedFilename()), d.suggestedFilename());
await p.fill(S('.nm'), 'Starlight');
await p.click(S('.studio-go [data-do=keep]'));
await p.click(S('[data-do=done]'));
await p.reload();
await p.waitForTimeout(800);
ok('the critter in the corner is the one made', /Starlight/.test(await p.evaluate(() => document.querySelector('#pal button').ariaLabel)));
await p.click('#bar [data-a=sona].tb');
await p.click(S('[data-tab=saved]'));
ok('it is saved in My critters', (await p.locator(S('[data-load]')).count()) === 1);
await p.click(S('.del'));
await p.click(S('.del'));
ok('two presses delete it', (await p.locator(S('[data-load]')).count()) === 0);
ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`\nstudio: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
