// The ruler: a line between two points with marks along it, and the guides that show where a dragged part lines up.
import * as THREE from 'three';
import { FINGER, hud, snapPoint, toast } from '../tools';
import { css, viewport } from '../view';
import { pointer } from './state';
import type { Built, Node, V3 } from '../../shared/types';
import { icon } from '../icons';
import { docStore, boundsAll, tidy3, toV3, snap, tidy } from '../store';
import { SHAPES } from '../../kernel/shapes';

// ---------- the ruler ----------
export function guides(lines: [THREE.Vector3, THREE.Vector3][]) {
  if (!lines.length) {
    pointer.svg?.remove();
    pointer.svg = null;
    return;
  }
  if (!pointer.svg) {
    pointer.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    pointer.svg.classList.add('guides');
    hud().prepend(pointer.svg);
  }
  pointer.svg.innerHTML = lines
    .map(([a, b]) => {
      const p = viewport.screen(a),
        q = viewport.screen(b);
      return p.ok && q.ok ? `<path d="M${p.x} ${p.y}L${q.x} ${q.y}"/>` : '';
    })
    .join('');
}
/** Shows how far the selection is from the ruler's corner. Every number can be typed over. */
export function ruled(l: Node[], P: any, D: any) {
  const [rx, ry, rz] = docStore.ruler!;
  P(
    'rule',
    'grip rule',
    viewport.screen(new THREE.Vector3(rx, ry, rz)),
    icon('paw'),
    'Drag to move the ruler. Click to put it away.',
  );
  if (!l.length || docStore.op || docStore.sub) {
    guides([]);
    return;
  }
  const b = boundsAll(l),
    m = b.min,
    c = b.getCenter(new THREE.Vector3()),
    W = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z),
    go = (a: number, at: number, zero: number) => (v: number) => {
      const d: V3 = [0, 0, 0];
      d[a] = zero + v - at;
      docStore.set(
        docStore.patchAll(node =>
          node.locked ? null : { pos: tidy3([node.pos[0] + d[0], node.pos[1] + d[1], node.pos[2] + d[2]]) },
        ),
      );
    };
  const L: [THREE.Vector3, THREE.Vector3][] = [];
  if (Math.abs(m.x - rx) > 1e-4) L.push([W(rx, c.y, rz), W(m.x, c.y, rz)]);
  if (Math.abs(m.y - ry) > 1e-4) L.push([W(c.x, ry, rz), W(c.x, m.y, rz)]);
  if (Math.abs(m.z - rz) > 1e-4) L.push([W(m.x, m.y, rz), W(m.x, m.y, m.z)]);
  guides(L);
  D('dimgx', W((rx + m.x) / 2, c.y, rz), m.x - rx, go(0, m.x, rx), 'Distance across from the ruler');
  D('dimgy', W(c.x, (ry + m.y) / 2, rz), m.y - ry, go(1, m.y, ry), 'Distance back from the ruler');
  if (Math.abs(m.z - rz) > 1e-4)
    D('dimgz', W(m.x, m.y, (rz + m.z) / 2), m.z - rz, go(2, m.z, rz), 'Height above the ruler');
}
/** Draws the ruler between its two points, redrawing only when something it shows has changed. */
export function drawRuler() {
  const k = docStore.ruler
    ? docStore.ruler.join() + docStore.doc.units + docStore.doc.mat + css('--belly') + css('--deep')
    : '';
  if (k === pointer.ruleKey) return;
  pointer.ruleKey = k;
  if (pointer.ruleMesh) {
    viewport.overlay.remove(pointer.ruleMesh);
    pointer.ruleMesh = null;
  }
  if (!docStore.ruler) {
    viewport.draw();
    return;
  }
  const g = new THREE.Group(),
    inch = docStore.doc.units === 'in',
    u = inch ? 25.4 : 10,
    n = Math.max(3, Math.min(30, Math.round((docStore.doc.mat * 0.6) / u))),
    L = n * u,
    H = inch ? 9 : 8,
    K = Math.min(14, 4096 / L),
    canvas = document.createElement('canvas');
  canvas.width = Math.round(L * K);
  canvas.height = Math.round(H * K);
  const x = canvas.getContext('2d')!;
  x.fillStyle = css('--bean');
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.fillStyle = x.strokeStyle = css('--deep');
  x.lineWidth = Math.max(1.5, K * 0.16);
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  x.font = `600 ${K * 3}px "Fredoka Variable", sans-serif`;
  const sub = inch ? 8 : 10;
  for (let i = 0; i <= n * sub; i++) {
    const X = ((i * u) / sub) * K,
      big = i % sub === 0,
      h = big ? 0.62 : i % (sub / 2) === 0 ? 0.4 : 0.24;
    x.beginPath();
    x.moveTo(X, 0);
    x.lineTo(X, canvas.height * h);
    x.stroke();
    if (big && i < n * sub) {
      const v = inch || docStore.doc.units === 'cm' ? i / sub : (i / sub) * 10;
      x.fillText(i ? String(v) : `0 ${docStore.doc.units}`, X + K * 0.7, canvas.height * 0.9);
    }
  }
  x.lineWidth *= 2;
  x.strokeRect(0, 0, canvas.width, canvas.height);
  const tx = new THREE.CanvasTexture(canvas);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  const mk = () =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(L, H),
        new THREE.MeshBasicMaterial({
          map: tx,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      ),
    mesh = mk(),
    b = mk();
  mesh.position.set(L / 2, -H / 2, 0.05);
  b.scale.y = -1;
  b.rotation.z = Math.PI / 2;
  b.position.set(-H / 2, L / 2, 0.05);
  g.add(mesh, b);
  g.position.set(...docStore.ruler);
  viewport.overlay.add(g);
  pointer.ruleMesh = g;
  viewport.draw();
}
export const rulerSpot = (x: number, y: number): V3 | null => {
  const s = snapPoint(x, y);
  if (s?.what) return tidy3(toV3(s.p));
  const h = viewport.pick(x, y),
    p = h?.point ?? viewport.onPlane(x, y, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  return p ? tidy3([snap(p.x), snap(p.y), h ? p.z : 0]) : null;
};
export function lift(l: Node[], P: any) {
  if (l.some(node => node.locked)) return;
  const b = boundsAll(l);
  if (b.isEmpty()) return;
  const c = b.getCenter(new THREE.Vector3()).setZ(b.max.z),
    s = viewport.screen(c);
  let y = s.y; // float clear of the part, whatever the angle
  for (const X of [b.min.x, b.max.x])
    for (const Y of [b.min.y, b.max.y]) y = Math.min(y, viewport.screen(new THREE.Vector3(X, Y, b.max.z)).y);
  P('lift', 'grip lift', { ...s, y: Math.max(22, y - (FINGER ? 72 : 32)) }, icon('paw'), 'Drag to lift or lower');
}
/** New document with one size changed, keeping the near side where it is. */
export function resized(node: Node, built: Built, axis: number, v: number): any {
  if (!(v > 0.001)) {
    toast('Sizes must be more than zero.', 'bad');
    return docStore.doc;
  }
  const k = SHAPES[node.type]['xyz'[axis] as 'x'],
    old = built.max[axis] - built.min[axis];
  if (!k) return docStore.doc;
  return docStore.patch(node.id, { params: { ...node.params, [k]: grown(node, k, old, v) } });
}
export const grown = (node: Node, k: string, old: number, v: number) => {
  const p = +node.params[k];
  if (node.type === 'sketch') return tidy(Math.sign(p || 1) * Math.max(0.01, v - (old - Math.abs(p))));
  return tidy(Math.max(0.01, Math.abs(p - old) < 0.02 ? v : node.steps.length ? p + v - old : (p * v) / old));
};
