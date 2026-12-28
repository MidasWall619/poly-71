// Etching a board (routing, artwork, Gerbers) and spectrum vision (emissions, equaliser, presets).
import { open } from './browser.mjs';
import { readFileSync } from 'fs';
const h = await open({ width: 1440, height: 950 });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? `  (${x})` : ''}`);
};
const shots = process.env.SHOTS;
const shot = async n => {
  if (shots) await p.screenshot({ path: `${shots}/${n}.png` });
};
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const settle = (ms = 500) => p.waitForTimeout(ms);
const tpl = async (id, board = 'pcb') => {
  await p.evaluate(
    b => cub.circuit.CS.load({ parts: [], wires: [], board: b, follow: true, at: [0, 0, 0] }, 'Test board'),
    board,
  );
  await p.click('[data-tools]');
  await p.click('[data-tm="tpl"]');
  await p.click(`dialog.tpls [data-t="${id}"]`);
  await settle(400);
};
await p.evaluate(() => {
  window.confirm = () => true;
  localStorage.removeItem('kk.etch');
  localStorage.removeItem('kk.vision');
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
// ---- etching ----
await tpl('pp');
await p.click('[data-tools]');
await p.click('[data-tm="etch"]');
await p.waitForSelector('dialog.etch .ebrd', { timeout: 90000 });
let info = await p.textContent('dialog.etch .einfo');
const m = /(\d+) of (\d+) connections in copper/.exec(info);
ok(
  'the push-pull amp routes completely on one side',
  m && m[1] === m[2],
  m?.[0] + (/(\d+ wire links?[^.,]*)/.exec(info)?.[0] ? ', ' + /(\d+ wire links?[^.,]*)/.exec(info)[0] : ''),
);
ok('high-voltage nets get IPC spacing', /B\+: 3\d\d V, 0\.8 mm \(IPC-2221 A6, lacquered\)/.test(info));
ok('chassis parts get wire pads at the edge', /T1 plate 1/.test(info) && /LS1 plus/.test(info));
ok(
  'the preview draws copper, pads and the overlay',
  (await p.locator('dialog.etch .eprev polyline').count()) > 10 &&
    (await p.locator('dialog.etch .eover text').count()) > 10,
);
await shot('e1-etch');
const [z1] = await Promise.all([p.waitForEvent('download'), p.click('dialog.etch [data-es]')]);
const zb = readFileSync(await z1.path());
ok(
  'SVG artwork saves as a zip of four layers',
  zb.readUInt32LE(0) === 0x04034b50 && (zb.toString('latin1').match(/\.svg/g) ?? []).length >= 8,
  z1.suggestedFilename(),
);
ok('the copper is drawn at real size', /width="\d+(\.\d+)?mm"/.test(zb.toString('latin1')));
const [z2] = await Promise.all([p.waitForEvent('download'), p.click('dialog.etch [data-eg]')]);
const gb = readFileSync(await z2.path()).toString('latin1');
ok(
  'Gerber and drill files',
  /B_Cu\.gbl/.test(gb) && /%FSLAX46Y46\*%/.test(gb) && /METRIC,TZ/.test(gb) && /M30/.test(gb),
);
await p.check('dialog.etch [data-e="heaters"]');
await p.waitForFunction(
  () =>
    /Heater A/.test(document.querySelector('dialog.etch .einfo')?.textContent ?? '') ||
    /connections in copper/.test(document.querySelector('dialog.etch .einfo')?.textContent ?? ''),
  null,
  { timeout: 90000 },
);
await settle(300);
await p.waitForFunction(
  () => /connections in copper/.test(document.querySelector('dialog.etch .einfo')?.textContent ?? ''),
  null,
  { timeout: 90000 },
);
info = await p.textContent('dialog.etch .einfo');
const m2 = /(\d+) of (\d+) connections in copper/.exec(info);
ok('heater traces add the heater pair', m2 && +m2[2] > +m[2], `${m[2]} → ${m2?.[2]} connections, ${m2?.[1]} in copper`);
await p.uncheck('dialog.etch [data-e="heaters"]');
await settle(200);
await p.click('dialog.etch [data-x]');
// ---- spectrum vision ----
await tpl('ppfixed', 'turret');
await p.click('[data-view="3d"]');
await settle(600);
await p.click('[data-spec]');
await p.waitForFunction(() => cub.circuit.emRep, null, { timeout: 90000 });
await settle(800);
const list = () => p.textContent('.vision .vlist');
await p.selectOption('.vision [data-vp]', 'eye');
await settle(300);
let l = await list();
ok(
  'by eye, the tube heaters glow',
  /6L6GC[\s\S]*lx/.test(l) && /cathode glow/.test(l),
  l.replace(/\s+/g, ' ').slice(0, 90),
);
ok(
  'the room goes dark and the tubes glow orange',
  await p.evaluate(() =>
    cub.circuit.bench
      .info()
      .some(
        x =>
          /6L6GC/.test(x.name) &&
          x.emissive &&
          parseInt(x.emissive.slice(1, 3), 16) > 200 &&
          parseInt(x.emissive.slice(5, 7), 16) < 80,
      ),
  ),
  JSON.stringify(
    await p.evaluate(() =>
      cub.circuit.bench
        .info()
        .filter(x => /6L6GC/.test(x.name))
        .map(x => x.emissive)
        .slice(0, 2),
    ),
  ),
);
await shot('e2-eye');
await p.selectOption('.vision [data-vp]', 'thermal');
await settle(300);
l = await list();
ok(
  'a thermal camera reads the hot output tubes',
  /6L6GC[\s\S]*1\d\d °C surface/.test(l.split('\n')[0] + l),
  l.replace(/\s+/g, ' ').slice(0, 90),
);
await shot('e3-thermal');
await p.selectOption('.vision [data-vp]', 'hum');
await settle(300);
l = await list();
ok('mains and audio fields read in nanotesla and volts per metre', / nT · [\d.]+ V\/m/.test(l));
await p.selectOption('.vision [data-vp]', 'xray');
await settle(300);
ok('nothing gets out in X-rays', /Nothing in this band/.test(await list()));
await p.click('.vision [data-vm="eq"]');
await settle(150);
ok('equalise mode', await p.evaluate(() => document.querySelector('.vision [data-vm="eq"]').classList.contains('on')));
const node = await p.locator('.vision .vnode').first().boundingBox();
const before = await p.textContent('.vision .vsel');
await p.mouse.move(node.x + node.width / 2, node.y + node.height / 2);
await p.mouse.down();
await p.mouse.move(node.x - 220, node.y - 20, { steps: 6 });
await p.mouse.up();
await settle(200);
ok(
  'dragging a band retunes it',
  (await p.textContent('.vision .vsel')) !== before,
  (await p.textContent('.vision .vsel')).replace(/Remove/, '').trim(),
);
await p.selectOption('.vision [data-vr]', '1');
await p.waitForFunction(() => cub.circuit.emRep?.r === 1, null, { timeout: 90000 });
ok('changing the distance measures again', true);
await shot('e4-eq');
await p.click('[data-spec]');
await settle(300);
ok('turning it off brings the room back', (await p.locator('.vision').count()) === 0);
ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
