// The rules a sketch can keep: lines that stay level, upright, parallel or square to each other, curves that stay
// touching, points that stay joined, and sizes that stay exact while anything else is edited.
// This file is the vocabulary (what each rule is called, what it can be put on, how it is shown).
// The maths that keeps the rules lives in ./solver.ts.
import type { Entity } from '../../shared/types';

/**
 * One point of a sketch entity: its index in the entity list, and which point. Lines and arcs: ends a and b; arcs,
 * circles and ellipses: centre c; splines: fit point p0, p1, … (and ends a and b).
 */
export interface PointRef {
  e: number;
  k: 'a' | 'b' | 'c' | `p${number}`;
}

/** A size rule ("dimension"). With ref set it only reports the size and never changes the drawing. */
interface Sized {
  /** Millimetres, or degrees for an angle. */
  v: number;
  /** A reference size: measured and shown in brackets, never enforced. */
  ref?: boolean;
  /** The value as typed, when it uses named sizes ("width/2"): it is worked out again when they change. */
  x?: string;
}

/**
 * One rule. Lines are entity indexes (e, e1, e2); points are PointRefs (p, p1, p2).
 * s records which side or direction the rule was made on, so the drawing never flips over while it is solved.
 */
export type Constraint =
  | { t: 'horizontal'; e?: number; p1?: PointRef; p2?: PointRef }
  | { t: 'vertical'; e?: number; p1?: PointRef; p2?: PointRef }
  | { t: 'parallel'; e1: number; e2: number }
  | { t: 'perpendicular'; e1: number; e2: number }
  | { t: 'collinear'; e1: number; e2: number }
  | { t: 'equal'; e1: number; e2: number }
  | { t: 'tangent'; e1: number; e2: number; s: 1 | -1 }
  | { t: 'concentric'; e1: number; e2: number }
  | { t: 'coincident'; p1: PointRef; p2: PointRef }
  | { t: 'onCurve'; p: PointRef; e: number }
  | { t: 'midpoint'; p: PointRef; e: number }
  | { t: 'symmetric'; p1: PointRef; p2: PointRef; e: number }
  | { t: 'fix'; p?: PointRef; e?: number }
  | ({ t: 'distance'; p1: PointRef; p2: PointRef; dir?: 'x' | 'y'; s?: 1 | -1 } & Sized)
  | ({ t: 'length'; e: number } & Sized)
  | ({ t: 'pointLine'; p: PointRef; e: number; s: 1 | -1 } & Sized)
  | ({ t: 'radius'; e: number; dia?: boolean; axis?: 'x' | 'y' } & Sized)
  | ({ t: 'angle'; e1: number; e2: number; s: 1 | -1 } & Sized);

/** The kinds of rule, by name. */
export type Kind = Constraint['t'];

/** Whether a rule is a size (dimension) rather than a shape rule. */
export const isSize = (c: Constraint): c is Extract<Constraint, Sized> =>
  c.t === 'distance' || c.t === 'length' || c.t === 'pointLine' || c.t === 'radius' || c.t === 'angle';

/** What the user has picked in the sketch: whole lines and curves, single points, or one rule. */
export type Pick = { e: number } | { p: PointRef } | { c: number };

/** How each rule is named on its button and badge, and what it does, in words. */
export const KINDS: Record<Kind, { name: string; badge: string; says: string }> = {
  horizontal: { name: 'Level', badge: 'H', says: 'Stays level (horizontal)' },
  vertical: { name: 'Upright', badge: 'V', says: 'Stays upright (vertical)' },
  parallel: { name: 'Parallel', badge: '∥', says: 'These two stay parallel' },
  perpendicular: { name: 'Square', badge: '⊥', says: 'These two stay at a right angle' },
  collinear: { name: 'In line', badge: '⋯', says: 'These two stay on one straight line' },
  equal: { name: 'Equal', badge: '=', says: 'These two stay the same size' },
  tangent: { name: 'Tangent', badge: 'T', says: 'These two stay touching smoothly' },
  concentric: { name: 'Same centre', badge: '◎', says: 'These two keep the same centre' },
  coincident: { name: 'Join', badge: '●', says: 'These two points stay joined' },
  onCurve: { name: 'On it', badge: '⌒', says: 'This point stays on that line or curve' },
  midpoint: { name: 'Middle', badge: 'M', says: 'This point stays in the middle of that line' },
  symmetric: { name: 'Mirror', badge: '⇋', says: 'These two points stay mirrored across that line' },
  fix: { name: 'Pin', badge: '⌖', says: 'Pinned where it is' },
  distance: { name: 'Distance', badge: '↔', says: 'Distance between two points' },
  length: { name: 'Length', badge: '↔', says: 'Length of the line' },
  pointLine: { name: 'Distance', badge: '↔', says: 'Distance from the point to the line' },
  radius: { name: 'Size', badge: '⌀', says: 'Size of the circle or arc' },
  angle: { name: 'Angle', badge: '∠', says: 'Angle between the two lines' },
};

/** Every entity and point a rule refers to. */
export function refsOf(c: Constraint): { ents: number[]; pts: PointRef[] } {
  const ents: number[] = [],
    pts: PointRef[] = [];
  for (const k of ['e', 'e1', 'e2'] as const) {
    const v = (c as any)[k];
    if (typeof v === 'number') ents.push(v);
  }
  for (const k of ['p', 'p1', 'p2'] as const) {
    const v = (c as any)[k];
    if (v) pts.push(v);
  }
  return { ents, pts };
}

/**
 * The rules after entity number `gone` is deleted: rules that used it are dropped, and higher entity numbers
 * move down by one so they still point at the same lines.
 */
export function withoutEntity(list: Constraint[], gone: number): Constraint[] {
  const out: Constraint[] = [];
  for (const c of list) {
    const r = refsOf(c);
    if (r.ents.includes(gone) || r.pts.some(p => p.e === gone)) continue;
    const n: any = { ...c },
      shift = (i: number) => (i > gone ? i - 1 : i);
    for (const k of ['e', 'e1', 'e2']) if (typeof n[k] === 'number') n[k] = shift(n[k]);
    for (const k of ['p', 'p1', 'p2']) if (n[k]) n[k] = { ...n[k], e: shift(n[k].e) };
    out.push(n);
  }
  return out;
}

/** The rules after a set of entities is deleted (any order). */
export function withoutEntities(list: Constraint[], gone: number[]): Constraint[] {
  let out = list;
  for (const i of [...gone].sort((a, b) => b - a)) out = withoutEntity(out, i);
  return out;
}

/** A rule that can be put on what is picked: its kind, plus a function to make it from the current drawing. */
export interface Offer {
  t: Kind;
  make: (ents: Entity[]) => Constraint;
}

const isLine = (e: Entity | undefined) => e?.t === 'line';
const isCurve = (e: Entity | undefined) => e?.t === 'circle' || e?.t === 'arc';
const isFree = (e: Entity | undefined) => e?.t === 'spline' || e?.t === 'ellipse';
/** The ends of a line, arc, spline or elliptical arc (none for a circle or whole ellipse). */
export function endsOf(e: Entity): [number, number][] {
  if (e.t === 'line' || e.t === 'arc') return [e.a, e.b];
  if (e.t === 'spline') {
    if (e.closed && e.s === undefined) return [];
    if (e.s === undefined && e.e === undefined) return [e.p[0], e.p[e.p.length - 1]];
    return []; // a trimmed spline's ends are worked out by the solver
  }
  return [];
}
/** Whether two entities share an end point. */
const shareEnd = (ents: Entity[], i: number, k: number) =>
  endsOf(ents[i]).some(p => endsOf(ents[k]).some(q => Math.abs(p[0] - q[0]) < 1e-4 && Math.abs(p[1] - q[1]) < 1e-4));

/**
 * The shape rules that make sense for what is picked, in the order the buttons show them.
 * Sizes are offered separately (see sizeFor in ./solver.ts) because they need the current measurement.
 */
export function offers(picks: Pick[], ents: Entity[]): Offer[] {
  const es = picks.filter((p): p is { e: number } => 'e' in p).map(p => p.e),
    ps = picks.filter((p): p is { p: PointRef } => 'p' in p).map(p => p.p),
    lines = es.filter(i => isLine(ents[i])),
    curves = es.filter(i => isCurve(ents[i])),
    o: Offer[] = [],
    add = (t: Kind, make: Offer['make']) => o.push({ t, make });
  if (picks.some(p => 'c' in p)) return o;
  if (ps.length === 0 && lines.length >= 1 && curves.length === 0) {
    const all = (t: 'horizontal' | 'vertical') => () => ({ t, e: lines[0] }) as Constraint;
    if (lines.length === 1) {
      add('horizontal', all('horizontal'));
      add('vertical', all('vertical'));
    }
  }
  if (ps.length === 0 && es.length === 2) {
    const [e1, e2] = es;
    if (lines.length === 2) {
      add('parallel', () => ({ t: 'parallel', e1, e2 }));
      add('perpendicular', () => ({ t: 'perpendicular', e1, e2 }));
      add('collinear', () => ({ t: 'collinear', e1, e2 }));
      add('equal', () => ({ t: 'equal', e1, e2 }));
    } else if (curves.length === 2) {
      add('equal', () => ({ t: 'equal', e1, e2 }));
      add('concentric', () => ({ t: 'concentric', e1, e2 }));
      add('tangent', en => ({ t: 'tangent', e1, e2, s: tangentSide(en, e1, e2) }));
    } else if (lines.length === 1 && curves.length === 1) {
      add('tangent', en => ({ t: 'tangent', e1: lines[0], e2: curves[0], s: tangentSide(en, lines[0], curves[0]) }));
    } else if (es.some(i => isFree(ents[i]))) {
      // a spline or ellipse: same centre as a circle or arc, and smooth where it shares an end
      const free = es.find(i => isFree(ents[i]))!,
        other = es.find(i => i !== free)!;
      if (ents[free].t === 'ellipse' && (isCurve(ents[other]) || ents[other].t === 'ellipse'))
        add('concentric', () => ({ t: 'concentric', e1, e2 }));
      if (shareEnd(ents, e1, e2)) add('tangent', () => ({ t: 'tangent', e1: other, e2: free, s: 1 }));
    }
  }
  if (es.length === 0 && ps.length === 2) {
    const [p1, p2] = ps;
    add('coincident', () => ({ t: 'coincident', p1, p2 }));
    add('horizontal', () => ({ t: 'horizontal', p1, p2 }));
    add('vertical', () => ({ t: 'vertical', p1, p2 }));
  }
  if (ps.length === 1 && es.length === 1) {
    const [p] = ps,
      [e] = es;
    if ((p.e !== e || ents[e]?.t === 'circle') && ents[e]?.t !== 'spline')
      add('onCurve', () => ({ t: 'onCurve', p, e }));
    if (isLine(ents[e]) && p.e !== e) add('midpoint', () => ({ t: 'midpoint', p, e }));
  }
  if (ps.length === 2 && lines.length === 1 && es.length === 1)
    add('symmetric', () => ({ t: 'symmetric', p1: ps[0], p2: ps[1], e: lines[0] }));
  if (picks.length === 1) {
    if (ps.length) add('fix', () => ({ t: 'fix', p: ps[0] }));
    else add('fix', () => ({ t: 'fix', e: es[0] }));
  }
  return o;
}

/** Which way a tangency should hold, from how the two are placed now: +1 or -1 (side of a line, or outside/inside). */
export function tangentSide(ents: Entity[], e1: number, e2: number): 1 | -1 {
  const a = ents[e1],
    b = ents[e2];
  const circleOf = (e: Entity) => {
    if (e.t === 'circle') return { c: e.c, r: e.r };
    if (e.t !== 'arc') return null;
    const ax = e.a,
      m = e.m,
      bx = e.b,
      d = 2 * (ax[0] * (m[1] - bx[1]) + m[0] * (bx[1] - ax[1]) + bx[0] * (ax[1] - m[1]));
    if (Math.abs(d) < 1e-12) return null;
    const s1 = ax[0] ** 2 + ax[1] ** 2,
      s2 = m[0] ** 2 + m[1] ** 2,
      s3 = bx[0] ** 2 + bx[1] ** 2,
      cx = (s1 * (m[1] - bx[1]) + s2 * (bx[1] - ax[1]) + s3 * (ax[1] - m[1])) / d,
      cy = (s1 * (bx[0] - m[0]) + s2 * (ax[0] - bx[0]) + s3 * (m[0] - ax[0])) / d;
    return { c: [cx, cy] as [number, number], r: Math.hypot(ax[0] - cx, ax[1] - cy) };
  };
  if (a.t === 'line') {
    const q = circleOf(b);
    if (!q) return 1;
    const dx = a.b[0] - a.a[0],
      dy = a.b[1] - a.a[1],
      side = dx * (q.c[1] - a.a[1]) - dy * (q.c[0] - a.a[0]);
    return side >= 0 ? 1 : -1;
  }
  const p = circleOf(a),
    q = circleOf(b);
  if (!p || !q) return 1;
  const d = Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1]);
  return Math.abs(d - (p.r + q.r)) <= Math.abs(d - Math.abs(p.r - q.r)) ? 1 : -1;
}
