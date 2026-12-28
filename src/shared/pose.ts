// Positions and turns (poses) as parts carry them: pos plus a quaternion q = [x, y, z, w]. Plain maths, no three.js,
// so the kernel, the history and the joints can all use it.
import type { Quat, V3 } from './types';

/** A position and a turn. */
export interface Pose {
  pos: V3;
  q: Quat;
}
/** No move and no turn. */
export const IDENTITY: Pose = { pos: [0, 0, 0], q: [0, 0, 0, 1] };

/** Quaternion product: turn b, then turn a. */
export const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
/** The opposite turn. */
export const conj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
/** Vector v turned by q. */
export const turn = (q: Quat, v: V3): V3 => {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), conj(q));
  return [p[0], p[1], p[2]];
};
/** A turn of `deg` degrees about a unit axis. */
export const about = (axis: V3, deg: number): Quat => {
  const h = (deg * Math.PI) / 360,
    s = Math.sin(h);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
};
/** Pose b, given in the frame of pose a, as a pose in a's parent frame. */
export const compose = (a: Pose, b: Pose): Pose => {
  const t = turn(a.q, b.pos);
  return { pos: [a.pos[0] + t[0], a.pos[1] + t[1], a.pos[2] + t[2]], q: norm(qmul(a.q, b.q)) };
};
/** The pose that undoes a. */
export const invert = (a: Pose): Pose => {
  const ic = conj(a.q),
    t = turn(ic, a.pos);
  return { pos: [-t[0], -t[1], -t[2]], q: ic };
};
/** Pose b (in a's parent frame) as seen from inside frame a. */
export const relative = (a: Pose, b: Pose): Pose => compose(invert(a), b);
/** A quaternion scaled back to length 1, with w kept positive so equal turns compare equal. */
export const norm = (q: Quat): Quat => {
  const l = Math.hypot(...q) || 1,
    s = q[3] < 0 ? -1 / l : 1 / l;
  return [q[0] * s, q[1] * s, q[2] * s, q[3] * s];
};
/** Whether two poses are the same to within a micron and a microradian. */
export const samePose = (a: Pose, b: Pose, eps = 1e-6) => {
  const qa = norm(a.q),
    qb = norm(b.q);
  return a.pos.every((v, i) => Math.abs(v - b.pos[i]) < eps) && qa.every((v, i) => Math.abs(v - qb[i]) < eps);
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The turn that takes the z axis to direction z, with x kept as level as possible (so it doesn't spin at random). */
export function frameTurn(z: V3): Quat {
  const Z = unit(z),
    ref: V3 = Math.abs(Z[2]) > 0.999 ? [1, 0, 0] : [0, 0, 1],
    X = unit(Math.abs(Z[2]) > 0.999 ? cross([0, 1, 0], Z) : cross(ref, Z)),
    Y = cross(Z, X);
  // rotation matrix with columns X, Y, Z to a quaternion
  const m00 = X[0],
    m11 = Y[1],
    m22 = Z[2],
    tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(Y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - Y[0]) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(Y[0] + X[1]) / s, s / 4, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, s / 4, (X[1] - Y[0]) / s];
  }
  return norm(q);
}
