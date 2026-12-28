// The circuit elements the simulator stamps into its equations, after each part has been turned into them.
import type { CPart } from '../circuit';
import { TubeTable } from './tubes';

export interface Resistor {
  a: number;
  b: number;
  g: number;
  ref?: string;
  noisy?: boolean;
}
export interface Capacitor {
  a: number;
  b: number;
  c: number;
  v: number;
  v2: number;
  i: number;
  /** a chip model's switching delay, not a stored charge: a variable step doesn't judge its error */
  lag?: boolean;
}
export interface Inductor {
  a: number;
  b: number;
  l: number;
  i: number;
  i2: number;
}
export interface VoltageSource {
  a: number;
  b: number;
  g: number;
  f: (t: number, dc: boolean) => number;
  v: number;
  sp: string;
  ref: string;
  input?: boolean;
}
export interface CoupledWindings {
  w: [number, number][];
  Lw: number[];
  kc: number;
  G: number[][];
  i: number[];
  i2: number[];
  ref: string;
  tv?: Float64Array;
  tn?: Float64Array;
}
/** Coupled windings: inductances and coupling to the inverse-inductance matrix. */
export function coupled(L: number[], k: number): number[][] {
  const n = L.length,
    A = L.map((a, i) => L.map((b, j) => (i === j ? a : k * Math.sqrt(a * b)))),
    I = L.map((_, i) => L.map((_, j) => (i === j ? 1 : 0)));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [I[c], I[p]] = [I[p], I[c]];
    const d = A[c][c];
    for (let j = 0; j < n; j++) {
      A[c][j] /= d;
      I[c][j] /= d;
    }
    for (let r = 0; r < n; r++)
      if (r !== c) {
        const f = A[r][c];
        for (let j = 0; j < n; j++) {
          A[r][j] -= f * A[c][j];
          I[r][j] -= f * I[c][j];
        }
      }
  }
  return I;
}
export interface Diode {
  a: number;
  b: number;
  is: number;
  nvt: number;
  vl: number;
  ref: string;
  /** Reverse breakdown (SPICE BV), volts; Infinity for none. */ bv?: number;
  /** Current at the breakdown voltage (SPICE IBV), amps. */ ibv?: number;
  /** N·VT in breakdown (SPICE NBV, which defaults to N). */ nvtb?: number;
  /** A two-way suppressor: breaks down at bv in both directions and doesn't conduct forward below it. */ bi?: boolean;
}
/**
 * A diode junction's current and conductance at voltage v (anode minus cathode), as in SPICE level 1: the forward
 * exponential, and below -BV a breakdown current of IBV at exactly -BV that grows by e every NBV·VT. A two-way
 * suppressor has the breakdown branch in both directions and no forward branch.
 */
export function diodeIV(d: Diode, v: number): [number, number] {
  let id = 0,
    gd = 1e-12;
  if (!d.bi) {
    const ex = Math.exp(Math.min(80, v / d.nvt));
    id = d.is * (ex - 1);
    gd += (d.is / d.nvt) * ex;
  }
  const bv = d.bv ?? Infinity;
  if (isFinite(bv)) {
    const ib = d.ibv!,
      nb = d.nvtb ?? d.nvt,
      er = Math.exp(Math.min(80, (-v - bv) / nb));
    id -= ib * er;
    gd += (ib / nb) * er;
    if (d.bi) {
      const ef = Math.exp(Math.min(80, (v - bv) / nb));
      id += ib * ef;
      gd += (ib / nb) * ef;
    }
  }
  return [id, gd];
}
/** Newton step limiting for a diode (SPICE pnjlim), on the forward junction and, past -BV, on the breakdown junction. */
export function diodeLimit(d: Diode, v: number): number {
  const lim = (u: number, uOld: number, nv: number, is: number) => {
    const vc = nv * Math.log(nv / (Math.SQRT2 * is));
    if (u > vc && Math.abs(u - uOld) > 2 * nv)
      return uOld > 0 ? uOld + nv * Math.log1p((u - uOld) / nv) : nv * Math.log(Math.max(u / nv, 1e-12));
    return u;
  };
  if (!d.bi) v = lim(v, d.vl, d.nvt, d.is);
  const bv = d.bv ?? Infinity;
  if (isFinite(bv)) {
    const nb = d.nvtb ?? d.nvt;
    if (v < -bv) v = -bv - lim(-v - bv, -d.vl - bv, nb, d.ibv!);
    else if (d.bi && v > bv) v = bv + lim(v - bv, d.vl - bv, nb, d.ibv!);
  }
  return v;
}
export interface TubeElement {
  pa: number;
  pg: number;
  ps: number;
  pk: number;
  tab: TubeTable;
  I: Float64Array;
  J: Float64Array;
  k: number;
  ref: string;
  kind: 'tri' | 'pen' | 'dio';
  pins: Int32Array;
  vv: Float64Array;
  req?: number;
  fc?: number;
  id?: string;
}
export interface Switch {
  a: number;
  b: number;
  on: boolean;
  kind: 'sw' | 'neon' | 'relay' | 'fuse';
  gOn: number;
  gOff: number;
  strike?: number;
  maint?: number;
  iext?: number;
  coil?: Resistor;
  pull?: number;
  drop?: number;
  i?: number;
  part?: string;
  /** a relay contact: closed while the relay is pulled in (or, with nc, while it is released) */
  relay?: Relay;
  nc?: boolean;
}
/** A relay: one coil and any number of contacts that all move together, after the operate or release time. */
export interface Relay {
  ref: string;
  coil: Resistor;
  /** the coil's inductance in series, when known: its current is the coil current, and a diode across the coil keeps it
   *  flowing after the drive stops, which delays the release */
  ind?: Inductor;
  /** pull-in and drop-out currents, amps */
  pull: number;
  drop: number;
  /** operate and release times, seconds (0: at once) */
  top: number;
  trel: number;
  closed: boolean;
  /** when the coil current crossed the threshold that the contacts are now on their way to follow */
  since?: number;
  contacts: Switch[];
}
/** A transformer core's nonlinearity, across one winding: extra magnetizing current as the flux nears saturation, plus a hysteresis loop. */
export interface CoreSaturation {
  a: number;
  b: number;
  L0: number;
  phis: number;
  phi: number;
  phi2: number;
  h: number;
  hc: number;
  k: CoupledWindings;
  ref: string;
}
export interface PartMeter {
  part: CPart;
  f: (x: Float64Array, t: number) => Record<string, number>;
  state?: () => string | undefined;
}
/** Gaussian random numbers from a small seeded generator, so runs repeat exactly. */
export function gauss(seed: { s: number }) {
  const u = () => {
    seed.s = (seed.s * 1103515245 + 12345) & 0x7fffffff;
    return (seed.s + 1) / 0x80000000;
  };
  return Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
export const VT = 0.025852,
  GMIN = 1e-12,
  LDC = 1e3,
  /** above this many nodes the simulator uses the sparse solver */
  SPARSE_FROM = 100;
export const KB = 1.380649e-23,
  TEMP = 300.15,
  QE = 1.602e-19;
