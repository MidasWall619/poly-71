// Everything you can do with the pointer: pick, drag, resize, turn, push/pull, round, measure.
// Handles and size labels are HTML sitting over the 3D view, so they stay crisp, big enough to grab, and typeable.
import * as THREE from 'three';
import { closeMotion, motionShowing } from './motion';
import {
  docStore,
  matrixOf,
  tied,
  cloneAll,
  bounds,
  boundsAll,
  snap,
  tidy3,
  toV3,
  turn,
  scaleNode,
  attach,
  fmt,
  onPlate,
} from './store';
import { viewport, css } from './view';
import { SHAPES } from '../kernel/shapes';
import type { Node, V3, Quat } from '../shared/types';
import { sketcher } from './sketchmode';
import { pointer, type Drag } from './tools/state';
import { arrow, beginOp, setOp } from './tools/ops';
import { layout, sizeOf } from './tools/overlay';
import { grown, rulerSpot } from './tools/ruler';
import { jointClick, jointHover } from './joints';

/** Things to tell when a message is shown, so the critter can look happy or worried. */
export const moods: ((k: 'happy' | 'oops') => void)[] = [];
/** Shows a short message at the bottom of the screen. kind 'bad' for something that went wrong. */
export const toast = (m: string, kind: 'info' | 'bad' = 'info') => {
  moods.forEach(f => f(kind === 'bad' ? 'oops' : 'happy'));
  const t = document.getElementById('toast')!;
  t.textContent = m;
  t.className = 'on ' + kind;
  clearTimeout((t as any).k);
  (t as any).k = setTimeout(() => (t.className = ''), Math.max(2600, m.length * 55));
};
export const FINGER = matchMedia('(pointer:coarse)').matches; // fingers need the middle of a part free to grab
export const hud = () => document.getElementById('hud')!;
export const vec = (a: V3) => new THREE.Vector3(...a);
export const dirOf = (node: Node, d: V3) =>
  vec(d)
    .applyQuaternion(new THREE.Quaternion(...node.q))
    .normalize();

docStore.endOp = keep => {
  const o = docStore.op;
  if (!o) return;
  const t = o.target,
    id = o.id;
  docStore.op = null;
  pointer.opRefs = null;
  pointer.opSub = null;
  pointer.op0 = null;
  docStore.sub = null;
  const built = docStore.built.get(id),
    bad = o.kind !== 'height' && built?.errors[o.stepIdx];
  if (!keep || bad) {
    if (bad && keep) toast(bad, 'bad');
    docStore.revert();
    docStore.sel = docStore.sel.filter(i => docStore.node(i));
    docStore.ping();
    return;
  }
  if (t && docStore.node(t)) {
    const g = attach(id, t);
    if (g) docStore.sel = [g];
  }
  docStore.commit();
  docStore.ping();
};
// ---------- dragging ----------

const local = (e: { clientX: number; clientY: number }) => {
  const r = viewport.el.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top] as [number, number];
};
export function begin(e: PointerEvent, d: Omit<Drag, 'x' | 'y' | 'moved'>) {
  const [x, y] = local(e);
  pointer.drag = { ...d, x, y, moved: false };
  viewport.orbit.enabled = false;
  document.body.classList.add('dragging');
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId || !pointer.drag) return;
    const [a, b] = local(ev);
    if (!pointer.drag.moved && Math.hypot(a - pointer.drag.x, b - pointer.drag.y) < 4) return;
    pointer.drag.moved = true;
    pointer.drag.go(a, b, ev);
    viewport.draw();
  };
  const extra = (ev: PointerEvent) => {
    if (ev.pointerId === e.pointerId || e.pointerType !== 'touch') return;
    up(new PointerEvent('pointercancel', { pointerId: e.pointerId }));
  };
  addEventListener('pointerdown', extra, true); // a second finger means zoom, not drag: put everything back
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointerdown', extra, true);
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    const d0 = pointer.drag;
    pointer.drag = null;
    pointer.label = null;
    viewport.orbit.enabled = true;
    document.body.classList.remove('dragging');
    if (ev.type === 'pointercancel') {
      document.querySelectorAll('.marquee').forEach(m => m.remove());
      if (docStore.op) docStore.endOp(false);
      else docStore.revert();
    } else d0?.end?.(d0.moved);
    docStore.ping();
    viewport.draw();
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}
export function grab(e: PointerEvent, key: string) {
  if (e.button) return;
  if (motionShowing()) closeMotion();
  e.preventDefault();
  e.stopPropagation();
  (document.activeElement as HTMLElement)?.blur?.();
  const [x0, y0] = local(e),
    [k, a, b] = key.split(':'),
    l = docStore.picked,
    start = docStore.doc;
  const nodes0 = new Map(l.map(node => [node.id, node]));
  const each = (f: (node: Node) => Partial<Node>) =>
      docStore.live({
        ...start,
        nodes: start.nodes.map(node => (nodes0.has(node.id) ? { ...node, ...f(node) } : node)),
      }),
    done = (m: boolean) => {
      if (m) docStore.commit();
      else click(x0, y0, e);
    }; // a click that isn't a drag goes through to the part
  if (k === 'rule') {
    begin(e, {
      go: (x, y) => {
        const p = rulerSpot(x, y);
        if (p) {
          docStore.ruler = p;
          docStore.ping();
        }
      },
      end: m => {
        if (!m) {
          docStore.ruler = null;
          toast('Ruler put away.');
        }
        docStore.ping();
      },
    });
    return;
  }
  if (k === 'arrow') {
    const node = docStore.op ? null : docStore.node(docStore.sub!.id)!,
      edge = docStore.op ? docStore.op.kind === 'round' || docStore.op.kind === 'bevel' : docStore.sub!.kind === 'edge';
    let o = docStore.op,
      v0 = 0;
    const ar = o ? { at: vec(o.at), dir: vec(o.dir) } : arrow(node!, docStore.built.get(node!.id)!, docStore.sub!)!,
      t0 = viewport.onLine(x0, y0, ar.at, ar.dir) ?? 0;
    if (o) v0 = edge && o.kind === 'bevel' ? -o.v : o.v;
    begin(e, {
      go: (x, y) => {
        let t = viewport.onLine(x, y, ar.at, ar.dir);
        t = t === null ? (y0 - y) * viewport.px(ar.at) : t - t0;
        if (edge) t = -t;
        const v = snap(v0 + t, docStore.doc.snap ? Math.min(docStore.doc.snap, edge ? 0.5 : docStore.doc.snap) : 0);
        if (!o) {
          if (!v) return;
          if (!beginOp(edge ? (v > 0 ? 'round' : 'bevel') : 'push', v)) return;
          o = docStore.op;
        }
        if (edge) setOp(Math.abs(v), v >= 0 ? 'round' : 'bevel');
        else setOp(v);
      },
      end: m => {
        if (!m && !docStore.op) click(x0, y0, e);
      },
    });
    return;
  }
  if (k === 'lift') {
    const bb = boundsAll(l),
      c = bb.getCenter(new THREE.Vector3()).setZ(bb.max.z),
      up = new THREE.Vector3(0, 0, 1),
      t0 = viewport.onLine(x0, y0, c, up) ?? 0,
      z0 = bb.min.z;
    begin(e, {
      go: (x, y) => {
        const t = viewport.onLine(x, y, c, up);
        if (t === null) return;
        const z = snap(z0 + t - t0),
          d = z - z0;
        each(node => ({ pos: tidy3([node.pos[0], node.pos[1], node.pos[2] + d]) }));
        pointer.label = { text: `${fmt(z)} ${docStore.doc.units} up`, at: c.clone().setZ(bb.max.z + d) };
      },
      end: done,
    });
    return;
  }
  if (k === 'all' || k === 'alltop') {
    // several parts at once: all grow or shrink evenly about one point, keeping their places relative to each other
    const bb = boundsAll(l),
      size = bb.getSize(new THREE.Vector3()),
      sx = k === 'all' ? +a : 0,
      sy = k === 'all' ? +b : 0,
      flat = new THREE.Vector3(0, 0, 1),
      foot = new THREE.Vector3(bb.min.x, bb.min.y, bb.min.z),
      top = new THREE.Vector3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z),
      g = k === 'all' ? viewport.onPlane(x0, y0, foot, flat) : null,
      t0 = k === 'alltop' ? (viewport.onLine(x0, y0, top, flat) ?? 0) : 0;
    if (k === 'all' && !g) return;
    begin(e, {
      go: (x, y, ev) => {
        let r: number;
        if (k === 'alltop') {
          const t = viewport.onLine(x, y, top, flat);
          if (t === null) return;
          r = Math.max(docStore.doc.snap || 0.1, snap(size.z + t - t0)) / size.z;
        } else {
          const p = viewport.onPlane(x, y, foot, flat);
          if (!p) return;
          const m = ev.altKey ? 2 : 1,
            w = Math.max(docStore.doc.snap || 0.1, snap(size.x + (p.x - g!.x) * sx * m)),
            h = Math.max(docStore.doc.snap || 0.1, snap(size.y + (p.y - g!.y) * sy * m));
          r = Math.abs(w / size.x - 1) > Math.abs(h / size.y - 1) ? w / size.x : h / size.y;
        }
        if (!(r > 0) || !isFinite(r)) return;
        const A = new THREE.Vector3(
          k === 'alltop' || ev.altKey ? (bb.min.x + bb.max.x) / 2 : sx < 0 ? bb.max.x : bb.min.x,
          k === 'alltop' || ev.altKey ? (bb.min.y + bb.max.y) / 2 : sy < 0 ? bb.max.y : bb.min.y,
          bb.min.z,
        );
        each(node => ({
          ...scaleNode(node, r),
          pos: tidy3(toV3(new THREE.Vector3(...node.pos).sub(A).multiplyScalar(r).add(A))),
        }));
        pointer.label = {
          text: `${fmt(size.x * r)} × ${fmt(size.y * r)} × ${fmt(size.z * r)} ${docStore.doc.units}, ${+(r * 100).toFixed(1)}%`,
          at: top.clone().setZ(bb.min.z + size.z * r),
        };
      },
      end: done,
    });
    return;
  }
  if (k === 'turn' || k === 'spin') {
    turnDrag(e, key, x0, y0, (d: number) => {
      const ax = [0, 0, 0] as V3;
      ax[+a] = 1;
      if (k === 'turn') {
        const n = l[0];
        each(node => onPlate(node, { ...node, ...turn(n, ax, d) }));
        return;
      }
      // several parts turn together round the arrow's axis, and land back on the plate if they were sitting on it
      const arc = pointer.arcs.get(key)!,
        r = new THREE.Quaternion().setFromAxisAngle(arc.w, (d * Math.PI) / 180),
        moved = l.map(node => {
          const q = r.clone().multiply(new THREE.Quaternion(...node.q)).normalize();
          return {
            ...node,
            q: [q.x, q.y, q.z, q.w] as Quat,
            pos: tidy3(toV3(new THREE.Vector3(...node.pos).sub(arc.c).applyQuaternion(r).add(arc.c))),
          };
        }),
        was = boundsAll(l).min.z,
        dz = Math.abs(was) <= 0.01 ? boundsAll(moved).min.z : 0,
        by = new Map(moved.map(node => [node.id, node]));
      each(node => {
        const m = by.get(node.id)!;
        return { q: m.q, pos: tidy3([m.pos[0], m.pos[1], m.pos[2] - dz]) };
      });
    }, done);
    return;
  }
  const n = l[0],
    q = sizeOf(n)!;
  if (!q) return;
  const { b: B, ext } = q,
    m = matrixOf(n),
    inv = m.clone().invert(),
    W = (p: THREE.Vector3) => p.applyMatrix4(m);
  // a whole-number even scale of node n about the local point A, which stays put
  const evenly = (r: number, A: THREE.Vector3) => {
    const node = scaleNode(n, r),
      sh = A.clone()
        .multiplyScalar(1 - r)
        .applyQuaternion(new THREE.Quaternion(...n.q));
    return { params: node.params, steps: node.steps, pos: tidy3([n.pos[0] + sh.x, n.pos[1] + sh.y, n.pos[2] + sh.z]) };
  };
  if (k === 'high') {
    const d = SHAPES[n.type],
      tall = !!d.z && n.params.op !== 'revolve',
      neg = n.type === 'sketch' && +n.params.h < 0,
      top = W(new THREE.Vector3((B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2, neg ? B.min[2] : B.max[2])),
      up = dirOf(n, [0, 0, neg ? -1 : 1]),
      t0 = viewport.onLine(x0, y0, top, up) ?? 0,
      foot = new THREE.Vector3((B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2, neg ? B.max[2] : B.min[2]);
    begin(e, {
      go: (x, y, ev) => {
        const t = viewport.onLine(x, y, top, up);
        if (t === null) return;
        const h = Math.max(docStore.doc.snap || 0.1, snap(ext[2] + t - t0)),
          even = !tall || ev.shiftKey;
        if (even) each(() => evenly(h / ext[2], foot));
        else each(() => ({ params: { ...n.params, [d.z!]: grown(n, d.z!, ext[2], h) } }));
        pointer.label = {
          text: even
            ? `${fmt(h)} ${docStore.doc.units} high, ${+((h / ext[2]) * 100).toFixed(1)}%`
            : `${fmt(h)} ${docStore.doc.units}`,
          at: top.clone().addScaledVector(up, h - ext[2]),
        };
      },
      end: done,
    });
    return;
  }
  if (k === 'size') {
    const sx = +a,
      sy = +b,
      d = SHAPES[n.type],
      o = W(new THREE.Vector3(0, 0, B.min[2])),
      nz = dirOf(n, [0, 0, 1]),
      g = viewport.onPlane(x0, y0, o, nz)?.applyMatrix4(inv);
    if (!g) return;
    const hx = sx < 0 ? B.min[0] : B.max[0],
      hy = sy < 0 ? B.min[1] : B.max[1],
      gx = g.x - hx,
      gy = g.y - hy;
    begin(e, {
      go: (x, y, ev) => {
        const p = viewport.onPlane(x, y, o, nz)?.applyMatrix4(inv);
        if (!p) return;
        const mid = ev.altKey ? 2 : 1,
          min = docStore.doc.snap || 0.1;
        let dx = sx ? (p.x - gx - hx) * sx * mid : 0,
          dy = sy ? (p.y - gy - hy) * sy * mid : 0;
        let w = sx ? Math.max(min, snap(ext[0] + dx)) : ext[0],
          h = sy ? Math.max(min, snap(ext[1] + dy)) : ext[1];
        const same = d.x === d.y,
          scaled = !d.x; // no width of its own: always even, in all three directions
        if (same || scaled || ev.shiftKey) {
          const r =
            sx && sy
              ? Math.abs(w / ext[0] - 1) > Math.abs(h / ext[1] - 1)
                ? w / ext[0]
                : h / ext[1]
              : sx
                ? w / ext[0]
                : h / ext[1];
          w = ext[0] * r;
          h = ext[1] * r;
        }
        const r = w / ext[0],
          sh = (
            mid === 2 ? new THREE.Vector3() : new THREE.Vector3((sx * (w - ext[0])) / 2, (sy * (h - ext[1])) / 2, 0)
          ).applyQuaternion(new THREE.Quaternion(...n.q));
        let params: any,
          steps = n.steps;
        if (scaled || ev.shiftKey) {
          // even in all three directions, about the far corner (or the middle with Alt), its foot staying on the same level
          const A = new THREE.Vector3(
              mid === 2 || !sx ? (B.min[0] + B.max[0]) / 2 : sx < 0 ? B.max[0] : B.min[0],
              mid === 2 || !sy ? (B.min[1] + B.max[1]) / 2 : sy < 0 ? B.max[1] : B.min[1],
              B.min[2],
            ),
            q = evenly(r, A);
          params = q.params;
          steps = q.steps;
          sh.set(q.pos[0] - n.pos[0], q.pos[1] - n.pos[1], q.pos[2] - n.pos[2]);
        } else
          params = {
            ...n.params,
            ...(sx || same ? { [d.x!]: grown(n, d.x!, ext[0], w) } : {}),
            ...(!same && sy ? { [d.y!]: grown(n, d.y!, ext[1], h) } : {}),
          };
        each(() => ({ params, steps, pos: tidy3([n.pos[0] + sh.x, n.pos[1] + sh.y, n.pos[2] + sh.z]) }));
        pointer.label = {
          text:
            `${fmt(w)} × ${fmt(h)} ${docStore.doc.units}` +
            (scaled || ev.shiftKey ? `, ${+(r * 100).toFixed(1)}%` : ''),
          at: viewport.onPlane(x, y, o, nz)!,
        };
      },
      end: done,
    });
    return;
  }
}

/**
 * Dragging a turn arrow, as TinkerCAD does it: a protractor of two rings round the part. On the inner ring the turn snaps to
 * 15°; move out onto the outer ring and it turns by single degrees. Shift turns by single degrees anywhere. Seen edge-on,
 * the turn follows how far the pointer moves sideways.
 */
function turnDrag(e: PointerEvent, key: string, x0: number, y0: number, apply: (deg: number) => void, done: (m: boolean) => void) {
  const arc = pointer.arcs.get(key);
  if (!arc) return;
  const c = arc.c.clone(),
    w = arc.w.clone(),
    u = arc.u.clone(),
    v = w.clone().cross(u),
    R = arc.R,
    // the outer ring sits a good finger's width further out, however small the part is on screen
    Ro = R + Math.max(R * 0.32, viewport.px(c) * (FINGER ? 56 : 40)),
    edge = (R + Ro) / 2,
    view = viewport.cam.position.clone().sub(c).normalize(),
    side = Math.abs(view.dot(w)) < 0.18,
    at = (x: number, y: number) => {
      if (side) return { t: (x - x0) * 0.7, r: 0 };
      const p = viewport.onPlane(x, y, c, w);
      if (!p) return null;
      p.sub(c);
      return { t: (Math.atan2(p.dot(v), p.dot(u)) * 180) / Math.PI, r: Math.hypot(p.dot(u), p.dot(v)) };
    },
    a0 = at(x0, y0)?.t ?? 0,
    P = (t: number, r: number) =>
      c
        .clone()
        .addScaledVector(u, r * Math.cos((t * Math.PI) / 180))
        .addScaledVector(v, r * Math.sin((t * Math.PI) / 180)),
    circle = (r: number, out: number[]) => {
      for (let t = 0; t < 360; t += 3) out.push(...P(t, r).toArray(), ...P(t + 3, r).toArray());
    },
    ring = (d: number, fine: boolean) => {
      if (pointer.ring) viewport.overlay.remove(pointer.ring);
      const g = new THREE.Group(),
        inner: number[] = [],
        outer: number[] = [],
        swept: number[] = [],
        gap = Ro - R;
      // inner ring: a tick every 15°, longer every 45°, pointing in
      circle(R, inner);
      for (let t = 0; t < 360; t += 15) inner.push(...P(t, R - gap * (t % 45 ? 0.22 : 0.4)).toArray(), ...P(t, R).toArray());
      // outer ring: a tick every degree, longer every 5° and 15°, pointing out
      circle(Ro, outer);
      for (let t = 0; t < 360; t++)
        outer.push(...P(t, Ro).toArray(), ...P(t, Ro + gap * (t % 15 ? (t % 5 ? 0.12 : 0.24) : 0.4)).toArray());
      const on = fine ? Ro : R,
        n = Math.max(1, Math.ceil(Math.abs(d) / 3));
      for (let i = 0; i < n; i++) swept.push(...P(a0 + (d * i) / n, on).toArray(), ...P(a0 + (d * (i + 1)) / n, on).toArray());
      swept.push(...c.toArray(), ...P(a0, on).toArray(), ...c.toArray(), ...P(a0 + d, on).toArray());
      const dim = (o: THREE.Object3D) => {
        ((o as any).material as { opacity: number }).opacity = 0.45;
        return o;
      };
      const a = viewport.fatLines(inner, css('--deep'), fine ? 1.2 : 2.4, true),
        b = viewport.fatLines(outer, css('--deep'), fine ? 2 : 1, true);
      g.add(fine ? dim(a) : a, fine ? b : dim(b));
      if (d) g.add(viewport.fatLines(swept, css('--pick'), 4, true));
      pointer.ring = g;
      viewport.overlay.add(g);
    };
  pointer.turning = key;
  pointer.fine = false;
  pointer.rings = [R, Ro];
  ring(0, false);
  begin(e, {
    go: (x, y, ev) => {
      const p = at(x, y);
      if (!p) return;
      let d = ((p.t - a0 + 540) % 360) - 180;
      const fine = ev.shiftKey || (!side && p.r > edge),
        st = fine ? 1 : 15;
      d = Math.round(d / st) * st;
      apply(d);
      pointer.fine = fine;
      ring(d, fine);
      pointer.label = { text: `${d}°`, at: c };
    },
    end: m => {
      if (pointer.ring) viewport.overlay.remove(pointer.ring);
      pointer.ring = null;
      pointer.turning = '';
      done(m);
    },
  });
}

// ---------- the canvas itself ----------
export const meas: { a: V3 | null; b: V3 | null; tmp?: THREE.Object3D } = { a: null, b: null };
export function snapPoint(x: number, y: number): { p: THREE.Vector3; what: string } | null {
  let best: THREE.Vector3 | null = null,
    bd = 12,
    what = '';
  const hit = viewport.pick(x, y),
    p = new THREE.Vector3(),
    eps = (q: THREE.Vector3) => viewport.px(q) * 12;
  for (const node of docStore.doc.nodes) {
    if (node.hidden) continue;
    const built = docStore.built.get(node.id);
    if (!built) continue;
    const m = matrixOf(node);
    const t = (c: V3, w: string) => {
      p.set(...c).applyMatrix4(m);
      const s = viewport.screen(p),
        d = Math.hypot(s.x - x, s.y - y);
      if (d < bd && (w === 'Centre' || !hit || p.distanceTo(viewport.cam.position) < hit.dist + eps(p))) {
        bd = d;
        best = p.clone();
        what = w;
      }
    };
    for (const e of built.edges) {
      if (e.kind !== 'circle' || Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) > 1e-4) {
        t(e.a, 'Corner');
        t(e.b, 'Corner');
        t(e.m, 'Middle');
      }
      if (e.c) t(e.c, 'Centre');
    }
  }
  return best ? { p: best, what } : hit ? { p: hit.point, what: '' } : null;
}

function measureHover(x: number, y: number) {
  const s = snapPoint(x, y);
  if (!pointer.dot) {
    pointer.dot = document.createElement('div');
    pointer.dot.className = 'snapdot';
    hud().append(pointer.dot);
  }
  pointer.dot.hidden = !s;
  if (s) {
    const q = viewport.screen(s.p);
    pointer.dot.style.transform = `translate(${q.x}px,${q.y}px)`;
    pointer.dot.dataset.t = s.what;
  }
  if (meas.a && !meas.b && s) drawMeasure(meas.a, toV3(s.p));
}
function drawMeasure(a: V3, b: V3) {
  if (meas.tmp) viewport.overlay.remove(meas.tmp);
  if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) return;
  meas.tmp = viewport.fatLines([...a, ...b], css('--pick'), 3, true);
  viewport.overlay.add(meas.tmp);
  viewport.draw();
}
/** Removes the measuring line and its reading. */
export function clearMeasure() {
  if (meas.tmp) viewport.overlay.remove(meas.tmp);
  meas.a = meas.b = null;
  meas.tmp = undefined;
  pointer.dot?.remove();
  pointer.dot = null;
  viewport.draw();
}
/** Switches the pointer tool (select, measure, sketch, ruler), ending any change in progress. */
export function setTool(t: typeof docStore.tool) {
  if (docStore.op) docStore.endOp(true);
  if ((docStore.tool === 'measure' && t !== 'measure') || (docStore.tool === 'ruler' && t !== 'ruler')) clearMeasure();
  docStore.tool = t;
  viewport.hover = null;
  viewport.highlight();
  docStore.ping();
}

function click(x: number, y: number, e: PointerEvent) {
  if (motionShowing()) closeMotion(); // picking means editing: the parts go back to the design first
  const h = viewport.pick(x, y);
  if (docStore.op) {
    docStore.endOp(true);
    return;
  }
  const multi = e.shiftKey || e.metaKey || e.ctrlKey;
  if (!h) {
    const only = docStore.sel.length === 1 && viewport.pickEdge(x, y, docStore.sel[0]);
    if (!only) {
      if (!multi) docStore.select([]);
      return;
    }
  }
  const id = h?.id ?? docStore.sel[0],
    on = docStore.sel.length === 1 && docStore.sel[0] === id;
  if (on && docStore.built.get(id)?.wire) return; // lines only: no faces or edges of its own to pick
  if (on && !docStore.node(id)!.locked) {
    const ed = viewport.pickEdge(x, y, id),
      kind = ed ? ('edge' as const) : ('face' as const),
      i = ed ? ed.i : h!.face;
    if (i < 0) {
      toast("This part is a dense mesh, so single faces can't be picked. You can still cut, group and scale it.");
      return;
    }
    const s = docStore.sub;
    if (s && s.kind === kind && multi) {
      const ids = s.ids.includes(i) ? s.ids.filter(k => k !== i) : [...s.ids, i];
      docStore.sub = ids.length ? { ...s, ids } : null;
    } else if (s && s.kind === kind && s.ids.length === 1 && s.ids[0] === i) docStore.sub = null;
    else docStore.sub = { id, kind, ids: [i] };
    viewport.highlight();
    docStore.ping();
    return;
  }
  const whole = tied([id]),
    all = whole.length > 1 && whole.length === docStore.sel.length && whole.every(k => docStore.sel.includes(k)); // a second click reaches past the bundle to the one part
  docStore.select(
    multi
      ? docStore.sel.includes(id)
        ? docStore.sel.filter(k => !whole.includes(k))
        : [...docStore.sel, ...whole]
      : all
        ? [id]
        : whole,
  );
}
function dragMove(e: PointerEvent, x0: number, y0: number, h: { id: string; point: THREE.Vector3 }) {
  if (motionShowing()) closeMotion();
  let start = docStore.doc,
    ids: string[] = [],
    min = new THREE.Vector3(),
    up = new THREE.Vector3(0, 0, 1);
  let first = true;
  begin(e, {
    move: true,
    go: (x, y, ev) => {
      if (first) {
        first = false;
        if (docStore.op) docStore.endOp(true);
        if (!docStore.sel.includes(h.id)) docStore.select(tied([h.id]));
        docStore.sub = null;
        viewport.hover = null;
        start = docStore.doc;
        ids = docStore.sel.filter(i => !docStore.node(i)!.locked);
        if (ev.altKey) {
          const c = cloneAll(docStore.picked);
          docStore.live({ ...docStore.doc, nodes: [...docStore.doc.nodes, ...c] });
          start = docStore.doc;
          ids = c.map(node => node.id);
          docStore.sel = ids;
        }
        min = boundsAll(start.nodes.filter(node => ids.includes(node.id))).min.clone();
        if (!ids.length) toast('This part is locked.');
      }
      const a = viewport.onPlane(x0, y0, h.point, up),
        b = viewport.onPlane(x, y, h.point, up);
      if (!a || !b || b.distanceTo(a) > 4000) return;
      const dx = snap(min.x + b.x - a.x) - min.x,
        dy = snap(min.y + b.y - a.y) - min.y;
      docStore.live({
        ...start,
        nodes: start.nodes.map(node =>
          ids.includes(node.id) ? { ...node, pos: tidy3([node.pos[0] + dx, node.pos[1] + dy, node.pos[2]]) } : node,
        ),
      });
      pointer.label = {
        text: `${fmt(dx)}, ${fmt(dy)} ${docStore.doc.units}`,
        at: h.point.clone().add(new THREE.Vector3(dx, dy, 0)),
      };
    },
    end: m => {
      if (m) docStore.commit();
      else click(x0, y0, e);
    },
  });
}
function marquee(e: PointerEvent, x0: number, y0: number) {
  const box = document.createElement('div');
  box.className = 'marquee';
  hud().append(box);
  let r = [0, 0, 0, 0];
  begin(e, {
    go: (x, y) => {
      r = [Math.min(x, x0), Math.min(y, y0), Math.max(x, x0), Math.max(y, y0)];
      box.style.cssText = `left:${r[0]}px;top:${r[1]}px;width:${r[2] - r[0]}px;height:${r[3] - r[1]}px`;
    },
    end: m => {
      box.remove();
      if (!m) return;
      docStore.select(
        docStore.doc.nodes
          .filter(node => {
            if (node.hidden) return false;
            const c = viewport.screen(bounds(node).getCenter(new THREE.Vector3()));
            return c.x > r[0] && c.x < r[2] && c.y > r[1] && c.y < r[3];
          })
          .map(node => node.id),
      );
    },
  });
}

/** Two fingers zoom and slide while sketching, where one finger draws. */
const pinch = {
  on: false,
  at: new Map<number, [number, number]>(),
  start() {
    this.on = true;
    viewport.orbit.enabled = false;
    this.at.clear();
  },
  move(e: PointerEvent, x: number, y: number): boolean {
    if (!this.on) return false;
    const b = [...this.at.entries()].find(([k]) => k !== e.pointerId)?.[1],
      a = this.at.get(e.pointerId);
    this.at.set(e.pointerId, [x, y]);
    if (!a || !b) return true;
    const t = viewport.orbit.target,
      k = Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(12, Math.hypot(x - b[0], y - b[1])),
      s = viewport.px(t),
      off = viewport.cam.position.clone().sub(t).multiplyScalar(k),
      R = new THREE.Vector3().setFromMatrixColumn(viewport.cam.matrix, 0),
      U = new THREE.Vector3().setFromMatrixColumn(viewport.cam.matrix, 1);
    t.addScaledVector(R, (-(x - a[0]) * s) / 2).addScaledVector(U, ((y - a[1]) * s) / 2);
    viewport.cam.position.copy(t).add(off);
    viewport.orbit.update();
    viewport.draw();
    return true;
  },
};
/** Wires the pointer and touch handling to the 3D view: picking, dragging, handles and gestures. Called once. */
export function attachCanvas() {
  const canvas = viewport.el;
  let dn: [number, number] | null = null,
    fingers = 0,
    multi = false;
  const lift = () => {
    fingers = Math.max(0, fingers - 1);
  };
  addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') setTimeout(lift);
  });
  addEventListener('pointercancel', e => {
    if (e.pointerType === 'touch') setTimeout(lift);
  });
  canvas.addEventListener(
    'pointerdown',
    e => {
      const a = document.activeElement as HTMLElement;
      if (a && a !== document.body) a.blur();
      const [x, y] = local(e);
      dn = [x, y];
      if (e.button) return;
      if (e.pointerType === 'touch') {
        multi = ++fingers > 1;
        if (multi) {
          if (docStore.tool === 'sketch') {
            sketcher.drop();
            pinch.start();
          }
          return;
        }
      }
      if (docStore.tool === 'sketch') {
        if (sketcher.down(x, y, e)) viewport.orbit.enabled = false;
        return;
      }
      if (docStore.tool === 'ruler') return;
      if (docStore.tool === 'measure') {
        if (e.pointerType === 'touch') measureHover(x, y);
        return;
      }
      if (docStore.tool === 'joint') {
        if (e.pointerType === 'touch') jointHover(x, y);
        return;
      }
      const h = viewport.pick(x, y);
      if (h && (e.pointerType !== 'touch' || docStore.sel.includes(h.id))) {
        viewport.orbit.enabled = false;
        dragMove(e, x, y, h);
      } else if (e.shiftKey) marquee(e, x, y);
    },
    { capture: true },
  );
  canvas.addEventListener('pointerup', e => {
    const [x, y] = local(e),
      still = dn && Math.hypot(x - dn[0], y - dn[1]) < 4;
    dn = null;
    if (e.button) return;
    if (multi || pinch.on) {
      if (fingers <= 1) {
        multi = false;
        pinch.on = false;
        viewport.orbit.enabled = true;
      }
      return;
    }
    if (docStore.tool === 'sketch') {
      sketcher.up(x, y, e, !!still);
      viewport.orbit.enabled = true;
      return;
    }
    if (!still || pointer.drag) return;
    if (docStore.tool === 'ruler') {
      const p = rulerSpot(x, y);
      if (p) {
        docStore.ruler = p;
        pointer.dot?.remove();
        pointer.dot = null;
        setTool('select');
        toast(
          docStore.sel.length
            ? 'Ruler down. Type over any number to move or resize.'
            : 'Ruler down. Now pick a part to see its distances and sizes.',
        );
      }
      return;
    }
    if (docStore.tool === 'joint') {
      jointClick(x, y);
      return;
    }
    if (docStore.tool === 'measure') {
      const s = snapPoint(x, y);
      if (!s) return;
      if (!meas.a || meas.b) {
        clearMeasure();
        meas.a = toV3(s.p);
      } else {
        meas.b = toV3(s.p);
        drawMeasure(meas.a, meas.b);
      }
      docStore.ping();
      return;
    }
    const h = viewport.pick(x, y);
    if (!h || (e.pointerType === 'touch' && !docStore.sel.includes(h.id))) {
      click(x, y, e);
    }
  });
  canvas.addEventListener('pointermove', e => {
    const [x, y] = local(e);
    if (pinch.move(e, x, y) || multi) return;
    if (docStore.tool === 'sketch') return sketcher.move(x, y, e);
    if (pointer.drag || e.buttons) return;
    if (docStore.tool === 'measure' || docStore.tool === 'ruler') return measureHover(x, y);
    if (docStore.tool === 'joint') return jointHover(x, y);
    let hv: typeof viewport.hover = null;
    const h = viewport.pick(x, y);
    if (docStore.sel.length === 1 && !docStore.op) {
      const id = docStore.sel[0],
        ed = (!h || h.id === id) && viewport.pickEdge(x, y, id);
      if (ed) hv = { id, kind: 'edge', i: ed.i };
      else if (h?.id === id && h.face >= 0) hv = { id, kind: 'face', i: h.face };
    }
    canvas.style.cursor = h ? (hv ? 'pointer' : 'grab') : '';
    if (JSON.stringify(hv) !== JSON.stringify(viewport.hover)) {
      viewport.hover = hv;
      viewport.highlight();
    }
  });
  canvas.addEventListener('dblclick', e => {
    if (docStore.tool === 'sketch') return sketcher.finishChain();
    const [x, y] = local(e),
      h = viewport.pick(x, y),
      node = h && docStore.node(h.id);
    if (node?.type === 'sketch') {
      docStore.sub = null;
      sketcher.edit(node.id);
    }
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  viewport.onFrame.push(layout);
}
