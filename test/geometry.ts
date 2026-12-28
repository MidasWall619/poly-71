import init from 'replicad-opencascadejs';
import * as r from 'replicad';
import { readFileSync } from 'fs';
import { build, solid } from '../src/kernel/build';
import { SHAPES } from '../src/kernel/shapes';
import { bezierOf } from '../src/shared/curves';
const oc = await (init as any)({
  wasmBinary: readFileSync('node_modules/replicad-opencascadejs/dist/replicad_single.wasm'),
});
r.setOC(oc);
const f = readFileSync('node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff');
await r.loadFont(f.buffer.slice(f.byteOffset, f.byteOffset + f.length) as any);
{
  const f = readFileSync('node_modules/@fontsource/fredoka/files/fredoka-latin-700-normal.woff');
  await r.loadFont(f.buffer.slice(f.byteOffset, f.byteOffset + f.length) as any, 'round');
}
const N = (type: string, params = {}, x: any = {}) =>
  ({
    id: type,
    type,
    name: type,
    params: { ...SHAPES[type].params, ...params },
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: '#fff',
    hole: false,
    steps: [],
    ...x,
  }) as any;
const row = (l: string, n: any, want?: number) => {
  const t = performance.now();
  const b = build(n);
  console.log(
    l.padEnd(22),
    (performance.now() - t).toFixed(0).padStart(5) + 'ms',
    'vol',
    b.volume.toFixed(2),
    want !== undefined
      ? Math.abs(b.volume - want) < Math.max(0.01, want * 1e-4)
        ? '✓'
        : '✗ WANT ' + want.toFixed(2)
      : '',
    'size',
    b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join('×'),
    'z0',
    b.min[2].toFixed(2),
    'F',
    b.faces.length,
    'E',
    b.edges.length,
    b.fatal || '',
    b.errors.filter(Boolean).join('|'),
  );
  return b;
};
const P = Math.PI;
const want: any = {
  box: 8000,
  cylinder: P * 100 * 20,
  sphere: (4 / 3) * P * 1000,
  dome: (2 / 3) * P * 1000,
  cone: (P * 100 * 20) / 3,
  roof: 2800,
  wedge: 2800,
  pyramid: 400 * 6,
  polygon: 6 * 0.5 * 100 * Math.sin(P / 3) * 10,
  tube: P * (100 - 49) * 20,
  torus: 2 * P * P * 9 * 9,
  star: 10 * 0.5 * 12 * 6 * Math.sin(P / 5) * 6,
};
for (const t of Object.keys(SHAPES)) if (SHAPES[t].shelf !== false) row(t, N(t), want[t]);
row('ellipse cyl', N('cylinder', { d: 10 }), P * 50 * 20);
row('ellipsoid', N('sphere', { d: 10, h: 8 }), (4 / 3) * P * 10 * 5 * 4);
row('twist poly', N('polygon', { twist: 60 }));
row('taper poly', N('polygon', { taper: 0.5 }));
row('bad ring', N('torus', { tube: 20 }));
const bx = build(N('box'));
const topE = bx.edges.filter(e => e.m[2] > 19.9).map(e => e.ref),
  topF = bx.faces.find(f => f.n[2] > 0.9)!.ref,
  vE = bx.edges.filter(e => Math.abs(e.ref.d[2]) > 0.9).map(e => e.ref);
console.log('edges', bx.edges.length, 'top', topE.length);
row(
  'round 4 vertical r3',
  N('box', {}, { steps: [{ type: 'round', refs: vE, v: 3 }] }),
  8000 - 4 * (9 - (P * 9) / 4) * 20,
);
row(
  'same, box 50x30x8',
  N('box', { w: 50, d: 30, h: 8 }, { steps: [{ type: 'round', refs: vE, v: 3 }] }),
  50 * 30 * 8 - 4 * (9 - (P * 9) / 4) * 8,
);
row('round too big', N('box', {}, { steps: [{ type: 'round', refs: vE, v: 30 }] }), 8000);
row('bevel top', N('box', {}, { steps: [{ type: 'bevel', refs: topE, v: 2 }] }));
row('push +5', N('box', {}, { steps: [{ type: 'push', refs: [topF], v: 5 }] }), 10000);
row('push -5', N('box', {}, { steps: [{ type: 'push', refs: [topF], v: -5 }] }), 6000);
row('push -50', N('box', {}, { steps: [{ type: 'push', refs: [topF], v: -50 }] }), 8000);
row('hollow 2', N('box', {}, { steps: [{ type: 'hollow', refs: [topF], v: 2 }] }), 8000 - 16 * 16 * 18);
row(
  'round+hollow',
  N(
    'box',
    { w: 60, d: 40 },
    {
      steps: [
        { type: 'round', refs: vE, v: 5 },
        { type: 'hollow', refs: [topF], v: 2 },
      ],
    },
  ),
  60 * 40 * 20 - 4 * (25 - (P * 25) / 4) * 20 - (56 * 36 - 4 * (9 - (P * 9) / 4)) * 18,
);
row(
  'grid 5x4',
  N('cylinder', { w: 4, d: 4 }, { steps: [{ type: 'grid', nx: 5, ny: 4, nz: 1, dx: 8, dy: 8, dz: 0 }] }),
  20 * P * 4 * 20,
);
row('ring 6', N('cylinder', { w: 4, d: 4 }, { steps: [{ type: 'ring', n: 6, r: 15, angle: 360 }] }), 6 * P * 4 * 20);
const plate = N(
  'group',
  {},
  {
    children: [
      N('box', { w: 60, d: 60, h: 5 }),
      N(
        'cylinder',
        { w: 4, d: 4, h: 20 },
        { hole: true, pos: [0, 0, -5], steps: [{ type: 'ring', n: 6, r: 20, angle: 360 }] },
      ),
      N('cylinder', { w: 12, d: 12, h: 20 }, { hole: true, pos: [0, 0, -5] }),
    ],
  },
);
row('bolt plate', plate, 60 * 60 * 5 - 6 * P * 4 * 5 - P * 36 * 5);
const sk = (e: any, x = {}) => N('sketch', { entities: e, ...x });
const rect = (x: number, y: number, w: number, h: number) =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map((p, i, a) => ({ t: 'line', a: p, b: a[(i + 1) % 4] }));
row(
  'sketch plate',
  sk([...rect(0, 0, 30, 10), { t: 'circle', c: [7, 5], r: 2 }, { t: 'circle', c: [22, 5], r: 2 }]),
  (300 - 2 * P * 4) * 10,
);
row('sketch down', sk(rect(0, 0, 10, 10), { h: -4 }), 400);
row('sketch taper', sk(rect(-5, -5, 10, 10), { taper: 0.5 }), (10 / 3) * (100 + 25 + 50));
row('sketch twist', sk(rect(-5, -5, 10, 10), { twist: 90 }), 1000);
row('revolve', sk(rect(5, 0, 5, 5), { op: 'revolve', axis: { a: [0, 0], b: [0, 1] } }), P * 75 * 5);
row('revolve 90', sk(rect(5, 0, 5, 5), { op: 'revolve', angle: 90, axis: { a: [0, 0], b: [0, 1] } }), (P * 75 * 5) / 4);
row('open sketch', sk([{ t: 'line', a: [0, 0], b: [5, 5] }]));
// ellipses and splines: exact edges, so volumes match the formulas
row('ellipse', sk([{ t: 'ellipse', c: [3, -2], rx: 20, ry: 8, rot: 0.3 }], { h: 5 }), Math.PI * 20 * 8 * 5);
row('tall ellipse', sk([{ t: 'ellipse', c: [0, 0], rx: 6, ry: 15, rot: -0.7 }], { h: 5 }), Math.PI * 6 * 15 * 5);
row(
  'half ellipse + line',
  sk(
    [
      { t: 'ellipse', c: [0, 0], rx: 10, ry: 4, rot: 0, s: 0, e: Math.PI },
      { t: 'line', a: [-10, 0], b: [10, 0] },
    ],
    { h: 3 },
  ),
  ((Math.PI * 10 * 4) / 2) * 3,
);
{
  // an ellipse cut by a level line at y = 2, with the top switched off: the part below the line is left
  const u = 2 / 6,
    below = 10 * 6 * (Math.PI / 2 + Math.asin(u) + u * Math.sqrt(1 - u * u));
  row(
    'ellipse cut by a line',
    sk(
      [
        { t: 'ellipse', c: [0, 0], rx: 10, ry: 6, rot: 0 },
        { t: 'line', a: [-15, 2], b: [15, 2] },
      ],
      { h: 2, toggles: [[0, 4.5]] },
    ),
    below * 2,
  );
}
{
  // a closed spline: its area worked out from its own Bézier pieces (Gauss-Legendre, exact for these polynomials)
  const sp = {
    t: 'spline',
    p: [
      [0, 0],
      [30, -4],
      [34, 20],
      [6, 26],
      [-6, 12],
    ] as [number, number][],
    closed: true,
  };
  const g = [
      [-0.906179845938664, 0.236926885056189],
      [-0.538469310105683, 0.478628670499366],
      [0, 0.568888888888889],
      [0.538469310105683, 0.478628670499366],
      [0.906179845938664, 0.236926885056189],
    ],
    area = (() => {
      let A = 0;
      for (let i = 0; i < sp.p.length; i++) {
        const b = bezierOf(sp, i);
        for (const [x, w] of g) {
          const u = (x + 1) / 2,
            v = 1 - u,
            P = [0, 1].map(
              k => v * v * v * b[0][k] + 3 * v * v * u * b[1][k] + 3 * v * u * u * b[2][k] + u * u * u * b[3][k],
            ),
            D = [0, 1].map(
              k => 3 * v * v * (b[1][k] - b[0][k]) + 6 * v * u * (b[2][k] - b[1][k]) + 3 * u * u * (b[3][k] - b[2][k]),
            );
          A += (w / 2) * 0.5 * (P[0] * D[1] - P[1] * D[0]);
        }
      }
      return Math.abs(A);
    })();
  row('closed spline', sk([sp], { h: 4 }), area * 4);
  // an open spline closed off by a straight line (a D shape)
  const open = {
    t: 'spline',
    p: [
      [0, 0],
      [10, 14],
      [25, 16],
      [40, 0],
    ] as [number, number][],
  };
  let A2 = 0;
  for (let i = 0; i < 3; i++) {
    const b = bezierOf(open, i);
    for (const [x, w] of g) {
      const u = (x + 1) / 2,
        v = 1 - u,
        P = [0, 1].map(
          k => v * v * v * b[0][k] + 3 * v * v * u * b[1][k] + 3 * v * u * u * b[2][k] + u * u * u * b[3][k],
        ),
        D = [0, 1].map(
          k => 3 * v * v * (b[1][k] - b[0][k]) + 6 * v * u * (b[2][k] - b[1][k]) + 3 * u * u * (b[3][k] - b[2][k]),
        );
      A2 += (w / 2) * 0.5 * (P[0] * D[1] - P[1] * D[0]);
    }
  }
  row('spline + line', sk([open, { t: 'line', a: [40, 0], b: [0, 0] }], { h: 3 }), Math.abs(A2) * 3);
}
// lofts and sweeps: every one checked against its textbook volume
{
  const circ = (r: number, c: [number, number] = [0, 0]) => ({ t: 'circle', c, r });
  const up: [number, number, number, number] = [Math.SQRT1_2, 0, 0, Math.SQRT1_2]; // a sketch standing up: its y is the world's z
  const turn = (a: number): [number, number, number, number] => {
    // stood up, then turned a about z
    const h = a / 2;
    return [
      Math.SQRT1_2 * Math.cos(h),
      Math.SQRT1_2 * Math.sin(h),
      Math.SQRT1_2 * Math.sin(h),
      Math.SQRT1_2 * Math.cos(h),
    ];
  };
  const at = (e: any, z: number, x: any = {}) => sk(e, { ...x }) && { ...sk(e), pos: [0, 0, z], ...x };
  const lines = (e: any, x: any = {}) => ({ ...sk(e, { op: 'lines' }), ...x });
  const L = (params: any, kids: any[]) => N('loft', params, { children: kids });
  const W = (params: any, kids: any[]) => N('sweep', params, { children: kids });
  row('loft squares', L({ ruled: 1 }, [at(rect(-10, -10, 20, 20), 0), at(rect(-5, -5, 10, 10), 30)]), 7000);
  row('loft squares smooth', L({}, [at(rect(-10, -10, 20, 20), 0), at(rect(-5, -5, 10, 10), 30)]), 7000);
  row('loft 3 circles', L({}, [at([circ(10)], 0), at([circ(10)], 10), at([circ(10)], 30)]), P * 100 * 30);
  row('loft to a point', L({ tip: 30 }, [at([circ(10)], 0)]), (P * 100 * 30) / 3);
  row(
    'loft with a hole',
    L({ ruled: 1 }, [at([circ(10), circ(5)], 0), at([circ(5), circ(2.5)], 30)]),
    ((P * 30) / 3) * (100 + 25 + 50 - (25 + 6.25 + 12.5)),
  );
  row(
    'loft on a centre line',
    L({}, [at([circ(5)], 0), at([circ(5)], 30), lines([{ t: 'line', a: [0, 0], b: [0, 30] }], { q: up })]),
    P * 25 * 30,
  );
  row(
    'loft closed ring',
    L(
      { ruled: 1, closed: 1 },
      [0, 1, 2, 3].map(k => ({ ...sk(rect(15, 0, 10, 10)), q: turn((k * P) / 2) })),
    ),
    8000,
  );
  const bend = [
    { t: 'line', a: [0, 0], b: [0, 30] },
    { t: 'arc', a: [0, 30], m: [10 * (1 - Math.SQRT1_2), 30 + 10 * Math.SQRT1_2], b: [10, 40] },
    { t: 'line', a: [10, 40], b: [30, 40] },
  ];
  const long = 50 + 5 * P;
  row('sweep round a bend', W({}, [sk([circ(2)]), lines(bend, { q: up })]), P * 4 * long);
  row('sweep a tube round a bend', W({}, [sk([circ(3), circ(2)]), lines(bend, { q: up })]), P * 5 * long);
  row(
    'sweep path drawn backwards',
    W({}, [sk([circ(2)]), lines(bend.map(e => ({ ...e, a: e.b, b: e.a })).reverse(), { q: up })]),
    P * 4 * long,
  );
  const straight = lines([{ t: 'line', a: [0, 0], b: [0, 60] }], { q: up });
  row('sweep getting smaller', W({ scale: 0.5 }, [sk([circ(2)]), straight]), ((P * 60) / 3) * (4 + 1 + 2));
  row('sweep half way', W({ dist: 0.5 }, [sk([circ(2)]), straight]), P * 4 * 30);
  row(
    'sweep parallel',
    W({ orient: 'parallel' }, [sk(rect(-5, -5, 10, 10)), lines([{ t: 'line', a: [0, 0], b: [20, 30] }], { q: up })]),
    3000,
  );
  row(
    'sweep twisted',
    W({ twist: 90 }, [sk(rect(-5, -5, 10, 10)), lines([{ t: 'line', a: [0, 0], b: [0, 30] }], { q: up })]),
    3000,
  );
  row(
    'sweep on a guide rail',
    W({}, [
      sk([circ(5)]),
      lines([{ t: 'line', a: [0, 0], b: [0, 30] }], { q: up }),
      lines([{ t: 'line', a: [5, 0], b: [10, 30] }], { q: up }),
    ]),
    ((P * 30) / 3) * (25 + 100 + 50),
  );
  {
    // a curved rail: the same shape as spinning the area under the rail round the path
    const arc = { t: 'arc', a: [5, 0], m: [8, 15], b: [5, 30] };
    const spun = build(
      sk(
        [
          arc,
          { t: 'line', a: [5, 30], b: [0, 30] },
          { t: 'line', a: [0, 30], b: [0, 0] },
          { t: 'line', a: [0, 0], b: [5, 0] },
        ],
        { op: 'revolve', axis: { a: [0, 0], b: [0, 1] } },
      ),
    ).volume;
    row(
      'sweep on a curved rail',
      W({}, [sk([circ(5)]), lines([{ t: 'line', a: [0, 0], b: [0, 30] }], { q: up }), lines([arc], { q: up })]),
      spun,
    );
  }
  // a profile centred on its path sweeps its area times the path's length, however it turns (Pappus)
  row('sweep twisted round a bend', W({ twist: 180 }, [sk(rect(-2, -2, 4, 4)), lines(bend, { q: up })]), 16 * long);
  {
    // the end of a 45° twist is turned 45°: its corners point along the axes, so it is 10√2 across
    const sh = solid(
      W({ twist: 45 }, [sk(rect(-5, -5, 10, 10)), lines([{ t: 'line', a: [0, 0], b: [0, 30] }], { q: up })]),
    ).shape;
    const b = (sh.intersect(r.makeBox([-20, -20, 29.99], [20, 20, 30]) as any) as any).boundingBox.bounds,
      w = b[1][0] - b[0][0];
    console.log(
      'sweep twist end turned'.padEnd(22),
      Math.abs(w - 10 * Math.SQRT2) < 1e-3 ? '✓' : '✗ WANT ' + (10 * Math.SQRT2).toFixed(3) + ' GOT ' + w.toFixed(3),
    );
  }
  row(
    'sweep round a circle',
    W({}, [{ ...sk([circ(3)]), pos: [20, 0, 0], q: up }, lines([circ(20)])]),
    2 * P * P * 20 * 9,
  );
}
row('intersect', N('group', { op: 'intersect' }, { children: [N('box'), N('box', {}, { pos: [10, 0, 0] })] }), 4000);
row(
  'rotated',
  N('group', { scale: 2 }, { children: [N('box', {}, { q: [Math.sin(P / 8), 0, 0, Math.cos(P / 8)] })] }),
  64000,
);
import { sheet, faceOutline, dxf } from '../src/kernel/drawing';
import { writeFileSync } from 'fs';
{
  const t = performance.now();
  const v = sheet([plate]);
  console.log(
    'sheet',
    (performance.now() - t).toFixed(0) + 'ms',
    v
      .map(
        x =>
          x.name +
          ' vis' +
          x.vis.length +
          ' hid' +
          x.hid.length +
          ' ' +
          x.min.map(q => q.toFixed(1)) +
          '→' +
          x.max.map(q => q.toFixed(1)) +
          ' arcs' +
          x.vis.filter(p => p.t === 'arc').length,
      )
      .join('\n      '),
  );
  const b = build(plate);
  const i = b.faces.findIndex(f => f.n[2] > 0.9);
  const o = faceOutline(plate, i);
  console.log('outline', o.map(p => p.t + (p.t === 'arc' ? p.r.toFixed(1) : '')).join());
  writeFileSync('test/out/o.dxf', dxf([{ name: 'CUT', color: 1, prims: o }]));
}
{
  const g = N(
    'group',
    {},
    {
      children: [N('box', { w: 40, d: 40 }), N('cylinder', { w: 12, d: 12, h: 40 }, { hole: true, pos: [0, 0, -10] })],
    },
  );
  const b = build(g);
  const top = b.faces.find(f => f.n[2] > 0.9)!.ref;
  const e = b.edges.filter(e => e.kind === 'line' && e.m[2] > 19.9)[0].ref;
  row('T hollow w/ hole', { ...g, steps: [{ type: 'hollow', refs: [top], v: 2 }] });
  row('T hollow w/ round', {
    ...g,
    steps: [
      { type: 'round', refs: [e], v: 5 },
      { type: 'hollow', refs: [top], v: 2 },
    ],
  });
  const g2 = N('box', { w: 40, d: 40 });
  row('T round r5 hollow2 nohole', {
    ...g2,
    steps: [
      { type: 'round', refs: [e], v: 5 },
      { type: 'hollow', refs: [top], v: 2 },
    ],
  });
  row('T bevel hollow', {
    ...g2,
    steps: [
      { type: 'bevel', refs: [e], v: 5 },
      { type: 'hollow', refs: [top], v: 2 },
    ],
  });
}
{
  const b = build(N('box', { w: 40, d: 40 }));
  const t = b.faces.find(f => f.n[2] > 0.9)!.ref,
    e = b.edges.map(x => x.ref),
    te = b.edges.filter(x => x.m[2] > 19).map(x => x.ref);
  row(
    'T all edges r5 hollow 2',
    N(
      'box',
      { w: 40, d: 40 },
      {
        steps: [
          { type: 'round', refs: e, v: 5 },
          { type: 'hollow', refs: [t], v: 2 },
        ],
      },
    ),
  );
  row(
    'T top edges r3 hollow 3',
    N(
      'box',
      { w: 40, d: 40 },
      {
        steps: [
          { type: 'round', refs: te, v: 3 },
          { type: 'hollow', refs: [t], v: 3 },
        ],
      },
    ),
  );
  row(
    'T top r3 hollow 5',
    N(
      'box',
      { w: 40, d: 40 },
      {
        steps: [
          { type: 'round', refs: te, v: 3 },
          { type: 'hollow', refs: [t], v: 5 },
        ],
      },
    ),
  );
  row('T hollow 30', N('box', { w: 40, d: 40 }, { steps: [{ type: 'hollow', refs: [t], v: 30 }] }));
  const c = build(N('cylinder'));
  row(
    'T cyl hollow',
    N('cylinder', {}, { steps: [{ type: 'hollow', refs: [c.faces.find(f => f.n[2] > 0.9)!.ref], v: 2 }] }),
    Math.PI * (100 * 20 - 64 * 18),
  );
}
{
  // pegs at known places: A on top at (-15,-10), B on the front face at (10, z3), C on the right face at (y 8, z 3)
  const g = N(
    'group',
    {},
    {
      children: [
        N('box', { w: 60, d: 40, h: 10 }),
        N('cylinder', { w: 4, d: 4, h: 5 }, { pos: [-15, -10, 10] }),
        N('box', { w: 6, d: 5, h: 2 }, { pos: [10, -22, 2] }),
        N('box', { w: 5, d: 3, h: 2 }, { pos: [32, 8, 2] }),
      ],
    },
  );
  const v = sheet([g]);
  const c = (p: any) =>
    p.t === 'arc' && p.r.toFixed(1) === '2.0' ? 'circle@' + p.c.map((x: number) => x.toFixed(1)) : null;
  for (const x of v) {
    const L = (l: any[]) => l.map(c).filter(Boolean).slice(0, 1).join();
    console.log(
      'V',
      x.name,
      'vis',
      L(x.vis),
      'hid',
      L(x.hid),
      'range',
      x.min.map(q => q.toFixed(1)).join(),
      '→',
      x.max.map(q => q.toFixed(1)).join(),
      'small boxes visible at',
      [
        ...new Set(
          x.vis
            .filter(
              (p: any) =>
                p.t === 'line' &&
                Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]) < 6.5 &&
                Math.abs(p.a[1] - p.b[1]) < 0.01,
            )
            .map((p: any) => ((p.a[0] + p.b[0]) / 2).toFixed(1) + ',' + p.a[1].toFixed(1)),
        ),
      ].join(' '),
    );
  }
}

{
  // critter bits: no textbook formula, so check they are solid, the size asked for, sit on the mat, and survive odd sizes
  const L = ['earpoint', 'earround', 'paw', 'nose', 'claw', 'tail', 'bone'];
  let bad = 0;
  const R0 = (l: string, n: any) => {
    const b = row(l, n);
    const sz = b.max.map((v, i) => v - b.min[i]);
    const p = n.params;
    const bx = sz[0] * sz[1] * sz[2];
    const ok = !b.fatal && b.volume > bx * 0.08 && b.volume < bx && Math.abs(b.min[2]) < 0.6 * (p.w / 10 + 0.2);
    if (!ok) {
      bad++;
      console.log('✗ ' + l);
    }
  };
  for (const t of L) {
    R0('C ' + t, N(t));
    R0(
      'C ' + t + ' big',
      N(
        t,
        Object.fromEntries(
          Object.entries(SHAPES[t].params).map(([k, v]) => [k, ['w', 'd', 'h'].includes(k) ? (v as number) * 4 : v]),
        ),
      ),
    );
  }
  R0('C paw 3', N('paw', { toes: 3 }));
  R0('C paw 5 claws', N('paw', { toes: 5, claws: 5 }));
  R0('C straight claw', N('claw', { curve: 0 }));
  R0('C hook claw', N('claw', { curve: 110 }));
  R0('C straight tail', N('tail', { curl: 0 }));
  R0('C curly tail', N('tail', { curl: 110 }));
  R0('C thin ear', N('earpoint', { d: 3, w: 30, h: 50 }));
  R0('C flat ear', N('earround', { scoop: 0 }));
  R0('C long ear', N('earround', { w: 12, h: 44 }));
  console.log('critter bits wrong:', bad);
}
