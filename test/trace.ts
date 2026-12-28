// Draws pictures of shapes whose size is known, makes them realistically messy, traces them, and checks the answer.
import { Edges, Wire, wand, fit, flatten, homography, through, area, type Pixels } from '../src/shared/trace';
import { regionsOf } from '../src/shared/sketch2d';
import type { V2, Entity } from '../src/shared/types';
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const W = 520,
  H = 400;
function pic(
  inside: (x: number, y: number) => boolean,
  o: { fg?: number[]; bg?: number[]; noise?: number; shade?: number; w?: number; h?: number } = {},
): Pixels {
  const w = o.w ?? W,
    h = o.h ?? H,
    f = o.fg ?? [60, 70, 90],
    b = o.bg ?? [225, 220, 210],
    data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (inside(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) c++;
      c /= 16;
      const s = 1 - (o.shade ?? 0) * (x / w),
        i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = (b[k] * (1 - c) + f[k] * c) * s + (rnd() - 0.5) * (o.noise ?? 0);
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}
const box =
    (x0: number, y0: number, w: number, h: number, r = 0) =>
    (x: number, y: number) => {
      const a = Math.max(x0 + r - x, x - x0 - w + r, 0),
        b = Math.max(y0 + r - y, y - y0 - h + r, 0);
      return Math.hypot(a, b) <= r && x >= x0 && x <= x0 + w && y >= y0 && y <= y0 + h;
    },
  disc = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) <= r;
const solid = (e: Entity[]) =>
    regionsOf(e)
      .regions.filter(r => r.on)
      .reduce((s, r) => s + Math.abs(r.loop.area) - r.holes.reduce((a, h) => a + Math.abs(h.area), 0), 0),
  kinds = (e: Entity[]) => ['line', 'arc', 'circle'].map(k => e.filter(x => x.t === k).length).join('/');
const auto = (p: Pixels, x: number, y: number, tol = 32) => {
  const e = new Edges(p);
  return wand(e, x, y, tol).flatMap(l => fit(l, 0.9));
};
/** A shaky hand following the outline, the way a person drags the lasso. */
function lasso(p: Pixels, guide: V2[], shake: number, width = 14): { pts: V2[]; ms: number } {
  const e = new Edges(p),
    start = e.pull(...guide[0], width, 0.1) ?? guide[0];
  let w = new Wire(e, start),
    done: V2[] = [],
    live: V2[] = [];
  let ms = 0;
  for (const g of guide.slice(1)) {
    const t = performance.now(),
      q: V2 = [g[0] + (rnd() - 0.5) * 2 * shake, g[1] + (rnd() - 0.5) * 2 * shake];
    live = w.path(e.pull(...q, width, 0.1) ?? q);
    if (live.length > 70) {
      const k = live.length - 30;
      done.push(...live.slice(0, k));
      w = new Wire(e, live[k]);
    }
    ms = Math.max(ms, performance.now() - t);
  }
  done.push(...w.path(start));
  return { pts: done.map(q => e.refine(q)), ms };
}
const around = (f: (t: number) => V2, n = 160) => Array.from({ length: n }, (_, i) => f(i / n)),
  rim = (x: number, y: number, w: number, h: number) =>
    around(t => {
      const L = 2 * (w + h),
        s = t * L;
      return s < w
        ? [x + s, y]
        : s < w + h
          ? [x + w, y + s - w]
          : s < 2 * w + h
            ? [x + w - (s - w - h), y + h]
            : [x, y + h - (s - 2 * w - h)];
    });
{
  const r = auto(pic(box(100, 80, 300, 200)), 250, 180);
  ok(
    'one tap: a rectangle is four lines',
    kinds(r) === '4/0/0' && Math.abs(solid(r) / 60000 - 1) < 0.006,
    kinds(r) + ' ' + (solid(r) / 60000).toFixed(4),
  );
}
{
  const r = auto(pic(disc(260, 200, 110), { noise: 20 }), 260, 200);
  ok(
    'one tap: a circle is one circle',
    kinds(r) === '0/0/1' && Math.abs(solid(r) / (Math.PI * 12100) - 1) < 0.01,
    kinds(r) + ' ' + (solid(r) / (Math.PI * 12100)).toFixed(4),
  );
}
{
  const b = box(100, 80, 300, 200, 40),
    c = disc(200, 180, 30),
    p = pic((x, y) => b(x, y) && !c(x, y), { noise: 14, shade: 0.12 }),
    r = auto(p, 330, 180),
    A = 60000 - (4 - Math.PI) * 1600 - Math.PI * 900;
  ok(
    'one tap: rounded plate with a hole',
    kinds(r) === '4/4/1' && Math.abs(solid(r) / A - 1) < 0.01,
    kinds(r) + ' ' + (solid(r) / A).toFixed(4),
  );
  const q = auto(p, 20, 20);
  ok('tapping the background finds the same plate', Math.abs(solid(q) / A - 1) < 0.01, kinds(q));
}
{
  const p = pic(box(100, 80, 300, 200), { noise: 30, shade: 0.25 }),
    { pts, ms } = lasso(p, rim(100, 80, 300, 200), 8),
    r = fit(pts, 0.9);
  ok(
    'magnetic lasso, shaky hand: rectangle',
    r.length <= 6 && Math.abs(solid(r) / 60000 - 1) < 0.012,
    `${kinds(r)} ${(solid(r) / 60000).toFixed(4)} slowest step ${ms | 0}ms`,
  );
}
{
  const s = (x: number, y: number) =>
      box(150, 120, 220, 140)(x, y) || disc(150, 190, 70)(x, y) || disc(370, 190, 70)(x, y),
    p = pic(s, { noise: 22, shade: 0.2 }),
    g = around(t => {
      const L = 440 + 2 * Math.PI * 70,
        u = t * L,
        P = Math.PI * 70;
      if (u < 220) return [150 + u, 120];
      if (u < 220 + P) {
        const a = -Math.PI / 2 + (u - 220) / 70;
        return [370 + 70 * Math.cos(a), 190 + 70 * Math.sin(a)];
      }
      if (u < 440 + P) return [370 - (u - 220 - P), 260];
      const a = Math.PI / 2 + (u - 440 - P) / 70;
      return [150 + 70 * Math.cos(a), 190 + 70 * Math.sin(a)];
    }),
    { pts } = lasso(p, g, 7),
    r = fit(pts, 0.9),
    A = 220 * 140 + Math.PI * 4900;
  ok(
    'magnetic lasso: a slot is lines and arcs',
    r.length <= 8 && r.some(e => e.t === 'arc') && Math.abs(solid(r) / A - 1) < 0.012,
    `${kinds(r)} ${(solid(r) / A).toFixed(4)}`,
  );
}
{
  const red = pic(disc(260, 200, 90), { fg: [200, 60, 60], bg: [60, 130, 60], noise: 12 }),
    { pts } = lasso(
      red,
      around(t => [260 + 90 * Math.cos(t * 6.283), 200 + 90 * Math.sin(t * 6.283)]),
      8,
    ),
    r = fit(pts, 0.9);
  ok(
    'magnetic lasso: red on equally bright green',
    Math.abs(solid(r) / (Math.PI * 8100) - 1) < 0.015,
    kinds(r) + ' ' + (solid(r) / (Math.PI * 8100)).toFixed(4),
  );
}
{
  // a 60 x 40 mm part on A4, photographed at an angle
  const sheet: V2[] = [
      [140, 70],
      [560, 110],
      [640, 470],
      [60, 430],
    ],
    inv = homography(sheet, [
      [0, 0],
      [297, 0],
      [297, 210],
      [0, 210],
    ]),
    part = box(110, 80, 60, 40),
    p = pic(
      (x, y) => {
        const q = through(inv, [x, y]);
        return q[0] > 0 && q[0] < 297 && q[1] > 0 && q[1] < 210 && !part(...q);
      },
      { fg: [240, 240, 238], bg: [70, 60, 55], w: 700, h: 540, noise: 8 },
    );
  const f = flatten(p, [sheet[2], sheet[0], sheet[3], sheet[1]], [210, 297]),
    px = (297 * 0.3 + 140) / f.mmPerPx,
    py = (210 * 0.3 + 100) / f.mmPerPx,
    r = auto(f.pixels, px, py),
    mm = solid(r) * f.mmPerPx ** 2;
  ok(
    'tilted photo on A4 measures true',
    kinds(r) === '4/0/0' && Math.abs(mm / 2400 - 1) < 0.02,
    `${kinds(r)} ${mm.toFixed(0)} mm², really 2400`,
  );
}
void area;
console.log(pass, 'passed', fail, 'failed');
if (fail) process.exit(1);
