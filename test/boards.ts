// Every board of the owner's design package, loaded: each netlist imported, the owner's switch pin table applied,
// the owner's part numbers for each value applied, and the simulator built from the public data-sheet table plus the owner's value tables. Reports, per board, the
// parts with no model (and why) and the values still needed, and writes the full list of needed values to
// test/synth-data/values-still-needed.csv (private, git-ignored). Reads the private files at runtime; run by hand:
//   npx tsx test/boards.ts        (B=27 for one board, N=100 for a longer summary)
import { readdirSync, writeFileSync } from 'fs';
import { useKinds } from '../src/shared/circuit';
import { missing, resolve, kindFor } from '../src/shared/partdata';
import { Sim } from '../src/shared/sim';
import { lib, tubesOf, D, loadBoard } from './boardload';
const allNeed = new Map<string, { n: number; ex: string }>();
for (const f of readdirSync(D).filter(f => f.endsWith('.net')).filter(f => !process.env.B || f.startsWith(process.env.B))) {
  const { c, report, memProblems } = loadBoard(f);
  const nomodel = report.parts.filter((p: any) => p.as === 'nomodel');
  for (const x of memProblems) console.log('  memory:', x);
  useKinds(c.kinds);
  const need = missing(c, ['sim'], lib, (p: any) => ({ inValue: (k: string) => new RegExp(`\\d\\s*${k}\\b`).test(p.value.replace(/^\S+/, '')) }));
  for (const m of need) {
    const k = `${kindFor(m.part as any)}|${(m.part as any)?.value.split(/\s/)[0]}|${m.def.key}`;
    const e = allNeed.get(k) ?? { n: 0, ex: (m.part as any)?.ref };
    e.n++;
    allNeed.set(k, e);
  }
  let built = 'ok';
  const t0 = Date.now();
  try {
    const tubes = tubesOf(c);
    // DIAG=1: a build check only. Every value still missing is set to 1 in its own unit, to find program faults the
    // first missing value would hide. No result from such a run means anything.
    const data = resolve(c, lib);
    if (process.env.DIAG) for (const m of need) if (m.part) (data[m.part.id] ??= {})[m.def.key] = m.def.text ? '' : 1;
    if (process.env.DIAG) for (const p of c.parts) if (p.kind === 'pot' && !isFinite(parseFloat(p.value))) p.value = '10k ' + p.value;
    if (process.env.DIAG) for (const p of c.parts) if (p.kind === 'triode' && !p.value) p.value = '12AX7';
    const tubesNow = tubesOf(c);
    const sim = new Sim({ c, tubes: tubesNow, data });
    built = `ok ${(sim as any).n} nodes${(sim as any).sparse ? ' (sparse)' : ''}`;
    // OP=1: the operating point too (with DIAG, only to see that the solver gets through; the numbers mean nothing)
    if (process.env.OP) {
      const t1 = Date.now(),
        op = sim.op(0.05);
      built += `; operating point ${op.ok ? 'found' : 'NOT found'} in ${Date.now() - t1} ms, ${op.iters} iterations${op.ok ? '' : `${op.fromRun ? `; no steady state after ${(op.fromRun * 1e3).toFixed(0)} ms switched on` : ''}; still moving: ${(op.unsettled ?? []).join(', ')}`}`;
    }
  } catch (e: any) {
    built = 'FAIL ' + String(e.message).split('\n')[0].slice(0, 160);
  }
  console.log(f.padEnd(40), 'parts', String(c.parts.length).padStart(5), 'no model', String(nomodel.length).padStart(3), 'need', String(need.length).padStart(4), built, `${Date.now() - t0} ms`);
}
console.log('--- values still needed (kind|part|key: count)');
writeFileSync('test/synth-data/values-still-needed.csv', 'kind,part,value key,parts that need it,first reference\n' + [...allNeed].sort((a, b) => b[1].n - a[1].n).map(([k, e]) => [...k.split('|'), e.n, e.ex].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n');
for (const [k, e] of [...allNeed].sort((a, b) => b[1].n - a[1].n).slice(0, +(process.env.N ?? 60))) console.log(String(e.n).padStart(4), k, e.ex);
