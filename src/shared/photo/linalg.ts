// Small dense linear algebra for camera work: matrices are row-major number[] (or Float64Array) with explicit sizes.
// Singular value decomposition (one-sided Jacobi, accurate for the small matrices used here), solving with Cholesky,
// rotations as Rodrigues vectors, and 3 × 3 helpers.

export type M3 = number[]; // 9, row-major
export type V3 = [number, number, number];

/**
 * SVD of an m × n matrix (m ≥ n or not): A = U · diag(s) · Vᵀ. Returns V (n × n, columns are the right singular
 * vectors) and s, sorted largest first. U is not needed by anything here, so it isn't formed.
 */
export function svd(A: ArrayLike<number>, m: number, n: number): { s: number[]; V: number[] } {
  // one-sided Jacobi on the columns of a copy of A
  const a = Float64Array.from(A as ArrayLike<number>),
    V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0;
    for (let p = 0; p < n - 1; p++)
      for (let q = p + 1; q < n; q++) {
        let alpha = 0,
          beta = 0,
          gamma = 0;
        for (let i = 0; i < m; i++) {
          const x = a[i * n + p],
            y = a[i * n + q];
          alpha += x * x;
          beta += y * y;
          gamma += x * y;
        }
        if (Math.abs(gamma) <= 1e-15 * Math.sqrt(alpha * beta) || gamma === 0) continue;
        off = Math.max(off, Math.abs(gamma) / Math.sqrt(alpha * beta));
        const zeta = (beta - alpha) / (2 * gamma),
          t = Math.sign(zeta || 1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta)),
          c = 1 / Math.sqrt(1 + t * t),
          s = c * t;
        for (let i = 0; i < m; i++) {
          const x = a[i * n + p],
            y = a[i * n + q];
          a[i * n + p] = c * x - s * y;
          a[i * n + q] = s * x + c * y;
        }
        for (let i = 0; i < n; i++) {
          const x = V[i * n + p],
            y = V[i * n + q];
          V[i * n + p] = c * x - s * y;
          V[i * n + q] = s * x + c * y;
        }
      }
    if (off < 1e-14) break;
  }
  const s = Array.from({ length: n }, (_, j) => {
    let t = 0;
    for (let i = 0; i < m; i++) t += a[i * n + j] ** 2;
    return Math.sqrt(t);
  });
  const order = s.map((_, i) => i).sort((x, y) => s[y] - s[x]),
    Vs = new Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) Vs[r * n + c] = V[r * n + order[c]];
  return { s: order.map(i => s[i]), V: Vs };
}
/** The unit vector x that makes |A x| smallest (the last right singular vector). */
export function nullVector(A: ArrayLike<number>, m: number, n: number): number[] {
  // AᵀA is n × n: its smallest eigenvector, via SVD of the (small) normal matrix, is accurate enough here only if
  // well scaled, so the full one-sided SVD of A is used instead
  // fewer rows than unknowns: pad with zero rows (they change nothing)
  const rows = Math.max(m, n),
    B = new Float64Array(rows * n);
  B.set(Array.from(A as ArrayLike<number>).slice(0, m * n));
  const { V } = svd(B, rows, n);
  return Array.from({ length: n }, (_, i) => V[i * n + n - 1]);
}

/** Solves the symmetric positive definite system A x = b (n × n) by Cholesky. null if A isn't positive definite. */
export function cholSolve(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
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
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k];
    x[i] = s / L[i * n + i];
  }
  return x;
}

// ---------- 3 × 3 ----------
export const mul3 = (A: M3, B: M3): M3 => {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
  return o;
};
export const tr3 = (A: M3): M3 => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
export const mv3 = (A: M3, v: ArrayLike<number>): V3 => [
  A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
  A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
  A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
];
export const det3 = (A: M3) =>
  A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
export function inv3(A: M3): M3 {
  const d = det3(A),
    o = [
      A[4] * A[8] - A[5] * A[7],
      A[2] * A[7] - A[1] * A[8],
      A[1] * A[5] - A[2] * A[4],
      A[5] * A[6] - A[3] * A[8],
      A[0] * A[8] - A[2] * A[6],
      A[2] * A[3] - A[0] * A[5],
      A[3] * A[7] - A[4] * A[6],
      A[1] * A[6] - A[0] * A[7],
      A[0] * A[4] - A[1] * A[3],
    ];
  return o.map(x => x / d);
}
export const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: ArrayLike<number>) => Math.hypot(a[0], a[1], a[2]);
export const skew = (v: ArrayLike<number>): M3 => [0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0];

/** A rotation matrix from a Rodrigues vector (axis × angle in radians). */
export function rodrigues(r: ArrayLike<number>): M3 {
  const th = norm(r);
  if (th < 1e-12) return [1, -r[2], r[1], r[2], 1, -r[0], -r[1], r[0], 1];
  const k = [r[0] / th, r[1] / th, r[2] / th],
    c = Math.cos(th),
    s = Math.sin(th),
    C = 1 - c;
  return [
    c + k[0] * k[0] * C,
    k[0] * k[1] * C - k[2] * s,
    k[0] * k[2] * C + k[1] * s,
    k[1] * k[0] * C + k[2] * s,
    c + k[1] * k[1] * C,
    k[1] * k[2] * C - k[0] * s,
    k[2] * k[0] * C - k[1] * s,
    k[2] * k[1] * C + k[0] * s,
    c + k[2] * k[2] * C,
  ];
}
/** The Rodrigues vector of a rotation matrix. */
export function unrodrigues(R: M3): V3 {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)),
    th = Math.acos(c);
  if (th < 1e-9) return [(R[7] - R[5]) / 2, (R[2] - R[6]) / 2, (R[3] - R[1]) / 2];
  if (Math.PI - th < 1e-6) {
    // near a half turn: the axis from the largest diagonal entry
    const i = R[0] >= R[4] && R[0] >= R[8] ? 0 : R[4] >= R[8] ? 1 : 2,
      v = [0, 0, 0];
    v[i] = Math.sqrt(Math.max(0, (R[i * 4] + 1) / 2));
    for (let j = 0; j < 3; j++) if (j !== i) v[j] = R[i * 3 + j] / (2 * v[i]);
    const n = norm(v);
    return [(v[0] / n) * th, (v[1] / n) * th, (v[2] / n) * th];
  }
  const k = th / (2 * Math.sin(th));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
}
/** The nearest true rotation to a 3 × 3 matrix (in the least-squares sense). */
export function nearestRotation(A: M3): M3 {
  // polar decomposition by SVD of AᵀA is unstable near rank loss; iterate R ← (R + R⁻ᵀ)/2 instead
  let R = A.slice();
  for (let k = 0; k < 50; k++) {
    const T = tr3(inv3(R)),
      N = R.map((x, i) => (x + T[i]) / 2);
    const diff = N.reduce((a, x, i) => a + Math.abs(x - R[i]), 0);
    R = N;
    if (diff < 1e-14) break;
  }
  return R;
}
