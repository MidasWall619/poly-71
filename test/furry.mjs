import { open } from './browser.mjs';
import { readFileSync } from 'fs';
const h = await open();
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const cmd = async t => {
  await p.keyboard.type(t);
  await p.keyboard.press('Enter');
  await settle(250);
};
const q = f => p.evaluate(f);
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 90000 });
ok(
  'someone is home',
  await q(() => cub.S.doc.nodes.length === 13 && cub.S.doc.nodes.every(n => !cub.S.built.get(n.id).fatal)),
);
await q(() => cub.Files.fresh());
await settle(400);
for (const id of ['void', 'bear', 'fox', 'wolf', 'cat', 'bunny', 'sparkle']) {
  await q(() => cub.S.select([]));
  await cmd('fursona');
  await p.locator('dialog.studio [data-tab=saved]').click();
  await p.locator(`dialog.studio [data-preset][data-id=${id}]`).click();
  await p.locator('dialog.studio [data-do=fig]').click();
  await settle(500);
  const r = await q(() => ({
    n: cub.S.doc.nodes.length,
    sel: cub.S.sel.length,
    bad: cub.S.doc.nodes.filter(n => cub.S.built.get(n.id)?.fatal).length,
    low: Math.min(...cub.S.picked.map(n => cub.S.built.get(n.id).min[2] + n.pos[2])),
  }));
  ok(id + ' figure', r.bad === 0 && r.sel === (id === 'void' ? 8 : 7) && r.low > -1.5, JSON.stringify(r));
  await q(() => {
    cub.S.set({ ...cub.S.doc, nodes: [] });
  });
}
// your own sona, kept after a reload
await cmd('fursona');
await p.locator('dialog.studio .nm').fill('Biscuit');
await p.locator('dialog.studio [data-tab=head]').click();
await p.locator('dialog.studio [data-pick="ears:long"]').click();
await p.locator('dialog.studio [data-tab=marks]').click();
await p.locator('dialog.studio [data-pick="mark:spots"]').click();
await p.locator('dialog.studio [data-tab=body]').click();
await p.locator('dialog.studio input[data-custom]').fill('#44aa66');
await p.locator('dialog.studio [data-do=badge]').click();
await settle(900);
ok(
  'badge says the name',
  await q(
    () =>
      cub.S.doc.nodes.some(n => n.params.text === 'Biscuit') &&
      cub.S.doc.nodes.every(n => !cub.S.built.get(n.id).fatal),
  ),
);
const pos = await q(() => cub.S.doc.nodes.map(n => n.pos[0]));
await cmd('move 10 0 0');
ok(
  'stuck parts move together',
  (await q(() => cub.S.doc.nodes.map(n => n.pos[0]))).every((x, i) => Math.abs(x - pos[i] - 10) < 1e-6),
);
await cmd('copy');
ok(
  'a copy is its own bundle',
  await q(() => cub.S.doc.nodes.length === 8 && new Set(cub.S.doc.nodes.map(n => n.tie)).size === 2),
);
await cmd('delete');
await cmd('figure');
await settle(1500);
await q(() => {
  cub.S.doc.name = 'Biscuit';
});
const [d] = await Promise.all([p.waitForEvent('download'), cmd('export stl')]);
await d.saveAs('test/out/biscuit.stl');
ok('figure exports for printing', readFileSync('test/out/biscuit.stl').length > 1e6, d.suggestedFilename());
// fluff
await cmd('box 30 30 30');
const v = await q(() => cub.S.built.get(cub.S.sel[0]).volume);
await cmd('fluffy 4');
await cmd('marks stripes');
ok(
  'fluff is kept and leaves the solid alone',
  (await q(() => {
    const n = cub.S.picked[0];
    return n.fur.len === 4 && n.fur.mark === 'stripes' && !!cub.V.parts.get(n.id).fur;
  })) && v === (await q(() => cub.S.built.get(cub.S.sel[0]).volume)),
);
await cmd('fluffy 0');
ok('shaved', await q(() => !cub.S.picked[0].fur));
await p.keyboard.press('Control+z');
ok('undo regrows it', await q(() => cub.S.picked[0].fur?.len === 4));
await cmd('boop');
ok('boop', (await p.locator('.heart').count()) > 0);
// the engine can crash and come back
const before = await q(() => cub.S.doc.nodes.length);
await q(() => {
  const w = cub.S.w,
    f = w.onmessage;
  const id = cub.S.n + 1;
  const r = cub.S.call('build', { nodes: [], have: {} }).catch(() => {});
  f({ data: { id, crash: true, err: 'boom' } });
  return r;
});
await cmd('box 10 10 10');
await settle(800);
ok(
  'engine restarts and keeps building',
  (await q(() => {
    const n = cub.S.picked[0];
    return Math.abs(cub.S.built.get(n.id).volume - 1000) < 1e-6;
  })) && (await q(() => cub.S.doc.nodes.length)) === before + 1,
);
await p.waitForTimeout(700);
await p.reload();
await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
ok(
  'your critter is still here after a reload',
  await q(
    () =>
      getComputedStyle(document.documentElement).getPropertyValue('--fur').trim() === '#44aa66' &&
      /Biscuit/.test(document.querySelector('#pal button').ariaLabel),
  ),
);
console.log(h.errs.join('\n'));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exitCode = fail || h.errs.length ? 1 : 0;
