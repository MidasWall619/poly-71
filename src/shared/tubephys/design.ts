// What a tube design is (electrodes, materials, envelope, fill, microwave settings) and what physics() returns.
/** Kinds that work by beams and waves rather than grids (microwave tubes); they take an MW block instead of grids. */
export const BEAMWAVE = ['reflex', 'klystron', 'magnetron', 'twt', 'bwo', 'gyrotron'];
/** The settings of a microwave tube: beam voltage V and current I, frequency f, and the cavity, helix or magnet sizes its kind uses. */
export interface MW {
  V: number;
  I: number;
  f: number;
  L: number;
  gap: number;
  b: number;
  V1: number;
  ra: number;
  rc: number;
  N: number;
  B: number;
  a: number;
  p: number;
  len: number;
  K: number;
  s: number;
  wall: string;
}
/** One grid: how it's built, its wire and diameter (µm), pitch (mm) and distance from the cathode (mm). */
export interface Grid {
  type: string;
  wire: string;
  d: number /* µm */;
  pitch: number /* mm */;
  at: number /* mm from cathode surface */;
  remote: number /* 0..1 at wide pitch */;
  wide: number;
}
/** A tube design from the designer: every electrode, material, envelope and fill. physics() works out what it does. */
export interface Design {
  name: string;
  kind: string;
  layout: 'cyl' | 'plan';
  cath: string;
  kr: number;
  kw: number;
  len: number;
  hv: number;
  hwire: number;
  hlen: number;
  hn: number;
  g1: Grid;
  g2: Grid;
  g3: Grid;
  anode: string;
  ar: number;
  fins: number;
  glass: string;
  shape: string;
  bulbD: number;
  bulbL: number;
  wall: number;
  lead: string;
  base: string;
  cap: boolean;
  getter: string;
  gas: string;
  torr: number;
  hgT: number;
  va: number;
  vg: number;
  vg2: number;
  ia: number /* mA, gas tubes */;
  black: boolean;
  mw: MW;
  amb?: number /* °C */;
}
export const MW0: MW = {
  V: 2000,
  I: 0.05,
  f: 10,
  L: 2,
  gap: 0.6,
  b: 1,
  V1: 150,
  ra: 8,
  rc: 3,
  N: 8,
  B: 0.3,
  a: 1,
  p: 0.6,
  len: 120,
  K: 100,
  s: 1,
  wall: 'el:Cu',
};
export const makeGrid = (p: Partial<Grid> = {}): Grid => ({
  type: 'helix',
  wire: 'mo',
  d: 50,
  pitch: 0.4,
  at: 0.3,
  remote: 0,
  wide: 3,
  ...p,
});
/** The design a new tube starts from: a small triode. */
export const DESIGN: Design = {
  name: 'My triode',
  kind: 'triode',
  layout: 'cyl',
  cath: 'oxide',
  kr: 0.6,
  kw: 1.6,
  len: 9,
  hv: 6.3,
  hwire: 40,
  hlen: 120,
  hn: 1,
  g1: makeGrid({ pitch: 0.22, at: 0.28, d: 40 }),
  g2: makeGrid({ pitch: 0.6, at: 0.9, d: 60 }),
  g3: makeGrid({ pitch: 1.2, at: 1.5, d: 80 }),
  anode: 'cni',
  ar: 1.6,
  fins: 1.5,
  glass: 'soda',
  shape: 'T',
  bulbD: 20,
  bulbL: 45,
  wall: 0.6,
  lead: 'dumet',
  base: 'Noval (9-pin)',
  cap: false,
  getter: 'ba',
  gas: 'vac',
  torr: 1e-7,
  hgT: 35,
  va: 250,
  vg: -4,
  vg2: 250,
  ia: 10,
  black: false,
  mw: { ...MW0 },
};
/** One step of physics()'s working, shown to the person: what, the formula, the value and unit. bad flags a problem. */
export interface Step {
  what: string;
  eq: string;
  val: number | string;
  unit: string;
  note?: string;
  bad?: boolean;
}
/** Small-signal figures: transconductance gm (A/V), plate resistance rp (ohms), the three capacitances (F) and transit times (s). */
export interface SS {
  gm: number;
  rp: number;
  cgk: number;
  cga: number;
  cak: number;
  tau: number;
  tau2: number;
}
/** Everything physics() worked out for a design: figures, curves, temperatures, warnings and each step of the working. */
export interface Physics {
  ss?: SS;
  mw?: { f: number; lo: number; hi: number; what: string };
  steps: Step[];
  warn: string[];
  good: string[];
  run?: { roles: string[]; at: (v: number[]) => number[] };
  iv?: (v: number) => number;
  geo: Geo;
  T: number;
  Ta: number;
  Tb: number;
  gasTube: boolean;
  glow: string;
  pmax: number;
  summary: Record<string, string>;
}
export interface Geo {
  rk: number;
  r1: number;
  r2: number;
  r3: number;
  ra: number;
  Ak: number;
  Aa: number;
  L: number;
}
