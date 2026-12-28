// Depth from photos: where a patterned surface is matched between neighbouring photos, the scan carves into dips and
// cups that the outlines alone can't see. Checked on a speckled cup (a hollow the outline fills right up) and a
// speckled box (a flat top the outline leaves a little high), photographed on the mat, against exact answers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { photo, ring } from './photoscene';
import { MATS } from '../src/shared/photo/mat';
import { scan } from '../src/shared/photo/scan';
import { volume, type Mesh } from '../src/shared/photo/carve';
import { depthValue, type DepthMap } from '../src/shared/photo/depth';

let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name} ${info}`);
  cond ? pass++ : fail++;
};

// ---------- the carving rule on its own ----------
{
  // one camera at the origin looking down +z, 1×1 map; the surface it saw at depth 100
  const cam = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], f: 1, cx: 0, cy: 0, w: 1, h: 1, k1: 0, k2: 0 } as any;
  const map = (z: number): DepthMap => ({ cam, w: 1, h: 1, z: new Float32Array([z]) });
  const two = depthValue([map(100), map(100)], 1, 2),
    one = depthValue([map(100), map(NaN)], 1, 2);
  ok('a point well in front of what two photos saw is empty', two(0, 0, 50) < 0);
  ok('a point on the surface is left alone', two(0, 0, 99.5) === Infinity);
  ok('a point behind the surface is left alone', two(0, 0, 150) === Infinity);
  ok('one photo alone has no say', one(0, 0, 50) === Infinity);
}

// ---------- photos ----------
mkdirSync('test/out/photos', { recursive: true });
const lens = { f: 700, w: 800, h: 600, k1: -0.04, k2: 0.01 },
  cams = ring(8, [10, 25, 50, 72], 290, lens),
  mat = MATS.a4;
const shoot = (name: string, shapes: any[]) =>
  cams.map((c, i) => {
    const f = `test/out/photos/${name}-${i}.bin`;
    if (existsSync(f)) return { w: 800, h: 600, data: new Uint8ClampedArray(readFileSync(f)) };
    const im = photo({ mat, shapes, speckle: true } as any, c);
    writeFileSync(f, im.data);
    return im;
  });
const height = (m: Mesh) => {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 2; i < m.pos.length; i += 3) {
    lo = Math.min(lo, m.pos[i]);
    hi = Math.max(hi, m.pos[i]);
  }
  return hi - lo;
};

// a cup 60 mm across and 30 tall, walls 8 thick, floor 6 thick: 24 mm deep inside
const cup = shoot('speckcup', [{ t: 'cup', c: [0, 0, 0], r: 30, ri: 22, z0: 0, zf: 6, z1: 30, col: [200, 120, 80] }]),
  cupWant = Math.PI * (30 * 30 * 30 - 22 * 22 * 24);
const cupOut = scan(cup, { mode: 'mat', mat, detail: 120, depth: false }),
  cupIn = scan(cup, { mode: 'mat', mat, detail: 120 });
const eOut = volume(cupOut.mesh) / cupWant - 1,
  eIn = volume(cupIn.mesh) / cupWant - 1;
ok('the outline alone fills the cup up (as expected)', eOut > 0.5, `${(eOut * 100).toFixed(1)}% over`);
ok('with depth, the cup holds its true volume to within 15%', Math.abs(eIn) < 0.15, `${(eIn * 100).toFixed(1)}%`);
ok('the cup still comes out closed', cupIn.report.closed);

// a box 40 × 30 × 25
const box = shoot('speckbox', [{ t: 'box', c: [0, 0, 12.5], h: [20, 15, 12.5], turn: 0.35, col: [60, 120, 210] }]),
  boxWant = 40 * 30 * 25;
const boxOut = scan(box, { mode: 'mat', mat, detail: 120, depth: false }),
  boxIn = scan(box, { mode: 'mat', mat, detail: 120 });
const bOut = volume(boxOut.mesh) / boxWant - 1,
  bIn = volume(boxIn.mesh) / boxWant - 1;
ok(
  'with depth, the box is closer to its true volume',
  Math.abs(bIn) < Math.abs(bOut),
  `${(bIn * 100).toFixed(1)}% vs ${(bOut * 100).toFixed(1)}%`,
);
ok('with depth, the box holds its volume to within 5%', Math.abs(bIn) < 0.05, `${(bIn * 100).toFixed(1)}%`);
ok(
  'with depth, the box is the right height, to within 2 mm',
  Math.abs(height(boxIn.mesh) - 25) < 2,
  height(boxIn.mesh).toFixed(2),
);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
