// Dragging new shapes off the shelf onto the mat, and adding a shape where there's room.
import * as THREE from 'three';
import { viewport } from '../view';
import { tidy3, toV3, snap, docStore, make, bounds } from '../store';
import type { Node, Quat } from '../../shared/types';
import { SHAPES } from '../../kernel/shapes';
import { begin, moods } from '../tools';

// ---------- dragging new shapes off the shelf ----------
export const UP = new THREE.Vector3(0, 0, 1);
/** Where a new shape lands: on whatever face is under the pointer, or on the mat. */
export function landing(x: number, y: number, node: Node, skip: string[]): Partial<Node> | null {
  const h = viewport.pick(x, y, skip);
  if (h && h.normal.length()) {
    const q = new THREE.Quaternion().setFromUnitVectors(UP, h.normal),
      flatTop = h.normal.z > 0.999,
      p = h.point;
    return {
      pos: tidy3(
        toV3(
          (flatTop ? new THREE.Vector3(snap(p.x), snap(p.y), p.z) : p.clone()).addScaledVector(
            h.normal,
            SHAPES[node.type].sink ? -(+node.params.h || 0) : 0,
          ),
        ),
      ),
      q: [q.x, q.y, q.z, q.w] as Quat,
    };
  }
  const p = viewport.onPlane(x, y, new THREE.Vector3(), UP);
  if (!p || Math.abs(p.x) > 5000 || Math.abs(p.y) > 5000) return null;
  const built = docStore.built.get(node.id),
    w = built ? (built.max[0] - built.min[0]) / 2 : 0,
    d = built ? (built.max[1] - built.min[1]) / 2 : 0;
  return { pos: tidy3([snap(p.x - w) + w, snap(p.y - d) + d, 0]), q: [0, 0, 0, 1] };
}
/** Drags a new shape from the shelf onto the mat, dropping it where the pointer lets go. */

export function shelfDrag(e: PointerEvent, type: string, hole: boolean) {
  if (e.button) return;
  if (docStore.op) docStore.endOp(true);
  const node = make(type, {}, hole ? { hole } : {});
  let on = false;
  (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
  begin(e, {
    go: (x, y, ev) => {
      const under = document.elementFromPoint(ev.clientX, ev.clientY),
        over = under === viewport.el || !!under?.closest('#hud'),
        p = over && landing(x, y, node, [node.id]);
      if (!p) {
        if (on) {
          docStore.revert();
          on = false;
        }
        return;
      }
      if (!on) {
        on = true;
        docStore.sub = null;
        docStore.sel = [node.id];
        docStore.live({ ...docStore.doc, nodes: [...docStore.doc.nodes, { ...node, ...p }] });
      } else docStore.live(docStore.patch(node.id, p));
    },
    end: m => {
      if (on) {
        docStore.commit();
        moods.forEach(f => f('happy'));
      } else if (!m) addShape(type, {}, hole ? { hole } : {});
    },
  });
}
/** Click or command: put a shape in the first free spot near the middle of the mat. */

export function addShape(type: string, params: Record<string, any> = {}, x: Partial<Node> = {}): Node {
  const node = make(type, params, x),
    P = node.params,
    M = type === 'hinge' ? 0 : +P.m * 2.1 || 0,
    w = +P.w || M || +P.size * String(P.text ?? '').length * 0.8 || (+P.module || 0) * (+P.teeth + 2) || 20,
    d = type === 'hinge' ? +P.d * 2 : +P.d || +P.w || M || +P.size || w,
    taken = docStore.doc.nodes.filter(node => !node.hidden).map(bounds);
  if (!x.pos) {
    const free = (a: number, b: number) =>
      !taken.some(
        t => a + w / 2 + 2 > t.min.x && a - w / 2 - 2 < t.max.x && b + d / 2 + 2 > t.min.y && b - d / 2 - 2 < t.max.y,
      );
    const s = Math.max(10, docStore.doc.snap);
    let spot: [number, number] = [0, 0];
    out: for (let r = 0; r < 14; r++)
      for (let i = 0; i < Math.max(1, r * 8); i++) {
        const a = (i / Math.max(1, r * 8)) * Math.PI * 2 - Math.PI / 2,
          px = Math.round((r * s * Math.cos(a)) / s) * s,
          py = Math.round((r * s * Math.sin(a)) / s) * s;
        if (free(px, py)) {
          spot = [px, py];
          break out;
        }
      }
    node.pos = [spot[0], spot[1], 0];
  }
  docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, node] });
  docStore.select([node.id]);
  moods.forEach(f => f('happy'));
  if (SHAPES[type].suit)
    void docStore.settled().then(() => {
      const built = docStore.built.get(node.id);
      if (built && Math.max(...built.max.map((v, i) => v - built.min[i])) > 110) viewport.fit(docStore.sel);
    });
  return node;
}
