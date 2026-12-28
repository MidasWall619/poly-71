// Sketch editing that changes the geometry itself: trim, extend, round a corner (fillet), offset, mirror, and the
// shapes that come with their own rules (polygon, slot, rectangle from its centre, tangent arc).
// Everything here is plain maths on entity lists, with no screen, so it can be tested on its own.
import type { Entity, V2 } from '../../shared/types';
import { arcFrom3 } from '../../shared/sketch2d';
import {
  closestOn,
  crossCircle,
  crossCurves,
  crossLine,
  isLoop,
  pointOn,
  rangeOf,
  sampleCurve,
  slopeOn,
  spans,
  type Ellipse,
  type Spline,
} from '../../shared/curves';
import { withoutEntity, type Constraint } from './constraints';

const TAU = Math.PI * 2;
const EPS = 1e-6;
type Line = Extract<Entity, { t: 'line' }>;
type Arc = Extract<Entity, { t: 'arc' }>;

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: V2, k: number): V2 => [a[0] * k, a[1] * k];
const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: V2, b: V2) => a[0] * b[1] - a[1] * b[0];
const len = (a: V2) => Math.hypot(a[0], a[1]);
const unit = (a: V2): V2 => mul(a, 1 / (len(a) || 1));
const same = (a: V2, b: V2, e = 1e-4) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
const at = (c: V2, r: number, t: number): V2 => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
const wrap = (t: number) => ((t % TAU) + TAU) % TAU;

/**
 * An entity as a curve with a parameter: t from 0 to 1 along a line, an angle (radians) around a circle or arc, or
 * a spline's or ellipse's own parameter (free).
 */
interface Curve {
  kind: 'line' | 'circle' | 'arc' | 'free';
  /** For free curves: the spline or ellipse, the range drawn, and whether it is a whole loop. */
  src?: Spline | Ellipse;
  loop?: boolean;
  a?: V2;
  b?: V2;
  c?: V2;
  r?: number;
  /** For arcs: counter-clockwise from s to e, e > s. */
  s?: number;
  e?: number;
}
function curveOf(e: Entity): Curve | null {
  if (e.t === 'line') return { kind: 'line', a: e.a, b: e.b };
  if (e.t === 'circle') return { kind: 'circle', c: e.c, r: e.r };
  if (e.t === 'spline' || e.t === 'ellipse') {
    const [s, t] = rangeOf(e);
    return { kind: 'free', src: e, s, e: t, loop: isLoop(e) };
  }
  const q = arcFrom3(e.a, e.m, e.b);
  return q ? { kind: 'arc', c: q.c, r: q.r, s: q.s, e: q.e } : null;
}
/** Where a point sits along a curve, as that curve's parameter. */
function paramOf(k: Curve, p: V2): number {
  if (k.kind === 'free') return closestOn(k.src!, p, k.s, k.e);
  if (k.kind === 'line') {
    const d = sub(k.b!, k.a!);
    return dot(sub(p, k.a!), d) / (dot(d, d) || 1);
  }
  const t = Math.atan2(p[1] - k.c![1], p[0] - k.c![0]);
  if (k.kind === 'circle') return wrap(t);
  // an arc's parameter runs from s to e; bring the angle into that range
  let u = t;
  while (u < k.s! - 1e-9) u += TAU;
  while (u > k.s! + TAU - 1e-9) u -= TAU;
  return u;
}
/** Whether a parameter lies on the drawn part of the curve. */
function onCurve(k: Curve, u: number, tol = 1e-7): boolean {
  if (k.kind === 'line') return u > -tol && u < 1 + tol;
  if (k.kind === 'arc' || (k.kind === 'free' && !k.loop)) return u > k.s! - tol && u < k.e! + tol;
  return true;
}
/** Every point where two infinite lines, a line and a circle, or two circles cross (ignoring where they're drawn). */
function crossings(p: Curve, q: Curve): V2[] {
  if (p.kind === 'free' || q.kind === 'free') {
    const [f, o] = p.kind === 'free' ? [p, q] : [q, p];
    if (o.kind === 'line') return crossLine(f.src!, o.a!, o.b!, f.s, f.e).map(t => pointOn(f.src!, t));
    if (o.kind !== 'free') return crossCircle(f.src!, o.c!, o.r!, f.s, f.e).map(t => pointOn(f.src!, t));
    const piece = (c: Curve) => ({ ...c.src!, s: c.s, e: c.e, closed: false }) as Spline | Ellipse;
    return crossCurves(piece(f), piece(o)).map(([t]) => pointOn(f.src!, t));
  }
  if (p.kind === 'line' && q.kind === 'line') {
    const d1 = sub(p.b!, p.a!),
      d2 = sub(q.b!, q.a!),
      x = cross(d1, d2);
    if (Math.abs(x) < 1e-12) return [];
    const t = cross(sub(q.a!, p.a!), d2) / x;
    return [add(p.a!, mul(d1, t))];
  }
  if (p.kind !== 'line' && q.kind === 'line') return crossings(q, p);
  if (p.kind === 'line') {
    const d = sub(p.b!, p.a!),
      f = sub(p.a!, q.c!),
      A = dot(d, d),
      B = 2 * dot(f, d),
      C = dot(f, f) - q.r! ** 2,
      disc = B * B - 4 * A * C;
    if (disc < -1e-12 || !A) return [];
    const s = Math.sqrt(Math.max(0, disc));
    return [(-B - s) / (2 * A), (-B + s) / (2 * A)].map(t => add(p.a!, mul(d, t)));
  }
  const d = len(sub(q.c!, p.c!));
  if (d < 1e-12 || d > p.r! + q.r! + 1e-9 || d < Math.abs(p.r! - q.r!) - 1e-9) return [];
  const a = (p.r! ** 2 - q.r! ** 2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, p.r! ** 2 - a * a)),
    u = unit(sub(q.c!, p.c!)),
    m = add(p.c!, mul(u, a)),
    n: V2 = [-u[1], u[0]];
  return h < 1e-12 ? [m] : [add(m, mul(n, h)), sub(m, mul(n, h))];
}
/** Where entity i is crossed or touched by the others, as parameters along it. */
function cutsOn(ents: Entity[], i: number): number[] {
  const k = curveOf(ents[i]);
  if (!k) return [];
  const out: number[] = [];
  ents.forEach((o, j) => {
    if (j === i || o.con) return;
    const q = curveOf(o);
    if (!q) return;
    for (const p of crossings(k, q)) {
      const u = paramOf(k, p),
        v = paramOf(q, p);
      if (onCurve(k, u) && onCurve(q, v)) out.push(u);
    }
  });
  return out.sort((a, b) => a - b);
}
/** An arc about c of radius r, counter-clockwise from angle t0 to t1. */
function arcPiece(c: V2, r: number, t0: number, t1: number): Arc {
  return { t: 'arc', a: at(c, r, t0), m: at(c, r, (t0 + t1) / 2), b: at(c, r, t1) };
}

/** The result of an edit: the new drawing and rules, or why it couldn't be done. */
export type Edited = { ok: true; ents: Entity[]; rules: Constraint[] } | { ok: false; why: string };

/**
 * Trim: removes the piece of entity i between the crossings either side of point p (where it was clicked).
 * With nothing crossing it, the whole entity goes. Rules on the trimmed entity are dropped; joins stay.
 */
export function trim(ents: Entity[], rules: Constraint[], i: number, p: V2): Edited {
  const e = ents[i],
    k = e && curveOf(e);
  if (!k) return { ok: false, why: 'Nothing to trim there.' };
  const u = paramOf(k, p),
    flag = e.con ? { con: true as const } : {};
  let pieces: Entity[] = [];
  if (k.kind === 'free') {
    const src = k.src!,
      span = k.e! - k.s!,
      period = src.t === 'ellipse' ? TAU : spans(src),
      cuts = [...new Set(cutsOn(ents, i).map(x => +x.toFixed(12)))].sort((a, b) => a - b),
      copy = (s0: number, s1: number): Entity => ({ ...src, s: s0, e: s1, ...flag }) as Entity;
    if (k.loop) {
      // a whole loop: keep the rest of the way round, from the cut after the click to the cut before it
      if (cuts.length >= 2) {
        let lo = cuts[cuts.length - 1] - period,
          hi = cuts[0];
        for (let n = 0; n < cuts.length; n++)
          if (cuts[n] <= u && (n + 1 === cuts.length || u < cuts[n + 1])) {
            lo = cuts[n];
            hi = n + 1 < cuts.length ? cuts[n + 1] : cuts[0] + period;
          }
        pieces = [copy(hi, lo + period)];
      }
    } else {
      const inner = cuts.filter(x => x > k.s! + span * 1e-6 && x < k.e! - span * 1e-6);
      let lo = k.s!,
        hi = k.e!;
      for (const c of inner) {
        if (c <= u) lo = c;
        else {
          hi = c;
          break;
        }
      }
      if (lo > k.s! + span * 1e-6) pieces.push(copy(k.s!, lo));
      if (hi < k.e! - span * 1e-6) pieces.push(copy(hi, k.e!));
    }
  } else if (k.kind === 'circle') {
    const cuts = [...new Set(cutsOn(ents, i).map(x => +wrap(x).toFixed(12)))].sort((a, b) => a - b);
    if (cuts.length >= 2) {
      // the piece clicked runs from the cut before u to the cut after it, going round
      let lo = cuts[cuts.length - 1] - TAU,
        hi = cuts[0];
      for (let n = 0; n < cuts.length; n++)
        if (cuts[n] <= u && (n + 1 === cuts.length || u < cuts[n + 1])) {
          lo = cuts[n];
          hi = n + 1 < cuts.length ? cuts[n + 1] : cuts[0] + TAU;
        }
      pieces = [{ ...arcPiece(k.c!, k.r!, hi, lo + TAU), ...flag }];
    }
  } else {
    const start = k.kind === 'line' ? 0 : k.s!,
      end = k.kind === 'line' ? 1 : k.e!,
      span = end - start,
      cuts = cutsOn(ents, i).filter(x => x > start + span * 1e-6 && x < end - span * 1e-6);
    let lo = start,
      hi = end;
    for (const c of cuts) {
      if (c <= u) lo = c;
      else {
        hi = c;
        break;
      }
    }
    const make = (t0: number, t1: number): Entity =>
      k.kind === 'line'
        ? { t: 'line', a: add(k.a!, mul(sub(k.b!, k.a!), t0)), b: add(k.a!, mul(sub(k.b!, k.a!), t1)), ...flag }
        : { ...arcPiece(k.c!, k.r!, t0, t1), ...flag };
    if (lo > start + span * 1e-6) pieces.push(make(start, lo));
    if (hi < end - span * 1e-6) pieces.push(make(hi, end));
    // keep the original's direction for an arc so the drawing doesn't flip
    if (e.t === 'arc' && pieces.length) {
      const q = arcFrom3(e.a, e.m, e.b)!;
      if (!q.ccw) pieces = pieces.reverse().map(x => (x.t === 'arc' ? { ...x, a: x.b, b: x.a } : x));
    }
  }
  // each new end sits on whatever cut it: keep it there (a point-on rule), as other CAD does
  const kept = withoutEntity(rules, i),
    origEnds = endsOf(e) ?? [],
    base = ents.length - 1,
    held: Constraint[] = [];
  pieces.forEach((piece, m) => {
    const ends = endsOf(piece);
    if (!ends) return;
    (['a', 'b'] as const).forEach((k, n) => {
      const p = ends[n];
      if (origEnds.some(q => same(q, p))) return;
      const j = ents.findIndex((o, jj) => jj !== i && !o.con && o.t !== 'spline' && liesOn(o, p));
      if (j >= 0) held.push({ t: 'onCurve', p: { e: base + m, k }, e: j > i ? j - 1 : j });
    });
  });
  return { ok: true, ents: [...ents.slice(0, i), ...ents.slice(i + 1), ...pieces], rules: [...kept, ...held] };
}
/** Whether point p lies on entity o (within a micron), where it is drawn. */
function liesOn(o: Entity, p: V2): boolean {
  const k = curveOf(o);
  if (!k) return false;
  const u = paramOf(k, p);
  if (!onCurve(k, u, 1e-6)) return false;
  const q =
    k.kind === 'line' ? add(k.a!, mul(sub(k.b!, k.a!), u)) : k.kind === 'free' ? pointOn(k.src!, u) : at(k.c!, k.r!, u);
  return len(sub(q, p)) < 1e-6;
}

/** Extend: lengthens line i from the end nearest p until it meets the nearest other line, arc or circle. */
export function extend(ents: Entity[], rules: Constraint[], i: number, p: V2): Edited {
  const e = ents[i];
  if (e?.t !== 'line') return { ok: false, why: 'Only straight lines can be extended.' };
  const k = curveOf(e)!,
    fromB = len(sub(p, e.b)) <= len(sub(p, e.a));
  let best = Infinity;
  ents.forEach((o, j) => {
    if (j === i || o.con) return;
    const q = curveOf(o);
    if (!q) return;
    for (const x of crossings(k, q)) {
      const u = paramOf(k, x),
        v = paramOf(q, x);
      if (!onCurve(q, v)) continue;
      const beyond = fromB ? u - 1 : -u;
      if (beyond > 1e-9 && beyond < best) best = beyond;
    }
  });
  if (!Number.isFinite(best)) return { ok: false, why: 'There is nothing in the way to extend it to.' };
  const d = sub(e.b, e.a),
    end = fromB ? add(e.b, mul(d, best)) : sub(e.a, mul(d, best)),
    // the line's own length no longer holds, so that size is dropped
    out = ents.map((x, n) => (n === i ? ({ ...e, a: fromB ? e.a : end, b: fromB ? end : e.b } as Entity) : x));
  const kept = rules.filter(r => !(r.t === 'length' && r.e === i));
  return { ok: true, ents: out, rules: kept };
}

/**
 * Fillet: rounds the corner where two lines meet at point p with an arc of radius r, tangent to both. The lines
 * are shortened to meet it, and it comes with tangent rules and its radius as a size.
 */
export function fillet(ents: Entity[], rules: Constraint[], p: V2, r: number): Edited {
  if (!(r > 0)) return { ok: false, why: 'The radius has to be more than zero.' };
  const at2 = ents
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.t === 'line' && !e.con && (same(e.a, p) || same(e.b, p)));
  if (at2.length !== 2) return { ok: false, why: 'Pick a corner where exactly two straight lines meet.' };
  const [L1, L2] = at2.map(({ e, i }) => {
    const l = e as Line,
      far = same(l.a, p) ? l.b : l.a;
    return { i, l, far, u: unit(sub(far, p)), long: len(sub(far, p)) };
  });
  const cosT = dot(L1.u, L2.u),
    theta = Math.acos(Math.max(-1, Math.min(1, cosT)));
  if (theta < 1e-6 || Math.PI - theta < 1e-6) return { ok: false, why: 'Those lines are in a straight line.' };
  const d = r / Math.tan(theta / 2);
  if (d >= L1.long - EPS || d >= L2.long - EPS) return { ok: false, why: 'That radius is too big for those lines.' };
  const p1 = add(p, mul(L1.u, d)),
    p2 = add(p, mul(L2.u, d)),
    bis = unit(add(L1.u, L2.u)),
    c = add(p, mul(bis, r / Math.sin(theta / 2))),
    m = add(c, mul(bis, -r)),
    out = ents.map((e, i) => {
      if (i === L1.i) return { ...(e as Line), [same((e as Line).a, p) ? 'a' : 'b']: p1 } as Entity;
      if (i === L2.i) return { ...(e as Line), [same((e as Line).a, p) ? 'a' : 'b']: p2 } as Entity;
      return e;
    }),
    n = out.length;
  out.push({ t: 'arc', a: p1, m, b: p2 });
  const kept = rules.filter(
      r =>
        !(
          (r.t === 'length' && (r.e === L1.i || r.e === L2.i)) ||
          (r.t === 'fix' && r.p && same(pointOf(ents, r.p), p))
        ),
    ),
    added: Constraint[] = [
      { t: 'tangent', e1: L1.i, e2: n, s: 1 },
      { t: 'tangent', e1: L2.i, e2: n, s: 1 },
      { t: 'radius', e: n, v: r },
    ];
  return { ok: true, ents: out, rules: [...kept, ...added] };
}
function pointOf(ents: Entity[], r: { e: number; k: string }): V2 {
  const e = ents[r.e];
  if (!e) return [NaN, NaN];
  if (e.t === 'circle' || e.t === 'ellipse') return r.k === 'c' ? e.c : [NaN, NaN];
  if (e.t === 'spline')
    return r.k.startsWith('p') ? (e.p[+r.k.slice(1)] ?? [NaN, NaN]) : (endsOf(e)?.[r.k === 'a' ? 0 : 1] ?? [NaN, NaN]);
  if (r.k === 'c') return e.t === 'arc' ? (arcFrom3(e.a, e.m, e.b)?.c ?? [NaN, NaN]) : [NaN, NaN];
  return r.k === 'a' ? e.a : e.b;
}
/** Where a line, arc, spline or elliptical arc starts and ends (null for a circle or a whole loop). */
function endsOf(e: Entity): [V2, V2] | null {
  if (e.t === 'line' || e.t === 'arc') return [e.a, e.b];
  if (e.t === 'circle') return null;
  if (isLoop(e)) return null;
  const [s, t] = rangeOf(e);
  return [pointOn(e, s), pointOn(e, t)];
}

/** Puts picked entities into chain order, end to end, each with the direction it runs. */
function chainOf(ents: Entity[], picked: number[]): { i: number; rev: boolean }[] | null {
  const left = new Set(picked),
    ends = (i: number) => endsOf(ents[i]);
  if (picked.length === 1) return [{ i: picked[0], rev: false }];
  if (picked.some(i => !ends(i))) return null;
  // start at an entity with a free end (or anywhere, for a loop)
  const touches = (p: V2, not: number) => [...left].filter(j => j !== not && ends(j)!.some(q => same(q, p)));
  let start = picked.find(i => ends(i)!.some(p => touches(p, i).length === 0)) ?? picked[0];
  const startEnds = ends(start)!,
    out: { i: number; rev: boolean }[] = [];
  let rev = touches(startEnds[0], start).length === 0 ? false : touches(startEnds[1], start).length === 0;
  let cur = start;
  for (;;) {
    out.push({ i: cur, rev });
    left.delete(cur);
    const tail = ends(cur)![rev ? 0 : 1],
      next = [...left].find(j => ends(j)!.some(q => same(q, tail)));
    if (next === undefined) break;
    rev = !same(ends(next)![0], tail);
    cur = next;
  }
  return left.size ? null : out;
}

/**
 * Offset: a copy of a chain of picked lines and arcs (or one circle), d to its left as it runs (for a closed
 * loop, positive d is outward). Corners where two lines meet are joined where the copies cross.
 */
export function offset(ents: Entity[], rules: Constraint[], picked: number[], d: number): Edited {
  if (!picked.length || !d) return { ok: false, why: 'Pick lines or curves and give a distance.' };
  const chain = chainOf(ents, picked);
  if (!chain) return { ok: false, why: 'Offset works on lines and curves joined end to end, or one circle.' };
  const only = ents[chain[0].i];
  if (chain.length === 1 && (only.t === 'spline' || only.t === 'ellipse') && isLoop(only)) {
    // a whole loop: a closed spline through points the distance out from it (outward for positive d)
    const P = sampleCurve(only, undefined, undefined, 1).slice(0, -1),
      n = Math.min(96, Math.max(24, P.length)),
      [lo, hi] = rangeOf(only),
      ts = Array.from({ length: n }, (_, k) => lo + ((hi - lo) * k) / n);
    let area = 0;
    for (let k = 0; k < P.length; k++) area += cross(P[k], P[(k + 1) % P.length]);
    const out = area > 0 ? d : -d,
      fit = ts.map(t => {
        const p = pointOn(only, t),
          s2 = unit(slopeOn(only, t));
        return add(p, mul([s2[1], -s2[0]], out)); // right of a counter-clockwise run is outside
      });
    return { ok: true, ents: [...ents, { t: 'spline', p: fit, closed: true }], rules };
  }
  if (chain.length === 1 && ents[chain[0].i].t === 'circle') {
    const c = ents[chain[0].i] as Extract<Entity, { t: 'circle' }>;
    if (c.r + d <= 0) return { ok: false, why: 'That offset would shrink the circle to nothing.' };
    return { ok: true, ents: [...ents, { t: 'circle', c: c.c, r: c.r + d }], rules };
  }
  // orientation of a closed loop, so positive is outward
  const from = (s: { i: number; rev: boolean }) => endsOf(ents[s.i])![s.rev ? 1 : 0],
    to = (s: { i: number; rev: boolean }) => endsOf(ents[s.i])![s.rev ? 0 : 1],
    closed = chain.length > 1 && same(from(chain[0]), to(chain[chain.length - 1]));
  let area = 0;
  if (closed) for (const s of chain) area += cross(from(s), to(s));
  const k = closed && area > 0 ? -d : d; // a counter-clockwise loop's left side is inside
  const moved: Entity[] = chain.map(s => {
    const e = ents[s.i];
    if (e.t === 'line') {
      const dir = unit(s.rev ? sub(e.a, e.b) : sub(e.b, e.a)),
        n: V2 = [-dir[1], dir[0]];
      return { t: 'line', a: add(e.a, mul(n, k)), b: add(e.b, mul(n, k)) };
    }
    if (e.t === 'spline' || e.t === 'ellipse') {
      // the offset of a spline or ellipse isn't one, so it becomes a spline through points the distance out
      const [lo, hi] = rangeOf(e),
        m = e.t === 'spline' ? Math.max(8, Math.ceil((hi - lo) * 8)) : 48,
        fit = Array.from({ length: m + 1 }, (_, j) => {
          const t = lo + ((hi - lo) * j) / m,
            p = pointOn(e, t),
            dir = unit(slopeOn(e, t)),
            left: V2 = s.rev ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
          return add(p, mul(left, k));
        });
      return { t: 'spline', p: fit };
    }
    const q = arcFrom3((e as Arc).a, (e as Arc).m, (e as Arc).b)!,
      // running counter-clockwise, the left side is towards the centre
      runsCcw = q.ccw !== s.rev,
      r = q.r + (runsCcw ? -k : k),
      push = (p: V2) => add(q.c, mul(unit(sub(p, q.c)), r));
    return { t: 'arc', a: push((e as Arc).a), m: push((e as Arc).m), b: push((e as Arc).b) };
  });
  if (moved.some(e => e.t === 'arc' && !(len(sub((e as Arc).a, (e as Arc).m)) > EPS)))
    return { ok: false, why: 'That offset would shrink a curve to nothing.' };
  // join neighbours: two lines meet where they cross; otherwise the line end moves to the curve's end
  const n = chain.length;
  for (let j = 0; j < (closed ? n : n - 1); j++) {
    const s = chain[j],
      t = chain[(j + 1) % n],
      A = moved[j],
      B = moved[(j + 1) % n],
      endA: 'a' | 'b' = s.rev ? 'a' : 'b',
      startB: 'a' | 'b' = t.rev ? 'b' : 'a';
    if (A.t === 'line' && B.t === 'line') {
      const x = crossings(curveOf(A)!, curveOf(B)!)[0];
      if (x) {
        setEnd(A, endA, x);
        setEnd(B, startB, x);
      }
    } else if (A.t === 'line') setEnd(A, endA, getEnd(B, startB));
    else setEnd(B, startB, getEnd(A, endA));
  }
  return { ok: true, ents: [...ents, ...moved], rules };
}

/** The start (a) or end (b) of a line, arc or spline made by offset. */
function getEnd(e: Entity, k: 'a' | 'b'): V2 {
  if (e.t === 'spline') return k === 'a' ? e.p[0] : e.p[e.p.length - 1];
  return (e as Line | Arc)[k];
}
function setEnd(e: Entity, k: 'a' | 'b', p: V2) {
  if (e.t === 'spline') e.p[k === 'a' ? 0 : e.p.length - 1] = p;
  else (e as Line | Arc)[k] = p;
}

/** Mirror: copies the picked entities across line `axis`, with mirror rules tying each copied point to its twin. */
export function mirror(ents: Entity[], rules: Constraint[], picked: number[], axis: number): Edited {
  const ax = ents[axis];
  if (ax?.t !== 'line') return { ok: false, why: 'Mirror needs a straight line to mirror across.' };
  const items = picked.filter(i => i !== axis);
  if (!items.length) return { ok: false, why: 'Pick what to mirror as well as the line.' };
  const u = unit(sub(ax.b, ax.a)),
    flip = (p: V2): V2 => {
      const w = sub(p, ax.a),
        along = mul(u, dot(w, u));
      return add(ax.a, sub(mul(along, 2), w));
    },
    onAxis = (p: V2) => Math.abs(cross(u, sub(p, ax.a))) < 1e-6,
    out = [...ents],
    added: Constraint[] = [];
  for (const i of items) {
    const e = ents[i],
      n = out.length;
    if (e.t === 'circle') {
      out.push({ ...e, c: flip(e.c) });
      added.push({ t: 'equal', e1: i, e2: n });
      if (!onAxis(e.c)) added.push({ t: 'symmetric', p1: { e: i, k: 'c' }, p2: { e: n, k: 'c' }, e: axis });
    } else if (e.t === 'spline') {
      out.push({ ...e, p: e.p.map(flip) });
      e.p.forEach((p, k) => {
        if (!onAxis(p)) added.push({ t: 'symmetric', p1: { e: i, k: `p${k}` }, p2: { e: n, k: `p${k}` }, e: axis });
      });
    } else if (e.t === 'ellipse') {
      // mirrored, an ellipse turns the other way and its parameter runs backwards
      const th = Math.atan2(u[1], u[0]);
      out.push({
        ...e,
        c: flip(e.c),
        rot: 2 * th - e.rot,
        ...(e.s !== undefined ? { s: -e.e!, e: -e.s } : {}),
      });
      added.push({ t: 'equal', e1: i, e2: n });
      if (!onAxis(e.c)) added.push({ t: 'symmetric', p1: { e: i, k: 'c' }, p2: { e: n, k: 'c' }, e: axis });
    } else {
      // a mirrored arc runs the other way round, so a and b swap to keep it the same shape
      out.push(
        e.t === 'line' ? { ...e, a: flip(e.a), b: flip(e.b) } : { ...e, a: flip(e.b), m: flip(e.m), b: flip(e.a) },
      );
      for (const k of ['a', 'b'] as const) {
        const p = e[k];
        if (onAxis(p)) continue;
        const twin: 'a' | 'b' = e.t === 'arc' ? (k === 'a' ? 'b' : 'a') : k;
        added.push({ t: 'symmetric', p1: { e: i, k }, p2: { e: n, k: twin }, e: axis });
      }
      if (e.t === 'arc') added.push({ t: 'equal', e1: i, e2: n });
    }
  }
  return { ok: true, ents: out, rules: [...rules, ...added] };
}

/** A regular polygon: n corners on a construction circle about c through corner p, with equal sides. */
export function polygon(c: V2, p: V2, n: number, first: number): { ents: Entity[]; rules: Constraint[] } {
  const r = len(sub(p, c)),
    t0 = Math.atan2(p[1] - c[1], p[0] - c[0]),
    corners = Array.from({ length: n }, (_, k) => at(c, r, t0 + (TAU * k) / n)),
    ents: Entity[] = corners.map((q, k) => ({ t: 'line', a: q, b: corners[(k + 1) % n] })),
    ring = first + n,
    rules: Constraint[] = [];
  ents.push({ t: 'circle', c, r, con: true });
  for (let k = 0; k < n; k++) rules.push({ t: 'onCurve', p: { e: first + k, k: 'a' }, e: ring });
  for (let k = 1; k < n; k++) rules.push({ t: 'equal', e1: first, e2: first + k });
  return { ents, rules };
}

/** A slot: two half-circle ends about c1 and c2, width w, joined by straight sides, all tangent. */
export function slot(c1: V2, c2: V2, w: number, first: number): { ents: Entity[]; rules: Constraint[] } | null {
  const d = sub(c2, c1),
    L = len(d);
  if (L < EPS || !(w > 0)) return null;
  const u = mul(d, 1 / L),
    n: V2 = [-u[1], u[0]],
    r = w / 2,
    p1 = add(c1, mul(n, r)),
    p2 = add(c2, mul(n, r)),
    p3 = sub(c2, mul(n, r)),
    p4 = sub(c1, mul(n, r));
  const ents: Entity[] = [
    { t: 'line', a: p1, b: p2 },
    { t: 'arc', a: p2, m: add(c2, mul(u, r)), b: p3 },
    { t: 'line', a: p3, b: p4 },
    { t: 'arc', a: p4, m: sub(c1, mul(u, r)), b: p1 },
    { t: 'line', a: c1, b: c2, con: true },
  ];
  const [s1, e2, s2, e1, mid] = [first, first + 1, first + 2, first + 3, first + 4];
  const rules: Constraint[] = [
    { t: 'tangent', e1: s1, e2: e2, s: 1 },
    { t: 'tangent', e1: s2, e2: e2, s: 1 },
    { t: 'tangent', e1: s2, e2: e1, s: 1 },
    { t: 'tangent', e1: s1, e2: e1, s: 1 },
    { t: 'equal', e1: e1, e2: e2 },
    { t: 'coincident', p1: { e: mid, k: 'b' }, p2: { e: e2, k: 'c' } },
    { t: 'coincident', p1: { e: mid, k: 'a' }, p2: { e: e1, k: 'c' } },
  ];
  return { ents, rules };
}

/** A rectangle drawn from its centre c out to corner p, level and upright. */
export function centreRect(c: V2, p: V2, first: number): { ents: Entity[]; rules: Constraint[] } | null {
  const dx = Math.abs(p[0] - c[0]),
    dy = Math.abs(p[1] - c[1]);
  if (dx < EPS || dy < EPS) return null;
  const q: V2[] = [
    [c[0] - dx, c[1] - dy],
    [c[0] + dx, c[1] - dy],
    [c[0] + dx, c[1] + dy],
    [c[0] - dx, c[1] + dy],
  ];
  return {
    ents: [
      ...q.map((a, k): Entity => ({ t: 'line', a, b: q[(k + 1) % 4] })),
      { t: 'line', a: q[0], b: q[2], con: true },
      { t: 'line', a: q[1], b: q[3], con: true },
    ],
    rules: [
      { t: 'horizontal', e: first },
      { t: 'vertical', e: first + 1 },
      { t: 'horizontal', e: first + 2 },
      { t: 'vertical', e: first + 3 },
    ],
  };
}

/**
 * A tangent arc: starts where entity `from` ends at point s, carrying on smoothly in the same direction, and ends
 * at p. null if p is straight ahead (that would be a line).
 */
export function tangentArc(ents: Entity[], from: number, s: V2, p: V2): Arc | null {
  const e = ents[from];
  if (!e || e.t === 'circle') return null;
  let dir: V2;
  if (e.t === 'line') dir = same(e.b, s) ? sub(e.b, e.a) : sub(e.a, e.b);
  else if (e.t === 'spline' || e.t === 'ellipse') {
    const [lo, hi] = rangeOf(e),
      atEnd = same(pointOn(e, hi), s),
      d = slopeOn(e, atEnd ? hi : lo);
    dir = atEnd ? d : [-d[0], -d[1]];
  } else {
    const q = arcFrom3(e.a, e.m, e.b);
    if (!q) return null;
    const radial = sub(s, q.c),
      // travelling along the arc and leaving at s
      leavesB = same(e.b, s),
      ccwAtEnd = q.ccw === leavesB;
    dir = ccwAtEnd ? [-radial[1], radial[0]] : [radial[1], -radial[0]];
  }
  dir = unit(dir);
  const n: V2 = [-dir[1], dir[0]],
    chord = sub(p, s),
    k = dot(n, chord);
  if (Math.abs(k) < 1e-9) return null;
  const rad = dot(chord, chord) / (2 * k),
    c = add(s, mul(n, rad)),
    r = Math.abs(rad),
    t0 = Math.atan2(s[1] - c[1], s[0] - c[0]),
    t1 = Math.atan2(p[1] - c[1], p[0] - c[0]),
    ccw = rad > 0,
    sweep = ccw ? wrap(t1 - t0) : -wrap(t0 - t1);
  return { t: 'arc', a: s, m: at(c, r, t0 + sweep / 2), b: p };
}

/** The entities for a part's edges lying in the sketch, ready to be pinned in place (projected geometry). */
export function projected(edges: { kind: string; a: V2; b: V2; m: V2; c?: V2; r?: number; poly?: V2[] }[]): Entity[] {
  const out: Entity[] = [];
  for (const e of edges) {
    if (e.kind === 'line') out.push({ t: 'line', a: e.a, b: e.b });
    else if (e.kind === 'circle' && same(e.a, e.b)) {
      if (e.c && e.r) out.push({ t: 'circle', c: e.c, r: e.r });
    } else if (e.kind === 'circle' && arcFrom3(e.a, e.m, e.b)) out.push({ t: 'arc', a: e.a, m: e.m, b: e.b });
    else if (e.poly && e.poly.length > 1)
      for (let k = 0; k + 1 < e.poly.length; k++)
        if (!same(e.poly[k], e.poly[k + 1])) out.push({ t: 'line', a: e.poly[k], b: e.poly[k + 1] });
  }
  return out;
}
