// A photo's camera: where it was and which way it looked (rotation R, translation t: a world point X is at
// R·X + t in front of the camera), its focal length in pixels, the image centre, and how the lens bends straight
// lines (two radial terms). Every photo from one phone shares the lens values; each has its own place.
import { rodrigues, unrodrigues as unrod, type M3, type V3 } from './linalg';

export interface Lens {
  f: number;
  cx: number;
  cy: number;
  k1: number;
  k2: number;
}
export interface Pose {
  /** Rodrigues rotation vector. */
  r: V3;
  t: V3;
}
export interface Camera extends Lens, Pose {
  w: number;
  h: number;
}

/** Where a world point lands in the photo (pixels), and how far in front of the camera it is (0 or less: behind). */
export function project(c: Lens & { R: M3; t: ArrayLike<number> }, X: ArrayLike<number>): [number, number, number] {
  const R = c.R,
    x = R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + c.t[0],
    y = R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + c.t[1],
    z = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + c.t[2];
  if (z <= 1e-9) return [NaN, NaN, z];
  const a = x / z,
    b = y / z,
    r2 = a * a + b * b,
    d = 1 + c.k1 * r2 + c.k2 * r2 * r2;
  return [c.f * a * d + c.cx, c.f * b * d + c.cy, z];
}
/** A camera ready to project with: its rotation as a matrix. */
export const ready = (c: Camera) => ({ ...c, R: rodrigues(c.r) });
/** Where the camera is in the world. */
export function centre(c: Camera): V3 {
  const R = rodrigues(c.r);
  // C = -Rᵀ t
  return [
    -(R[0] * c.t[0] + R[3] * c.t[1] + R[6] * c.t[2]),
    -(R[1] * c.t[0] + R[4] * c.t[1] + R[7] * c.t[2]),
    -(R[2] * c.t[0] + R[5] * c.t[1] + R[8] * c.t[2]),
  ];
}
/** Takes the lens bend out of a pixel: the straight-line (normalised) direction it came from, x/z and y/z. */
export function undistort(l: Lens, u: number, v: number): [number, number] {
  const a0 = (u - l.cx) / l.f,
    b0 = (v - l.cy) / l.f;
  let a = a0,
    b = b0;
  for (let i = 0; i < 20; i++) {
    const r2 = a * a + b * b,
      d = 1 + l.k1 * r2 + l.k2 * r2 * r2;
    a = a0 / d;
    b = b0 / d;
  }
  return [a, b];
}
/** A camera at C looking at the point T, with the image's up roughly along world +z (for making test views). */
export function lookAt(C: V3, T: V3, lens: Lens & { w: number; h: number }): Camera {
  const fwd = norm3(sub3(T, C)),
    right = norm3(cross3(fwd, [0, 0, 1])),
    down = cross3(fwd, right);
  // camera axes: x right, y down, z forward; rows of R are those axes in world terms
  const R: M3 = [...right, ...down, ...fwd];
  const t: V3 = [-dot3(right, C), -dot3(down, C), -dot3(fwd, C)];
  return { ...lens, r: unrod(R), t };
}
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: V3): V3 => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};
