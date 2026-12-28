// Tube curves for the simulator: published models (or the Koren equations from catalogue figures) tabulated on a
// voltage grid, with fast lookups and exact evaluation where the table isn't fine enough.
import { runner, Flat } from '../tubemodel';
import { TubeSpec } from './types';

export type TubeDef =
  | { kind: 'flat'; flat: Flat; asTriode: boolean }
  | { kind: 'kt'; mu: number; kg1: number; kp: number; kvb: number; ex: number; gk: number }
  | { kind: 'kp'; mu: number; kg1: number; kg2: number; kp: number; kvb: number; ex: number; gk: number }
  | { kind: 'child'; k: number };
/** A tube's plate and grid currents, tabulated on a grid of voltages so the simulator can look them up fast. */
export interface TubeTable {
  d: number;
  g0: number;
  g1: number;
  ng: number;
  vmax: number;
  na: number;
  c: number;
  smax: number;
  ns: number;
  data: Float32Array;
  generic?: string;
  src: TubeCurrents;
  def: TubeDef;
  gridK: number;
  gridOwn: boolean;
  gridMissing?: boolean;
}
export const tabs = new Map<string, TubeTable>();
/** A tube's currents at given plate, grid and screen voltages: [plate, grid, screen] in amps. */
export type TubeCurrents = (va: number, vg: number, vs: number) => [number, number, number];
export function korenTri(mu: number, kg1: number, kp = 600, kvb = 300, ex = 1.4, gk = 1e-3): TubeCurrents {
  return (va, vg) => {
    const v = Math.max(va, 0),
      e1 = (v / kp) * Math.log1p(Math.exp(Math.min(80, kp * (1 / mu + vg / Math.sqrt(kvb + v * v))))),
      ia = e1 > 0 ? (2 * Math.pow(e1, ex)) / kg1 : 0;
    return [ia, vg > 0 ? gk * Math.pow(vg, 1.5) : 0, 0];
  };
}
export function korenPen(mu: number, kg1: number, kg2: number, kp = 200, kvb = 24, ex = 1.35, gk = 3e-3): TubeCurrents {
  return (va, vg, vs) => {
    const s = Math.max(vs, 1e-3),
      e1 = (s / kp) * Math.log1p(Math.exp(Math.min(80, kp * (1 / mu + vg / s)))),
      ia = e1 > 0 ? ((2 * Math.pow(e1, ex)) / kg1) * Math.atan(Math.max(va, 0) / kvb) : 0,
      x = vg + s / mu,
      ig2 = x > 0 ? Math.pow(x, ex) / kg2 : 0;
    return [ia, vg > 0 ? gk * Math.pow(vg, 1.5) : 0, ig2];
  };
}
export function fromFlat(f: Flat, asTriode: boolean): TubeCurrents {
  const r = runner(f),
    idx = (role: string) => r.roles.indexOf(role);
  const a = idx('A'),
    g = idx('G1'),
    s = idx('G2');
  return (va, vg, vs) => {
    const v = r.roles.map((x, i) => (i === a ? va : x === 'G1' ? vg : x === 'G2' ? (asTriode ? va : vs) : 0));
    let I: number[];
    try {
      I = r.at(v);
    } catch {
      I = [];
    }
    const ok = (x: number) => (isFinite(x) ? x : 0);
    return [Math.max(0, ok(I[a])), g >= 0 ? ok(I[g]) : 0, s >= 0 && !asTriode ? ok(I[s]) : 0];
  };
}
/** Turns a tube into a lookup table. 'tri' has axes grid and plate; 'pen' adds the screen; 'dio' plate only. */
export function tubeTable(kind: 'tri' | 'pen' | 'dio', spec: TubeSpec, ig1mA?: number): TubeTable {
  const key = `${kind}|${spec.name}|${spec.flat ? 'm' : 'k'}|${ig1mA ?? ''}`,
    hit = tabs.get(key);
  if (hit) return hit;
  const pent = !!spec.flat?.roles.includes('G2');
  let src!: TubeCurrents, generic: string | undefined, def!: TubeDef;
  if (kind === 'dio') {
    if (spec.flat) {
      src = fromFlat(spec.flat, false);
      def = { kind: 'flat', flat: spec.flat, asTriode: false };
    } else {
      const n = spec.name.toUpperCase(),
        k = /5AR4|GZ34|5V4|GZ37|5U4GB/.test(n)
          ? 3.2e-3
          : /5U4|5R4|GZ32/.test(n)
            ? 7e-4
            : /5Y3|5Z3|80\b/.test(n)
              ? 3.5e-4
              : /EZ8|6CA4|6X4|6X5|EZ9/.test(n)
                ? 1.5e-3
                : 1e-3;
      src = va => [k * Math.pow(Math.max(va, 0), 1.5), 0, 0];
      def = { kind: 'child', k };
      generic = 'Child-law estimate from the type';
    }
  } else if (spec.flat && !(kind === 'pen' && !pent)) {
    src = fromFlat(spec.flat, kind === 'tri' && pent);
    def = { kind: 'flat', flat: spec.flat, asTriode: kind === 'tri' && pent };
  } else if (kind === 'tri' || (kind === 'pen' && spec.flat)) {
    const mu = spec.mu || 20,
      gm = (spec.gm || 2) * 1e-3,
      s0 = korenTri(mu, 1);
    const vb = 250,
      vgq = (-0.3 * vb) / mu,
      h = 0.01,
      gm1 = (s0(vb, vgq + h, 0)[0] - s0(vb, vgq - h, 0)[0]) / (2 * h);
    src = korenTri(mu, gm1 / gm);
    def = { kind: 'kt', mu, kg1: gm1 / gm, kp: 600, kvb: 300, ex: 1.4, gk: 1e-3 };
    generic = 'Koren triode fitted to the catalogue μ and gm';
  } else {
    const mu = 12,
      gm = (spec.gm || 8) * 1e-3,
      s0 = korenPen(mu, 1, 1);
    const vb = 250,
      vgq = (-0.35 * vb) / mu,
      h = 0.01,
      gm1 = (s0(vb, vgq + h, vb)[0] - s0(vb, vgq - h, vb)[0]) / (2 * h),
      kg1 = gm1 / gm;
    src = korenPen(mu, kg1, kg1 * 6);
    def = { kind: 'kp', mu, kg1, kg2: kg1 * 6, kp: 200, kvb: 24, ex: 1.35, gk: 3e-3 };
    generic = 'Koren pentode fitted to the catalogue gm';
  }
  const vr = Math.max(250, spec.va || 300),
    vmax = Math.min(1600, Math.max(500, vr * 1.8)),
    c = 6;
  // where the tube cuts off, so the grid axis spends its points where they matter
  let gl = -0.5;
  if (kind !== 'dio') {
    const vs = kind === 'pen' ? vr * 0.8 : 0,
      on = Math.max(1e-6, src(vr, 0, vs)[0]);
    while (gl > -600 && src(vr, gl, vs)[0] > on * 2e-4) gl *= 1.4;
  }
  const g0 = kind === 'dio' ? 0 : gl * 1.15 - 1,
    g1 = kind === 'dio' ? 0 : Math.max(5, -g0 * 0.25),
    ng = kind === 'dio' ? 1 : kind === 'pen' ? 160 : 384,
    na = kind === 'dio' ? 768 : kind === 'pen' ? 112 : 192,
    ns = kind === 'pen' ? 40 : 1,
    smax = vmax * 0.8;
  // a model without grid conduction would let a driven grid fly positive; give it the usual grid diode
  // grid current: the model's own if it has it; otherwise the measured value at +1 V, as a 3/2-power law; never assumed
  let gridK = 0,
    gridOwn = true,
    gridMissing = false;
  if (kind !== 'dio') {
    const vs = kind === 'pen' ? vr * 0.8 : 0,
      ig = src(vr * 0.4, 1, vs)[1];
    gridOwn = ig > 1e-6;
    if (!gridOwn) {
      if (ig1mA === undefined) gridMissing = true;
      else {
        const k = ig1mA * 1e-3,
          base = src;
        gridK = k;
        src = (va, vg, vs) => {
          const r = base(va, vg, vs);
          return [r[0], vg > 0 ? Math.max(r[1], k * Math.pow(vg, 1.5)) : r[1], r[2]];
        };
      }
    } else gridK = ig;
  }
  // filled in lazily: only the corner of the curves a circuit actually visits gets computed
  const data = new Float32Array(ng * na * ns * 3).fill(NaN);
  const table: TubeTable = {
    d: kind === 'pen' ? 3 : kind === 'dio' ? 1 : 2,
    g0,
    g1,
    ng,
    vmax,
    na,
    c,
    smax,
    ns,
    data,
    generic,
    src,
    def,
    gridK,
    gridOwn,
    gridMissing,
  };
  tabs.set(key, table);
  return table;
}
/** The model itself, with no table in between, and slopes by small differences: for the final polish of an operating point and for AC linearisation. */
export function exactEval(table: TubeTable, va: number, vg: number, vs: number, I: Float64Array, J: Float64Array) {
  const r0 = table.src(va, vg, vs);
  I[0] = r0[0];
  I[1] = r0[1];
  I[2] = r0[2];
  J.fill(0);
  const hs = [
    Math.max(1e-3, Math.abs(va) * 1e-5),
    table.d > 1 ? Math.max(1e-4, Math.abs(vg) * 1e-5) : 0,
    table.d > 2 ? Math.max(1e-3, Math.abs(vs) * 1e-5) : 0,
  ];
  for (let q = 0; q < table.d; q++) {
    const h = hs[q],
      v = [va, vg, vs],
      w = [va, vg, vs];
    v[q] += h;
    w[q] -= h;
    const a = table.src(v[0], v[1], v[2]),
      b = table.src(w[0], w[1], w[2]);
    for (let o = 0; o < 3; o++) J[o * 3 + (q === 0 ? 0 : q === 1 ? 1 : 2)] = (a[o] - b[o]) / (2 * h);
  }
}
/** What a tube's catalogue model brings with it: a measured model at all, its own capacitances, its own grid current. */
export function modelInfo(kind: string, spec: TubeSpec | undefined) {
  const k = kind === 'triode' ? 'tri' : kind === 'pentode' ? 'pen' : 'dio';
  if (!spec?.flat || (k === 'pen' && !spec.flat.roles.includes('G2'))) return { any: false, caps: false, grid: false };
  const tab = tubeTable(k, spec, 0);
  return {
    any: true,
    caps: !!spec.flat.caps && Object.keys(spec.flat.caps).length > 0,
    grid: k === 'dio' || tab.gridOwn,
  };
}
/** Currents (plate, grid, screen) and their slopes by plate, grid and screen voltage, all relative to the cathode. */
export function tabEval(table: TubeTable, va: number, vg: number, vs: number, I: Float64Array, J: Float64Array) {
  const den = Math.sqrt(table.vmax + table.c) - Math.sqrt(table.c);
  let ua = 0,
    da = 0;
  if (va > 0) {
    const q = Math.sqrt(va + table.c);
    ua = ((q - Math.sqrt(table.c)) / den) * (table.na - 1);
    da = (((table.na - 1) / den) * 0.5) / q;
  }
  let ug = 0,
    dg = 0;
  if (table.ng > 1) {
    ug = ((vg - table.g0) / (table.g1 - table.g0)) * (table.ng - 1);
    dg = (table.ng - 1) / (table.g1 - table.g0);
    if (ug < 0) {
      ug = 0;
      dg = 0;
    }
  }
  let us = 0,
    ds = 0;
  if (table.ns > 1) {
    us = (vs / table.smax) * (table.ns - 1);
    ds = (table.ns - 1) / table.smax;
    if (us < 0) {
      us = 0;
      ds = 0;
    }
  }
  const ig = table.ng > 1 ? Math.min(Math.floor(ug), table.ng - 2) : 0,
    ia = Math.min(Math.floor(ua), table.na - 2),
    is = table.ns > 1 ? Math.min(Math.floor(us), table.ns - 2) : 0;
  const fg = ug - ig,
    fa = ua - ia,
    fs = us - is,
    NA = table.na,
    NS = table.ns,
    D = table.data,
    den2 = Math.sqrt(table.vmax + table.c) - Math.sqrt(table.c);
  for (let a = 0; a < (table.ng > 1 ? 2 : 1); a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < (table.ns > 1 ? 2 : 1); c++) {
        const o = (((ig + a) * NA + ia + b) * NS + is + c) * 3;
        if (D[o] === D[o]) continue;
        const vg = table.ng > 1 ? table.g0 + ((table.g1 - table.g0) * (ig + a)) / (table.ng - 1) : 0,
          q = Math.sqrt(table.c) + (den2 * (ia + b)) / (table.na - 1),
          vs = table.ns > 1 ? (table.smax * (is + c)) / (table.ns - 1) : 0,
          r = table.src(q * q - table.c, vg, vs);
        D[o] = r[0];
        D[o + 1] = r[1];
        D[o + 2] = r[2];
      }
  for (let o = 0; o < 3; o++) {
    let v = 0,
      dvg = 0,
      dva = 0,
      dvs = 0;
    for (let a = 0; a < (table.ng > 1 ? 2 : 1); a++) {
      const wg = table.ng > 1 ? (a ? fg : 1 - fg) : 1,
        sg = table.ng > 1 ? (a ? 1 : -1) : 0;
      for (let b = 0; b < 2; b++) {
        const wa = b ? fa : 1 - fa,
          sa = b ? 1 : -1;
        for (let c = 0; c < (table.ns > 1 ? 2 : 1); c++) {
          const ws = table.ns > 1 ? (c ? fs : 1 - fs) : 1,
            ss = table.ns > 1 ? (c ? 1 : -1) : 0,
            x = D[(((ig + a) * NA + ia + b) * NS + is + c) * 3 + o];
          v += wg * wa * ws * x;
          dvg += sg * wa * ws * x;
          dva += wg * sa * ws * x;
          dvs += wg * wa * ss * x;
        }
      }
    }
    I[o] = v;
    J[o * 3] = dva * da;
    J[o * 3 + 1] = dvg * dg;
    J[o * 3 + 2] = dvs * ds;
  }
  if (va <= 0) {
    I[0] = Math.min(I[0], 0);
    J[0] = 1e-9;
  }
}
