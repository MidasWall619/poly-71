// Photos to 3D without the mat: 48 handheld photos (three circles of 16, tilted and shifted a little as a hand
// would) of a patterned cylinder on a plain table, ray-traced with test/photoscene.ts. Checks the cameras are found
// where they really were, the floor and up direction, and that the solid comes out at its true size. Also that a
// plain object, with nothing to match, is turned away with a clear reason.
// The photos are kept in test/out/free (PNG too, for the browser test scan-ui.mjs).
import { photo, handheld, png } from './photoscene';
import { MATS } from '../src/shared/photo/mat';
import { scan } from '../src/shared/photo/scan';
import { centre } from '../src/shared/photo/camera';
import { nearestRotation } from '../src/shared/photo/linalg';
import { volume, watertight } from '../src/shared/photo/carve';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
mkdirSync('test/out/free', { recursive: true });

const W = 1200,
  H = 900,
  lens = { f: 1050, w: W, h: H, k1: 0, k2: 0 },
  cyl = { t: 'cyl', c: [0, 0, 0], r: 22, z0: 0, z1: 55, col: [120, 200, 110] },
  cams = handheld(16, [15, 35, 58], 190, lens, [0, 0, 26], 11);
const t0 = performance.now();
const photos = cams.map((c, i) => {
  const f = `test/out/free/cyl-${i}.bin`;
  if (existsSync(f)) return { w: W, h: H, data: new Uint8ClampedArray(readFileSync(f)) };
  const im = photo({ mat: MATS.a4, noMat: true, speckle: true, shapes: [cyl] } as any, c);
  writeFileSync(f, im.data);
  writeFileSync(`test/out/free/cyl-${i}.png`, png(im.w, im.h, im.data));
  return im;
});
console.log(`  (${photos.length} photos ready in ${((performance.now() - t0) / 1000).toFixed(0)} s)`);

let threw = '';
try {
  scan(photos.slice(0, 8), { mode: 'free', detail: 60 }, () => {});
} catch (e) {
  threw = (e as Error).message;
}
ok('it asks for the real height first', /how tall/i.test(threw), threw);

const t1 = performance.now(),
  r = scan(photos, { mode: 'free', detail: 120, height: 55 }, () => {}),
  secs = (performance.now() - t1) / 1000;
ok(
  'every photo is placed (at least 46 of 48)',
  r.report.placed >= 46,
  `${r.report.placed} of 48, ${secs.toFixed(0)} s`,
);
ok('the camera fits its photos to within a pixel', r.report.rms < 1, r.report.rms.toFixed(2));

// where the cameras were found, against where they were: fitted onto the truth by turning, moving and scaling
const found = (globalThis as any).__scanCams as any[],
  idx = found.map((c, i) => (c ? i : -1)).filter(i => i >= 0),
  A = idx.map(i => centre(found[i])),
  B = idx.map(i => centre(cams[i])),
  mean = (L: number[][]) => [0, 1, 2].map(k => L.reduce((s, v) => s + v[k], 0) / L.length),
  ma = mean(A),
  mb = mean(B),
  Ac = A.map(v => v.map((x, k) => x - ma[k])),
  Bc = B.map(v => v.map((x, k) => x - mb[k])),
  S = [0, 1, 2].flatMap(row => [0, 1, 2].map(col => Bc.reduce((s, b, i) => s + b[row] * Ac[i][col], 0))),
  Rt = nearestRotation(S as any),
  RA = Ac.map(v => [0, 1, 2].map(row => Rt[row * 3] * v[0] + Rt[row * 3 + 1] * v[1] + Rt[row * 3 + 2] * v[2])),
  k =
    RA.reduce((s, v, i) => s + v[0] * Bc[i][0] + v[1] * Bc[i][1] + v[2] * Bc[i][2], 0) /
    RA.reduce((s, v) => s + v[0] ** 2 + v[1] ** 2 + v[2] ** 2, 0),
  camRms = Math.sqrt(RA.reduce((s, v, i) => s + v.reduce((q, x, j) => q + (k * x - Bc[i][j]) ** 2, 0), 0) / RA.length),
  tilt = (Math.acos(Math.min(1, Rt[8])) * 180) / Math.PI;
ok(
  'the cameras are found where they were, to within 3 mm',
  camRms < 3,
  `${camRms.toFixed(2)} mm rms over ${idx.length}`,
);
ok('up is found to within 3°', tilt < 3, `${tilt.toFixed(2)}°`);
ok('and the size to within 4%', Math.abs(k - 1) < 0.04, `true/found ${k.toFixed(3)}`);

const m = r.mesh,
  lo = [Infinity, Infinity, Infinity],
  hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < m.pos.length; i += 3)
  for (let c = 0; c < 3; c++) {
    lo[c] = Math.min(lo[c], m.pos[i + c]);
    hi[c] = Math.max(hi[c], m.pos[i + c]);
  }
const across = Math.max(hi[0] - lo[0], hi[1] - lo[1]),
  narrow = Math.min(hi[0] - lo[0], hi[1] - lo[1]),
  vol = volume(m),
  want = Math.PI * 22 * 22 * 55;
ok('the solid stands on the floor', Math.abs(lo[2]) < 0.5, lo[2].toFixed(2));
ok('55 mm tall, to within 1.5 mm', Math.abs(hi[2] - lo[2] - 55) < 1.5, (hi[2] - lo[2]).toFixed(1));
ok(
  '44 mm across every way, to within 2 mm',
  Math.abs(across - 44) < 2 && Math.abs(narrow - 44) < 2,
  `${narrow.toFixed(1)}–${across.toFixed(1)}`,
);
ok('its volume to within 8%', Math.abs(vol / want - 1) < 0.08, `${((vol / want - 1) * 100).toFixed(1)}%`);
ok('closed, ready to print', watertight(m));

// a plain object: nothing on it to match
const plain = handheld(8, [25], 190, { f: 520, w: 600, h: 450, k1: 0, k2: 0 }, [0, 0, 26], 3).map(c =>
  photo({ mat: MATS.a4, noMat: true, shapes: [cyl] } as any, c),
);
threw = '';
try {
  scan(plain, { mode: 'free', detail: 60, height: 55 }, () => {});
} catch (e) {
  threw = (e as Error).message;
}
ok('a plain object is turned away, pointing to the mat', /mat/i.test(threw), threw);

console.log(`Freehand scanning: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
