// Small mesh helpers for the 3D parts: boxes, axial bodies, placing and turning about the vertical.
import type { V3 } from '../../shared/types';
import { revolve, newMesh, M } from '../tube3d';

// ---------- small mesh helpers ----------
export function box(mesh: M, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const b = mesh.v.length / 3;
  for (const [x, y, z] of [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ])
    mesh.v.push(x, y, z);
  for (const t of [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ])
    mesh.t.push(b + t[0], b + t[1], b + t[2]);
}
/** A turned body lying along x: profile is (radius, position along the axis). */
export function axial(mesh: M, prof: [number, number][], cx: number, cz: number, seg = 24) {
  const t = newMesh();
  revolve(t, prof, seg);
  const b = mesh.v.length / 3;
  for (let i = 0; i < t.v.length; i += 3) mesh.v.push(t.v[i + 2] + cx, t.v[i], t.v[i + 1] + cz);
  for (const i of t.t) mesh.t.push(b + i);
}
export const addPlaced = (mesh: M, x: number, y: number, z: number, f: (q: M) => void) => {
  const t = newMesh();
  f(t);
  const b = mesh.v.length / 3;
  for (let i = 0; i < t.v.length; i += 3) mesh.v.push(t.v[i] + x, t.v[i + 1] + y, t.v[i + 2] + z);
  for (const i of t.t) mesh.t.push(b + i);
};
export function turn(mesh: M, deg: number) {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  for (let i = 0; i < mesh.v.length; i += 3) {
    const x = mesh.v[i],
      y = mesh.v[i + 1];
    mesh.v[i] = x * c - y * s;
    mesh.v[i + 1] = x * s + y * c;
  }
}
export const turnP = (p: V3, deg: number): V3 => {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};
