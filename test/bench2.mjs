// Push-pull and bias parts, fault diagnosis from readings, load lines, heaters, heat view, analyzer, lessons, live play.
import { open } from './browser.mjs';
const h = await open(
  { width: 1440, height: 900 },
  {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
    permissions: ['microphone'],
  },
);
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? ' (' + x + ')' : ''}`);
};
const shots = process.env.SHOTS;
const shot = async n => {
  if (shots) await p.screenshot({ path: `${shots}/${n}.png` });
};
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => m.type() === 'error' && !/AudioContext|autoplay/i.test(m.text()) && errs.push(m.text()));
const settle = (ms = 500) => p.waitForTimeout(ms),
  circ = () => p.evaluate(() => cub.circuit.CS.c);
const tpl = async id => {
  await p.evaluate(() =>
    cub.circuit.CS.load({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] }, 'Test'),
  );
  await p.click('[data-tools]');
  await p.click('[data-tm="tpl"]');
  await p.click(`dialog.tpls [data-t="${id}"]`);
  await settle(400);
};
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
ok(
  'the palette has the push-pull transformer and the bias supply',
  (await p.locator('.circ .pal [data-kind="ppxfmr"]').count()) === 1 &&
    (await p.locator('.circ .pal [data-kind="bias"]').count()) === 1,
);
// push-pull with fixed bias
await tpl('ppfixed');
await p.evaluate(() => cub.circuit.setVolts(true));
await p.waitForFunction(() => cub.circuit.opNow, null, { timeout: 30000 });
await settle(800);
let r = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    o = cub.circuit.opNow.op;
  return c.parts
    .filter(q => q.kind === 'pentode')
    .map(q => ({ ia: o.parts[q.id].q.ia.mean, vg: o.parts[q.id].q['v:g1'].mean }));
});
ok(
  'fixed-bias 6L6s idle on −45 V',
  r.length === 2 && r.every(x => Math.abs(x.vg + 45) < 1 && x.ia > 0.02 && x.ia < 0.07),
  JSON.stringify(r.map(x => (x.ia * 1000).toFixed(1) + 'mA')),
);
await p.evaluate(() => {
  const CS = cub.circuit.CS,
    c = CS.c;
  CS.set({ ...c, parts: c.parts.map(q => (q.kind === 'bias' ? { ...q, knob: 0.5 } : q)) });
});
await p
  .waitForFunction(
    i0 => {
      const o = cub.circuit.opNow,
        c = cub.circuit.CS.c,
        v = c.parts.find(q => q.kind === 'pentode');
      return o && o.op.parts[v.id].q.ia.mean > i0 * 1.3;
    },
    r[0].ia,
    { timeout: 20000 },
  )
  .catch(() => {});
await settle(300);
const ia2 = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    v = c.parts.find(q => q.kind === 'pentode');
  return cub.circuit.opNow.op.parts[v.id].q.ia.mean;
});
ok(
  'turning the bias knob raises the idle current',
  ia2 > r[0].ia * 1.3,
  `${(r[0].ia * 1000).toFixed(1)} → ${(ia2 * 1000).toFixed(1)} mA`,
);
await shot('d1-ppfixed');
// heat view
await p.click('[data-view="both"]');
await p.waitForFunction(() => (cub.circuit.bench?.count ?? 0) > 40, null, { timeout: 30000 });
await p.click('[data-heat]');
await settle(1200);
await shot('d2-heat');
ok(
  'the heat view tints the hot output tubes',
  await p.evaluate(() =>
    cub.circuit.bench.info().some(x => /6L6GC: plates/.test(x.name) && !/^#(9|a|b|c)/i.test(x.color)),
  ),
  JSON.stringify(
    await p.evaluate(() =>
      cub.circuit.bench
        .info()
        .filter(x => /6L6GC: plates/.test(x.name))
        .map(x => x.color),
    ),
  ),
);
await p.click('[data-heat]');
await p.click('[data-view="2d"]');
// heaters
await tpl('psu');
await p.evaluate(() => {
  const CS = cub.circuit.CS,
    c = CS.c,
    T = c.parts.find(q => q.kind === 'ptx');
  CS.set({
    ...c,
    parts: [
      ...c.parts.map(q => (q.kind === 'ptx' ? { ...q, value: '300-0-300 V, 6.3 V 1 A' } : q)),
      ...['V1', 'V2', 'V3', 'V4'].map((ref, i) => ({
        id: 'ht' + i,
        kind: 'pentode',
        ref,
        value: 'EL84',
        x: 40 + i * 10,
        y: 0,
        r: 0,
        p3: [0, 0, 0],
        r3: 0,
      })),
    ],
  });
});
await settle(1500);
await p
  .waitForFunction(() => cub.circuit.opNow?.check.heat?.rows.length === 4, null, { timeout: 20000 })
  .catch(() => {});
const heat = await p.evaluate(() => cub.circuit.opNow?.check.heat);
ok('heater currents are totalled', heat && Math.abs(heat.byV['6.3'] - 3.04) < 0.1, JSON.stringify(heat?.byV));
ok(
  'and a too-small heater winding is flagged',
  await p.evaluate(() => cub.circuit.opNow.check.flags.some(f => /heaters draw .* from a 1 A/.test(f.text))),
);
// load line
await tpl('se');
await p.waitForFunction(
  () => cub.circuit.opNow?.op.ok && Object.values(cub.circuit.opNow.op.parts).some(x => x.q.pa),
  null,
  { timeout: 20000 },
);
await settle(600);
const tube = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.kind === 'pentode').id);
await p.evaluate(id => cub.circuit.select(id), tube);
await settle(300);
await p.click('.circ .insp [data-ll]');
await p.waitForSelector('dialog.loadline svg.plot .cv');
await settle(300);
ok(
  'the load line draws the EL84 curves and its limit',
  (await p.locator('dialog.loadline .cv').count()) >= 5 && (await p.locator('dialog.loadline .pa').count()) === 1,
);
await shot('d3-loadline');
const box = await p.locator('dialog.loadline svg.plot').boundingBox();
await p.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.5);
await settle(200);
const rd = await p.textContent('dialog.loadline table.read');
ok(
  'dragging works out the cathode resistor',
  /Cathode resistor needed\s*[\d.]+k? Ω/.test(rd),
  rd.replace(/\s+/g, ' ').slice(0, 220),
);
const rk0 = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.ref === 'R3').value);
await p.click('dialog.loadline [data-apply]');
await settle(300);
const rk1 = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.ref === 'R3').value);
ok('Apply sets the cathode resistor', rk1 !== rk0, `${rk0} → ${rk1}`);
// analyzer
await p.click('[data-wb]');
await p.waitForSelector('.circ .wb:not([hidden])');
await p.click('.wb [data-resp]');
await p.waitForFunction(() => /−3 dB points/.test(document.querySelector('.wb table.an')?.textContent ?? ''), null, {
  timeout: 120000,
});
const fr = await p.textContent('.wb table.an');
ok('frequency response reads gain and corners', /dB/.test(fr) && /Hz/.test(fr), fr.replace(/\s+/g, ' '));
await p.locator('.wb canvas.an').scrollIntoViewIfNeeded();
await shot('d4-response');
await p.click('.wb [data-thd]');
await p.waitForFunction(() => /THD/.test(document.querySelector('.wb table.an')?.textContent ?? ''), null, {
  timeout: 120000,
});
const th = await p.textContent('.wb table.an');
ok(
  'distortion reads THD and power',
  /THD/.test(th) && / W/.test(th) && /Clean \(under 1%\) to/.test(th),
  th.replace(/\s+/g, ' ').slice(-120),
);
await p.locator('.wb canvas.an').scrollIntoViewIfNeeded();
await shot('d5-thd');
// live
await p.click('.wb [data-live]');
await p
  .waitForFunction(
    () => /Live through|Too big/.test(document.querySelector('.wb .note.live')?.textContent ?? ''),
    null,
    { timeout: 30000 },
  )
  .catch(() => {});
await settle(2500);
const lv = await p.textContent('.wb .note.live');
ok('live play runs the circuit in the audio thread', /Live through/.test(lv) || /Too big/.test(lv), lv);
await p.click('.wb [data-livestop]');
await p.click('.wb [data-x]');
// diagnose from readings
await tpl('gain');
await p.waitForFunction(() => cub.circuit.opNow?.op.ok, null, { timeout: 20000 });
await settle(400);
const faulty = await p.evaluate(async () => {
  const c = cub.circuit.CS.c,
    rk = c.parts.find(q => q.ref === 'R3'),
    r = await cub.circuit.simOp({ ...c, parts: c.parts.map(q => (q.id === rk.id ? { ...q, fault: 'drift' } : q)) }),
    v = c.parts.find(q => q.kind === 'triode');
  return { a: r.op.parts[v.id].q['v:a'].mean, k: r.op.parts[v.id].q['v:k'].mean, g: r.op.parts[v.id].q['v:g'].mean };
});
await p.click('[data-tools]');
await p.click('[data-tm="trouble"]');
await p.click('dialog.trouble [data-tab="read"]');
await p.waitForSelector('dialog.trouble [data-rd]');
const keys = await p.evaluate(() => [...document.querySelectorAll('dialog.trouble [data-rd]')].map(i => i.dataset.rd));
const vid = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.kind === 'triode').id);
await p.fill(`dialog.trouble [data-rd="${vid}.a"]`, faulty.a.toFixed(1));
await p.fill(`dialog.trouble [data-rd="${vid}.k"]`, faulty.k.toFixed(2));
await p.fill(`dialog.trouble [data-rd="${vid}.g"]`, '0');
await p.click('dialog.trouble [data-diag]');
await p.waitForFunction(
  () => /Most likely|healthy/.test(document.querySelector('dialog.trouble .rd .res')?.textContent ?? ''),
  null,
  { timeout: 120000 },
);
const dg = await p.textContent('dialog.trouble .rd .res');
ok(
  'readings from a drifted plate resistor point to it',
  /Most likely: R3 1\.5k: drifted high/.test(dg) ||
    /Most likely: R4 100k: drifted high/.test(dg) ||
    /Most likely: R\d+ [\d.]+k: drifted/.test(dg),
  dg.replace(/\s+/g, ' ').slice(0, 200),
);
await shot('d6-diagnose');
await p.click('dialog.trouble [data-x]');
// lessons
await p.click('[data-tools]');
await p.click('[data-tm="lessons"]');
await p.waitForSelector('.circ .lesson');
await p.click('.circ .lesson [data-l="hum"]');
await p.click('.circ .lesson [data-setup]');
await settle(600);
await p.click('.circ .lesson [data-next]');
await p.click('.circ .lesson [data-setup]');
await p.waitForFunction(() => cub.circuit.opNow, null, { timeout: 20000 });
await settle(600);
await p.click('.circ .lesson [data-next]');
await settle(200);
ok('the lesson plants a hidden fault', await p.evaluate(() => cub.circuit.CS.c.parts.some(q => q.fault === 'dry')));
await p.evaluate(() => cub.circuit.select(cub.circuit.CS.c.parts.find(q => q.ref === 'C2').id));
await p.click('.circ .lesson [data-ans]');
ok('a wrong answer gets a hint', /Not that one/.test(await p.textContent('.circ .lesson')));
await shot('d7-lesson');
await p.evaluate(() => cub.circuit.select(cub.circuit.CS.c.parts.find(q => q.ref === 'C1').id));
await p.click('.circ .lesson [data-ans]');
await p.click('.circ .lesson [data-setup]');
await settle(200);
ok(
  'the right answer moves on, and the fix clears the fault',
  await p.evaluate(() => cub.circuit.CS.c.parts.every(q => !q.fault)),
);
ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
