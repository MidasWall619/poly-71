// The Simulate window: every analysis against the bundled ngspice, tolerances, sweeps, validation, KiCad schematics, the service manual and SPICE export.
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
const tpl = async id => {
  await p.evaluate(() =>
    cub.circuit.CS.load({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] }, 'Test'),
  );
  await p.click('[data-tools]');
  await p.click('[data-tm="tpl"]');
  await p.click(`dialog.tpls [data-t="${id}"]`);
  await settle(400);
};
const W = 'dialog.simwin',
  tab = async t => {
    await p.click(`${W} [data-tab="${t}"]`);
    await settle(150);
  },
  run = async (done, ms = 180000) => {
    await p.click(`${W} [data-run]`);
    await p.waitForFunction(
      re => {
        const r = document.querySelector('dialog.simwin .sres');
        return r && new RegExp(re).test(r.textContent) && !r.querySelector('.prog');
      },
      done,
      { timeout: ms },
    );
    await settle(200);
    return p.textContent(`${W} .sres`);
  };
await p.evaluate(() => {
  window.confirm = () => true;
  localStorage.removeItem('kk.sim');
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await tpl('gain');
await p.click('[data-sim]');
await p.waitForSelector(W);
ok('the Simulate window has every analysis', (await p.locator(`${W} [data-tab]`).count()) === 7);
// operating point, both engines
await p.selectOption(`${W} [data-eng]`, 'both');
await tab('op');
let t = await run('Largest difference');
const opd = +(/Largest difference between the engines: ([\d.]+)%/.exec(t)?.[1] ?? 99);
ok('operating point agrees with ngspice in the browser', opd < 0.05, `${opd}%`);
await shot('s1-op');
// frequency response
await tab('ac');
t = await run('Largest difference');
const acd = +(/Largest difference between the engines: ([\d.]+) dB/.exec(t)?.[1] ?? 99);
ok('frequency response agrees with ngspice', acd < 0.01, `${acd} dB`);
ok(
  'and reads the gain and −3 dB corners',
  /Gain at 1 kHz [\d.-]+ dB/.test(t) && /Within 3 dB/.test(t),
  (/Gain at 1 kHz.*?\)/.exec(t) ?? [''])[0],
);
ok('the plot has cursors', (await p.locator(`${W} svg.splot`).count()) === 2);
const pb = await p.locator(`${W} .pl svg.splot`).boundingBox();
await p.mouse.click(pb.x + pb.width * 0.5, pb.y + pb.height * 0.5);
await settle(150);
ok('clicking places cursor A with a readout', /A\s+[\d.]+ k?Hz/.test(await p.textContent(`${W} .pl .sread`)));
await shot('s2-ac');
// noise
await tab('noise');
t = await run('Where it comes from');
ok(
  'noise totals and contributors',
  /Noise at the output/.test(t) && (await p.locator(`${W} ul.contrib li`).count()) >= 2,
  (/[\d.]+ µV/.exec(t) ?? [''])[0],
);
ok(
  'resistor noise matches ngspice',
  await p.evaluate(() =>
    /Resistors only \(ngspice\)/.test(document.querySelector('dialog.simwin .legend').textContent),
  ),
);
await shot('s3-noise');
// transient, our engine, with the spectrum
await p.selectOption(`${W} [data-eng]`, 'kk');
await tab('tran');
await p.check(`${W} [data-o="fft"]`);
t = await run('Spectrum');
ok('transient run draws the nets and a spectrum', (await p.locator(`${W} svg.splot`).count()) === 2);
await shot('s4-tran');
// transient with variable time steps, against the fixed-step run just made
{
  await p.check(`${W} [data-o="adaptive"]`);
  t = await run('Variable time steps:');
  ok('variable time steps run and say how many steps they kept', /Variable time steps: [\d,]+ kept/.test(t), t.slice(0, 200));
  await p.uncheck(`${W} [data-o="adaptive"]`);
}
// transient, ngspice overlay
await p.selectOption(`${W} [data-eng]`, 'both');
await p.uncheck(`${W} [data-o="fft"]`);
await p.fill(`${W} [data-o="dur"]`, '5');
await run('FurForm');
ok(
  'both engines overlay in the transient view',
  await p.evaluate(() => /\(ngspice\)/.test(document.querySelector('dialog.simwin .legend').textContent)),
);
// tolerances
await tab('mc');
await p.fill(`${W} [data-o="n"]`, '60');
await p.fill(`${W} [data-o="lo"]`, '140');
await p.fill(`${W} [data-o="hi"]`, '175');
t = await run('builds');
ok(
  'tolerance runs give the spread and the yield',
  /Expected range/.test(t) && /of 60 builds/.test(t),
  (/\d+ of 60 builds \([\d.]+%\)/.exec(t) ?? [''])[0],
);
await shot('s5-mc');
const t2 = await run('builds');
ok('the same seed gives the same result', t2 === t);
// sweep the plate resistor
await tab('sweep');
const rid = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.value === '100k').id);
await p.selectOption(`${W} [data-o="part"]`, rid);
await p.fill(`${W} [data-o="v0"]`, '47k');
await p.fill(`${W} [data-o="v1"]`, '470k');
await p.fill(`${W} [data-o="n"]`, '8');
await run('Gain at 1 kHz');
const sw = await p.evaluate(() => document.querySelectorAll('dialog.simwin svg.splot path').length);
ok('sweeping a part plots the net and the gain', sw >= 2);
await shot('s6-sweep');
// validation
await tab('val');
await p.uncheck(`${W} [data-o="all"]`);
t = await run('Note');
const vrow = await p.evaluate(() =>
  [...document.querySelectorAll('dialog.simwin table.stab tbody td')].map(x => x.textContent),
);
ok(
  'validation reports this circuit against ngspice',
  +vrow[1].replace('%', '') < 0.05 && +vrow[2].replace(' dB', '') < 0.01,
  vrow.slice(0, 3).join(' | '),
);
// export
const [dl] = await Promise.all([
  p.waitForEvent('download'),
  (async () => {
    await p.click(`${W} details.smore:nth-of-type(2) > summary`);
    await p.click(`${W} [data-ex="lt"]`);
  })(),
]);
const txt = readFileSync(await dl.path(), 'utf8');
ok(
  'LTspice export carries the tube model and the net names',
  /\.subckt TUBE1/.test(txt) && /pwr\(/.test(txt) && /\* {3}n\d+ = V1A? plate/.test(txt),
  dl.suggestedFilename(),
);
await p.click(`${W} [data-x]`);
// KiCad schematic
await p.evaluate(() =>
  cub.circuit.CS.load({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] }, 'K'),
);
await p.evaluate(
  s => cub.circuit.importText(s, 'gain.kicad_sch'),
  readFileSync('test/fixtures/gain.kicad_sch', 'utf8'),
);
await settle(800);
// a KiCad import opens its report; close it
ok('the import shows its report', !!(await p.$('dialog.irep')));
await p.keyboard.press('Escape');
const kc = await p.evaluate(() =>
  cub.circuit.CS.c.parts
    .map(q => `${q.kind}:${q.value}`)
    .sort()
    .join(' '),
);
ok(
  'a KiCad schematic imports with its supply',
  /triode:ECC83/.test(kc) && /dc:250V/.test(kc) && /res:68k/.test(kc) && /ecap:22u/.test(kc),
  kc,
);
const kop = await p.evaluate(async () => {
  const r = await cub.circuit.simOp(cub.circuit.CS.c);
  const v = cub.circuit.CS.c.parts.find(q => q.kind === 'triode');
  return r.op.parts[v.id].q['v:a'].mean;
});
ok('and simulates as drawn', kop > 120 && kop < 200, `plate ${kop.toFixed(1)} V`);
await shot('s7-kicad');
// service manual
await tpl('gain');
await p.click('[data-tools]');
await p.click('[data-tm="manual"]');
await p.waitForSelector('dialog.bsheet iframe.paper', { timeout: 180000 });
await settle(1200);
const man = await p.evaluate(() => document.querySelector('dialog.bsheet iframe').contentDocument.body.textContent);
ok(
  'the service manual has every section',
  [
    'Specifications',
    'Voltage chart',
    'Tube complement',
    'Waveforms',
    'Parts list',
    'Fault symptoms',
    'Troubleshooting',
  ].every(s => man.includes(s)),
  (/Voltage gain at 1 kHz[^)]*\)/.exec(man) ?? [''])[0],
);
ok('fault symptoms are simulated', /R\d+ resistor opens/.test(man));
await shot('s8-manual');
ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
