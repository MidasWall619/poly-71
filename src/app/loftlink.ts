// A loft set to carry on from the part its first profile sits on (or to run into the part its last one sits on) needs
// that part's shape. The kernel builds each part by itself, so the part goes along in the loft's own settings as a
// copy placed in the loft's space, refreshed here whenever the part or the loft moves or changes.
import type { Built, Doc, Node, V3 } from '../shared/types';

type Q = [number, number, number, number];
const rot = (q: number[], v: V3): V3 => {
  const [x, y, z, w] = q,
    ix = w * v[0] + y * v[2] - z * v[1],
    iy = w * v[1] + z * v[0] - x * v[2],
    iz = w * v[2] + x * v[1] - y * v[0],
    iw = -x * v[0] - y * v[1] - z * v[2];
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
};
const conj = (q: number[]): Q => [-q[0], -q[1], -q[2], q[3]];
const qmul = (a: number[], b: number[]): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The middle of a sketch's drawing, in its own plane. */
function middleOf(n: Node): [number, number] {
  const xs: number[] = [],
    ys: number[] = [];
  for (const e of n.params.entities || []) {
    for (const k of ['a', 'b', 'c', 'm']) if (Array.isArray(e[k])) (xs.push(e[k][0]), ys.push(e[k][1]));
    if (e.t === 'circle' || e.t === 'ellipse') {
      const r = e.r ?? Math.max(e.rx ?? 0, e.ry ?? 0);
      xs.push(e.c[0] - r, e.c[0] + r);
      ys.push(e.c[1] - r, e.c[1] + r);
    }
    if (Array.isArray(e.p)) for (const q of e.p) (xs.push(q[0]), ys.push(q[1]));
  }
  if (!xs.length) return [0, 0];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** The top-level part with a flat face under this profile (world plane and middle), or null. */
function partUnder(doc: Doc, built: Map<string, Built>, self: string, at: V3, n: V3): Node | null {
  let best: Node | null = null,
    bd = Infinity;
  for (const p of doc.nodes) {
    if (p.id === self || p.hole || p.hidden) continue;
    const b = built.get(p.id);
    if (!b) continue;
    for (const f of b.faces) {
      if (f.kind !== 'flat') continue;
      const c = add(p.pos, rot(p.q, f.c)),
        fn = rot(p.q, f.n);
      if (Math.abs(dot(fn, n)) < 0.999 || Math.abs(dot(sub(at, c), fn)) > 0.01) continue;
      const d = Math.hypot(...sub(at, c));
      if (d < bd) [bd, best] = [d, p];
    }
  }
  return best;
}

/** Every loft's copy of the part it starts or ends on, brought up to date. Returns the same doc if nothing changed. */
export function linkLofts(doc: Doc, built: Map<string, Built>): Doc {
  let changed = false;
  const nodes = doc.nodes.map(node => {
    if (node.type !== 'loft') return node;
    let params = node.params;
    const profiles = (node.children || []).filter(c => c.type === 'sketch' && c.params.op !== 'lines');
    for (const which of ['start', 'end'] as const) {
      const bodyKey = which + 'Body',
        onKey = which + 'On';
      if (params[which] !== 'face') {
        if (params[bodyKey] || params[onKey]) {
          const { [bodyKey]: _, [onKey]: __, ...rest } = params;
          params = rest;
        }
        continue;
      }
      const prof = which === 'start' ? profiles[0] : profiles[profiles.length - 1];
      if (!prof) continue;
      let target = params[onKey] ? doc.nodes.find(p => p.id === params[onKey]) : undefined;
      if (!target) {
        const m = middleOf(prof),
          local: V3 = add(prof.pos, rot(prof.q, [m[0], m[1], 0])),
          at = add(node.pos, rot(node.q, local)),
          n = rot(node.q, rot(prof.q, [0, 0, 1]));
        target = partUnder(doc, built, node.id, at, n) ?? undefined;
      }
      if (!target) {
        if (params[bodyKey]) {
          const { [bodyKey]: _, ...rest } = params;
          params = rest;
        }
        continue;
      }
      // the part placed in the loft's own space
      const q = qmul(conj(node.q), target.q),
        pos = rot(conj(node.q), sub(target.pos, node.pos)),
        snap = { n: { ...target, pos: [0, 0, 0] as V3, q: [0, 0, 0, 1] as Q }, pos, q };
      if (params[onKey] !== target.id || JSON.stringify(params[bodyKey]) !== JSON.stringify(snap))
        params = { ...params, [onKey]: target.id, [bodyKey]: snap };
    }
    if (params === node.params) return node;
    changed = true;
    return { ...node, params };
  });
  return changed ? { ...doc, nodes } : doc;
}
