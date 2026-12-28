// Tube physics and coil maths against a saved snapshot: every preset tube design and the default coil, with every
// figure they produce. Any change in a result shows up here, so refactoring can't quietly change the physics.
//   npx esbuild test/physics.ts --bundle --platform=node --format=esm --packages=external --outfile=test/out/physics.mjs && node test/out/physics.mjs
//   add --update to rewrite the snapshot after a deliberate change
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { physics } from '../src/shared/tubephys';
import { PRESETS } from '../src/shared/tubephys/presets';
import { DESIGN } from '../src/shared/tubephys/design';
import { sweep } from '../src/shared/tubephys/sweep';
import { senses } from '../src/shared/tubeenv';
import { ROOMS } from '../src/shared/tubeenv';
import { solve, DEFAULT } from '../src/shared/coil';

const FILE = 'test/fixtures/physics.snapshot.json';
const round = (x: unknown): unknown =>
  typeof x === 'number'
    ? Number.isFinite(x)
      ? +x.toPrecision(10)
      : String(x)
    : Array.isArray(x)
      ? x.map(round)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.entries(x)
              .filter(([, v]) => typeof v !== 'function')
              .map(([k, v]) => [k, round(v)]),
          )
        : x;

const out: Record<string, unknown> = {};
// each preset as the designer makes it: the default design with the preset's parts over it
const fromPreset = (p: any) => ({
  ...structuredClone(DESIGN),
  ...structuredClone(p),
  mw: { ...DESIGN.mw, ...(p.mw || {}) },
});
const designs: [string, any][] = [
  ['default', DESIGN],
  ...Object.entries(PRESETS).map(([k, v]) => [k, fromPreset(v[1])] as [string, any]),
];
for (const [name, d] of designs) {
  const p = physics(d);
  const curve = p.iv ? [0, 10, 50, 100, 250].map(v => p.iv!(v)) : null;
  const run = p.run ? p.run.at(p.run.roles.map((_, i) => [200, -2, 150, 0][i] ?? 0)) : null;
  const gain = p.ss ? sweep(p.ss, { rs: 1e3, rl: 1e5, cl: 20, lead: 20, tank: 0, q: 50 }) : null;
  const env = senses(d, ROOMS.room[1]);
  out[name] = round({ ...p, geo: p.geo, curve, run, gain, env });
}
out.coil = round(solve(DEFAULT));
const text = JSON.stringify(out, null, 1);
if (process.argv.includes('--update') || !existsSync(FILE)) {
  writeFileSync(FILE, text);
  console.log(`snapshot written: ${designs.length} designs`);
} else {
  const want = JSON.parse(readFileSync(FILE, 'utf8')),
    got = JSON.parse(text);
  let pass = 0,
    fail = 0;
  for (const k of Object.keys(want)) {
    const same = JSON.stringify(want[k]) === JSON.stringify(got[k]);
    same ? pass++ : fail++;
    if (!same) console.log(`FAIL ${k}: results differ from the snapshot`);
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
