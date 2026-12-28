// The Circuit section: its own store and 3D engine, linked 2D and 3D, and kept apart from 3D Design.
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
p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const circ = () => p.evaluate(() => cub.circuit.CS.c),
  info = () => p.evaluate(() => cub.circuit.bench?.info() ?? []);
const settle = (ms = 500) => p.waitForTimeout(ms);
// an old design that carried a circuit moves it out
const design0 = await p.evaluate(() => ({ n: cub.S.doc.nodes.length }));
await p.evaluate(() => {
  const c = {
    parts: [{ id: 'old1', kind: 'res', ref: 'R1', value: '10k', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 }],
    wires: [],
    board: 'turret',
    follow: true,
    at: [0, 0, 0],
  };
  cub.S.set({ ...cub.S.doc, circuit: c });
});
await settle(400);
ok(
  'a circuit saved in an old design moves to the Circuit section',
  await p.evaluate(() => !cub.S.doc.circuit && cub.circuit.CS.c.parts.some(q => q.id === 'old1')),
);
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
ok(
  'Circuit is its own section',
  await p.evaluate(() => document.body.classList.contains('sec-circuit') && !document.querySelector('.circ').hidden),
);
ok(
  '3D Design tools are out of the way',
  !(await p.locator('#bar [data-a="sketch"]').isVisible()) && (await p.locator('#bar [data-a="tubes"]').isVisible()),
);
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-example]');
await settle(400);
await shot('c1-sheet');
let c = await circ();
ok(
  'the example preamp loads',
  c.parts.length === 16 && c.wires.length === 15,
  `${c.parts.length} parts, ${c.wires.length} wires`,
);
ok('the example has every pin connected', /Every pin is connected/.test(await p.textContent('.circ .insp')));
ok('it draws one symbol per part', (await p.locator('.circ .ink .p').count()) === 16);
await p.click('[data-view="3d"]');
await p.waitForFunction(() => (cub.circuit.bench?.count ?? 0) > 60, null, { timeout: 30000 });
await settle(900);
await shot('c2-3d');
let n3 = await info();
ok('the 3D build appears in the circuit engine', n3.length > 60, String(n3.length));
ok(
  'nothing went into 3D Design',
  await p.evaluate(
    n0 => cub.S.doc.nodes.length === n0 && !cub.S.doc.nodes.some(n => n.circ) && !cub.S.doc.circuit,
    design0.n,
  ),
);
ok(
  'the tube has glass and plates',
  n3.some(x => /^V1 12AX7: glass/.test(x.name)) && n3.some(x => /^V1 12AX7: plates/.test(x.name)),
);
ok(
  'turned parts are smooth',
  n3.find(x => /^V1 12AX7: glass/.test(x.name)).tris >= 900,
  String(n3.find(x => /^V1 12AX7: glass/.test(x.name)).tris),
);
ok(
  'the ground symbols share a ground bus',
  n3.some(x => x.group === 'bus'),
);
ok('every pin shows as a bead', (await p.evaluate(() => cub.circuit.bench.pins.length)) >= 25);
const lug = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    v = c.parts.find(q => q.ref === 'V1');
  return [cub.circuit.sockPin(v, 'a'), cub.circuit.sockPin(v, 'g'), cub.circuit.sockPin(v, 'k')].join();
});
ok('section A of a 12AX7 uses socket pins 6, 7 and 8', lug === '6,7,8', lug);
await p.evaluate(() => {
  const CS = cub.circuit.CS,
    c = CS.c;
  CS.set({ ...c, parts: c.parts.map(q => (q.ref === 'R1' ? { ...q, value: '220k' } : q)) });
});
await settle();
n3 = await info();
ok(
  'a value changed in the schematic renames the 3D part',
  n3.some(x => x.name.startsWith('R1 220k')) && !n3.some(x => x.name.startsWith('R1 68k')),
);
const bands = n3
  .filter(x => /^R1 .*: band[0-2]$/.test(x.name))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(x => x.color);
ok(
  'its colour bands read red red yellow',
  JSON.stringify(bands) === JSON.stringify(['#d42a1e', '#d42a1e', '#f2d21b']),
  JSON.stringify(bands),
);
// drag a part in 3D with the mouse
const r1 = () => p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.ref === 'R1'));
const at = await p.evaluate(() => {
  const b = cub.circuit.bench,
    c = cub.circuit.CS.c,
    id = c.parts.find(q => q.ref === 'R1').id,
    bx = b.groupBox(id),
    m = [(bx.min.x + bx.max.x) / 2, (bx.min.y + bx.max.y) / 2, 4.6],
    s = b.screen(m),
    r = b.canvas.getBoundingClientRect(),
    s2 = b.screen([m[0], m[1] + 15, m[2]]);
  return { x: r.left + s[0], y: r.top + s[1], x2: r.left + s2[0], y2: r.top + s2[1] };
});
const cam0 = await p.evaluate(() => cub.circuit.bench.cam.position.toArray().join()),
  pose = await p.evaluate(() => [
    cub.circuit.bench.cam.position.toArray(),
    cub.circuit.bench.controls.target.toArray(),
  ]);
await p.mouse.move(at.x, at.y);
await p.mouse.down();
for (let i = 1; i <= 8; i++) await p.mouse.move(at.x + ((at.x2 - at.x) * i) / 8, at.y + ((at.y2 - at.y) * i) / 8);
await p.mouse.up();
await settle();
ok(
  "dragging a part that isn't selected turns the view instead",
  (await p.evaluate(() => cub.circuit.bench.cam.position.toArray().join())) !== cam0,
);
await p.evaluate(([c, t]) => {
  const b = cub.circuit.bench;
  b.controls.enableDamping = false;
  b.cam.position.fromArray(c);
  b.controls.target.fromArray(t);
  b.controls.update();
  b.controls.enableDamping = true;
  b.draw();
}, pose);
await settle(800);
const at2 = await p.evaluate(() => {
  const b = cub.circuit.bench,
    c = cub.circuit.CS.c,
    id = c.parts.find(q => q.ref === 'R1').id,
    bx = b.groupBox(id),
    m = [(bx.min.x + bx.max.x) / 2, (bx.min.y + bx.max.y) / 2, 4.6],
    s = b.screen(m),
    r = b.canvas.getBoundingClientRect(),
    s2 = b.screen([m[0], m[1] + 15, m[2]]);
  return { x: r.left + s[0], y: r.top + s[1], x2: r.left + s2[0], y2: r.top + s2[1] };
});
Object.assign(at, at2);
await p.mouse.click(at.x, at.y);
await settle(300);
ok(
  'a click on a part in 3D selects it',
  (await p.evaluate(() => document.querySelector('.circ .insp h3')?.textContent)) === 'Resistor',
);
const b0 = await r1();
await p.mouse.move(at.x, at.y);
await p.mouse.down();
for (let i = 1; i <= 8; i++) await p.mouse.move(at.x + ((at.x2 - at.x) * i) / 8, at.y + ((at.y2 - at.y) * i) / 8);
await p.mouse.up();
await settle();
let b1 = await r1();
ok('dragging a part in 3D moves it in the schematic too', b1.y === b0.y - 5 && b1.x === b0.x, `y ${b0.y} → ${b1.y}`);
ok(
  'one drag is one undo step',
  await p.evaluate(() => {
    const CS = cub.circuit.CS,
      y = CS.c.parts.find(q => q.ref === 'R1').y;
    CS.undo();
    const back = CS.c.parts.find(q => q.ref === 'R1').y;
    CS.redo();
    return back !== y;
  }),
);
await p.keyboard.press('r');
await settle();
b1 = await r1();
ok('R turns the part picked in 3D', b1.r === (b0.r + 90) % 360, `${b0.r} → ${b1.r}`);
await p.keyboard.press('Control+d');
await settle();
c = await circ();
ok(
  'Ctrl+D copies it',
  c.parts.some(q => q.ref === 'R6' && q.value === '220k'),
  c.parts.map(q => q.ref).join(' '),
);
await p.keyboard.press('Delete');
await settle();
c = await circ();
ok('Delete removes the copy', !c.parts.some(q => q.ref === 'R6'));
await p.keyboard.press('Control+z');
await settle();
c = await circ();
ok(
  'undo brings it back',
  c.parts.some(q => q.ref === 'R6'),
);
await p.keyboard.press('Control+z');
await settle();
// wire two pins in 3D
const pins = await p.evaluate(() => {
  const b = cub.circuit.bench,
    c = cub.circuit.CS.c,
    r = b.canvas.getBoundingClientRect(),
    r5 = c.parts.find(q => q.ref === 'R5'),
    r3 = c.parts.find(q => q.ref === 'R3'),
    at = k => {
      const q = b.pins.find(x => x.key === k).at,
        s = b.screen(q);
      return [r.left + s[0], r.top + s[1]];
    };
  return { a: at(r5.id + '.a'), b: at(r3.id + '.a'), ida: r5.id, idb: r3.id };
});
const w0 = (await circ()).wires.length;
await p.mouse.click(...pins.a);
await settle(200);
await p.mouse.click(...pins.b);
await settle();
c = await circ();
ok(
  'clicking two pins in 3D wires them',
  c.wires.length === w0 + 1 &&
    c.wires.some(w => [w.a.part, w.b.part].sort().join() === [pins.ida, pins.idb].sort().join()),
);
await p.keyboard.press('Control+z');
await settle();
await p.click('.circ [data-labels]');
await settle(300);
ok('labels name each part in 3D', (await p.locator('.bench-over span').count()) >= 10);
await shot('c3-3d-labels');
await p.click('[data-view="both"]');
await settle(900);
await shot('c4-both');
ok(
  'Both shows the sheet and the 3D side by side',
  (await p.locator('.circ svg.board').isVisible()) && (await p.locator('.circ .v3 canvas').isVisible()),
);
await p.selectOption('[data-board]', 'pcb');
for (let i = 0; i < 40; i++) {
  await settle(500);
  n3 = await info();
  if (n3.some(x => x.group === 'cu')) break;
}
ok(
  'a circuit board shows its routed copper, not stand-in wires',
  n3.some(x => x.name === 'Circuit board') &&
    n3.filter(x => x.group === 'cu').length >= 3 &&
    !n3.some(x => x.group.startsWith('w:')),
  `${n3.filter(x => x.group === 'cu').length} copper pieces, ${n3.filter(x => x.group.startsWith('w:')).length} wires`,
);
await p.selectOption('[data-board]', 'chassis');
await settle(900);
await shot('c5-chassis');
await p.click('[data-view="2d"]');
await settle(300);
// place and wire by hand on the sheet
await p.click('[data-kind="res"]');
const box = await p.locator('.circ svg.board').boundingBox();
await p.mouse.click(box.x + 120, box.y + 120);
await p.keyboard.press('Escape');
await settle(200);
c = await circ();
const fresh = c.parts[c.parts.length - 1];
ok('clicking the sheet puts down a part', fresh.kind === 'res' && /^R\d+$/.test(fresh.ref), fresh.ref);
const atp = sel =>
    p.evaluate(q => {
      const r = document.querySelector(q).getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, sel),
  r4 = c.parts.find(q => q.ref === 'R4');
await p.mouse.click(...(await atp(`[data-pin="${fresh.id}.b"]`)));
await p.mouse.click(...(await atp(`[data-pin="${r4.id}.a"]`)));
await settle(200);
c = await circ();
ok(
  'clicking two pins on the sheet wires them',
  c.wires.some(w => [w.a.part, w.b.part].includes(fresh.id)),
);
await p.click('[data-kind="triode"]');
await p.mouse.click(box.x + 200, box.y + 650);
await p.keyboard.press('Escape');
c = await circ();
const vb = c.parts[c.parts.length - 1];
ok('a second 12AX7 section joins V1 as section B', vb.ref === 'V1' && vb.unit === 'B', `${vb.ref}${vb.unit}`);
await p.click('[data-view="3d"]');
await settle(900);
n3 = await info();
ok('both sections are one tube in 3D', n3.filter(x => /^V1 .*: glass$/.test(x.name)).length === 1);
await p.click('[data-netlist]');
await settle(200);
const net = await p.inputValue('.circ .net textarea');
ok('the netlist lists the tube on its nodes', /XV1A \S+ \S+ \S+ 12AX7/.test(net) && /RR4 BPLUS \S+ 100000/.test(net));
// leaving and coming back
await p.click('[data-a="design"]');
await settle(300);
ok(
  '3D Design comes back as it was',
  (await p.evaluate(
    n0 => !document.body.classList.contains('sec-circuit') && cub.S.doc.nodes.length === n0,
    design0.n,
  )) && (await p.locator('#bar [data-a="sketch"]').isVisible()),
);
await p.click('[data-a="circuit"]');
await settle(300);
await p.reload();
await p.waitForFunction(() => window.cub?.circuit?.CS, null, { timeout: 30000 });
await settle(1500);
ok(
  'the circuit and the section survive a reload',
  await p.evaluate(() => cub.circuit.CS.c.parts.length > 15 && document.body.classList.contains('sec-circuit')),
);
// inside each tube, stem leads run from the base pins up to the electrodes, coloured by net when Nets is on
await p.evaluate(() => cub.circuit.setView('3d'));
await p.waitForTimeout(1200);
const stems = async () =>
  p.evaluate(() =>
    cub.circuit.bench
      .info()
      .filter(x => / pin \d+ to the /.test(x.name))
      .map(x => `${x.name}|${x.color}`),
  );
const st0 = await stems();
ok(
  'each tube pin has a stem lead up to its electrode',
  st0.some(s => /to the plate/.test(s)) &&
    st0.some(s => /to the control grid/.test(s)) &&
    st0.some(s => /to the cathode/.test(s)),
  `${st0.length} stems`,
);
await p.click('[data-bynet]');
await p.waitForTimeout(800);
const st1 = await stems(),
  plate = st1.find(s => /to the plate, /.test(s));
ok("with Nets on, a used stem takes its net's colour", !!plate && !/#9aa0a6$/i.test(plate), plate);
await p.click('[data-bynet]');
await p.waitForTimeout(300);
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`${pass} passed ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
