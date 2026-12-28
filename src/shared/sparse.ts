// A sparse LU solver for big circuits. The matrix's nonzero pattern is fixed by the circuit's wiring, so it is
// ordered once (minimum degree, which keeps the fill small), its fill-in worked out once (the elimination tree), and
// then each Newton iteration only puts in the numbers and factors them. Pivots stay on the diagonal: nodal matrices
// with a conductance to ground on every node keep a usable diagonal. A pivot may be small beside its row (a node fed by
// a current-controlled source has big entries off the diagonal and only a junction's leakage on it) as long as the
// rows it is used on don't grow; a row that grows past 1e14 times its own size is reported, and the step is taken
// again smaller, as a failed Newton step is.

export class SparseLU {
  readonly n: number;
  /** permutation: perm[k] is the original row and column eliminated k-th; inv is its inverse */
  private perm!: Int32Array;
  private inv!: Int32Array;
  /** the factor's rows, in elimination order: column indices (sorted) and where each row starts */
  private rp!: Int32Array;
  private ci!: Int32Array;
  /** position of the diagonal in each row */
  private dg!: Int32Array;
  /** values: the matrix as put in, then L (below the diagonal, unit diagonal implied) and U */
  v!: Float64Array;
  private w!: Float64Array;
  private pattern: Set<number>[];
  /** entries asked for that weren't in the pattern: the pattern is redone before the next factor */
  grew = false;
  private posCache = new Map<number, number>();
  /** the row (original numbering) whose pivot failed in the last factor, or −1 */
  bad = -1;
  /** fill-in of the last ordering, for reports */
  nnz = 0;

  constructor(n: number, entries: Iterable<[number, number]>) {
    this.n = n;
    this.pattern = Array.from({ length: n }, (_, i) => new Set<number>([i]));
    for (const [r, c] of entries) this.link(r, c);
    this.analyse();
  }
  private link(r: number, c: number) {
    if (r < 0 || c < 0 || r === c) return;
    this.pattern[r].add(c);
    this.pattern[c].add(r);
  }
  /** Orders the matrix and works out the factor's pattern. */
  private analyse() {
    const n = this.n,
      perm = minimumDegree(this.pattern),
      inv = new Int32Array(n);
    perm.forEach((p, k) => (inv[p] = k));
    // elimination tree of the permuted (symmetric) pattern, then each row's pattern in L by climbing it
    const parent = new Int32Array(n).fill(-1),
      anc = new Int32Array(n).fill(-1);
    const adj: number[][] = Array.from({ length: n }, (_, k) => [...this.pattern[perm[k]]].map(j => inv[j]));
    for (let k = 0; k < n; k++)
      for (const j0 of adj[k]) {
        let j = j0;
        if (j >= k) continue;
        while (j !== -1 && j < k) {
          const nx = anc[j];
          anc[j] = k;
          if (nx === -1) {
            parent[j] = k;
            break;
          }
          j = nx;
        }
      }
    const mark = new Int32Array(n).fill(-1),
      lrow: number[][] = Array.from({ length: n }, () => []);
    for (let k = 0; k < n; k++) {
      mark[k] = k;
      for (const j0 of adj[k]) {
        let j = j0;
        if (j >= k) continue;
        while (j !== -1 && mark[j] !== k && j < k) {
          lrow[k].push(j);
          mark[j] = k;
          j = parent[j];
        }
      }
      lrow[k].sort((a, b) => a - b);
    }
    // U's rows are L's columns (the pattern is symmetric)
    const urow: number[][] = Array.from({ length: n }, () => []);
    for (let k = 0; k < n; k++) for (const j of lrow[k]) urow[j].push(k);
    let nnz = 0;
    for (let k = 0; k < n; k++) nnz += lrow[k].length + 1 + urow[k].length;
    const rp = new Int32Array(n + 1),
      ci = new Int32Array(nnz),
      dg = new Int32Array(n);
    let p = 0;
    for (let k = 0; k < n; k++) {
      rp[k] = p;
      for (const j of lrow[k]) ci[p++] = j;
      dg[k] = p;
      ci[p++] = k;
      for (const j of urow[k].sort((a, b) => a - b)) ci[p++] = j;
    }
    rp[n] = p;
    Object.assign(this, { perm, inv, rp, ci, dg, nnz, v: new Float64Array(nnz), w: new Float64Array(n), grew: false });
    this.posCache.clear();
  }
  /** Where entry (r, c) of the original matrix lives in v, or −1 if the pattern doesn't have it. */
  pos(r: number, c: number): number {
    const key = r * this.n + c,
      hit = this.posCache.get(key);
    if (hit !== undefined) return hit;
    const k = this.inv[r],
      j = this.inv[c],
      ci = this.ci;
    let lo = this.rp[k],
      hi = this.rp[k + 1] - 1,
      at = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ci[mid] === j) {
        at = mid;
        break;
      }
      if (ci[mid] < j) lo = mid + 1;
      else hi = mid - 1;
    }
    this.posCache.set(key, at);
    return at;
  }
  /** Adds v at (r, c); an entry outside the pattern is remembered, and the pattern redone before the next factor. */
  add(r: number, c: number, val: number) {
    if (r < 0 || c < 0) return;
    const p = this.pos(r, c);
    if (p >= 0) this.v[p] += val;
    else {
      this.link(r, c);
      this.grew = true;
    }
  }
  /** Redoes the ordering after the pattern grew (the values must then be put in again). */
  reanalyse() {
    this.analyse();
  }
  /** Factors the values in place. False if a pivot is zero or too small to use. */
  factor(): boolean {
    const { n, rp, ci, dg, v, w } = this;
    this.bad = -1;
    for (let k = 0; k < n; k++) {
      const a = rp[k],
        b = rp[k + 1];
      let big = 0;
      for (let p = a; p < b; p++) {
        w[ci[p]] = v[p];
        big = Math.max(big, Math.abs(v[p]));
      }
      // eliminate with each earlier row this one has an entry in, in order
      for (let p = a; p < dg[k]; p++) {
        const j = ci[p],
          d = v[dg[j]],
          l = w[j] / d;
        w[j] = l;
        if (l === 0) continue;
        for (let q = dg[j] + 1; q < rp[j + 1]; q++) w[ci[q]] -= l * v[q];
      }
      // a small pivot is only harmful where its multipliers make the row grow: that is what loses the digits (a big
      // multiplier against an empty row, such as an unused op-amp input's, changes nothing)
      let grown = 0;
      for (let p = dg[k]; p < b; p++) {
        grown = Math.max(grown, Math.abs(w[ci[p]]));
      }
      for (let p = a; p < b; p++) {
        v[p] = w[ci[p]];
        w[ci[p]] = 0;
      }
      if (!(grown <= 1e14 * big)) {
        this.bad = this.perm[k];
        return false;
      }
      const piv = v[dg[k]];
      if (!isFinite(piv) || Math.abs(piv) <= 1e-300 || Math.abs(piv) < 1e-30 * big) {
        this.bad = this.perm[k];
        return false;
      }
    }
    return true;
  }
  /** Solves in place: b in, x out (original numbering). */
  solve(b: Float64Array) {
    const { n, rp, ci, dg, v, perm, w } = this;
    for (let k = 0; k < n; k++) w[k] = b[perm[k]];
    for (let k = 0; k < n; k++) {
      let s = w[k];
      for (let p = rp[k]; p < dg[k]; p++) s -= v[p] * w[ci[p]];
      w[k] = s;
    }
    for (let k = n - 1; k >= 0; k--) {
      let s = w[k];
      for (let p = dg[k] + 1; p < rp[k + 1]; p++) s -= v[p] * w[ci[p]];
      w[k] = s / v[dg[k]];
    }
    for (let k = 0; k < n; k++) b[perm[k]] = w[k];
    w.fill(0);
  }
}

/** A minimum-degree ordering of a symmetric pattern (each node's set of neighbours, itself included): repeatedly
 *  eliminates a node of fewest neighbours, joining its neighbours to each other. Ties go to the lower number. */
export function minimumDegree(pattern: Set<number>[]): Int32Array {
  const n = pattern.length,
    adj = pattern.map((s, i) => {
      const t = new Set(s);
      t.delete(i);
      return t;
    }),
    done = new Uint8Array(n),
    out = new Int32Array(n);
  // a bucket queue by degree, lazily cleaned
  const deg = adj.map(s => s.size),
    buckets: number[][] = [];
  const push = (i: number) => (buckets[deg[i]] ??= []).push(i);
  for (let i = 0; i < n; i++) push(i);
  let d = 0;
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (;;) {
      while (d < buckets.length && !buckets[d]?.length) d++;
      if (d >= buckets.length) break;
      const i = buckets[d].pop()!;
      if (!done[i] && deg[i] === d) {
        pick = i;
        break;
      }
    }
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i]) pick = i;
    out[k] = pick;
    done[pick] = 1;
    const nb = [...adj[pick]];
    for (const a of nb) {
      adj[a].delete(pick);
      for (const b of nb) if (b !== a) adj[a].add(b);
    }
    for (const a of nb) {
      deg[a] = adj[a].size;
      push(a);
      if (deg[a] < d) d = deg[a];
    }
    adj[pick].clear();
  }
  return out;
}
