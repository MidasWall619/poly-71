// Small-signal analyses around the operating point: AC response at each frequency, and noise from every resistor and
// tube, referred to an output.
import { smallSignal } from '../spice/devices';
import { End } from '../circuit';
import type { Sim } from '../sim';
import { GMIN, KB, QE, TEMP, diodeIV } from './elements';
import { csolve } from './linalg';
import { exactEval, tabEval } from './tubes';
import { AcResult, NoiseResult } from './types';

/** The real (conductance) part of the linearised system, shared by every frequency. */
export function linear(host: Sim): Float64Array {
  const n = host.n,
    G = new Float64Array(n * n),
    X = host.V0,
    add = (r: number, c: number, v: number) => {
      if (r >= 0 && c >= 0) G[r * n + c] += v;
    },
    two = (a: number, b: number, g: number) => {
      add(a, a, g);
      add(b, b, g);
      add(a, b, -g);
      add(b, a, -g);
    };
  for (let i = 0; i < n; i++) G[i * n + i] += GMIN;
  for (const res of host.resistors) two(res.a, res.b, res.g);
  for (const v of host.sources) two(v.a, v.b, v.g);
  for (const diode of host.diodes) {
    const v = X(diode.a) - X(diode.b);
    two(diode.a, diode.b, diodeIV(diode, v)[1]);
  }
  for (const sw of host.switches) two(sw.a, sw.b, sw.on ? sw.gOn : sw.gOff);
  for (const d of host.devices) smallSignal(d, add, () => {});
  for (const tube of host.tubes) {
    const vk = X(tube.pk);
    (host.exact ? exactEval : tabEval)(
      tube.tab,
      X(tube.pa) - vk,
      tube.pg === -2 ? 0 : X(tube.pg) - vk,
      tube.ps === -2 ? 0 : X(tube.ps) - vk,
      tube.I,
      tube.J,
    );
    for (let p = 0; p < 3; p++) {
      const np = tube.pins[p];
      if (np === -2) continue;
      let sk = 0;
      for (let q = 0; q < 3; q++) {
        const nq = tube.pins[q];
        if (nq === -2) continue;
        const j = tube.J[p * 3 + q] * tube.k;
        add(np, nq, j);
        add(tube.pk, nq, -j);
        sk += j;
      }
      add(np, tube.pk, -sk);
      add(tube.pk, tube.pk, sk);
    }
  }
  return G;
}

export function imag(host: Sim, w: number, Bi: Float64Array) {
  const n = host.n;
  Bi.fill(0);
  const add = (r: number, c: number, v: number) => {
      if (r >= 0 && c >= 0) Bi[r * n + c] += v;
    },
    two = (a: number, b: number, g: number) => {
      add(a, a, g);
      add(b, b, g);
      add(a, b, -g);
      add(b, a, -g);
    };
  for (const cap of host.capacitors) two(cap.a, cap.b, w * cap.c);
  for (const d of host.devices) smallSignal(d, () => {}, (r, c, v) => add(r, c, w * v));
  for (const ind of host.inductors) two(ind.a, ind.b, -1 / (w * ind.l));
  for (const wind of host.windings)
    for (let p = 0; p < wind.w.length; p++)
      for (let q = 0; q < wind.w.length; q++) {
        const g = -wind.G[p][q] / w,
          [a, b] = wind.w[p],
          [c, d] = wind.w[q];
        add(a, c, g);
        add(a, d, -g);
        add(b, c, -g);
        add(b, d, g);
      }
}

export function acPrep(host: Sim, input: End | null) {
  const warn = [...host.warn];
  host.t = 0;
  host.tin = 1e9;
  host.noiseOn = false;
  host.x.fill(0);
  const dc = host.dcSolve();
  if (!dc.ok) warn.push("The operating point didn't converge, so the AC result may be wrong.");
  let src = input || host.acDrive.length ? null : (host.sources.find(v => v.input) ?? null);
  const ia = input ? host.ends(input) : src ? src.a : -1,
    ib = input ? -1 : src ? src.b : -1;
  if (!src && !input && !host.acDrive.length) warn.push('There is no signal source or input jack to drive the circuit.');
  return { warn, src, ia, ib };
}

/** True small-signal AC analysis, like SPICE's .ac: the circuit linearised at its operating point, solved at each frequency. */
export function acAnalysis(
  host: Sim,
  o: { f: number[]; nets?: string[]; input?: End | null; /** solver nodes to read, named */ at?: { r: string; i: number }[] },
): AcResult {
  const { warn, src, ia, ib } = acPrep(host, o.input ?? null),
    n = host.n,
    G = ((host.exact = true), linear(host)),
    Bi = new Float64Array(n * n),
    Ar = new Float64Array(n * n),
    Ai = new Float64Array(n * n),
    br = new Float64Array(n),
    bi = new Float64Array(n);
  const want = o.at ?? (o.nets ?? host.roots.filter(Boolean)).map(r => ({ r, i: host.nodeOf.get(r) ?? -1 })),
    re = want.map(() => new Float64Array(o.f.length)),
    im = want.map(() => new Float64Array(o.f.length)),
    inRe = new Float64Array(o.f.length),
    inIm = new Float64Array(o.f.length);
  o.f.forEach((f, j) => {
    imag(host, 2 * Math.PI * f, Bi);
    Ar.set(G);
    Ai.set(Bi);
    br.fill(0);
    bi.fill(0);
    if (src) {
      if (src.a >= 0) br[src.a] += src.g;
      if (src.b >= 0) br[src.b] -= src.g;
    } else if (ia >= 0) {
      br[ia] += 1e-4;
    } else
      for (const d of host.acDrive) {
        if (d.a >= 0) {
          br[d.a] += d.re;
          bi[d.a] += d.im;
        }
        if (d.b >= 0) {
          br[d.b] -= d.re;
          bi[d.b] -= d.im;
        }
      }
    if (!csolve(Ar, Ai, n, br, bi)) return;
    want.forEach((w, q) => {
      if (w.i >= 0) {
        re[q][j] = br[w.i];
        im[q][j] = bi[w.i];
      }
    });
    inRe[j] = (ia >= 0 ? br[ia] : 0) - (ib >= 0 ? br[ib] : 0);
    inIm[j] = (ia >= 0 ? bi[ia] : 0) - (ib >= 0 ? bi[ib] : 0);
  });
  host.exact = false;
  return { f: o.f, nodes: want.map(w => w.r), re, im, inRe, inIm, warn };
}

/** Noise analysis, like SPICE's .noise: each resistor's thermal noise and each tube's shot and flicker noise, carried to the output through the adjoint network. */
export function noise(
  host: Sim,
  o: { f: number[]; out: { a: End; b?: End | null }; input?: End | null; only?: 'resistors' },
): NoiseResult {
  const { warn, src, ia, ib } = acPrep(host, o.input ?? null),
    n = host.n,
    G = ((host.exact = true), linear(host)),
    Bi = new Float64Array(n * n),
    Ar = new Float64Array(n * n),
    Ai = new Float64Array(n * n),
    br = new Float64Array(n),
    bi = new Float64Array(n),
    oa = host.ends(o.out.a),
    ob = o.out.b ? host.ends(o.out.b) : -1,
    X = host.V0;
  type Ns = { a: number; b: number; s: (f: number) => number; name: string };
  const srcs: Ns[] = [];
  for (const res of host.resistors)
    if (res.noisy) srcs.push({ a: res.a, b: res.b, s: () => 4 * KB * TEMP * res.g, name: res.ref ?? 'resistor' });
  if (!o.only)
    for (const tube of host.tubes) {
      if (tube.kind === 'dio') continue;
      const ia0 = Math.max(0, tube.I[0] * tube.k),
        gm = Math.max(1e-9, tube.J[1] * tube.k);
      if (ia0 < 1e-8) continue;
      if (!(tube.req! > 0) || !(tube.fc! > 0))
        throw new Error(`${tube.ref} needs its equivalent noise resistance and flicker corner for noise analysis.`);
      const req = tube.req!,
        tfc = tube.fc!;
      srcs.push({
        a: tube.pa,
        b: tube.pk,
        s: f => 4 * KB * TEMP * req * gm * gm * (1 + tfc / f),
        name: `${tube.ref} (tube)`,
      });
    }
  if (!o.only)
    for (const diode of host.diodes) {
      const v = X(diode.a) - X(diode.b),
        id = Math.abs(diodeIV(diode, v)[0]);
      if (id > 1e-9) srcs.push({ a: diode.a, b: diode.b, s: () => 2 * QE * id, name: diode.ref });
    }
  const out = new Float64Array(o.f.length),
    inp = new Float64Array(o.f.length),
    gain = new Float64Array(o.f.length),
    share = new Map<string, number>();
  o.f.forEach((f, j) => {
    const w = 2 * Math.PI * f;
    imag(host, w, Bi);
    // forward: gain from the input
    Ar.set(G);
    Ai.set(Bi);
    br.fill(0);
    bi.fill(0);
    if (src) {
      if (src.a >= 0) br[src.a] += src.g;
      if (src.b >= 0) br[src.b] -= src.g;
    } else if (ia >= 0) br[ia] += 1e-4;
    let h = 0;
    if (csolve(Ar, Ai, n, br, bi)) {
      const vo = [(oa >= 0 ? br[oa] : 0) - (ob >= 0 ? br[ob] : 0), (oa >= 0 ? bi[oa] : 0) - (ob >= 0 ? bi[ob] : 0)],
        vi = [(ia >= 0 ? br[ia] : 0) - (ib >= 0 ? br[ib] : 0), (ia >= 0 ? bi[ia] : 0) - (ib >= 0 ? bi[ib] : 0)];
      h = Math.hypot(vo[0], vo[1]) / Math.max(1e-30, Math.hypot(vi[0], vi[1]));
    }
    // adjoint: every source's transimpedance to the output in one solve
    Ar.set(G);
    Ai.set(Bi);
    br.fill(0);
    bi.fill(0);
    if (oa >= 0) br[oa] = 1;
    if (ob >= 0) br[ob] = -1;
    if (!csolve(Ar, Ai, n, br, bi, true)) return;
    let tot = 0;
    for (const s of srcs) {
      const zr = (s.a >= 0 ? br[s.a] : 0) - (s.b >= 0 ? br[s.b] : 0),
        zi = (s.a >= 0 ? bi[s.a] : 0) - (s.b >= 0 ? bi[s.b] : 0),
        c = (zr * zr + zi * zi) * s.s(f);
      tot += c;
      if (f >= 20 && f <= 20000) share.set(s.name, (share.get(s.name) ?? 0) + c * f);
    }
    out[j] = Math.sqrt(tot);
    gain[j] = h;
    inp[j] = h > 1e-12 ? out[j] / h : 0;
  });
  const integ = (vals: Float64Array, wgt: (f: number) => number) => {
    let s = 0;
    for (let j = 1; j < o.f.length; j++) {
      const f0 = o.f[j - 1],
        f1 = o.f[j];
      if (f1 <= 20 || f0 >= 20000) continue;
      const a = Math.max(20, f0),
        b = Math.min(20000, f1);
      s += 0.5 * (vals[j - 1] ** 2 * wgt(f0) + vals[j] ** 2 * wgt(f1)) * (b - a);
    }
    return Math.sqrt(s);
  };
  const aW = (f: number) => {
    const f2 = f * f,
      ra =
        (12194 ** 2 * f2 * f2) /
        ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    return (ra * 1.2589) ** 2;
  };
  const sum = [...share.values()].reduce((a, b) => a + b, 0) || 1,
    top = [...share.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, v]) => ({ name, share: v / sum }));
  host.exact = false;
  return {
    f: o.f,
    out,
    inp,
    gain,
    total: integ(out, () => 1),
    totalIn: integ(inp, () => 1),
    aWeighted: integ(out, aW),
    top,
    warn,
  };
}
