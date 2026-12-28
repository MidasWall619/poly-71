// 2D output: hidden-line views for drawing sheets, and true-size outlines for laser cutters.
import * as replicad from 'replicad';
import type { Node, V2 } from '../shared/types';
import { fuseAll, solid } from './build';

/** A drawing primitive in millimetres: a line, an arc with its points, or a circle. */
export type Prim =
  | { t: 'line'; a: V2; b: V2 }
  | { t: 'arc'; c: V2; r: number; s: number; e: number; pts: V2[] }
  | { t: 'poly'; pts: V2[] };
/** One projected view for a drawing sheet: visible and hidden lines. */
export interface View {
  name: string;
  vis: Prim[];
  hid: Prim[];
  min: V2;
  max: V2;
}

function curves(shape: any): any[] {
  if (!shape) return [];
  if (shape.curves) return shape.curves;
  const l = shape.blueprints ?? (shape.innerShape !== undefined ? [shape.innerShape] : []);
  return l.flatMap(curves);
}
function prims(drawing: any): Prim[] {
  return curves(drawing).map((c): Prim => {
    const a = c.firstPoint as V2,
      b = c.lastPoint as V2;
    if (c.geomType === 'LINE') return { t: 'line', a, b };
    const n = 24,
      f = c.firstParameter,
      l = c.lastParameter,
      pts = Array.from({ length: n + 1 }, (_, i) => c.value(f + ((l - f) * i) / n) as V2);
    const q = fit(pts);
    return q ? { t: 'arc', ...q, pts } : { t: 'poly', pts };
  });
}
/** Recognise samples that lie on one circle, so DXF gets real arcs instead of tiny lines. */
function fit(p: V2[]): { c: V2; r: number; s: number; e: number } | null {
  const a = p[0],
    m = p[8],
    b = p[16],
    d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-7) return null;
  const A = a[0] ** 2 + a[1] ** 2,
    M = m[0] ** 2 + m[1] ** 2,
    B = b[0] ** 2 + b[1] ** 2,
    c: V2 = [
      (A * (m[1] - b[1]) + M * (b[1] - a[1]) + B * (a[1] - m[1])) / d,
      (A * (b[0] - m[0]) + M * (a[0] - b[0]) + B * (m[0] - a[0])) / d,
    ],
    r = Math.hypot(a[0] - c[0], a[1] - c[1]);
  if (r > 1e5 || p.some(q => Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - r) > 1e-4 * Math.max(1, r))) return null;
  const ang = (q: V2) => Math.atan2(q[1] - c[1], q[0] - c[0]),
    T = Math.PI * 2,
    n = (t: number) => ((t % T) + T) % T,
    ccw = n(ang(p[1]) - ang(a)) < Math.PI,
    z = p[p.length - 1];
  if (Math.hypot(z[0] - a[0], z[1] - a[1]) < 1e-5) return { c, r, s: 0, e: T };
  const s = ccw ? ang(a) : ang(z),
    sweep = n((ccw ? ang(z) : ang(a)) - s);
  return { c, r, s, e: s + sweep };
}
const ends = (l: Prim[]) => l.flatMap(p => (p.t === 'line' ? [p.a, p.b] : p.pts));

/** Front, top, right and 3D views of the visible parts, hidden lines worked out. */
export function sheet(nodes: Node[]): View[] {
  const s = fuseAll(nodes),
    one = (name: string, cam: any): View => {
      const d = replicad.drawProjection(s, cam),
        vis = prims(d.visible),
        hid = name === '3D' ? [] : prims(d.hidden),
        P = ends([...vis, ...hid]);
      return {
        name,
        vis,
        hid,
        min: [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1]))],
        max: [Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))],
      };
    };
  // camera direction points from the part towards the eye; the second vector is "right" on the page
  const cam = (eye: [number, number, number], right: [number, number, number]) =>
      new replicad.ProjectionCamera([0, 0, 0], eye, right),
    k = Math.SQRT1_2;
  return [
    one('Front', cam([0, -1, 0], [1, 0, 0])),
    one('Top', cam([0, 0, 1], [1, 0, 0])),
    one('Right', cam([1, 0, 0], [0, 1, 0])),
    one('3D', cam([1, -1, 1], [k, k, 0])),
  ];
}
/** A flat face's outline at true size, holes included, for a laser cutter. */
export function faceOutline(node: Node, face: number): Prim[] {
  // every edge of a flat face, holes included, laid flat at true size
  const f = solid(node).shape.faces[face];
  if (f.geomType !== 'PLANE') throw new Error('Pick a flat face for a cutting outline.');
  const N = f.normalAt().toTuple(),
    L = Math.hypot(...(N as [number, number, number])),
    z = N.map((v: number) => v / L),
    ref = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [-z[1], z[0], 0];
  const k = ref[0] * z[0] + ref[1] * z[1] + ref[2] * z[2],
    xx = ref.map((v, i) => v - z[i] * k),
    lx = Math.hypot(...(xx as [number, number, number])),
    x = xx.map(v => v / lx),
    y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const o = f.center.toTuple(),
    flat = (p: number[]): V2 => [0, 1].map(i => [x, y][i].reduce((s, v, j) => s + v * (p[j] - o[j]), 0)) as V2;
  return f.edges.map((e: any): Prim => {
    if (e.geomType === 'LINE') return { t: 'line', a: flat(e.startPoint.toTuple()), b: flat(e.endPoint.toTuple()) };
    const pts = Array.from({ length: 25 }, (_, i) => flat(e.pointAt(i / 24).toTuple())),
      q = fit(pts);
    return q ? { t: 'arc', ...q, pts } : { t: 'poly', pts };
  });
}

const dxfGroups = (...a: [number, string | number][]) =>
  a.map(([c, v]) => `${c}\n${typeof v === 'number' ? +v.toFixed(6) : v}`).join('\n');
/** Plain R12 DXF: the dialect every CAD program, laser and plotter can read. Always millimetres. */
export function dxf(
  layers: {
    name: string;
    color: number;
    dash?: boolean;
    prims: Prim[];
    /** Words, centred on at, h high, turned rot degrees (dimension numbers). */
    texts?: { at: V2; s: string; rot: number; h: number }[];
    dx?: number;
    dy?: number;
  }[],
): string {
  const o: string[] = [
    dxfGroups(
      [0, 'SECTION'],
      [2, 'HEADER'],
      [9, '$ACADVER'],
      [1, 'AC1009'],
      [9, '$INSUNITS'],
      [70, 4],
      [0, 'ENDSEC'],
      [0, 'SECTION'],
      [2, 'TABLES'],
      [0, 'TABLE'],
      [2, 'LTYPE'],
      [70, 2],
      [0, 'LTYPE'],
      [2, 'CONTINUOUS'],
      [70, 0],
      [3, 'Solid'],
      [72, 65],
      [73, 0],
      [40, 0],
      [0, 'LTYPE'],
      [2, 'HIDDEN'],
      [70, 0],
      [3, 'Hidden'],
      [72, 65],
      [73, 2],
      [40, 3],
      [49, 2],
      [49, -1],
      [0, 'ENDTAB'],
      [0, 'TABLE'],
      [2, 'LAYER'],
      [70, new Set(layers.map(l => l.name)).size],
    ),
  ];
  const seen = new Set<string>();
  for (const l of layers)
    if (!seen.has(l.name)) {
      seen.add(l.name);
      o.push(dxfGroups([0, 'LAYER'], [2, l.name], [70, 0], [62, l.color], [6, l.dash ? 'HIDDEN' : 'CONTINUOUS']));
    }
  o.push(dxfGroups([0, 'ENDTAB'], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES']));
  for (const l of layers) {
    const X = (p: V2): V2 => [p[0] + (l.dx || 0), p[1] + (l.dy || 0)],
      deg = 180 / Math.PI;
    for (const p of l.prims) {
      if (p.t === 'line') {
        const a = X(p.a),
          b = X(p.b);
        o.push(dxfGroups([0, 'LINE'], [8, l.name], [10, a[0]], [20, a[1]], [11, b[0]], [21, b[1]]));
      } else if (p.t === 'arc') {
        const c = X(p.c);
        o.push(
          p.e - p.s > Math.PI * 2 - 1e-6
            ? dxfGroups([0, 'CIRCLE'], [8, l.name], [10, c[0]], [20, c[1]], [40, p.r])
            : dxfGroups(
                [0, 'ARC'],
                [8, l.name],
                [10, c[0]],
                [20, c[1]],
                [40, p.r],
                [50, (((p.s * deg) % 360) + 360) % 360],
                [51, (((p.e * deg) % 360) + 360) % 360],
              ),
        );
      } else {
        o.push(dxfGroups([0, 'POLYLINE'], [8, l.name], [66, 1], [70, 0]));
        for (const q of p.pts) {
          const a = X(q);
          o.push(dxfGroups([0, 'VERTEX'], [8, l.name], [10, a[0]], [20, a[1]]));
        }
        o.push(dxfGroups([0, 'SEQEND']));
      }
    }
    for (const t of l.texts ?? []) {
      const a = X(t.at);
      o.push(
        dxfGroups(
          [0, 'TEXT'],
          [8, l.name],
          [10, a[0]],
          [20, a[1]],
          [40, t.h],
          [1, t.s.replace('⌀', '%%c').replace('°', '%%d')],
          [50, ((t.rot % 360) + 360) % 360],
          [72, 1],
          [11, a[0]],
          [21, a[1]],
        ),
      );
    }
  }
  o.push(dxfGroups([0, 'ENDSEC'], [0, 'EOF']));
  return o.join('\n') + '\n';
}
