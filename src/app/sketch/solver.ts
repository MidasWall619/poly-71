// Keeps a sketch's rules (constraints and sizes) true. The drawing is turned into a list of numbers: two per point and
// one per circle radius. Points that touch share their numbers, so joined lines stay joined. Each rule becomes one or
// two equations that are zero when the rule holds. Newton's method then moves the numbers, as little as it can, until
// every equation is zero. "As little as it can" is what makes dragging feel natural: the point under the finger is
// expensive to move, everything else is cheap, and anything no rule holds stays put.
//
// The same equations also tell how much freedom is left: the rank of their Jacobian (the table of how each equation
// changes with each number) says how many numbers are decided, and which ones.
import type { Entity, V2 } from '../../shared/types';
import { arcFrom3 } from '../../shared/sketch2d';
import { pointOn, slopeOn, spans, rangeOf } from '../../shared/curves';
import { type Constraint, type PointRef, type Pick, isSize } from './constraints';

/** Points closer than this (mm) are the same point. Matches the sketcher's own test for joined ends. */
const JOIN = 1e-4;
/** An equation counts as met below this. */
const MET = 1e-9;
const TAU = Math.PI * 2;

/** One equation: the numbers it reads, and its value (zero when the rule holds). */
interface Equation {
  deps: number[];
  f: (v: Float64Array) => number;
}
type Pair = [number, number];

/** A sketch as numbers and equations. */
class System {
  /** Every number: point x and y, then circle radii. */
  values: number[] = [];
  /** Whether each number may change (pinned points may not). */
  free: boolean[] = [];
  /** Point slot ("3a", "7c") to the index of its x number; y is the next one. */
  readonly slots = new Map<string, number>();
  /** Circle entity index to the index of its radius number. */
  readonly radii = new Map<number, number>();
  /** Which way each arc runs from a to b (true: counter-clockwise). */
  readonly ccw = new Map<number, boolean>();
  /** Ellipse entity index to the indexes of its numbers: radii and turn. */
  readonly ellipses = new Map<number, { rx: number; ry: number; rot: number }>();
  /** Trimmed spline entity index to the indexes of its start and end parameters. */
  readonly ranges = new Map<number, { s: number; e: number }>();
  /** Other names for a point ("3a" is spline 3's first fit point "3p0"). */
  private readonly alias = new Map<string, string>();
  readonly equations: Equation[] = [];
  /** Size rules shown for reference only, which add no equation. */
  problems: string[] = [];

  constructor(
    readonly ents: Entity[],
    readonly rules: Constraint[],
  ) {
    this.build();
  }

  /** The x and y number indexes of a point, or null if the reference doesn't fit the drawing. */
  point(r: PointRef | undefined): Pair | null {
    if (!r) return null;
    const name = r.e + r.k,
      x = this.slots.get(this.alias.get(name) ?? name);
    return x === undefined ? null : [x, x + 1];
  }
  /** Spline i as it is for these numbers. */
  splineAt(v: Float64Array, i: number) {
    const e = this.ents[i] as Extract<Entity, { t: 'spline' }>,
      p = e.p.map((_, k) => {
        const [x, y] = this.point({ e: i, k: `p${k}` })!;
        return [v[x], v[y]] as V2;
      }),
      r = this.ranges.get(i);
    return { ...e, p, ...(r ? { s: v[r.s], e: v[r.e] } : {}) };
  }
  /** Ellipse i's centre, radii and turn for these numbers. */
  ellipseAt(v: Float64Array, i: number) {
    const n = this.ellipses.get(i)!,
      [x, y] = this.point({ e: i, k: 'c' })!;
    return { t: 'ellipse' as const, c: [v[x], v[y]] as V2, rx: v[n.rx], ry: v[n.ry], rot: v[n.rot] };
  }

  private build() {
    const ents = this.ents,
      names: string[] = [],
      spots: V2[] = [];
    const slot = (name: string, p: V2) => {
      names.push(name);
      spots.push(p);
    };
    ents.forEach((e, i) => {
      if (e.t === 'line') {
        slot(i + 'a', e.a);
        slot(i + 'b', e.b);
      } else if (e.t === 'circle') slot(i + 'c', e.c);
      else if (e.t === 'spline') {
        e.p.forEach((p, k) => slot(`${i}p${k}`, p));
        if (e.s !== undefined || e.e !== undefined) {
          const [s0, s1] = rangeOf(e);
          slot(i + 'a', pointOn(e, s0));
          slot(i + 'b', pointOn(e, s1));
        } else if (!e.closed) {
          this.alias.set(i + 'a', `${i}p0`);
          this.alias.set(i + 'b', `${i}p${e.p.length - 1}`);
        }
      } else if (e.t === 'ellipse') {
        slot(i + 'c', e.c);
        if (e.s !== undefined) {
          slot(i + 'a', pointOn(e, e.s));
          slot(i + 'b', pointOn(e, e.e!));
        }
      } else {
        const q = arcFrom3(e.a, e.m, e.b);
        slot(i + 'a', e.a);
        slot(i + 'b', e.b);
        slot(i + 'c', q ? q.c : [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]);
        this.ccw.set(i, q ? q.ccw : true);
        if (!q) this.problems.push(`Arc ${i + 1} is straight`);
      }
    });
    // Join points that touch, and points that a rule joins. The first point named keeps its place.
    const up = names.map((_, i) => i),
      root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]))),
      join = (keep: number, move: number) => {
        const a = root(keep),
          b = root(move);
        if (a !== b) up[b] = a;
      },
      index = new Map(names.map((n, i) => [n, i]));
    const order = spots.map((_, i) => i).sort((a, b) => spots[a][0] - spots[b][0]);
    for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length && spots[order[j]][0] - spots[order[i]][0] < JOIN; j++) {
        const a = spots[order[i]],
          b = spots[order[j]];
        if (Math.abs(a[1] - b[1]) < JOIN) join(Math.min(order[i], order[j]), Math.max(order[i], order[j]));
      }
    for (const c of this.rules) {
      const named = (r: PointRef) => index.get(this.alias.get(r.e + r.k) ?? r.e + r.k);
      if (c.t === 'coincident') {
        const a = named(c.p1),
          b = named(c.p2);
        if (a !== undefined && b !== undefined) join(a, b);
      } else if (c.t === 'concentric') {
        const a = index.get(c.e1 + 'c'),
          b = index.get(c.e2 + 'c');
        if (a !== undefined && b !== undefined) join(a, b);
      }
    }
    const first = new Map<number, number>();
    names.forEach((n, i) => {
      const r = root(i);
      if (!first.has(r)) {
        first.set(r, this.values.length);
        this.values.push(spots[r][0], spots[r][1]);
        this.free.push(true, true);
      }
      this.slots.set(n, first.get(r)!);
    });
    for (const [name, other] of this.alias) if (this.slots.has(other)) this.slots.set(name, this.slots.get(other)!);
    const number = (x: number) => {
      this.values.push(x);
      this.free.push(true);
      return this.values.length - 1;
    };
    ents.forEach((e, i) => {
      if (e.t === 'circle') this.radii.set(i, number(e.r));
      if (e.t === 'ellipse') this.ellipses.set(i, { rx: number(e.rx), ry: number(e.ry), rot: number(e.rot) });
      if (e.t === 'spline' && (e.s !== undefined || e.e !== undefined)) {
        const [s0, s1] = rangeOf(e);
        this.ranges.set(i, { s: number(s0), e: number(s1) });
      }
    });
    for (const c of this.rules) this.rule(c);
    ents.forEach((e, i) => {
      if (e.t === 'arc') {
        const a = this.point({ e: i, k: 'a' })!,
          b = this.point({ e: i, k: 'b' })!,
          o = this.point({ e: i, k: 'c' })!;
        this.add([...a, ...b, ...o], v => dist(v, a, o) - dist(v, b, o));
      }
      if (e.t === 'spline' && this.ranges.has(i)) {
        const r = this.ranges.get(i)!,
          fit = e.p.flatMap((_, k) => this.point({ e: i, k: `p${k}` })!);
        for (const [end, t] of [
          ['a', r.s],
          ['b', r.e],
        ] as const) {
          const P = this.point({ e: i, k: end })!;
          for (const k of [0, 1]) this.add([...fit, t, P[k]], v => pointOn(this.splineAt(v, i), v[t])[k] - v[P[k]]);
        }
      }
      if (e.t === 'ellipse' && e.s !== undefined) {
        const n = this.ellipses.get(i)!,
          c = this.point({ e: i, k: 'c' })!;
        for (const end of ['a', 'b'] as const) {
          const P = this.point({ e: i, k: end })!;
          this.add([...c, n.rx, n.ry, n.rot, ...P], v => onEllipse(this.ellipseAt(v, i), [v[P[0]], v[P[1]]]));
        }
      }
    });
  }

  private add(deps: number[], f: (v: Float64Array) => number) {
    this.equations.push({ deps: [...new Set(deps)], f });
  }
  private pin(p: Pair | null) {
    if (p) this.free[p[0]] = this.free[p[1]] = false;
  }
  private ends(e: number | undefined): [Pair, Pair] | null {
    if (e === undefined || this.ents[e]?.t !== 'line') return null;
    return [this.point({ e, k: 'a' })!, this.point({ e, k: 'b' })!];
  }
  private isFree(e: number) {
    const t = this.ents[e]?.t;
    return t === 'spline' || t === 'ellipse';
  }
  /** Every number an entity's shape depends on. */
  private depsOf(e: number): number[] {
    const en = this.ents[e];
    if (!en) return [];
    const pts = (ks: string[]) => ks.flatMap(k => this.point({ e, k: k as PointRef['k'] }) ?? []);
    if (en.t === 'spline') {
      const r = this.ranges.get(e);
      return [...pts(en.p.map((_, k) => `p${k}`)), ...pts(['a', 'b']), ...(r ? [r.s, r.e] : [])];
    }
    if (en.t === 'ellipse') {
      const n = this.ellipses.get(e)!;
      return [...pts(['c', 'a', 'b']), n.rx, n.ry, n.rot];
    }
    if (en.t === 'circle') return [...pts(['c']), this.radii.get(e)!];
    return pts(en.t === 'arc' ? ['a', 'b', 'c'] : ['a', 'b']);
  }
  /** The direction entity e runs at its end `at` (the sign doesn't matter for tangency). */
  private dirAt(v: Float64Array, e: number, at: Pair): [number, number] {
    const en = this.ents[e];
    if (en.t === 'line') {
      const L = this.ends(e)!;
      return sub(v, L[1], L[0]);
    }
    if (en.t === 'arc' || en.t === 'circle') {
      const c = this.point({ e, k: 'c' })!,
        r = sub(v, at, c);
      return [-r[1], r[0]];
    }
    const isA = this.point({ e, k: 'a' })?.[0] === at[0];
    if (en.t === 'spline') {
      const sp = this.splineAt(v, e),
        r = this.ranges.get(e),
        t = r ? v[isA ? r.s : r.e] : isA ? 0 : spans(sp);
      return slopeOn(sp, t);
    }
    const el = this.ellipseAt(v, e),
      t = ellipseAngle(el, [v[at[0]], v[at[1]]]);
    return slopeOn(el, t);
  }
  /** The point two entities share as an end (line ends, arc ends), if they do. */
  private sharedEnd(e1: number, e2: number): Pair | null {
    const ends = (e: number) =>
      this.ents[e]?.t === 'circle' ? [] : (['a', 'b'] as const).map(k => this.point({ e, k })).filter(Boolean);
    for (const p of ends(e1)) for (const q of ends(e2)) if (p![0] === q![0]) return p;
    return null;
  }
  /** A circle or arc as its centre and a way to read its radius. */
  private curve(e: number | undefined): { c: Pair; deps: number[]; r: (v: Float64Array) => number } | null {
    if (e === undefined) return null;
    const en = this.ents[e];
    if (en?.t === 'circle') {
      const c = this.point({ e, k: 'c' })!,
        ri = this.radii.get(e)!;
      return { c, deps: [...c, ri], r: v => v[ri] };
    }
    if (en?.t === 'arc') {
      const c = this.point({ e, k: 'c' })!,
        a = this.point({ e, k: 'a' })!;
      return { c, deps: [...c, ...a], r: v => dist(v, a, c) };
    }
    return null;
  }

  /** Turns one rule into its equations. */
  private rule(c: Constraint) {
    const bad = () => this.problems.push(`A ${c.t} rule refers to something that isn't there`);
    if (isSize(c) && c.ref) return;
    switch (c.t) {
      case 'horizontal':
      case 'vertical': {
        const k = c.t === 'horizontal' ? 1 : 0,
          L = c.e !== undefined ? this.ends(c.e) : null,
          p = L ? L[0] : this.point(c.p1),
          q = L ? L[1] : this.point(c.p2);
        if (!p || !q) return bad();
        return this.add([p[k], q[k]], v => v[p[k]] - v[q[k]]);
      }
      case 'parallel':
      case 'perpendicular':
      case 'collinear': {
        const A = this.ends(c.e1),
          B = this.ends(c.e2);
        if (!A || !B) return bad();
        const deps = [...A[0], ...A[1], ...B[0], ...B[1]];
        if (c.t === 'perpendicular')
          return this.add(deps, v => {
            const d1 = sub(v, A[1], A[0]),
              d2 = sub(v, B[1], B[0]);
            return (d1[0] * d2[0] + d1[1] * d2[1]) / (len(d1) * len(d2) + 1e-12);
          });
        if (c.t === 'parallel')
          return this.add(deps, v => {
            const d1 = sub(v, A[1], A[0]),
              d2 = sub(v, B[1], B[0]);
            return cross(d1, d2) / (len(d1) * len(d2) + 1e-12);
          });
        for (const end of B) this.add([...A[0], ...A[1], ...end], v => sideOf(v, A, end));
        return;
      }
      case 'equal': {
        const E1 = this.ellipses.get(c.e1),
          E2 = this.ellipses.get(c.e2);
        if (E1 && E2) {
          this.add([E1.rx, E2.rx], v => v[E1.rx] - v[E2.rx]);
          return this.add([E1.ry, E2.ry], v => v[E1.ry] - v[E2.ry]);
        }
        const A = this.ends(c.e1),
          B = this.ends(c.e2);
        if (A && B) return this.add([...A[0], ...A[1], ...B[0], ...B[1]], v => dist(v, ...A) - dist(v, ...B));
        const p = this.curve(c.e1),
          q = this.curve(c.e2);
        if (!p || !q) return bad();
        return this.add([...p.deps, ...q.deps], v => p.r(v) - q.r(v));
      }
      case 'tangent': {
        if (this.isFree(c.e1) || this.isFree(c.e2)) {
          // a spline or ellipse: smooth where it shares an end with the other
          const shared = this.sharedEnd(c.e1, c.e2);
          if (!shared) return bad();
          const deps = [...new Set([...this.depsOf(c.e1), ...this.depsOf(c.e2), ...shared])];
          return this.add(deps, v => {
            const d1 = this.dirAt(v, c.e1, shared),
              d2 = this.dirAt(v, c.e2, shared);
            return cross(d1, d2) / (len(d1) * len(d2) + 1e-12);
          });
        }
        // Where the two share an end, the touching point is known, and "square to the radius there" is a much
        // better-behaved equation than "as far from the centre as the radius" (which is only flat at the answer).
        const L = this.ends(c.e1),
          k = this.curve(c.e2),
          shared = this.sharedEnd(c.e1, c.e2);
        if (L && k && shared)
          return this.add([...L[0], ...L[1], ...k.c, ...shared], v => {
            const d = sub(v, L[1], L[0]),
              w = sub(v, shared, k.c);
            return (d[0] * w[0] + d[1] * w[1]) / (len(d) * len(w) + 1e-12);
          });
        if (L && k) return this.add([...L[0], ...L[1], ...k.deps], v => sideOf(v, L, k.c) - c.s * k.r(v));
        const p = this.curve(c.e1);
        if (!p || !k) return bad();
        if (shared)
          return this.add([...p.c, ...k.c, ...shared], v => {
            const w1 = sub(v, shared, p.c),
              w2 = sub(v, shared, k.c);
            return cross(w1, w2) / (len(w1) * len(w2) + 1e-12);
          });
        return this.add([...p.deps, ...k.deps], v => {
          const d = dist(v, p.c, k.c);
          return c.s > 0 ? d - (p.r(v) + k.r(v)) : d - Math.abs(p.r(v) - k.r(v));
        });
      }
      case 'concentric':
      case 'coincident':
        return; // handled by sharing the point
      case 'onCurve': {
        const p = this.point(c.p);
        if (!p) return bad();
        const n = this.ellipses.get(c.e);
        if (n) {
          const o = this.point({ e: c.e, k: 'c' })!;
          return this.add([...o, n.rx, n.ry, n.rot, ...p], v => onEllipse(this.ellipseAt(v, c.e), [v[p[0]], v[p[1]]]));
        }
        const L = this.ends(c.e);
        if (L) return this.add([...L[0], ...L[1], ...p], v => sideOf(v, L, p));
        const k = this.curve(c.e);
        if (!k) return bad();
        return this.add([...k.deps, ...p], v => dist(v, p, k.c) - k.r(v));
      }
      case 'midpoint': {
        const p = this.point(c.p),
          L = this.ends(c.e);
        if (!p || !L) return bad();
        for (const i of [0, 1]) this.add([p[i], L[0][i], L[1][i]], v => v[p[i]] - (v[L[0][i]] + v[L[1][i]]) / 2);
        return;
      }
      case 'symmetric': {
        const p = this.point(c.p1),
          q = this.point(c.p2),
          L = this.ends(c.e);
        if (!p || !q || !L) return bad();
        const deps = [...p, ...q, ...L[0], ...L[1]];
        this.add(deps, v => {
          const d = sub(v, L[1], L[0]),
            mx = (v[p[0]] + v[q[0]]) / 2 - v[L[0][0]],
            my = (v[p[1]] + v[q[1]]) / 2 - v[L[0][1]];
          return (d[0] * my - d[1] * mx) / (len(d) + 1e-12);
        });
        this.add(deps, v => {
          const d = sub(v, L[1], L[0]),
            w = sub(v, q, p);
          return (d[0] * w[0] + d[1] * w[1]) / (len(d) + 1e-12);
        });
        return;
      }
      case 'fix': {
        if (c.p) return this.pin(this.point(c.p));
        const e = this.ents[c.e ?? -1];
        if (!e) return bad();
        for (const k of ['a', 'b', 'c'] as const) this.pin(this.point({ e: c.e!, k }));
        const ri = this.radii.get(c.e!);
        if (ri !== undefined) this.free[ri] = false;
        return;
      }
      case 'distance': {
        const p = this.point(c.p1),
          q = this.point(c.p2);
        if (!p || !q) return bad();
        if (!c.dir) return this.add([...p, ...q], v => dist(v, p, q) - c.v);
        const k = c.dir === 'x' ? 0 : 1;
        return this.add([p[k], q[k]], v => v[q[k]] - v[p[k]] - (c.s ?? 1) * c.v);
      }
      case 'length': {
        const L = this.ends(c.e);
        if (!L) return bad();
        return this.add([...L[0], ...L[1]], v => dist(v, ...L) - c.v);
      }
      case 'pointLine': {
        const p = this.point(c.p),
          L = this.ends(c.e);
        if (!p || !L) return bad();
        return this.add([...L[0], ...L[1], ...p], v => sideOf(v, L, p) - c.s * c.v);
      }
      case 'radius': {
        const n = this.ellipses.get(c.e);
        if (n) {
          const at = c.axis === 'y' ? n.ry : n.rx;
          return this.add([at], v => (c.dia ? 2 : 1) * v[at] - c.v);
        }
        const k = this.curve(c.e);
        if (!k) return bad();
        return this.add(k.deps, v => (c.dia ? 2 : 1) * k.r(v) - c.v);
      }
      case 'angle': {
        const A = this.ends(c.e1),
          B = this.ends(c.e2);
        if (!A || !B) return bad();
        const want = (c.s * c.v * Math.PI) / 180;
        return this.add([...A[0], ...A[1], ...B[0], ...B[1]], v => {
          const d1 = sub(v, A[1], A[0]),
            d2 = sub(v, B[1], B[0]),
            t = Math.atan2(cross(d1, d2), d1[0] * d2[0] + d1[1] * d2[1]) - want;
          return Math.atan2(Math.sin(t), Math.cos(t));
        });
      }
    }
  }

  /** The drawing from a set of numbers. Arcs keep the direction they had. */
  entities(v: Float64Array): Entity[] {
    const P = (e: number, k: PointRef['k']): V2 => {
      const [x, y] = this.point({ e, k })!;
      return [v[x], v[y]];
    };
    return this.ents.map((e, i): Entity => {
      const flags = e.con ? { con: true } : {};
      if (e.t === 'line') return { t: 'line', a: P(i, 'a'), b: P(i, 'b'), ...flags };
      if (e.t === 'circle') return { t: 'circle', c: P(i, 'c'), r: v[this.radii.get(i)!], ...flags };
      if (e.t === 'spline') return { ...this.splineAt(v, i), ...flags };
      if (e.t === 'ellipse') {
        const el = this.ellipseAt(v, i);
        if (e.s === undefined) return { ...el, ...flags };
        const s0 = ellipseAngle(el, P(i, 'a'));
        let s1 = ellipseAngle(el, P(i, 'b'));
        while (s1 <= s0 + 1e-9) s1 += Math.PI * 2;
        return { ...el, s: s0, e: s1, ...flags };
      }
      const a = P(i, 'a'),
        b = P(i, 'b'),
        c = P(i, 'c'),
        r = Math.hypot(a[0] - c[0], a[1] - c[1]),
        ta = Math.atan2(a[1] - c[1], a[0] - c[0]),
        tb = Math.atan2(b[1] - c[1], b[0] - c[0]),
        ccw = this.ccw.get(i),
        sweep = ccw ? wrap(tb - ta) : wrap(ta - tb),
        tm = ta + (ccw ? sweep : -sweep) / 2;
      return { t: 'arc', a, m: [c[0] + r * Math.cos(tm), c[1] + r * Math.sin(tm)], b, ...flags };
    });
  }
}

const sub = (v: Float64Array, p: Pair, q: Pair): [number, number] => [v[p[0]] - v[q[0]], v[p[1]] - v[q[1]]];
const len = (d: [number, number]) => Math.hypot(d[0], d[1]);
const cross = (a: [number, number], b: [number, number]) => a[0] * b[1] - a[1] * b[0];
const dist = (v: Float64Array, p: Pair, q: Pair) => Math.hypot(v[p[0]] - v[q[0]], v[p[1]] - v[q[1]]);
const wrap = (t: number) => ((t % TAU) + TAU) % TAU;
/** How far point p is from ellipse el (in mm, near enough), positive outside. */
function onEllipse(el: { c: V2; rx: number; ry: number; rot: number }, p: V2): number {
  const dx = p[0] - el.c[0],
    dy = p[1] - el.c[1],
    c = Math.cos(el.rot),
    s = Math.sin(el.rot),
    x = c * dx + s * dy,
    y = -s * dx + c * dy;
  return (Math.hypot(x / el.rx, y / el.ry) - 1) * Math.min(el.rx, el.ry);
}
/** The ellipse's parameter (angle in its own frame) for a point on or near it. */
export function ellipseAngle(el: { c: V2; rx: number; ry: number; rot: number }, p: V2): number {
  const dx = p[0] - el.c[0],
    dy = p[1] - el.c[1],
    c = Math.cos(el.rot),
    s = Math.sin(el.rot);
  return Math.atan2((-s * dx + c * dy) / el.ry, (c * dx + s * dy) / el.rx);
}
/** Signed distance of point p from the line through L, positive on its left. */
function sideOf(v: Float64Array, L: [Pair, Pair], p: Pair) {
  const d = sub(v, L[1], L[0]),
    w = sub(v, p, L[0]);
  return cross(d, w) / (len(d) + 1e-12);
}

/** Each equation's slope with respect to each number it reads (central differences, accurate to about 1e-12). */
function slopes(sys: System, v: Float64Array): { d: number; g: number }[][] {
  return sys.equations.map(eq => {
    const row: { d: number; g: number }[] = [];
    for (const d of eq.deps) {
      if (!sys.free[d]) continue;
      const x = v[d],
        h = 1e-6 * (1 + Math.abs(x));
      v[d] = x + h;
      const hi = eq.f(v);
      v[d] = x - h;
      const lo = eq.f(v);
      v[d] = x;
      const g = (hi - lo) / (2 * h);
      if (g !== 0 && Number.isFinite(g)) row.push({ d, g });
    }
    return row;
  });
}

const worst = (sys: System, v: Float64Array) => sys.equations.reduce((m, eq) => Math.max(m, Math.abs(eq.f(v))), 0);
const squares = (sys: System, v: Float64Array) => sys.equations.reduce((m, eq) => m + eq.f(v) ** 2, 0);

/**
 * Moves the free numbers until every equation is met, by the smallest weighted change (Newton steps of least norm,
 * with a line search). cost[i] is how expensive number i is to move. Returns false if it can't be done.
 */
function newton(sys: System, v: Float64Array, cost: Float64Array): boolean {
  const m = sys.equations.length;
  if (!m) return true;
  for (let it = 0; it < 80; it++) {
    const r = sys.equations.map(eq => eq.f(v));
    if (r.some(x => !Number.isFinite(x))) return false;
    if (Math.max(...r.map(Math.abs)) < MET) return true;
    const J = slopes(sys, v),
      byNumber = new Map<number, { i: number; g: number }[]>();
    J.forEach((row, i) =>
      row.forEach(({ d, g }) => {
        if (!byNumber.has(d)) byNumber.set(d, []);
        byNumber.get(d)!.push({ i, g });
      }),
    );
    // A = J C⁻¹ Jᵀ, where C is the cost of moving each number
    const A = new Float64Array(m * m);
    for (const [d, list] of byNumber)
      for (const p of list) for (const q of list) A[p.i * m + q.i] += (p.g * q.g) / cost[d];
    let big = 0;
    for (let i = 0; i < m; i++) big = Math.max(big, A[i * m + i]);
    if (big === 0) return false;
    for (let i = 0; i < m; i++) A[i * m + i] += big * 1e-11 + 1e-300;
    const y = cholesky(A, m, r);
    if (!y) return false;
    const step = new Float64Array(v.length);
    for (const [d, list] of byNumber) {
      let s = 0;
      for (const p of list) s += p.g * y[p.i];
      step[d] = -s / cost[d];
    }
    const before = squares(sys, v),
      start = Float64Array.from(v);
    let t = 1,
      better = false;
    for (let k = 0; k < 14; k++, t /= 2) {
      for (let i = 0; i < v.length; i++) v[i] = start[i] + t * step[i];
      if (squares(sys, v) < before) {
        better = true;
        break;
      }
    }
    if (!better) {
      v.set(start);
      return worst(sys, v) < MET;
    }
  }
  return worst(sys, v) < 1e-7;
}

/** Solves A y = b for a symmetric positive-definite A (row-major, n by n). null if A isn't. */
function cholesky(A: Float64Array, n: number, b: number[]): Float64Array | null {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      if (i === j) {
        if (!(s > 0)) return null;
        L[i * n + i] = Math.sqrt(s);
      } else L[i * n + j] = s / L[j * n + j];
    }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k];
    y[i] = s / L[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= L[k * n + i] * y[k];
    y[i] = s / L[i * n + i];
  }
  return y;
}

/** The result of solving: the new drawing, or the reason it couldn't be done (the drawing is then unchanged). */
export type Solved = { ok: true; ents: Entity[] } | { ok: false; ents: Entity[]; why: string };

/** Where a point should be dragged to. */
export interface Drag {
  p: PointRef;
  to: V2;
}

/**
 * Makes every rule hold, changing the drawing as little as possible. With drags, those points are moved to where
 * they're asked to go and held there as firmly as the rules allow.
 */
export function solve(ents: Entity[], rules: Constraint[], drags: Drag[] = []): Solved {
  const sys = new System(ents, rules);
  if (sys.problems.length) return { ok: false, ents, why: sys.problems[0] };
  const v = Float64Array.from(sys.values),
    cost = new Float64Array(v.length).fill(1);
  for (const d of drags) {
    const p = sys.point(d.p);
    if (!p || !sys.free[p[0]]) continue;
    v[p[0]] = d.to[0];
    v[p[1]] = d.to[1];
    cost[p[0]] = cost[p[1]] = 1e6;
  }
  if (!newton(sys, v, cost)) return { ok: false, ents, why: "The rules can't all hold at once there." };
  const out = sys.entities(v);
  for (const e of out) {
    if (e.t === 'circle' && !(e.r > 1e-6)) return { ok: false, ents, why: 'A circle would shrink to nothing.' };
    if (e.t === 'line' && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) < 1e-6)
      return { ok: false, ents, why: 'A line would shrink to nothing.' };
    if (e.t === 'arc' && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) < 1e-6)
      return { ok: false, ents, why: 'An arc would shrink to nothing.' };
    if (e.t === 'ellipse' && !(e.rx > 1e-6 && e.ry > 1e-6))
      return { ok: false, ents, why: 'An ellipse would shrink to nothing.' };
  }
  return { ok: true, ents: out };
}

/** How settled a sketch is: how many ways it can still move, and which lines and points are fully decided. */
export interface Freedom {
  /** Degrees of freedom left: 0 means fully set. */
  free: number;
  /** For each entity, whether its position and size are fully decided. */
  done: boolean[];
  /** Whether a point ("3a", "7c") is fully decided. */
  pointDone: (r: PointRef) => boolean;
}

/** Works out how much freedom the drawing has left under its rules (from the rank of the equations' slopes). */
export function freedom(ents: Entity[], rules: Constraint[]): Freedom {
  const sys = new System(ents, rules),
    v = Float64Array.from(sys.values),
    J = slopes(sys, v),
    columns = new Map<number, number>();
  for (const row of J) for (const { d } of row) if (!columns.has(d)) columns.set(d, columns.size);
  const n = columns.size,
    m = J.length,
    R = J.map(row => {
      const out = new Float64Array(n);
      let s = 0;
      for (const { d, g } of row) {
        out[columns.get(d)!] = g;
        s += g * g;
      }
      s = Math.sqrt(s) || 1;
      for (let j = 0; j < n; j++) out[j] /= s;
      return out;
    });
  // Reduced row-echelon form, column by column
  const pivotRow = new Int32Array(n).fill(-1);
  let rank = 0;
  for (let col = 0; col < n && rank < m; col++) {
    let best = rank;
    for (let i = rank + 1; i < m; i++) if (Math.abs(R[i][col]) > Math.abs(R[best][col])) best = i;
    if (Math.abs(R[best][col]) < 1e-8) continue;
    [R[rank], R[best]] = [R[best], R[rank]];
    const p = R[rank],
      k = p[col];
    for (let j = 0; j < n; j++) p[j] /= k;
    for (let i = 0; i < m; i++) {
      if (i === rank) continue;
      const f = R[i][col];
      if (f !== 0) for (let j = 0; j < n; j++) R[i][j] -= f * p[j];
    }
    pivotRow[col] = rank++;
  }
  const loose: number[] = [];
  for (let col = 0; col < n; col++) if (pivotRow[col] < 0) loose.push(col);
  const decided = (d: number) => {
    if (!sys.free[d]) return true;
    const col = columns.get(d);
    if (col === undefined || pivotRow[col] < 0) return false;
    const row = R[pivotRow[col]];
    return loose.every(f => Math.abs(row[f]) < 1e-7);
  };
  let free = 0;
  sys.free.forEach(f => f && free++);
  const pointDone = (r: PointRef) => {
    const p = sys.point(r);
    return !!p && decided(p[0]) && decided(p[1]);
  };
  const done = ents.map((e, i) => {
    if (e.t === 'circle') return pointDone({ e: i, k: 'c' }) && decided(sys.radii.get(i)!);
    if (e.t === 'line') return pointDone({ e: i, k: 'a' }) && pointDone({ e: i, k: 'b' });
    if (e.t === 'spline') {
      const r = sys.ranges.get(i);
      return e.p.every((_, k) => pointDone({ e: i, k: `p${k}` })) && (!r || (decided(r.s) && decided(r.e)));
    }
    if (e.t === 'ellipse') {
      const n = sys.ellipses.get(i)!;
      return (
        pointDone({ e: i, k: 'c' }) &&
        [n.rx, n.ry, n.rot].every(decided) &&
        (e.s === undefined || (pointDone({ e: i, k: 'a' }) && pointDone({ e: i, k: 'b' })))
      );
    }
    return (['a', 'b', 'c'] as const).every(k => pointDone({ e: i, k }));
  });
  return { free: free - rank, done, pointDone };
}

/** Where a point is in the drawing (an arc's centre is worked out from its three points). */
export function pointAt(ents: Entity[], r: PointRef): V2 | null {
  const e = ents[r.e];
  if (!e) return null;
  if (e.t === 'circle') return r.k === 'c' ? e.c : null;
  if (e.t === 'spline') {
    if (r.k.startsWith('p')) return e.p[+r.k.slice(1)] ?? null;
    if (r.k === 'c') return null;
    const [s0, s1] = rangeOf(e);
    return e.closed && e.s === undefined ? null : pointOn(e, r.k === 'a' ? s0 : s1);
  }
  if (e.t === 'ellipse') {
    if (r.k === 'c') return e.c;
    if (e.s === undefined || r.k.startsWith('p')) return null;
    return pointOn(e, r.k === 'a' ? e.s : e.e!);
  }
  if (r.k === 'c') return e.t === 'arc' ? (arcFrom3(e.a, e.m, e.b)?.c ?? null) : null;
  if (r.k.startsWith('p')) return null;
  return e[r.k as 'a' | 'b'];
}

const lineDir = (e: Entity): [number, number] | null => (e?.t === 'line' ? [e.b[0] - e.a[0], e.b[1] - e.a[1]] : null);
const radiusOf = (e: Entity) => (e.t === 'circle' ? e.r : e.t === 'arc' ? (arcFrom3(e.a, e.m, e.b)?.r ?? 0) : 0);

/** What a size rule measures in the drawing as it is now (mm, or degrees for an angle). Always positive. */
export function measure(ents: Entity[], c: Constraint): number {
  const P = (r: PointRef) => pointAt(ents, r) ?? [0, 0];
  switch (c.t) {
    case 'distance': {
      const a = P(c.p1),
        b = P(c.p2);
      return c.dir === 'x'
        ? Math.abs(b[0] - a[0])
        : c.dir === 'y'
          ? Math.abs(b[1] - a[1])
          : Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    case 'length': {
      const e = ents[c.e];
      return e?.t === 'line' ? Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) : 0;
    }
    case 'pointLine': {
      const e = ents[c.e],
        p = P(c.p);
      if (e?.t !== 'line') return 0;
      const d = lineDir(e)!;
      return Math.abs(d[0] * (p[1] - e.a[1]) - d[1] * (p[0] - e.a[0])) / (Math.hypot(...d) || 1);
    }
    case 'radius': {
      const e = ents[c.e];
      if (e?.t === 'ellipse') return (c.dia ? 2 : 1) * (c.axis === 'y' ? e.ry : e.rx);
      return (c.dia ? 2 : 1) * radiusOf(e);
    }
    case 'angle': {
      const d1 = lineDir(ents[c.e1]),
        d2 = lineDir(ents[c.e2]);
      if (!d1 || !d2) return 0;
      return Math.abs((Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]) * 180) / Math.PI);
    }
    default:
      return 0;
  }
}

/** A size that can be put on what is picked, with a name for its button. */
export interface SizeOffer {
  name: string;
  rule: Constraint;
}

/** The sizes that make sense for what is picked, made with the drawing's current measurements. */
export function sizesFor(picks: Pick[], ents: Entity[]): SizeOffer[] {
  const es = picks.filter((p): p is { e: number } => 'e' in p).map(p => p.e),
    ps = picks.filter((p): p is { p: PointRef } => 'p' in p).map(p => p.p),
    out: SizeOffer[] = [],
    offer = (name: string, rule: Constraint) => {
      (rule as any).v = +measure(ents, rule).toFixed(9);
      out.push({ name, rule });
    };
  if (picks.some(p => 'c' in p)) return out;
  if (es.length === 1 && !ps.length) {
    const e = ents[es[0]];
    if (e?.t === 'line') offer('Length', { t: 'length', e: es[0], v: 0 });
    if (e?.t === 'circle') offer('Diameter', { t: 'radius', e: es[0], dia: true, v: 0 });
    if (e?.t === 'arc') offer('Radius', { t: 'radius', e: es[0], v: 0 });
    if (e?.t === 'ellipse') {
      offer('Major', { t: 'radius', e: es[0], axis: 'x', v: 0 });
      offer('Minor', { t: 'radius', e: es[0], axis: 'y', v: 0 });
    }
  }
  if (ps.length === 2 && !es.length) {
    const [p1, p2] = ps,
      a = pointAt(ents, p1),
      b = pointAt(ents, p2);
    if (a && b) {
      offer('Distance', { t: 'distance', p1, p2, v: 0 });
      offer('Across', { t: 'distance', p1, p2, dir: 'x', s: b[0] >= a[0] ? 1 : -1, v: 0 });
      offer('Up', { t: 'distance', p1, p2, dir: 'y', s: b[1] >= a[1] ? 1 : -1, v: 0 });
    }
  }
  if (ps.length === 1 && es.length === 1 && ents[es[0]]?.t === 'line' && ps[0].e !== es[0]) {
    const e = ents[es[0]] as Extract<Entity, { t: 'line' }>,
      p = pointAt(ents, ps[0]);
    if (p) {
      const d = lineDir(e)!,
        s = d[0] * (p[1] - e.a[1]) - d[1] * (p[0] - e.a[0]) >= 0 ? 1 : -1;
      offer('Distance', { t: 'pointLine', p: ps[0], e: es[0], s, v: 0 });
    }
  }
  if (es.length === 2 && !ps.length && ents[es[0]]?.t === 'line' && ents[es[1]]?.t === 'line') {
    const d1 = lineDir(ents[es[0]])!,
      d2 = lineDir(ents[es[1]])!,
      x = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(x) / (Math.hypot(...d1) * Math.hypot(...d2) || 1) > 1e-9)
      offer('Angle', { t: 'angle', e1: es[0], e2: es[1], s: x >= 0 ? 1 : -1, v: 0 });
    else {
      const e = ents[es[0]] as Extract<Entity, { t: 'line' }>,
        p = (ents[es[1]] as Extract<Entity, { t: 'line' }>).a,
        s = d1[0] * (p[1] - e.a[1]) - d1[1] * (p[0] - e.a[0]) >= 0 ? 1 : -1;
      offer('Gap', { t: 'pointLine', p: { e: es[1], k: 'a' }, e: es[0], s, v: 0 });
    }
  }
  return out;
}

/** The outcome of adding or changing a rule. */
export type Ruled = { ok: true; ents: Entity[]; rules: Constraint[]; note?: string } | { ok: false; why: string };

/**
 * Adds a rule and solves. A shape rule that clashes with the others, or that they already decide, is refused with a
 * reason. A size in the same position is kept as a reference size instead (shown in brackets), as other CAD does.
 */
export function addRule(ents: Entity[], rules: Constraint[], rule: Constraint): Ruled {
  if (isSize(rule) && rule.ref) return { ok: true, ents, rules: [...rules, rule] };
  const asReference = (why: string): Ruled => ({
    ok: true,
    ents,
    rules: [...rules, { ...rule, ref: true, v: measure(ents, rule) } as Constraint],
    note: why + ' It is shown in brackets as a reference size.',
  });
  const before = freedom(ents, rules).free,
    next = [...rules, rule],
    s = solve(ents, next);
  if (!s.ok)
    return isSize(rule)
      ? asReference('That size fights the rules already there.')
      : { ok: false, why: 'That fights a rule that is already there.' };
  if (freedom(s.ents, next).free >= before)
    return isSize(rule)
      ? asReference('That size is already decided by the other rules.')
      : { ok: false, why: 'That is already decided by the rules there.' };
  return { ok: true, ents: s.ents, rules: next };
}

/**
 * Changes the value of size rule number i and solves. Big changes are made in a few steps, so the drawing follows
 * smoothly instead of jumping to a different solution.
 */
export function changeSize(ents: Entity[], rules: Constraint[], i: number, v: number): Ruled {
  const r = rules[i];
  if (!r || !isSize(r)) return { ok: false, why: 'That is not a size.' };
  if (!(v > 0) && r.t !== 'angle') return { ok: false, why: 'A size has to be more than zero.' };
  if (r.ref) return { ok: false, why: 'That is a reference size. It shows the size; it does not set it.' };
  const from = r.v;
  let now = ents;
  for (let k = 1; k <= 8; k *= 2) {
    // try in one go, then in 2, 4 and 8 steps
    let cur = ents,
      ok = true;
    for (let j = 1; j <= k; j++) {
      const at = rules.map((x, n) => (n === i ? ({ ...x, v: from + ((v - from) * j) / k } as Constraint) : x)),
        s = solve(cur, at);
      if (!s.ok) {
        ok = false;
        break;
      }
      cur = s.ents;
    }
    if (ok) {
      now = cur;
      return { ok: true, ents: now, rules: rules.map((x, n) => (n === i ? ({ ...x, v } as Constraint) : x)) };
    }
  }
  return { ok: false, why: "That size doesn't fit with the other rules." };
}
