// Checks the sketch rule solver against answers worked out by hand: each rule holds after solving, the freedom count
// matches the textbook count for each shape, clashing and repeated rules are caught, and dragging moves only what it
// should.
import { solve, freedom, addRule, changeSize, sizesFor, measure } from '../src/app/sketch/solver';
import { offers, withoutEntity, type Constraint } from '../src/app/sketch/constraints';
import type { Entity, V2 } from '../src/shared/types';
import { trim, extend, fillet, offset, mirror, polygon, slot, centreRect, tangentArc } from '../src/app/sketch/edit';
import { regionsOf } from '../src/shared/sketch2d';
import { pointOn } from '../src/shared/curves';
const cross2 = (a: number[], b: number[]) =>
  (a[0] * b[1] - a[1] * b[0]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]));
const pointOnE = (e: any, t: number) => pointOn(e, t);
import { evalExpr } from '../src/shared/expr';
import { namedValues, relinkSketch } from '../src/app/sketch/names';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
const L = (a: V2, b: V2): Entity => ({ t: 'line', a, b });
const len = (e: Entity) => (e.t === 'line' ? Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) : NaN);
const rect = (): Entity[] => [L([0, 0], [40, 1]), L([40, 1], [41, 20]), L([41, 20], [1, 21]), L([1, 21], [0, 0])];

// A lone line can move four ways: two for each end.
ok('one line has 4 freedoms', freedom([L([0, 0], [10, 3])], []).free === 4);
ok('one circle has 3 freedoms', freedom([{ t: 'circle', c: [0, 0], r: 5 }], []).free === 3);
ok('one arc has 5 freedoms', freedom([{ t: 'arc', a: [5, 0], m: [0, 5], b: [-5, 0] }], []).free === 5);
// Four joined lines: 8 numbers (four shared corners).
ok('closed quadrilateral has 8 freedoms', freedom(rect(), []).free === 8);

// A rectangle made square and level: two levels, two uprights.
{
  let ents = rect(),
    rules: Constraint[] = [];
  for (const c of [
    { t: 'horizontal', e: 0 },
    { t: 'vertical', e: 1 },
    { t: 'horizontal', e: 2 },
    { t: 'vertical', e: 3 },
  ] as Constraint[]) {
    const r = addRule(ents, rules, c);
    if (!r.ok) {
      ok('rectangle rule added', false, r.why);
      continue;
    }
    ents = r.ents;
    rules = r.rules;
  }
  const e = ents as Extract<Entity, { t: 'line' }>[];
  ok('rectangle edges level', near(e[0].a[1], e[0].b[1]) && near(e[2].a[1], e[2].b[1]));
  ok('rectangle edges upright', near(e[1].a[0], e[1].b[0]) && near(e[3].a[0], e[3].b[0]));
  ok(
    'rectangle corners still joined',
    ents.every((x, i) => (x as any).b.every((v: number, k: number) => near(v, (ents[(i + 1) % 4] as any).a[k]))),
  );
  ok('rectangle has 4 freedoms left', freedom(ents, rules).free === 4, String(freedom(ents, rules).free));
  // a fifth level rule on the bottom is already decided by the others
  const again = addRule(ents, rules, { t: 'parallel', e1: 0, e2: 2 });
  ok('a repeated rule is refused', !again.ok);
  // width, height and a pinned corner settle it completely
  for (const c of [
    { t: 'length', e: 0, v: 50 },
    { t: 'length', e: 1, v: 30 },
    { t: 'fix', p: { e: 0, k: 'a' } },
  ] as Constraint[]) {
    const r = addRule(ents, rules, c);
    if (r.ok) {
      ents = r.ents;
      rules = r.rules;
    } else ok('size added', false, r.why);
  }
  ok('width is 50', near(len(ents[0]), 50) && near(len(ents[2]), 50), len(ents[0]).toFixed(9));
  ok('height is 30', near(len(ents[1]), 30) && near(len(ents[3]), 30));
  const f = freedom(ents, rules);
  ok('fully set rectangle has 0 freedoms', f.free === 0, String(f.free));
  ok('every edge shows as fully set', f.done.every(Boolean));
  // a third size is too many: it becomes a reference size
  const extra = addRule(ents, rules, { t: 'length', e: 2, v: 50 });
  ok('an extra size becomes a reference', extra.ok && (extra.rules.at(-1) as any).ref === true);
  // changing a size moves the drawing and keeps every rule
  const big = changeSize(
    ents,
    rules,
    rules.findIndex(r => r.t === 'length' && r.e === 0),
    120,
  );
  ok('width changed to 120', big.ok && near(len(big.ents[0]), 120) && near(len(big.ents[1]), 30));
  ok('pinned corner stayed put', big.ok && near((big.ents[0] as any).a[0], (ents[0] as any).a[0]));
  // dragging a corner of a fully set shape can't move it
  const d = solve(ents, rules, [{ p: { e: 1, k: 'b' }, to: [200, 200] }]);
  ok('fully set shape ignores a drag', d.ok && near((d.ents[1] as any).b[0], (ents[1] as any).b[0]));
}

// Dragging a free line's end moves only that end.
{
  const ents = [L([0, 0], [10, 0])],
    s = solve(ents, [{ t: 'horizontal', e: 0 }], [{ p: { e: 0, k: 'b' }, to: [20, 5] }]);
  ok('drag: dragged end follows along the level', s.ok && near((s.ents[0] as any).b[0], 20, 1e-3));
  // to stay level, the far end has to rise too; it shouldn't slide sideways
  ok('drag: other end rises with it and does not slide', s.ok && near((s.ents[0] as any).a[0], 0, 1e-3));
  ok('drag: line stays level', s.ok && near((s.ents[0] as any).a[1], (s.ents[0] as any).b[1]));
}

// Perpendicular, parallel and angle.
{
  const ents = [L([0, 0], [10, 1]), L([10, 1], [11, 10])],
    p = addRule(ents, [], { t: 'perpendicular', e1: 0, e2: 1 });
  const dot = (e: Entity[]) => {
    const a = e[0] as any,
      b = e[1] as any;
    return (a.b[0] - a.a[0]) * (b.b[0] - b.a[0]) + (a.b[1] - a.a[1]) * (b.b[1] - b.a[1]);
  };
  ok('square corner', p.ok && near(dot(p.ents), 0));
  const q = addRule(ents, [], { t: 'parallel', e1: 0, e2: 1 });
  ok(
    'parallel lines',
    q.ok && near(Math.abs(measure(q.ents, { t: 'angle', e1: 0, e2: 1, s: 1, v: 0 }) % 180), 0, 1e-6),
  );
  const a = addRule(ents, [], { t: 'angle', e1: 0, e2: 1, s: 1, v: 60 });
  ok('60° angle', a.ok && near(measure(a.ents, { t: 'angle', e1: 0, e2: 1, s: 1, v: 0 }), 60, 1e-6));
}

// Tangent line and circle, concentric, equal circles, point on circle, midpoint, symmetry.
{
  const ents: Entity[] = [L([-20, 6], [20, 6]), { t: 'circle', c: [0, 0], r: 5 }, { t: 'circle', c: [1, 1], r: 9 }];
  const t = addRule(ents, [], { t: 'tangent', e1: 0, e2: 1, s: -1 });
  ok(
    'line touches circle',
    t.ok && near(Math.abs((t.ents[0] as any).a[1] - (t.ents[1] as any).c[1]), (t.ents[1] as any).r),
  );
  const c = addRule(ents, [], { t: 'concentric', e1: 1, e2: 2 });
  ok(
    'same centre',
    c.ok &&
      near((c.ents[1] as any).c[0], (c.ents[2] as any).c[0]) &&
      near((c.ents[1] as any).c[1], (c.ents[2] as any).c[1]),
  );
  const e = addRule(ents, [], { t: 'equal', e1: 1, e2: 2 });
  ok('equal circles', e.ok && near((e.ents[1] as any).r, (e.ents[2] as any).r));
  const o = addRule(ents, [], { t: 'onCurve', p: { e: 0, k: 'a' }, e: 1 });
  ok(
    'point on circle',
    o.ok &&
      near(
        Math.hypot(
          (o.ents[0] as any).a[0] - (o.ents[1] as any).c[0],
          (o.ents[0] as any).a[1] - (o.ents[1] as any).c[1],
        ),
        (o.ents[1] as any).r,
      ),
  );
  const m = addRule(ents, [], { t: 'midpoint', p: { e: 1, k: 'c' }, e: 0 });
  const ln = m.ok ? (m.ents[0] as any) : null,
    ctr = m.ok ? (m.ents[1] as any).c : null;
  ok(
    'centre at the middle of the line',
    !!ln && near(ctr[0], (ln.a[0] + ln.b[0]) / 2) && near(ctr[1], (ln.a[1] + ln.b[1]) / 2),
  );
  const tt = addRule(ents, [], { t: 'tangent', e1: 1, e2: 2, s: -1 });
  ok(
    'circle inside circle, touching',
    tt.ok &&
      near(
        Math.hypot(
          (tt.ents[1] as any).c[0] - (tt.ents[2] as any).c[0],
          (tt.ents[1] as any).c[1] - (tt.ents[2] as any).c[1],
        ),
        Math.abs((tt.ents[1] as any).r - (tt.ents[2] as any).r),
      ),
  );
}
{
  const ents: Entity[] = [L([0, -10], [0, 10]), L([-5, 1], [7, 3])];
  const s = addRule(ents, [], { t: 'symmetric', p1: { e: 1, k: 'a' }, p2: { e: 1, k: 'b' }, e: 0 });
  const b = s.ok ? (s.ents[1] as any) : null,
    ax = s.ok ? (s.ents[0] as any) : null;
  // the mirror line must cut the join between the two points at right angles, through its middle
  const d = ax && [ax.b[0] - ax.a[0], ax.b[1] - ax.a[1]],
    w = b && [b.b[0] - b.a[0], b.b[1] - b.a[1]],
    mid = b && [(b.a[0] + b.b[0]) / 2 - ax.a[0], (b.a[1] + b.b[1]) / 2 - ax.a[1]];
  ok(
    'points mirrored across the line',
    !!b && near(d[0] * w[0] + d[1] * w[1], 0) && near(d[0] * mid[1] - d[1] * mid[0], 0),
  );
}

// Arcs: radius size and tangent to a joined line, the arc keeps its direction.
{
  const ents: Entity[] = [L([-10, 0], [0, 0]), { t: 'arc', a: [0, 0], m: [3, 4], b: [8, 1] }];
  const t = addRule(ents, [], { t: 'tangent', e1: 0, e2: 1, s: 1 });
  const r = t.ok ? addRule(t.ents, t.rules, { t: 'radius', e: 1, v: 12 }) : t;
  ok('arc radius 12', r.ok && near(measure(r.ents, { t: 'radius', e: 1, v: 0 }), 12, 1e-6));
  const arc = r.ok ? (r.ents[1] as any) : null;
  const ln = r.ok ? (r.ents[0] as any) : null;
  ok('arc still starts at the line end', !!arc && near(arc.a[0], ln.b[0]) && near(arc.a[1], ln.b[1]));
  const ctr = r.ok
    ? (() => {
        const q = sizesFor([{ e: 1 }], r.ents);
        void q;
        const { a, m, b } = arc,
          d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])),
          s1 = a[0] ** 2 + a[1] ** 2,
          s2 = m[0] ** 2 + m[1] ** 2,
          s3 = b[0] ** 2 + b[1] ** 2;
        return [
          (s1 * (m[1] - b[1]) + s2 * (b[1] - a[1]) + s3 * (a[1] - m[1])) / d,
          (s1 * (b[0] - m[0]) + s2 * (a[0] - b[0]) + s3 * (m[0] - a[0])) / d,
        ];
      })()
    : [0, 0];
  ok(
    'line and arc joined smoothly have 6 freedoms',
    t.ok && freedom(t.ents, t.rules).free === 6,
    t.ok ? String(freedom(t.ents, t.rules).free) : '',
  );
  ok(
    'line meets the arc smoothly (radius square to the line)',
    !!arc && near((ln.b[0] - ln.a[0]) * (arc.a[0] - ctr[0]) + (ln.b[1] - ln.a[1]) * (arc.a[1] - ctr[1]), 0, 1e-5),
  );
}

// Clashing rules are refused.
{
  const ents = [L([0, 0], [10, 2])],
    h = addRule(ents, [], { t: 'horizontal', e: 0 });
  const v = h.ok ? addRule(h.ents, h.rules, { t: 'vertical', e: 0 }) : h;
  ok('level and upright on one line is refused', !v.ok);
}

// Sizes offered for what is picked, made from the current measurements.
{
  const ents: Entity[] = [L([0, 0], [30, 40]), { t: 'circle', c: [0, 0], r: 5 }];
  const s = sizesFor([{ e: 0 }], ents);
  ok('a line offers its length', s[0]?.rule.t === 'length' && near((s[0].rule as any).v, 50));
  const c = sizesFor([{ e: 1 }], ents);
  ok('a circle offers its diameter', c[0]?.rule.t === 'radius' && near((c[0].rule as any).v, 10));
  const p = sizesFor([{ p: { e: 0, k: 'a' } }, { p: { e: 0, k: 'b' } }], ents);
  ok('two points offer distance, across and up', p.map(x => x.name).join() === 'Distance,Across,Up');
  ok('two lines offer the right rules', offers([{ e: 0 }, { e: 0 }], ents).length > 0);
}

// Deleting a line drops its rules and renumbers the rest.
{
  const r = withoutEntity(
    [
      { t: 'horizontal', e: 0 },
      { t: 'parallel', e1: 1, e2: 2 },
      { t: 'length', e: 2, v: 5 },
    ],
    0,
  );
  ok('rules renumbered after a delete', r.length === 2 && (r[0] as any).e1 === 0 && (r[1] as any).e === 1);
}

// Speed: a traced outline of 400 joined lines with a few rules still solves a drag quickly.
{
  const ents: Entity[] = [];
  const n = 400;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2,
      t1 = ((i + 1) / n) * Math.PI * 2;
    ents.push(L([50 * Math.cos(t0), 50 * Math.sin(t0)], [50 * Math.cos(t1), 50 * Math.sin(t1)]));
  }
  const rules: Constraint[] = [
    { t: 'horizontal', e: 0 },
    { t: 'length', e: 5, v: 1 },
  ];
  const t0 = performance.now(),
    s = solve(ents, rules, [{ p: { e: 100, k: 'a' }, to: [3, 60] }]),
    t1 = performance.now(),
    f = freedom(s.ents, rules),
    t2 = performance.now();
  ok('400-line drag solves', s.ok, `${(t1 - t0).toFixed(0)} ms`);
  ok('400-line freedom count', f.free === 798, `${f.free} in ${(t2 - t1).toFixed(0)} ms`);
}

// ---------- editing tools ----------
const area = (ents: Entity[]) => regionsOf(ents).regions.reduce((a, r) => a + Math.abs(r.loop.area), 0);
{
  // a cross: trimming the right arm of the level line leaves its left part, up to the crossing
  const ents: Entity[] = [L([-10, 0], [10, 0]), L([0, -10], [0, 10])],
    t = trim(ents, [{ t: 'horizontal', e: 0 }], 0, [6, 0]);
  const left = t.ok
    ? (t.ents.find(e => e.t === 'line' && Math.abs((e as any).a[1]) < 1e-9 && Math.abs((e as any).b[1]) < 1e-9) as any)
    : null;
  ok(
    'trim keeps the piece on the other side of the crossing',
    !!left && near(Math.min(left.a[0], left.b[0]), -10) && near(Math.max(left.a[0], left.b[0]), 0),
  );
  ok(
    'trim drops the rules on what it cut, and holds the new end on the line',
    t.ok && t.rules.length === 1 && t.rules[0].t === 'onCurve',
  );
  // a circle cut by a line through its middle: trimming the top half leaves the bottom half as an arc
  const c: Entity[] = [{ t: 'circle', c: [0, 0], r: 5 }, L([-8, 0], [8, 0])],
    u = trim(c, [], 0, [0, 5]);
  const arc = u.ok ? (u.ents.find(e => e.t === 'arc') as any) : null;
  ok('trim turns a circle into the arc that is left', !!arc && arc.m[1] < -4.9, arc ? JSON.stringify(arc.m) : '');
  const lone = trim([L([0, 0], [5, 0])], [], 0, [2, 0]);
  ok('trimming something nothing crosses deletes it', lone.ok && lone.ents.length === 0);
}
{
  const ents: Entity[] = [L([0, 0], [4, 0]), L([10, -5], [10, 5])],
    x = extend(ents, [], 0, [3.9, 0]);
  ok('extend runs the line on to the next one', x.ok && near((x.ents[0] as any).b[0], 10));
  ok('extend with nothing ahead is refused', !extend([L([0, 0], [4, 0])], [], 0, [4, 0]).ok);
}
{
  // a square corner rounded with radius 3: the lines stop 3 short of the corner, and the area loses (4 - π)·9/4
  const sq: Entity[] = [L([0, 0], [20, 0]), L([20, 0], [20, 20]), L([20, 20], [0, 20]), L([0, 20], [0, 0])],
    f = fillet(sq, [], [20, 0], 3);
  ok('fillet rounds the corner', f.ok && f.ents.length === 5);
  ok(
    'fillet area is exact',
    f.ok && near(area(f.ents), 400 - 9 + (Math.PI * 9) / 4, 0.05),
    f.ok ? String(area(f.ents)) : '',
  );
  ok(
    'fillet comes with tangent rules and its radius',
    f.ok && f.rules.filter(r => r.t === 'tangent').length === 2 && f.rules.some(r => r.t === 'radius' && r.v === 3),
  );
  const kept = f.ok ? solve(f.ents, f.rules) : null;
  ok('the filleted sketch solves as it is', !!kept?.ok);
  ok('a radius too big is refused', !fillet(sq, [], [20, 0], 25).ok);
  // a 60° corner: tangent points at r/tan(30°)
  const v: Entity[] = [L([0, 0], [20, 0]), L([0, 0], [10, 17.320508075688775])],
    g = fillet(v, [], [0, 0], 2);
  ok('fillet in a 60° corner touches at r/tan 30°', g.ok && near((g.ents[0] as any).a[0], 2 / Math.tan(Math.PI / 6)));
}
{
  // a 20x10 rectangle (counter-clockwise) offset by 2 outward is 24x14
  const r: Entity[] = [L([0, 0], [20, 0]), L([20, 0], [20, 10]), L([20, 10], [0, 10]), L([0, 10], [0, 0])],
    o = offset(r, [], [0, 1, 2, 3], 2),
    copy = o.ok ? o.ents.slice(4) : [];
  ok(
    'offset of a closed loop goes outward',
    copy.length === 4 && near(area(copy), 24 * 14),
    copy.length ? String(area(copy)) : '',
  );
  const inner = offset(r, [], [0, 1, 2, 3], -2);
  ok('a negative offset goes inward', inner.ok && near(area(inner.ents.slice(4)), 16 * 6));
  const c = offset([{ t: 'circle', c: [0, 0], r: 5 }], [], [0], 1.5);
  ok('a circle offsets to a bigger circle', c.ok && near((c.ents[1] as any).r, 6.5));
  // a rounded rectangle (lines and arcs) keeps its corners round when offset
  const f = fillet(r, [], [20, 0], 3),
    rr = f.ok ? offset(f.ents, [], [0, 1, 2, 3, 4], 1) : f,
    copy2 = rr.ok ? rr.ents.slice(5) : [];
  ok('offset of lines and an arc stays closed', copy2.length === 5 && regionsOf(copy2).regions.length === 1);
}
{
  const ents: Entity[] = [L([0, -10], [0, 10]), L([2, 1], [6, 4]), { t: 'circle', c: [3, -5], r: 1 }],
    m = mirror(ents, [], [1, 2], 0);
  ok('mirror copies across the line', m.ok && near((m.ents[3] as any).a[0], -2) && near((m.ents[4] as any).c[0], -3));
  const s2 = m.ok ? solve(m.ents, m.rules) : null;
  ok('mirror rules already hold', !!s2?.ok);
  // pin the mirror line, then moving the original moves its copy to the mirror spot
  const pinned = m.ok ? [...m.rules, { t: 'fix', e: 0 } as Constraint] : [],
    moved = m.ok ? solve(m.ents, pinned, [{ p: { e: 1, k: 'b' }, to: [9, 4] }]) : null;
  ok(
    'moving the original moves the copy',
    !!moved?.ok && near((moved.ents[3] as any).b[0], -9, 1e-3),
    moved?.ok ? JSON.stringify((moved.ents[3] as any).b) : '',
  );
}
{
  const h = polygon([0, 0], [10, 0], 6, 0);
  ok('hexagon has 6 sides and a construction circle', h.ents.length === 7 && h.ents[6].con === true);
  ok('solving keeps construction pieces as construction', solve(h.ents, h.rules).ents[6].con === true);
  ok('hexagon area is exact', near(area(h.ents), ((3 * Math.sqrt(3)) / 2) * 100, 1e-6));
  ok(
    'a hexagon has 4 freedoms (centre, size, turn)',
    freedom(h.ents, h.rules).free === 4,
    String(freedom(h.ents, h.rules).free),
  );
  const sl = slot([0, 0], [20, 0], 6, 0)!;
  ok('slot area is a rectangle plus a circle', near(area(sl.ents), 20 * 6 + Math.PI * 9, 0.1), String(area(sl.ents)));
  ok('slot rules already hold', solve(sl.ents, sl.rules).ok);
  ok(
    'a slot has 5 freedoms (two centres, width)',
    freedom(sl.ents, sl.rules).free === 5,
    String(freedom(sl.ents, sl.rules).free),
  );
  const cr = centreRect([5, 5], [9, 7], 0)!;
  ok('centre rectangle is 8 by 4 about its centre', near(area(cr.ents), 32) && near((cr.ents[0] as any).a[0], 1));
  const ta = tangentArc([L([0, 0], [10, 0])], 0, [10, 0], [10, 10]);
  ok(
    'tangent arc leaves the line smoothly',
    !!ta && near(ta.m[0], 15) && near(ta.m[1], 5),
    ta ? JSON.stringify(ta.m) : '',
  );
}

// ---------- named sizes ----------
{
  const n = namedValues([
    { name: 'lid', expr: 'width/2 + 1' },
    { name: 'width', expr: '40' },
    { name: 'deep', expr: '2in' },
  ]);
  ok(
    'named sizes can use each other in any order',
    n.values.lid === 21 && n.values.width === 40,
    JSON.stringify(n.values),
  );
  ok('named sizes keep units', near(n.values.deep, 50.8));
  const loop = namedValues([
    { name: 'a', expr: 'b+1' },
    { name: 'b', expr: 'a+1' },
  ]);
  ok('a circle of names is caught', !!loop.bad.a && /circle/.test(loop.bad.a), JSON.stringify(loop.bad));
  ok('a missing name is caught', /isn't there/.test(namedValues([{ name: 'a', expr: 'nope*2' }]).bad.a ?? ''));
  ok('number boxes understand names', evalExpr('Width/4 + 2', 1, { width: 40 }) === 12);
  let threw = '';
  try {
    evalExpr('wdth + 1', 1, { width: 40 });
  } catch (e: any) {
    threw = e.message;
  }
  ok('a mistyped name says so', /no named size called "wdth"/.test(threw), threw);
  ok('units and times still work beside names', evalExpr('2 x 3', 1, {}) === 6 && near(evalExpr('1in', 1, {}), 25.4));
  // a sketch size tied to a name follows it
  const ents = [L([0, 0], [40, 0])],
    rules: Constraint[] = [{ t: 'length', e: 0, v: 40, x: 'width' }],
    r = relinkSketch(ents, rules, { width: 55 });
  ok('a tied size follows its name', r.changed && near(len(r.ents[0]), 55));
}

// ---------- splines and ellipses ----------
{
  const sp: Entity = {
      t: 'spline',
      p: [
        [0, 0],
        [10, 8],
        [20, 0],
        [30, 6],
      ],
    },
    el: Entity = { t: 'ellipse', c: [0, 0], rx: 10, ry: 4, rot: 0.2 };
  ok('a spline has two freedoms per fit point', freedom([sp], []).free === 8);
  ok('an ellipse has five freedoms (centre, two radii, turn)', freedom([el], []).free === 5);
  // a line joined to the spline's end stays joined when a fit point is dragged
  const joined: Entity[] = [sp, L([30, 6], [40, 6])],
    d = solve(joined, [{ t: 'horizontal', e: 1 }], [{ p: { e: 0, k: 'p3' }, to: [32, 10] }]);
  ok(
    'dragging a spline end takes the joined line with it',
    d.ok && near((d.ents[1] as any).a[0], 32, 1e-4) && near((d.ents[1] as any).a[1], 10, 1e-4),
  );
  ok('and the line stays level', d.ok && near((d.ents[1] as any).b[1], (d.ents[1] as any).a[1]));
  // smooth where the spline meets the line
  const t = addRule(joined, [], { t: 'tangent', e1: 1, e2: 0, s: 1 });
  const s2 = t.ok ? (t.ents[0] as any) : null,
    l2 = t.ok ? (t.ents[1] as any) : null;
  ok(
    'a spline can be made tangent to a line at its end',
    !!s2 &&
      near(cross2([s2.p[3][0] - s2.p[2][0], s2.p[3][1] - s2.p[2][1]], [l2.b[0] - l2.a[0], l2.b[1] - l2.a[1]]), 0, 1e-6),
  );
  // ellipse sizes
  const r1 = addRule([el], [], { t: 'radius', e: 0, axis: 'x', v: 15 }),
    r2 = r1.ok ? addRule(r1.ents, r1.rules, { t: 'radius', e: 0, axis: 'y', v: 6 }) : r1;
  ok(
    'an ellipse takes its two radii as sizes',
    r2.ok && near((r2.ents[0] as any).rx, 15) && near((r2.ents[0] as any).ry, 6),
  );
  ok(
    'sizes are offered for an ellipse',
    sizesFor([{ e: 0 }], [el])
      .map(x => x.name)
      .join() === 'Major,Minor',
  );
  // an ellipse cut by a line and trimmed: the arc that's left keeps its ends on the line when the ellipse changes
  const cutBy: Entity[] = [{ t: 'ellipse', c: [0, 0], rx: 10, ry: 6, rot: 0 }, L([-15, 2], [15, 2])],
    tr = trim(cutBy, [], 0, [0, 6]);
  const arc = tr.ok ? (tr.ents.find(e => e.t === 'ellipse') as any) : null;
  ok('trimming an ellipse leaves an elliptical arc', !!arc && arc.s !== undefined && arc.e > arc.s);
  const grown = tr.ok
    ? addRule(tr.ents, tr.rules, { t: 'radius', e: tr.ents.findIndex(e => e.t === 'ellipse'), axis: 'x', v: 12 })
    : tr;
  const g = grown.ok ? (grown.ents.find(e => e.t === 'ellipse') as any) : null,
    ln = grown.ok ? (grown.ents.find(e => e.t === 'line') as any) : null;
  const endOnLine = (q: number[]) => Math.abs(q[1] - ln.a[1]) < 1e-6;
  ok(
    'a trimmed ellipse keeps its ends on the line when it grows',
    !!g && endOnLine(pointOnE(g, g.s)) && endOnLine(pointOnE(g, g.e)),
    g ? JSON.stringify([pointOnE(g, g.s), ln.a]) : '',
  );
  ok('trimming leaves the arc ends held on the line', tr.ok && tr.rules.filter(r => r.t === 'onCurve').length === 2);
  // trimming a spline: the piece that's left runs between the crossing and its end, exactly on the old curve
  const sc: Entity[] = [
      {
        t: 'spline',
        p: [
          [0, 0],
          [10, 10],
          [20, 0],
        ],
      },
      L([10, -5], [10, 15]),
    ],
    ts = trim(sc, [], 0, [3, 4]);
  const piece = ts.ok ? (ts.ents.find(e => e.t === 'spline') as any) : null;
  ok(
    'trimming a spline keeps the rest of it, from the crossing',
    !!piece && near(piece.s, 1, 1e-6) && near(pointOn(piece, piece.s)[0], 10, 1e-6),
    piece ? String(piece.s) : '',
  );
  // mirror a spline: the copy's fit points are mirrored and tied
  const ms = mirror([L([0, -10], [0, 10]), sp], [], [1], 0);
  ok(
    'a mirrored spline mirrors its fit points',
    ms.ok && near((ms.ents[2] as any).p[1][0], -10) && ms.rules.length === 3,
  );
  // offset a closed spline outward: a closed spline around it
  const loop: Entity = {
      t: 'spline',
      p: [
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20],
      ],
      closed: true,
    },
    off = offset([loop], [], [0], 2);
  ok(
    'offsetting a closed spline gives a bigger closed spline',
    off.ok && (off.ents[1] as any).closed && area([off.ents[1]]) > area([loop]) + 2 * 60,
    off.ok ? `${area([loop]).toFixed(1)} -> ${area([off.ents[1]]).toFixed(1)}` : '',
  );
  const offE = offset([el], [], [0], -1);
  ok('offsetting an ellipse inward gives a smaller loop', offE.ok && area([offE.ents[1]]) < area([el]));
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
