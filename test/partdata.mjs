// Part data: with nothing filled in, every analysis refuses and lists what it needs; values entered (with a source) let it run.
// This suite starts WITHOUT the test fixture, the way a new user starts.
import { open } from './browser.mjs';
import { readFileSync } from 'fs';
const h = await open({ width: 1440, height: 950 }, { noFixture: true });
const { p } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x ? `  (${x})` : ''}`);
};
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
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
await p.evaluate(() => {
  window.confirm = () => true;
  localStorage.removeItem('kk.partdata');
  localStorage.removeItem('kk.partdata.seed');
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await tpl('gain');

// nothing is assumed: the operating point refuses, and says how many values it waits for
const need = await p.evaluate(() => cub.circuit.needs(['sim']));
ok(
  'a fresh circuit lists the values it needs',
  need.length >= 2,
  `${need.length}: ${need
    .slice(0, 4)
    .map(n => `${n.part}.${n.key}`)
    .join(', ')}`,
);
ok(
  'the supply asks for its output resistance',
  need.some(n => /^B/.test(n.part) && n.key === 'rsrc'),
);
ok(
  "the electrolytic's leakage comes from the shipped datasheet library, not a guess",
  !need.some(n => /^C/.test(n.part) && n.key === 'ileak') &&
    (await p.evaluate(() =>
      JSON.parse(localStorage.getItem('kk.partdata'))['ecap|22U'].ileak.src.startsWith('Vishay'),
    )),
);
const r0 = await p.evaluate(async () => {
  try {
    await cub.circuit.simOp(cub.circuit.CS.c, 60, 'test');
    return 'ran';
  } catch (e) {
    return `${e.message}|${e.list?.length}`;
  }
});
ok('the operating point refuses until filled', /needs \d+ values/.test(r0) && !r0.startsWith('ran'), r0);
await p.waitForSelector('dialog.needdata', { timeout: 5000 }).catch(() => {});
ok("asking for it directly opens the list of what's missing", (await p.locator('dialog.needdata').count()) === 1);
await p.evaluate(() => document.querySelector('dialog.needdata')?.close());
await settle(100);
await p.click('[data-volts]');
await settle(900);
const hint = await p.locator('.circ .hint').first().textContent();
ok('the status line says voltages wait for data', /wait for \d+ part value/.test(hint), hint);
ok('no voltage labels are drawn from assumed values', await p.evaluate(() => cub.circuit.opNow === null));

// an analysis the user starts opens the list of what's missing
await p.click('[data-sim]');
await p.waitForSelector('dialog.simwin');
await p.click('dialog.simwin [data-run]');
await p.waitForSelector('dialog.needdata', { timeout: 15000 }).catch(() => {});
const rows = await p.locator('dialog.needdata tr[data-i]').count();
ok('running an analysis opens the needs-data list', rows >= 2, `${rows} rows`);
ok(
  'each row says where to find the value',
  await p
    .locator('dialog.needdata tr[data-i] small')
    .first()
    .textContent()
    .then(t => t.length > 10),
);

// a value without a source is refused
const first = p.locator('dialog.needdata tr[data-i]').first();
await first.locator('[data-v]').fill('12');
await p.click('dialog.needdata [data-save]');
await settle(150);
ok(
  'a value with no source is refused',
  (await first.locator('[data-s]').getAttribute('aria-invalid')) === 'true' &&
    (await p.locator('dialog.needdata').count()) === 1,
);
await p.evaluate(() => document.querySelector('dialog.needdata')?.close());
await p.evaluate(() => document.querySelector('dialog.simwin')?.close());
await settle(200);

// the fill-in sheet: rows with a source import, rows without are left out
const fx = JSON.parse(readFileSync('test/fixtures/partdata.test.json', 'utf8')),
  rowsCsv = ['part type,applies to,value name,key,unit,value,source'];
for (const [k, e] of Object.entries(fx))
  for (const [key, v] of Object.entries(e))
    rowsCsv.push(
      [
        k,
        '',
        '',
        key,
        '',
        typeof v.v === 'string' ? `"${v.v.replace(/"/g, '""')}"` : v.v,
        key === 'tol' && k === 'res|*' ? '' : 'test sheet',
      ].join(','),
    );
const msg = await p.evaluate(async csv => (await cub.circuit.partdlg()).importSheet(csv), rowsCsv.join('\n'));
ok(
  'a filled sheet imports, leaving out rows without a source',
  /Imported \d+ values; left out 1 without/.test(msg),
  msg,
);
const lib = await p.evaluate(() => JSON.parse(localStorage.getItem('kk.partdata') ?? '{}'));
ok('imported values keep their source', lib['res|*']?.pmax?.src === 'test sheet' && !lib['res|*']?.tol);
await p.evaluate(() => cub.circuit.wantOp());
await p.waitForFunction(() => cub.circuit.opNow !== null, null, { timeout: 20000 }).catch(() => {});
const op = await p.evaluate(() => cub.circuit.opNow && Object.values(cub.circuit.opNow.op.nodes).map(n => n.mean));
ok(
  'with the data in, the operating point runs',
  !!op && op.some(v => v > 100),
  op ? op.map(v => v.toFixed(1)).join(' ') : 'none',
);

// the per-part Data section: values, sources and where they apply
const ck = await p.evaluate(() => cub.circuit.CS.c.parts.find(q => q.kind === 'ecap').id);
await p.evaluate(id => cub.circuit.select(id), ck);
await settle(500);
ok('a part shows its Data section', (await p.locator('.circ .insp table.pdata tr[data-k]').count()) >= 4);
const leakRow = p.locator('.circ .insp table.pdata tr[data-k="ileak"]');
ok(
  'the Data section shows the value and its source',
  (await leakRow.locator('[data-v]').inputValue()) !== '' &&
    (await leakRow.locator('[data-s]').inputValue()) === 'test sheet',
);
await leakRow.locator('[data-scope]').selectOption('part');
await leakRow.locator('[data-v]').fill('3');
await leakRow.locator('[data-s]').fill('measured, Fluke 87');
await leakRow.locator('[data-s]').press('Tab');
await settle(400);
const own = await p.evaluate(id => cub.circuit.CS.c.parts.find(q => q.id === id).data?.ileak, ck);
ok(
  'a measured value can belong to this part alone',
  own?.v === 3 && own?.src === 'measured, Fluke 87',
  JSON.stringify(own),
);

// tolerance runs use each part's own tolerance; a missing one refuses rather than guess
await p.evaluate(() => {
  const l = JSON.parse(localStorage.getItem('kk.partdata'));
  delete l['res|*'].tol;
  for (const k of Object.keys(l)) if (k.startsWith('res|')) delete l[k].tol;
  localStorage.setItem('kk.partdata', JSON.stringify(l));
});
const mc = await p.evaluate(async () => {
  const s = await cub.circuit.simclient();
  try {
    await s.simMonteCarlo(cub.circuit.CS.c, { n: 10, seed: 1 });
    return 'ran';
  } catch (e) {
    return e.list ? e.list.map(m => m.def.key).join(',') : e.message;
  }
});
ok('a tolerance run without resistor tolerances refuses', /tol/.test(mc), mc);

// spectrum vision asks for the room too
await p.evaluate(() => {
  const l = JSON.parse(localStorage.getItem('kk.partdata'));
  delete l['env|*'];
  localStorage.setItem('kk.partdata', JSON.stringify(l));
});
const em = await p.evaluate(() => cub.circuit.needs(['em']));
ok(
  'spectrum vision asks for the room',
  em.some(n => n.part === 'Room' && n.key === 'tamb') && em.some(n => n.part === 'Room' && n.key === 'wdia'),
);

// the engine itself refuses a part without its data, even if called directly
const direct = await p.evaluate(async () => {
  const s = await cub.circuit.simclient();
  const c = {
    ...cub.circuit.CS.c,
    parts: cub.circuit.CS.c.parts.map(q => (q.kind === 'dc' ? { ...q, value: '250V' } : q)),
  };
  const l = JSON.parse(localStorage.getItem('kk.partdata'));
  for (const k of Object.keys(l)) if (k.startsWith('dc|')) delete l[k];
  localStorage.setItem('kk.partdata', JSON.stringify(l));
  try {
    await s.simOp(c, 60, 'x');
    return 'ran';
  } catch (e) {
    return e.message;
  }
});
ok('removing the supply data stops the simulation again', /needs 1 value that isn't/.test(direct), direct);

ok('no page errors', errs.length === 0, errs.join(' | '));
console.log(`Part data: ${pass} passed, ${fail} failed`);
await h.close();
process.exit(fail ? 1 : 0);
