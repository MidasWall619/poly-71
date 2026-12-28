// What a circuit gives off, across the whole electromagnetic spectrum from 1 Hz to gamma rays, part by part, as the power
// density a detector would see at a chosen distance. Every figure comes from the simulation and from each part's own data
// (datasheet or measured, with its source); nothing is assumed, and it refuses until the data is filled in.
//  - magnetic fields from the simulated currents flowing round the build's actual wiring (each path's moment ½ I Σ r × dl),
//    plus each coil's and transformer's measured stray field; near (1/r³), induction (1/r²) and radiation (1/r) terms;
//  - electric fields from each net's simulated swing on its own conductors' capacitance to the chassis (2πε₀L / acosh(h/a));
//  - heat as Planck graybody radiation, from simulated dissipation through each part's measured surface data; glass
//    envelopes pass and emit by their own measured transmission and emissivity;
//  - light from cathodes, plates and filaments (Planck), and from measured spectra for neon, mercury, LEDs and phosphors;
//  - X-rays: Kramers bremsstrahlung, cut off at hν = eV and attenuated by the glass's measured absorption;
//  - silicon rectifier reverse recovery, from the charge stored by each diode's SPICE transit time.
// Near-field values are given as the equivalent plane-wave power density (S = E²/η₀ = B²c/μ₀), the measure EMF limits use.
import { Sim } from './sim';
import { lampOf, ptxOf, heaterOf, jackRole } from './sim/values';
import { type RunResult, type SimSetup } from './sim/types';
import { MYK, nets, parseVal as pv, type Circuit, type CPart } from './circuit';
import { MERCURY } from './partdata';
import type { V3 } from './types';

/** The spectrum is kept in bins: PER_DEC per decade over DECADES decades from 1 Hz (NB bins in all). */
export const PER_DEC = 30,
  DECADES = 21,
  NB = PER_DEC * DECADES;
/** A bin's lower edge, upper edge and centre frequency in Hz. */
export const binLo = (i: number) => Math.pow(10, i / PER_DEC),
  binHi = (i: number) => Math.pow(10, (i + 1) / PER_DEC),
  binF = (i: number) => Math.pow(10, (i + 0.5) / PER_DEC);
/** The bin a frequency (Hz) falls in. */
export const binOf = (f: number) => Math.floor(Math.log10(Math.max(f, 1)) * PER_DEC);
const C0 = 2.99792458e8,
  MU0 = 4e-7 * Math.PI,
  EPS0 = 8.8541878e-12,
  ETA0 = 376.73,
  H = 6.62607e-34,
  KB = 1.380649e-23,
  SIG = 5.670374e-8,
  QE = 1.602177e-19;
/** One source of emission: its spectrum S (power per bin), why it emits, and its temperature where that matters. */
export interface Src {
  id: string;
  name: string;
  S: Float64Array;
  why: string[];
  tempC?: number;
  /** surface area, m², for how bright it looks */ area?: number;
}
/** What a circuit gives off at distance r (m): every source, notes, and how long the sums took. */
export interface EmReport {
  r: number;
  srcs: Src[];
  notes: string[];
  ms: number;
}

// ---------- spectra helpers ----------
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const k = i + j + len / 2,
          vr = re[k] * cr - im[k] * ci,
          vi = re[k] * ci + im[k] * cr;
        re[k] = re[i + j] - vr;
        im[k] = im[i + j] - vi;
        re[i + j] += vr;
        im[i + j] += vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
/** RMS amplitude of each frequency line in a sampled signal (Hann window, DC removed). */
function lines(x: Float32Array, fs: number) {
  const N = 1 << Math.floor(Math.log2(x.length)),
    re = new Float64Array(N),
    im = new Float64Array(N),
    off = x.length - N;
  let m = 0;
  for (let i = 0; i < N; i++) m += x[off + i] / N;
  let ws = 0;
  for (let i = 0; i < N; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
    ws += w;
    re[i] = (x[off + i] - m) * w;
  }
  fft(re, im);
  const f = new Float64Array(N / 2),
    a = new Float64Array(N / 2);
  for (let k = 1; k < N / 2; k++) {
    f[k] = (k * fs) / N;
    a[k] = (2 * Math.hypot(re[k], im[k])) / ws / Math.SQRT2;
  }
  return { f, a, df: fs / N };
}
/** Dipole field magnitude at distance r, all three terms: near (1/r³), induction (1/r²), radiation (1/r). */
const dip = (f: number, r: number) => {
  const k = (2 * Math.PI * f) / C0,
    kr = k * r;
  return Math.sqrt(1 + kr * kr + Math.pow(kr, 4)) / (r * r * r);
};
const Smag = (m: number, f: number, r: number) => {
  const B = ((MU0 * m) / (2 * Math.PI)) * dip(f, r);
  return (B * B * C0) / MU0;
};
const Sel = (p: number, f: number, r: number) => {
  const E = (p / (2 * Math.PI * EPS0)) * dip(f, r);
  return (E * E) / ETA0;
};
/** Graybody power into bin i from area A (m²) at temperature T, with emissivity and transmission as functions of frequency. */
function planck(
  S: Float64Array,
  A: number,
  T: number,
  k: number,
  eps: (nu: number) => number,
  i0 = 9 * PER_DEC,
  i1 = 17 * PER_DEC,
) {
  if (!(T > 0) || A <= 0) return;
  for (let i = i0; i < i1; i++) {
    const nu = binF(i),
      x = (H * nu) / (KB * T);
    if (x > 600) break;
    const B = (2 * H * nu * nu * nu) / (C0 * C0) / Math.expm1(x);
    S[i] += k * Math.PI * B * A * eps(nu) * (binHi(i) - binLo(i));
  }
}
const erf = (x: number) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x)),
    y =
      1 -
      ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
        t *
        Math.exp(-x * x);
  return x >= 0 ? y : -y;
};
/** A spectral line (or band) at wavelength λ nm with full width w nm, carrying power P, spread into the bins. */
function line(S: Float64Array, k: number, P: number, lam: number, w: number, tau: (nu: number) => number = () => 1) {
  const nu0 = C0 / (lam * 1e-9),
    sd = Math.max((C0 * (w * 1e-9)) / Math.pow(lam * 1e-9, 2) / 2.355, nu0 * 1e-4),
    i0 = binOf(nu0 - 5 * sd),
    i1 = binOf(nu0 + 5 * sd);
  for (let i = Math.max(0, i0); i <= Math.min(NB - 1, i1); i++) {
    const fr = 0.5 * (erf((binHi(i) - nu0) / (sd * Math.SQRT2)) - erf((binLo(i) - nu0) / (sd * Math.SQRT2)));
    S[i] += k * P * fr * tau(binF(i));
  }
}
/** X-ray attenuation through glass of thickness x cm, from its measured mass attenuation at 10 keV and density; photoelectric absorption falls as E⁻³. */
const xrayPass = (E_keV: number, x: number, mu10: number, rho: number) =>
  Math.exp(-mu10 * Math.pow(10 / Math.max(E_keV, 0.05), 3) * rho * x);
function bremss(S: Float64Array, k: number, Pbeam: number, V: number, Z: number, x: number, mu10: number, rho: number) {
  const Px = 1.1e-9 * Z * V * Pbeam,
    Emax = V / 1000;
  if (Px <= 0 || Emax < 0.1) return;
  const numax = (V * QE) / H,
    i1 = binOf(numax);
  let norm = 0;
  const w: number[] = [];
  for (let i = binOf(numax / 100); i <= i1; i++) {
    const E = (Math.min(binF(i), numax) * H) / QE / 1000,
      d = Math.max(0, Emax - E) * (binHi(i) - binLo(i));
    w.push(d);
    norm += d;
  }
  let j = 0;
  for (let i = binOf(numax / 100); i <= i1; i++, j++) {
    const E = (binF(i) * H) / QE / 1000;
    S[i] += ((k * Px * w[j]) / norm) * xrayPass(E, x, mu10, rho);
  }
}

// ---------- parts ----------
/** A measured spectrum, written "nm:share, nm:share" (a band as nm±width:share, full width in nm). Shares are normalised. */
export function parseLines(t: string): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const match of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:±\s*(\d+(?:\.\d+)?))?\s*:\s*(\d+(?:\.\d+)?)/g))
    out.push([+match[1], match[2] ? +match[2] : 0, +match[3]]);
  const sum = out.reduce((a, x) => a + x[2], 0);
  return sum > 0 ? out.map(([l, w, s]) => [l, w, s / sum]) : [];
}
/** Luminous efficacy of a spectrum (lm per radiant W): 683 lm/W weighted by the eye's ȳ. */
const efficacy = (ls: [number, number, number][]) =>
  ls.reduce((a, [l, w, sh]) => {
    if (!w) return a + sh * 683 * cmf(l)[1];
    let n = 0,
      y = 0;
    for (let x = l - 2 * w; x <= l + 2 * w; x += w / 20) {
      const g = Math.exp(-0.5 * Math.pow((x - l) / (w / 2.355), 2));
      n += g;
      y += g * cmf(x)[1];
    }
    return a + (sh * 683 * y) / n;
  }, 0);
const put = (S: Float64Array, k: number, P: number, ls: [number, number, number][], tau?: (nu: number) => number) => {
  for (const [l, w, sh] of ls) line(S, k, P * sh, l, w, tau);
};
/** Which simulated current flows into a part at each of its pins: [quantity, sign] terms. */
function pinTerms(
  part: CPart,
  jacks?: Record<string, 'in' | 'out' | 'off'>,
): Record<string, [string, number][]> | null {
  const two = (a: string, b: string, k = 'i', sg = 1): Record<string, [string, number][]> => ({
    [a]: [[k, sg]],
    [b]: [[k, -sg]],
  });
  if (part.kind.startsWith('my-')) {
    const kind = MYK[part.kind];
    return kind && kind.pins.length >= 2 && kind.acts !== 'none' ? two(kind.pins[0], kind.pins[1]) : null;
  }
  switch (part.kind) {
    case 'res':
    case 'lamp':
    case 'fuse':
    case 'sw':
    case 'hgsw':
    case 'neon':
    case 'ind':
    case 'cap':
    case 'vcap':
    case 'xtal':
      return two('a', 'b');
    case 'ecap':
    case 'meter':
    case 'spk':
      return two('+', '−');
    case 'diode':
    case 'led':
    case 'selen':
      return two('a', 'k');
    case 'pot':
      return {
        a: [['i', 1]],
        w: [
          ['i2', 1],
          ['i', -1],
        ],
        b: [['i2', -1]],
      };
    case 'dc':
    case 'sig':
      return two('+', '−', 'i', -1);
    case 'bias':
      return two('out', 'com', 'i', -1);
    case 'jack': {
      const r = jackRole(part, jacks);
      return r === 'in' ? two('tip', 'sleeve', 'i', -1) : r === 'out' ? two('tip', 'sleeve') : null;
    }
    case 'ptx':
      return {
        h1: [['i1', -1]],
        ct: [
          ['i1', 1],
          ['i2', -1],
        ],
        h2: [['i2', 1]],
        f1: [['ih', -1]],
        f2: [['ih', 1]],
      };
    case 'xfmr':
      return { p1: [['ip', 1]], p2: [['ip', -1]], s1: [['is', 1]], s2: [['is', -1]] };
    case 'ppxfmr':
      return {
        p1: [['ip1', 1]],
        p2: [['ip2', 1]],
        ct: [
          ['ip1', -1],
          ['ip2', -1],
        ],
        s1: [['is', 1]],
        s2: [['is', -1]],
      };
    case 'triode':
      return { a: [['ia', 1]], g: [['ig', 1]], k: [['ik', 1]] };
    case 'pentode':
      return { a: [['ia', 1]], g1: [['ig', 1]], g2: [['ig2', 1]], k: [['ik', 1]] };
    case 'tdiode':
      return { a: [['ia', 1]], k: [['ik', 1]] };
    case 'relay':
      return {
        c1: [['i', 1]],
        c2: [['i', -1]],
        com: [
          ['ino', 1],
          ['inc', 1],
        ],
        no: [['ino', -1]],
        nc: [['inc', -1]],
      };
    case 'canecap':
      return {
        '+1': [['i1', 1]],
        '+2': [['i2', 1]],
        '+3': [['i3', 1]],
        '−': [
          ['i1', -1],
          ['i2', -1],
          ['i3', -1],
        ],
      };
    default:
      return null;
  }
}
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const addTo = (a: V, b: V, k = 1) => {
  a[0] += k * b[0];
  a[1] += k * b[1];
  a[2] += k * b[2];
};
/** Σ r_k × r_(k+1) along a path (m²): a current I along it has magnetic moment ½ I times this. */
const sweep = (pts: V[]) => {
  const s: V = [0, 0, 0];
  for (let k = 1; k < pts.length; k++) addTo(s, cross(pts[k - 1], pts[k]));
  return s;
};
const len = (pts: V[]) => {
  let L = 0;
  for (let k = 1; k < pts.length; k++) L += Math.hypot(...sub(pts[k], pts[k - 1]));
  return L;
};
/** The circuit's wiring in space: pin positions and wire paths in millimetres, for radiated field sums. */
export interface Geom {
  pins: Record<string, V>;
  edges: { a: string; b: string; pts: V[]; rad: number | null }[];
  notes: string[];
}

/** Works out what each part of the circuit gives off across the spectrum, at distance o.r. */
export function emission(
  setup: SimSetup,
  o: { r: number; groupOf: Record<string, string>; names: Record<string, string>; geom: Geom },
): EmReport {
  const t0 = Date.now(),
    circuit: Circuit = setup.c,
    r = o.r,
    k4 = 1 / (4 * Math.PI * r * r),
    notes: string[] = [...o.geom.notes],
    mains = setup.mains ?? 60;
  const data = setup.data ?? {},
    env = data._env ?? {},
    D = (part: CPart | null, key: string): number => {
      const v = (part ? data[part.id] : env)?.[key];
      if (typeof v !== 'number' || !isFinite(v))
        throw new Error(`Spectrum vision needs ${part ? `${part.ref} ${part.value}` : 'the room'}'s ${key} filled in.`);
      return v;
    };
  const T = (part: CPart | null, key: string) => {
    const v = (part ? data[part.id] : env)?.[key];
    if (typeof v !== 'string' || !v.trim())
      throw new Error(`Spectrum vision needs ${part ? `${part.ref} ${part.value}` : 'the room'}'s ${key} filled in.`);
    return parseLines(v);
  };
  const T0 = D(null, 'tamb') + 273.15,
    hg = D(null, 'hgnd') * 1e-3,
    wrad = (D(null, 'wdia') / 2) * 1e-3;
  const sim = new Sim(setup),
    op = sim.op(),
    n = nets(circuit);
  const src = new Map<string, Src>(),
    of = (part: CPart) => {
      const g = o.groupOf[part.id] ?? part.id;
      let s = src.get(g);
      if (!s) {
        s = { id: g, name: o.names[g] ?? part.ref, S: new Float64Array(NB), why: [] };
        src.set(g, s);
      }
      return s;
    };
  const parts = circuit.parts.filter(part => part.kind !== 'gnd' && part.kind !== 'tag'),
    q = (part: CPart) => op.parts[part.id]?.q ?? {};
  // ---- the build's conductors: each pin's magnetic-moment vector, from the wiring's actual paths ----
  const mm = (v: V3 | V): V => [v[0] * 1e-3, v[1] * 1e-3, v[2] * 1e-3],
    P = new Map(Object.entries(o.geom.pins).map(([k, v]) => [k, mm(v)]));
  const adj = new Map<string, { to: string; S: V; e: number }[]>(),
    nodeOf = (k: string) => {
      if (!adj.has(k)) adj.set(k, []);
      return adj.get(k)!;
    };
  o.geom.edges.forEach((e, ei) => {
    const pts = e.pts.map(mm),
      Sf = sweep(pts);
    nodeOf(e.a).push({ to: e.b, S: Sf, e: ei });
    nodeOf(e.b).push({ to: e.a, S: [-Sf[0], -Sf[1], -Sf[2]], e: ei });
  });
  const Mpin = new Map<string, V>(),
    comp = new Map<string, number>();
  let nComp = 0,
    loops = 0;
  for (const start of adj.keys()) {
    if (comp.has(start)) continue;
    const id = nComp++;
    comp.set(start, id);
    const acc = new Map<string, V>([[start, [0, 0, 0]]]),
      stack = [start],
      usedE = new Set<number>();
    while (stack.length) {
      const u = stack.pop()!;
      for (const { to, S, e } of adj.get(u)!) {
        if (usedE.has(e)) continue;
        usedE.add(e);
        if (comp.has(to)) {
          loops++;
          continue;
        }
        comp.set(to, id);
        const a = [...acc.get(u)!] as V;
        addTo(a, S, 0.5);
        acc.set(to, a);
        stack.push(to);
      }
    }
    for (const [k, v] of acc) Mpin.set(k, v);
  }
  if (loops)
    notes.push(
      `${loops} wiring loop${loops > 1 ? 's' : ''} (two paths between the same points): the current is traced along one path, since how it splits isn't simulated.`,
    );
  // inside each part, current runs from each pin to the middle of the part's pins
  const terms = new Map<string, Record<string, [string, number][]>>(),
    center = new Map<string, V>();
  for (const p of parts) {
    const t = pinTerms(p, circuit.bench?.jacks);
    if (!t) continue;
    terms.set(p.id, t);
    const ps = Object.keys(t)
      .map(k => P.get(`${p.id}.${k}`))
      .filter((x): x is V => !!x);
    if (!ps.length) continue;
    const m: V = [0, 0, 0];
    for (const x of ps) addTo(m, x, 1 / ps.length);
    center.set(p.id, m);
  }
  const Mof = (part: CPart, pin: string): V => {
    const k = `${part.id}.${pin}`,
      w = Mpin.get(k) ?? [0, 0, 0],
      r0 = P.get(k),
      cc = center.get(part.id),
      out = [...w] as V;
    if (r0 && cc) addTo(out, cross(r0, cc), 0.5);
    return out;
  };
  // ---- electric: each net's charge on its conductors over the chassis, as the image dipole 2Qh ----
  const capOf = new Map<string, number>();
  o.geom.edges.forEach(e => {
    const root =
      [e.a, e.b].map(k => n.get(k)).find(Boolean) ??
      [...comp.entries()].find(([k, id]) => id === comp.get(e.a) && n.get(k))?.[0];
    const rt = root && (n.get(root) ?? root);
    if (!rt) return;
    const a = e.rad === null ? wrad : e.rad * 1e-3,
      L = len(e.pts.map(mm));
    if (hg <= a) throw new Error('The wiring height above the chassis must be more than the wire radius.');
    capOf.set(rt, (capOf.get(rt) ?? 0) + (2 * Math.PI * EPS0 * L) / Math.acosh(hg / a));
  });
  const pinRoots = new Map<string, string[]>();
  for (const [key, root] of n) {
    const id = key.slice(0, key.lastIndexOf('.'));
    if (root === n.get('GND')) continue;
    pinRoots.set(id, [...(pinRoots.get(id) ?? []), root]);
  }
  const allRoots = [...new Set([...pinRoots.values()].flat())];
  const want: { p: CPart; q: string }[] = [];
  for (const p of parts) {
    const t = terms.get(p.id);
    if (t)
      for (const k of new Set(
        Object.values(t)
          .flat()
          .map(x => x[0]),
      ))
        want.push({ p, q: k });
  }
  const runs: { run: RunResult; fs: number }[] = [];
  const addRun = (fs: number, dur: number, fmin: number, fmax: number) => {
    const run = sim.run({
      fs,
      os: 1,
      dur,
      gen: { wave: 'part', f: 1000, level: 0.1 },
      probes: [],
      pre: 0.02,
      noise: false,
      nets: allRoots,
      parts: want.map(w => ({ id: w.p.id, q: w.q })),
    });
    runs.push({ run, fs });
    const ser = new Map<string, Float32Array>();
    want.forEach((w, j) => {
      const y = run.parts?.[j];
      if (y) ser.set(`${w.p.id}|${w.q}`, y);
    });
    // magnetic: each part's share of the total moment, m_p(t) = Σ over its pins of the current times that pin's moment vector
    for (const part of parts) {
      const t = terms.get(part.id);
      if (!t) continue;
      const N = run.parts?.[0]?.length ?? 0;
      if (!N) continue;
      const mx = new Float32Array(N),
        my = new Float32Array(N),
        mz = new Float32Array(N);
      let any = false;
      for (const [pin, tl] of Object.entries(t)) {
        const M = Mof(part, pin);
        if (!M[0] && !M[1] && !M[2]) continue;
        for (const [k, sg] of tl) {
          const y = ser.get(`${part.id}|${k}`);
          if (!y) continue;
          any = true;
          for (let i = 0; i < N; i++) {
            const I = sg * y[i];
            mx[i] += I * M[0];
            my[i] += I * M[1];
            mz[i] += I * M[2];
          }
        }
      }
      if (!any) continue;
      const Lx = lines(mx, fs),
        Ly = lines(my, fs),
        Lz = lines(mz, fs),
        s = of(part);
      let hit = false;
      for (let k = 1; k < Lx.f.length; k++) {
        const f = Lx.f[k];
        if (f < fmin || f > fmax) continue;
        const m = Math.hypot(Lx.a[k], Ly.a[k], Lz.a[k]),
          S = Smag(m, f, r);
        if (S > 0) {
          s.S[binOf(f)] += S;
          hit = true;
        }
      }
      if (hit && !s.why.includes('current loops in the wiring')) s.why.push('current loops in the wiring');
    }
    // electric: each net's swing on its own conductors' capacitance to the chassis, shared among the parts on it
    for (const [j, rt] of allRoots.entries()) {
      const y = run.nets?.[j],
        C = capOf.get(rt) ?? 0;
      if (!y || !C) continue;
      const L = lines(y, fs),
        on = parts.filter(part => (pinRoots.get(part.id) ?? []).includes(rt));
      if (!on.length) continue;
      for (let k = 1; k < L.f.length; k++) {
        const f = L.f[k];
        if (f < fmin || f > fmax) continue;
        const S = Sel(2 * C * L.a[k] * hg, f, r) / on.length;
        if (S > 0) for (const part of on) of(part).S[binOf(f)] += S;
      }
    }
    // cores: the leakage field of coils and transformers, from each one's measured stray field per amp
    for (const p of parts.filter(part => /^(ind|xfmr|ppxfmr|spk)$/.test(part.kind))) {
      const key = p.kind === 'xfmr' ? 'ip' : p.kind === 'ppxfmr' ? 'ip1' : 'i',
        y = ser.get(`${p.id}|${key}`),
        y2 = p.kind === 'ppxfmr' ? ser.get(`${p.id}|ip2`) : undefined;
      if (!y) continue;
      const k1 = ((2 * Math.PI * 1e-3) / MU0) * D(p, 'stray') * 1e-6;
      const I = y2 ? Float32Array.from(y, (v, i) => v - y2[i]) : y,
        L = lines(I, fs),
        s = of(p);
      for (let k = 1; k < L.f.length; k++) {
        const f = L.f[k];
        if (f < fmin || f > fmax) continue;
        s.S[binOf(f)] += Smag(k1 * L.a[k], f, r);
      }
      if (!s.why.includes('core stray field')) s.why.push('core stray field');
    }
    return run;
  };
  addRun(192000, 0.1, 1, 95000);
  // radio frequencies: if an inductor and a capacitor share a node and resonate above 50 kHz, run again fast enough to see it
  let fLC = 0;
  for (const L of parts.filter(part => part.kind === 'ind'))
    for (const C of parts.filter(part => /cap/.test(part.kind))) {
      const share = (pinRoots.get(L.id) ?? []).some(x => (pinRoots.get(C.id) ?? []).includes(x)),
        lv = pv(L.value),
        cv = pv(C.value);
      if (share && lv > 0 && cv > 0) fLC = Math.max(fLC, 1 / (2 * Math.PI * Math.sqrt(lv * cv)));
    }
  if (fLC > 5e4) {
    const fs = Math.min(2e8, 40 * fLC);
    addRun(fs, 32768 / fs, 95000, fs / 2);
    notes.push(
      `Radio frequencies run separately at ${(fs / 1e6).toPrecision(3)} MHz sampling, around the ${(fLC / 1e3).toPrecision(3)} kHz tuned circuit.`,
    );
  }
  // power transformer core: its measured idling stray field and harmonics
  for (const p of parts.filter(part => part.kind === 'ptx')) {
    const m1 = ((2 * Math.PI * 1e-3) / MU0) * D(p, 'stray') * 1e-6,
      s = of(p);
    (
      [
        [1, 1],
        [3, D(p, 'h3') / 100],
        [5, D(p, 'h5') / 100],
      ] as const
    ).forEach(([h, a]) => {
      s.S[binOf(mains * h)] += Smag(m1 * a, mains * h, r);
    });
    s.why.push('stray field of the power transformer core');
  }
  // silicon rectifiers: the stored charge (charge-control model with the SPICE transit time) swept out at each turn-off, around the diode's own loop
  {
    const { run, fs } = runs[0];
    for (const part of parts.filter(part => part.kind === 'diode')) {
      const j = want.findIndex(w => w.p.id === part.id && w.q === 'i'),
        y = run.parts?.[j];
      if (!y) continue;
      const tt = D(part, 'tt') * 1e-9,
        dt = 1 / fs;
      let qs = 0,
        ev = 0,
        Qsum = 0;
      for (let i = 1; i < y.length; i++) {
        qs += (y[i] - qs / tt) * dt;
        if (qs < 0) qs = 0;
        if (y[i - 1] > 0 && y[i] <= 0) {
          ev++;
          Qsum += qs;
        }
      }
      if (!ev || Qsum <= 0) continue;
      const frep = ev / (y.length * dt),
        Q = Qsum / ev,
        M = sub(Mof(part, 'a'), Mof(part, 'k')),
        area = Math.hypot(...M),
        s = of(part);
      if (!area) continue;
      for (let i = binOf(Math.max(95000, frep)); i < binOf(1e11); i++) {
        const f = binF(i),
          A = (Math.SQRT2 * frep * Q) / Math.sqrt(1 + Math.pow(2 * Math.PI * f * tt, 2)),
          nh = (binHi(i) - binLo(i)) / frep;
        s.S[i] += nh * Smag(A * area, f, r);
      }
      s.why.push('switching hash (reverse recovery)');
    }
  }
  // ---- heat and light ----
  const glassT = (part: CPart) => {
    const gt = D(part, 'gt') / 100,
      uv = D(part, 'guv'),
      ir = D(part, 'gir') * 1000;
    return (nu: number) => {
      const l = (C0 / nu) * 1e9;
      return l > uv && l < ir ? gt : 0;
    };
  };
  const glassE = (part: CPart) => {
    const gt = D(part, 'gt') / 100,
      uv = D(part, 'guv'),
      ir = D(part, 'gir') * 1000,
      eg = D(part, 'eg');
    return (nu: number) => {
      const l = (C0 / nu) * 1e9;
      return l > uv && l < ir ? Math.max(0, eg - gt) : eg;
    };
  }; // Kirchhoff: where it's clear, what's left after transmission and reflection
  const rms = (part: CPart, k: string) => q(part)[k]?.rms ?? 0,
    hasPtx = parts.find(part => part.kind === 'ptx');
  const heatW = (part: CPart): number => {
    const x = q(part);
    switch (part.kind) {
      case 'xfmr':
        return rms(part, 'ip') ** 2 * D(part, 'rp') + rms(part, 'is') ** 2 * D(part, 'rs');
      case 'ppxfmr':
        return (
          ((rms(part, 'ip1') ** 2 + rms(part, 'ip2') ** 2) * D(part, 'rp')) / 2 + rms(part, 'is') ** 2 * D(part, 'rs')
        );
      case 'ptx': {
        const t = ptxOf(part.value),
          vp = D(part, 'vpri'),
          rp = D(part, 'rpri'),
          rw = D(part, 'rhv') / 2 + rp * (t.hv / vp) ** 2,
          rh = D(part, 'rht') + rp * (t.ht / vp) ** 2;
        return rw * (rms(part, 'i1') ** 2 + rms(part, 'i2') ** 2) + rh * rms(part, 'ih') ** 2 + D(part, 'pcore');
      }
      case 'ind':
        return rms(part, 'i') ** 2 * D(part, 'dcr');
      case 'ecap':
        return rms(part, 'i') ** 2 * D(part, 'esr') + Math.abs(x.p?.mean ?? 0);
      case 'canecap':
        return (rms(part, 'i1') ** 2 + rms(part, 'i2') ** 2 + rms(part, 'i3') ** 2) * D(part, 'esr');
      case 'relay':
        return rms(part, 'i') ** 2 * D(part, 'rcoil');
      case 'crt':
        return 0;
      default:
        return Math.abs(x.p?.mean ?? 0);
    }
  };
  for (const p of parts) {
    const x = q(p),
      s = of(p),
      tube = /^(triode|pentode|tdiode)$/.test(p.kind);
    if (tube) {
      const spec = setup.tubes[p.value.toUpperCase()],
        first = !p.unit || p.unit === 'A' || o.groupOf[p.id] === p.id,
        pa = Math.max(0, x.pa?.mean ?? 0) + Math.max(0, x.pg2?.mean ?? 0);
      let Ph = 0;
      if (first) {
        const hd = data[p.id];
        if (typeof hd?.vh === 'number' && typeof hd?.ih === 'number') Ph = hd.vh * hd.ih;
        else {
          const pairs = [...(spec?.heat ?? '').matchAll(/([\d.]+)\s*\/\s*([\d.]+)/g)].map(match => [
              +match[1],
              +match[2],
            ]),
            ht = hasPtx ? ptxOf(hasPtx.value).ht : NaN,
            pr = pairs.find(([v]) => isFinite(ht) && Math.abs(v - ht) / ht < 0.08) ?? pairs[0];
          if (!pr) throw new Error(`Spectrum vision needs ${p.ref} ${p.value}'s heater voltage and current.`);
          Ph = heaterOf(spec?.heat, pr[0]) * pr[0];
        }
      }
      const d = D(p, 'bulbd') * 1e-3,
        h = D(p, 'bulbh') * 1e-3,
        Ab = Math.PI * d * h + (Math.PI * d * d) / 4,
        Tg = T0 + (pa + Ph) * D(p, 'rbulb'),
        tg = glassT(p);
      const tk = D(p, 'tk'),
        ak = D(p, 'ak') * 1e-4,
        ek = D(p, 'ek'),
        vis = D(p, 'kvis') / 100,
        apl = D(p, 'apl') * 1e-4,
        epl = D(p, 'epl'),
        Pk = ek * SIG * ak * Math.pow(tk, 4);
      const Tp = Math.pow(Math.pow(Tg, 4) + (pa + Pk * (1 - vis)) / (epl * SIG * apl), 0.25);
      planck(s.S, apl / 2, Tp, k4, nu => epl * tg(nu)); // the plate's outer face, seen through the glass
      planck(s.S, ak * vis, tk, k4, nu => ek * tg(nu)); // the cathode or filament, where it shows past the plate
      if (first) {
        planck(s.S, Ab, Tg, k4, glassE(p));
        s.area = (s.area ?? 0) + Ab;
        s.why.push('cathode glow');
      }
      if (MERCURY.test(p.value.toUpperCase().replace(/[\s-]/g, ''))) {
        const Pl = (D(p, 'hgeff') / 100) * pa;
        put(s.S, k4, Pl, T(p, 'lines'), tg);
        if (Pl > 1e-4) s.why.push('mercury glow');
      }
      const Va = Math.abs(x['v:a']?.max ?? 0);
      if (Va > 1000) {
        bremss(s.S, k4, pa, Va, D(p, 'zpl'), D(p, 'gthick') / 10, D(p, 'mu'), D(p, 'rho'));
        s.why.push('X-rays (through the glass)');
      }
      s.tempC = Math.max(s.tempC ?? -273, Tg - 273.15);
      if (Tp > 798) s.why.push(`plate glowing red, ${Math.round(Tp - 273.15)} °C`);
      continue;
    }
    if (/^(dc|sig|bias)$/.test(p.kind)) continue; // ideal sources: no body
    if (/^(jack|meter|sw|hgsw)$/.test(p.kind)) {
      const A = D(p, 'area') * 1e-4,
        e = D(p, 'emis');
      planck(s.S, A, T0, k4, () => e);
      s.area = (s.area ?? 0) + A;
      continue;
    } // supplies and panel parts stay at room temperature
    if (p.kind === 'lamp') {
      const L = lampOf(p.value),
        Pr = (isFinite(L.V) ? L.V : D(p, 'vr')) * (isFinite(L.A) ? L.A : D(p, 'ir')),
        Pl = Math.abs(x.p?.mean ?? 0),
        Tc = D(p, 'ctemp');
      if (Pl > 0) {
        const Tf = Tc * Math.pow(Pl / Pr, 0.25);
        planck(s.S, Pr / (SIG * Math.pow(Tc, 4)), Tf, k4, glassT(p));
        s.why.push(`filament ${Math.round(Tf)} K`);
      }
    } // a graybody: its rated power at its colour temperature fixes emissivity × area
    else if (p.kind === 'neon') {
      const i = Math.abs(x.i?.mean ?? 0);
      if (op.parts[p.id]?.state === 'lit' && i > 0) {
        const ls = T(p, 'lines'),
          Phi = (D(p, 'lm') * 1e-3 * i) / (D(p, 'ilm') * 1e-3),
          eff = efficacy(ls);
        if (eff > 0) {
          put(s.S, k4, Phi / eff, ls);
          s.why.push('neon glow');
        }
      }
    } else if (p.kind === 'led') {
      const i = Math.max(0, x.i?.mean ?? 0);
      if (i > 0) {
        const ls: [number, number, number][] = [[D(p, 'peak'), D(p, 'fwhm'), 1]],
          Iv = (D(p, 'mcd') * 1e-3 * i) / (D(p, 'imcd') * 1e-3),
          Om = 2 * Math.PI * (1 - Math.cos(((D(p, 'view') / 2) * Math.PI) / 180)),
          eff = efficacy(ls);
        if (eff > 0) {
          put(s.S, k4, (Iv * Om) / eff, ls);
          s.why.push(`${Math.round(D(p, 'peak'))} nm light`);
        }
      }
    } else if (p.kind === 'crt') {
      const V = D(p, 'va') * 1e3,
        Pb = V * D(p, 'ib') * 1e-6;
      put(s.S, k4, (Pb * D(p, 'peff')) / 100, T(p, 'lines'));
      bremss(s.S, k4, Pb, V, D(p, 'zsc'), D(p, 'face') / 10, D(p, 'mu'), D(p, 'rho'));
      s.why.push('phosphor glow', 'X-rays (through the faceplate)');
      const A = D(p, 'area') * 1e-4,
        Ts = T0 + Pb * D(p, 'rth'),
        e = D(p, 'emis');
      planck(s.S, A, Ts, k4, () => e);
      s.area = (s.area ?? 0) + A;
      s.tempC = Ts - 273.15;
      continue;
    }
    const W = heatW(p),
      A = D(p, 'area') * 1e-4,
      e = D(p, 'emis'),
      Ts = T0 + W * D(p, 'rth');
    planck(s.S, A, Ts, k4, () => e);
    s.tempC = Ts - 273.15;
    s.area = (s.area ?? 0) + A;
    if (W > 0.05) s.why.push(`warm, ${Math.round(Ts - 273.15)} °C`);
  }
  notes.push(
    `Room ${Math.round(T0 - 273.15)} °C. Every part at room temperature still glows in the far infrared; warmer parts glow brighter and bluer.`,
    "X-ray output uses Kramers' law (efficiency 1.1×10⁻⁹ × Z × V) and photoelectric attenuation falling as the cube of the photon energy.",
  );
  return { r, srcs: [...src.values()], notes, ms: Date.now() - t0 };
}

// ---------- seeing it: colour, units ----------
const skewGauss = (x: number, mu: number, s1: number, s2: number) => {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};
/** CIE 1931 colour matching, Wyman–Sloan–Shirley multi-lobe fit. */
export const cmf = (nm: number): [number, number, number] => [
  1.056 * skewGauss(nm, 599.8, 37.9, 31) +
    0.362 * skewGauss(nm, 442, 16, 26.7) -
    0.065 * skewGauss(nm, 501.1, 20.4, 26.2),
  0.821 * skewGauss(nm, 568.8, 46.9, 40.5) + 0.286 * skewGauss(nm, 530.9, 16.3, 31.1),
  1.217 * skewGauss(nm, 437, 11.8, 36) + 0.681 * skewGauss(nm, 459, 26, 13.8),
];
/** True colour of a spectrum's visible part, and its illuminance (lux). */
export function seen(S: ArrayLike<number>, gain: (i: number) => number = () => 1) {
  let X = 0,
    Y = 0,
    Z = 0;
  for (let i = binOf(3.8e14); i <= binOf(7.9e14); i++) {
    const nm = (C0 / binF(i)) * 1e9,
      w = S[i] * gain(i),
      [x, y, z] = cmf(nm);
    X += x * w;
    Y += y * w;
    Z += z * w;
  }
  const rl = 3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    gl = -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    bl = 0.0557 * X - 0.204 * Y + 1.057 * Z,
    m = Math.max(rl, gl, bl, 1e-30),
    enc = (v: number) => {
      v = Math.max(0, v / m);
      return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    };
  // lux: 683 lm/W at the eye's peak, weighted by ȳ; ȳ is per nm, so convert the bin's power per frequency to per wavelength
  let lux = 0;
  for (let i = binOf(3.8e14); i <= binOf(7.9e14); i++) {
    const nm = (C0 / binF(i)) * 1e9;
    lux += 683 * cmf(nm)[1] * S[i] * gain(i);
  }
  return { hex: '#' + [rl, gl, bl].map(v => enc(v).toString(16).padStart(2, '0')).join(''), lux };
}
/** Named bands of the spectrum, with their edges in Hz. */
export const BANDS: [string, number, number][] = [
  ['ELF', 3, 30],
  ['SLF', 30, 300],
  ['ULF', 300, 3e3],
  ['VLF', 3e3, 3e4],
  ['LF', 3e4, 3e5],
  ['MF', 3e5, 3e6],
  ['HF', 3e6, 3e7],
  ['VHF', 3e7, 3e8],
  ['UHF', 3e8, 3e9],
  ['SHF', 3e9, 3e10],
  ['EHF', 3e10, 3e11],
  ['THz', 3e11, 3e13],
  ['Infrared', 3e13, 3.85e14],
  ['Light', 3.85e14, 7.9e14],
  ['UV', 7.9e14, 3e16],
  ['X-ray', 3e16, 3e19],
  ['Gamma', 3e19, 1e21],
];
/** Power density (W/m²) to the magnetic (tesla) and electric (V/m) field of a plane wave. */
export const sToB = (S: number) => Math.sqrt((S * MU0) / C0),
  sToE = (S: number) => Math.sqrt(S * ETA0);
