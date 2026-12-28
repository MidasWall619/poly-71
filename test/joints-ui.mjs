// Drives assemblies with a real mouse and keyboard: joining two parts at snapped spots, changing the joint type,
// typing values and limits, moving jointed parts (they keep to the joint), the parent carrying its child, animating,
// picking a joint from its badge, and deleting it.
import { open } from './browser.mjs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a, b, t = 1e-4) => Math.abs(a - b) <= t;
const nearV = (a, b, t = 1e-4) => a.every((x, i) => near(x, b[i], t));
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(300);
};
const nodes = () => p.evaluate(() => cub.S.doc.nodes.map(n => ({ id: n.id, pos: n.pos, q: n.q })));
const joint = () => p.evaluate(() => cub.S.doc.joints?.[0]);
const topCentre = id =>
  p.evaluate(id => {
    const n = cub.S.node(id),
      b = cub.S.built.get(id),
      f = b.faces.find(f => f.kind === 'flat' && f.n[2] > 0.99),
      THREE = cub.V.cam.position.constructor,
      v = new THREE(...f.c).applyQuaternion({ x: n.q[0], y: n.q[1], z: n.q[2], w: n.q[3], isQuaternion: true });
    v.x += n.pos[0];
    v.y += n.pos[1];
    v.z += n.pos[2];
    const s = cub.V.screen(v),
      r = cub.V.el.getBoundingClientRect();
    return [s.x + r.left, s.y + r.top];
  }, id);
const button = name => p.locator('#ctx button', { hasText: name }).first();
const box = async (label, v) => {
  const i = p.locator(`#opts input[aria-label="${label}"]`);
  await i.fill(String(v));
  await i.press('Enter');
  await settle(200);
};

await p.waitForFunction(() => document.body.dataset.thumbs === '1');
await p.evaluate(() => cub.Files.fresh());
await settle(500);
await cmd('box 20 20 10');
await p.keyboard.press('Escape');
await cmd('box 20 20 10');
await cmd('move 50 0 0');
await p.keyboard.press('Escape');
await settle(400);
let n = await nodes();
const [A, B] = n.map(x => x.id);
await p.evaluate(ids => cub.S.select(ids), [A, B]);
await settle(100);
ok('two parts picked offer a Joint', (await button('Joint').count()) === 1);
await button('Joint').click();
await settle(100);
// first the spot on the part that moves (B's top), then where it joins (A's top)
let s = await topCentre(B);
await p.mouse.move(...s);
await p.waitForTimeout(80);
ok('a face centre snaps', (await p.locator('.snapdot').getAttribute('data-t')) === 'Face centre');
await p.mouse.click(...s);
await settle(100);
ok('the bar asks for the second spot', /other part/.test(await p.locator('#ctx').innerText()));
s = await topCentre(A);
await p.mouse.move(...s);
await p.mouse.click(...s);
await settle(400);
n = await nodes();
let j = await joint();
ok('a rigid joint is made', j?.type === 'rigid' && j.a === A && j.b === B, JSON.stringify(j));
ok('B moves onto A, top face to top face', nearV(n[1].pos, [0, 0, 20]), JSON.stringify(n[1].pos));
ok('B is turned over to face A', near(Math.abs(n[1].q[1]), 1), JSON.stringify(n[1].q));
ok('the joint controls show', (await button('Hinge').count()) === 1);
await h.shot('j1');

// a hinge, turned to 45°, then limited to 30°
await button('Hinge').click();
await settle(200);
ok('it becomes a hinge', (await joint()).type === 'revolute');
await box('Angle', 45);
n = await nodes();
// B's quaternion: 45° about z after the half turn about y
const expect = [Math.sin(Math.PI / 8) * 0 + 0, Math.cos(Math.PI / 8), 0, 0];
void expect;
ok('typing 45° turns B', near((await joint()).v[0], 45) && !nearV(n[1].q, [0, 1, 0, 0]), JSON.stringify(n[1].q));
await box('Angle highest', 30);
ok('a limit of 30° pulls it back to 30°', near((await joint()).v[0], 30));
await box('Angle', 80);
ok('typing past the limit stops at it', near((await joint()).v[0], 30));

// moving B sideways: a hinge doesn't let it slide, so it stays on A
await p.evaluate(id => cub.S.select([id]), B);
await cmd('move 15 0 0');
n = await nodes();
ok('a hinged part cannot be slid off', nearV(n[1].pos, [0, 0, 20]), JSON.stringify(n[1].pos));
// moving A carries B along
await p.keyboard.press('Escape');
await p.evaluate(id => cub.S.select([id]), A);
await cmd('move 0 30 0');
n = await nodes();
ok(
  'moving A carries B with it',
  nearV(n[1].pos, [0, 30, 20]) && near((await joint()).v[0], 30),
  JSON.stringify(n[1].pos),
);
await p.keyboard.press('Escape');

// pick the joint from its badge; make it a slider and slide 12 mm
ok('the joint has a badge on the view', (await p.locator('.jbadge').count()) === 1);
await p.locator('.jbadge').click();
await settle(100);
await button('Slider').click();
await box('Distance', 12);
n = await nodes();
ok('a slider at 12 lifts B by 12', nearV(n[1].pos, [0, 30, 32]), JSON.stringify(n[1].pos));
// dragging B up and sideways by command: only the slide along the joint is kept
await p.evaluate(id => cub.S.select([id]), B);
await cmd('move 7 0 5');
n = await nodes();
ok(
  'moving a slider part keeps only the slide',
  nearV(n[1].pos, [0, 30, 37]) && near((await joint()).v[0], 17),
  JSON.stringify(n[1].pos),
);
await p.keyboard.press('Escape');

// animate, then stop: it moves while playing and comes back after
await p.locator('.jbadge').click();
await button('Animate').click();
await p.waitForTimeout(700);
const playing = (await nodes())[1].pos[2];
await h.shot('j2');
await button('Stop').click();
await settle(200);
ok('animating moves the part', !near(playing, 37, 0.01), String(playing));
ok('stopping puts it back', near((await nodes())[1].pos[2], 37));

// undo brings back the hinge; the design saves its joints
await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
await settle(200);
ok('undo goes back a step', (await joint()).type === 'slider' && near((await joint()).v[0], 12));
ok('joints save with the design', JSON.parse(await p.evaluate(() => JSON.stringify(cub.S.doc))).joints.length === 1);
await p.locator('.jbadge').click();
await button('Delete').click();
await settle(200);
ok(
  'deleting the joint leaves the parts where they are',
  !(await joint()) && nearV((await nodes())[1].pos, [0, 30, 32]),
);
const errs = h.errs.filter(x => !/favicon/.test(x));
ok('no page errors', !errs.length, errs.join(' | '));
await h.close();
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
