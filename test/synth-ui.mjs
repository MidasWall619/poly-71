// The tube synthesizer's stage 0 in the app: a whole board imports with its report, sockets take a tube, switches
// change position, and a result names the parts it leaves out. Needs the handoff package (SYNTH, default test/synth/).
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { open } from './browser.mjs';

const H = process.env.SYNTH ?? join(import.meta.dirname, 'synth');
if (!existsSync(join(H, 'netlists'))) {
  console.log('synth-ui: the handoff package is not here; skipped.');
  process.exit(0);
}
let pass = 0,
  fail = 0;
const ok = (name, c, got = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? '  ok  ' : 'FAIL  '} ${name}${got !== '' ? `  (${got})` : ''}`);
};
const h = await open({ width: 1440, height: 950 }),
  { p } = h,
  errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');

// the biggest board: 1,666 parts
const big = readFileSync(join(H, 'netlists/01-02-tube-and-computer-boards.net'), 'utf8');
const t0 = Date.now();
await p.evaluate(s => cub.circuit.importText(s, '01-02-tube-and-computer-boards.net'), big);
await p.waitForSelector('dialog.irep', { timeout: 120000 });
const took = (Date.now() - t0) / 1000;
ok('board 01-02 imports and shows its report', true, `${took.toFixed(1)} s`);
const rep = await p.evaluate(() => {
  const d = document.querySelector('dialog.irep');
  return { text: d.textContent, socks: [...d.querySelectorAll('[data-sock]')].map(i => i.dataset.sock) };
});
ok('the report counts every part in the file', /1666 parts/.test(rep.text.replace(/\s+/g, ' ')), rep.text.slice(0, 80));
ok('the report asks for the tube in V1 and V2', rep.socks.join() === 'V1,V2', rep.socks.join());
await p.screenshot({ path: 'test/out/synth-report.png' });
await p.fill('dialog.irep [data-sock="V1"]', '12AX7');
await p.dispatchEvent('dialog.irep [data-sock="V1"]', 'change');
await p.fill('dialog.irep [data-sock="V2"]', '12AU7');
await p.dispatchEvent('dialog.irep [data-sock="V2"]', 'change');
const tubes = await p.evaluate(() =>
  cub.circuit.CS.c.parts.filter(q => q.ref === 'V1' || q.ref === 'V2').map(q => `${q.ref}${q.unit}:${q.value}`),
);
ok('choosing a tube fills every section of its socket', tubes.filter(t => /V1.:12AX7|V2.:12AU7/.test(t)).length === 6, tubes.join(' '));
await p.keyboard.press('Escape');
const counts = await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  return { parts: c.parts.filter(q => q.kind !== 'gnd').length, kinds: Object.keys(c.kinds ?? {}).length };
});
ok('the sheet holds the parts with their kinds', counts.parts >= 1666 && counts.kinds > 10, JSON.stringify(counts));
// the circuit survives a reload: the part kinds made for the import travel inside it
await p.waitForTimeout(400);
await p.reload();
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
const after = await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  return { parts: c.parts.filter(q => q.kind !== 'gnd').length, drawn: document.querySelectorAll('.circ svg.board g.p').length };
});
ok('it comes back after a reload, every part drawn', after.parts === counts.parts && after.drawn >= after.parts, JSON.stringify(after));

// a board with switches: board 21 has rotary switches, a two-pole toggle and the three-pad toggle
const b21 = readFileSync(join(H, 'netlists/21-oscillator-main-board.net'), 'utf8');
await p.evaluate(s => cub.circuit.importText(s, '21-oscillator-main-board.net'), b21);
await p.waitForSelector('dialog.irep');
const asks = await p.evaluate(() => /TOGGLE_3/.test(document.querySelector('dialog.irep').textContent));
ok('the report names the switch that needs its pin table', asks);
await p.keyboard.press('Escape');
const rot = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.sym === 'ROTARY_1P5T')?.id);
await p.evaluate(id => cub.circuit.select(id), rot);
await p.waitForSelector('select[data-pos]');
await p.selectOption('select[data-pos]', '2');
const knob = await p.evaluate(id => cub.circuit.CS.c.parts.find(q => q.id === id).knob, rot);
ok('a rotary switch changes position from the inspector', Math.abs(knob - 0.5) < 1e-9, knob);
await p.screenshot({ path: 'test/out/synth-switch.png' });

// the owner's pin table for the three-pad toggles, loaded from the File menu
const D = process.env.SYNTH_DATA ?? join(import.meta.dirname, 'synth-data'),
  pins = join(D, 'tables/switch-pins.csv');
if (existsSync(pins)) {
  await p.click('[data-file]');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-fm="pins"]')]);
  await chooser.setFiles(pins);
  await p.waitForTimeout(500);
  const t = await p.evaluate(() =>
    cub.circuit.CS.c.parts.filter(q => q.sym === 'TOGGLE_3').map(q => `${q.ref}:${q.contacts?.positions.join('/') ?? 'none'}`),
  );
  ok('a pin table loaded from the File menu gives the toggles their positions', t.length === 9 && t.every(x => !/none/.test(x)), t.slice(0, 3).join(' '));
}
ok('no page errors', !errors.length, errors.slice(0, 2).join(' | '));
console.log(`synth-ui: ${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
