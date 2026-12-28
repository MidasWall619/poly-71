// Joints on screen: picking where two parts meet, the joint's controls (type, values, limits, flip), badges on the
// view for each joint, and animating a joint through its range. The maths is in ../shared/joints.ts.
import * as THREE from 'three';
import { docStore, matrixOf, uid, fmt, unitFactor } from './store';
import { viewport } from './view';
import { hud, setTool, toast } from './tools';
import { icon } from './icons';
import { evalExpr } from '../shared/expr';
import { MOTION, cantJoin, clampValues, jointsHold, type Joint, type JointType, type Origin } from '../shared/joints';
import type { V3 } from '../shared/types';

/** Where a joint goes on a part: the part, the origin in its own frame, and the point in the world. */
interface Spot {
  id: string;
  o: Origin;
  at: THREE.Vector3;
  what: string;
}
/** What the joint tool is doing: waiting for the first point (on the part that moves), or the second. */
export const jointUi = {
  first: null as Spot | null,
  /** The joint picked (its controls show in the bottom bar). */
  sel: null as string | null,
  /** The joint value being animated, while it plays. */
  playing: null as string | null,
  dot: null as HTMLElement | null,
};

/** The joints of the design whose parts are both there. */
export const liveJoints = () => (docStore.doc.joints ?? []).filter(j => docStore.node(j.a) && docStore.node(j.b));
/** The picked joint, if any. */
export const pickedJoint = () => liveJoints().find(j => j.id === jointUi.sel) ?? null;

/** Starts the joint tool. */
export function startJoint() {
  if (docStore.doc.nodes.length < 2) return toast('A joint needs two parts.', 'bad');
  stopPlaying();
  jointUi.first = null;
  jointUi.sel = null;
  setTool('joint');
  docStore.select([]);
  toast('Click where the joint goes on the part that moves: a face, or a round edge for its centre.');
}
/** Leaves the joint tool. */
export function endJoint() {
  jointUi.first = null;
  jointUi.dot?.remove();
  jointUi.dot = null;
  if (docStore.tool === 'joint') setTool('select');
  docStore.ping();
}

/** The best joint spot under the pointer: a round edge's centre, a flat face's centre, or the point itself. */
export function spotAt(x: number, y: number): Spot | null {
  const hit = viewport.pick(x, y);
  if (!hit) return null;
  const node = docStore.node(hit.id),
    built = docStore.built.get(hit.id);
  if (!node || !built) return null;
  const m = matrixOf(node),
    inv = m.clone().invert(),
    rot = new THREE.Matrix3().setFromMatrix4(inv),
    local = (v: THREE.Vector3): V3 => {
      const p = v.clone().applyMatrix4(inv);
      return [p.x, p.y, p.z];
    },
    dirLocal = (v: THREE.Vector3): V3 => {
      const d = v.clone().applyMatrix3(rot).normalize();
      return [d.x, d.y, d.z];
    };
  let best: Spot | null = null,
    bd = 18;
  const consider = (worldP: THREE.Vector3, z: V3, what: string) => {
    const s = viewport.screen(worldP),
      d = Math.hypot(s.x - x, s.y - y);
    if (d < bd) {
      bd = d;
      best = { id: node.id, o: { p: local(worldP), z }, at: worldP, what };
    }
  };
  // round edges: centre and the direction square to the circle (from its points), facing out of the part
  for (const e of built.edges) {
    if (!e.c || e.count < 3) continue;
    const P = (i: number) => new THREE.Vector3(built.lines[i * 3], built.lines[i * 3 + 1], built.lines[i * 3 + 2]),
      c = new THREE.Vector3(...e.c),
      p0 = P(e.start),
      p1 = P(e.start + Math.floor(e.count / 3)),
      n = p0.clone().sub(c).cross(p1.clone().sub(c)).normalize();
    if (!(n.lengthSq() > 0.5)) continue;
    const centre = new THREE.Vector3(...built.min).add(new THREE.Vector3(...built.max)).multiplyScalar(0.5);
    if (n.dot(c.clone().sub(centre)) < 0) n.negate();
    consider(c.clone().applyMatrix4(m), [n.x, n.y, n.z], 'Centre');
  }
  const f = built.faces[hit.face];
  if (f?.kind === 'flat') consider(new THREE.Vector3(...f.c).applyMatrix4(m), f.n, 'Face centre');
  if (best) return best;
  return { id: node.id, o: { p: local(hit.point), z: dirLocal(hit.normal) }, at: hit.point.clone(), what: 'Point' };
}

/** Shows where a joint would go, under the pointer. */
export function jointHover(x: number, y: number) {
  const s = spotAt(x, y);
  if (!jointUi.dot) {
    jointUi.dot = document.createElement('div');
    jointUi.dot.className = 'snapdot';
    hud().append(jointUi.dot);
  }
  jointUi.dot.hidden = !s;
  if (s) {
    const q = viewport.screen(s.at);
    jointUi.dot.style.transform = `translate(${q.x}px,${q.y}px)`;
    jointUi.dot.dataset.t = s.what;
  }
}

/** A click in the joint tool: the first sets the spot on the moving part, the second makes the joint. */
export function jointClick(x: number, y: number) {
  const s = spotAt(x, y);
  if (!s) return;
  if (!jointUi.first) {
    jointUi.first = s;
    docStore.select([s.id]);
    toast('Now click where it joins on the other part.');
    return;
  }
  const joints = docStore.doc.joints ?? [],
    why = cantJoin(joints, s.id, jointUi.first.id);
  if (why) {
    toast(why, 'bad');
    return;
  }
  const j: Joint = {
    id: uid(),
    name: `Joint ${joints.length + 1}`,
    type: 'rigid',
    a: s.id,
    oa: s.o,
    b: jointUi.first.id,
    ob: jointUi.first.o,
    v: [],
  };
  docStore.set({ ...docStore.doc, joints: [...joints, j] });
  endJoint();
  if (!jointsHold(docStore.doc)) {
    docStore.undo();
    toast("Those parts can't meet that way with the joints already there.", 'bad');
    return;
  }
  jointUi.sel = j.id;
  docStore.select([]);
  toast('Joined. Pick how it moves: hinge, slider and the rest.');
}

/** Changes the picked joint. */
export function changeJoint(f: (j: Joint) => Joint, live = false) {
  const j = pickedJoint();
  if (!j) return;
  const doc = { ...docStore.doc, joints: (docStore.doc.joints ?? []).map(x => (x.id === j.id ? f(x) : x)) };
  if (live) docStore.live(doc);
  else docStore.set(doc);
}
/** Sets the picked joint's type; its values start at zero and its limits are cleared. */
export function setType(t: JointType) {
  changeJoint(j => {
    const n = MOTION[t].dof.length;
    return { ...j, type: t, v: Array(n).fill(0), lo: undefined, hi: undefined };
  });
}
/** Sets one value of the picked joint (degrees or mm), within its limits. */
export function setValue(i: number, v: number, live = false) {
  changeJoint(j => {
    const next = [...j.v];
    next[i] = v;
    return { ...j, v: clampValues(j, next) };
  }, live);
}
/** Sets or clears one limit of the picked joint. */
export function setLimit(i: number, which: 'lo' | 'hi', v: number | null) {
  changeJoint(j => {
    const n = MOTION[j.type].dof.length,
      list = [...(j[which] ?? Array(n).fill(null))];
    list[i] = v;
    const next = { ...j, [which]: list };
    return { ...next, v: clampValues(next, j.v) };
  });
}
/** Deletes the picked joint; the parts stay where they are. */
export function deleteJoint() {
  const j = pickedJoint();
  if (!j) return;
  stopPlaying();
  docStore.set({ ...docStore.doc, joints: (docStore.doc.joints ?? []).filter(x => x.id !== j.id) });
  jointUi.sel = null;
}
/** Picks a joint (its controls show in the bottom bar). */
export function pickJoint(id: string | null) {
  if (jointUi.playing && id !== jointUi.playing) stopPlaying();
  jointUi.sel = id;
  if (id) docStore.select([]);
  docStore.ping();
}

/** Plays the picked joint's first movement back and forth through its range, until stopped. */
export function play() {
  const j = pickedJoint();
  if (!j || !MOTION[j.type].dof.length) return;
  if (jointUi.playing) return stopPlaying();
  jointUi.playing = j.id;
  const d = MOTION[j.type].dof[0],
    lo = j.lo?.[0] ?? (d.turn ? -180 : -20),
    hi = j.hi?.[0] ?? (d.turn ? 180 : 20),
    start = performance.now();
  const frame = (t: number) => {
    if (jointUi.playing !== j.id) return;
    const free = d.turn && j.lo?.[0] == null && j.hi?.[0] == null,
      sec = (t - start) / 1000,
      v = free ? ((sec * 90 + 360) % 360) - 180 : lo + (hi - lo) * (0.5 - 0.5 * Math.cos(sec * Math.PI * 0.8));
    setValue(0, v, true);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  docStore.ping();
}
/** Stops playing, and puts the joint back where it was. */
export function stopPlaying() {
  if (!jointUi.playing) return;
  jointUi.playing = null;
  docStore.revert();
  docStore.ping();
}

/** The bottom bar for the picked joint. */
export function jointBar(t: (a: string, ic: string, x: string, tip?: string, k?: string) => string): string {
  const j = pickedJoint();
  if (!j) return '';
  const types = (Object.keys(MOTION) as JointType[])
    .map(
      k =>
        `<button class="t rule${j.type === k ? ' on' : ''}" data-a="jt:${k}" title="${MOTION[k].says}">${MOTION[k].name}</button>`,
    )
    .join('');
  return (
    `<div class="say">${j.name}<small>${docStore.node(j.b)?.name} on ${docStore.node(j.a)?.name}</small></div>` +
    types +
    '<div class="sep"></div>' +
    t('jt:flip', 'flip', j.flip ? 'Unflip' : 'Flip', 'Line the two directions up instead of facing them together') +
    (MOTION[j.type].dof.length
      ? t('jt:play', 'play', jointUi.playing ? 'Stop' : 'Animate', 'Play it through its range') +
        t('jt:motion', 'film', 'Motion study', 'Set joint values over time and play the assembly')
      : '') +
    t('jt:del', 'trash', 'Delete', 'Remove the joint; the parts stay put') +
    t('jt:done', 'ok', 'Done', '', 'go')
  );
}
/** The option strip for the picked joint: a box for each value, and its limits. */
export function jointBoxes(): string | null {
  const j = pickedJoint();
  if (!j || !MOTION[j.type].dof.length) return j ? '' : null;
  const u = docStore.doc.units;
  return MOTION[j.type].dof
    .map((d, i) => {
      const show = (v: number | null | undefined) => (v == null ? '' : d.turn ? String(+v.toFixed(2)) : fmt(v)),
        unit = d.turn ? '°' : u;
      return `<form data-jv="${i}"><label>${d.name}<input data-f="v" type="text" inputmode="decimal" value="${show(j.v[i])}" aria-label="${d.name}"></label><span>${unit}</span><label class="lim">from<input data-f="lo" type="text" inputmode="decimal" value="${show(j.lo?.[i])}" placeholder="any" aria-label="${d.name} lowest"></label><label class="lim">to<input data-f="hi" type="text" inputmode="decimal" value="${show(j.hi?.[i])}" placeholder="any" aria-label="${d.name} highest"></label></form>`;
    })
    .join('');
}
/** Reads a joint box: a value or limit, in mm or degrees. Empty clears a limit. */
export function jointBoxChange(form: HTMLFormElement, input: HTMLInputElement) {
  const j = pickedJoint();
  if (!j) return;
  const i = +form.dataset.jv!,
    turn = MOTION[j.type].dof[i].turn,
    f = input.dataset.f as 'v' | 'lo' | 'hi',
    raw = input.value.trim();
  try {
    const v = raw === '' ? null : evalExpr(raw.replace(/°$/, '')) * (turn || /[a-z"']/i.test(raw) ? 1 : unitFactor());
    if (f === 'v') {
      if (v === null) return;
      setValue(i, v);
    } else setLimit(i, f, v);
  } catch (x: any) {
    toast(x.message, 'bad');
  }
}

/** Badges on the view where each joint is; clicking one picks it. */
export function jointHud(P: (k: string, ...a: any[]) => HTMLElement) {
  if (docStore.tool !== 'select' && docStore.tool !== 'joint') return;
  for (const j of liveJoints()) {
    const a = docStore.node(j.a)!,
      at = new THREE.Vector3(...j.oa.p).applyMatrix4(matrixOf(a)),
      s = viewport.screen(at),
      e = P(`skj${j.id}`, 'jbadge' + (j.id === jointUi.sel ? ' on' : ''), s, icon(j.type === 'rigid' ? 'tie' : 'turn'));
    e.title = `${j.name}: ${MOTION[j.type].name}. Click to pick it.`;
    e.setAttribute('aria-label', `${j.name}, ${MOTION[j.type].name}`);
    e.onclick = () => pickJoint(j.id);
  }
}
