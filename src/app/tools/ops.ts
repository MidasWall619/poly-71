// Exact-value changes on picked faces and edges: round, bevel, push and pull, hollow and height. Each is shown live
// while dragging or typing, and committed or dropped at the end.
import { SHAPES } from '../../kernel/shapes';
import type { Built, Node, Step, V3 } from '../../shared/types';
import { docStore, tidy, tidy3, type Op, toV3, type Sub, matrixOf } from '../store';
import { dirOf, toast, vec } from '../tools';
import { pointer } from './state';
import { viewport } from '../view';
import * as THREE from 'three';

// ---------- exact-value operations: round, bevel, push, hollow, height ----------
export const PUSHY: Record<string, string[]> = {
  box: ['x', 'y', 'z', '-x', '-y', '-z'],
  cylinder: ['z', '-z'],
  polygon: ['z', '-z'],
  tube: ['z', '-z'],
  star: ['z', '-z'],
  text: ['z', '-z'],
  gear: ['z', '-z'],
};
/** Pushing a plain shape's own face just edits its size, which keeps the model simple. */
export function asSize(node: Node, d: V3, v: number): Partial<Node> | null {
  if (node.steps.length) return null;
  const i = d.findIndex(x => Math.abs(x) > 0.9999);
  if (i < 0) return null;
  const s = Math.sign(d[i]),
    ax = (s < 0 ? '-' : '') + 'xyz'[i];
  if (!PUSHY[node.type]?.includes(ax) || (node.type === 'polygon' && (+node.params.taper !== 1 || +node.params.twist)))
    return null;
  const k = SHAPES[node.type]['xyz'[i] as 'x' | 'y' | 'z']!,
    size = +node.params[k] + v;
  if (size < 0.01) return null;
  const mv = i === 2 ? (s < 0 ? -v : 0) : (s * v) / 2,
    off = dirOf(node, [0, 1, 2].map(j => (j === i ? 1 : 0)) as V3).multiplyScalar(mv);
  return {
    params: { ...node.params, [k]: tidy(size) },
    pos: tidy3([node.pos[0] + off.x, node.pos[1] + off.y, node.pos[2] + off.z]),
  };
}
/** Starts a live change (round, bevel, push, hollow) on the picked faces or edges. False if nothing suitable is picked. */

export function beginOp(kind: Op['kind'], v?: number): boolean {
  if (docStore.op) docStore.endOp(true);
  const sub = docStore.sub,
    node = sub && docStore.node(sub.id),
    built = node && docStore.built.get(node.id);
  if (!sub || !node || !built) return false;
  const need = kind === 'round' || kind === 'bevel' ? 'edge' : 'face';
  if (sub.kind !== need) {
    toast(
      need === 'edge'
        ? 'Click an edge of a selected part first. Shift-click adds more.'
        : 'Click a flat face of a selected part first.',
    );
    return false;
  }
  if (need === 'face' && kind === 'push' && sub.ids.some(i => built.faces[i].kind !== 'flat')) {
    toast('Only flat faces can be pushed or pulled.');
    return false;
  }
  const a = arrow(node, built, sub)!;
  pointer.op0 = node;
  docStore.op = { id: node.id, kind, v: 0, stepIdx: node.steps.length, at: toV3(a.at), dir: toV3(a.dir) };
  setOp(v ?? (kind === 'push' ? 5 : 2));
  docStore.sub = null;
  viewport.hover = null;
  viewport.highlight();
  return true;
}
/** Updates the live change's value as the person drags or types. */

export function setOp(v: number, kind?: Op['kind']) {
  const o = docStore.op;
  if (!o || !pointer.op0) return;
  if (kind) o.kind = kind;
  o.v = tidy(v);
  o.bad = null;
  const node = pointer.op0;
  if (o.kind === 'height') {
    docStore.live(
      docStore.patch(o.id, { params: { ...node.params, h: o.v || 0.01 }, hole: o.target ? o.v < 0 : node.hole }),
    );
    return;
  }
  const built = docStore.built.get(node.id)!;
  if (docStore.sub) pointer.opSub = { ...docStore.sub };
  const src =
    pointer.opRefs ??
    (pointer.opRefs = (pointer.opSub!.kind === 'edge' ? built.edges : built.faces)
      .filter((_, i) => pointer.opSub!.ids.includes(i))
      .map(x => x.ref));
  const own = o.kind === 'push' && src.length === 1 && asSize(node, src[0].d, o.v);
  if (own) {
    docStore.live(docStore.patch(o.id, { steps: node.steps, ...own }));
    return;
  }
  const st = { type: o.kind, refs: src, v: Math.abs(o.v) < 1e-4 ? 0 : o.kind === 'push' ? o.v : Math.abs(o.v) } as Step;
  docStore.live(
    docStore.patch(o.id, { params: node.params, pos: node.pos, steps: o.v ? [...node.steps, st] : node.steps }),
  );
}
/** Starts a live height change on a part, optionally to match another part (target). */
export function heightOp(id: string, target?: string) {
  const node = docStore.node(id)!;
  pointer.op0 = node;
  pointer.opRefs = null;
  const up = dirOf(node, [0, 0, 1]);
  docStore.op = { id, kind: 'height', v: +node.params.h, stepIdx: -1, target, at: node.pos, dir: toV3(up) };
  docStore.sel = [id];
  docStore.sub = null;
  docStore.ping();
}
/** Where the push/pull/round arrow sits and which way it points. */
export function arrow(node: Node, built: Built, sub: Sub): { at: THREE.Vector3; dir: THREE.Vector3 } | null {
  const m = matrixOf(node);
  if (sub.kind === 'face') {
    const f = built.faces[sub.ids[0]];
    if (!f) return null;
    return { at: vec(f.c).applyMatrix4(m), dir: dirOf(node, f.n) };
  }
  const e = built.edges[sub.ids[0]];
  if (!e) return null;
  const at = vec(e.m).applyMatrix4(m),
    mid = new THREE.Vector3(
      (built.min[0] + built.max[0]) / 2,
      (built.min[1] + built.max[1]) / 2,
      (built.min[2] + built.max[2]) / 2,
    ).applyMatrix4(m),
    t = dirOf(node, e.ref.d),
    d = at.clone().sub(mid);
  d.addScaledVector(t, -d.dot(t));
  if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
  return { at, dir: d.normalize() };
}
