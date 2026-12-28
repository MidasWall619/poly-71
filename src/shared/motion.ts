// Motion studies, as in Fusion: joint values set at moments in time (keys), played back so the assembly moves.
// Between two keys a value changes at a steady rate; before the first key and after the last it holds. At every
// moment the whole assembly is solved (see joints.ts), so closed loops stay closed and limits hold. Playing a study
// never changes the design: the parts only move on the screen while it plays.
import { MOTION, settleJoints, type Joint } from './joints';
import type { Doc } from './types';

/** One way one joint moves (dof is which of its values), with its keys in time order. t in seconds. */
export interface Track {
  joint: string;
  dof: number;
  keys: { t: number; v: number }[];
}
export interface Motion {
  id: string;
  name: string;
  /** How long it runs, seconds. */
  len: number;
  loop?: boolean;
  tracks: Track[];
}

/** A track's value at time t: straight between keys, held before the first and after the last. */
export function valueAt(tr: Track, t: number): number {
  const k = tr.keys;
  if (!k.length) return NaN;
  if (t <= k[0].t) return k[0].v;
  for (let i = 1; i < k.length; i++)
    if (t <= k[i].t) {
      const a = k[i - 1],
        b = k[i],
        span = b.t - a.t;
      return span > 1e-12 ? a.v + ((b.v - a.v) * (t - a.t)) / span : b.v;
    }
  return k[k.length - 1].v;
}

/** Sets a key (a value at a moment), replacing any key already at that moment. Keys stay in time order. */
export function setKey(m: Motion, joint: string, dof: number, t: number, v: number): Motion {
  t = Math.min(m.len, Math.max(0, +t.toFixed(4)));
  let found = false;
  const tracks = m.tracks.map(tr => {
    if (tr.joint !== joint || tr.dof !== dof) return tr;
    found = true;
    const keys = tr.keys.filter(k => Math.abs(k.t - t) > 1e-6);
    keys.push({ t, v });
    return { ...tr, keys: keys.sort((a, b) => a.t - b.t) };
  });
  if (!found) tracks.push({ joint, dof, keys: [{ t, v }] });
  return { ...m, tracks };
}
/** Takes away the key at moment t from one track (a track keeps at least its first key). */
export function dropKey(m: Motion, joint: string, dof: number, t: number): Motion {
  return {
    ...m,
    tracks: m.tracks.map(tr =>
      tr.joint === joint && tr.dof === dof && tr.keys.length > 1
        ? { ...tr, keys: tr.keys.filter(k => Math.abs(k.t - t) > 1e-6) }
        : tr,
    ),
  };
}
/** A new study for these joints: one track for every way each can move, starting where each is now. */
export function newMotion(id: string, name: string, joints: Joint[], len = 4): Motion {
  return {
    id,
    name,
    len,
    tracks: joints.flatMap(j =>
      MOTION[j.type].dof.map((_, dof) => ({ joint: j.id, dof, keys: [{ t: 0, v: j.v[dof] ?? 0 }] })),
    ),
  };
}
/**
 * The design as it stands at time t of the study: each keyed joint set to its value then, and the assembly solved
 * from `prev` (the moment before, so a linkage that can close two ways stays the way it was).
 */
export function poseAt(design: Doc, m: Motion, t: number, prev: Doc | null = null): Doc {
  const want = new Map<string, Map<number, number>>();
  for (const tr of m.tracks) {
    const v = valueAt(tr, t);
    if (!Number.isFinite(v)) continue;
    if (!want.has(tr.joint)) want.set(tr.joint, new Map());
    want.get(tr.joint)!.set(tr.dof, v);
  }
  const from = prev ?? design,
    joints = (from.joints ?? []).map(j => {
      const w = want.get(j.id);
      if (!w) return j;
      const v = [...j.v];
      for (const [dof, x] of w) v[dof] = x;
      return { ...j, v };
    });
  return settleJoints(from, { ...from, joints });
}
/** Every moment of a study at a steady frame rate: the times to show, from 0 to its length. */
export const frames = (m: Motion, fps = 30) =>
  Array.from({ length: Math.max(2, Math.round(m.len * fps) + 1) }, (_, i) => Math.min(m.len, i / fps));
