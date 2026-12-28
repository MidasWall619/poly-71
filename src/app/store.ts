// App state: one immutable document, undo history, selection, and the link to the geometry worker.
import * as THREE from 'three';
import type { Doc, Node, Step, V3, Quat, Built } from '../shared/types';
import { SHAPES, evenOnly, scaleAllOf } from '../kernel/shapes';
import { numberFeatures } from '../shared/history';
import { MOTION, settleJoints } from '../shared/joints';
import { penetrates } from '../shared/collide';
import { norm, samePose } from '../shared/pose';
import { linkLofts } from './loftlink';

/** A short random id for nodes and other objects. Unique enough within one design. */
export const uid = () => Math.random().toString(36).slice(2, 10);
/** A new, empty design in millimetres with a 1 mm snap and a 200 mm mat. */
export const emptyDoc = (name = 'Untitled'): Doc => ({ v: 1, name, nodes: [], units: 'mm', snap: 1, mat: 200 });
/** Faces or edges picked inside one part (for rounding, pushing and measuring). Ids are the kernel's face or edge numbers. */
export interface Sub {
  id: string;
  kind: 'face' | 'edge';
  ids: number[];
}
/** A change in progress: shown live, committed on Enter or release, dropped on Esc. */
export interface Op {
  id: string;
  kind: 'round' | 'bevel' | 'push' | 'hollow' | 'height';
  v: number;
  stepIdx: number;
  target?: string;
  at: V3;
  dir: V3;
  bad?: string | null;
}

type Fn = () => void;
class Store {
  doc: Doc = emptyDoc();
  private base: Doc = this.doc;
  private past: Doc[] = [];
  private future: Doc[] = [];
  sel: string[] = [];
  sub: Sub | null = null;
  op: Op | null = null;
  built = new Map<string, Built>();
  tool: 'select' | 'measure' | 'sketch' | 'ruler' | 'joint' = 'select';
  ruler: V3 | null = null;
  ready = false;
  busy = false;
  lastDup: { from: Node[]; to: string[] } | null = null;
  private subs = new Set<Fn>();
  private queued = false;
  on(f: Fn) {
    this.subs.add(f);
  }
  ping() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.subs.forEach(f => f());
    });
  }

  /** Change the document without recording it yet (dragging, previews). */
  live(doc: Doc) {
    this.doc = linkLofts(this.keepApart(this.doc, settleJoints(this.doc, doc)), this.built);
    this.sync();
    this.ping();
  }
  commit() {
    // joints whose parts are gone go too (unless rolled back in the history, where the parts come back)
    if (!this.doc.rolled && this.doc.joints?.some(j => !this.node(j.a) || !this.node(j.b)))
      this.doc = { ...this.doc, joints: this.doc.joints.filter(j => this.node(j.a) && this.node(j.b)) };
    const numbered = numberFeatures(this.doc);
    if (numbered !== this.doc) {
      this.doc = numbered;
      this.sync();
    }
    if (this.doc === this.base) return;
    this.past.push(this.base);
    if (this.past.length > 300) this.past.shift();
    this.base = this.doc;
    this.future = [];
    this.saved();
    this.ping();
  }
  /**
   * With a contact set on, parts in it stop where they meet instead of passing into each other: if a change would
   * push them together, it is only made as far as they go before touching (found by halving the step ten times).
   * Parts that already overlap are let go, so nothing gets stuck.
   */
  private keepApart(prev: Doc, next: Doc): Doc {
    const c = next.contact;
    if (!c?.on || c.parts.length < 2 || prev === next) return next;
    const ids = c.parts.filter(id => next.nodes.some(n => n.id === id)),
      byPrev = new Map(prev.nodes.map(n => [n.id, n])),
      changed = (n: Node) => {
        const w = byPrev.get(n.id);
        return !!w && !samePose(w, n);
      };
    if (!next.nodes.some(n => ids.includes(n.id) && changed(n))) return next;
    if (!this.clash(next, ids) || this.clash(prev, ids)) return next;
    const prevJ = new Map((prev.joints ?? []).map(j => [j.id, j])),
      mix = (t: number): Doc => {
        const nodes = next.nodes.map(n => {
          const w = byPrev.get(n.id);
          if (!w || !changed(n)) return n;
          let q2 = n.q;
          if (w.q[0] * q2[0] + w.q[1] * q2[1] + w.q[2] * q2[2] + w.q[3] * q2[3] < 0) q2 = q2.map(x => -x) as Quat;
          const q = norm(w.q.map((x, i) => x + (q2[i] - x) * t) as Quat),
            pos = w.pos.map((x, i) => x + (n.pos[i] - x) * t) as V3;
          return { ...n, pos, q };
        });
        const joints = next.joints?.map(j => {
          const w = prevJ.get(j.id);
          if (!w || w.type !== j.type) return j;
          return {
            ...j,
            v: j.v.map((x, i) => {
              const a = w.v[i] ?? 0,
                turn = MOTION[j.type].dof[i]?.turn,
                d = turn ? ((((x - a + 180) % 360) + 360) % 360) - 180 : x - a;
              return a + d * t;
            }),
          };
        });
        return settleJoints(prev, { ...next, nodes, ...(joints ? { joints } : {}) });
      };
    let lo = 0,
      hi = 1,
      best = prev;
    for (let k = 0; k < 10; k++) {
      const t = (lo + hi) / 2,
        cand = mix(t);
      if (this.clash(cand, ids)) hi = t;
      else {
        lo = t;
        best = cand;
      }
    }
    return best;
  }
  /** Whether any two of these parts pass into each other in this design (from their meshes). */
  private clash(doc: Doc, ids: string[]): boolean {
    const list = ids
      .map(id => ({ n: doc.nodes.find(x => x.id === id), b: this.built.get(id) }))
      .filter(x => x.n && x.b?.idx.length) as { n: Node; b: Built }[];
    for (let i = 0; i < list.length; i++)
      for (let k = i + 1; k < list.length; k++) if (penetrates(list[i].b, list[i].n, list[k].b, list[k].n)) return true;
    return false;
  }
  revert() {
    if (this.doc !== this.base) this.live(this.base);
  }
  set(doc: Doc) {
    this.live(doc);
    this.commit();
  }
  /** Fold a derived change into the last step, so it doesn't make an undo step of its own. */
  amend(doc: Doc) {
    doc = numberFeatures(doc);
    if (this.doc === this.base) {
      this.doc = this.base = doc;
      this.sync();
      this.saved();
      this.ping();
    } else this.live(doc);
  }
  get dirty() {
    return this.doc !== this.base;
  }
  /** The design as last committed (what undo goes back from), without anything shown live on top of it. */
  get committed() {
    return this.base;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo() {
    this.step(this.past, this.future);
  }
  redo() {
    this.step(this.future, this.past);
  }
  private step(from: Doc[], to: Doc[]) {
    this.op = null;
    this.revert();
    const doc = from.pop();
    if (!doc) return;
    to.push(this.base);
    const before = new Set(this.base.nodes.map(node => node.id)),
      had = this.sel.length;
    this.base = doc;
    this.sub = null;
    this.lastDup = null;
    this.live(doc);
    this.sel = this.sel.filter(i => doc.nodes.some(node => node.id === i));
    if (had && !this.sel.length)
      this.sel = doc.nodes
        .filter(node => !before.has(node.id))
        .map(node => node.id)
        .slice(0, 8);
    this.saved();
  } // pick up whatever just came back
  load(doc: Doc) {
    this.past = [];
    this.future = [];
    this.sel = [];
    this.sub = null;
    this.op = null;
    this.lastDup = null;
    this.doc = this.base = numberFeatures(settleJoints(null, doc));
    this.sync();
    this.saved();
    this.ping();
  }
  saved: Fn = () => {};

  node(id: string) {
    return this.doc.nodes.find(node => node.id === id);
  }
  get picked() {
    return this.sel.map(i => this.node(i)).filter(Boolean) as Node[];
  }
  patch(id: string, p: Partial<Node>): Doc {
    return { ...this.doc, nodes: this.doc.nodes.map(node => (node.id === id ? { ...node, ...p } : node)) };
  }
  patchAll(f: (node: Node) => Partial<Node> | null, ids = this.sel): Doc {
    return {
      ...this.doc,
      nodes: this.doc.nodes.map(node => {
        if (!ids.includes(node.id)) return node;
        const p = f(node);
        return p ? { ...node, ...p } : node;
      }),
    };
  }
  select(ids: string[]) {
    if (this.op) this.endOp(true);
    this.sel = ids;
    this.sub = null;
    this.ping();
  }
  endOp: (keep: boolean) => void = () => {};
  revive: () => Promise<void> = async () => {};

  // ---------- geometry worker ----------
  private w!: Worker;
  private calls = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private n = 0;
  private sent = new Map<string, Node>();
  private inflight = false;
  /** Node versions already looked up in the saved-mesh cache, so each is asked about once. */
  private askedCache = new WeakSet<Node>();
  progress: (p: number) => void = () => {};
  died: (m: string) => void = () => {};
  start() {
    this.w = new Worker(new URL('../kernel/worker.ts', import.meta.url), { type: 'module' });
    this.w.onerror = e => this.died(e.message || 'The geometry engine stopped.');
    this.w.onmessage = ({ data: d }) => {
      if (d.progress !== undefined) return this.progress(d.progress);
      if (d.ready) {
        this.ready = true;
        this.ping();
        return;
      }
      if (d.dead) return this.died(d.dead);
      const c = this.calls.get(d.id);
      this.calls.delete(d.id);
      if (d.crash) {
        this.w.terminate();
        const lost = [...this.calls.values()];
        this.calls.clear();
        this.start();
        void this.revive();
        lost.forEach(x => x.no(new Error(d.err)));
      }
      if (d.err) c?.no(new Error(d.err));
      else c?.ok(d.r);
    };
  }
  call<R = any>(job: string, args: any = {}): Promise<R> {
    const id = ++this.n;
    return new Promise((ok, no) => {
      this.calls.set(id, { ok, no });
      this.w.postMessage({ id, job, args });
    });
  }
  /** Rebuild only what changed, and only the newest version of it, so dragging stays live. */
  private async sync() {
    const ids = new Set(this.doc.nodes.map(node => node.id));
    for (const k of [...this.built.keys()])
      if (!ids.has(k)) {
        this.built.delete(k);
        this.sent.delete(k);
      }
    if (this.inflight || !this.w) return;
    const todo = this.doc.nodes.filter(node => {
        const o = this.sent.get(node.id);
        return !o || o.params !== node.params || o.steps !== node.steps || o.children !== node.children;
      }),
      n = todo[0]; // one at a time, so parts pop in as they're ready
    if (!n) {
      if (this.busy) {
        this.busy = false;
        this.ping();
      }
      this.idle.splice(0).forEach(f => f());
      return;
    }
    this.inflight = this.busy = true;
    const untried = todo.filter(node => !this.askedCache.has(node));
    if (untried.length > 1) {
      untried.forEach(node => this.askedCache.add(node));
      // Several parts waiting (opening a design, undoing a big change): take every saved mesh in one reply and draw
      // once, instead of one reply and one redraw per part.
      try {
        const kept = await this.call<Built[]>('cached', { nodes: untried });
        for (const built of kept) {
          const node = untried.find(node => node.id === built.id);
          if (node && this.node(built.id)) {
            this.sent.set(built.id, node);
            this.built.set(built.id, built);
          }
        }
        if (kept.length) {
          this.inflight = false;
          this.ping();
          this.sync();
          return;
        }
      } catch (e) {
        console.warn(e); // fall back to building one at a time
      }
    }
    this.sent.set(n.id, n);
    const b = this.built.get(n.id);
    try {
      const r = (await this.call<any[]>('build', { nodes: [n], have: b ? { [n.id]: b.key } : {} }))[0];
      if (!r.same && this.node(n.id)) this.built.set(n.id, r);
    } catch (e: any) {
      console.warn(e);
      if (this.node(n.id))
        this.built.set(n.id, {
          id: n.id,
          key: 'x' + this.n,
          pos: new Float32Array(),
          nor: new Float32Array(),
          idx: new Uint32Array(),
          lines: new Float32Array(),
          faces: [],
          edges: [],
          min: [-5, -5, 0],
          max: [5, 5, 10],
          volume: 0,
          area: 0,
          errors: [],
          fatal: e?.message || 'This part could not be built.',
        });
    }
    this.inflight = false;
    this.ping();
    this.sync();
  }
  private idle: Fn[] = [];
  settled() {
    return new Promise<void>(r => {
      this.idle.push(r);
      this.sync();
    });
  }
}
/** The one 3D design store for the whole app. The Circuit section has its own (circuitStore in cstore.ts). */
export const docStore = new Store();

// ---------- geometry helpers ----------
export const matrixOf = (n: { pos: V3; q: Quat }) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...n.pos), new THREE.Quaternion(...n.q), new THREE.Vector3(1, 1, 1));
/** three.js vector to the document's plain [x, y, z]. */
export const toV3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
const bbCache = new WeakMap<Node, { b: Built; box: THREE.Box3 }>();
/** World-aligned bounds of a node, from its real surface (so rotated parts measure true). */
export function bounds(node: Node): THREE.Box3 {
  const built = docStore.built.get(node.id);
  if (!built) return new THREE.Box3(new THREE.Vector3(...node.pos), new THREE.Vector3(...node.pos));
  const c = bbCache.get(node);
  if (c && c.b === built) return c.box;
  const box = new THREE.Box3(),
    m = matrixOf(node);
  const square = m.elements.slice(0, 11).every(e => Math.min(Math.abs(e), Math.abs(Math.abs(e) - 1)) < 1e-7); // quarter turns keep the exact box
  if (square || !built.pos.length)
    box.set(new THREE.Vector3(...built.min), new THREE.Vector3(...built.max)).applyMatrix4(m);
  else {
    const p = new THREE.Vector3();
    for (let i = 0; i < built.pos.length; i += 3) box.expandByPoint(p.fromArray(built.pos, i).applyMatrix4(m));
  }
  bbCache.set(node, { b: built, box });
  return box;
}
/** World-aligned bounds around several nodes. */
export const boundsAll = (l: Node[]) => l.reduce((b, node) => b.union(bounds(node)), new THREE.Box3());
/** Rounds away floating-point dust (to a millionth) and turns -0 into 0, so saved numbers stay readable. */
export const tidy = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};
/** tidy() on each coordinate. */
export const tidy3 = (v: V3): V3 => [tidy(v[0]), tidy(v[1]), tidy(v[2])];
/** Rounds a length to the design's snap step (millimetres). A step of 0 means no snapping. */
export const snap = (v: number, s = docStore.doc.snap) => (s > 0 ? tidy(Math.round(v / s) * s) : tidy(v));

/** A new node of a shelf shape (see SHAPES in kernel/shapes.ts) at the origin, with its starting sizes unless params override them. */
export function make(type: string, params: Record<string, any> = {}, x: Partial<Node> = {}): Node {
  const d = SHAPES[type];
  return {
    id: uid(),
    type,
    name: d.label,
    params: { ...d.params, ...params },
    pos: [0, 0, 0],
    q: [0, 0, 0, 1],
    color: d.color,
    hole: !!d.hole,
    steps: [],
    ...x,
  };
}
/** Everything stuck to these parts. */
export const tied = (ids: string[]) => {
  const t = new Set(ids.map(i => docStore.node(i)?.tie).filter(Boolean));
  return t.size
    ? [
        ...new Set([
          ...ids,
          ...docStore.doc.nodes.filter(node => node.tie && t.has(node.tie) && !node.hidden).map(node => node.id),
        ]),
      ]
    : ids;
};
/** Copies that belong together stay together, without sticking to the originals. */
export function cloneAll(l: Node[]): Node[] {
  const m = new Map<string, string>();
  return l.map(node => {
    const k = clone(node);
    if (node.tie) {
      if (!m.has(node.tie)) m.set(node.tie, uid());
      k.tie = m.get(node.tie);
    }
    return k;
  });
}
/** A copy of a node, and of any children, with new ids. */
export const clone = (node: Node): Node => ({ ...node, id: uid(), children: node.children?.map(clone) });

export const LENGTHS = [
  'w',
  'd',
  'h',
  'top',
  'wall',
  'tube',
  'wire',
  'bore',
  'module',
  'size',
  'm',
  'pitch',
  'flats',
  't',
  'hook',
  'shaft',
  'flat',
  'flare',
];
/** Scale any node evenly by rewriting its own numbers, so it stays fully editable. */
export function scaleNode(node: Node, k: number): Node {
  const p = { ...node.params };
  if (evenOnly(node.type)) p.scaleAll = tidy(scaleAllOf(node) * k); // its own numbers are kept: they're its real, unscaled sizes
  else {
    for (const f of LENGTHS) if (typeof p[f] === 'number') p[f] = tidy(p[f] * k);
    if (p.scale !== undefined) p.scale = tidy(p.scale * k);
  }
  const s2 = (a: any) => a && [a[0] * k, a[1] * k];
  if (p.entities) {
    p.entities = p.entities.map((e: any) =>
      e.t === 'circle'
        ? { ...e, c: s2(e.c), r: e.r * k }
        : e.t === 'spline'
          ? { ...e, p: e.p.map(s2) }
          : e.t === 'ellipse'
            ? { ...e, c: s2(e.c), rx: e.rx * k, ry: e.ry * k }
            : { ...e, a: s2(e.a), b: s2(e.b), ...(e.m ? { m: s2(e.m) } : {}) },
    );
    p.toggles = p.toggles?.map(s2);
    if (p.axis) p.axis = { a: s2(p.axis.a), b: s2(p.axis.b) };
    // sizes kept as sketch rules scale with the drawing (angles don't change)
    if (p.constraints)
      p.constraints = p.constraints.map((c: any) =>
        typeof c.v === 'number' && c.t !== 'angle' ? { ...c, v: c.v * k } : c,
      );
  }
  const steps = node.steps.map((s: any): Step => {
    const o = { ...s };
    for (const f of ['v', 'dx', 'dy', 'dz']) if (o[f] !== undefined) o[f] = tidy(o[f] * k);
    if (s.type === 'ring') o.r = tidy(o.r * k);
    if (o.refs) o.refs = o.refs.map((r: any) => ({ ...r, p: r.p.map((v: number) => v * k) }));
    return o;
  });
  return { ...node, params: p, steps, ...(node.fur ? { fur: { ...node.fur, len: tidy(node.fur.len * k) } } : {}) };
}

/**
 * Puts the chosen nodes into one group node, placed at their combined base. 'intersect' keeps only where they overlap.
 * Returns the group's id, or null if fewer than two were chosen.
 */
export function group(ids: string[], op: 'union' | 'intersect' = 'union'): string | null {
  const l = docStore.doc.nodes.filter(node => ids.includes(node.id));
  if (l.length < 2) return null;
  const solids = l.filter(node => !node.hole),
    b = boundsAll(solids.length ? solids : l),
    c = b.getCenter(new THREE.Vector3()),
    o: V3 = tidy3([c.x, c.y, b.min.z]),
    lead = l.find(node => !node.hole) ?? l[0];
  const g = make(
    'group',
    { op },
    {
      name: op === 'intersect' ? 'Overlap' : 'Group',
      color: lead.color,
      ...(lead.fur ? { fur: lead.fur } : {}),
      hole: l.every(node => node.hole),
      pos: o,
      children: l.map(node => ({ ...node, pos: tidy3([node.pos[0] - o[0], node.pos[1] - o[1], node.pos[2] - o[2]]) })),
    },
  );
  const at = docStore.doc.nodes.findIndex(node => node.id === lead.id),
    rest = docStore.doc.nodes.filter(node => !ids.includes(node.id) || node.id === lead.id);
  void at;
  docStore.live({ ...docStore.doc, nodes: rest.map(node => (node.id === lead.id ? g : node)) });
  return g.id;
}
/**
 * A loft or sweep made from sketches. For a loft, ids are its profiles in order (and at most one sketch kept as
 * lines, its centre line); for a sweep, the profile, the path and optionally a guide rail, in that order.
 * The sketches go inside it, keeping their places, so they can still be edited. Returns the new part's id.
 */
export function combine(type: 'loft' | 'sweep', ids: string[], params: Record<string, any> = {}): string | null {
  const l = ids.map(id => docStore.node(id)).filter(Boolean) as Node[];
  if (!l.length) return null;
  const lead = l.find(n => n.params.op !== 'lines') ?? l[0],
    o = lead.pos;
  const n = make(type, params, {
    name: type === 'loft' ? 'Loft' : 'Sweep',
    color: lead.color,
    pos: o,
    children: l.map(node => ({
      ...node,
      hidden: false,
      pos: tidy3([node.pos[0] - o[0], node.pos[1] - o[1], node.pos[2] - o[2]]),
    })),
  });
  docStore.live({
    ...docStore.doc,
    nodes: docStore.doc.nodes
      .filter(node => !ids.includes(node.id) || node.id === lead.id)
      .map(node => (node.id === lead.id ? n : node)),
  });
  return n.id;
}
/** Breaks groups back into their parts, in the same place in the world. Returns the ids of the freed parts. */
export function ungroup(ids: string[]): string[] {
  const out: string[] = [];
  let nodes: Node[] = [];
  for (const node of docStore.doc.nodes) {
    if (!ids.includes(node.id) || !node.children) {
      nodes.push(node);
      continue;
    }
    const m = matrixOf(node),
      k = +node.params.scale || 1;
    for (const c of node.children!) {
      const p = new THREE.Vector3(...c.pos).multiplyScalar(k).applyMatrix4(m),
        q = new THREE.Quaternion(...node.q).multiply(new THREE.Quaternion(...c.q));
      const x = { ...(k === 1 ? c : scaleNode(c, k)), id: uid(), pos: tidy3(toV3(p)), q: [q.x, q.y, q.z, q.w] as Quat };
      nodes.push(x);
      out.push(x.id);
    }
  }
  docStore.live({ ...docStore.doc, nodes });
  return out;
}
/** Merge a new piece into the part it was drawn on (solid adds, hole cuts). */
export function attach(piece: string, target: string): string | null {
  const node = docStore.node(target),
    p = docStore.node(piece);
  if (!node || !p) return null;
  if (node.type === 'group' && !node.steps.length && node.params.op === 'union' && +node.params.scale === 1) {
    const inv = matrixOf(node).invert(),
      q = new THREE.Quaternion(...node.q).invert().multiply(new THREE.Quaternion(...p.q));
    const kid: Node = {
      ...p,
      pos: tidy3(toV3(new THREE.Vector3(...p.pos).applyMatrix4(inv))),
      q: [q.x, q.y, q.z, q.w],
    };
    docStore.live({
      ...docStore.doc,
      nodes: docStore.doc.nodes
        .filter(node => node.id !== piece)
        .map(node => (node.id === target ? { ...node, children: [...node.children!, kid] } : node)),
    });
    return target;
  }
  const id = group([target, piece]);
  if (id) docStore.live(docStore.patch(id, { name: node.name, color: node.color, fur: node.fur, tie: node.tie }));
  return id;
}
/** Turn a node about its own middle. */
export function turn(node: Node, axis: V3, deg: number, local = true): Partial<Node> {
  const built = docStore.built.get(node.id),
    mid = built
      ? new THREE.Vector3(
          (built.min[0] + built.max[0]) / 2,
          (built.min[1] + built.max[1]) / 2,
          (built.min[2] + built.max[2]) / 2,
        )
      : new THREE.Vector3();
  const q0 = new THREE.Quaternion(...node.q),
    r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis), (deg * Math.PI) / 180),
    q = local ? q0.clone().multiply(r) : r.multiply(q0);
  q.normalize();
  const c = mid
      .clone()
      .applyQuaternion(q0)
      .add(new THREE.Vector3(...node.pos)),
    p = c.sub(mid.applyQuaternion(q));
  return { q: [q.x, q.y, q.z, q.w], pos: tidy3(toV3(p)) };
}
/**
 * After a turn, a part that was resting on the plate rests on it again, so turning never sinks it or leaves it
 * floating. One that was lifted or sunk on purpose (more than 0.01 mm off the plate) stays where it was put.
 */
export function onPlate(before: Node, after: Node): Node {
  if (Math.abs(bounds(before).min.z) > 0.01) return after;
  const dz = bounds(after).min.z;
  return Math.abs(dz) < 1e-9 ? after : { ...after, pos: tidy3([after.pos[0], after.pos[1], after.pos[2] - dz]) };
}
/** A rotation as angles in degrees (Z, then Y, then X), for showing and typing. */
export const euler = (q: Quat): V3 => {
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...q), 'ZYX'),
    d = 180 / Math.PI;
  return [tidy(+(e.x * d).toFixed(3)), tidy(+(e.y * d).toFixed(3)), tidy(+(e.z * d).toFixed(3))];
};
/** The opposite of euler(): degrees to a rotation. */
export const fromEuler = (e: V3): THREE.Quaternion =>
  new THREE.Quaternion().setFromEuler(
    new THREE.Euler((e[0] * Math.PI) / 180, (e[1] * Math.PI) / 180, (e[2] * Math.PI) / 180, 'ZYX'),
  );
/** Millimetres per display unit: 25.4 when the design is in inches, otherwise 1. */
/** Millimetres in one of each unit a design can be measured in. */
export const UNIT_MM = { mm: 1, cm: 10, in: 25.4 } as const;
/** The words for each unit, for menus and drawings. */
export const UNIT_WORD = { mm: 'millimetres', cm: 'centimetres', in: 'inches' } as const;
/** Millimetres in the design's unit. */
export const unitFactor = () => UNIT_MM[docStore.doc.units] ?? 1;
/** Millimetres to the number a person reads. */
export const fmt = (mm: number, dp = docStore.doc.units === 'mm' ? 2 : 3) =>
  String(+(mm / unitFactor()).toFixed(dp) || 0);
/** A length with its unit's name after it, as everything on screen shows lengths: "40 mm". */
export const fmtU = (mm: number, dp?: number) => `${fmt(mm, dp)} ${docStore.doc.units}`;
