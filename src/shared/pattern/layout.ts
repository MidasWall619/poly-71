// Flat panels to a pattern you can cut out: each piece's sewing line, a seam allowance round it, notches that line up
// with the piece it's sewn to, a letter for each seam, which way the fur (or the fabric's grain) runs, how many to
// cut, and how much it stretches. Laid out across a width of fabric, and written as SVG, DXF, or pages to print at
// full size and tape together.
import type { Panel, V2, V3 } from './flatten';

export interface PatternOptions {
  /** Seam allowance, mm. */
  allowance: number;
  /** A notch every this many mm along each seam. */
  notchEvery: number;
  /** Fabric width to lay out across, mm. */
  fabric: number;
  /** Show a pair that are mirror images once, marked "cut 2". */
  pairs: boolean;
  /** The part's own up (fur runs the other way). */
  up?: V3;
  /** A name for the pattern. */
  name: string;
}
export const PATTERN_DEFAULTS: PatternOptions = {
  allowance: 10,
  notchEvery: 50,
  fabric: 1500,
  pairs: true,
  name: 'Pattern',
};

export interface Piece {
  name: string;
  /** How many to cut. */
  cut: 1 | 2;
  /** The sewing line: the outer outline, then holes. */
  sew: V2[][];
  /** The cutting line (sewing line plus allowance). */
  cutLine: V2[][];
  notches: { at: V2; out: V2 }[];
  /** Seam letters, placed just inside the sewing line. */
  labels: { at: V2; text: string }[];
  /** Which way the fur runs (or the grain): an arrow from a to b. */
  arrow: { a: V2; b: V2 };
  /** Stretch: the most any part of the piece is stretched or squashed (98th percentile), as a fraction. */
  stretch: number;
  /** Real area of the piece, mm². */
  area: number;
  /** Which panels it stands for. */
  panels: number[];
  /** The flat triangles with each one's stretch, for showing where it stretches. */
  mesh: { p: V2[]; tri: number[]; s: number[] };
}
export interface Sheet {
  pieces: Piece[];
  width: number;
  height: number;
  /** Seams whose two sides came out different lengths when laid flat: letter, the two lengths (mm). */
  mismatch: { seam: string; a: number; b: number }[];
}

type V = V2;
const sub2 = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
const add2 = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
const mul2 = (a: V, k: number): V => [a[0] * k, a[1] * k];
const len2 = (a: V) => Math.hypot(a[0], a[1]);
const norm2 = (a: V): V => {
  const l = len2(a) || 1;
  return [a[0] / l, a[1] / l];
};
const ekey = (a: number, b: number) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);

/** Signed area of a loop (counter-clockwise positive). */
export function loopArea(l: V2[]) {
  let a = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i],
      q = l[(i + 1) % l.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Where two segments cross (strictly inside both), or null. */
function crossAt(a: V, b: V, c: V, d: V): V | null {
  const r = sub2(b, a),
    s = sub2(d, c),
    den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-15) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den,
    u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? add2(a, mul2(r, t)) : null;
}

/**
 * A loop moved outward by d (inward if d < 0), counter-clockwise loops growing. Outside corners are rounded, as a
 * seam allowance traced with a compass would be; the little loops an inside corner makes are cut off.
 */
export function offsetLoop(loop: V2[], d: number): V2[] {
  // drop repeated points
  const L = loop.filter((p, i) => len2(sub2(p, loop[(i + 1) % loop.length])) > 1e-9);
  const n = L.length,
    out: V2[] = [],
    edgeN = (i: number): V => {
      const e = norm2(sub2(L[(i + 1) % n], L[i]));
      return [e[1], -e[0]]; // outward for counter-clockwise loops
    };
  for (let i = 0; i < n; i++) {
    const n0 = edgeN((i - 1 + n) % n),
      n1 = edgeN(i),
      turn = n0[0] * n1[1] - n0[1] * n1[0], // > 0: the outline turns left (an outside corner for d > 0)
      ang = Math.atan2(turn, n0[0] * n1[0] + n0[1] * n1[1]);
    if (ang * Math.sign(d) > 0.35) {
      // outside corner: an arc
      const steps = Math.max(2, Math.ceil(Math.abs(ang) / 0.2)),
        a0 = Math.atan2(n0[1], n0[0]);
      for (let k = 0; k <= steps; k++) {
        const a = a0 + (ang * k) / steps;
        out.push(add2(L[i], [Math.cos(a) * d, Math.sin(a) * d]));
      }
    } else {
      // gentle bend or inside corner: along the bisector, so both edges stay d away
      const b = norm2(add2(n0, n1)),
        c = Math.max(0.3, b[0] * n1[0] + b[1] * n1[1]);
      out.push(add2(L[i], mul2(b, d / c)));
    }
  }
  return untangle(out);
}
/** Cuts off the small loops where an outline crosses itself, keeping the biggest part. */
export function untangle(p: V2[]): V2[] {
  let pts = p.slice();
  for (let guard = 0; guard < 200; guard++) {
    const n = pts.length;
    let hit: { i: number; j: number; at: V2 } | null = null;
    outer: for (let i = 0; i < n; i++)
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const at = crossAt(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]);
        if (at) {
          hit = { i, j, at };
          break outer;
        }
      }
    if (!hit) break;
    const { i, j, at } = hit,
      inner = [at, ...pts.slice(i + 1, j + 1)],
      outer2 = [...pts.slice(0, i + 1), at, ...pts.slice(j + 1)];
    pts = Math.abs(loopArea(inner)) > Math.abs(loopArea(outer2)) ? inner : outer2;
  }
  return pts;
}

/** Points of a loop with how far along each is (mm), from its first point. */
function along(l: V2[]) {
  const at = [0];
  for (let i = 1; i <= l.length; i++) at.push(at[i - 1] + len2(sub2(l[i % l.length], l[i - 1])));
  return at;
}

/** A panel's 2D direction for a 3D direction (averaged over its triangles, weighted by area). */
function flatDir(p: Panel, D: V3): V2 {
  let acc: V2 = [0, 0];
  const T = p.tri.length / 3;
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [p.tri[t * 3], p.tri[t * 3 + 1], p.tri[t * 3 + 2]],
      A = p.p3[a],
      e1: V3 = [p.p3[b][0] - A[0], p.p3[b][1] - A[1], p.p3[b][2] - A[2]],
      e2: V3 = [p.p3[c][0] - A[0], p.p3[c][1] - A[1], p.p3[c][2] - A[2]],
      g1 = sub2(p.p2[b], p.p2[a]),
      g2 = sub2(p.p2[c], p.p2[a]),
      // D in terms of the two edges (least squares, in the triangle's plane)
      e11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2],
      e12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2],
      e22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2],
      d1 = D[0] * e1[0] + D[1] * e1[1] + D[2] * e1[2],
      d2 = D[0] * e2[0] + D[1] * e2[1] + D[2] * e2[2],
      det = e11 * e22 - e12 * e12;
    if (Math.abs(det) < 1e-18) continue;
    const s = (d1 * e22 - d2 * e12) / det,
      u = (d2 * e11 - d1 * e12) / det,
      area = Math.sqrt(det) / 2;
    acc = add2(acc, mul2(add2(mul2(g1, s), mul2(g2, u)), area));
  }
  return acc;
}

/** The pieces of a pattern from flattened panels, laid out across the fabric. */
export function layOut(panels: Panel[], o: PatternOptions): Sheet {
  const up = o.up ?? [0, 0, 1],
    down: V3 = [-up[0], -up[1], -up[2]];
  // ---- seams: which panel is across each outline edge ----
  const owners = new Map<number, number[]>();
  panels.forEach((p, i) =>
    p.loops.forEach(l =>
      l.forEach((v, k) => {
        const key = ekey(p.src[v], p.src[l[(k + 1) % l.length]]),
          w = owners.get(key);
        if (w) w.push(i);
        else owners.set(key, [i]);
      }),
    ),
  );
  /** The panel across this edge: another, the same one (a slit sewn back to itself), or −1 (an open edge). */
  const across = (pi: number, key: number) => {
    const w = owners.get(key) ?? [],
      other = w.find(x => x !== pi);
    return other !== undefined ? other : w.length > 1 ? pi : -1;
  };
  // runs of edges along one loop with the same panel across; a seam is named by its smallest edge
  type Run = { loop: number; from: number; to: number; other: number; id: number; keys: number[] };
  const runsOf = panels.map((p, pi) =>
    p.loops.flatMap((l, li) => {
      const keys = l.map((v, k) => ekey(p.src[v], p.src[l[(k + 1) % l.length]])),
        oth = keys.map(k => across(pi, k));
      // start at a change of neighbour, so no run wraps round the start
      let s0 = oth.findIndex((x, k) => x !== oth[(k - 1 + oth.length) % oth.length]);
      if (s0 < 0) s0 = 0;
      const runs: Run[] = [];
      for (let c = 0; c < l.length; c++) {
        const k = (s0 + c) % l.length;
        const last = runs[runs.length - 1];
        if (last && last.other === oth[k] && c > 0) {
          last.to = k;
          last.keys.push(keys[k]);
        } else runs.push({ loop: li, from: k, to: k, other: oth[k], id: keys[k], keys: [keys[k]] });
      }
      runs.forEach(r => (r.id = Math.min(...r.keys)));
      return runs.filter(r => r.other >= 0);
    }),
  );
  const letters = new Map<number, string>(),
    letter = (id: number) => {
      let t = letters.get(id);
      if (!t) {
        const k = letters.size;
        t =
          k < 26
            ? String.fromCharCode(65 + k)
            : String.fromCharCode(65 + Math.floor(k / 26) - 1) + String.fromCharCode(65 + (k % 26));
        letters.set(id, t);
      }
      return t;
    };

  // ---- mirror pairs ----
  const cen3 = panels.map(p => {
    let c: V3 = [0, 0, 0];
    for (const q of p.p3) c = [c[0] + q[0] / p.p3.length, c[1] + q[1] / p.p3.length, c[2] + q[2] / p.p3.length];
    return c;
  });
  const allX = panels.flatMap(p => p.p3.map(q => q[0])),
    midX = (Math.min(...allX) + Math.max(...allX)) / 2,
    size = Math.max(...allX) - Math.min(...allX) || 1;
  const twin = new Int32Array(panels.length).fill(-1);
  if (o.pairs)
    for (let i = 0; i < panels.length; i++)
      for (let j = i + 1; j < panels.length; j++) {
        if (twin[i] >= 0 || twin[j] >= 0) continue;
        const a = cen3[i],
          b = cen3[j];
        if (
          Math.abs(panels[i].area3 / panels[j].area3 - 1) < 0.02 &&
          Math.abs(a[0] - midX + (b[0] - midX)) < size * 0.02 &&
          Math.abs(a[0] - midX) > size * 0.02 &&
          Math.abs(a[1] - b[1]) < size * 0.02 &&
          Math.abs(a[2] - b[2]) < size * 0.02
        )
          ((twin[i] = j), (twin[j] = i));
      }

  // ---- pieces ----
  const pieces: Piece[] = [],
    mismatch: Sheet['mismatch'] = [],
    seamLen = new Map<number, number[]>();
  panels.forEach((p, pi) => {
    if (twin[pi] >= 0 && twin[pi] < pi) return; // shown with its twin
    // turn the piece so its fur (down the part) runs down the page
    const dn = flatDir(p, down);
    // the angle that turns dn to point straight down the page (+y)
    const ang = len2(dn) > 1e-9 ? Math.atan2(dn[0], dn[1]) : 0,
      c = Math.cos(ang),
      s = Math.sin(ang),
      rot = (q: V2): V2 => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
    const P2 = p.p2.map(rot),
      sew = p.loops.map(l => l.map(v => P2[v])),
      cutLine = sew.map((l, i) => offsetLoop(l, i === 0 ? o.allowance : -o.allowance)),
      notches: Piece['notches'] = [],
      labels: Piece['labels'] = [];
    for (const r of runsOf[pi]) {
      const l = p.loops[r.loop],
        n = l.length;
      // the run's corners, from its first edge's start to its last edge's end
      const idx: number[] = [];
      for (let k = r.from; ; k = (k + 1) % n) {
        idx.push(l[k]);
        if (k === r.to) {
          idx.push(l[(k + 1) % n]);
          break;
        }
      }
      // measure along the real (3D) seam from whichever end has the smaller surface corner number, so both
      // sides count from the same place
      const flip = p.src[idx[0]] > p.src[idx[idx.length - 1]],
        ord = flip ? [...idx].reverse() : idx,
        d3 = [0];
      for (let k = 1; k < ord.length; k++) {
        const a = p.p3[ord[k - 1]],
          b = p.p3[ord[k]];
        d3.push(d3[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      }
      const total = d3[d3.length - 1];
      let flatLen = 0;
      for (let k = 1; k < ord.length; k++) flatLen += len2(sub2(P2[ord[k]], P2[ord[k - 1]]));
      const sl = seamLen.get(r.id) ?? [];
      sl.push(flatLen);
      seamLen.set(r.id, sl);
      const pointAt = (s3: number): { at: V2; out: V2 } => {
        let k = 1;
        while (k < d3.length - 1 && d3[k] < s3) k++;
        const f = d3[k] > d3[k - 1] ? (s3 - d3[k - 1]) / (d3[k] - d3[k - 1]) : 0,
          a = P2[ord[k - 1]],
          b = P2[ord[k]],
          t = norm2(sub2(b, a)),
          // outward: the outline runs counter-clockwise (holes clockwise), so outward is to the right of the way it
          // runs; ord may run the other way
          o2: V2 = flip ? [-t[1], t[0]] : [t[1], -t[0]];
        return { at: add2(a, mul2(sub2(b, a), f)), out: o2 };
      };
      for (let s3 = o.notchEvery; s3 < total - o.notchEvery * 0.4; s3 += o.notchEvery) notches.push(pointAt(s3));
      const mid = pointAt(total / 2);
      labels.push({ at: sub2(mid.at, mul2(mid.out, Math.min(12, o.allowance + 4))), text: letter(r.id) });
    }
    // the fur arrow: down the middle of the piece
    let cx = 0,
      cy = 0;
    for (const q of sew[0]) ((cx += q[0] / sew[0].length), (cy += q[1] / sew[0].length));
    const ys = sew[0].map(q => q[1]),
      h = Math.max(...ys) - Math.min(...ys),
      st = [...p.stretch].sort((a, b) => a - b)[Math.floor(p.stretch.length * 0.98)] ?? 0;
    const name = pieceName(cen3[pi], cen3, midX, size, pieces.length + 1, twin[pi] >= 0);
    pieces.push({
      name,
      cut: twin[pi] >= 0 ? 2 : 1,
      sew,
      cutLine,
      notches,
      labels,
      arrow: { a: [cx, cy - h * 0.25], b: [cx, cy + h * 0.25] },
      stretch: st,
      area: p.area3,
      panels: twin[pi] >= 0 ? [pi, twin[pi]] : [pi],
      mesh: { p: P2, tri: p.tri, s: p.stretch },
    });
  });
  for (const [id, l] of seamLen)
    if (l.length === 2 && Math.abs(l[0] - l[1]) > Math.max(1, 0.01 * Math.max(...l)))
      mismatch.push({ seam: letters.get(id) ?? '?', a: l[0], b: l[1] });

  return { ...pack(pieces, o.fabric), mismatch };
}

/** Lays pieces out across the fabric in rows, tallest first. Moves them in place. */
export function pack(pieces: Piece[], fabric: number): { pieces: Piece[]; width: number; height: number } {
  const gap = 10;
  let x = gap,
    y = gap + 30,
    rowH = 0,
    width = 0;
  const order = pieces.map((p, i) => ({ i, b: bounds(p.cutLine[0]) })).sort((a, b) => b.b.h - a.b.h);
  for (const { i, b } of order) {
    if (x + b.w + gap > fabric && x > gap) {
      x = gap;
      y += rowH + gap;
      rowH = 0;
    }
    const dx = x - b.x0,
      dy = y - b.y0,
      mv = (q: V2): V2 => [q[0] + dx, q[1] + dy],
      p = pieces[i];
    p.sew = p.sew.map(l => l.map(mv));
    p.cutLine = p.cutLine.map(l => l.map(mv));
    p.notches = p.notches.map(nn => ({ at: mv(nn.at), out: nn.out }));
    p.labels = p.labels.map(l => ({ at: mv(l.at), text: l.text }));
    p.arrow = { a: mv(p.arrow.a), b: mv(p.arrow.b) };
    p.mesh = { ...p.mesh, p: p.mesh.p.map(mv) };
    x += b.w + gap;
    rowH = Math.max(rowH, b.h);
    width = Math.max(width, x);
  }
  return { pieces, width: Math.max(width, 140), height: y + rowH + gap };
}
function bounds(l: V2[]) {
  const xs = l.map(q => q[0]),
    ys = l.map(q => q[1]),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys);
  return { x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}
/** A plain name from where the piece sits on the part (front is −y, the wearer's left +x). */
function pieceName(c: V3, all: V3[], midX: number, size: number, k: number, pair = false): string {
  const ys = all.map(q => q[1]),
    zs = all.map(q => q[2]),
    midY = (Math.min(...ys) + Math.max(...ys)) / 2,
    midZ = (Math.min(...zs) + Math.max(...zs)) / 2,
    w: string[] = [];
  if (Math.abs(c[2] - midZ) > size * 0.25) w.push(c[2] > midZ ? 'upper' : 'lower');
  if (Math.abs(c[1] - midY) > size * 0.05) w.push(c[1] < midY ? 'front' : 'back');
  // a pair is cut for both sides, so it is neither left nor right
  if (!pair && Math.abs(c[0] - midX) > size * 0.05) w.push(c[0] > midX ? 'left' : 'right');
  const s = w.join(' ');
  return `${k}${s ? ' ' + s.charAt(0).toUpperCase() + s.slice(1) : ''}`;
}

// ---------- writing it out ----------
const f1 = (v: number) => +v.toFixed(2);
const pathOf = (l: V2[]) => 'M' + l.map(q => `${f1(q[0])} ${f1(q[1])}`).join(' L') + ' Z';
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** The whole pattern as one SVG, in millimetres, ready to print at 100% or send to a cutter. */
export function patternSVG(sh: Sheet, o: PatternOptions, inner = false, paper = true): string {
  const body: string[] = [];
  // a 100 mm check line and the title
  body.push(
    `<g font-family="sans-serif" fill="#222"><text x="10" y="16" font-size="8">${esc(o.name)}: ${sh.pieces.length} pieces, ${f1(o.allowance)} mm seam allowance included. Solid line: cut. Dashed: sew.</text>` +
      `<path d="M10 24h100M10 21v6M110 21v6" stroke="#222" stroke-width="0.5" fill="none"/><text x="114" y="26" font-size="5">100 mm: check this before cutting</text></g>`,
  );
  for (const p of sh.pieces) {
    const b = bounds(p.sew[0]),
      cx = b.x0 + b.w / 2,
      cy = b.y0 + b.h / 2;
    body.push(`<g>`);
    body.push(
      `<path d="${p.cutLine.map(pathOf).join(' ')}" fill="#fffdf8" fill-rule="evenodd" stroke="#111" stroke-width="0.5"/>`,
    );
    body.push(
      `<path d="${p.sew.map(pathOf).join(' ')}" fill="none" stroke="#555" stroke-width="0.35" stroke-dasharray="3 2"/>`,
    );
    for (const nn of p.notches) {
      const a = nn.at,
        b2 = add2(a, mul2(nn.out, Math.max(3, o.allowance * 0.7)));
      body.push(`<path d="M${f1(a[0])} ${f1(a[1])} L${f1(b2[0])} ${f1(b2[1])}" stroke="#c0392b" stroke-width="0.6"/>`);
    }
    for (const l of p.labels)
      body.push(
        `<text x="${f1(l.at[0])}" y="${f1(l.at[1])}" font-size="6" font-family="sans-serif" fill="#c0392b" text-anchor="middle" dominant-baseline="middle">${esc(l.text)}</text>`,
      );
    const { a, b: e } = p.arrow;
    body.push(
      `<path d="M${f1(a[0])} ${f1(a[1])} L${f1(e[0])} ${f1(e[1])} M${f1(e[0] - 3)} ${f1(e[1] - 5)} L${f1(e[0])} ${f1(e[1])} L${f1(e[0] + 3)} ${f1(e[1] - 5)}" stroke="#2c3e50" stroke-width="0.6" fill="none"/>`,
    );
    const lines = [
      p.name,
      p.cut === 2 ? 'Cut 2 (flip one over)' : 'Cut 1',
      'Fur runs this way \u2193',
      p.stretch > 0.03 ? `Stretches up to ${(p.stretch * 100).toFixed(0)}%` : '',
    ].filter(Boolean);
    lines.forEach((t, i) =>
      body.push(
        `<text x="${f1(cx + 5)}" y="${f1(cy - 4 + i * 6)}" font-size="${i ? 4 : 5.5}" font-family="sans-serif" fill="#222">${esc(t)}</text>`,
      ),
    );
    body.push(`</g>`);
  }
  const g = body.join('');
  if (inner) return g;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f1(sh.width)}mm" height="${f1(sh.height)}mm" viewBox="0 0 ${f1(sh.width)} ${f1(sh.height)}">${g}</svg>`;
}

/** The pattern as DXF (millimetres): cutting lines, sewing lines, notches and text on their own layers. */
export function patternDXF(sh: Sheet): string {
  const out: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  // DXF's y runs up; the sheet's runs down
  const Y = (y: number) => sh.height - y;
  const poly = (l: V2[], layer: string) => {
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1');
    for (const q of l) out.push('0', 'VERTEX', '8', layer, '10', String(f1(q[0])), '20', String(f1(Y(q[1]))));
    out.push('0', 'SEQEND', '8', layer);
  };
  const line = (a: V2, b: V2, layer: string) =>
    out.push(
      '0',
      'LINE',
      '8',
      layer,
      '10',
      String(f1(a[0])),
      '20',
      String(f1(Y(a[1]))),
      '11',
      String(f1(b[0])),
      '21',
      String(f1(Y(b[1]))),
    );
  const text = (at: V2, h: number, t: string) =>
    out.push('0', 'TEXT', '8', 'TEXT', '10', String(f1(at[0])), '20', String(f1(Y(at[1]))), '40', String(h), '1', t);
  for (const p of sh.pieces) {
    p.cutLine.forEach(l => poly(l, 'CUT'));
    p.sew.forEach(l => poly(l, 'SEW'));
    for (const nn of p.notches) line(nn.at, add2(nn.at, mul2(nn.out, 6)), 'NOTCH');
    for (const l of p.labels) text(l.at, 5, l.text);
    line(p.arrow.a, p.arrow.b, 'GRAIN');
    const b = bounds(p.sew[0]);
    text([b.x0 + b.w / 2, b.y0 + b.h / 2], 5, `${p.name}, cut ${p.cut}`);
  }
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

export const PAPERS: Record<string, { w: number; h: number; name: string }> = {
  a4: { w: 210, h: 297, name: 'A4' },
  letter: { w: 215.9, h: 279.4, name: 'US Letter' },
  a3: { w: 297, h: 420, name: 'A3' },
};
/**
 * Pages to print at full size and tape together: the pattern in tiles with a 10 mm overlap, each page marked with
 * its row and column and crosses to line up by. Blank pages are skipped.
 */
export function patternPages(sh: Sheet, o: PatternOptions, paper = 'a4'): { html: string; pages: number } {
  const boxes = sh.pieces.map(p => bounds(p.cutLine[0]));
  return tilePages(patternSVG(sh, o, true), sh.width, sh.height, o.name, paper, (x, y, w, h) =>
    boxes.some(b => b.x0 < x + w && b.x0 + b.w > x && b.y0 < y + h && b.y0 + b.h > y),
  );
}

/**
 * Any drawing in millimetres (SVG content, origin top left) as pages to print at full size and tape together. `used`
 * says whether a tile has anything on it; the first tile is always printed.
 */
export function tilePages(
  g: string,
  width: number,
  height: number,
  name: string,
  paper = 'a4',
  used: (x: number, y: number, w: number, h: number) => boolean = () => true,
): { html: string; pages: number } {
  const pp = PAPERS[paper] ?? PAPERS.a4,
    margin = 8,
    lap = 10,
    w = pp.w - 2 * margin,
    h = pp.h - 2 * margin - 6,
    stepX = w - lap,
    stepY = h - lap,
    cols = Math.max(1, Math.ceil((width - lap) / stepX)),
    rows = Math.max(1, Math.ceil((height - lap) / stepY)),
    pages: string[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = c * stepX,
        y = r * stepY;
      if (!((r === 0 && c === 0) || used(x, y, w, h))) continue;
      const marks = [
        [x + lap / 2, y + lap / 2],
        [x + w - lap / 2, y + lap / 2],
        [x + lap / 2, y + h - lap / 2],
        [x + w - lap / 2, y + h - lap / 2],
      ]
        .map(([mx, my]) => `<path d="M${mx - 4} ${my}h8M${mx} ${my - 4}v8" stroke="#888" stroke-width="0.3"/>`)
        .join('');
      pages.push(
        `<section><div class="cap">${esc(name)} &middot; row ${r + 1}, column ${c + 1} of ${rows} &times; ${cols} &middot; overlap the grey edges by ${lap} mm</div>` +
          `<svg width="${w}mm" height="${h}mm" viewBox="${x} ${y} ${w} ${h}" xmlns="http://www.w3.org/2000/svg">` +
          `<rect x="${x}" y="${y}" width="${lap}" height="${h}" fill="#eee"/><rect x="${x}" y="${y}" width="${w}" height="${lap}" fill="#eee"/>${g}${marks}</svg></section>`,
      );
    }
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>@page{size:${pp.w}mm ${pp.h}mm;margin:0}body{margin:0}section{width:${pp.w}mm;height:${pp.h}mm;padding:${margin}mm;box-sizing:border-box;page-break-after:always;overflow:hidden}.cap{font:9pt sans-serif;height:6mm}svg{display:block}</style></head><body>${pages.join('')}</body></html>`;
  return { html, pages: pages.length };
}
