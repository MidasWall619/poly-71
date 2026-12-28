// Photos to 3D, checked against exact answers: photos of a sphere and a box on the printed mat are made by tracing
// rays (test/photoscene.ts) from cameras whose places, focal length and lens bend are known. The markers must be
// found where they really are, the cameras worked out to match, and the solid come out the right size and closed.
// The photos are kept in test/out/photos, as PNG too, for the browser test (scan-ui.mjs).
import { photo, ring, png } from './photoscene';
import { MATS, CODES, matSVG, markerCorners, whichCode } from '../src/shared/photo/mat';
import { findMarkers } from '../src/shared/photo/markers';
import { calibrate } from '../src/shared/photo/calib';
import { centre, project, ready } from '../src/shared/photo/camera';
import { scan } from '../src/shared/photo/scan';
import { stl, volume, watertight } from '../src/shared/photo/carve';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
mkdirSync('test/out/photos', { recursive: true });

// ---------- the mat ----------
ok('24 different marker patterns', CODES.length === 24 && new Set(CODES).size === 24);
ok(
  'each pattern reads back as itself, whichever way round',
  CODES.every((c, i) => whichCode(c)?.id === i),
);
const svg = matSVG(MATS.a4);
ok(
  'the printed mat is true size A4 with a 100 mm check line',
  /width="210mm" height="297mm"/.test(svg) && /100 mm/.test(svg),
);
ok('it holds all 20 markers', (svg.match(/<path d="M[^"]+" fill="#000"\/>/g) || []).length === 20);

// ---------- photos of a sphere and a box on the mat ----------
const lens = { f: 700, w: 800, h: 600, k1: -0.04, k2: 0.01 },
  cams = ring(8, [10, 25, 50, 72], 290, lens),
  mat = MATS.a4;
const shoot = (name: string, shapes: any[]) =>
  cams.map((c, i) => {
    const f = `test/out/photos/${name}-${i}.bin`;
    if (existsSync(f)) return { w: 800, h: 600, data: new Uint8ClampedArray(readFileSync(f)) };
    const im = photo({ mat, shapes }, c);
    writeFileSync(f, im.data);
    writeFileSync(`test/out/photos/${name}-${i}.png`, png(im.w, im.h, im.data));
    return im;
  });
const t0 = performance.now();
const sphere = shoot('sphere', [{ t: 'sphere', c: [0, 0, 30], r: 30, col: [210, 90, 60] }]),
  box = shoot('box', [{ t: 'box', c: [0, 0, 12.5], h: [20, 15, 12.5], turn: 0.35, col: [60, 120, 210] }]);
console.log(`  (${cams.length * 2} photos ready in ${((performance.now() - t0) / 1000).toFixed(0)} s)`);

// markers: where the true cameras put them
const errs: number[] = [];
let found = 0,
  misread = 0;
sphere.forEach((im, i) => {
  const c = ready(cams[i]);
  for (const m of findMarkers(im)) {
    found++;
    const k = markerCorners(mat, m.id),
      e = m.corners.map((p, j) => {
        const q = project(c, [k[j][0], k[j][1], 0]);
        return Math.hypot(p[0] - q[0], p[1] - q[1]);
      });
    // a marker taken for another one would be tens of pixels out
    if (e.reduce((a, x) => a + x, 0) / 4 > 10) misread++;
    errs.push(...e);
  }
});
errs.sort((a, b) => a - b);
const at = (q: number) => errs[Math.floor(errs.length * q)];
ok('markers are found in every photo', found >= cams.length * 8, `${found} found`);
ok('no marker is taken for another', misread === 0, `${misread} misread`);
ok('marker corners are found to a fifth of a pixel (median)', at(0.5) < 0.2, `${at(0.5).toFixed(3)} px`);
ok(
  'nineteen in twenty to within a pixel',
  at(0.95) < 1,
  `${at(0.95).toFixed(3)} px; the rest, on markers seen almost edge-on, are dropped by the camera fit`,
);

// the cameras
const seen = sphere.map(im =>
  findMarkers(im).flatMap(m => {
    const k = markerCorners(mat, m.id);
    return m.corners.map((x, j) => ({ X: k[j], x }));
  }),
);
const cal = calibrate(seen, 800, 600);
ok('every photo is placed', cal.poses.every(Boolean));
ok('the focal length comes out within 0.3%', Math.abs(cal.lens.f / 700 - 1) < 0.003, cal.lens.f.toFixed(2));
ok('the image centre within 1 px', Math.hypot(cal.lens.cx - cams[0].cx, cal.lens.cy - cams[0].cy) < 1);
let wc = 0;
cams.forEach((c, i) => {
  const a = centre(c),
    b = centre({ ...c, ...cal.poses[i]! });
  wc = Math.max(wc, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
});
ok('every camera is placed to within half a millimetre', wc < 0.5, `worst ${wc.toFixed(3)} mm`);
ok('corners land within a third of a pixel on average', cal.rms < 0.33, `${cal.rms.toFixed(3)} px`);

// the solids
const s = scan(sphere, { mode: 'mat', mat, detail: 160 });
const want = (4 / 3) * Math.PI * 27000;
ok('the sphere comes out closed', s.report.closed && watertight(s.mesh));
ok(
  'the sphere is 60 mm across, to within 0.5 mm',
  s.report.size.every(v => Math.abs(v - 60) < 0.5),
  s.report.size.map(v => v.toFixed(2)).join(' × '),
);
ok(
  'the sphere holds its true volume, to within 1.5%',
  Math.abs(s.report.volume / want - 1) < 0.015,
  `${s.report.volume.toFixed(0)} vs ${want.toFixed(0)} mm³`,
);
const b = scan(box, { mode: 'mat', mat, detail: 160 });
// the box, 40 × 30 turned 0.35 rad: its extent across x and y
const ex = 40 * Math.cos(0.35) + 30 * Math.sin(0.35),
  ey = 40 * Math.sin(0.35) + 30 * Math.cos(0.35);
ok('the box comes out closed', b.report.closed);
ok(
  'the box is the right size across, to within 1 mm',
  Math.abs(b.report.size[0] - ex) < 1 && Math.abs(b.report.size[1] - ey) < 1,
  `${b.report.size[0].toFixed(2)} × ${b.report.size[1].toFixed(2)} vs ${ex.toFixed(2)} × ${ey.toFixed(2)}`,
);
// a flat top is only pinned down by photos almost level with it, so it comes out a little high: within 3 mm here
ok('the box is the right height, to within 3 mm', Math.abs(b.report.size[2] - 25) < 3, b.report.size[2].toFixed(2));
ok(
  'the box holds its volume to within 10% (its flat top, as above)',
  Math.abs(b.report.volume / 30000 - 1) < 0.1,
  b.report.volume.toFixed(0),
);
// the STL file
const file = new DataView(stl(s.mesh));
ok(
  'the STL holds every triangle',
  file.getUint32(80, true) === s.mesh.tri.length / 3 && file.byteLength === 84 + 50 * (s.mesh.tri.length / 3),
);
ok('and the same volume', Math.abs(volume(s.mesh) - s.report.volume) < 1e-6);
// too few photos, or none showing the mat, say so plainly
let msg = '';
try {
  scan(sphere.slice(0, 3), { mode: 'mat', mat, detail: 60 });
} catch (e: any) {
  msg = e.message;
}
ok('fewer than 4 photos are refused with a reason', /at least 4 photos/.test(msg), msg);
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
