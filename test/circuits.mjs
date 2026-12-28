// The Tube Lab, parts library, documents and coil designer, driven the way a person would.
import { open } from './browser.mjs';
const h = await open({ width: 1440, height: 900 });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? ' (' + x + ')' : ''}`);
};
const num = s =>
    +String(s)
      .replace(/,/g, '')
      .match(/-?[\d.]+/)[0],
  text = async s => (await p.textContent(s)).replace(/\s+/g, ' ');
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await p.click('[data-a="tubes"]');
await p.waitForSelector('.tl .list button');
await p.waitForTimeout(500);
const total = num(await p.textContent('.tl .count'));
ok('the catalogue holds hundreds of tubes', total > 600, `${total}`);
await p.selectOption('[data-f="curve"]', 'y');
const curves = num(await p.textContent('.tl .count'));
ok('hundreds of them have plate curves', curves > 300, `${curves}`);
await p.selectOption('[data-f="curve"]', '');
for (const [k, v, min] of [
  ['job', 'rect', 30],
  ['kind', 'GR', 8],
  ['grade', 'm', 50],
  ['grade', 's', 20],
  ['kind', 'NX', 4],
  ['job', 'bc', 30],
  ['job', 'xray', 13],
  ['job', 'accel', 15],
  ['job', 'heat', 7],
  ['kind', 'IOT', 5],
  ['kind', 'XR', 13],
  ['kind', 'GYR', 4],
]) {
  await p.selectOption(`[data-f="${k}"]`, v);
  ok(`sorting by ${k} = ${v} works`, num(await p.textContent('.tl .count')) >= min, await p.textContent('.tl .count'));
  await p.selectOption(`[data-f="${k}"]`, '');
}
const pick = async n => {
  await p.fill('.tlab header input', n);
  await p.waitForTimeout(120);
  await p.click(`.tl .list [data-t="${n}"]`);
  await p.waitForTimeout(500);
};
await pick('12AX7');
let m = await text('.maths');
const mu = num(m.match(/μ = gm × rp = ([\d.,]+)/)[1]);
ok('12AX7 measures a mu near 100 on its curves', mu > 80 && mu < 115, `μ ${mu}`);
ok('12AX7 sits inside its 1.2 W rating', !/Too hot/.test(m));
ok('the chart draws one curve per grid step', (await p.locator('svg.curves path.c').count()) >= 5);
ok('the spec sheet names the base', /Noval/.test(await text('.spec')));
await p.fill('[data-k="rl"]', '220');
await p.dispatchEvent('[data-k="rl"]', 'change');
await p.waitForTimeout(300);
const g2 = num((await text('.maths')).match(/= ([\d.]+) \(/)[1]);
ok('a bigger plate load raises the gain', g2 > 50, `gain ${g2}`);
const before = await text('.maths');
await p.locator('svg.curves').click({ position: { x: 300, y: 200 } });
await p.waitForTimeout(300);
ok('clicking the chart moves the operating point', (await text('.maths')) !== before);
await pick('300B');
m = await text('.maths');
ok('300B gives a low mu', num(m.match(/μ = gm × rp = ([\d.,]+)/)[1]) < 5);
await pick('EF86');
ok('EF86 starts inside its rating', !/Too hot/.test(await text('.maths')));
ok('a pentode offers a screen voltage', (await p.locator('[data-k="vg2"]').count()) === 1);
await pick('OA2');
ok('a tube without a model still gets its spec sheet', /No published model/.test(await text('.sheet')));
await p.click('[data-mode="parts"]');
await p.waitForTimeout(200);
ok('the parts tab lists parts', num(await p.textContent('.tl .count')) >= 90);
await p.selectOption('[data-f="cat"]', 'merc');
ok('mercury devices have their own kind', num(await p.textContent('.tl .count')) >= 5);
await p.click('.tl .list [data-p]');
ok('a mercury part carries a safety note', /mercury/i.test(await text('.sheet .safe')));
await p.click('[data-mode="docs"]');
await p.waitForTimeout(400);
const docs = num(await p.textContent('.tl .count'));
ok('the reference library lists documents', docs >= 30, `${docs}`);
await p.selectOption('[data-f="rights"]', 'free');
const free = num(await p.textContent('.tl .count'));
ok('public-domain documents can be picked out', free >= 15 && free < docs, `${free}`);
await p.click('.tl .list [data-doc]');
ok('each document says what rights it has', /Public domain/.test(await text('.sheet .badge')));
await p.click('.tlab [data-x]');
await p.click('[data-a="coils"]');
await p.waitForSelector('.cl .big');
await p.waitForTimeout(200);
ok(
  'a 40-turn coil on a 25 mm former is about 26 µH',
  Math.abs(num(await text('.cl .big b')) - 26.1) < 1,
  await p.textContent('.cl .big b'),
);
await p.selectOption('[data-w="w.sys"]', 'swg');
await p.waitForTimeout(150);
await p.selectOption('[data-w="w.metal"]', 'au');
await p.waitForTimeout(150);
ok('gold wire is offered and weighed', /Gold weight/.test(await text('.cl .work')));
ok('gold shows it is diamagnetic', /diamagnetic/.test(await text('.cl .work')));
await p.selectOption('[data-w="w.metal"]', 'cu');
ok('SWG wire can be chosen', /0\.559/.test(await text('[data-w="w.gauge"]')));
for (const s of ['multilayer', 'pancake', 'toroid', 'transformer', 'induction', 'yoke']) {
  await p.selectOption('[data-shape]', s);
  await p.waitForTimeout(200);
  ok(
    `the ${s} shape works out an inductance`,
    num(await text('.cl .big b')) > 0 && (await p.locator('.cl .work tr').count()) > 5,
  );
}
await p.selectOption('[data-shape]', 'transformer');
await p.fill('[data-k="volts"]', '900');
await p.dispatchEvent('[data-k="volts"]', 'input');
await p.waitForTimeout(150);
ok('an overdriven core warns of saturation', /saturation/.test(await text('.cl .warn')));
await p.selectOption('[data-shape]', 'solenoid');
await p.fill('[data-target]', '1 mH');
await p.press('[data-target]', 'Enter');
await p.waitForTimeout(300);
const got = await text('.cl .big b'),
  uH = num(got) * (/mH/.test(got) ? 1000 : /nH/.test(got) ? 0.001 : 1);
ok('it finds the turns for a target inductance', Math.abs(uH - 1000) < 20, got);
// the tube designer
await p.click('.clab [data-x]');
await p.click('[data-a="tubes"]');
await p.waitForSelector('.tl .list button');
await p.click('[data-mode="design"]');
await p.waitForTimeout(500);
const chip = async () => await text('.sheet .chips');
await p.selectOption('[data-k="preset"]', 'ax7');
await p.waitForTimeout(300);
let c = await chip();
ok('a 12AX7-like design lands near μ 100', Math.abs(num(c) - 100) < 10, c);
ok('the designed tube gets live curves', (await p.locator('.sheet svg.curves path.c').count()) >= 5);
await p.fill('[data-k="g1.pitch"]', '0.3');
await p.dispatchEvent('[data-k="g1.pitch"]', 'input');
await p.waitForTimeout(300);
ok('a coarser grid lowers μ', num(await chip()) < 40, await chip());
await p.locator('details', { hasText: 'Vacuum and gas' }).locator('summary').click();
await p.selectOption('[data-k="gas"]', 'air');
await p.waitForTimeout(300);
ok('a leak is flagged as gassy', /gassy|hard vacuum/i.test(await text('.dwarn')));
await p.selectOption('[data-k="gas"]', 'vac');
await p.selectOption('[data-k="preset"]', 'ne2');
await p.waitForTimeout(300);
c = await chip();
ok('a neon lamp strikes near 80 V', Math.abs(num(c) - 83) < 15, c);
await p.selectOption('[data-k="preset"]', 'tet');
await p.waitForTimeout(300);
ok('the plain tetrode runs clean', (await p.locator('.dwarn').count()) === 0);
await p.selectOption('[data-k="preset"]', 'ax7');
await p.fill('[data-k="name"]', 'Kitty triode');
await p.dispatchEvent('[data-k="name"]', 'input');
await p.click('[data-save]');
await p.waitForTimeout(300);
await p.click('[data-mode="tubes"]');
await p.selectOption('[data-f="job"]', 'mine');
ok('a saved design joins the Tube Lab', /^1 of/.test(await p.textContent('.tl .count')));
await p.click('.tl .list [data-t]');
await p.waitForTimeout(500);
ok('and gets the curve bench there', (await p.locator('.sheet .maths').count()) === 1);
await p.click('[data-edit]');
await p.waitForTimeout(400);
ok('it reopens in the designer', (await p.inputValue('[data-k="name"]')) === 'Kitty triode');
// elements, spectrum, beam-wave tubes and the room
await p.click('[data-mode="design"]');
await p.waitForTimeout(400);
await p.selectOption('[data-k="preset"]', 'ax7');
await p.waitForTimeout(400);
ok(
  'the spectrum sweep runs from 1 Hz to 10 THz',
  (await p.locator('svg.sweep path.c').count()) === 1 && /below 1 at/.test(await text('.spec-sweep')),
);
ok(
  'the room panel checks all six influences',
  (await p.locator('.sense .card').count()) === 6,
  (await p.locator('.sense .card summary b').allTextContents()).join(', '),
);
ok('the periodic table shows all 118 elements', (await p.locator('.pt button').count()) === 118);
await p.click('.pt [data-el="W"]');
await p.waitForTimeout(400);
ok('any element can be the cathode', /Tungsten filament/.test(await text('.sheet .kind')));
await p.click('.pt [data-el="Og"]');
await p.waitForTimeout(400);
ok('an element that cannot exist in bulk is flagged', /never been made/.test(await text('.dwarn')));
await p.selectOption('[data-k="preset"]', 'bwo');
await p.waitForTimeout(400);
ok('a backward-wave oscillator reaches a terahertz', /1 THz/.test(await text('.sheet .chips')));
await p.selectOption('[data-k="preset"]', 'mag');
await p.waitForTimeout(400);
ok(
  'a magnetron oscillates at 2.45 GHz',
  /2\.45 GHz/.test(await text('.sheet .chips')) && (await p.locator('.dwarn').count()) === 0,
);
await p.selectOption('[data-k="preset"]', 'gyro');
await p.waitForTimeout(400);
ok('a gyrotron lands in the fusion band', /16\d GHz/.test(await text('.sheet .chips')));
await p.selectOption('[data-k="preset"]', 'ax7');
await p.waitForTimeout(300);
await p.fill('[data-k="va"]', '20000');
await p.dispatchEvent('[data-k="va"]', 'input');
await p.waitForTimeout(400);
ok('a tube run at 20 kV warns about X-rays', /X-ray hazard/.test(await text('.dwarn')));
// the designed tube on its own bench, not in 3D Design
const nodes0 = await p.evaluate(() => cub.S.doc.nodes.length);
await p.selectOption('[data-k="preset"]', 'l6');
await p.waitForTimeout(300);
await p.click('[data-3d]');
await p.waitForFunction(
  () => cub.tubeBench && cub.tubeBench.names().filter(x => x.startsWith('Beam tetrode:')).length >= 8,
  null,
  { timeout: 60000 },
);
await p.waitForTimeout(800);
const parts3d = await p.evaluate(() => cub.tubeBench.info().filter(x => x.name.startsWith('Beam tetrode:')));
ok(
  'the designed tube builds on the tube bench',
  parts3d.length >= 8 && parts3d.every(x => x.tris > 0),
  parts3d.map(x => x.name.split(': ')[1]).join(', '),
);
ok('the bench leaves 3D Design alone', (await p.evaluate(() => cub.S.doc.nodes.length)) === nodes0);
ok(
  'turned parts are finely meshed',
  parts3d.find(x => /glass envelope|metal shell/.test(x.name))?.tris > 4000,
  String(parts3d.find(x => /glass envelope|metal shell/.test(x.name))?.tris),
);
if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/b1-bench.png' });
await p.click('dialog.tbench [data-cut="1"]');
await p.waitForTimeout(800);
ok(
  'cut open keeps every part',
  (await p.evaluate(() => cub.tubeBench.names().filter(x => x.startsWith('Beam tetrode:')).length)) === parts3d.length,
);
if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/b2-bench-cut.png' });
await p.click('dialog.tbench [data-x]');
await p.fill('[data-k="g1.pitch"]', '0.8');
await p.dispatchEvent('[data-k="g1.pitch"]', 'input');
await p.waitForTimeout(300);
await p.click('[data-3d]');
await p.waitForTimeout(1200);
ok(
  'building again updates the bench in place',
  (await p.evaluate(() => cub.tubeBench.names().filter(x => x.startsWith('Beam tetrode:')).length)) === parts3d.length,
);
console.log(`${pass} passed ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
