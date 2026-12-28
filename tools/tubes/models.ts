// Reads the SPICE tube libraries in tools/tubes/lib into public/tubes/models.json: one flattened model per tube,
// with where it came from. npx esbuild tools/tubes/models.ts --bundle --platform=node --format=esm --outfile=scratch/tmodels.mjs && node scratch/tmodels.mjs
import { readFileSync, writeFileSync } from 'fs';
import { readLib, flatten, runner, type Flat } from '../../src/shared/tubemodel';
// best first: measured on a uTracer, then Next-Tube's measured fits, then Koren-style fits, then Leach's 1995 models
const SRC: [string, string, string][] = [
  [
    'utracer-reefman',
    'uTracer measurements by Derk Reefman and others, fitted with ExtractModel (2016)',
    'https://www.dos4ever.com/uTracer3/',
  ],
  ['next-tube-im', 'Next-Tube library by E. Karpov, updated by GaLeX (2023)', 'https://next-tube.com/'],
  ['next-tube-mc7', 'Next-Tube library for Micro-Cap by E. Karpov', 'https://next-tube.com/'],
  [
    'koren-suusimb',
    'Koren-model library compiled by S. Malcolm-Brown (2008), after Norman Koren',
    'https://www.normankoren.com/Audio/Tubemodspice_article.html',
  ],
  ['duncan-leach', "W. Marshall Leach models (1995), from Duncan Munro's collection", 'https://www.duncanamps.com/'],
];
const SKIP =
  /^(TRIODE|PENTODE\d?|TRIODEK|DIODEK|BTETRODED\w*|PENTHODE\w*|HEPTHODE\w*|DYNA_OUTPUT_XFRMR|PAT-.*|D1N\d+|.*XFRMR.*)$/;
const out: any[] = [];
let n = 0,
  bad = 0;
for (const [file, what, url] of SRC) {
  const lib = readLib(readFileSync(`tools/tubes/lib/${file}.lib`, 'latin1'), file);
  for (const k of lib.keys()) {
    if (SKIP.test(k)) continue;
    let f: Flat | null;
    try {
      f = flatten(lib, k);
      if (!f) continue;
      const r = runner(f),
        v = f.roles.map(x => (x === 'A' ? 200 : x === 'G2' ? 200 : x === 'G1' ? -1 : 0)),
        c = r.at(v);
      if (!c.every(isFinite) || f.roles.includes('?')) {
        bad++;
        continue;
      }
    } catch {
      bad++;
      continue;
    }
    const name = k.replace(/-K$|-M$/, '');
    out.push({
      id: `${file}:${k}`,
      name,
      lib: file,
      roles: f.roles,
      pins: f.pins,
      nodes: f.nodes,
      els: f.els,
      caps: f.caps,
      note: f.note
        .split('\n')
        .filter(l => !/^[-*=\s]*$/.test(l) && !/warrant|as is|risk|suitab/i.test(l))
        .slice(0, 6)
        .join('\n'),
    });
    n++;
  }
}
writeFileSync(
  'public/tubes/models.json',
  JSON.stringify({ sources: SRC.map(([id, what, url]) => ({ id, what, url })), models: out }),
);
console.log(
  n,
  'models',
  bad,
  'skipped',
  new Set(out.map(m => m.name.replace(/_(TRIODE|T|P|PT|F|C|L|D\d?|G3|OLD)$/, ''))).size,
  'tube types',
  (readFileSync('public/tubes/models.json').length / 1e6).toFixed(2),
  'MB',
);
