// T7 helper: every circuit template's operating point, node by node, as JSON keyed by part reference and pin.
// Run once against the build before a change (DIST=old) and once after, then compare with test/t7-compare.mjs.
// Usage: DIST=<built app folder> node test/t7-snapshot.mjs out.json
import { writeFileSync } from 'fs';
import { open } from './browser.mjs';

const h = await open({ width: 1440, height: 950 }),
  { p } = h;
await p.evaluate(() => {
  window.confirm = () => true;
});
await p.click('[data-a="circuit"]');
await p.waitForSelector('.circ .pal button');
await p.click('[data-tools]');
await p.click('[data-tm="tpl"]');
await p.waitForSelector('dialog.tpls [data-t]');
const keys = await p.evaluate(() => [...document.querySelectorAll('dialog.tpls [data-t]')].map(b => b.dataset.t));
await p.keyboard.press('Escape');
const out = {};
for (const key of keys) {
  await p.evaluate(() => cub.circuit.CS.load({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] }, 'T7'));
  await p.click('[data-tools]');
  await p.click('[data-tm="tpl"]');
  await p.click(`dialog.tpls [data-t="${key}"]`);
  await p.waitForTimeout(150);
  out[key] = await p.evaluate(async () => {
    const c = cub.circuit.CS.c,
      ref = new Map(c.parts.map(q => [q.id, q.ref + (q.unit ?? '')]));
    try {
      const r = await cub.circuit.simOp(c);
      if (!r) return { error: 'no result' };
      const nodes = {};
      for (const [k, v] of Object.entries(r.op.nodes)) {
        const [id, pin] = k.split('.');
        nodes[`${ref.get(id) ?? id}.${pin}`] = +v.mean.toPrecision(7);
      }
      return { ok: r.op.ok, nodes };
    } catch (e) {
      return { error: String(e.message ?? e) };
    }
  });
}
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(`${keys.length} templates`);
await h.close();
