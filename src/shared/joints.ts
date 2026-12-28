// Assemblies: joints between parts. A joint ties a point and direction on one part (the one that moves, b) to a
// point and direction on another (a). The two points meet, the two directions face each other (or line up, flipped),
// and the joint type says how b may still move relative to a: not at all (rigid), turning (hinge), sliding, both
// (cylinder), across a face (planar) or any way round a point (ball). Each way it can move has a value (degrees or mm),
// with optional limits.
//
// Parts may be held by several joints, so joints can close loops (a four-bar linkage, a scissor lift). Each joint
// is six equations (three for position, three for turn) between the poses of its two parts and its values. A first
// pass walks the joints from a fixed part and places each part from the first joint that reaches it; if every joint
// then holds (no loops), that is the answer. Otherwise Newton's method moves part poses and joint values, as little as
// it can, until every joint holds: a part dragged by hand and a value typed in are expensive to move, the rest cheap.
import type { Doc, Node, V3 } from './types';
import { IDENTITY, about, compose, frameTurn, invert, norm, qmul, samePose, type Pose } from './pose';

/** The kinds of joint. */
export type JointType = 'rigid' | 'revolute' | 'slider' | 'cylindrical' | 'planar' | 'ball';
/** A joint origin: a point and a direction in a part's own frame (before its place and turn in the design). */
export interface Origin {
  p: V3;
  z: V3;
}
/** A joint between two top-level parts. b moves; a stays (or is moved by its own joint). */
export interface Joint {
  id: string;
  name: string;
  type: JointType;
  a: string;
  oa: Origin;
  b: string;
  ob: Origin;
  /** One value for each way it can move: degrees for turns, mm for slides. */
  v: number[];
  /** Lowest and highest value for each way it can move; null for no limit. */
  lo?: (number | null)[];
  hi?: (number | null)[];
  /** Line the two directions up instead of facing them together. */
  flip?: boolean;
  /** Where it comes in the design history (see history.ts). */
  seq?: number;
  /** Switched off in the history: holds nothing. */
  off?: boolean;
}

/** How each kind of joint moves: the name of each value, and whether it is a turn (degrees) or a slide (mm). */
export const MOTION: Record<JointType, { name: string; says: string; dof: { name: string; turn: boolean }[] }> = {
  rigid: { name: 'Rigid', says: 'Fixed together, no movement', dof: [] },
  revolute: {
    name: 'Hinge',
    says: 'Turns around one axis, like a door or a wheel',
    dof: [{ name: 'Angle', turn: true }],
  },
  slider: {
    name: 'Slider',
    says: 'Slides along one direction, like a drawer',
    dof: [{ name: 'Distance', turn: false }],
  },
  cylindrical: {
    name: 'Cylinder',
    says: 'Turns around and slides along one axis, like a piston',
    dof: [
      { name: 'Angle', turn: true },
      { name: 'Distance', turn: false },
    ],
  },
  planar: {
    name: 'Planar',
    says: 'Slides across a face and turns on it',
    dof: [
      { name: 'Across', turn: false },
      { name: 'Along', turn: false },
      { name: 'Angle', turn: true },
    ],
  },
  ball: {
    name: 'Ball',
    says: 'Turns any way around a point, like a hip',
    dof: [
      { name: 'Tilt', turn: true },
      { name: 'Lean', turn: true },
      { name: 'Turn', turn: true },
    ],
  },
};

/** An origin as a frame: its point, with z along its direction. */
const frameOf = (o: Origin): Pose => ({ pos: o.p, q: frameTurn(o.z) });
/** Half a turn about y: makes two frames face each other, so a part sits on a face without spinning round. */
const FACE: Pose = { pos: [0, 0, 0], q: [0, 1, 0, 0] };
/** The joint's own movement for its values. */
function motion(type: JointType, v: number[]): Pose {
  const n = (i: number) => v[i] ?? 0;
  switch (type) {
    case 'revolute':
      return { pos: [0, 0, 0], q: about([0, 0, 1], n(0)) };
    case 'slider':
      return { pos: [0, 0, n(0)], q: [0, 0, 0, 1] };
    case 'cylindrical':
      return { pos: [0, 0, n(1)], q: about([0, 0, 1], n(0)) };
    case 'planar':
      return { pos: [n(0), n(1), 0], q: about([0, 0, 1], n(2)) };
    case 'ball':
      return {
        pos: [0, 0, 0],
        q: norm(qmul(about([0, 0, 1], n(2)), qmul(about([0, 1, 0], n(1)), about([1, 0, 0], n(0))))),
      };
    default:
      return IDENTITY;
  }
}
/** Where part b goes, given where a is and the joint's values. */
export function placeB(j: Joint, a: Pose, v = j.v): Pose {
  let p = compose(a, frameOf(j.oa));
  p = compose(p, motion(j.type, v));
  if (!j.flip) p = compose(p, FACE);
  return compose(p, invert(frameOf(j.ob)));
}
/** Where part a goes, given where b is and the joint's values (placeB the other way round). */
export function placeA(j: Joint, b: Pose, v = j.v): Pose {
  let p = compose(b, frameOf(j.ob));
  if (!j.flip) p = compose(p, invert(FACE));
  p = compose(p, invert(motion(j.type, v)));
  return compose(p, invert(frameOf(j.oa)));
}
const deg = (r: number) => (r * 180) / Math.PI;
/** The angle (degrees) of turn q about the z axis, ignoring any tilt. */
const twist = (q: [number, number, number, number]) => deg(2 * Math.atan2(q[2], q[3]));
/** The joint values that come closest to b being at `b`, given a at `a` (used when a jointed part is dragged). */
export function valuesFor(j: Joint, a: Pose, b: Pose): number[] {
  // b's origin frame, seen from a's origin frame, with the facing turn taken off: that is the joint's movement
  let r = compose(invert(compose(a, frameOf(j.oa))), compose(b, frameOf(j.ob)));
  if (!j.flip) r = compose(r, invert(FACE));
  const q = norm(r.q),
    [x, y, z] = r.pos;
  switch (j.type) {
    case 'revolute':
      return [twist(q)];
    case 'slider':
      return [z];
    case 'cylindrical':
      return [twist(q), z];
    case 'planar':
      return [x, y, twist(q)];
    case 'ball': {
      // z-y-x angles from the quaternion
      const [qx, qy, qz, qw] = q,
        sx = 2 * (qw * qx + qy * qz),
        cx = 1 - 2 * (qx * qx + qy * qy),
        sy = Math.max(-1, Math.min(1, 2 * (qw * qy - qz * qx))),
        sz = 2 * (qw * qz + qx * qy),
        cz = 1 - 2 * (qy * qy + qz * qz);
      return [deg(Math.atan2(sx, cx)), deg(Math.asin(sy)), deg(Math.atan2(sz, cz))];
    }
    default:
      return [];
  }
}
/** Values kept within the joint's limits. */
export function clampValues(j: Joint, v: number[]): number[] {
  return MOTION[j.type].dof.map((d, i) => {
    let x = v[i] ?? 0;
    const lo = j.lo?.[i],
      hi = j.hi?.[i];
    if (d.turn && lo == null && hi == null) x = ((((x + 180) % 360) + 360) % 360) - 180; // a free turn keeps to ±180°
    if (lo != null) x = Math.max(lo, x);
    if (hi != null) x = Math.min(hi, x);
    return +x.toFixed(9);
  });
}

/** Why two parts can't be joined, or null if they can. Loops are fine: the solver closes them. */
export function cantJoin(joints: Joint[], a: string, b: string): string | null {
  if (a === b) return 'Pick two different parts.';
  return null;
}

/** How far a joint is from holding: three position errors (mm) and three turn errors (radians, about 1 mm each). */
function jointError(j: Joint, a: Pose, b: Pose, v: number[], out: number[], at: number) {
  const want = placeB(j, a, v);
  for (let i = 0; i < 3; i++) out[at + i] = want.pos[i] - b.pos[i];
  // the turn from where b is to where it should be, as a small rotation vector
  let e = qmul(conj(norm(b.q)), norm(want.q));
  if (e[3] < 0) e = [-e[0], -e[1], -e[2], -e[3]];
  for (let i = 0; i < 3; i++) out[at + 3 + i] = 2 * e[i] * 20; // 20 mm lever, so turns and moves weigh alike
}
const conj = (q: [number, number, number, number]): [number, number, number, number] => [-q[0], -q[1], -q[2], q[3]];
/** A pose nudged by a small move t and small turn w (a rotation vector, radians). */
function nudge(p: Pose, t: number[], w: number[]): Pose {
  const ang = Math.hypot(w[0], w[1], w[2]),
    s = ang > 1e-12 ? Math.sin(ang / 2) / ang : 0.5,
    dq: [number, number, number, number] = [w[0] * s, w[1] * s, w[2] * s, Math.cos(ang / 2)];
  return { pos: [p.pos[0] + t[0], p.pos[1] + t[1], p.pos[2] + t[2]], q: norm(qmul(dq, p.q)) };
}

/** The outcome of solving an assembly: where every part goes and every joint's values, or null if it can't hold. */
interface Solution {
  poses: Map<string, Pose>;
  values: Map<string, number[]>;
}

/**
 * Makes every joint hold, moving part poses and joint values as little as it can. `fixed` parts don't move; `held`
 * parts (dragged by hand) and `driven` joints (values typed in) are expensive to move. null if it can't be done.
 */
export function solveAssembly(
  joints: Joint[],
  start: Map<string, Pose>,
  values: Map<string, number[]>,
  fixed: Set<string>,
  held: Set<string> = new Set(),
  driven: Set<string> = new Set(),
): Solution | null {
  const parts = [...new Set(joints.flatMap(j => [j.a, j.b]))].filter(id => !fixed.has(id) && start.has(id)),
    pIndex = new Map(parts.map((id, i) => [id, i * 6])),
    vIndex = new Map<string, number>();
  let n = parts.length * 6;
  // a driven joint's values are held exactly, so they aren't unknowns at all
  for (const j of joints) {
    if (driven.has(j.id)) continue;
    vIndex.set(j.id, n);
    n += MOTION[j.type].dof.length;
  }
  const m = joints.length * 6;
  if (!m) return { poses: new Map(start), values: new Map(values) };
  const cost = new Float64Array(n).fill(1);
  for (const id of held) if (pIndex.has(id)) for (let k = 0; k < 6; k++) cost[pIndex.get(id)! + k] = 1e6;
  // the unknowns are changes from the start; each evaluation builds poses and values from them
  let base = new Map(start),
    baseV = new Map(values);
  const state = (x: Float64Array) => {
    const poses = new Map(base);
    for (const [id, i] of pIndex)
      poses.set(id, nudge(base.get(id)!, [x[i], x[i + 1], x[i + 2]], [x[i + 3], x[i + 4], x[i + 5]]));
    const vals = new Map<string, number[]>();
    for (const j of joints) {
      const i = vIndex.get(j.id),
        v0 = baseV.get(j.id) ?? j.v;
      vals.set(
        j.id,
        MOTION[j.type].dof.map(
          (d, k) => (v0[k] ?? 0) + (i === undefined ? 0 : x[i + k] * (d.turn ? 180 / Math.PI : 1)),
        ),
      );
    }
    return { poses, vals };
  };
  const residual = (x: Float64Array) => {
    const { poses, vals } = state(x),
      r = new Array(m).fill(0);
    joints.forEach((j, k) => jointError(j, poses.get(j.a)!, poses.get(j.b)!, vals.get(j.id)!, r, k * 6));
    return r;
  };
  const sq = (r: number[]) => r.reduce((a, b) => a + b * b, 0);
  for (let outer = 0; outer < 60; outer++) {
    const x0 = new Float64Array(n),
      r0 = residual(x0);
    if (Math.max(...r0.map(Math.abs)) < 1e-7) return { poses: base, values: baseV };
    // slopes by central differences
    const J: Float64Array[] = Array.from({ length: m }, () => new Float64Array(n)),
      h = 1e-6;
    for (let c = 0; c < n; c++) {
      x0[c] = h;
      const up = residual(x0);
      x0[c] = -h;
      const dn = residual(x0);
      x0[c] = 0;
      for (let rI = 0; rI < m; rI++) J[rI][c] = (up[rI] - dn[rI]) / (2 * h);
    }
    // least weighted change: dx = -C⁻¹ Jᵀ (J C⁻¹ Jᵀ + μ)⁻¹ r
    const A = new Float64Array(m * m);
    let big = 0;
    for (let i = 0; i < m; i++)
      for (let k = 0; k <= i; k++) {
        let s2 = 0;
        for (let c = 0; c < n; c++) s2 += (J[i][c] * J[k][c]) / cost[c];
        A[i * m + k] = A[k * m + i] = s2;
        if (i === k) big = Math.max(big, s2);
      }
    for (let i = 0; i < m; i++) A[i * m + i] += big * 1e-10 + 1e-14;
    const y = solveSPD(A, m, r0);
    if (!y) return null;
    const dx = new Float64Array(n);
    for (let c = 0; c < n; c++) {
      let s2 = 0;
      for (let i = 0; i < m; i++) s2 += J[i][c] * y[i];
      dx[c] = -s2 / cost[c];
    }
    // line search, then take the step into the base so the small-angle form stays accurate
    const f0 = sq(r0);
    let t = 1,
      took = false;
    for (let k = 0; k < 16; k++, t /= 2) {
      const xt = dx.map(v => v * t);
      if (sq(residual(xt)) < f0) {
        const s3 = state(xt);
        base = s3.poses;
        baseV = s3.vals;
        took = true;
        break;
      }
    }
    if (!took) return null;
  }
  return null;
}
/** Solves A y = b for symmetric positive-definite A (Cholesky). */
function solveSPD(A: Float64Array, n: number, b: number[]): Float64Array | null {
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

/** The joints that hold something: switched on, with both parts in the design. */
export const activeJoints = (doc: Doc) =>
  (doc.joints ?? []).filter(j => !j.off && doc.nodes.some(n => n.id === j.a) && doc.nodes.some(n => n.id === j.b));

/**
 * Puts every jointed part where its joints say. `before` is the design a moment ago: a part moved by hand since then
 * is held where it was put (only as far as its joints allow), and a joint whose values were typed in is driven to
 * them. The part each group of joined parts hangs from (a locked part, else one no joint moves, else the first) stays
 * put. If the joints can't all hold (a loop pulled too far), the design stays as it was. Returns the same design if
 * nothing needed to change.
 */
export function settleJoints(before: Doc | null, doc: Doc): Doc {
  const joints = activeJoints(doc);
  if (!joints.length) return doc;
  const byId = new Map(doc.nodes.map(n => [n.id, n])),
    was = new Map((before?.nodes ?? []).map(n => [n.id, n])),
    wasJ = new Map((before?.joints ?? []).map(j => [j.id, j])),
    pose = (n: Node): Pose => ({ pos: n.pos, q: n.q }),
    poses = new Map<string, Pose>(),
    moved = new Set<string>(),
    driven = new Set<string>();
  for (const n of doc.nodes) {
    poses.set(n.id, pose(n));
    const w = was.get(n.id);
    if (w && !samePose(pose(w), pose(n))) moved.add(n.id);
  }
  for (const j of joints) {
    const w = wasJ.get(j.id);
    if (w && (w.type !== j.type || w.v.some((x, i) => Math.abs(x - (j.v[i] ?? 0)) > 1e-12))) driven.add(j.id);
  }
  // each group of joined parts hangs from one part, which stays put
  const touching = (id: string) => joints.filter(j => j.a === id || j.b === id),
    fixed = new Set<string>(),
    seen = new Set<string>(),
    order: { j: Joint; from: string; to: string }[] = [];
  for (const n of doc.nodes) {
    if (seen.has(n.id) || !touching(n.id).length) continue;
    const group: string[] = [],
      stack = [n.id];
    seen.add(n.id);
    while (stack.length) {
      const id = stack.pop()!;
      group.push(id);
      for (const j of touching(id))
        for (const o of [j.a, j.b])
          if (!seen.has(o)) {
            seen.add(o);
            stack.push(o);
          }
    }
    const anchor =
      group.find(id => byId.get(id)?.locked) ??
      group.find(id => !joints.some(j => j.b === id)) ??
      group.find(id => !moved.has(id)) ??
      group[0];
    fixed.add(anchor);
    // first pass: walk out from the anchor, placing each part from the first joint that reaches it
    const placed = new Set([anchor]),
      queue = [anchor];
    while (queue.length) {
      const id = queue.shift()!;
      for (const j of touching(id)) {
        const other = j.a === id ? j.b : j.a;
        if (placed.has(other)) continue;
        placed.add(other);
        queue.push(other);
        order.push({ j, from: id, to: other });
      }
    }
  }
  const values = new Map(joints.map(j => [j.id, j.v]));
  const loose = (j: Joint, id: string) => touching(id).filter(k => k.id !== j.id).length === 0;
  for (const { j, from, to } of order) {
    const forward = j.a === from;
    let v = j.v;
    // a part moved by hand with only this joint on it: read the values off where it was put (the quick, exact way)
    if (moved.has(to) && !moved.has(from) && !driven.has(j.id) && loose(j, to))
      v = forward ? valuesFor(j, poses.get(from)!, poses.get(to)!) : valuesFor(j, poses.get(to)!, poses.get(from)!);
    v = clampValues(j, v);
    values.set(j.id, v);
    const jv = { ...j, v };
    // a part held by other joints too keeps its place for now; the solve below brings it in
    if (moved.has(to) && !loose(j, to)) continue;
    poses.set(to, forward ? placeB(jv, poses.get(from)!) : placeA(jv, poses.get(from)!));
  }
  // if any joint still doesn't hold (a loop, or a held part), solve them all together
  const err = new Array(6).fill(0),
    holds = () =>
      joints.every(j => {
        jointError(j, poses.get(j.a)!, poses.get(j.b)!, values.get(j.id)!, err, 0);
        return err.every(e => Math.abs(e) < 1e-6);
      });
  if (!holds()) {
    const held = new Set([...moved].filter(id => !fixed.has(id)));
    let sol = solveAssembly(joints, poses, values, fixed, held, driven);
    // a value past a limit is pinned at the limit and solved again
    if (sol) {
      const past = (j: Joint, v: number[]) =>
          MOTION[j.type].dof.some((_, i) => {
            const lo = j.lo?.[i],
              hi = j.hi?.[i];
            return (lo != null && v[i] < lo - 1e-9) || (hi != null && v[i] > hi + 1e-9);
          }),
        over = joints.filter(j => past(j, sol!.values.get(j.id)!));
      if (over.length) {
        const vals2 = new Map(sol.values);
        for (const j of over) vals2.set(j.id, clampValues(j, vals2.get(j.id)!));
        sol = solveAssembly(joints, sol.poses, vals2, fixed, new Set(), new Set([...driven, ...over.map(j => j.id)]));
      }
    }
    if (!sol) return before && before.nodes.every(n => byId.has(n.id)) ? settleBack(before, doc) : doc;
    for (const [id, p] of sol.poses) poses.set(id, p);
    for (const [id, v] of sol.values)
      values.set(
        id,
        clampValues(
          joints.find(j => j.id === id)!,
          v,
        ),
      );
  }
  let changedNode = false,
    changedJoint = false;
  const nodes = doc.nodes.map(n => {
    const p = poses.get(n.id)!;
    if (samePose(p, pose(n), 1e-9)) return n;
    changedNode = true;
    return { ...n, pos: p.pos.map(x => +x.toFixed(9)) as V3, q: p.q };
  });
  const allJoints = (doc.joints ?? []).map(j => {
    const v = values.get(j.id);
    if (!v || (v.length === j.v.length && v.every((x, i) => Math.abs(x - j.v[i]) < 1e-12))) return j;
    changedJoint = true;
    return { ...j, v: v.map(x => +x.toFixed(9)) };
  });
  if (!changedNode && !changedJoint) return doc;
  return { ...doc, nodes: changedNode ? nodes : doc.nodes, joints: changedJoint ? allJoints : doc.joints };
}
/** When the joints can't hold after a change, the jointed parts and joint values stay as they were before it. */
function settleBack(before: Doc, doc: Doc): Doc {
  const wasN = new Map(before.nodes.map(n => [n.id, n])),
    wasJ = new Map((before.joints ?? []).map(j => [j.id, j])),
    inJoint = new Set(activeJoints(doc).flatMap(j => [j.a, j.b]));
  return {
    ...doc,
    nodes: doc.nodes.map(n =>
      inJoint.has(n.id) && wasN.get(n.id) ? { ...n, pos: wasN.get(n.id)!.pos, q: wasN.get(n.id)!.q } : n,
    ),
    joints: (doc.joints ?? []).map(j => (wasJ.get(j.id) ? { ...j, v: wasJ.get(j.id)!.v } : j)),
  };
}

/** Whether every switched-on joint holds where the parts are now. */
export function jointsHold(doc: Doc): boolean {
  const err = new Array(6).fill(0),
    byId = new Map(doc.nodes.map(n => [n.id, n]));
  return activeJoints(doc).every(j => {
    const a = byId.get(j.a)!,
      b = byId.get(j.b)!;
    jointError(j, a, b, j.v, err, 0);
    return err.every(e => Math.abs(e) < 1e-4);
  });
}
