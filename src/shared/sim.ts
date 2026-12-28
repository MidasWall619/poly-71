// FurForm's circuit simulator. Nodal analysis with Newton's method, backward-Euler time steps, and tube curves turned into
// fast lookup tables. Linear parts are folded away once per time step size, so only the nodes that touch tubes, diodes,
// switches and lamps are solved each iteration. Runs fully offline, in a worker.
import { KIND, nets, parseVal, useKinds, MYK, type CPart, type End } from './circuit';
import {
  coupled,
  Capacitor,
  Diode,
  gauss,
  CoupledWindings,
  Inductor,
  PartMeter,
  CoreSaturation,
  Relay,
  Resistor,
  VoltageSource,
  Switch,
  TubeElement,
  VT,
  LDC,
  SPARSE_FROM,
  GMIN,
  TEMP,
  KB,
  diodeIV,
  diodeLimit,
} from './sim/elements';
import { csolve, lu, lus } from './sim/linalg';
import { exactEval, tabEval, tubeTable } from './sim/tubes';
import { AcResult, GenSpec, NoiseResult, OpResult, RunOpts, RunResult, SimSetup, Stat } from './sim/types';
import { heaterOf, jackRole, knobOf, lampOf, ptxOf, sigOf, xfmrOf } from './sim/values';
import { parseEx, type Ex } from './tubemodel';
import { STAMPS } from './sim/stamps/index';
import type { Device } from './spice/devices';
import { SparseLU } from './sparse';
import type { DeckBuilt } from './sim/stamps/spice';
import type { PartStamp } from './sim/stamps/context';
import { spice } from './sim/spice';
import { acAnalysis, noise } from './sim/smallsignal';
import { response, harmonics, live } from './sim/measure';

/**
 * FurForm's circuit simulator. Build one from a SimSetup, then ask for the operating point, a time-domain run, AC or
 * noise. Nodal analysis solved with Newton's method; time steps use backward Euler.
 */
export class Sim {
  n = 0;
  roots: string[] = [];
  warn: string[] = [];
  /** Parts with no model, left out of every result (references). */
  left: string[] = [];
  ac = false;
  mains: number;
  t = 0;
  resistors: Resistor[] = [];
  capacitors: Capacitor[] = [];
  /** Used by the stamp functions in sim/stamps. */
  inductors: Inductor[] = [];
  sources: VoltageSource[] = [];
  /** Used by the stamp functions in sim/stamps. */
  windings: CoupledWindings[] = [];
  /** Used by the stamp functions in sim/stamps. */
  diodes: Diode[] = [];
  /** Used by the stamp functions in sim/stamps. */
  tubes: TubeElement[] = [];
  switches: Switch[] = [];
  /** Used by the stamp functions in sim/stamps. */
  cores: CoreSaturation[] = [];
  relays: Relay[] = [];
  /** Used by the stamp functions in sim/stamps. */
  meters: PartMeter[] = [];
  /** SPICE devices (transistors, behavioural sources, switches) from decks and makers' models */
  devices: Device[] = [];
  /** node numbers that readouts hold, renumbered with the rest when the nodes are put in solving order */
  probes: number[][] = [];
  /** each SPICE part's deck as laid in, by part id: its nodes, sources and devices */
  decks = new Map<string, DeckBuilt>();
  /** AC drive for the small-signal analysis from a SPICE deck's AC sources: a current into a and out of b, complex */
  acDrive: { a: number; b: number; re: number; im: number }[] = [];
  nodeOf = new Map<string, number>();
  ends: (end: End) => number = () => -1;
  gen: GenSpec = { wave: 'part', f: 1000, level: 0.1 };
  private genBuf: Float32Array | null = null;
  private genRate = 48000;
  private dur = 1;
  /** Used by the stamp functions in sim/stamps. */
  sigs: { s: VoltageSource; a: number; f: number }[] = [];
  /** Evaluate tube models exactly instead of from tables (operating-point polish, AC). */ exact = false;
  noiseOn = false;
  private wh = 0x9e3779b9;
  private rnd = { s: 99 };
  private order = 1;
  private lastDt = 0;
  private nonlinearCount = 0;
  private linearCount = 0;
  private A!: Float64Array;
  private piv!: Int32Array;
  private W!: Float64Array;
  private Sx!: Float64Array;
  private Cm!: Float64Array;
  private key = '';
  x!: Float64Array;
  private r!: Float64Array;
  private y!: Float64Array;
  private Mn!: Float64Array;
  private rn!: Float64Array;
  private pn!: Int32Array;
  private z!: Float64Array;
  private xn!: Float64Array;
  private sol!: Float64Array;

  constructor(readonly setup: SimSetup) {
    this.mains = setup.mains ?? 60;
    useKinds(setup.c.kinds);
    this.build();
    if (this.left.length)
      this.warn.unshift(
        `Incomplete: ${this.left.length} part${this.left.length > 1 ? 's have' : ' has'} no model yet and ${this.left.length > 1 ? 'are' : 'is'} left out of this result (${this.left.slice(0, 12).join(', ')}${this.left.length > 12 ? `, and ${this.left.length - 12} more` : ''}).`,
      );
  }
  private build() {
    const circuit = this.setup.c,
      nm = nets(circuit),
      g = nm.get('GND');
    let k = 0;
    const idx = new Map<string, number>();
    for (const r of new Set(nm.values())) if (r !== g) idx.set(r, k++);
    this.ends = (end: End) => {
      const r = nm.get(`${end.part}.${end.pin}`);
      return r === undefined || r === g ? -1 : idx.get(r)!;
    };
    const roots: string[] = [];
    for (const [r, i] of idx) roots[i] = r;
    const nn = (name?: string) => {
      roots.push('');
      this.innerOf[k] = name ? `${refNow} (its node ${name})` : refNow;
      return k++;
    };
    const add = <X>(l: X[], e: X) => {
        l.push(e);
        return e;
      },
      sat = this.setup.sat !== false;
    let refNow = '';
    const res = (a: number, b: number, ohm: number, noisy = true) =>
      add(this.resistors, { a, b, g: 1 / Math.max(ohm, 1e-4), ref: refNow, noisy });
    const cap = (a: number, b: number, cv: number) => add(this.capacitors, { a, b, c: cv, v: 0, v2: 0, i: 0 });
    const src = (a: number, b: number, g: number, f: VoltageSource['f'], sp: string, input = false) =>
      add(this.sources, { a, b, g, f, v: 0, sp, ref: refNow, input });
    for (const part of circuit.parts) {
      // a part marked not fitted (a place on the board left empty) is left out, and said so
      if (/^\s*(not fitted|DNF|DNP|NF)\b/i.test(part.value)) {
        this.warn.push(`${part.ref} is marked not fitted, so it's left out.`);
        continue;
      }
      const my = part.kind.startsWith('my-') ? MYK[part.kind] : undefined,
        act = my
          ? (
              {
                res: 'res',
                cap: 'cap',
                ind: 'ind',
                diode: 'diode',
                lamp: 'lamp',
                fuse: 'fuse',
                sw: 'sw',
                msw: 'msw',
                spice: 'spice',
                relay: 'relay',
                chip: 'chip',
                none: '',
              } as Record<string, string>
            )[my.acts]
          : part.kind;
      if (!act) {
        // a part with no model is left out, and every result says so; a connector or test point has nothing to model
        if (my?.imported !== 'point') this.left.push(part.ref + (part.unit ?? ''));
        continue;
      }
      const pmap: Record<string, string> | null = my
          ? {
              a: my.pins[0],
              b: my.pins[1] ?? my.pins[0],
              k: my.pins[1] ?? my.pins[0],
              '+': my.pins[0],
              '−': my.pins[1] ?? my.pins[0],
            }
          : null,
        p: CPart = my ? { ...part, kind: act } : part;
      refNow = p.ref + (p.unit ?? '');
      // every number beyond the part's own value comes from its data; nothing is assumed
      const D = (key: string) => {
          const v = this.setup.data?.[part.id]?.[key];
          if (typeof v !== 'number' || !isFinite(v))
            throw new Error(`${refNow} ${p.value} needs its ${key} filled in.`);
          return v;
        },
        has = (key: string) => typeof this.setup.data?.[part.id]?.[key] === 'number';
      const hasText = (key: string) => {
          const v = this.setup.data?.[part.id]?.[key];
          return typeof v === 'string' && !!v.trim();
        },
        text = (key: string) => {
          if (!hasText(key)) throw new Error(`${refNow} ${p.value} needs its ${key} filled in.`);
          return this.setup.data![part.id][key] as string;
        };
      const need = (ok: boolean, what: string) => {
        if (!ok) throw new Error(`${refNow} ${what}.`);
      };
      const e = (pin: string) => this.ends({ part: p.id, pin: my?.pins.includes(pin) ? pin : (pmap?.[pin] ?? pin) }),
        V = (pin: string) => (x: Float64Array) => {
          const i = e(pin);
          return i < 0 ? 0 : x[i];
        };
      const two = (q: (x: Float64Array) => number, pin1: string, pin2: string) =>
        this.meters.push({
          part: p,
          f: x => {
            const i = q(x),
              va = V(pin1)(x),
              vb = V(pin2)(x);
            return { [`v:${pin1}`]: va, [`v:${pin2}`]: vb, i, p: (va - vb) * i };
          },
        });
      const cur2 = (res: Resistor) => (x: Float64Array) =>
        ((res.a < 0 ? 0 : x[res.a]) - (res.b < 0 ? 0 : x[res.b])) * res.g;
      const pinl = Object.keys(KIND[p.kind]?.pins ?? {}),
        F = p.fault,
        vary = p.vary ?? 1;
      // fault scenarios (the troubleshooting simulator's), not properties of a real part
      if (F === 'open' && !/^(triode|pentode|tdiode)$/.test(p.kind)) continue;
      if (F === 'short' && pinl.length >= 2) {
        const r = res(e(pinl[0]), e(pinl[pinl.length - 1]), 0.5, false);
        two(cur2(r), pinl[0], pinl[pinl.length - 1]);
        continue;
      }
      if (F === 'leaky' && pinl.length >= 2)
        res(e(pinl[0]), e(pinl[pinl.length - 1]), p.kind === 'ecap' || p.kind === 'canecap' ? 5e3 : 2e5, false);
      // a value that is a panel label ("SPEED SPEED") takes its number from the part number field ("… 10k linear")
      const fromMpn = !(parseVal(p.value) > 0) && p.mpn ? valueInText(p.kind, p.mpn) : undefined;
      if (fromMpn) this.warn.push(`${p.ref}: its value "${p.value}" has no number, so ${fromMpn} is taken from its part number field.`);
      const val0 = fromMpn ? parseVal(fromMpn) : parseVal(p.value),
        val = val0 * (F === 'drift' ? 2.5 : F === 'dry' ? 0.04 : 1) * vary;
      const sw = (
        a: number,
        b: number,
        on: boolean,
        kind: Switch['kind'],
        gOn: number,
        gOff: number,
        extra: Partial<Switch> = {},
      ) => add(this.switches, { a, b, on, kind, gOn, gOff, ...extra });
      const ideal = (ohm: number) => (ohm > 0 ? 1 / ohm : 1e6);
      STAMPS[p.kind]?.({
        host: this,
        c: circuit,
        p,
        p0: part,
        refNow,
        val,
        val0,
        vary,
        F,
        sat,
        D,
        has,
        text,
        hasText,
        need,
        e,
        V,
        nn,
        add,
        res,
        cap,
        src,
        sw,
        ideal,
        two,
        cur2,
      });
    }
    // hum pickup: the heater wiring couples into each grid through its measured heater–grid capacitance, and into each cathode through its heater–cathode leakage
    if (this.setup.hum && this.tubes.length) {
      refNow = 'heater wiring';
      const ptx = circuit.parts.find(part => part.kind === 'ptx');
      let hn = ptx ? this.ends({ part: ptx.id, pin: 'f1' }) : -1;
      if (hn < 0) {
        const part = circuit.parts.find(part => /^(triode|pentode)$/.test(part.kind)),
          vh = part
            ? (this.setup.data?.[part.id]?.vh as number) ||
              parseFloat((this.setup.tubes[part.value.toUpperCase()]?.heat ?? '').split('/')[0])
            : NaN;
        if (!isFinite(vh)) throw new Error('Hum pickup needs the heater voltage.');
        hn = nn();
        const hk = vh * Math.SQRT2,
          w = 2 * Math.PI * this.mains;
        src(hn, -1, 1e6, (t, dc) => (dc ? 0 : hk * Math.sin(w * t)), `DC 0 SIN(0 ${hk} ${this.mains})`);
      }
      for (const tube of this.tubes) {
        if (tube.kind === 'dio') continue;
        const d = this.setup.data?.[tube.id ?? ''] ?? {},
          chg = d.chg,
          rhk = d.rhk;
        if (typeof chg !== 'number' || typeof rhk !== 'number')
          throw new Error(`${tube.ref} needs its heater–grid capacitance and heater–cathode leakage for hum pickup.`);
        if (tube.pg >= 0 && chg > 0) cap(hn, tube.pg, chg * 1e-12);
        if (tube.pk >= 0 && rhk > 0) res(hn, tube.pk, rhk * 1e6, false);
      }
    }
    this.n = k;
    this.roots = roots;
    this.x = new Float64Array(k);
    this.r = new Float64Array(k);
    for (const [r, i] of idx) this.nodeOf.set(r, i);
    // nodes that touch something nonlinear are solved each iteration; the rest are folded away
    const flag = new Uint8Array(k),
      mark = (...a: number[]) =>
        a.forEach(i => {
          if (i >= 0) flag[i] = 1;
        });
    for (const diode of this.diodes) mark(diode.a, diode.b);
    for (const t of this.tubes) mark(t.pa, t.pg, t.ps, t.pk);
    for (const s of this.switches) mark(s.a, s.b);
    for (const m of this.cores) mark(m.a, m.b);
    for (const d of this.devices) mark(...d.nodes);
    const lin: number[] = [],
      non: number[] = [];
    for (let i = 0; i < k; i++) (flag[i] ? non : lin).push(i);
    const order = [...lin, ...non],
      at = new Int32Array(k);
    order.forEach((o, i) => (at[o] = i));
    this.linearCount = lin.length;
    this.nonlinearCount = non.length;
    const re = (i: number) => (i < 0 ? i : at[i]);
    for (const l of [
      this.resistors,
      this.capacitors,
      this.inductors,
      this.sources,
      this.diodes,
      this.switches,
      this.cores,
    ] as { a: number; b: number }[][])
      for (const e of l) {
        e.a = re(e.a);
        e.b = re(e.b);
      }
    for (const wind of this.windings) wind.w = wind.w.map(([a, b]) => [re(a), re(b)]);
    for (const d of this.devices) d.nodes = d.nodes.map(re);
    for (const pr of this.probes) for (let i = 0; i < pr.length; i++) pr[i] = re(pr[i]);
    for (const d of this.acDrive) {
      d.a = re(d.a);
      d.b = re(d.b);
    }
    for (const t of this.tubes) {
      t.pa = re(t.pa);
      t.pg = t.pg === -2 ? -2 : re(t.pg);
      t.ps = t.ps === -2 ? -2 : re(t.ps);
      t.pk = re(t.pk);
      t.pins[0] = t.pa;
      t.pins[1] = t.pg;
      t.pins[2] = t.ps;
    }
    const ends0 = this.ends;
    this.ends = end => re(ends0(end));
    for (const [r, i] of this.nodeOf) this.nodeOf.set(r, at[i]);
    const rr: string[] = [];
    roots.forEach((r, i) => (rr[at[i]] = r));
    this.roots = rr;
    const io: string[] = [];
    this.innerOf.forEach((r, i) => (io[at[i]] = r));
    this.innerOf = io;
    this.tieIslands(k);
    const m = this.nonlinearCount;
    // big boards: the sparse solver (the dense one's work grows with the cube of the node count)
    // (FURFORM_SOLVER in the environment overrides it, for the tests)
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.FURFORM_SOLVER as SimSetup['solver'] | undefined,
      how = env ?? this.setup.solver ?? 'auto';
    this.sparse = how === 'sparse' || (how === 'auto' && k > SPARSE_FROM);
    this.moveBy = new Float64Array(k);
    this.y = new Float64Array(this.sparse ? 0 : this.linearCount);
    this.Mn = new Float64Array(this.sparse ? 0 : m * m);
    this.rn = new Float64Array(m);
    this.pn = new Int32Array(m);
    this.z = new Float64Array(m);
    this.xn = new Float64Array(m);
    this.sol = new Float64Array(m);
  }
  /** The input signal at time t for a source whose own setting is amplitude a, frequency f. */
  tin = 1e9;
  liveV = 0;
  /** Used by the stamp functions in sim/stamps. */
  input(t: number, a: number, f: number) {
    t -= this.tin;
    if (t < 0) return 0;
    const g = this.gen;
    if (g.wave === 'part') return a * Math.sin(2 * Math.PI * f * t);
    const A = g.level,
      F = g.f;
    switch (g.wave) {
      case 'sine':
        return A * Math.sin(2 * Math.PI * F * t);
      case 'square':
        return A * (Math.sin(2 * Math.PI * F * t) >= 0 ? 1 : -1);
      case 'tri': {
        const ph = (F * t) % 1;
        return A * (ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph);
      }
      case 'sweep': {
        const f0 = 20,
          f1 = 20000,
          T0 = Math.max(0.1, this.dur),
          kk = Math.log(f1 / f0);
        return A * Math.sin(((2 * Math.PI * f0 * T0) / kk) * (Math.exp((kk * Math.min(t, T0)) / T0) - 1));
      }
      case 'live':
        return this.liveV;
      case 'chord':
        return (
          (A / 3) *
          (Math.sin(2 * Math.PI * F * t) +
            Math.sin(2 * Math.PI * F * 1.2599 * t) +
            Math.sin(2 * Math.PI * F * 1.4983 * t))
        );
      default: {
        const b = this.genBuf;
        if (!b) return 0;
        const p = t * this.genRate,
          i = Math.floor(p);
        if (i < 0 || i + 1 >= b.length) return 0;
        return A * (b[i] + (b[i + 1] - b[i]) * (p - i));
      }
    }
  }
  private prepGen(fs: number) {
    const g = this.gen;
    this.genBuf = null;
    if (g.wave === 'file' && g.file) {
      this.genBuf = g.file;
      this.genRate = g.fileRate ?? fs;
      return;
    }
    if (g.wave === 'pluck' || g.wave === 'noise') {
      const N = Math.ceil((this.dur + 0.1) * fs),
        b = new Float32Array(N);
      let seed = 12345;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
      if (g.wave === 'noise') for (let i = 0; i < N; i++) b[i] = rnd() * 0.6;
      else {
        const notes = [g.f, g.f * 1.4983, g.f * 2, g.f * 2.5198],
          step = Math.max(0.35, this.dur / 4);
        notes.forEach((f, n) => {
          const P = Math.max(2, Math.round(fs / f)),
            ring = new Float32Array(P);
          for (let i = 0; i < P; i++) ring[i] = rnd() * 0.5;
          const s0 = Math.round(((n * step) % Math.max(this.dur, 0.01)) * fs);
          let p = 0;
          for (let i = s0; i < N; i++) {
            const nx = (p + 1) % P,
              v = 0.4985 * (ring[p] + ring[nx]);
            b[i] += ring[p];
            ring[p] = v;
            p = nx;
          }
        });
        let pk = 0;
        for (const v of b) pk = Math.max(pk, Math.abs(v));
        if (pk) for (let i = 0; i < N; i++) b[i] /= pk;
      }
      this.genBuf = b;
      this.genRate = fs;
    }
  }

  // ---------- assembling: backward Euler for the first step after a change, then second-order Gear (BDF2) ----------
  private fdt = NaN;
  private ford = 0;
  private fold(dt: number) {
    const o2 = dt && this.order === 2;
    if (dt === this.fdt && (o2 ? 2 : 1) === this.ford && this.key) return true;
    const key = dt ? `t${dt}o${o2 ? 2 : 1}` : 'dc';
    if (this.key === key) {
      this.fdt = dt;
      this.ford = o2 ? 2 : 1;
      return true;
    }
    if (this.sparse) return this.foldSparse(dt, !!o2, key);
    const n = this.n,
      M = new Float64Array(n * n),
      add = (r: number, c: number, v: number) => {
        if (r >= 0 && c >= 0) M[r * n + c] += v;
      };
    const G = (a: number, b: number, g: number) => {
        add(a, a, g);
        add(b, b, g);
        add(a, b, -g);
        add(b, a, -g);
      },
      al = o2 ? 1.5 : 1;
    for (let i = 0; i < n; i++) M[i * n + i] += GMIN;
    for (const res of this.resistors) G(res.a, res.b, res.g);
    for (const v of this.sources) G(v.a, v.b, v.g);
    for (const cap of this.capacitors) if (dt) G(cap.a, cap.b, (al * cap.c) / dt);
    for (const ind of this.inductors) G(ind.a, ind.b, dt ? dt / (al * ind.l) : LDC);
    for (const wind of this.windings) {
      if (!dt) {
        for (const [a, b] of wind.w) G(a, b, LDC);
        continue;
      }
      for (let p = 0; p < wind.w.length; p++)
        for (let q = 0; q < wind.w.length; q++) {
          const g = (dt / al) * wind.G[p][q],
            [a, b] = wind.w[p],
            [c, d] = wind.w[q];
          add(a, c, g);
          add(a, d, -g);
          add(b, c, -g);
          add(b, d, g);
        }
    }
    const Lc = this.linearCount,
      m = this.nonlinearCount,
      A = new Float64Array(Lc * Lc),
      W = new Float64Array(Lc * m),
      Cm = new Float64Array(m * Lc),
      Sx = new Float64Array(m * m),
      piv = new Int32Array(Lc);
    for (let i = 0; i < Lc; i++) for (let j = 0; j < Lc; j++) A[i * Lc + j] = M[i * n + j];
    if (Lc && !lu(A, Lc, piv)) return false;
    const col = new Float64Array(Lc);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < Lc; i++) col[i] = M[i * n + Lc + j];
      if (Lc) lus(A, Lc, piv, col);
      for (let i = 0; i < Lc; i++) W[i * m + j] = col[i];
    }
    for (let i = 0; i < m; i++) for (let j = 0; j < Lc; j++) Cm[i * Lc + j] = M[(Lc + i) * n + j];
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m; j++) {
        let s = M[(Lc + i) * n + Lc + j];
        for (let q = 0; q < Lc; q++) s -= Cm[i * Lc + q] * W[q * m + j];
        Sx[i * m + j] = s;
      }
    Object.assign(this, { A, W, Cm, Sx, piv, key });
    this.fdt = dt;
    this.ford = o2 ? 2 : 1;
    return true;
  }
  /** The linear elements' stamps (conductances, and capacitors and inductors as their companion conductances). */
  private stampLinear(add: (r: number, c: number, v: number) => void, dt: number, o2: boolean) {
    const G = (a: number, b: number, g: number) => {
        add(a, a, g);
        add(b, b, g);
        add(a, b, -g);
        add(b, a, -g);
      },
      al = o2 ? 1.5 : 1;
    for (let i = 0; i < this.n; i++) add(i, i, GMIN);
    for (const res of this.resistors) G(res.a, res.b, res.g);
    for (const v of this.sources) G(v.a, v.b, v.g);
    for (const cap of this.capacitors) if (dt) G(cap.a, cap.b, (al * cap.c) / dt);
    for (const ind of this.inductors) G(ind.a, ind.b, dt ? dt / (al * ind.l) : LDC);
    for (const wind of this.windings) {
      if (!dt) {
        for (const [a, b] of wind.w) G(a, b, LDC);
        continue;
      }
      for (let p = 0; p < wind.w.length; p++)
        for (let q = 0; q < wind.w.length; q++) {
          const g = (dt / al) * wind.G[p][q],
            [a, b] = wind.w[p],
            [c, d] = wind.w[q];
          add(a, c, g);
          add(a, d, -g);
          add(b, c, -g);
          add(b, d, g);
        }
    }
  }
  // ---------- the sparse solver, for big boards ----------
  /** solved with the sparse LU (whole matrix each Newton iteration) rather than the folded dense one */
  sparse = false;
  private S: SparseLU | null = null;
  private sbase: Float64Array | null = null;
  private xf: Float64Array | null = null;
  private rr: Float64Array | null = null;
  /** The sparse matrix's pattern: every linear stamp, and every pair of nodes of each nonlinear element. */
  private sparsePattern(): [number, number][] {
    const out: [number, number][] = [],
      clique = (ns: number[]) => {
        const v = ns.filter(i => i >= 0);
        for (const a of v) for (const b of v) out.push([a, b]);
      };
    this.stampLinear((r, c) => {
      if (r >= 0 && c >= 0) out.push([r, c]);
    }, 1, true);
    for (const d of this.diodes) clique([d.a, d.b]);
    for (const sw of this.switches) clique([sw.a, sw.b]);
    for (const g of this.cores) clique([g.a, g.b]);
    for (const t of this.tubes) clique([t.pa, t.pg, t.ps, t.pk].filter(i => i !== -2));
    for (const d of this.devices) clique(d.nodes);
    return out;
  }
  private foldSparse(dt: number, o2: boolean, key: string): boolean {
    if (!this.S) {
      this.S = new SparseLU(this.n, this.sparsePattern());
      this.xf = new Float64Array(this.n);
      this.rr = new Float64Array(this.n);
    }
    const S = this.S;
    S.v.fill(0);
    this.stampLinear((r, c, v) => S.add(r, c, v), dt, o2);
    if (S.grew) {
      S.reanalyse();
      this.stampLinear((r, c, v) => S.add(r, c, v), dt, o2);
    }
    this.sbase = S.v.slice();
    this.key = key;
    this.fdt = dt;
    this.ford = o2 ? 2 : 1;
    return true;
  }
  /** Newton on the whole matrix with the sparse LU. Nonlinear nodes' updates are limited as in the dense solver;
   *  linear nodes take the full update. */
  private newtonSparse(dt: number, maxIt: number, clamp: number): number {
    const S = this.S!,
      n = this.n,
      Lc = this.linearCount,
      x = this.x,
      xf = this.xf!,
      rr = this.rr!;
    xf.set(x);
    const X = (i: number) => (i < 0 ? 0 : xf[i]),
      add = (a: number, b: number, v: number) => S.add(a, b, v),
      inj = (a: number, v: number) => {
        if (a >= 0) rr[a] += v;
      };
    const o2 = this.order === 2,
      beta = dt ? (o2 ? (2 * dt) / 3 : dt) : 0,
      gs = this.gstep;
    let it = 0,
      conv = false;
    for (; it < maxIt; it++) {
      S.v.set(this.sbase!);
      rr.set(this.r);
      if (gs) for (let i = Lc; i < n; i++) S.add(i, i, gs);
      const moved = this.stampNonlinear(X, add, inj, dt, o2, beta);
      if (S.grew) {
        // an element put a number where the pattern had none: redo the pattern and this iteration
        S.reanalyse();
        S.v.fill(0);
        this.stampLinear((r, c, v) => S.add(r, c, v), this.fdt, this.ford === 2);
        this.sbase = S.v.slice();
        it--;
        continue;
      }
      if (!S.factor()) return -1;
      S.solve(rr);
      let worst = 0;
      for (let i = 0; i < Lc; i++) {
        if (!isFinite(rr[i])) return -1;
        xf[i] = rr[i];
      }
      for (let i = Lc; i < n; i++) {
        let dv = (rr[i] - xf[i]) * (it > 12 ? 0.6 : 1);
        if (!isFinite(dv)) return -1;
        if (Math.abs(dv) > clamp) dv = Math.sign(dv) * clamp;
        xf[i] += dv;
        const q = Math.abs(dv) / (1e-4 + 1e-5 * Math.abs(xf[i]));
        this.moveBy[i] = q;
        worst = Math.max(worst, q);
      }
      if (worst < 1 && !moved) {
        it++;
        conv = true;
        break;
      }
    }
    x.set(xf);
    return conv ? it : maxIt + 1;
  }
  /** how far each nonlinear node moved in Newton's last iteration, in units of its tolerance (for naming the nets
   *  that don't settle) */
  private moveBy = new Float64Array(0);
  /** The nets still moving when Newton last gave up, most first: each named by a part pin on it ("U101.6"). */
  unsettledNets(k = 6): string[] {
    const idx = [...this.moveBy.keys()].filter(i => this.moveBy[i] >= 1).sort((a, b) => this.moveBy[b] - this.moveBy[a]);
    if (!idx.length && this.S && this.S.bad >= 0) return [`${this.netLabel(this.S.bad)} (its equation couldn't be solved: nothing sets its voltage)`];
    return idx.slice(0, k).map(i => this.netLabel(i));
  }
  /** the part each internal node was made for (a node inside a chip's model), by node */
  private innerOf: string[] = [];
  /** A node by a part pin on it: the part's reference and the design's pin number where it has one. */
  netLabel(i: number): string {
    const root = this.roots[i] ?? '';
    const dot = root.lastIndexOf('.');
    if (!root && this.innerOf[i]) return `inside ${this.innerOf[i]}`;
    if (dot < 0) return root || `node ${i}`;
    const id = root.slice(0, dot),
      pin = root.slice(dot + 1),
      part = this.setup.c.parts.find(p => p.id === id);
    return part ? `${part.ref}${part.unit ?? ''}.${part.pinNo?.[pin] ?? pin}` : root;
  }
  private lam = 1;
  /** gmin stepping's extra conductance to ground on each nonlinear node (0 except while it runs) */
  private gstep = 0;
  /** Finds the operating point by gmin stepping: a large conductance to ground on every nonlinear node, lowered in steps,
   *  each step starting from the last answer, as SPICE does when plain Newton fails. */
  private gminStep(): { ok: boolean; iters: number } {
    let iters = 0,
      g = 1e-2,
      ratio = 10,
      good = this.x.slice();
    this.x.fill(0);
    this.rhs(0, 0, 1);
    for (let tries = 0; tries < 200; tries++) {
      this.gstep = g;
      const it = this.newton(0, 100, 10);
      iters += Math.abs(it);
      if (it >= 0 && it <= 100) {
        good = this.x.slice();
        if (g === 0) return { ok: true, iters };
        g = g / ratio < 1e-12 ? 0 : g / ratio;
        ratio = Math.min(ratio * 2, 10);
      } else {
        // back to the last good answer, with a smaller step down
        this.x.set(good);
        if (g === 0) g = 1e-12;
        g *= ratio;
        ratio = Math.sqrt(ratio);
        if (ratio < 1.001) break;
        g /= ratio;
      }
    }
    this.gstep = 0;
    return { ok: false, iters };
  }
  private rhs(dt: number, t: number, lam: number) {
    this.lam = lam;
    const r = this.r;
    r.fill(0);
    const I = (a: number, b: number, i: number) => {
        if (a >= 0) r[a] -= i;
        if (b >= 0) r[b] += i;
      },
      o2 = this.order === 2;
    for (const v of this.sources) {
      v.v = v.f(t, !dt) * lam;
      I(v.a, v.b, -v.g * v.v);
    }
    if (!dt) return;
    if (this.noiseOn) {
      const bw = 0.5 / dt;
      for (const res of this.resistors)
        if (res.noisy) I(res.a, res.b, Math.sqrt(4 * KB * TEMP * res.g * bw) * gauss(this.rnd)); // thermal noise in every resistor, Johnson's 4kTR
      for (const tube of this.tubes) {
        const ia = Math.max(0, tube.I[0]),
          gm = Math.max(1e-9, tube.J[1]);
        if (ia > 1e-7 && tube.kind !== 'dio') {
          if (!(tube.req! > 0))
            throw new Error(`${tube.ref} needs its equivalent noise resistance for a run with noise.`);
          I(tube.pa, tube.pk, Math.sqrt(4 * KB * TEMP * tube.req! * gm * gm * bw) * gauss(this.rnd));
        }
      }
    } // each tube's measured equivalent noise resistance, referred to its plate current
    else {
      let z = this.wh;
      for (let i = 0; i < this.n; i++) {
        z ^= z << 13;
        z ^= z >>> 17;
        z ^= z << 5;
        r[i] += (z | 0) * 4.7e-21;
      }
      this.wh = z;
    } // a whisper (±1e-11 A), so oscillators start as real ones do
    for (const cap of this.capacitors)
      I(cap.a, cap.b, o2 ? (-cap.c / dt) * (2 * cap.v - 0.5 * cap.v2) : (-cap.c / dt) * cap.v);
    for (const ind of this.inductors) I(ind.a, ind.b, o2 ? (2 * ind.i - 0.5 * ind.i2) / 1.5 : ind.i);
    for (const wind of this.windings)
      wind.w.forEach(([a, b], j) => I(a, b, o2 ? (2 * wind.i[j] - 0.5 * wind.i2[j]) / 1.5 : wind.i[j]));
    for (const g of this.cores) I(g.a, g.b, g.h);
  }
  /** Newton on the nonlinear nodes. */
  private newton(dt: number, maxIt: number, clamp: number): number {
    if (this.sparse) return this.newtonSparse(dt, maxIt, clamp);
    const Lc = this.linearCount,
      m = this.nonlinearCount,
      x = this.x,
      r = this.r,
      y = this.y;
    for (let i = 0; i < Lc; i++) y[i] = r[i];
    if (Lc) lus(this.A, Lc, this.piv, y);
    if (!m) {
      for (let i = 0; i < Lc; i++) x[i] = y[i];
      return 1;
    }
    const z = this.z,
      Cm = this.Cm;
    for (let i = 0; i < m; i++) {
      let s = r[Lc + i];
      for (let q = 0; q < Lc; q++) s -= Cm[i * Lc + q] * y[q];
      z[i] = s;
    }
    const Mn = this.Mn,
      rn = this.rn,
      xn = this.xn,
      sol = this.sol;
    for (let i = 0; i < m; i++) xn[i] = x[Lc + i];
    const X = (i: number) => (i < 0 ? 0 : xn[i - Lc]),
      add = (a: number, b: number, v: number) => {
        if (a >= 0 && b >= 0) Mn[(a - Lc) * m + b - Lc] += v;
      },
      inj = (a: number, v: number) => {
        if (a >= 0) rn[a - Lc] += v;
      };
    const o2 = this.order === 2,
      beta = dt ? (o2 ? (2 * dt) / 3 : dt) : 0;
    let it = 0,
      conv = false;
    const gs = this.gstep;
    for (; it < maxIt; it++) {
      Mn.set(this.Sx);
      rn.set(z);
      // gmin stepping: a conductance from every nonlinear node to ground while the operating point is found
      if (gs) for (let i = 0; i < m; i++) Mn[i * m + i] += gs;
      const moved = this.stampNonlinear(X, add, inj, dt, o2, beta);
      const ok = lu(Mn, m, this.pn);
      if (!ok) return -1;
      sol.set(rn);
      lus(Mn, m, this.pn, sol);
      let worst = 0;
      for (let i = 0; i < m; i++) {
        let dv = (sol[i] - xn[i]) * (it > 12 ? 0.6 : 1);
        if (!isFinite(dv)) return -1;
        if (Math.abs(dv) > clamp) dv = Math.sign(dv) * clamp;
        xn[i] += dv;
        const q = Math.abs(dv) / (1e-4 + 1e-5 * Math.abs(xn[i]));
        this.moveBy[Lc + i] = q;
        worst = Math.max(worst, q);
      }
      if (worst < 1 && !moved) {
        it++;
        conv = true;
        break;
      }
    }
    for (let i = 0; i < m; i++) x[Lc + i] = xn[i];
    for (let i = 0; i < Lc; i++) {
      let s = y[i];
      for (let j = 0; j < m; j++) s -= this.W[i * m + j] * xn[j];
      x[i] = s;
    }
    return conv ? it : maxIt + 1;
  }
  /** Stamps every nonlinear element, linearised at X, through add (matrix) and inj (right side). True if a SPICE
   *  device limited its step (so Newton isn't done yet). */
  private stampNonlinear(
    X: (i: number) => number,
    add: (a: number, b: number, v: number) => void,
    inj: (a: number, v: number) => void,
    dt: number,
    o2: boolean,
    beta: number,
  ): boolean {
    for (const diode of this.diodes) {
      const v = diodeLimit(diode, X(diode.a) - X(diode.b));
      diode.vl = v;
      const [id, gd] = diodeIV(diode, v),
        ieq = id - gd * v;
      add(diode.a, diode.a, gd);
      add(diode.b, diode.b, gd);
      add(diode.a, diode.b, -gd);
      add(diode.b, diode.a, -gd);
      inj(diode.a, -ieq);
      inj(diode.b, ieq);
    }
    for (const sw of this.switches) {
      const g = sw.on ? sw.gOn : sw.gOff;
      let i0 = 0;
      if (sw.kind === 'neon' && sw.on) {
        const v = X(sw.a) - X(sw.b),
          sg = v >= 0 ? 1 : -1;
        i0 = -sg * sw.maint! * g;
      }
      add(sw.a, sw.a, g);
      add(sw.b, sw.b, g);
      add(sw.a, sw.b, -g);
      add(sw.b, sw.a, -g);
      inj(sw.a, -i0);
      inj(sw.b, i0);
    }
    if (dt)
      for (const g of this.cores) {
        // core saturation: i = F(phi) − phi/L0 on top of the linear magnetizing inductance already in the windings
        const v = X(g.a) - X(g.b),
          ph0 = o2 ? (4 * g.phi - g.phi2) / 3 : g.phi,
          ph = ph0 + beta * v,
          u = ph / g.phis,
          u2 = u * u,
          u8 = u2 * u2 * u2 * u2,
          c4 = 4;
        const i = (ph / g.L0) * c4 * u8,
          di = ((c4 * 9 * u8) / g.L0) * beta,
          ieq = i - di * v;
        add(g.a, g.a, di);
        add(g.b, g.b, di);
        add(g.a, g.b, -di);
        add(g.b, g.a, -di);
        inj(g.a, -ieq);
        inj(g.b, ieq);
      }
    for (const tube of this.tubes) {
      const vk = X(tube.pk),
        va = X(tube.pa) - vk,
        vg = tube.pg === -2 ? 0 : X(tube.pg) - vk,
        vs = tube.ps === -2 ? 0 : X(tube.ps) - vk;
      (this.exact ? exactEval : tabEval)(tube.tab, va, vg, vs, tube.I, tube.J);
      if (tube.k !== 1) {
        for (let q = 0; q < 3; q++) tube.I[q] *= tube.k;
        for (let q = 0; q < 9; q++) tube.J[q] *= tube.k;
      }
      const pins = tube.pins,
        vv = tube.vv;
      vv[0] = va;
      vv[1] = vg;
      vv[2] = vs;
      for (let p = 0; p < 3; p++) {
        const np = pins[p];
        if (np === -2) continue;
        let i0 = tube.I[p],
          sk = 0;
        for (let q = 0; q < 3; q++) {
          const nq = pins[q];
          if (nq === -2) continue;
          const j = tube.J[p * 3 + q];
          i0 -= j * vv[q];
          add(np, nq, j);
          add(tube.pk, nq, -j);
          sk += j;
        }
        add(np, tube.pk, -sk);
        add(tube.pk, tube.pk, sk);
        inj(np, -i0);
        inj(tube.pk, i0);
      }
    }
  let moved = false;
    if (this.devices.length) {
      const L = { X, add, inj, dt, o2, t: this.t, lam: this.lam, moved: false };
      for (const d of this.devices) d.load(L);
      moved = L.moved;
    }
    return moved;
  }
  V0 = (i: number) => (i < 0 ? 0 : this.x[i]);
  private accept(dt: number) {
    const X = this.V0,
      o2 = dt && this.order === 2;
    for (const cap of this.capacitors) {
      const v = X(cap.a) - X(cap.b);
      cap.i = dt ? (o2 ? (cap.c / dt) * (1.5 * v - 2 * cap.v + 0.5 * cap.v2) : (cap.c / dt) * (v - cap.v)) : 0;
      cap.v2 = dt ? cap.v : v;
      cap.v = v;
    }
    for (const ind of this.inductors) {
      const v = X(ind.a) - X(ind.b),
        i = dt ? (o2 ? (2 * ind.i - 0.5 * ind.i2 + (dt * v) / ind.l) / 1.5 : ind.i + (dt / ind.l) * v) : LDC * v;
      ind.i2 = dt ? ind.i : i;
      ind.i = i;
    }
    for (const wind of this.windings) {
      const nw = wind.w.length,
        v = (wind.tv ??= new Float64Array(nw)),
        nx = (wind.tn ??= new Float64Array(nw));
      for (let p = 0; p < nw; p++) v[p] = X(wind.w[p][0]) - X(wind.w[p][1]);
      for (let p = 0; p < nw; p++) {
        if (!dt) {
          nx[p] = LDC * v[p];
          continue;
        }
        let s = 0;
        const Gp = wind.G[p];
        for (let q = 0; q < nw; q++) s += Gp[q] * v[q];
        nx[p] = o2 ? (2 * wind.i[p] - 0.5 * wind.i2[p] + dt * s) / 1.5 : wind.i[p] + dt * s;
      }
      for (let p = 0; p < nw; p++) {
        wind.i2[p] = dt ? wind.i[p] : nx[p];
        wind.i[p] = nx[p];
      }
    }
    for (const g of this.cores) {
      if (!dt) {
        let s = 0;
        g.k.w.forEach((_, j) => (s += Math.sqrt(g.k.Lw[j] / g.k.Lw[0]) * g.k.i[j]));
        g.phi = g.phi2 = g.L0 * s;
        g.h = 0;
        continue;
      }
      const v = X(g.a) - X(g.b),
        ph = o2 ? (4 * g.phi - g.phi2) / 3 + ((2 * dt) / 3) * v : g.phi + dt * v;
      g.h = Math.max(-g.hc, Math.min(g.hc, g.h + ((ph - g.phi) / g.L0) * 6));
      g.phi2 = g.phi;
      g.phi = ph;
    }
    let changed = false;
    for (const sw of this.switches) {
      const v = X(sw.a) - X(sw.b);
      if (sw.kind === 'neon') {
        const sg = v >= 0 ? 1 : -1;
        sw.i = sw.on ? (v - sg * sw.maint!) * sw.gOn : v * sw.gOff;
        if (!dt) continue;
        if (!sw.on && Math.abs(v) > sw.strike!) {
          sw.on = true;
          changed = true;
        } else if (sw.on && sw.i * sg < sw.iext!) {
          sw.on = false;
          changed = true;
        }
      } else if (sw.kind === 'relay' && !sw.relay) {
        const ic = Math.abs((X(sw.coil!.a) - X(sw.coil!.b)) * sw.coil!.g),
          pull = Math.abs(sw.pull!),
          drop = sw.drop!,
          energised = ic > (sw.pull! > 0 ? (sw.on ? drop : pull) : sw.on ? pull : drop),
          want = sw.pull! > 0 ? energised : !energised;
        if (want !== sw.on) {
          sw.on = want;
          changed = true;
        }
      }
    }
    // relays: the contacts follow the coil current across the pull-in or drop-out level after the operate or release
    // time, all together; at the operating point (no time) they settle at once
    for (const r of this.relays) {
      const ic = Math.abs(r.ind ? r.ind.i : (X(r.coil.a) - X(r.coil.b)) * r.coil.g),
        energised = ic > (r.closed ? r.drop : r.pull);
      if (energised === r.closed) {
        r.since = undefined;
        continue;
      }
      if (dt) {
        r.since ??= this.t;
        if (this.t - r.since < (energised ? r.top : r.trel) - dt / 2) continue;
      }
      r.closed = energised;
      r.since = undefined;
      for (const c of r.contacts) c.on = c.nc ? !energised : energised;
      changed = true;
    }
    for (const d of this.devices) if (d.accept(X, dt, this.t)) changed = true;
    if (dt && this.order === 1) {
      this.order = 2;
    }
    return changed;
  }

  /** Starts a run from every node at zero, with nothing charged (SPICE's UIC): no operating point is solved. */
  startAtZero() {
    this.t = 0;
    this.x.fill(0);
    this.order = 1;
    this.lastDt = 0;
    this.xp = null;
    this.fold(0);
    this.accept(0);
    this.x.fill(0);
  }
  // ---------- analyses ----------
  dcSolve(): { ok: boolean; iters: number } {
    this.dcFromRun = 0;
    this.order = 1;
    this.lastDt = 0;
    this.xp = null;
    if (!this.fold(0)) return { ok: false, iters: 0 };
    let iters = 0;
    for (let pass = 0; pass < 4; pass++) {
      this.rhs(0, 0, 1);
      let it = this.newton(0, 200, 25);
      iters += Math.abs(it);
      if ((it < 0 || it > 200) && this.nonlinearCount) {
        const gm = this.gminStep();
        this.gstep = 0;
        iters += gm.iters;
        if (gm.ok) it = 1;
      }
      if (it < 0 || it > 200) {
        // raise every source from zero in steps, smaller where a step fails; then, as a last resort, switch the
        // circuit on and let it run until it stops moving
        const ss = this.sourceStep();
        iters += ss.iters;
        if (!ss.ok) {
          const pt = this.pseudoTran();
          iters += pt.iters;
          if (!pt.ok) return { ok: false, iters };
        }
      }
      if (!this.accept(0)) break;
    }
    // polish: a few Newton steps on the exact tube models, so the table's interpolation error leaves the operating point
    if (this.tubes.length) {
      const keep = this.x.slice();
      this.exact = true;
      this.rhs(0, 0, 1);
      const it = this.newton(0, 40, 5);
      iters += Math.abs(it);
      if (it < 0 || it > 40) this.x.set(keep);
      this.accept(0);
      this.exact = false;
    }
    this.order = 1;
    return { ok: true, iters };
  }
  /** Source stepping: every source raised from zero in steps, each step starting from the last answer; a step that
   *  fails is taken again a quarter as large, one that works lets the next grow. */
  private sourceStep(): { ok: boolean; iters: number } {
    let iters = 0,
      l = 0,
      h = 0.1;
    this.x.fill(0);
    let good = this.x.slice();
    while (l < 1) {
      const next = Math.min(1, l + h);
      this.rhs(0, 0, next);
      const it = this.newton(0, 100, 10);
      iters += Math.abs(it);
      if (it >= 0 && it <= 100) {
        l = next;
        good = this.x.slice();
        h = Math.min(h * 1.5, 0.25);
      } else {
        this.x.set(good);
        h /= 4;
        if (h < 1e-4) return { ok: false, iters };
      }
    }
    return { ok: true, iters };
  }
  /** Set when the last operating point search had to switch the circuit on and run it, and it never stopped moving
   *  (an oscillator, or a latch with no state of rest): the state is where the run got to, in seconds. */
  dcFromRun = 0;
  /** While set, every source rises from zero over this many seconds (the switch-on run of pseudoTran) */
  private ramp = 0;
  /** Pseudo-transient: the circuit switched on from zero and run with growing time steps (1 us to 2 ms, half a second
   *  at most, and a budget of Newton iterations) until it stops moving, then one more Newton solve from there. */
  private pseudoTran(): { ok: boolean; iters: number } {
    const it0 = this.itersDone;
    this.startAtZero();
    // the supplies rise over the first millisecond, as real ones do, rather than in one step
    this.ramp = 1e-3;
    const prev = this.x.slice();
    let dt = 1e-6,
      quiet = 0;
    // a budget of Newton iterations, so a circuit that never settles costs seconds, not minutes
    for (let k = 0; k < 400 && this.t < 0.5 && this.itersDone - it0 < 20 * this.n + 20000; k++) {
      this.step(dt);
      let big = 0;
      for (let i = 0; i < this.n; i++) big = Math.max(big, Math.abs(this.x[i] - prev[i]) / (1e-3 + 1e-3 * Math.abs(this.x[i])));
      prev.set(this.x);
      quiet = big < 1 && this.t > this.ramp ? quiet + 1 : 0;
      if (quiet >= 5 && dt >= 1e-4) break;
      dt = Math.min(dt * 1.5, 2e-3);
    }
    const ran = this.t;
    this.ramp = 0;
    this.t = 0;
    this.order = 1;
    this.lastDt = 0;
    this.xp = null;
    this.fold(0);
    const keep = this.x.slice();
    this.rhs(0, 0, 1);
    const it = this.newton(0, 200, 25);
    const iters = this.itersDone - it0 + Math.abs(it);
    if (it >= 0 && it <= 200) return { ok: true, iters };
    this.x.set(keep);
    this.dcFromRun = ran;
    return { ok: false, iters };
  }
  /** Newton iterations and time steps so far, for the speed readout. */ stepsDone = 0;
  itersDone = 0;
  private xp: Float64Array | null = null;
  private xq: Float64Array | null = null;
  /** Steps that didn't converge even in the smallest halves, so were taken as they stood. */ stepsUnsettled = 0;
  /** True if the last step switched something (a switch, relay, logic output or latch): the waveform has a corner there. */
  lastEvent = false;
  step(dt: number, depth = 0): boolean {
    // with SPICE devices, a step whose Newton fails is taken again as two halves (down to 1/256 of it)
    const retry = this.devices.length > 0 && depth < 8,
      saved = this.devices.length ? this.x.slice() : null,
      savedXp = retry && this.xp ? this.xp.slice() : null,
      savedOrder = this.order;
    if (dt !== this.lastDt) {
      this.order = 1;
      this.lastDt = dt;
      this.xp = null;
    }
    if (!this.fold(dt)) return true;
    this.t += dt;
    this.rhs(dt, this.t, this.ramp > 0 ? Math.min(1, this.t / this.ramp) : 1);
    // start Newton from a straight-line guess through the last two steps: on smooth waveforms it lands within a hair of the answer
    const Lc = this.linearCount,
      m = this.nonlinearCount,
      x = this.x;
    if (!this.xq) {
      this.xq = new Float64Array(m);
      this.xp = null;
    }
    const xq = this.xq;
    for (let i = 0; i < m; i++) xq[i] = x[Lc + i];
    if (this.xp) {
      const xp = this.xp;
      for (let i = 0; i < m; i++) x[Lc + i] = 2 * xq[i] - xp[i];
    }
    const it = this.newton(dt, 80, 200);
    if ((it < 0 || it > 80) && retry) {
      this.t -= dt;
      this.x.set(saved!);
      for (const d of this.devices) d.seed(this.V0);
      this.order = savedOrder;
      this.xp = savedXp;
      this.itersDone += Math.abs(it);
      const a = this.step(dt / 2, depth + 1),
        b = this.step(dt / 2, depth + 1);
      return a || b;
    }
    if ((it < 0 || it > 80) && this.devices.length) this.stepsUnsettled++;
    this.xp ??= new Float64Array(m);
    this.xp.set(xq);
    this.stepsDone++;
    this.itersDone += Math.abs(it);
    // a step that failed outright keeps the last good solution (a circuit with SPICE devices) or starts again from zero
    if (it < 0) {
      if (saved) this.x.set(saved);
      else this.x.fill(0);
    }
    const was = this.order;
    this.lastEvent = this.accept(dt);
    if (was !== this.order) this.fold(dt);
    return it < 0 || it > 80;
  }
  /** Parts of the circuit joined to the rest by nothing at all (a relay contact pair wired to nothing else, an unused
   *  section's pins): their voltage is set by nothing but gmin, so each Newton solve leaves numerical noise there, and
   *  a variable step can't judge its error. Each gets one 1 kohm tie to ground; being its only connection, it carries
   *  no current and changes nothing else. */
  islands = 0;
  private tieIslands(k: number) {
    const par = Int32Array.from({ length: k + 1 }, (_, i) => i),
      G = k,
      find = (x: number): number => {
        while (par[x] !== x) x = par[x] = par[par[x]];
        return x;
      },
      join = (a: number, b: number) => {
        const ra = find(a < 0 ? G : a),
          rb = find(b < 0 ? G : b);
        if (ra !== rb) par[ra] = rb;
      },
      all = (ns: ArrayLike<number>) => {
        for (let i = 1; i < ns.length; i++) join(ns[0], ns[i]);
      };
    for (const l of [this.resistors, this.capacitors, this.inductors, this.sources, this.diodes, this.switches, this.cores] as { a: number; b: number }[][]) for (const e of l) join(e.a, e.b);
    for (const r of this.relays) join(r.coil.a, r.coil.b);
    for (const w of this.windings) for (const [a, b] of w.w) join(a, b);
    for (const t of this.tubes) all([t.pa, t.pg, t.ps, t.pk].filter(x => x !== undefined));
    for (const d of this.devices) all(d.nodes);
    const done = new Set<number>([find(G)]);
    for (let i = 0; i < k; i++) {
      const r = find(i);
      if (done.has(r)) continue;
      done.add(r);
      this.resistors.push({ a: i, b: -1, g: 1e-3, ref: 'tie of an unconnected part', noisy: false } as Resistor);
      this.islands++;
    }
  }
  /** Saves everything a time step changes (node voltages, the history of every capacitor, inductor, winding and
   *  core, the state of every switch, relay and SPICE device, the noise generator); the function it returns puts it
   *  all back, to take a step again smaller. */
  private save(): () => void {
    // what to save is listed once (and again now and then, for fields that appear later): every number, flag and
    // vector of numbers on the elements; saving then only copies values into buffers kept from step to step
    if (!this.saver || this.stepsDone - this.saverAt > 4096) this.makeSaver();
    const sv = this.saver!;
    sv.save();
    const { t, order, lastDt, wh, stepsDone } = this,
      rs = this.rnd.s;
    sv.x.set(this.x);
    const hadXp = !!this.xp,
      hadXq = !!this.xq;
    if (this.xp) sv.xp.set(this.xp);
    if (this.xq) sv.xq.set(this.xq);
    return () => {
      sv.back();
      this.x.set(sv.x);
      this.xp = hadXp ? sv.xp.slice() : null;
      this.xq = hadXq ? sv.xq.slice() : null;
      Object.assign(this, { t, order, lastDt, wh, stepsDone });
      this.rnd.s = rs;
      // the companion models are made again for the step size the next step uses
      this.lastDt = -1;
    };
  }
  private saver: { save(): void; back(): void; x: Float64Array; xp: Float64Array; xq: Float64Array } | null = null;
  private saverAt = 0;
  private makeSaver() {
    const objs: Record<string, unknown>[] = [...this.capacitors, ...this.inductors, ...this.windings, ...this.cores, ...this.switches, ...this.relays, ...this.devices, ...this.tubes, ...this.sources, ...this.diodes] as never;
    const sc: { o: Record<string, unknown>; k: string; flag: boolean }[] = [],
      vec: { o: Record<string, unknown>; k: string }[] = [];
    for (const o of objs)
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === 'number') sc.push({ o, k, flag: false });
        else if (typeof v === 'boolean') sc.push({ o, k, flag: true });
        else if (v instanceof Float64Array || (Array.isArray(v) && v.length && v.every(e => typeof e === 'number'))) vec.push({ o, k });
      }
    const sb = new Float64Array(sc.length),
      vb: Float64Array[] = vec.map(({ o, k }) => new Float64Array((o[k] as ArrayLike<number>).length));
    const m = this.x.length,
      nl = this.nonlinearCount;
    this.saverAt = this.stepsDone;
    this.saver = {
      x: new Float64Array(m),
      xp: new Float64Array(nl),
      xq: new Float64Array(nl),
      save() {
        for (let i = 0; i < sc.length; i++) {
          const v = sc[i].o[sc[i].k];
          sb[i] = sc[i].flag ? (v ? 1 : 0) : (v as number);
        }
        for (let i = 0; i < vec.length; i++) {
          const a = vec[i].o[vec[i].k] as ArrayLike<number>;
          if (a.length !== vb[i].length) vb[i] = new Float64Array(a.length);
          const b = vb[i];
          for (let j = 0; j < a.length; j++) b[j] = a[j];
        }
      },
      back() {
        for (let i = 0; i < sc.length; i++) sc[i].o[sc[i].k] = sc[i].flag ? sb[i] !== 0 : sb[i];
        for (let i = 0; i < vec.length; i++) {
          const a = vec[i].o[vec[i].k] as number[] | Float64Array,
            b = vb[i];
          if (a.length !== b.length) vec[i].o[vec[i].k] = a instanceof Float64Array ? b.slice() : Array.from(b);
          else for (let j = 0; j < b.length; j++) a[j] = b[j];
        }
      },
    };
  }
  /** The variable step's memory between calls of advance(): step size, the last points for the prediction, and steps
   *  taken, taken again and forced; worst is the node or branch that set the last error. */
  adapt = { dt: 0, t1: NaN, t2: NaN, x1: new Float64Array(0), x2: new Float64Array(0), i1: new Float64Array(0), i2: new Float64Array(0), calm: 0, steps: 0, rejected: 0, forced: 0, worst: -1 };
  /** The branches whose error a variable step judges, as SPICE does: every capacitor, every junction or terminal
   *  charge with some capacitance, by the voltage across it; every inductor and winding, by its current. A node with
   *  no capacitance on it (inside a model, between two junctions with no charge) has no error of its own. */
  resetAdapt() {
    this.adapt = { dt: 0, t1: NaN, t2: NaN, x1: new Float64Array(0), x2: new Float64Array(0), i1: new Float64Array(0), i2: new Float64Array(0), calm: 0, steps: 0, rejected: 0, forced: 0, worst: -1 };
  }
  private storage() {
    const pa: number[] = [],
      pb: number[] = [];
    for (const c of this.capacitors) if (c.c > 0 && !c.lag && (c.a >= 0 || c.b >= 0)) pa.push(c.a), pb.push(c.b);
    for (const d of this.devices)
      for (let k = 0; k < d.qa.length; k++) {
        let cap = false;
        for (let p = 0; p < d.n; p++) if (d.dQ[k * d.n + p] !== 0) cap = true;
        if (cap) pa.push(d.nodes[d.qa[k]]), pb.push(d.nodes[d.qb[k]]);
      }
    return { a: Int32Array.from(pa), b: Int32Array.from(pb) };
  }
  private currents(out: Float64Array) {
    let k = 0;
    for (const l of this.inductors) out[k++] = l.i;
    for (const w of this.windings) for (const v of w.i) out[k++] = v;
    return out;
  }
  /**
   * Runs on to tEnd with steps of its own choosing (R2.4). After each step every storage branch (above) is compared
   * with a prediction through the last three points (a parabola, or a line after a corner); the difference, over
   * 1e-4 V (1e-6 A) plus `rel` of the value, is the step's error. A step whose error is over 1 is taken back and again
   * at a half or a quarter of the size (never below dtMin, dtMax/256 unless given, where it is kept and counted as
   * forced). A step whose error
   * stays under a fifth for two steps in a row lets the size double (quadruple under a fiftieth), up to dtMax. Sizes only halve or double, and
   * hold between changes, so most steps keep the second-order method. A step that switched something (a switch,
   * relay, logic output or latch) is taken again smaller until the switching lands in a step of dtMax/512; it isn't
   * judged (the waveform has a corner there), and the next starts small. each()
   * sees every step kept, with the state before and after it, for results at fixed times.
   */
  advance(tEnd: number, o: { dtMax: number; dtMin?: number; rel?: number; each?: (t0: number, x0: Float64Array, t1: number, x1: Float64Array) => void; trace?: (h: number, err: number, kept: boolean) => void }) {
    const A = this.adapt,
      n = this.x.length,
      dtMin = o.dtMin ?? o.dtMax / 256,
      rel = o.rel ?? 1e-3;
    let nl = this.inductors.length;
    for (const w of this.windings) nl += w.i.length;
    if (A.x1.length !== n || A.i1.length !== nl) {
      A.x1 = new Float64Array(n);
      A.x2 = new Float64Array(n);
      A.i1 = new Float64Array(nl);
      A.i2 = new Float64Array(nl);
      A.t1 = A.t2 = NaN;
    }
    if (!(A.dt > 0)) A.dt = Math.max(dtMin, o.dtMax / 64);
    A.dt = Math.min(Math.max(A.dt, dtMin), o.dtMax);
    const before = new Float64Array(n),
      ib = new Float64Array(nl),
      inow = new Float64Array(nl);
    let br = this.storage(),
      brAt = this.stepsDone;
    const X = (x: Float64Array, i: number) => (i < 0 ? 0 : x[i]);
    while (this.t < tEnd - dtMin * 1e-3) {
      const h = Math.min(A.dt, tEnd - this.t),
        back = this.save(),
        t0 = this.t;
      before.set(this.x);
      this.currents(ib);
      const sd = this.stepsDone,
        bad = this.step(h);
      // Newton couldn't take the step whole (it was taken in pieces, or not settled): too big for Newton, whatever
      // the error says. Unsettled: take it again smaller; in pieces: keep it, and go on at the size that worked.
      if (bad && h > dtMin * 1.0001) {
        back();
        A.dt = Math.max(dtMin, h / 4);
        A.calm = 0;
        A.rejected++;
        continue;
      }
      const pieces = this.stepsDone - sd;
      // which junctions hold charge can change with bias: look again now and then
      if (this.stepsDone - brAt > 2048) (br = this.storage()), (brAt = this.stepsDone);
      let err = 0;
      if (!this.lastEvent && isFinite(A.t1)) {
        const tn = this.t,
          quad = isFinite(A.t2),
          a = A.t2,
          b = A.t1,
          c = t0;
        // Lagrange weights of the prediction at tn through (t2, t1, t0), or the line through (t1, t0)
        const w2 = quad ? ((tn - b) * (tn - c)) / ((a - b) * (a - c)) : 0,
          w1 = quad ? ((tn - a) * (tn - c)) / ((b - a) * (b - c)) : -(tn - c) / (c - b),
          w0 = quad ? ((tn - a) * (tn - b)) / ((c - a) * (c - b)) : 1 + (tn - c) / (c - b);
        for (let k = 0; k < br.a.length; k++) {
          const ia = br.a[k],
            jb = br.b[k],
            v = X(this.x, ia) - X(this.x, jb),
            pred = w2 * (X(A.x2, ia) - X(A.x2, jb)) + w1 * (X(A.x1, ia) - X(A.x1, jb)) + w0 * (X(before, ia) - X(before, jb)),
            e = Math.abs(v - pred) / (1e-4 + rel * Math.abs(v));
          if (e > err) (err = e), (A.worst = ia >= 0 ? ia : jb);
        }
        this.currents(inow);
        for (let k = 0; k < nl; k++) {
          const pred = w2 * A.i2[k] + w1 * A.i1[k] + w0 * ib[k],
            e = Math.abs(inow[k] - pred) / (1e-6 + rel * Math.abs(inow[k]));
          if (e > err) (err = e), (A.worst = -2 - k);
        }
        err /= quad ? 4 : 2;
      }
      // a step that switched something is taken again smaller until the switching falls in a step of dtMax/512,
      // so a latch or switch changes within that of the moment its condition was met
      const locate = this.lastEvent && h > Math.max(dtMin, o.dtMax / 512) * 1.0001;
      o.trace?.(h, err, !(err > 1 && h > dtMin * 1.0001) && !locate);
      if (locate) {
        back();
        A.dt = Math.max(dtMin, o.dtMax / 512, h / 8);
        A.calm = 0;
        A.rejected++;
        continue;
      }
      if (err > 1 && h > dtMin * 1.0001) {
        back();
        A.dt = Math.max(dtMin, h / (err > 16 ? 4 : 2));
        A.calm = 0;
        A.rejected++;
        continue;
      }
      if (err > 1) A.forced++;
      A.steps++;
      o.each?.(t0, before, this.t, this.x);
      A.x2.set(A.x1);
      A.i2.set(A.i1);
      A.t2 = A.t1;
      A.x1.set(before);
      A.i1.set(ib);
      A.t1 = t0;
      if (this.lastEvent) {
        A.t1 = A.t2 = NaN;
        A.dt = Math.max(dtMin, Math.min(A.dt, o.dtMax / 64));
        A.calm = 0;
      } else if (pieces > 1) {
        A.dt = Math.max(dtMin, h / pieces);
        A.calm = 0;
      } else if (err < 0.2 && ++A.calm >= 2 && A.dt < o.dtMax && h === A.dt) {
        A.dt = Math.min(o.dtMax, A.dt * (err < 0.02 ? 4 : 2));
        A.calm = 0;
      } else if (err >= 0.2) A.calm = 0;
    }
  }
  private settle(sec: number) {
    const dt = 1 / (this.mains * 120),
      N = Math.round(sec / dt);
    for (let i = 0; i < N; i++) this.step(dt);
  }
  /** DC operating point; with a mains power transformer, the average over a few mains cycles after the supply settles. */
  op(settle = 1.2): OpResult {
    this.t = 0;
    this.tin = 1e9;
    this.noiseOn = false;
    this.x.fill(0);
    const dc = this.dcSolve();
    const res: OpResult = { ok: dc.ok, ac: this.ac, nodes: {}, parts: {}, warn: [...this.warn], iters: dc.iters };
    if (!dc.ok) {
      const still = this.unsettledNets();
      res.warn.push(
        this.dcFromRun
          ? `No steady state: switched on and run for ${(this.dcFromRun * 1e3).toFixed(0)} ms, the circuit was still moving${still.length ? ` (${still.join(', ')})` : ''}. It may oscillate, or hold a latch with no state of rest; a run in time shows what it does.`
          : `The operating point didn't converge${still.length ? `; these nets were still moving when it stopped: ${still.join(', ')}` : ''}. Check for parts wired straight across a supply, a floating tube grid, or a part whose data is off.`,
      );
      res.unsettled = still;
      if (this.dcFromRun) res.fromRun = this.dcFromRun;
      return res;
    }
    const acc = {
      n: 0,
      node: new Map<number, [number, number, number, number]>(),
      part: new Map<string, Record<string, [number, number, number, number]>>(),
      state: new Map<string, string | undefined>(),
    };
    const sample = () => {
      acc.n++;
      for (let i = 0; i < this.n; i++) {
        const v = this.x[i],
          a = acc.node.get(i) ?? [0, 0, Infinity, -Infinity];
        a[0] += v;
        a[1] += v * v;
        a[2] = Math.min(a[2], v);
        a[3] = Math.max(a[3], v);
        acc.node.set(i, a);
      }
      for (const q of this.meters) {
        const o = q.f(this.x, this.t),
          a = acc.part.get(q.part.id) ?? {};
        for (const [k, v] of Object.entries(o)) {
          const s = a[k] ?? [0, 0, Infinity, -Infinity];
          s[0] += v;
          s[1] += v * v;
          s[2] = Math.min(s[2], v);
          s[3] = Math.max(s[3], v);
          a[k] = s;
        }
        acc.part.set(q.part.id, a);
        if (q.state) acc.state.set(q.part.id, q.state());
      }
    };
    if (this.ac) {
      this.settle(settle);
      const dt = 1 / (this.mains * 120);
      for (let i = 0; i < 120 * 4; i++) {
        this.step(dt);
        sample();
      }
    } else {
      this.exact = true;
      sample();
      this.exact = false;
    }
    const st = (a: [number, number, number, number]): Stat => ({
      mean: a[0] / acc.n,
      rms: Math.sqrt(Math.max(0, a[1] / acc.n)),
      min: a[2],
      max: a[3],
    });
    for (const [i, a] of acc.node) if (this.roots[i]) res.nodes[this.roots[i]] = st(a);
    for (const [id, a] of acc.part) {
      const q: Record<string, Stat> = {};
      for (const [k, v] of Object.entries(a)) q[k] = st(v);
      res.parts[id] = { q, state: acc.state.get(id) };
    }
    return res;
  }
  /** Time-domain run for listening, the scope and the waveform viewer. */
  run(opts: RunOpts, prog?: (f: number) => void): RunResult {
    const t0 = Date.now();
    this.gen = opts.gen;
    this.dur = opts.dur;
    this.prepGen(opts.fs);
    this.t = 0;
    this.tin = 1e9;
    this.noiseOn = false;
    this.x.fill(0);
    const dc = this.dcSolve();
    const warn = [...this.warn];
    if (!dc.ok) warn.push("The operating point didn't converge, so the run starts from zero.");
    if (this.ac) this.settle(0.8);
    this.noiseOn = opts.noise !== false;
    const dt = 1 / (opts.fs * opts.os);
    const pre = opts.pre ?? 0.05;
    for (let t = 0; t < pre; t += dt) this.step(dt);
    this.tin = this.t;
    const N = Math.round(opts.dur * opts.fs),
      out = opts.out ? new Float32Array(N) : null,
      ch = opts.probes.map(() => new Float32Array(N)),
      pa = opts.out ? this.ends(opts.out.a) : -1,
      pb = opts.out?.b ? this.ends(opts.out.b) : -1,
      pr = opts.probes.map(end => (end ? this.ends(end) : -1)),
      X = this.V0;
    const pm = (opts.parts ?? []).map(q => ({ m: this.meters.find(x => x.part.id === q.id), q: q.q })),
      parts = pm.map(() => new Float32Array(N));
    const nt = (opts.nets ?? []).map(r => this.nodeOf.get(r) ?? -1),
      nets = nt.map(() => new Float32Array(N)),
      sc = new Float64Array(pr.length),
      sn = new Float64Array(nt.length);
    let bad = 0;
    if (opts.adaptive) {
      this.resetAdapt();
      // steps of the solver's own choosing, each sample the mean over its interval (the area under the waveform)
      const Ts = 1 / opts.fs,
        so = { v: 0 };
      const V = (x: Float64Array, i: number) => (i < 0 ? 0 : x[i]);
      for (let i = 0; i < N; i++) {
        so.v = 0;
        sc.fill(0);
        sn.fill(0);
        this.advance(this.tin + (i + 1) * Ts, {
          dtMax: Ts,
          rel: opts.rel,
          each: (ta, xa, tb, xb) => {
            const w = (tb - ta) / 2 / Ts;
            if (out) so.v += w * (V(xa, pa) - V(xa, pb) + V(xb, pa) - V(xb, pb));
            for (let j = 0; j < pr.length; j++) sc[j] += w * (V(xa, pr[j]) + V(xb, pr[j]));
            for (let j = 0; j < nt.length; j++) sn[j] += w * (V(xa, nt[j]) + V(xb, nt[j]));
          },
        });
        if (out) out[i] = so.v;
        for (let j = 0; j < pr.length; j++) ch[j][i] = sc[j];
        for (let j = 0; j < nt.length; j++) nets[j][i] = sn[j];
        for (let j = 0; j < pm.length; j++) {
          const m = pm[j].m;
          parts[j][i] = m ? (m.f(this.x, this.t)[pm[j].q] ?? 0) : 0;
        }
        if (prog && (i & 2047) === 0) prog(i / N);
      }
      const A = this.adapt;
      if (A.forced) warn.push(`${A.forced} of ${A.steps} steps were kept at the smallest size with their error over the limit; treat fine detail with care.`);
      this.noiseOn = false;
      return { fs: opts.fs, out, ch, warn, ms: Date.now() - t0, nets, parts, steps: { taken: A.steps, again: A.rejected } };
    }
    for (let i = 0; i < N; i++) {
      let so = 0;
      sc.fill(0);
      sn.fill(0);
      for (let k = 0; k < opts.os; k++) {
        if (this.step(dt)) bad++;
        if (out) so += X(pa) - X(pb);
        for (let j = 0; j < pr.length; j++) sc[j] += X(pr[j]);
        for (let j = 0; j < nt.length; j++) sn[j] += X(nt[j]);
      }
      if (out) out[i] = so / opts.os;
      for (let j = 0; j < pr.length; j++) ch[j][i] = sc[j] / opts.os;
      for (let j = 0; j < nt.length; j++) nets[j][i] = sn[j] / opts.os;
      for (let j = 0; j < pm.length; j++) {
        const m = pm[j].m;
        parts[j][i] = m ? (m.f(this.x, this.t)[pm[j].q] ?? 0) : 0;
      }
      if (prog && (i & 2047) === 0) prog(i / N);
    }
    if (bad > N * opts.os * 0.05) warn.push('Some time steps did not fully converge; treat fine detail with care.');
    this.noiseOn = false;
    return { fs: opts.fs, out, ch, warn, ms: Date.now() - t0, nets, parts };
  }
  nodeIndex(end: End) {
    return this.ends(end);
  }
  nodeByRoot(r: string) {
    return this.nodeOf.get(r) ?? -1;
  }
  snap() {
    return {
      x: this.x.slice(),
      C: this.capacitors.map(cap => [cap.v, cap.v2, cap.i]),
      L: this.inductors.map(ind => [ind.i, ind.i2]),
      K: this.windings.map(wind => [wind.i.slice(), wind.i2.slice()]),
      S: this.switches.map(sw => [sw.on, sw.i ?? 0] as [boolean, number]),
      D: this.diodes.map(diode => diode.vl),
      M: this.cores.map(g => [g.phi, g.phi2, g.h]),
      t: this.t,
    };
  }
  restore(z: ReturnType<Sim['snap']>) {
    this.x.set(z.x);
    this.capacitors.forEach((cap, i) => {
      [cap.v, cap.v2, cap.i] = z.C[i];
    });
    this.inductors.forEach((ind, i) => {
      [ind.i, ind.i2] = z.L[i];
    });
    this.windings.forEach((wind, i) => {
      wind.i = z.K[i][0].slice();
      wind.i2 = z.K[i][1].slice();
    });
    this.switches.forEach((sw, i) => {
      sw.on = z.S[i][0];
      sw.i = z.S[i][1];
    });
    this.diodes.forEach((diode, i) => (diode.vl = z.D[i]));
    this.cores.forEach((g, i) => {
      [g.phi, g.phi2, g.h] = z.M[i];
    });
    this.t = z.t;
    this.order = 1;
    this.lastDt = 0;
    this.xp = null;
  }
  /** Starts from the operating point, settled, ready for analyses. */
  ready(): string[] {
    this.t = 0;
    this.tin = 1e9;
    this.noiseOn = false;
    this.x.fill(0);
    const dc = this.dcSolve(),
      warn = [...this.warn];
    if (!dc.ok) warn.push("The operating point didn't converge.");
    if (this.ac) this.settle(0.8);
    return warn;
  }

  /** Gain and phase from input to output at each frequency, from real sine runs (so it includes the tubes' operating point). */
  response(
    o: { f: number[]; level: number; out: { a: End; b?: End | null }; input?: End | null },
    prog?: (f: number) => void,
  ) {
    return response(this, o, prog);
  }
  /** Harmonics at one frequency, at one or more input levels. */
  harmonics(
    o: { f: number; levels: number[]; out: { a: End; b?: End | null }; input?: End | null },
    prog?: (f: number) => void,
  ) {
    return harmonics(this, o, prog);
  }
  /** Live processing, one block at a time: input samples in volts at the input, output volts out. */
  live(o: { fs: number; os: number; out: { a: End; b?: End | null } }) {
    return live(this, o);
  }

  // ---------- small-signal AC and noise, linearised at the DC operating point ----------

  /** True small-signal AC analysis, like SPICE's .ac: the circuit linearised at its operating point, solved at each frequency. */
  acAnalysis(o: { f: number[]; nets?: string[]; input?: End | null }): AcResult {
    return acAnalysis(this, o);
  }
  /** Noise analysis, like SPICE's .noise: each resistor's thermal noise and each tube's shot and flicker noise, carried to the output through the adjoint network. */
  noise(o: { f: number[]; out: { a: End; b?: End | null }; input?: End | null; only?: 'resistors' }): NoiseResult {
    return noise(this, o);
  }

  // ---------- SPICE export, with every tube model written out ----------
  /** A SPICE netlist of exactly what this engine simulates, for ngspice or LTspice. */
  spice(o: { title?: string; analysis?: string; dialect?: 'ngspice' | 'ltspice'; hints?: boolean } = {}): {
    text: string;
    names: Map<string, string>;
    notes: string[];
  } {
    return spice(this, o);
  }
}

/** A resistance, capacitance or inductance written in a description ("9 mm potentiometer 10k linear" gives 10k;
 *  "radial choke 1 mH" gives 1m): the first figure with the unit or multiplier its kind takes. */
export function valueInText(kind: string, text: string): string | undefined {
  const t = text.replace(/(\d)\s+(?=(k|M|meg|[pnuµm])?(ohm|Ω|F|H)\b)/g, '$1');
  const re =
    kind === 'res' || kind === 'pot'
      ? /(?:^|[\s,(])(\d+(?:\.\d+)?)(k|K|M|meg|R)?(?:ohm|Ω)?(?=[\s,;)]|$)/g
      : kind === 'cap' || kind === 'ecap'
        ? /(?:^|[\s,(])(\d+(?:\.\d+)?)([pnuµ])F?(?=[\s,;)]|$)/g
        : kind === 'ind'
          ? /(?:^|[\s,(])(\d+(?:\.\d+)?)([mµu])H(?=[\s,;)]|$)/g
          : null;
  if (!re) return undefined;
  // a pot's ordering code gives taper and value in one field: Alps "RD901F-40-15R1-B10K-00D" is a B (linear) 10k
  if (kind === 'pot') {
    const code = /(?:^|-)[ABCW](\d+(?:\.\d+)?)(K|M)?(?=-|$)/.exec(text.trim());
    if (code && parseVal(code[1] + (code[2]?.toLowerCase() === 'm' ? 'M' : code[2]?.toLowerCase() ?? '')) > 0)
      return code[1] + (code[2] === 'M' ? 'M' : code[2] ? 'k' : '');
  }
  for (const m of t.matchAll(re)) {
    // a bare number is only a resistance when it says ohm
    if (!m[2] && !/(ohm|Ω)/.test(m[0])) continue;
    const v = m[1] + (m[2] === 'R' ? '' : (m[2] ?? ''));
    if (parseVal(v) > 0) return v;
  }
  return undefined;
}
