// SPICE devices in FurForm's solver, written from the equations ngspice uses (Gummel-Poon BJT, level 1 MOSFET,
// Shichman-Hodges JFET, junction diode with charge, behavioural and controlled sources, voltage and current
// switches). Each device gives its terminal currents and their derivatives at the present voltages; the frame
// below adds charge (as i = dq/dt, by the same backward-difference rule as the solver) and stamps them.

/** kT/q at SPICE's nominal 27 °C, which the reference results use. */
export const VT27 = (1.380649e-23 * 300.15) / 1.602176634e-19;

/** Hook-up the solver gives a device for one Newton step. */
export interface Loader {
  X: (i: number) => number;
  add: (row: number, col: number, v: number) => void;
  inj: (row: number, v: number) => void;
  dt: number;
  o2: boolean;
  t: number;
  /** source stepping: independent sources at this fraction of their value (1 normally) */
  lam: number;
  /** set when a device linearised away from the voltages it was given (a limited step): not converged yet */
  moved: boolean;
}

/** e^z, continued as a straight line above z = 40 so current and its slope stay finite and agree (as SPICE does). */
export const expv = (z: number) => (z > 40 ? EXP40 * (1 + z - 40) : Math.exp(z));
/** The slope of expv. */
export const exps = (z: number) => (z > 40 ? EXP40 : Math.exp(z));
const EXP40 = Math.exp(40);
/** SPICE's pn-junction step limit: keeps exp() from blowing up between Newton steps. */
export function pnjlim(v: number, vold: number, vt: number, vcrit: number): number {
  if (v > vcrit && Math.abs(v - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (v - vold) / vt;
      return arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    }
    return vt * Math.log(v / vt);
  }
  return v;
}
/** Depletion charge and capacitance of a junction (SPICE, with the forward-bias straight-line extension). */
export function qdep(v: number, cj: number, vj: number, m: number, fc: number): [number, number] {
  if (!cj) return [0, 0];
  if (v < fc * vj) {
    const a = 1 - v / vj,
      s = Math.pow(a, -m);
    return [((cj * vj) / (1 - m)) * (1 - a * s), cj * s];
  }
  const f1 = (vj / (1 - m)) * (1 - Math.pow(1 - fc, 1 - m)),
    f2 = Math.pow(1 - fc, 1 + m),
    f3 = 1 - fc * (1 + m),
    v0 = fc * vj;
  return [cj * f1 + (cj / f2) * (f3 * (v - v0) + (m / (2 * vj)) * (v * v - v0 * v0)), (cj / f2) * (f3 + (m * v) / vj)];
}

/** The frame every device shares. */
export abstract class Device {
  /** solver node of each terminal (-1 ground) */
  nodes: number[];
  readonly n: number;
  I: Float64Array;
  J: Float64Array;
  V: Float64Array;
  /** charges between pairs of terminals: qa[k] → qb[k], with their derivatives by terminal voltage */
  qa: number[] = [];
  qb: number[] = [];
  Q = new Float64Array(0);
  dQ = new Float64Array(0);
  q1 = new Float64Array(0);
  q2 = new Float64Array(0);
  /** solving the DC operating point (no time steps), and the source-stepping fraction */
  dc = true;
  lam = 1;
  constructor(
    readonly ref: string,
    nodes: number[],
  ) {
    this.nodes = nodes;
    this.n = nodes.length;
    this.I = new Float64Array(this.n);
    this.J = new Float64Array(this.n * this.n);
    this.V = new Float64Array(this.n);
  }
  protected charges(pairs: [number, number][]) {
    this.qa = pairs.map(p => p[0]);
    this.qb = pairs.map(p => p[1]);
    const k = pairs.length;
    this.Q = new Float64Array(k);
    this.dQ = new Float64Array(k * this.n);
    this.q1 = new Float64Array(k);
    this.q2 = new Float64Array(k);
  }
  /**
   * Fills I (current into the device at each terminal) and J (its derivative by each terminal voltage), and Q, dQ.
   * V holds the terminal voltages; a device that limits its steps moves V to the point it linearised at.
   * first: no limiting (the accepted solution).
   */
  abstract eval(V: Float64Array, t: number, first: boolean): void;
  load(L: Loader) {
    const { n, V, I, J, nodes } = this;
    for (let p = 0; p < n; p++) V[p] = L.X(nodes[p]);
    I.fill(0);
    J.fill(0);
    this.dc = !L.dt;
    this.lam = L.lam;
    this.eval(V, L.t, false);
    for (let p = 0; p < n; p++) if (Math.abs(V[p] - L.X(nodes[p])) > 1e-9 + 1e-9 * Math.abs(V[p])) L.moved = true;
    if (L.dt && this.qa.length) {
      const al = L.o2 ? 1.5 : 1;
      for (let k = 0; k < this.qa.length; k++) {
        const i = L.o2 ? (1.5 * this.Q[k] - 2 * this.q1[k] + 0.5 * this.q2[k]) / L.dt : (this.Q[k] - this.q1[k]) / L.dt,
          a = this.qa[k],
          b = this.qb[k];
        I[a] += i;
        I[b] -= i;
        for (let q = 0; q < n; q++) {
          const g = (al * this.dQ[k * n + q]) / L.dt;
          J[a * n + q] += g;
          J[b * n + q] -= g;
        }
      }
    }
    for (let p = 0; p < n; p++) {
      const np = nodes[p];
      if (np < 0) continue;
      let i0 = I[p];
      for (let q = 0; q < n; q++) {
        const j = J[p * n + q];
        if (!j) continue;
        i0 -= j * V[q];
        if (nodes[q] >= 0) L.add(np, nodes[q], j);
      }
      L.inj(np, -i0);
    }
  }
  /** After a step or the DC solution is accepted: keeps the charges. Returns true if a state changed (a switch). */
  accept(X: (i: number) => number, dt: number, t = 0): boolean {
    for (let p = 0; p < this.n; p++) this.V[p] = X(this.nodes[p]);
    this.I.fill(0);
    this.J.fill(0);
    this.dc = !dt;
    this.lam = 1;
    this.eval(this.V, t, true);
    if (dt) {
      this.q2.set(this.q1);
      this.q1.set(this.Q);
    } else {
      this.q1.set(this.Q);
      this.q2.set(this.Q);
    }
    return this.settle(X, dt, t);
  }
  /** Devices with a state (switches) update it here. */
  /** Sets the step limiter's memory to the junction voltages at X (after a failed step is undone). */
  seed(_X: (i: number) => number): void {}
  settle(_X: (i: number) => number, _dt: number, _t = 0): boolean {
    return false;
  }
  /** Current into terminal p at the accepted solution (for readouts). */
  current(p: number) {
    return this.I[p];
  }
}

/** A controlling quantity resolved to the solver: a node pair, a voltage source's current, or time. */
export type Ctl =
  | { k: 'v'; a: number; b: number }
  | { k: 'i'; a: number; b: number; g: number; v: () => number }
  | { k: 't' };

/**
 * A source whose output is a function of controls: a voltage (Norton form, conductance g) or a current, from
 * terminal 0 to terminal 1. Used for B, E and G with value=, and for linear E, F, G and H.
 */
export class Controlled extends Device {
  private vals: Float64Array;
  private d: Float64Array;
  /** terminal index of each control's nodes */
  private ta: number[];
  private tb: number[];
  constructor(
    ref: string,
    a: number,
    b: number,
    private ctl: Ctl[],
    private f: (vals: Float64Array, d: Float64Array) => number,
    private out: 'v' | 'i',
    private g: number,
  ) {
    const nodes = [a, b],
      at = (n: number) => {
        let i = nodes.indexOf(n);
        if (i < 0) {
          i = nodes.length;
          nodes.push(n);
        }
        return i;
      };
    const ta: number[] = [],
      tb: number[] = [];
    for (const c of ctl) {
      if (c.k === 't') {
        ta.push(-1);
        tb.push(-1);
      } else {
        ta.push(at(c.a));
        tb.push(at(c.b));
      }
    }
    super(ref, nodes);
    this.ta = ta;
    this.tb = tb;
    this.vals = new Float64Array(ctl.length);
    this.d = new Float64Array(ctl.length);
  }
  eval(V: Float64Array, t: number) {
    const { ctl, vals, d, ta, tb, n, I, J } = this;
    for (let k = 0; k < ctl.length; k++) {
      const c = ctl[k];
      if (c.k === 't') vals[k] = t;
      else if (c.k === 'v') vals[k] = V[ta[k]] - V[tb[k]];
      else vals[k] = c.g * (V[ta[k]] - V[tb[k]] - c.v());
    }
    const f = this.f(vals, d);
    // current into terminal 0 through the source to terminal 1
    let i0: number, s: number;
    if (this.out === 'v') {
      i0 = this.g * (V[0] - V[1] - f);
      s = -this.g;
      J[0] += this.g;
      J[1] -= this.g;
    } else {
      i0 = f;
      s = 1;
    }
    for (let k = 0; k < ctl.length; k++) {
      const c = ctl[k];
      if (c.k === 't' || !d[k]) continue;
      const gk = s * d[k] * (c.k === 'i' ? c.g : 1);
      J[ta[k]] += gk;
      J[tb[k]] -= gk;
    }
    I[0] = i0;
    I[1] = -i0;
    for (let q = 0; q < n; q++) J[n + q] = -J[q];
  }
}

/** An independent current source: current i(t) from terminal 0 through the source to terminal 1. */
export class CurrentSource extends Device {
  constructor(
    ref: string,
    a: number,
    b: number,
    private f: (t: number, dc: boolean) => number,
  ) {
    super(ref, [a, b]);
  }
  last = 0;
  eval(_V: Float64Array, t: number) {
    const i = this.f(t, this.dc) * this.lam;
    this.last = i;
    this.I[0] = i;
    this.I[1] = -i;
  }
}

/** S (voltage-controlled) and W (current-controlled) switches, with ngspice's hysteresis. */
export class VSwitch extends Device {
  on: boolean;
  constructor(
    ref: string,
    a: number,
    b: number,
    ca: number,
    cb: number,
    private p: { vt: number; vh: number; ron: number; roff: number },
    on: boolean,
    /** W: reads the controlling source's current instead of a voltage */
    private cur?: { g: number; v: () => number },
  ) {
    super(ref, [a, b, ca, cb]);
    this.on = on;
  }
  eval(V: Float64Array) {
    const g = this.on ? 1 / this.p.ron : 1 / this.p.roff,
      i = g * (V[0] - V[1]),
      n = this.n;
    this.I[0] = i;
    this.I[1] = -i;
    this.J[0] = g;
    this.J[1] = -g;
    this.J[n] = -g;
    this.J[n + 1] = g;
  }
  settle(X: (i: number) => number) {
    const v = X(this.nodes[2]) - X(this.nodes[3]),
      c = this.cur ? this.cur.g * (v - this.cur.v()) : v,
      { vt, vh } = this.p;
    const want = c > vt + vh ? true : c < vt - vh ? false : this.on;
    if (want === this.on) return false;
    this.on = want;
    return true;
  }
}

/** A SPICE junction diode: IS, N, CJO, VJ, M, FC, TT, BV, IBV, NBV (RS is a resistor outside it). */
export class SpiceDiode extends Device {
  private vl = 0;
  seed(X: (i: number) => number) {
    this.vl = X(this.nodes[0]) - X(this.nodes[1]);
  }
  private is: number;
  private nvt: number;
  private vcrit: number;
  constructor(
    ref: string,
    a: number,
    k: number,
    private p: Record<string, number>,
    area: number,
  ) {
    super(ref, [a, k]);
    this.is = (p.is ?? 1e-14) * area;
    this.nvt = (p.n ?? 1) * VT27;
    this.vcrit = this.nvt * Math.log(this.nvt / (Math.SQRT2 * this.is));
    this.cj = (p.cjo ?? p.cj0 ?? p.cj ?? 0) * area;
    this.ibv = (p.ibv ?? 1e-3) * area;
    this.charges([[0, 1]]);
  }
  private cj: number;
  private ibv: number;
  eval(V: Float64Array, _t: number, first: boolean) {
    let v = V[0] - V[1];
    const bv = this.p.bv,
      nvt = this.nvt;
    if (!first) {
      if (bv !== undefined && v < Math.min(0, -bv + 10 * nvt)) {
        const nb = (this.p.nbv ?? this.p.n ?? 1) * VT27,
          vc = nb * Math.log(nb / (Math.SQRT2 * this.ibv));
        v = -bv - pnjlim(-v - bv, -this.vl - bv, nb, vc);
      } else v = pnjlim(v, this.vl, nvt, this.vcrit);
      this.vl = v;
      V[0] = V[1] + v;
    }
    let id = this.is * (expv(v / nvt) - 1),
      gd = (this.is / nvt) * exps(v / nvt) + 1e-12;
    id += 1e-12 * v;
    if (bv !== undefined) {
      const nb = (this.p.nbv ?? this.p.n ?? 1) * VT27,
        zb = (-v - bv) / nb;
      id -= this.ibv * expv(zb);
      gd += (this.ibv / nb) * exps(zb);
    }
    this.I[0] = id;
    this.I[1] = -id;
    this.J[0] = gd;
    this.J[1] = -gd;
    this.J[2] = -gd;
    this.J[3] = gd;
    const tt = this.p.tt ?? 0,
      [qj, cj] = qdep(v, this.cj, this.p.vj ?? 1, this.p.m ?? 0.5, this.p.fc ?? 0.5),
      q = tt * id + qj,
      c = tt * gd + cj;
    this.Q[0] = q;
    this.dQ[0] = c;
    this.dQ[1] = -c;
  }
}

/** A Gummel-Poon bipolar transistor between internal nodes c', b', e' (RC, RB, RE are resistors outside it). */
export class Bjt extends Device {
  private vbe0 = 0;
  seed(X: (i: number) => number) {
    const [c, b, e] = this.nodes.map(X);
    this.vbe0 = this.s * (b - e);
    this.vbc0 = this.s * (b - c);
  }
  private vbc0 = 0;
  private s: number;
  private P: Required<Record<string, number>>;
  private vcrit: number;
  constructor(
    ref: string,
    c: number,
    b: number,
    e: number,
    p: Record<string, number>,
    pnp: boolean,
    area: number,
  ) {
    super(ref, [c, b, e]);
    this.s = pnp ? -1 : 1;
    const get = (k: string, d: number) => p[k] ?? d;
    this.P = {
      is: get('is', 1e-16) * area,
      bf: get('bf', 100),
      br: get('br', 1),
      nf: get('nf', 1),
      nr: get('nr', 1),
      ise: get('ise', 0) * area,
      ne: get('ne', 1.5),
      isc: get('isc', 0) * area,
      nc: get('nc', 2),
      ivaf: p.vaf ? 1 / p.vaf : 0,
      ivar: p.var ? 1 / p.var : 0,
      iikf: p.ikf ? 1 / (p.ikf * area) : 0,
      iikr: p.ikr ? 1 / (p.ikr * area) : 0,
      cje: get('cje', 0) * area,
      vje: get('vje', 0.75),
      mje: get('mje', 0.33),
      cjc: get('cjc', 0) * area,
      vjc: get('vjc', 0.75),
      mjc: get('mjc', 0.33),
      tf: get('tf', 0),
      tr: get('tr', 0),
      fc: get('fc', 0.5),
    };
    const vt = this.P.nf * VT27;
    this.vcrit = vt * Math.log(vt / (Math.SQRT2 * this.P.is));
    this.charges([
      [1, 2],
      [1, 0],
    ]);
  }
  eval(V: Float64Array, _t: number, first: boolean) {
    const P = this.P,
      s = this.s;
    let vbe = s * (V[1] - V[2]),
      vbc = s * (V[1] - V[0]);
    if (!first) {
      vbe = pnjlim(vbe, this.vbe0, P.nf * VT27, this.vcrit);
      vbc = pnjlim(vbc, this.vbc0, P.nr * VT27, this.vcrit);
      this.vbe0 = vbe;
      this.vbc0 = vbc;
      // the point it linearises at: emitter as is, base and collector moved to the limited junction voltages
      V[1] = V[2] + s * vbe;
      V[0] = V[1] - s * vbc;
    }
    const vtf = P.nf * VT27,
      vtr = P.nr * VT27,
      zf = vbe / vtf,
      zr = vbc / vtr;
    const cbe = P.is * (expv(zf) - 1),
      gbe = (P.is / vtf) * exps(zf) + 1e-12,
      cbc = P.is * (expv(zr) - 1),
      gbc = (P.is / vtr) * exps(zr) + 1e-12;
    let cben = 0,
      gben = 0,
      cbcn = 0,
      gbcn = 0;
    if (P.ise) {
      const vte = P.ne * VT27,
        z = vbe / vte;
      cben = P.ise * (expv(z) - 1);
      gben = (P.ise / vte) * exps(z);
    }
    if (P.isc) {
      const vtc = P.nc * VT27,
        z = vbc / vtc;
      cbcn = P.isc * (expv(z) - 1);
      gbcn = (P.isc / vtc) * exps(z);
    }
    // base charge: Early effect (q1) and high injection (q2)
    const den = 1 - vbc * P.ivaf - vbe * P.ivar,
      q1 = 1 / den,
      dq1be = q1 * q1 * P.ivar,
      dq1bc = q1 * q1 * P.ivaf;
    const q2 = cbe * P.iikf + cbc * P.iikr;
    let qb = q1,
      dqbe = dq1be,
      dqbc = dq1bc;
    if (q2) {
      const arg = Math.sqrt(Math.max(1 + 4 * q2, 1e-12));
      qb = (q1 * (1 + arg)) / 2;
      dqbe = (dq1be * (1 + arg)) / 2 + (q1 * gbe * P.iikf) / arg;
      dqbc = (dq1bc * (1 + arg)) / 2 + (q1 * gbc * P.iikr) / arg;
    }
    const cc = (cbe - cbc) / qb,
      dccbe = (gbe - cc * dqbe) / qb,
      dccbc = (-gbc - cc * dqbc) / qb;
    const ic = cc - cbc / P.br - cbcn,
      dicbe = dccbe,
      dicbc = dccbc - gbc / P.br - gbcn,
      ib = cbe / P.bf + cben + cbc / P.br + cbcn,
      dibbe = gbe / P.bf + gben,
      dibbc = gbc / P.br + gbcn;
    // terminal currents (c, b, e) and derivatives by (Vc, Vb, Ve): d/dVb = d/dvbe + d/dvbc, d/dVc = -d/dvbc, d/dVe = -d/dvbe
    const I = this.I,
      J = this.J;
    I[0] = s * ic;
    I[1] = s * ib;
    I[2] = -s * (ic + ib);
    const row = (r: number, dbe: number, dbc: number) => {
      J[r * 3] = -dbc;
      J[r * 3 + 1] = dbe + dbc;
      J[r * 3 + 2] = -dbe;
    };
    row(0, dicbe, dicbc);
    row(1, dibbe, dibbc);
    row(2, -(dicbe + dibbe), -(dicbc + dibbc));
    // charges: base-emitter (diffusion TF·Icc-forward/qb and depletion), base-collector (TR·Ibc and depletion)
    const [qje, cje] = qdep(vbe, P.cje, P.vje, P.mje, P.fc),
      [qjc, cjc] = qdep(vbc, P.cjc, P.vjc, P.mjc, P.fc),
      qbeD = (P.tf * cbe) / qb,
      dqbeD_be = P.tf * (gbe / qb - (cbe * dqbe) / (qb * qb)),
      dqbeD_bc = (-P.tf * cbe * dqbc) / (qb * qb);
    this.Q[0] = s * (qbeD + qje);
    this.Q[1] = s * (P.tr * cbc + qjc);
    const dQ = this.dQ,
      setq = (k: number, dbe: number, dbc: number) => {
        dQ[k * 3] = -dbc;
        dQ[k * 3 + 1] = dbe + dbc;
        dQ[k * 3 + 2] = -dbe;
      };
    setq(0, dqbeD_be + cje, dqbeD_bc);
    setq(1, 0, P.tr * gbc + cjc);
  }
}

/** A level 1 (Shichman-Hodges) MOSFET between d, g, s, b, with its bulk diodes and junction capacitances. */
export class Mos1 extends Device {
  private s: number;
  private P: Record<string, number>;
  private vds0 = 0;
  private vgs0 = 0;
  seed(X: (i: number) => number) {
    const [d, g, sn] = this.nodes.map(X);
    this.vgs0 = this.s * (g - sn);
    this.vds0 = this.s * (d - sn);
  }
  constructor(ref: string, d: number, g: number, s: number, b: number, p: Record<string, number>, pmos: boolean, inst: Record<string, number>) {
    super(ref, [d, g, s, b]);
    this.s = pmos ? -1 : 1;
    const w = inst.w ?? p.w ?? 1e-4,
      l = inst.l ?? p.l ?? 1e-4,
      ld = p.ld ?? 0,
      leff = l - 2 * ld;
    this.P = {
      vto: (p.vto ?? p.vt0 ?? 0) * (pmos && (p.vto ?? 0) > 0 ? -1 : 1),
      beta: (p.kp ?? 2e-5) * (w / leff),
      gamma: p.gamma ?? 0,
      phi: p.phi ?? 0.6,
      lambda: p.lambda ?? 0,
      is: p.is ?? 1e-14,
      cbd: p.cbd ?? 0,
      cbs: p.cbs ?? 0,
      pb: p.pb ?? 0.8,
      mj: p.mj ?? 0.5,
      fc: p.fc ?? 0.5,
      cgso: (p.cgso ?? 0) * w,
      cgdo: (p.cgdo ?? 0) * w,
      cgbo: (p.cgbo ?? 0) * leff,
    };
    this.charges([
      [3, 0],
      [3, 2],
      [1, 2],
      [1, 0],
      [1, 3],
    ]);
  }
  eval(V: Float64Array, _t: number, first: boolean) {
    const P = this.P,
      s = this.s;
    let vds = s * (V[0] - V[2]),
      vgs = s * (V[1] - V[2]);
    const vbs = s * (V[3] - V[2]);
    if (!first) {
      // modest step limits, as ngspice's fetlim and limvds do
      const lim = (v: number, old: number, m: number) => (Math.abs(v - old) > m ? old + Math.sign(v - old) * m : v);
      vgs = lim(vgs, this.vgs0, Math.max(0.5, Math.abs(this.vgs0 - P.vto) + 2));
      vds = lim(vds, this.vds0, Math.max(2, Math.abs(this.vds0) * 2 + 1));
      this.vgs0 = vgs;
      this.vds0 = vds;
      V[1] = V[2] + s * vgs;
      V[0] = V[2] + s * vds;
    }
    // reverse mode: source and drain change places
    const rev = vds < 0,
      vds_ = rev ? -vds : vds,
      vgs_ = rev ? vgs - vds : vgs,
      vbs_ = rev ? vbs - vds : vbs;
    const sarg = Math.sqrt(Math.max(P.phi - vbs_, 1e-6)),
      vth = P.vto + P.gamma * (sarg - Math.sqrt(P.phi)),
      dvthdvbs = P.gamma ? -P.gamma / (2 * sarg) : 0,
      vov = vgs_ - vth;
    let id = 0,
      gm = 0,
      gds = 0,
      gmb = 0;
    if (vov > 0) {
      const lam = 1 + P.lambda * vds_;
      if (vds_ < vov) {
        id = P.beta * vds_ * (vov - vds_ / 2) * lam;
        gm = P.beta * vds_ * lam;
        gds = P.beta * (vov - vds_) * lam + P.beta * vds_ * (vov - vds_ / 2) * P.lambda;
      } else {
        id = (P.beta / 2) * vov * vov * lam;
        gm = P.beta * vov * lam;
        gds = (P.beta / 2) * vov * vov * P.lambda;
      }
      gmb = -gm * dvthdvbs;
    }
    gds += 1e-12;
    // drain current into the drain (normal) or out of it (reverse), by (Vd, Vg, Vs, Vb)
    const I = this.I,
      J = this.J;
    let dI: number[];
    if (!rev) dI = [gds, gm, -(gds + gm + gmb), gmb];
    else {
      // in reverse the "source" is the drain: id flows source → drain
      id = -id;
      dI = [gm + gds + gmb, -gm, -gds, -gmb];
    }
    I[0] = s * id;
    I[2] = -s * id;
    for (let q = 0; q < 4; q++) {
      J[q] = dI[q];
      J[8 + q] = -dI[q];
    }
    // bulk diodes, drain and source to bulk
    const nvt = VT27,
      bd = this.s * (V[3] - V[0]),
      bs = this.s * (V[3] - V[2]),
      dio = (v: number) => {
        return [P.is * (expv(v / nvt) - 1), (P.is / nvt) * exps(v / nvt) + 1e-12];
      },
      [ibd, gbd] = dio(bd),
      [ibs, gbs] = dio(bs);
    I[3] += s * (ibd + ibs);
    I[0] -= s * ibd;
    I[2] -= s * ibs;
    // into bulk from drain diode: d/dVb = gbd, d/dVd = -gbd
    J[3 * 4 + 3] += gbd + gbs;
    J[3 * 4 + 0] -= gbd;
    J[3 * 4 + 2] -= gbs;
    J[0 * 4 + 3] -= gbd;
    J[0 * 4 + 0] += gbd;
    J[2 * 4 + 3] -= gbs;
    J[2 * 4 + 2] += gbs;
    // charges: bulk junctions, and the fixed overlap capacitances
    const [qbd, cbd] = qdep(bd, P.cbd, P.pb, P.mj, P.fc),
      [qbs, cbs] = qdep(bs, P.cbs, P.pb, P.mj, P.fc),
      dQ = this.dQ;
    dQ.fill(0);
    this.Q[0] = s * qbd;
    dQ[3] = cbd;
    dQ[0] = -cbd;
    this.Q[1] = s * qbs;
    dQ[4 + 3] = cbs;
    dQ[4 + 2] = -cbs;
    const lin = (k: number, c: number, a: number, b: number) => {
      this.Q[k] = c * (V[a] - V[b]);
      dQ[k * 4 + a] = c;
      dQ[k * 4 + b] = -c;
    };
    lin(2, P.cgso, 1, 2);
    lin(3, P.cgdo, 1, 0);
    lin(4, P.cgbo, 1, 3);
  }
}

/** A JFET (Shichman-Hodges, as ngspice's level 1) between d, g, s, with its gate junctions. */
export class Jfet extends Device {
  private s: number;
  private P: Record<string, number>;
  private vgs0 = 0;
  private vgd0 = 0;
  seed(X: (i: number) => number) {
    const [d, g, sn] = this.nodes.map(X);
    this.vgs0 = this.s * (g - sn);
    this.vgd0 = this.s * (g - d);
  }
  private vcrit: number;
  constructor(ref: string, d: number, g: number, s: number, p: Record<string, number>, pjf: boolean, area: number) {
    super(ref, [d, g, s]);
    this.s = pjf ? -1 : 1;
    this.P = {
      vto: p.vto ?? -2,
      beta: (p.beta ?? 1e-4) * area,
      lambda: p.lambda ?? 0,
      is: (p.is ?? 1e-14) * area,
      n: p.n ?? 1,
      cgs: (p.cgs ?? 0) * area,
      cgd: (p.cgd ?? 0) * area,
      pb: p.pb ?? 1,
      fc: p.fc ?? 0.5,
      m: p.m ?? 0.5,
    };
    const nvt = this.P.n * VT27;
    this.vcrit = nvt * Math.log(nvt / (Math.SQRT2 * this.P.is));
    this.charges([
      [1, 2],
      [1, 0],
    ]);
  }
  eval(V: Float64Array, _t: number, first: boolean) {
    const P = this.P,
      s = this.s,
      nvt = P.n * VT27;
    let vgs = s * (V[1] - V[2]),
      vgd = s * (V[1] - V[0]);
    if (!first) {
      vgs = pnjlim(vgs, this.vgs0, nvt, this.vcrit);
      vgd = pnjlim(vgd, this.vgd0, nvt, this.vcrit);
      this.vgs0 = vgs;
      this.vgd0 = vgd;
      V[1] = V[2] + s * vgs;
      V[0] = V[1] - s * vgd;
    }
    const vds = vgs - vgd;
    // gate junctions
    const dio = (v: number) => {
      return [P.is * (expv(v / nvt) - 1) + 1e-12 * v, (P.is / nvt) * exps(v / nvt) + 1e-12];
    };
    const [igs, ggs] = dio(vgs),
      [igd, ggd] = dio(vgd);
    // channel, normal (vds ≥ 0) or with drain and source swapped
    const rev = vds < 0,
      vg = rev ? vgd : vgs,
      vd = rev ? -vds : vds,
      vov = vg - P.vto;
    let id = 0,
      gm = 0,
      gds = 1e-12;
    if (vov > 0) {
      const lam = 1 + P.lambda * vd;
      if (vd < vov) {
        id = P.beta * vd * (2 * vov - vd) * lam;
        gm = 2 * P.beta * vd * lam;
        gds += P.beta * (2 * vov - 2 * vd) * lam + P.beta * vd * (2 * vov - vd) * P.lambda;
      } else {
        id = P.beta * vov * vov * lam;
        gm = 2 * P.beta * vov * lam;
        gds += P.beta * vov * vov * P.lambda;
      }
    }
    // drain current into the drain, by (vgs, vgd); then by terminal voltages
    let didgs: number, didgd: number;
    if (!rev) {
      didgs = gm + gds;
      didgd = -gds;
    } else {
      id = -id;
      didgs = gds;
      didgd = -(gm + gds);
    }
    const I = this.I,
      J = this.J;
    I[0] = s * (id - igd);
    I[1] = s * (igs + igd);
    I[2] = -s * (id + igs);
    // by (Vd, Vg, Vs): d/dVg = d/dvgs + d/dvgd, d/dVs = -d/dvgs, d/dVd = -d/dvgd
    const row = (r: number, a: number, b: number) => {
      J[r * 3] = -b;
      J[r * 3 + 1] = a + b;
      J[r * 3 + 2] = -a;
    };
    row(0, didgs, didgd - ggd);
    row(1, ggs, ggd);
    row(2, -didgs - ggs, -didgd);
    const [qgs, cgs] = qdep(vgs, P.cgs, P.pb, P.m, P.fc),
      [qgd, cgd] = qdep(vgd, P.cgd, P.pb, P.m, P.fc);
    this.Q[0] = s * qgs;
    this.Q[1] = s * qgd;
    const dQ = this.dQ;
    dQ.fill(0);
    dQ[1] = cgs;
    dQ[2] = -cgs;
    dQ[3 + 1] = cgd;
    dQ[3 + 0] = -cgd;
  }
}

/** The device's small-signal admittance at its last accepted point: G (conductances) and C (capacitances), by node. */
export function smallSignal(d: Device, G: (r: number, c: number, v: number) => void, C: (r: number, c: number, v: number) => void) {
  const { n, nodes, J, dQ, qa, qb } = d;
  for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) if (J[p * n + q]) G(nodes[p], nodes[q], J[p * n + q]);
  for (let k = 0; k < qa.length; k++)
    for (let q = 0; q < n; q++) {
      const c = dQ[k * n + q];
      if (!c) continue;
      C(nodes[qa[k]], nodes[q], c);
      C(nodes[qb[k]], nodes[q], -c);
    }
}
