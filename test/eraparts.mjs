// Era parts, tube bases and CRTs with yokes, built in 3D.
import { open } from './browser.mjs';
const h = await open({ width: 1440, height: 900 });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? ' (' + x + ')' : ''}`);
};
const shots = process.env.SHOTS,
  shot = async n => {
    if (shots) await p.screenshot({ path: `${shots}/${n}.png` });
  };
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await p.click('[data-view="3d"]');
await p.waitForTimeout(500);
ok('the palette holds 32 parts', (await p.locator('.circ .pal button').count()) === 32);
const build = async (parts, board = 'turret') => {
  await p.evaluate(
    ([parts, board]) => {
      const c = {
        parts: parts.map(([kind, value, x, y], i) => ({
          id: 'p' + i + Math.random().toString(36).slice(2, 6),
          kind,
          ref: kind.toUpperCase() + i,
          value,
          x,
          y,
          r: 0,
          p3: [x * 3, -y * 3, 0],
          r3: 0,
        })),
        wires: [],
        board,
        follow: true,
        at: [0, 0, 0],
      };
      cub.circuit.CS.set(c);
    },
    [parts, board],
  );
  await p.waitForTimeout(1500);
  await p.evaluate(() => cub.circuit.bench.fit());
  await p.waitForTimeout(700);
  return p.evaluate(() => cub.circuit.bench.info().map(x => ({ name: x.name, ok: x.tris > 0 })));
};
const era = [
  ['ptx', '350-0-350 V, 6.3 V', -40, 0],
  ['vcap', '365p', -20, 0],
  ['relay', '12 V', -8, 0],
  ['hgsw', 'tilt', 2, 0],
  ['neon', 'NE-2', 10, 0],
  ['lamp', '#47', 18, 0],
  ['meter', '0-1 mA', 30, 0],
  ['fuse', '1 A', -30, 15],
  ['xtal', '7.000 MHz', -20, 15],
  ['selen', '130 V', -10, 15],
  ['canecap', '40+40+20u', 2, 15],
  ['tag', '4 lugs', 14, 15],
  ['triode', '2A3', 26, 15],
  ['pentode', '6AU6', 38, 15],
  ['triode', '6C4', 48, 15],
  ['tdiode', '80', 58, 15],
];
let n = await build(era, 'chassis');
ok(
  'every era part builds in 3D on a chassis',
  n.length > 60 && n.every(x => x.ok),
  n
    .filter(x => !x.ok)
    .map(x => x.name)
    .join(', '),
);
ok(
  'the chassis is a folded aluminium box',
  n.some(x => x.name === 'Aluminium chassis'),
);
ok(
  'a 2A3 gets a 4-pin base and a shouldered bulb',
  n.some(x => /^TRIODE12 2A3: base/.test(x.name)),
);
const sp = await p.evaluate(() => {
  const c = cub.circuit.CS.c,
    v = c.parts.find(q => q.value === '2A3'),
    m = c.parts.find(q => q.value === '6AU6');
  return [
    cub.circuit.sockPin(v, 'a'),
    cub.circuit.sockPin(v, 'g'),
    cub.circuit.sockPin(m, 'a'),
    cub.circuit.sockPin(m, 'g1'),
    cub.circuit.sockPin(m, 'k'),
  ].join();
});
ok('4-pin and 7-pin sockets map to the right pins', sp === '2,3,5,1,7', sp);
await shot('e1-era-3d');
const crts = [
  ['crt', '913', -60, 0],
  ['crt', '5BP1', -40, -25],
  ['crt', '10BP4', -40, 30],
  ['crt', '15GP22', 60, -40],
  ['crt', '17BP4', 60, 40],
  ['crt', '19in 114° black-and-white (1960s)', 0, 90],
  ['crt', 'Trinitron 13in (1968)', -20, 150],
  ['crt', '23ZP4', 100, 120],
];
n = await build(crts);
ok(
  'CRTs from 1937 to the 1990s build',
  n.every(x => x.ok) && crts.every((c, i) => n.some(x => x.name.startsWith(`CRT${i} `))),
  n
    .filter(x => !x.ok)
    .map(x => x.name)
    .join(', '),
);
ok(
  'magnetic CRTs get yokes',
  n.filter(x => /yoke shell$/.test(x.name)).length === 6,
  String(n.filter(x => /yoke shell$/.test(x.name)).length),
);
ok(
  'scope tubes get deflection plates, no yoke',
  n.some(x => /^CRT1 5BP1: deflection plates/.test(x.name)) && !n.some(x => /^CRT1 .*yoke/.test(x.name)),
);
ok(
  'early sets get an ion trap and focus coil',
  n.some(x => /^CRT2 10BP4: ion trap/.test(x.name)) && n.some(x => /^CRT2 10BP4: focus coil/.test(x.name)),
);
ok(
  'colour tubes get purity rings and convergence magnets',
  n.some(x => /^CRT3 15GP22: purity rings/.test(x.name)) && n.some(x => /^CRT3 15GP22: convergence/.test(x.name)),
);
ok(
  'an unlisted type is sized from its number',
  n.some(x => /^CRT7 23ZP4: face glass/.test(x.name)),
);
await shot('e2-crts-3d');
await p.evaluate(() => {
  const CS = cub.circuit.CS;
  CS.set({ ...CS.c, parts: CS.c.parts.slice(2, 3) });
});
await p.waitForTimeout(1200);
await p.evaluate(() => cub.circuit.bench.fit());
await p.waitForTimeout(700);
await shot('e3-10bp4');
await p.evaluate(() => {
  const CS = cub.circuit.CS;
  CS.set({ ...CS.c, parts: CS.c.parts.slice(0, 1).map(q => ({ ...q, value: '21AXP22' })) });
});
await p.waitForTimeout(1200);
await p.evaluate(() => cub.circuit.bench.fit());
await p.waitForTimeout(700);
await shot('e5-21axp22');
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(`${pass} passed ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
