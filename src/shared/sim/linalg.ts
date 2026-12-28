// Dense linear solvers: LU decomposition with partial pivoting for the real system, and a complex solver for AC.
export function lu(A: Float64Array, n: number, piv: Int32Array): boolean {
  for (let k = 0; k < n; k++) {
    let p = k,
      m = Math.abs(A[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(A[i * n + k]);
      if (v > m) {
        m = v;
        p = i;
      }
    }
    if (m < 1e-300) return false;
    piv[k] = p;
    if (p !== k)
      for (let j = 0; j < n; j++) {
        const t = A[k * n + j];
        A[k * n + j] = A[p * n + j];
        A[p * n + j] = t;
      }
    const d = A[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const f = (A[i * n + k] /= d);
      if (f !== 0) for (let j = k + 1; j < n; j++) A[i * n + j] -= f * A[k * n + j];
    }
  }
  return true;
}
export function lus(A: Float64Array, n: number, piv: Int32Array, b: Float64Array) {
  for (let k = 0; k < n; k++) {
    const p = piv[k];
    if (p !== k) {
      const t = b[k];
      b[k] = b[p];
      b[p] = t;
    }
  }
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let j = 0; j < i; j++) s -= A[i * n + j] * b[j];
    b[i] = s;
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i * n + j] * b[j];
    b[i] = s / A[i * n + i];
  }
}
/** Solves (Ar + jAi) x = (br + jbi) in place; transpose solves the adjoint system instead. */
export function csolve(
  Ar: Float64Array,
  Ai: Float64Array,
  n: number,
  br: Float64Array,
  bi: Float64Array,
  transpose = false,
): boolean {
  if (transpose) {
    const T = (A: Float64Array) => {
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const t = A[i * n + j];
          A[i * n + j] = A[j * n + i];
          A[j * n + i] = t;
        }
    };
    T(Ar);
    T(Ai);
  }
  for (let k = 0; k < n; k++) {
    let p = k,
      m = Math.hypot(Ar[k * n + k], Ai[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.hypot(Ar[i * n + k], Ai[i * n + k]);
      if (v > m) {
        m = v;
        p = i;
      }
    }
    if (m < 1e-300) return false;
    if (p !== k) {
      for (let j = 0; j < n; j++) {
        let t = Ar[k * n + j];
        Ar[k * n + j] = Ar[p * n + j];
        Ar[p * n + j] = t;
        t = Ai[k * n + j];
        Ai[k * n + j] = Ai[p * n + j];
        Ai[p * n + j] = t;
      }
      let t = br[k];
      br[k] = br[p];
      br[p] = t;
      t = bi[k];
      bi[k] = bi[p];
      bi[p] = t;
    }
    const dr = Ar[k * n + k],
      di = Ai[k * n + k],
      dd = dr * dr + di * di;
    for (let i = k + 1; i < n; i++) {
      const ar = Ar[i * n + k],
        ai = Ai[i * n + k];
      if (ar === 0 && ai === 0) continue;
      const fr = (ar * dr + ai * di) / dd,
        fi = (ai * dr - ar * di) / dd;
      for (let j = k + 1; j < n; j++) {
        const xr = Ar[k * n + j],
          xi = Ai[k * n + j];
        Ar[i * n + j] -= fr * xr - fi * xi;
        Ai[i * n + j] -= fr * xi + fi * xr;
      }
      br[i] -= fr * br[k] - fi * bi[k];
      bi[i] -= fr * bi[k] + fi * br[k];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let sr = br[i],
      si = bi[i];
    for (let j = i + 1; j < n; j++) {
      const ar = Ar[i * n + j],
        ai = Ai[i * n + j];
      sr -= ar * br[j] - ai * bi[j];
      si -= ar * bi[j] + ai * br[j];
    }
    const dr = Ar[i * n + i],
      di = Ai[i * n + i],
      dd = dr * dr + di * di;
    br[i] = (sr * dr + si * di) / dd;
    bi[i] = (si * dr - sr * di) / dd;
  }
  return true;
}
