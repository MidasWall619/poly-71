// The design history (timeline). Every part, group and change to a part gets a number (seq) in the order it was
// made, so the design can be shown as a list of features, rolled back to any point, edited there, and rolled forward
// again, with every later change replayed on top. Features can also be switched off (suppressed) and moved.
//
// How rolling back works: the document keeps its full node list in `rolled.full`, and `nodes` becomes the design as
// it was at feature `from`: later parts are left out, later changes are dropped from parts, and groups made later are
// taken apart into their pieces again. Everything else in the app only ever sees `nodes`, so it all just works on the
// rolled-back design. Rolling forward merges whatever was changed back into the full list (see rollForward).
import type { Doc, Node, Step } from './types';
import { IDENTITY, compose, relative, type Pose } from './pose';
import { MOTION, type Joint } from './joints';

const ID = IDENTITY;
const seqOf = (x: { seq?: number }) => x.seq ?? 0;

/** Every node, at any depth. */
function* everyNode(nodes: Node[]): Generator<Node> {
  for (const n of nodes) {
    yield n;
    if (n.children) yield* everyNode(n.children);
  }
}
/** The highest feature number used anywhere in these nodes (and joints). */
function highest(nodes: Node[], joints: Joint[] = []): number {
  let m = 0;
  for (const j of joints) m = Math.max(m, seqOf(j));
  for (const n of everyNode(nodes)) {
    m = Math.max(m, seqOf(n));
    for (const s of n.steps) m = Math.max(m, seqOf(s));
  }
  return m;
}

/**
 * Gives a feature number to every part, group and change that hasn't one yet, in the order they appear (a part
 * before its changes, the pieces of a group before the group). While rolled back, new features go in at the marker,
 * between it and the next later feature. Returns the same document if nothing needed a number.
 */
export function numberFeatures(doc: Doc): Doc {
  let next = doc.next ?? 0,
    at = doc.rolled?.at ?? 0;
  const later = doc.rolled ? nextAfter(doc.rolled.full, doc.rolled.at, doc.rolled.joints) : Infinity;
  let changed = false;
  const take = () => {
    changed = true;
    if (doc.rolled) {
      at = Number.isFinite(later) ? (at + later) / 2 : at + 1;
      return at;
    }
    return ++next;
  };
  if (!doc.rolled) next = Math.max(next, highest(doc.nodes, doc.joints));
  const walk = (nodes: Node[]): Node[] => {
    let same = true;
    const out = nodes.map(n => {
      let m = n;
      if (n.children) {
        const kids = walk(n.children);
        if (kids !== n.children) m = { ...m, children: kids };
      }
      if (m.seq === undefined) m = { ...m, seq: take() };
      if (m.steps.some(s => s.seq === undefined))
        m = { ...m, steps: m.steps.map(s => (s.seq === undefined ? { ...s, seq: take() } : s)) };
      if (m !== n) same = false;
      return m;
    });
    return same ? nodes : out;
  };
  const nodes = walk(doc.nodes);
  const joints = doc.joints?.some(j => j.seq === undefined)
    ? doc.joints.map(j => (j.seq === undefined ? { ...j, seq: take() } : j))
    : doc.joints;
  if (!changed) return doc;
  const out = { ...doc, nodes, ...(joints ? { joints } : {}) };
  return doc.rolled ? { ...out, rolled: { ...doc.rolled, at } } : { ...out, next };
}
/** The first feature number after `k` in these nodes (and joints). */
function nextAfter(nodes: Node[], k: number, joints: Joint[] = []): number {
  let m = Infinity;
  for (const j of joints) if (seqOf(j) > k) m = Math.min(m, seqOf(j));
  for (const n of everyNode(nodes)) {
    if (seqOf(n) > k) m = Math.min(m, seqOf(n));
    for (const s of n.steps) if (seqOf(s) > k) m = Math.min(m, seqOf(s));
  }
  return m;
}

/** The design as it was at feature k: later parts left out, later changes dropped, later groups taken apart. */
export function cutAt(nodes: Node[], k: number, frame: Pose | null = null): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    if (seqOf(n) > k) {
      // a group made later: its pieces come back as they were, in the group's place
      if (n.children) out.push(...cutAt(n.children, k, compose(frame ?? ID, n)));
      continue;
    }
    let m: Node = { ...n, steps: n.steps.filter(s => seqOf(s) <= k) };
    if (n.children) m.children = cutAt(n.children, k, null);
    if (frame) m = { ...m, ...compose(frame, n) };
    out.push(m);
  }
  return out;
}

/** Rolls the design back to just after feature k. Rolling back while already rolled back rolls forward first. */
export function rollBack(doc: Doc, k: number): Doc {
  const full = doc.rolled ? rollForward(doc) : doc;
  if (k >= highest(full.nodes, full.joints)) return full;
  return {
    ...full,
    nodes: cutAt(full.nodes, k),
    ...(full.joints ? { joints: full.joints.filter(j => seqOf(j) <= k) } : {}),
    rolled: { full: full.nodes, from: k, at: k, ...(full.joints ? { joints: full.joints } : {}) },
  };
}

/**
 * Rolls forward: everything changed while rolled back is kept, and every later feature is put back on top.
 * - A part that existed at the marker takes its new sizes, place and changes, then gets its later changes back.
 * - A part deleted while rolled back stays deleted, along with its later changes.
 * - A group made later is put back together from its pieces as they are now.
 * - Parts made while rolled back are kept.
 */
export function rollForward(doc: Doc): Doc {
  const r = doc.rolled;
  if (!r) return doc;
  const from = r.from,
    cur = new Map<string, { node: Node; parent: string | null }>();
  const index = (nodes: Node[], parent: string | null) => {
    for (const n of nodes) {
      cur.set(n.id, { node: n, parent });
      if (n.children) index(n.children, n.id);
    }
  };
  index(doc.nodes, null);
  const used = new Set<string>();
  /**
   * N from the full list. `frame` is where N's container sits inside the nearest container that existed at the
   * marker (`home`, null for the top level): that is the frame the current design keeps N's pieces in.
   */
  const rebuild = (N: Node, frame: Pose, home: string | null): Node | null => {
    if (seqOf(N) <= from) {
      const c = cur.get(N.id);
      if (!c || c.parent !== home) return null; // deleted, or moved into something new: kept where it is now
      used.add(N.id);
      const C = c.node,
        pose = relative(frame, C);
      let kids: Node[] | undefined;
      if (N.children || C.children) {
        const fromFull = (N.children ?? []).map(K => rebuild(K, ID, N.id)).filter(Boolean) as Node[],
          added = (C.children ?? []).filter(K => !used.has(K.id));
        added.forEach(K => used.add(K.id));
        kids = [...fromFull, ...added];
      }
      return { ...C, ...pose, ...(kids ? { children: kids } : {}) };
    }
    if (!N.children) return N;
    const kids = N.children.map(K => rebuild(K, compose(frame, N), home)).filter(Boolean) as Node[];
    return kids.length ? { ...N, children: kids } : null;
  };
  let nodes = r.full.map(N => rebuild(N, ID, null)).filter(Boolean) as Node[];
  nodes = [...nodes, ...doc.nodes.filter(n => !used.has(n.id))];
  // put back every later change, on whichever part it belongs to now
  const laterSteps = new Map<string, Step[]>();
  for (const n of everyNode(r.full)) {
    const l = n.steps.filter(s => seqOf(s) > from);
    if (l.length) laterSteps.set(n.id, l);
  }
  const withSteps = (list: Node[]): Node[] =>
    list.map(n => {
      const l = laterSteps.get(n.id);
      let m = n;
      if (l) {
        const have = new Set(n.steps.map(seqOf)),
          steps = [...n.steps, ...l.filter(s => !have.has(seqOf(s)))].sort((a, b) => seqOf(a) - seqOf(b));
        m = { ...m, steps };
      }
      if (m.children) m = { ...m, children: withSteps(m.children) };
      return m;
    });
  nodes = withSteps(nodes);
  // joints: those there at the marker as they are now (deleted ones stay deleted), new ones, then the later ones back
  const kept = doc.joints ?? [],
    later = (r.joints ?? []).filter(j => seqOf(j) > from && !kept.some(k => k.id === j.id)),
    joints = [...kept, ...later].sort((a, b) => seqOf(a) - seqOf(b));
  const { rolled: _, ...rest } = doc;
  return {
    ...rest,
    nodes,
    ...(joints.length || doc.joints ? { joints } : {}),
    next: Math.max(doc.next ?? 0, Math.floor(highest(nodes, joints)) + 1),
  };
}

/** One entry in the timeline. */
export interface Feature {
  seq: number;
  /** The part it belongs to (or is). */
  id: string;
  /** Which change, for a change to a part: its index in the part's changes. */
  step?: number;
  kind: 'part' | 'group' | 'change' | 'joint';
  name: string;
  /** Switched off (suppressed). */
  off: boolean;
  /** Later than the marker (shown greyed while rolled back). */
  later: boolean;
}
const STEP_NAMES: Record<string, string> = {
  round: 'Round',
  bevel: 'Bevel',
  push: 'Push/pull',
  hollow: 'Hollow',
  flip: 'Mirror',
  slice: 'Slice',
  thin: 'Thin wall',
  grid: 'Grid copies',
  ring: 'Ring copies',
};
const GROUP_NAMES: Record<string, string> = { intersect: 'Overlap', bundle: 'Bundle' };
/** Parts made from sketches: their children are the sketches, not separate solids. */
const MADE_FROM: Record<string, string> = { loft: 'Loft', sweep: 'Sweep' };

/** The whole timeline, in order, including features later than the marker when rolled back. */
export function features(doc: Doc, fmt: (mm: number) => string = mm => String(+mm.toFixed(2))): Feature[] {
  const full = doc.rolled ? rollForward(doc) : doc,
    all = full.nodes,
    marker = doc.rolled ? doc.rolled.at : Infinity,
    out: Feature[] = [];
  for (const n of everyNode(all)) {
    const group = !!n.children;
    out.push({
      seq: seqOf(n),
      id: n.id,
      kind: group ? 'group' : 'part',
      name: MADE_FROM[n.type]
        ? MADE_FROM[n.type] + (n.name && n.name !== MADE_FROM[n.type] ? ` (${n.name})` : '')
        : group
          ? (n.children!.some(k => k.hole) ? 'Cut' : (GROUP_NAMES[n.params.op] ?? 'Join')) +
            (n.name ? ` (${n.name})` : '')
          : n.name || n.type,
      off: !!n.off,
      later: seqOf(n) > marker,
    });
    n.steps.forEach((s, i) =>
      out.push({
        seq: seqOf(s),
        id: n.id,
        step: i,
        kind: 'change',
        name: `${STEP_NAMES[s.type] ?? s.type}${'v' in s && typeof (s as any).v === 'number' ? ' ' + fmt((s as any).v) : ''} · ${n.name || n.type}`,
        off: !!s.off,
        later: seqOf(s) > marker,
      }),
    );
  }
  for (const j of full.joints ?? [])
    out.push({
      seq: seqOf(j),
      id: j.id,
      kind: 'joint',
      name: `${j.name} (${MOTION[j.type].name})`,
      off: !!j.off,
      later: seqOf(j) > marker,
    });
  return out.sort((a, b) => a.seq - b.seq);
}

/** Switches a feature off (or back on). A part switched off isn't built or shown; a change switched off is skipped. */
export function toggleFeature(doc: Doc, f: Pick<Feature, 'id' | 'step'> & { kind?: Feature['kind'] }): Doc {
  if (f.kind === 'joint')
    return { ...doc, joints: (doc.joints ?? []).map(j => (j.id === f.id ? { ...j, off: !j.off } : j)) };
  return mapNode(doc, f.id, n => {
    if (f.step === undefined) {
      const off = !n.off;
      return { ...n, off, hidden: off };
    }
    return { ...n, steps: n.steps.map((s, i) => (i === f.step ? { ...s, off: !s.off } : s)) };
  });
}

/** Changes one node (at any depth) of the design. */
export function mapNode(doc: Doc, id: string, f: (n: Node) => Node): Doc {
  const walk = (nodes: Node[]): Node[] =>
    nodes.map(n => (n.id === id ? f(n) : n.children ? { ...n, children: walk(n.children) } : n));
  return { ...doc, nodes: walk(doc.nodes) };
}

/**
 * Moves a feature one place earlier (-1) or later (+1) in the timeline, swapping with its neighbour. Two changes to
 * the same part also swap in the order they're made. A change can't move before its part is made, and a group can't
 * move before its pieces are. Returns null (with the reason) if the move isn't allowed.
 */
export function moveFeature(doc: Doc, seq: number, dir: -1 | 1): { doc: Doc } | { why: string } {
  if (doc.rolled) return { why: 'Roll forward to the end first.' };
  const list = features(doc),
    i = list.findIndex(f => f.seq === seq),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { why: 'It is already at the end.' };
  const [a, b] = dir < 0 ? [list[j], list[i]] : [list[i], list[j]]; // a comes before b now; after the move, b first
  if (a.id === b.id && a.kind !== 'change') return { why: 'A change has to come after the part it changes.' };
  if (b.kind === 'joint' && a.kind !== 'change') {
    const j = doc.joints?.find(x => x.id === b.id);
    if (j && (j.a === a.id || j.b === a.id)) return { why: 'A joint has to come after the parts it joins.' };
  }
  if (b.kind === 'group') {
    const g = [...everyNode(doc.nodes)].find(n => n.id === b.id);
    if (g && [...everyNode(g.children ?? [])].some(k => k.id === a.id && a.kind !== 'change'))
      return { why: 'A group has to come after its pieces.' };
  }
  const swap = (x: number) => (x === a.seq ? b.seq : x === b.seq ? a.seq : x);
  const walk = (nodes: Node[]): Node[] =>
    nodes.map(n => {
      const steps = n.steps.map(s => ({ ...s, seq: swap(seqOf(s)) })).sort((p, q) => seqOf(p) - seqOf(q));
      return { ...n, seq: swap(seqOf(n)), steps, ...(n.children ? { children: walk(n.children) } : {}) };
    });
  return {
    doc: {
      ...doc,
      nodes: walk(doc.nodes),
      ...(doc.joints ? { joints: doc.joints.map(j => ({ ...j, seq: swap(seqOf(j)) })) } : {}),
    },
  };
}

/** Takes a group apart: its pieces go back to where they are in the world, in the group's place in the list. */
export function explode(doc: Doc, id: string): Doc {
  const walk = (nodes: Node[], frame: Pose | null): Node[] =>
    nodes.flatMap(n => {
      if (n.id === id && n.children) {
        const at = frame ? compose(frame, n) : { pos: n.pos, q: n.q };
        return n.children.map(k => ({ ...k, ...compose(at, k) }));
      }
      return n.children ? [{ ...n, children: walk(n.children, null) }] : [n];
    });
  return { ...doc, nodes: walk(doc.nodes, null) };
}

/** Removes a part (at any depth), or one change from a part. */
export function removeFeature(doc: Doc, f: Pick<Feature, 'id' | 'step' | 'kind'>): Doc {
  if (f.kind === 'joint') return { ...doc, joints: (doc.joints ?? []).filter(j => j.id !== f.id) };
  if (f.kind === 'group') return explode(doc, f.id);
  if (f.step !== undefined) return mapNode(doc, f.id, n => ({ ...n, steps: n.steps.filter((_, i) => i !== f.step) }));
  const walk = (nodes: Node[]): Node[] =>
    nodes.filter(n => n.id !== f.id).map(n => (n.children ? { ...n, children: walk(n.children) } : n));
  return { ...doc, nodes: walk(doc.nodes) };
}

/** The top-level part a node is in (itself, if it is top level). */
export function topOf(doc: Doc, id: string): string | null {
  for (const n of doc.nodes) if (n.id === id || [...everyNode(n.children ?? [])].some(k => k.id === id)) return n.id;
  return null;
}
