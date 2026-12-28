// The drawing sheet's hand-placed dimensions, worked without a browser: what each measures, and how each finds its
// place again when the design changes (grows, gets a bigger hole, or loses the edge it was on).
import { measure, reattach, drawDim, angleRays, type DimView, type SheetDim } from '../src/shared/drawdims';
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a: number, b: number, t = 1e-9) => Math.abs(a - b) <= t;
type V2 = [number, number];
/** A front view of a w × h block with a circle of radius r at its middle, as the engine draws it. */
const view = (w: number, h: number, r = 5): DimView => {
  const c: V2[] = [
    [-w / 2, 0],
    [w / 2, 0],
    [w / 2, h],
    [-w / 2, h],
  ];
  return {
    name: 'Front',
    vis: [
      ...c.map((a, i) => ({ t: 'line' as const, a, b: c[(i + 1) % 4] })),
      { t: 'arc' as const, c: [0, h / 2] as V2, r, s: 0, e: Math.PI * 2, pts: [] },
    ],
    hid: [],
    min: [-w / 2, 0],
    max: [w / 2, h],
  };
};
const v1 = view(40, 20);
const lin: SheetDim = {
  id: 'w',
  view: 'Front',
  t: 'lin',
  a: { k: 'end', p: [-20, 0] },
  b: { k: 'end', p: [20, 0] },
  dir: 'h',
  at: -8,
  box: [v1.min, v1.max],
};
ok('a level size across the bottom is 40', measure(lin) === 40);
ok('an upright size between the same ends is 0', measure({ ...lin, dir: 'v' } as SheetDim) === 0);
const diag: SheetDim = { ...lin, b: { k: 'end', p: [20, 20] }, dir: 'a' } as SheetDim;
ok('a size along the diagonal is √(40² + 20²)', near(measure(diag), Math.hypot(40, 20)));
const dia: SheetDim = { id: 'd', view: 'Front', t: 'dia', c: [0, 10], r: 5, at: [12, 18], box: [v1.min, v1.max] };
ok('a diameter of a 5 mm radius circle is 10', measure(dia) === 10);
ok('its radius is 5', measure({ ...dia, t: 'rad' } as SheetDim) === 5);
const ang: SheetDim = {
  id: 'a',
  view: 'Front',
  t: 'ang',
  l1: [
    [-20, 0],
    [20, 0],
  ],
  l2: [
    [20, 0],
    [20, 20],
  ],
  at: [15, 5],
  box: [v1.min, v1.max],
};
ok('the corner between the bottom and the side is 90°', near(measure(ang), 90));
ok('inside the other side of the corner it is still 90°', near(measure({ ...ang, at: [25, 5] } as SheetDim), 90));
const slope: SheetDim = {
  ...ang,
  l2: [
    [0, 0],
    [10, 10 * Math.tan(Math.PI / 6)],
  ],
  at: [8, 1],
} as SheetDim;
ok('a line at 30° to the bottom gives 30°', near(measure(slope), 30));
ok('and the angle on its other side is 150°', near(measure({ ...slope, at: [-8, 1] } as SheetDim), 150));
const rays = angleRays(slope as any)!;
ok('the angle is measured from where the lines cross', near(rays.o[0], 0) && near(rays.o[1], 0));

// the design changes: 40 wide becomes 60 (still centred), the hole grows to radius 8
const v2 = view(60, 20, 8);
const l2 = reattach(lin, [v2]);
ok('the size follows the corners out to the new width: 60', !l2.lost && measure(l2) === 60, JSON.stringify(l2));
const d2 = reattach(dia, [v2]);
ok('the diameter stays on the hole and reads its new size: 16', !d2.lost && measure(d2) === 16, JSON.stringify(d2));
const a2 = reattach(ang, [v2]);
ok('the angle stays on the corner', !a2.lost && near(measure(a2), 90));
// the hole goes: its diameter is lost, and kept to be seen
const v3 = { ...v2, vis: v2.vis.filter(p => p.t === 'line') };
const d3 = reattach(dia, [v3]);
ok('with the hole gone, the diameter is marked lost but kept', !!d3.lost && d3.id === 'd');
ok('a dimension on a view that is gone is lost', !!reattach(lin, [{ ...v2, name: 'Top' }]).lost);

// drawn at 1:2 (half size on paper): arrows and text are the same size on paper at any scale
const g1 = drawDim(lin, 1, (_, v) => String(v)),
  g2 = drawDim(lin, 0.5, (_, v) => String(v));
const headLen = (g: any, k: number) =>
  Math.hypot(g.heads[0][1][0] - g.heads[0][0][0], g.heads[0][1][1] - g.heads[0][0][1]) * k;
ok('arrowheads come out the same size on paper at 1:1 and 1:2', near(headLen(g1, 1), headLen(g2, 0.5), 1e-9));
ok('the number reads 40', g1.text.s === '40');
ok(
  'a level size has two arrows and its line at the height asked',
  g1.heads.length === 2 && g1.lines.some(([a, b]) => a[1] === -8 && b[1] === -8),
);
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
