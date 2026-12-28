// Shapes into stitches. Three stitch types cover nearly all embroidery:
//   run    a line of stitches along a path (outlines, details); "triple" goes over each stitch three times
//   satin  a tight zigzag across a band that follows a path (borders, lettering strokes, small shapes)
//   fill   rows of stitches across an area (tatami), the rows' needle points staggered so no lines form, with an
//          underlay of sparse rows at right angles first so the fill lies flat
// Units here are millimetres with y up (as sketches are); the design comes out in tenths of a mm with y down.

import { Cmd, type Design, type Stitch, type Thread } from './design';

type V2 = [number, number];
export type StitchKind = 'run' | 'satin' | 'fill';
export interface EmbObject {
  kind: StitchKind;
  thread: Thread;
  /** For fill: the outline and holes (closed). For run and satin: one path (closed or not). */
  outer: V2[];
  holes?: V2[][];
  closed?: boolean;
  /** Stitch length, mm (run and fill). */
  length?: number;
  /** Row spacing, mm (fill and satin's zigzag spacing). */
  spacing?: number;
  /** Fill row angle, degrees. */
  angle?: number;
  /** Satin width, mm. */
  width?: number;
  /** Run: go over each stitch three times. */
  triple?: boolean;
  /** Fill: lay sparse rows first. */
  underlay?: boolean;
  /** Satin and fill: widen by this much each side, mm, against the thread pulling the fabric in. */
  pull?: number;
}
export const DEFAULTS = {
  run: { length: 2.5 },
  satin: { spacing: 0.4, width: 3, pull: 0.2 },
  fill: { length: 3.5, spacing: 0.4, angle: 45, pull: 0.2 },
};

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: V2) => Math.hypot(a[0], a[1]);
const lerp = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Points every `step` along a polyline (closed paths come back to the start), keeping corners. */
export function resample(path: V2[], step: number, closed = false): V2[] {
  const p = closed ? [...path, path[0]] : path,
    out: V2[] = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i],
      b = p[i + 1],
      l = len(sub(b, a)),
      n = Math.max(1, Math.ceil(l / step - 1e-9));
    for (let k = 1; k <= n; k++) out.push(lerp(a, b, k / n));
  }
  return out;
}

// ---------- run ----------
function run(o: EmbObject): V2[] {
  const pts = resample(o.outer, o.length ?? DEFAULTS.run.length, !!o.closed);
  if (!o.triple) return pts;
  // forward, back, forward over each stitch
  const out: V2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) out.push(pts[i], pts[i - 1], pts[i]);
  return out;
}

// ---------- satin ----------
function satin(o: EmbObject): V2[] {
  const w = (o.width ?? DEFAULTS.satin.width) / 2 + (o.pull ?? DEFAULTS.satin.pull),
    sp = o.spacing ?? DEFAULTS.satin.spacing,
    c = resample(o.outer, sp, !!o.closed),
    out: V2[] = [];
  for (let i = 0; i < c.length; i++) {
    // the normal: the average direction of the path at this point
    const a = c[Math.max(0, i - 1)],
      b = c[Math.min(c.length - 1, i + 1)],
      d = sub(b, a),
      l = len(d) || 1,
      n: V2 = [-d[1] / l, d[0] / l],
      side = i % 2 ? 1 : -1;
    out.push([c[i][0] + n[0] * w * side, c[i][1] + n[1] * w * side]);
  }
  return out;
}

// ---------- fill ----------
/** Where a horizontal line at height y crosses the loops: x values, sorted. */
function crossings(loops: V2[][], y: number): number[] {
  const xs: number[] = [];
  for (const L of loops)
    for (let i = 0; i < L.length; i++) {
      const a = L[i],
        b = L[(i + 1) % L.length];
      if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  return xs.sort((p, q) => p - q);
}
const rot = (p: V2, a: number): V2 => [
  p[0] * Math.cos(a) - p[1] * Math.sin(a),
  p[0] * Math.sin(a) + p[1] * Math.cos(a),
];

/**
 * Rows across the area at an angle: the area is split into pieces that rows can sew back and forth in one go
 * (a new piece starts wherever the number of crossings on a row changes), and each piece is sewn in turn.
 */
export function fillRows(
  outer: V2[],
  holes: V2[][],
  angle: number,
  spacing: number,
  length: number,
  stagger = true,
): V2[][] {
  const a = (angle * Math.PI) / 180,
    loops = [outer, ...holes].map(L => L.map(p => rot(p, -a))),
    ys = loops.flat().map(p => p[1]),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  // rows: [y, segments [xa, xb]]
  const rows: { y: number; segs: [number, number][] }[] = [];
  for (let y = y0 + spacing / 2; y < y1; y += spacing) {
    const xs = crossings(loops, y),
      segs: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.05) segs.push([xs[i], xs[i + 1]]);
    rows.push({ y, segs });
  }
  // pieces: chains of segments, one per row, each overlapping the one before
  const used = rows.map(r => r.segs.map(() => false)),
    pieces: { y: number; s: [number, number] }[][] = [];
  for (let r = 0; r < rows.length; r++)
    for (let k = 0; k < rows[r].segs.length; k++) {
      if (used[r][k]) continue;
      const chain = [{ y: rows[r].y, s: rows[r].segs[k] }];
      used[r][k] = true;
      let cur = rows[r].segs[k];
      for (let rr = r + 1; rr < rows.length; rr++) {
        const nx = rows[rr].segs
          .map((s, i) => ({ s, i }))
          .filter(({ s, i }) => !used[rr][i] && s[0] < cur[1] && s[1] > cur[0]);
        // carry on only while exactly one segment continues this one (otherwise the area branches here)
        if (nx.length !== 1) break;
        const back = rows[rr - 1].segs.filter(s => s[0] < nx[0].s[1] && s[1] > nx[0].s[0]);
        if (back.length !== 1) break;
        used[rr][nx[0].i] = true;
        cur = nx[0].s;
        chain.push({ y: rows[rr].y, s: cur });
      }
      pieces.push(chain);
    }
  // stitches along each row, back and forth; needle points on a grid shifted a quarter stitch each row
  return pieces.map(chain => {
    const out: V2[] = [];
    chain.forEach(({ y, s }, i) => {
      const fwd = i % 2 === 0,
        off = stagger ? (((Math.round(y / spacing) % 4) + 4) % 4) * (length / 4) : 0,
        xs: number[] = [s[0]];
      for (let x = Math.ceil((s[0] - off) / length) * length + off; x < s[1]; x += length)
        if (x - s[0] > length * 0.3 && s[1] - x > length * 0.3) xs.push(x);
      xs.push(s[1]);
      if (!fwd) xs.reverse();
      for (const x of xs) out.push(rot([x, y], a));
    });
    return out;
  });
}

/** Grows (or shrinks, if d < 0) an outline by d, keeping its shape (corners mitred, limited). */
function grow(loop: V2[], d: number): V2[] {
  if (!d) return loop;
  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i],
      b = loop[(i + 1) % loop.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const s = area > 0 ? 1 : -1;
  return loop.map((p, i) => {
    const a = loop[(i - 1 + loop.length) % loop.length],
      b = loop[(i + 1) % loop.length],
      e1 = sub(p, a),
      e2 = sub(b, p),
      n1: V2 = [e1[1] / (len(e1) || 1), -e1[0] / (len(e1) || 1)],
      n2: V2 = [e2[1] / (len(e2) || 1), -e2[0] / (len(e2) || 1)],
      m: V2 = [n1[0] + n2[0], n1[1] + n2[1]],
      ml = len(m) || 1,
      k = Math.min(2, 1 / Math.max(0.5, (m[0] * n1[0] + m[1] * n1[1]) / ml));
    return [p[0] + (m[0] / ml) * d * k * s, p[1] + (m[1] / ml) * d * k * s];
  });
}

// ---------- the whole design ----------
export interface DigitizeOptions {
  name: string;
  /** Jumps longer than this (mm) are trimmed first. */
  trimOver?: number;
  /** Lock stitches at the start and end of each object. */
  ties?: boolean;
}
/** The design: objects in order, colour changes between different threads, jumps and trims between objects. */
export function digitize(objs: EmbObject[], o: DigitizeOptions): Design {
  const st: Stitch[] = [],
    threads: Thread[] = [],
    trimOver = o.trimOver ?? 3,
    ties = o.ties ?? true;
  let at: V2 | null = null,
    before: V2 | null = null,
    cut = false; // just trimmed (a colour change): nothing to tie off where the needle is
  // tenths of a mm, y down
  const to = (p: V2): [number, number] => [Math.round(p[0] * 10), Math.round(-p[1] * 10)];
  const put = (p: V2, c: Cmd) => {
    const [x, y] = to(p);
    st.push({ x, y, c });
  };
  const tie = (p: V2, q: V2) => {
    // three tiny stitches toward the next point and back, so the thread holds when trimmed
    const d = sub(q, p),
      l = len(d) || 1,
      u: V2 = [(d[0] / l) * 0.5, (d[1] / l) * 0.5];
    put([p[0] + u[0], p[1] + u[1]], Cmd.Stitch);
    put(p, Cmd.Stitch);
    put([p[0] + u[0], p[1] + u[1]], Cmd.Stitch);
    put(p, Cmd.Stitch);
  };
  const sew = (pts: V2[]) => {
    if (pts.length < 2) return;
    if (cut) {
      put(pts[0], Cmd.Jump);
      if (ties) tie(pts[0], pts[1]);
      cut = false;
      for (const p of pts.slice(1)) put(p, Cmd.Stitch);
      at = pts[pts.length - 1];
      before = pts[pts.length - 2];
      return;
    }
    if (at && len(sub(pts[0], at)) > 0.05) {
      if (len(sub(pts[0], at)) > trimOver) {
        if (ties) tie(at, before ?? pts[0]);
        put(at, Cmd.Trim);
      }
      put(pts[0], Cmd.Jump);
      if (ties && len(sub(pts[0], at)) > trimOver) tie(pts[0], pts[1]);
    } else if (!at) {
      put(pts[0], Cmd.Jump);
      if (ties) tie(pts[0], pts[1]);
    }
    for (const p of at && len(sub(pts[0], at)) <= 0.05 ? pts.slice(1) : pts) put(p, Cmd.Stitch);
    at = pts[pts.length - 1];
    before = pts[pts.length - 2];
  };
  objs.forEach((ob, i) => {
    if (i === 0 || ob.thread.rgb !== objs[i - 1].thread.rgb) {
      if (i > 0) {
        if (at && ties) tie(at, before ?? at);
        if (at) put(at, Cmd.Trim);
        put(at ?? [0, 0], Cmd.Color);
        cut = true;
      }
      threads.push(ob.thread);
    }
    // a border or line round an area goes round its holes too
    const paths = [ob.outer, ...(ob.holes ?? [])].map(outer => ({ ...ob, outer }));
    if (ob.kind === 'run') paths.forEach(q => sew(run(q)));
    else if (ob.kind === 'satin') paths.forEach(q => sew(satin(q)));
    else {
      const p = ob.pull ?? DEFAULTS.fill.pull,
        outer = grow(ob.outer, p),
        holes = (ob.holes ?? []).map(h => grow(h, -p)),
        ang = ob.angle ?? DEFAULTS.fill.angle,
        sp = ob.spacing ?? DEFAULTS.fill.spacing,
        L = ob.length ?? DEFAULTS.fill.length;
      if (ob.underlay ?? true)
        for (const r of fillRows(
          grow(ob.outer, -1),
          (ob.holes ?? []).map(h => grow(h, 1)),
          ang + 90,
          2,
          3,
          false,
        ))
          sew(r);
      for (const r of fillRows(outer, holes, ang, sp, L)) sew(r);
    }
  });
  if (at && ties) tie(at, before ?? at);
  if (at) put(at, Cmd.Trim);
  return { name: o.name, stitches: st, threads };
}

/** Run along the outline instead when an area is too small to fill (a fill narrower than a few rows looks bad). */
export function suggestKind(outer: V2[]): StitchKind {
  const xs = outer.map(p => p[0]),
    ys = outer.map(p => p[1]),
    w = Math.max(...xs) - Math.min(...xs),
    h = Math.max(...ys) - Math.min(...ys);
  return Math.min(w, h) < 1.5 ? 'run' : 'fill';
}
