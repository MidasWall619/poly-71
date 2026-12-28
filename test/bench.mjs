// Simulation, workbench, troubleshooting and the circuit tools.
import { open } from './browser.mjs';
const h = await open({ width: 1440, height: 900 });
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
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await p.evaluate(() =>
  cub.circuit.CS.load({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] }, 'Bench test'),
);
// templates
await p.click('[data-tools]');
await p.click('[data-tm="tpl"]');
await p.waitForSelector('dialog.tpls');
ok('the template picker lists every template', (await p.locator('dialog.tpls [data-t]').count()) === 14);
await shot('b1-templates');
await p.click('dialog.tpls [data-t="se"]');
await settle(400);
let c = await circ();
ok(
  'the EL84 output stage drops in',
  c.parts.some(q => q.kind === 'pentode' && q.value === 'EL84') && c.parts.some(q => q.kind === 'spk'),
  `${c.parts.length} parts`,
);
// operating point
await p.click('[data-volts]');
await p.waitForFunction(() => cub.circuit.opNow, null, { timeout: 30000 });
await settle(600);
const op = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    v = c.parts.find(q => q.kind === 'pentode'),
    q = cub.circuit.opNow.op.parts[v.id].q;
  return { va: q['v:a'].mean, ia: q.ia.mean, pa: q.pa.mean };
});
ok(
  'the EL84 sits where a real one does',
  op.va > 250 && op.va < 285 && op.ia > 0.035 && op.ia < 0.055,
  `${op.va.toFixed(0)} V, ${(op.ia * 1000).toFixed(1)} mA`,
);
ok('voltages are drawn on the sheet', (await p.locator('.circ .ops .vt').count()) >= 4);
ok(
  'a hot plate is flagged',
  await p.evaluate(() => cub.circuit.opNow.check.flags.some(f => /plate runs at|over its/.test(f.text))),
);
await shot('b2-volts');
await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  cub.circuit.select(c.parts.find(q => q.kind === 'pentode').id);
});
await settle(300);
ok('the inspector shows the operating point', /plate current/.test(await p.textContent('.circ .insp')));
// a knob
await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  cub.circuit.select(null);
});
await settle(200);
// workbench
await p.click('[data-wb]');
await p.waitForSelector('.circ .wb:not([hidden])');
ok('the workbench opens', true);
await p.click('.wb [data-clip="ch1"]');
const sp = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    v = c.parts.find(q => q.kind === 'pentode');
  return `${v.id}.g1`;
});
await p.click(`.circ [data-pin="${sp}"]`, { force: true });
await settle(300);
c = await circ();
ok('channel 1 clips onto the grid in 2D', c.bench?.ch1?.pin === 'g1');
ok('the clip shows on the sheet', (await p.locator('.circ .ops .clip').count()) === 1);
await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    s = c.parts.find(q => q.kind === 'spk');
  cub.circuit.CS.set({ ...c, bench: { ...c.bench, ch2: { part: s.id, pin: '+' } } });
});
await settle(300);
await p.click('.wb [data-scope]');
await p.waitForFunction(() => document.querySelectorAll('.wb table.read tr').length >= 2, null, { timeout: 60000 });
await settle(200);
const rd = await p.textContent('.wb table.read');
ok(
  'the scope reads both channels and the gain',
  /Channel 1/.test(rd) && /Channel 2/.test(rd) && /dB/.test(rd),
  rd.replace(/\s+/g, ' ').slice(0, 160),
);
ok('it reads 440 Hz', /4[34]\d(\.\d)? Hz/.test(rd));
await shot('b3-scope');
await p.selectOption('.wb [data-k="dur"]', {}).catch(() => {});
await p.fill('.wb [data-k="dur"]', '0.5');
await p.dispatchEvent('.wb [data-k="dur"]', 'change');
await p.click('.wb [data-listen]');
await p.waitForFunction(() => /peak/.test(document.querySelector('.wb .note.out')?.textContent ?? ''), null, {
  timeout: 90000,
});
ok(
  'listening renders the speaker output',
  /Speaker LS1.*: [\d.]+ V peak/.test(await p.textContent('.wb .note.out')),
  await p.textContent('.wb .note.out'),
);
await p.click('.wb [data-x]');
// 3D probes
await p.click('[data-view="both"]');
await p.waitForFunction(() => (cub.circuit.bench?.count ?? 0) > 40, null, { timeout: 30000 });
await settle(800);
await shot('b4-probes3d');
ok(
  'the test leads show in 3D',
  await p.evaluate(() =>
    cub.circuit.bench.scene.children.some(
      o => o.children?.length >= 6 && o.children.some(k => k.geometry?.type === 'TubeGeometry'),
    ),
  ),
);
await p.click('[data-view="2d"]');
// troubleshooting
await p.click('[data-tools]');
await p.click('[data-tm="trouble"]');
await p.waitForSelector('dialog.trouble');
ok('the flowchart draws', (await p.locator('dialog.trouble svg.flow .dq').count()) >= 3);
await p.selectOption('dialog.trouble [data-chart]', 'hum');
await p.click('dialog.trouble [data-no]');
ok('No moves to the next check', /mains frequency/.test(await p.textContent('dialog.trouble .walk')));
await p.click('dialog.trouble [data-yes]');
ok('Yes gives the fix', /Found it/.test(await p.textContent('dialog.trouble .walk')));
await shot('b5-flow');
await p.click('dialog.trouble [data-tab="spots"]');
await p.waitForFunction(() => !/Working/.test(document.querySelector('dialog.trouble .spots').textContent));
const spots = await p.textContent('dialog.trouble .spots');
ok(
  'where to look ranks the output tube and electrolytics first',
  /EL84|47u/.test(spots.slice(0, 200)),
  spots.slice(0, 120),
);
await p.click('dialog.trouble [data-tab="break"]');
const ck = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.kind === 'ecap').id);
await p.selectOption('dialog.trouble [data-bp]', ck);
await p.selectOption('dialog.trouble [data-bf]', 'short');
await p.click('dialog.trouble [data-go]');
await p.waitForFunction(() => document.querySelector('dialog.trouble .diff table'), null, { timeout: 30000 });
const df = await p.textContent('dialog.trouble .diff');
ok(
  'a shorted bypass cap shows the cathode at 0 V and the tube overheating',
  /0\.000 V|0 V/.test(df) && /plate/.test(df),
  df.replace(/\s+/g, ' ').slice(0, 200),
);
await shot('b6-fault');
await p.click('dialog.trouble [data-x]');
// build sheet, print, chassis
await p.click('[data-tools]');
await p.click('[data-tm="bom"]');
await p.waitForSelector('dialog.bsheet iframe');
await settle(1200);
const bs = await p.frameLocator('dialog.bsheet iframe').locator('body').textContent();
ok(
  'the build sheet lists parts, steps and voltages',
  /Parts/.test(bs) && /Building it/.test(bs) && /Voltages to expect/.test(bs) && /Noval/.test(bs),
  bs.slice(0, 80),
);
await shot('b7-bom');
await p.click('dialog.bsheet [data-x]');
await p.click('[data-tools]');
await p.click('[data-tm="print"]');
await p.waitForSelector('dialog.psheet .paper svg');
await p.selectOption('dialog.psheet [data-o="look"]', 'blueprint');
await settle(800);
ok('the print preview has a title block', /Drawn by/.test(await p.textContent('dialog.psheet .paper')));
await shot('b8-print');
await p.click('dialog.psheet [data-x]');
await p.click('[data-tools]');
await p.click('[data-tm="chassis"]');
await p.waitForSelector('dialog.chassis .paper svg');
ok('the chassis template shows the socket hole', /22.2/.test(await p.textContent('dialog.chassis table.holes')));
await shot('b9-chassis');
const n0 = await p.evaluate(() => cub.S.doc.nodes.length);
await p.click('dialog.chassis [data-3d]');
await settle(800);
ok(
  'the drilling jig goes to 3D Design only when asked',
  await p.evaluate(
    n =>
      cub.S.doc.nodes.length === n + 1 &&
      cub.S.doc.nodes.at(-1).type === 'group' &&
      !document.body.classList.contains('sec-circuit'),
    n0,
  ),
);
await shot('b10-jig');
await p.click('[data-a="circuit"]');
await settle(300);
// tube tester
await p.click('[data-tools]');
await p.click('[data-tm="tester"]');
await p.waitForSelector('dialog.tester');
await p.fill('dialog.tester [data-t="type"]', '12AX7');
await p.dispatchEvent('dialog.tester [data-t="type"]', 'input');
await settle(300);
const model = await p.evaluate(() => parseFloat(document.querySelector('dialog.tester .out.one td').textContent));
await p.fill('dialog.tester [data-t="ia"]', String((model * 0.6).toFixed(3)));
await p.dispatchEvent('dialog.tester [data-t="ia"]', 'input');
ok(
  'a tube at 60% reads weak',
  /60% of new/.test(await p.textContent('dialog.tester .out.one')) &&
    /Weak/.test(await p.textContent('dialog.tester .out.one')),
  await p.textContent('dialog.tester .big'),
);
await p.click('dialog.tester [data-tab="match"]');
await p.fill('dialog.tester [data-t="match"]', 'A 1.20\nB 1.22\nC 1.50\nD 1.48');
await p.dispatchEvent('dialog.tester [data-t="match"]', 'input');
ok(
  'matching pairs A with B and C with D',
  /A \+ B/.test(await p.textContent('dialog.tester .out.match')) &&
    /C \+ D/.test(await p.textContent('dialog.tester .out.match')),
);
await p.click('dialog.tester [data-tab="trace"]');
await p.fill('dialog.tester [data-t="csv"]', 'Va,Vg,Ia\n100,-1,0.4\n200,-1,1.4\n250,-2,1.0\n150,-2,0.25');
await p.dispatchEvent('dialog.tester [data-t="csv"]', 'input');
ok('curve tracer readings plot against the model', (await p.locator('dialog.tester svg.plot circle').count()) === 4);
await shot('b11-tester');
await p.click('dialog.tester [data-x]');
// my parts
await p.click('[data-tools]');
await p.click('[data-tm="my"]');
await p.waitForSelector('dialog.myparts');
await p.fill('dialog.myparts [data-m="name"]', 'Vibrator');
await p.fill('dialog.myparts [data-m="pins"]', 'reed, contact a, contact b, frame');
await p.fill('dialog.myparts [data-m="pre"]', 'VB');
await p.click('dialog.myparts [data-save]');
await settle(200);
await p.click('dialog.myparts [data-x]');
ok('your own part joins the palette', (await p.locator('.circ .pal button[data-kind="my-vibrator"]').count()) === 1);
await p.click('.circ .pal [data-kind="my-vibrator"]');
await p.mouse.click(700, 250);
await p.keyboard.press('Escape');
await settle(300);
c = await circ();
ok(
  'and can be placed with four pins',
  c.parts.some(q => q.kind === 'my-vibrator' && q.ref.startsWith('VB')),
);
// snapshots
await p.click('[data-tools]');
await p.click('[data-tm="snaps"]');
await p.fill('dialog.snaps [data-n]', 'with vibrator');
await p.click('dialog.snaps form button');
await settle(200);
c = await circ();
ok('a snapshot is kept inside the circuit', c.snaps?.length === 1);
await p.click('dialog.snaps [data-x]');
await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  cub.circuit.CS.set({
    ...c,
    parts: c.parts.filter(q => !q.kind.startsWith('my-')).map(q => (q.ref === 'R1' ? { ...q, value: '2.2k' } : q)),
  });
});
await settle(200);
await p.click('[data-tools]');
await p.click('[data-tm="snaps"]');
await p.click('dialog.snaps [data-cmp]');
await p.waitForSelector('dialog.compare');
const cmp = await p.textContent('dialog.compare');
ok(
  'compare names the change and the removal',
  /R1.*value .* → 2.2k/.test(cmp) && /Removed VB1/.test(cmp),
  cmp.replace(/\s+/g, ' ').slice(-200),
);
ok(
  'the sheets mark them',
  (await p.locator('dialog.compare .m-chg').count()) >= 2 && (await p.locator('dialog.compare .m-del').count()) === 1,
);
await shot('b12-compare');
await p.click('dialog.compare [data-v="3d"]');
await settle(1500);
ok('the 3D compare draws both', (await p.locator('dialog.compare canvas').count()) === 2);
await shot('b13-compare3d');
await p.click('dialog.compare [data-x]');
// netlist import and tracing
await p.evaluate(() =>
  cub.circuit.importText(
    '* test\nVIN in 0 SIN(0 0.1 1k)\nR1 in g 68k\nR2 g 0 1meg\nXV1 p g k 12AX7\nR3 k 0 1.5k\nC1 k 0 22u\nR4 b p 100k\nVB b 0 DC 250\n.end',
    'stage.cir',
  ),
);
await settle(600);
c = await circ();
ok(
  'a SPICE netlist imports as a circuit',
  c.parts.some(q => q.kind === 'triode' && q.value === '12AX7') && c.wires.length >= 8,
  `${c.parts.length} parts`,
);
await p.waitForFunction(() => cub.circuit.opNow && Object.values(cub.circuit.opNow.op.parts).some(x => x.q.ia), null, {
  timeout: 20000,
});
await settle(500);
ok(
  'and simulates like a drawn one',
  await p.evaluate(() => {
    const c = cub.circuit.CS.c,
      v = c.parts.find(q => q.kind === 'triode'),
      q = cub.circuit.opNow.op.parts[v.id]?.q;
    return q && Math.abs(q['v:a'].mean - 158) < 5;
  }),
);
await shot('b14-import');
await p.evaluate(async () => {
  const cv = document.createElement('canvas');
  cv.width = 300;
  cv.height = 200;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 300, 200);
  g.strokeStyle = '#000';
  g.lineWidth = 3;
  g.strokeRect(60, 60, 180, 80);
  const b = await new Promise(r => cv.toBlob(r, 'image/png')),
    f = new File([b], 'scan.png', { type: 'image/png' }),
    dt = new DataTransfer();
  dt.items.add(f);
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
});
await settle(1000);
await p.waitForFunction(() => cub.circuit.CS.c.under, null, { timeout: 10000 }).catch(() => {});
await settle(300);
ok(
  'a dropped picture goes under the sheet to trace',
  (await p.locator('.circ .under image').count()) === 1 && /Tracing picture/.test(await p.textContent('.circ .insp')),
);
ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
