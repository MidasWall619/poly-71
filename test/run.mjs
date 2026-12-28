// npm test: checks every shape against its textbook volume, then drives the built app with a real mouse and keyboard.
// Needs Google Chrome. Set CHROME to its path if it isn't at /usr/bin/google-chrome.
import { execFileSync } from 'child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
mkdirSync('test/out', { recursive: true });
// ONLY=embroidery,embroidery-ui npm test runs just those (and builds the app only if a UI test is among them).
// The release runs everything.
const only = (process.env.ONLY || '').split(',').filter(Boolean),
  want = t => !only.length || only.includes(t);
const sh = (c, a) =>
  execFileSync(c, a, {
    maxBuffer: 1e8,
    stdio: ['ignore', 'pipe', 'inherit'],
    shell: process.platform === 'win32',
  }).toString();
sh('npx', [
  'esbuild',
  'test/geometry.ts',
  '--bundle',
  '--platform=node',
  '--format=esm',
  '--packages=external',
  '--outfile=test/out/geometry.mjs',
  '--log-level=warning',
]);
const g = want('geometry') ? sh('node', ['test/out/geometry.mjs']) : '';
const good = (g.match(/✓/g) || []).length,
  bad = g.split('\n').filter(l => l.includes('✗'));
if (want('geometry')) console.log(`Geometry: ${good} volumes exact, ${bad.length} wrong`);
bad.forEach(l => console.log(l));
if (bad.length) process.exit(1);
for (const [t, extra] of [
  ['trace', []],
  ['constraints', ['--packages=external']],
  ['history', ['--packages=external']],
  ['drawdims', ['--packages=external']],
  ['motion', ['--packages=external']],
  ['photo', ['--packages=external']],
  ['freehand', ['--packages=external']],
  ['depth', ['--packages=external']],
  ['patternlib', ['--packages=external']],
  ['embroidery', ['--packages=external']],
  ['refs', ['--packages=external']],
  ['meshround', ['--packages=external']],
  ['loftguide', ['--packages=external']],
  ['pattern', ['--packages=external']],
  ['joints', ['--packages=external']],
  ['maker', ['--packages=external', '--external:*?url']],
  ['mechparts', ['--packages=external', '--external:*?url']],
  ['mechparts2', ['--packages=external', '--external:*?url']],
  ['physics', ['--packages=external']],
  ['build3d', ['--packages=external']],
  ['synth', ['--packages=external']],
  ['chips', ['--packages=external']],
]) {
  if (!want(t)) continue;
  sh('npx', [
    'esbuild',
    `test/${t}.ts`,
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=test/out/${t}.mjs`,
    '--log-level=warning',
    ...extra,
  ]);
  writeFileSync(`test/out/${t}.mjs`, readFileSync(`test/out/${t}.mjs`, 'utf8').replace(/^.*wasm\?url.*$/gm, ''));
  let o;
  try {
    o = sh('node', ['--max-old-space-size=6000', `test/out/${t}.mjs`]);
  } catch (e) {
    o = String(e.stdout);
    process.exitCode = 1;
  }
  console.log(
    t + ':',
    o
      .split('\n')
      .filter(l => /FAIL|passed/.test(l))
      .join('\n'),
  );
}
sh('npx', [
  'esbuild',
  'test/partfixture.ts',
  '--bundle',
  '--platform=node',
  '--format=esm',
  '--packages=external',
  '--outfile=test/out/partfixture.mjs',
  '--log-level=warning',
]);
if (want('partfixture'))
  console.log(sh('node', ['test/out/partfixture.mjs', 'test/fixtures/partdata.test.json']).trim());
const UI = [
  'makerlib-ui',
  'viewturn-ui',
  'transform-ui',
  'spacemouse-ui',
  'synth-ui',
  'solids-and-handles',
  'sketch-and-files',
  'constraints-ui',
  'sketch-tools',
  'history-ui',
  'joints-ui',
  'contact-ui',
  'curves-ui',
  'loftsweep-ui',
  'meshround-ui',
  'pattern-ui',
  'patternlib-ui',
  'embroidery-ui',
  'refs-ui',
  'section-ui',
  'drawing-ui',
  'motion-ui',
  'scan-ui',
  'furry',
  'touch',
  'tracing',
  'workshop',
  'library',
  'circuits',
  'schematic',
  'eraparts',
  'ask',
  'bench',
  'bench2',
  'simulate',
  'emvision',
  'partdata',
  'books',
];
if (UI.some(want)) sh('npx', ['vite', 'build']);
for (const t of UI.filter(want)) {
  let out;
  try {
    out = sh('node', [`test/${t}.mjs`]);
  } catch (e) {
    out = String(e.stdout);
    process.exitCode = 1;
  }
  console.log(
    t + ':',
    out
      .trim()
      .split('\n')
      .filter(l => /FAIL|passed|PAGE|rror/.test(l))
      .join('\n'),
  );
}
