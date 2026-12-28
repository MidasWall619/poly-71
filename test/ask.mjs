// Asking simple questions about components, answered from FurForm's own data.
import { open } from './browser.mjs';
const h = await open({ width: 1440, height: 900 });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? ' (' + x + ')' : ''}`);
};
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await p.click('.circ [data-ask]');
await p.waitForSelector('.circ .ask form input');
ok('the Ask panel opens with starter questions', (await p.locator('.circ .ask .chip').count()) >= 6);
const ask = async q => {
  const n = await p.locator('.circ .ask .a').count();
  await p.fill('.circ .ask form input', q);
  await p.press('.circ .ask form input', 'Enter');
  await p.waitForFunction(k => document.querySelectorAll('.circ .ask .a').length > k, n);
  return (await p.locator('.circ .ask .a').last().innerText()).replace(/\s+/g, ' ');
};
const cases = [
  ['What is a 6L6?', /6L6/, /Beam tetrode/i],
  ['pinout of 12AX7', /Section A plate pin 6/, /Section B grid pin 2/],
  ['what can replace an EL84', /6BQ5/, /Similar tubes/],
  ['max plate dissipation of the 300B', /36 W/],
  ['heater of a 12AU7', /12\.6 V/],
  ['compare 6V6 vs 6L6', /6V6\w* and 6L6/, /\|/],
  ['red violet yellow', /270 kΩ/],
  ['colour code for 4.7k', /yellow, violet, red/],
  ['resistor for an LED on 12 V', /1 kΩ|910|1\.0/],
  ['series resistor for a neon lamp on 120 V', /120 kΩ/],
  ['what is transconductance', /mA\/V/],
  ['which noval power pentodes are there', /EL84/],
  ['tell me about a selenium rectifier', /Selenium/i],
  ['what is a 10BP4', /10-inch round picture tube/, /Ion trap/],
  ['what is a grid leak', /DC path/],
  ['is the 813 safe', /voltages/],
  ['12 V and 20 mA', /600 Ω/],
];
for (const [q, ...want] of cases) {
  const a = await ask(q);
  ok(
    `"${q}"`,
    want.every(r => r.test(a)),
    a.slice(0, 140),
  );
}
const odd = await ask('why is the sky blue');
ok('an off-topic question says so plainly', /doesn't cover/.test(odd), odd.slice(0, 100));
await p.click('.circ .ask .chip >> nth=0');
await p.waitForTimeout(200);
ok('starter chips ask their question', /6L6/.test(await p.locator('.circ .ask .a').last().innerText()));
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-example]');
await p.waitForTimeout(300);
await p.evaluate(() => {
  const c = cub.circuit.CS.c;
  cub.circuit.select(c.parts.find(q => q.ref === 'V1').id);
});
const s = await ask('tell me about the selected part');
ok('it answers about the selected part', /12AX7/.test(s), s.slice(0, 100));
await p.keyboard.press('Escape');
await p.waitForTimeout(200);
ok('Escape closes the panel', !(await p.locator('.circ .ask').isVisible()));
if (process.env.SHOTS) {
  await p.click('.circ [data-ask]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: process.env.SHOTS + '/ask.png' });
}
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`${pass} passed ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
