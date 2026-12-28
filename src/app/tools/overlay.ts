// The sizes drawn over the 3D view: dimension lines and value boxes beside the picked parts, kept in place as the
// view turns, and typing a new size into one.
import { unitFactor, fmt, toV3, matrixOf, docStore, tidy3, scaleNode, boundsAll } from '../store';
import { evalExpr } from '../../shared/expr';
import * as THREE from 'three';
import { hud, grab, toast, vec, meas, FINGER, dirOf } from '../tools';
import { pill } from './pill';
import { resized, lift, ruled, guides } from './ruler';
import { viewport } from '../view';
import { SHAPES } from '../../kernel/shapes';
import { icon } from '../icons';
import { sketcher } from '../sketchmode';
import { arrow } from './ops';
import { pointer } from './state';
import type { Node, V3 } from '../../shared/types';
import { jointHud } from '../joints';

// ---------- HTML overlay ----------
export const els = new Map<string, HTMLElement>();
export function put(
  key: string,
  cls: string,
  p: { x: number; y: number; ok: boolean },
  html: string,
  title = '',
  rot = 0,
): HTMLElement {
  let e = els.get(key);
  if (!e) {
    e = document.createElement(key.startsWith('dim') ? 'label' : 'button');
    if (e instanceof HTMLButtonElement) {
      e.type = 'button';
      e.tabIndex = -1;
    }
    e.dataset.k = key;
    e.innerHTML = html;
    hud().append(e);
    els.set(key, e);
    // sketch rule badges handle their own clicks
    if (!key.startsWith('dim') && !key.startsWith('sk')) e.addEventListener('pointerdown', ev => grab(ev, key));
  }
  e.className = cls;
  if (title && e.title !== title) {
    e.title = title;
    e.setAttribute('aria-label', title);
  }
  e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)${rot ? ` rotate(${rot.toFixed(1)}deg)` : ''}`;
  e.hidden = !p.ok;
  return e;
}
/** A size box over the view. With deg set, the value is an angle in degrees rather than a length. */
export function dim(
  key: string,
  at: THREE.Vector3,
  mm: number,
  set: (v: number, typed: string) => void,
  title: string,
  deg = false,
) {
  const e = put(
      key,
      'dim',
      viewport.screen(at),
      `<input type="text" inputmode="decimal" spellcheck="false" aria-label="${title}"><span class="u" aria-hidden="true"></span>`,
      title,
    ),
    input = e.firstChild as HTMLInputElement;
  (e as any).set = set;
  (e as any).deg = deg;
  if (!input.dataset.on) {
    input.dataset.on = '1';
    input.onfocus = () => input.select();
    input.onkeydown = ev => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        input.dataset.go = '1';
        input.blur();
      }
      if (ev.key === 'Escape') {
        input.value = input.dataset.v!;
        input.blur();
      }
    };
    input.onblur = () => {
      if (input.value === input.dataset.v) return;
      try {
        const v = input.value.replace(/°\s*$/, '');
        (e as any).set((e as any).deg ? evalExpr(v) : evalExpr(v, 1 / 1) * (/[a-z"']/i.test(v) ? 1 : unitFactor()), v);
      } catch (x: any) {
        toast(x.message, 'bad');
      }
      input.dataset.v = '';
      viewport.draw();
    };
  }
  const s = deg ? String(+mm.toFixed(2)) + '°' : fmt(mm),
    u = e.querySelector<HTMLElement>('.u');
  if (u && u.textContent !== (deg ? '' : docStore.doc.units)) u.textContent = deg ? '' : docStore.doc.units;
  if (document.activeElement !== input && input.dataset.v !== s) {
    input.value = input.dataset.v = s;
    input.style.width = Math.max(3, s.length + 1.5) + 'ch';
  }
}
export const KEEP = new Set<string>();
/** Places the on-screen handles and value boxes for the current selection. */
export function layout() {
  KEEP.clear();
  const P = (k: string, ...a: [string, any, string, string?, number?]) => {
      KEEP.add(k);
      return put(k, ...a);
    },
    D = (k: string, ...a: [THREE.Vector3, number, (v: number, typed: string) => void, string, boolean?]) => {
      KEEP.add(k);
      dim(k, ...a);
    };
  if (docStore.tool === 'select' && !pointer.drag?.move) {
    const l = docStore.picked;
    if (l.length && !docStore.op && !docStore.sub) {
      if (l.length === 1) one(l[0], P, D);
      else many(l, P);
      if (l.length > 1 || (!l[0].locked && !SHAPES[l[0].type].x)) overall(l, D);
      lift(l, P);
    }
    if (docStore.ruler) ruled(l, P, D);
    else guides([]);
    if (docStore.sub && !docStore.op) {
      const node = docStore.node(docStore.sub.id),
        built = node && docStore.built.get(node.id),
        a = node && built && arrow(node, built, docStore.sub);
      if (a && (docStore.sub.kind === 'edge' || built!.faces[docStore.sub.ids[0]].kind === 'flat'))
        P(
          'arrow',
          'grip arrow',
          along(a.at, a.dir, 30),
          icon('up'),
          docStore.sub.kind === 'edge' ? 'Drag in to round, out to bevel' : 'Drag to push or pull',
          angle(a.at, a.dir),
        );
    }
    if (docStore.op) {
      const o = docStore.op,
        d = vec(o.dir),
        hb = o.kind === 'height' && docStore.built.get(o.id),
        node = docStore.node(o.id);
      if (hb && node && !hb.fatal)
        o.at = toV3(
          new THREE.Vector3((hb.min[0] + hb.max[0]) / 2, (hb.min[1] + hb.max[1]) / 2, 0).applyMatrix4(matrixOf(node)),
        );
      const at = vec(o.at);
      if (o.kind === 'push' || o.kind === 'height') at.addScaledVector(d, o.v);
      P(
        'arrow',
        'grip arrow hot',
        along(at, d, o.v < 0 && o.kind === 'height' ? -30 : 30),
        icon('up'),
        'Drag to change',
        angle(at, d),
      );
    }
  }
  if (docStore.tool === 'sketch') sketcher.hud(P, D);
  jointHud(P);
  if (pointer.label) {
    KEEP.add('label');
    const s = viewport.screen(pointer.label.at),
      e = put('label', 'readout', { ...s, y: s.y - 34 }, '');
    e.textContent = pointer.label.text;
  }
  if (meas.b) {
    const a = vec(meas.a!),
      b = vec(meas.b),
      m = a.clone().lerp(b, 0.5),
      e = P('meas', 'readout big', viewport.screen(m), '');
    e.textContent = `${fmt(a.distanceTo(b))} ${docStore.doc.units}`;
  }
  pill();
  for (const [k, e] of els)
    if (!KEEP.has(k)) {
      e.remove();
      els.delete(k);
    }
}
export const along = (at: THREE.Vector3, d: THREE.Vector3, px: number) =>
  viewport.screen(at.clone().addScaledVector(d, viewport.px(at) * px));
export const angle = (at: THREE.Vector3, d: THREE.Vector3) => {
  const a = viewport.screen(at),
    b = viewport.screen(at.clone().addScaledVector(d, viewport.px(at) * 40));
  return Math.hypot(b.x - a.x, b.y - a.y) < 4 ? 0 : (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90;
};
export const sizeOf = (node: Node) => {
  const built = docStore.built.get(node.id);
  return built ? { b: built, ext: [0, 1, 2].map(i => built.max[i] - built.min[i]) as V3 } : null;
};
export function one(node: Node, P: any, D: any) {
  const q = sizeOf(node);
  if (!q || node.locked) return;
  const { b, ext } = q,
    d = SHAPES[node.type],
    m = matrixOf(node),
    W = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m),
    [x0, y0, z0] = b.min,
    [x1, y1, z1] = b.max,
    revolved = node.params.op === 'revolve';
  const eye = viewport.cam.position.clone().applyMatrix4(m.clone().invert()),
    fy = eye.y < (y0 + y1) / 2 ? y0 : y1,
    fx = eye.x < (x0 + x1) / 2 ? x0 : x1,
    sx = fx === x0 ? -1 : 1,
    sy = fy === y0 ? -1 : 1;
  const stretch = !!d.x,
    tip = stretch
      ? 'Drag to resize. Shift keeps proportions, Alt resizes from the middle.'
      : 'Drag to resize. This part always keeps its proportions; Alt resizes from the middle.';
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    P(`size:${i}:${j}`, 'grip sq', viewport.screen(W(i < 0 ? x0 : x1, j < 0 ? y0 : y1, z0)), '', tip);
  const seen = Math.max(...ext) / viewport.px(W(0, 0, 0));
  if (stretch && seen > 120)
    for (const [i, j] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      P(
        `size:${i}:${j}`,
        'grip sq mid',
        viewport.screen(W(i ? (i < 0 ? x0 : x1) : (x0 + x1) / 2, j ? (j < 0 ? y0 : y1) : (y0 + y1) / 2, z0)),
        '',
        'Drag to resize. Shift keeps proportions.',
      );
  const tall = !!d.z && !revolved,
    topZ = node.type === 'sketch' && +node.params.h < 0 ? z0 : z1;
  P(
    'high',
    'grip sq top',
    FINGER
      ? along(W((x0 + x1) / 2, (y0 + y1) / 2, topZ), dirOf(node, [0, 0, topZ === z0 ? -1 : 1]), 34)
      : viewport.screen(W((x0 + x1) / 2, (y0 + y1) / 2, topZ)),
    '',
    tall && stretch ? 'Drag to change height. Shift keeps proportions.' : tall ? 'Drag to change height' : 'Drag to resize evenly',
  );
  const g = viewport.px(W(fx, fy, z0)) * 26;
  if (d.x) {
    D('dimx', W((x0 + x1) / 2, fy + sy * g, z0), ext[0], (v: number) => docStore.set(resized(node, b, 0, v)), 'Width');
    D('dimy', W(fx + sx * g, (y0 + y1) / 2, z0), ext[1], (v: number) => docStore.set(resized(node, b, 1, v)), 'Depth');
  }
  if (tall)
    D(
      'dimz',
      W(-sx > 0 ? x1 + g : x0 - g, fy, (z0 + z1) / 2),
      ext[2],
      (v: number) => docStore.set(resized(node, b, 2, v)),
      'Height',
    );
  arrows('turn', b.min, b.max, m, new THREE.Quaternion(...node.q));
}
/**
 * TinkerCAD-style turn arrows round a box: a curved, two-headed arrow round each of its axes. Z's sits at the corner nearest
 * you, X's and Y's arch over the middle of the side faces nearest you. m places the box in the world; q turns its axes.
 */
function arrows(pre: string, mn: V3, mx: V3, m: THREE.Matrix4, q: THREE.Quaternion) {
  const [x0, y0, z0] = mn,
    [x1, y1, z1] = mx,
    ext = [x1 - x0, y1 - y0, z1 - z0],
    W = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m),
    eye = viewport.cam.position.clone().applyMatrix4(m.clone().invert()),
    xc = (x0 + x1) / 2,
    yc = (y0 + y1) / 2,
    zc = (z0 + z1) / 2,
    fx = eye.x < xc ? x0 : x1,
    fy = eye.y < yc ? y0 : y1,
    sx = fx === x0 ? -1 : 1,
    sy = fy === y0 ? -1 : 1,
    mid = W(xc, yc, zc),
    px = viewport.px(mid);
  if (Math.max(...ext) / px < 34) return; // too small on screen for arrows
  const gap = px * (FINGER ? 26 : 18),
    dir = (d: V3) => new THREE.Vector3(...d).applyQuaternion(q).normalize(),
    X = dir([1, 0, 0]),
    Y = dir([0, 1, 0]),
    Z = dir([0, 0, 1]);
  // Z's arrow stands well off the corner, so grabbing its middle never catches the corner's resize handle
  arcGrip(`${pre}:2`, { c: W(xc, yc, z0), u: X, v: Y, w: Z, R: Math.hypot(ext[0], ext[1]) / 2 + gap * 1.7, ax: 2 }, Math.atan2(sy, sx), 'Turn around Z');
  arcGrip(`${pre}:0`, { c: W(fx, yc, zc), u: Y, v: Z, w: X, R: ext[2] / 2 + gap * 1.4, ax: 0 }, Math.PI / 2, 'Turn around X');
  arcGrip(`${pre}:1`, { c: W(xc, fy, zc), u: Z, v: X, w: Y, R: ext[2] / 2 + gap * 1.4, ax: 1 }, 0, 'Turn around Y');
}
/** Handles round several picked parts at once: resize them all evenly from a corner or the top, and turn them together. */
export function many(l: Node[], P: any) {
  if (l.some(node => node.locked)) return;
  const b = boundsAll(l);
  if (b.isEmpty()) return;
  const { min, max } = b,
    tip = 'Drag to resize them all evenly. Alt resizes from the middle.';
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    P(`all:${i}:${j}`, 'grip sq', viewport.screen(new THREE.Vector3(i < 0 ? min.x : max.x, j < 0 ? min.y : max.y, min.z)), '', tip);
  const top = new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, max.z);
  P('alltop', 'grip sq top', FINGER ? along(top, new THREE.Vector3(0, 0, 1), 34) : viewport.screen(top), '', 'Drag to resize them all evenly');
  arrows('spin', toV3(min), toV3(max), new THREE.Matrix4(), new THREE.Quaternion());
}
type Arc = typeof pointer.arcs extends Map<string, infer A> ? A : never;
/**
 * One curved turn arrow: a stretch of the circle the part turns on, about 110 pixels long, drawn in perspective with a head at each
 * end. Only the arrow itself takes the pointer, so the view behind it can still be dragged.
 */
function arcGrip(key: string, arc: Arc, mid: number, title: string) {
  KEEP.add(key);
  pointer.arcs.set(key, arc);
  let e = els.get(key);
  if (!e) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = 'arcgrip';
    e = b;
    e.dataset.k = key;
    e.innerHTML = '<svg><path class="hit"/><path class="under"/><path class="line"/><path class="heads"/></svg>';
    e.addEventListener('pointerdown', ev => grab(ev, key));
    hud().append(e);
    els.set(key, e);
  }
  const tip = title + '. On the inner ring it snaps to 15°; move out to the outer ring for single degrees. Shift for single degrees anywhere.';
  if (e.title !== tip) {
    e.title = tip;
    e.setAttribute('aria-label', title);
  }
  // about 110 pixels of arrow whatever the part's size, as TinkerCAD keeps them
  const span = Math.min(1.6, Math.max(0.5, (110 * viewport.px(arc.c)) / arc.R)),
    pts: { x: number; y: number }[] = [];
  let ok = true;
  for (let k = 0; k <= 28; k++) {
    const t = mid - span / 2 + (span * k) / 28,
      s = viewport.screen(
        arc.c
          .clone()
          .addScaledVector(arc.u, arc.R * Math.cos(t))
          .addScaledVector(arc.v, arc.R * Math.sin(t)),
      );
    ok &&= s.ok;
    pts.push(s);
  }
  const len = Math.hypot(pts[28].x - pts[0].x, pts[28].y - pts[0].y);
  e.hidden = !ok || len < 18; // seen edge-on and tiny: nothing useful to grab
  if (e.hidden) return;
  const d = 'M' + pts.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L'),
    head = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1,
        dx = (b.x - a.x) / l,
        dy = (b.y - a.y) / l,
        s = FINGER ? 9 : 7;
      return `M${(b.x + dx * s).toFixed(1)} ${(b.y + dy * s).toFixed(1)}L${(b.x - dy * s).toFixed(1)} ${(b.y + dx * s).toFixed(1)}L${(b.x + dy * s).toFixed(1)} ${(b.y - dx * s).toFixed(1)}Z`;
    };
  const [hit, under, line, heads] = e.querySelectorAll('path');
  hit.setAttribute('d', d);
  under.setAttribute('d', d);
  line.setAttribute('d', d);
  heads.setAttribute('d', head(pts[2], pts[0]) + head(pts[26], pts[28]));
  e.classList.toggle('on', pointer.drag !== null && pointer.turning === key);
}
/** Change one overall size of whatever is picked. Plain shapes stretch that way; bundles and groups scale evenly. */
export function setSize(axis: number, v: number) {
  const l = docStore.picked;
  if (!l.length) return;
  if (!(v > 0.001)) {
    toast('Sizes must be more than zero.', 'bad');
    return;
  }
  const node = l[0],
    built = docStore.built.get(node.id);
  if (l.length === 1 && built && SHAPES[node.type]['xyz'[axis] as 'x']) {
    docStore.set(resized(node, built, axis, v));
    return;
  }
  const B = boundsAll(l),
    old = B.getSize(new THREE.Vector3()).toArray()[axis],
    k = v / old,
    c = B.getCenter(new THREE.Vector3()).setZ(B.min.z);
  if (!isFinite(k)) return;
  docStore.set(
    docStore.patchAll(node => ({
      ...scaleNode(node, k),
      pos: tidy3(toV3(new THREE.Vector3(...node.pos).sub(c).multiplyScalar(k).add(c))),
    })),
  );
}
/** Size labels round the whole selection, for groups and bundles that have no handles of their own. */
export function overall(l: Node[], D: any) {
  const b = boundsAll(l);
  if (b.isEmpty()) return;
  const e = viewport.cam.position,
    fy = e.y < (b.min.y + b.max.y) / 2 ? -1 : 1,
    fx = e.x < (b.min.x + b.max.x) / 2 ? -1 : 1,
    Y = fy < 0 ? b.min.y : b.max.y,
    X = fx < 0 ? b.min.x : b.max.x,
    g = viewport.px(new THREE.Vector3(X, Y, b.min.z)) * 26,
    c = b.getCenter(new THREE.Vector3()),
    s = b.getSize(new THREE.Vector3());
  D('dimx', new THREE.Vector3(c.x, Y + fy * g, b.min.z), s.x, (v: number) => setSize(0, v), 'Width, scales evenly');
  D('dimy', new THREE.Vector3(X + fx * g, c.y, b.min.z), s.y, (v: number) => setSize(1, v), 'Depth, scales evenly');
  D(
    'dimz',
    new THREE.Vector3(fx < 0 ? b.max.x + g : b.min.x - g, Y, c.z),
    s.z,
    (v: number) => setSize(2, v),
    'Height, scales evenly',
  );
}
