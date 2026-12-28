// Loads a board of the owner's design package the way the board report does: the netlist imported, the owner's switch
// pin table, part numbers, values by reference, tube choices and memory images applied, and the library made from
// the public data-sheet table plus the owner's value tables. Every file is private and read at runtime.
import { readFileSync, readdirSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { importNetlist } from '../src/shared/netimport';
import { DEFS, type Library } from '../src/shared/partdata';
import { readSpecs, readValueTable, specLibrary, type SpecRow } from '../src/shared/specs';
import { applyMemoryImages, applyPartNumbers, applyPartValues, applyPinTable } from '../src/shared/pintables';
import SPECS from '../src/shared/specs/part-values.json';
import { modelLibrary } from '../src/shared/modelfiles';
import type { Circuit } from '../src/shared/circuit';

// tube curve models from the app's catalogue file (the first model filed under each tube's name)
const MODELS = JSON.parse(readFileSync('public/tubes/models.json', 'utf8')).models as { name: string; roles: string[] }[];
export const tubesOf = (c: any) => {
  const out: Record<string, any> = {};
  for (const p of c.parts)
    if (/triode|pentode|tdiode/.test(p.kind) && p.value) {
      const m = MODELS.find(x => x.name.toUpperCase() === p.value.toUpperCase() && (p.kind === 'pentode') === x.roles.includes('G2'));
      out[p.value.toUpperCase()] = { name: p.value, flat: m ? { ...m } : null };
    }
  return out;
};
export const isTube = (n: string) => (/^(12A[XUT]7|ECC8[1-3]|6SN7|6SL7)\b/i.test(n) ? ('triode' as const) : null);
export const D = 'test/synth/netlists/', T = 'test/synth-data/tables/';
export const lib: Library = { ...specLibrary([...(SPECS as SpecRow[]), ...readSpecs(readFileSync(T + 'part-values.csv', 'utf8')), ...readSpecs(readFileSync(T + 'board-27-part-values.csv', 'utf8'))]).lib };
// the filled value table, where there is one (FILLED=path)
for (const filledPath of [process.env.FILLED ?? 'test/synth-data/tables/values-filled.csv', 'test/synth-data/tables/values-approx.csv']) if (existsSync(filledPath)) {
  const fv = readValueTable(readFileSync(filledPath, 'utf8'), DEFS as never);
  for (const [k, e] of Object.entries(fv.lib)) lib[k] = { ...(lib[k] ?? {}), ...e };
  console.log(`${filledPath.split('/').pop()}: ${fv.used} values used, ${fv.skipped.length} rows not used`);
  if (process.env.SKIPPED) for (const x of fv.skipped) console.log('  not used:', x);
}
// makers' model files in the data batch (only the LM13700's may be copied, so it is the one there)
{
  const ml = modelLibrary([{ name: 'LM13700.MOD', text: readFileSync('test/synth-data/models/LM13700.MOD', 'latin1') }]);
  for (const [k, e] of Object.entries(ml.lib)) lib[k] = { ...(lib[k] ?? {}), ...e };
}
// the memory images, with their table
const memTable = readFileSync('test/synth-data/wiring/memory-chips.csv', 'utf8'),
  memFiles = readdirSync('test/synth/memory-images')
    .filter(f => f.endsWith('.bin'))
    .map(f => {
      const bytes = new Uint8Array(readFileSync('test/synth/memory-images/' + f));
      return { name: f, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
    });
const pinTab = readFileSync(T + 'switch-pins.csv', 'utf8'),
  pnTab = readFileSync(T + 'furform-part-data-needed.csv', 'utf8');

/** One board, loaded; memory problems and the import's report come with it. */
export function loadBoard(f: string): { c: Circuit; report: any; memProblems: string[] } {
  const r = importNetlist(readFileSync(D + f, 'utf8'), isTube) as any;
  const nomodel = r.report.parts.filter((p: any) => p.as === 'nomodel');
  let c = r.c;
  c = applyPinTable(c, pinTab, 'switch-pins.csv').c;
  c = applyPartNumbers(c, pnTab).c;
  c = applyPartValues(c, readFileSync(T + 'select-values.csv', 'utf8')).c;
  if (existsSync(T + 'tube-choice.csv')) c = applyPartValues(c, readFileSync(T + 'tube-choice.csv', 'utf8')).c;
  const mem = applyMemoryImages(c, memTable, memFiles);
  c = mem.c;
  return { c, report: r.report, memProblems: mem.problems };
}
