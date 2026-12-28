// Rounding mesh edges (src/kernel/meshround.ts), checked against exact answers: a cube with every edge rounded (a box
// grown by a ball), a single rounded edge (a quarter circle taken off along it), an inside corner filled, and the
// shape of the curve itself.
import { sharpEdges, sharpRuns, roundEdges, roundAll, meshVolume, type TriMesh } from '../src/kernel/meshround';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};

/** A box as 12 triangles, outward facing. */
function box(lo: number[], hi: number[]): TriMesh {
  const p: number[] = [];
  for (let i = 0; i < 8; i++) p.push(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]);
  const f = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  const t: number[] = [];
  for (const [a, b, c, d] of f) t.push(a, b, c, a, c, d);
  return { pos: Float64Array.from(p), tri: Uint32Array.from(t) };
}
/** An L-shaped prism (a 20 × 20 square with a 10 × 10 corner taken out, 30 long): one concave edge. */
function ell(): TriMesh {
  const outline = [
      [0, 0],
      [20, 0],
      [20, 10],
      [10, 10],
      [10, 20],
      [0, 20],
    ],
    n = outline.length,
    p: number[] = [];
  for (const z of [0, 30]) for (const [x, y] of outline) p.push(x, y, z);
  const t: number[] = [];
  // ends: fan from the corner at (0, 0), which sees every other corner
  for (let i = 1; i < n - 1; i++) {
    t.push(0, i + 1, i);
    t.push(n, n + i, n + i + 1);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    t.push(i, j, n + j, i, n + j, n + i);
  }
  return { pos: Float64Array.from(p), tri: Uint32Array.from(t) };
}

// ---------- finding the sharp edges ----------
const cube = box([0, 0, 0], [20, 20, 20]),
  sh = sharpEdges(cube);
ok(
  'a cube has 12 sharp edges, all convex at 90°',
  sh.length === 12 && sh.every(s => s.convex && Math.abs(s.angle - 90) < 1e-6),
  String(sh.length),
);
ok('in 12 runs (each side its own)', sharpRuns(cube, sh).length === 12);
const L = ell(),
  shL = sharpEdges(L);
ok(
  'the L-shape has one concave edge, the inside corner',
  shL.filter(s => !s.convex).length === 1 && shL.filter(s => s.convex).length === 17,
  `${shL.filter(s => !s.convex).length} concave of ${shL.length}`,
);

// ---------- every edge of a cube ----------
{
  const r = 3,
    t0 = performance.now(),
    out = roundEdges(cube, { r, edges: sh }),
    ms = performance.now() - t0,
    a = 20 - 2 * r,
    want = a ** 3 + 6 * a * a * r + 3 * Math.PI * a * r * r + (4 / 3) * Math.PI * r ** 3,
    got = meshVolume(out);
  ok(
    'every edge of a 20 mm cube, 3 mm radius: the volume of a box grown by a ball',
    Math.abs(got / want - 1) < 0.004,
    `${got.toFixed(1)} vs ${want.toFixed(1)} mm³, ${out.tri.length / 3} triangles, ${ms.toFixed(0)} ms`,
  );
  // every corner sits on its ball: at most r from the inner box, and no further
  let worst = 0;
  for (let v = 0; v < out.pos.length / 3; v++) {
    const p = [out.pos[v * 3], out.pos[v * 3 + 1], out.pos[v * 3 + 2]],
      q = p.map(x => Math.min(20 - r, Math.max(r, x))),
      d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    worst = Math.max(worst, Math.abs(d - r) * (d > 1e-9 ? 1 : 0));
  }
  ok(
    'every point is r from the inner box, to a thousandth of a mm',
    worst < 1e-3,
    `worst ${worst.toExponential(2)} mm`,
  );
  ok(
    'the corners are spheres: the corner point moved in to the right place',
    (() => {
      let best = Infinity;
      for (let v = 0; v < out.pos.length / 3; v++)
        best = Math.min(best, Math.hypot(out.pos[v * 3], out.pos[v * 3 + 1], out.pos[v * 3 + 2]));
      const want = Math.hypot(r, r, r) - r;
      return Math.abs(best - want) < 0.02;
    })(),
  );
}

// ---------- one edge ----------
{
  const r = 4,
    one = sh.find(s => {
      const pa = [cube.pos[s.a * 3], cube.pos[s.a * 3 + 1]],
        pb = [cube.pos[s.b * 3], cube.pos[s.b * 3 + 1]];
      return pa[0] === 0 && pa[1] === 0 && pb[0] === 0 && pb[1] === 0; // the upright edge at x = y = 0
    })!,
    out = roundEdges(cube, { r, edges: [one] }),
    want = 8000 - (1 - Math.PI / 4) * r * r * 20,
    got = meshVolume(out);
  ok(
    'one edge, 4 mm radius: a quarter circle taken off its whole length',
    Math.abs(got / want - 1) < 0.0015,
    `${got.toFixed(1)} vs ${want.toFixed(1)} mm³`,
  );
  // the end faces stay flat: nothing moved off z = 0 or z = 20 that was on it
  let flat = true;
  for (let v = 0; v < out.pos.length / 3; v++) {
    const z = out.pos[v * 3 + 2];
    if (z < -1e-9 || z > 20 + 1e-9) flat = false;
    if (Math.abs(z) > 1e-9 && Math.abs(z - 20) > 1e-9 && z < 1e-3) flat = false;
  }
  ok('it runs straight out through both ends, which stay flat', flat);
  let off = 0;
  for (let v = 0; v < out.pos.length / 3; v++) {
    const x = out.pos[v * 3],
      y = out.pos[v * 3 + 1];
    const z = out.pos[v * 3 + 2];
    if (z > 1e-9 && z < 20 - 1e-9 && x < r - 1e-9 && y < r - 1e-9)
      off = Math.max(off, Math.abs(Math.hypot(x - r, y - r) - r));
  }
  ok('and its cross-section is a circle of the radius asked', off < 2e-3, `worst ${off.toExponential(2)} mm`);
}

// ---------- an inside corner ----------
{
  const r = 2.5,
    inside = shL.filter(s => !s.convex),
    out = roundEdges(L, { r, edges: inside }),
    want = 300 * 30 + (1 - Math.PI / 4) * r * r * 30,
    got = meshVolume(out);
  ok(
    'the L-shape inside corner, 2.5 mm: filled with a quarter circle',
    Math.abs(got / want - 1) < 0.001,
    `${got.toFixed(1)} vs ${want.toFixed(1)} mm³`,
  );
}

// ---------- a faceted cylinder's rim (curved: many small faces) ----------
{
  const N = 96,
    R = 15,
    H = 20,
    p: number[] = [0, 0, 0, 0, 0, H],
    t: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (2 * Math.PI * i) / N;
    p.push(R * Math.cos(a), R * Math.sin(a), 0, R * Math.cos(a), R * Math.sin(a), H);
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N,
      b0 = 2 + 2 * i,
      t0 = b0 + 1,
      b1 = 2 + 2 * j,
      t1 = b1 + 1;
    t.push(0, b1, b0, 1, t0, t1, b0, b1, t1, b0, t1, t0);
  }
  const cyl: TriMesh = { pos: Float64Array.from(p), tri: Uint32Array.from(t) },
    sh = sharpEdges(cyl),
    runs = sharpRuns(cyl, sh),
    rim = runs.find(run => run.every(i => cyl.pos[sh[i].a * 3 + 2] === H))!;
  ok(
    'a faceted cylinder: its top rim is one run of sharp edges',
    runs.length === 2 && rim.length === N,
    `${runs.length} runs`,
  );
  const r = 3,
    out = roundEdges(cyl, { r, edges: rim.map(i => sh[i]) }),
    // a polygon of N sides: area and perimeter of the prism, less a quarter circle swept round (Pappus)
    area = (N / 2) * R * R * Math.sin((2 * Math.PI) / N),
    apo = R * Math.cos(Math.PI / N),
    cut = (1 - Math.PI / 4) * r * r,
    rc = apo - r * ((5 / 6 - Math.PI / 4) / (1 - Math.PI / 4)),
    want = area * H - cut * (2 * N * Math.tan(Math.PI / N) * rc),
    got = meshVolume(out);
  ok(
    'its top rim rounded 3 mm: the volume a quarter circle swept round takes off',
    Math.abs(got / want - 1) < 0.002,
    `${got.toFixed(0)} vs ${want.toFixed(0)} mm³`,
  );
}

// ---------- smooth meshes (scans): round everything tighter than r ----------
{
  const all = roundAll(cube, 3),
    a = 14,
    want = a ** 3 + 6 * a * a * 3 + 3 * Math.PI * a * 9 + (4 / 3) * Math.PI * 27,
    got = meshVolume(all);
  ok(
    "rounding everywhere finds a cube's edges without picking them",
    Math.abs(got / want - 1) < 0.004,
    `${got.toFixed(1)} vs ${want.toFixed(1)}`,
  );
  // a ball far bigger than the radius: nothing to round
  const ball: number[] = [],
    tt: number[] = [],
    U = 40,
    V = 20;
  for (let j = 0; j <= V; j++)
    for (let i = 0; i < U; i++) {
      const th = (Math.PI * j) / V,
        ph = (2 * Math.PI * i) / U;
      ball.push(20 * Math.sin(th) * Math.cos(ph), 20 * Math.sin(th) * Math.sin(ph), 20 * Math.cos(th));
    }
  // weld the poles: build triangles between rings, skipping the degenerate ones
  const id = (i: number, j: number) => (j === 0 ? 0 : j === V ? (V - 1) * U + 1 : (j - 1) * U + 1 + (i % U));
  const pts: number[] = [0, 0, 20];
  for (let j = 1; j < V; j++) for (let i = 0; i < U; i++) pts.push(...ball.slice((j * U + i) * 3, (j * U + i) * 3 + 3));
  pts.push(0, 0, -20);
  for (let j = 0; j < V; j++)
    for (let i = 0; i < U; i++) {
      const a1 = id(i, j),
        b1 = id(i + 1, j),
        c1 = id(i, j + 1),
        d1 = id(i + 1, j + 1);
      if (j > 0) tt.push(a1, c1, b1);
      if (j < V - 1) tt.push(b1, c1, d1);
    }
  const sphere: TriMesh = { pos: Float64Array.from(pts), tri: Uint32Array.from(tt) },
    v0 = meshVolume(sphere),
    v1 = meshVolume(roundAll(sphere, 2));
  ok(
    'a ball much bigger than the radius is left as it was',
    v0 > 0 && Math.abs(v1 / v0 - 1) < 0.002,
    `${v0.toFixed(0)} → ${v1.toFixed(0)} mm³`,
  );
}

// ---------- too big a radius ----------
{
  const thin = box([0, 0, 0], [40, 40, 2]);
  let threw = '';
  try {
    roundEdges(thin, { r: 5, edges: sharpEdges(thin) });
  } catch (e) {
    threw = (e as Error).message;
  }
  ok('a radius bigger than the part is thick says so', /doesn't fit/.test(threw), threw);
}

console.log(`Mesh rounding: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
