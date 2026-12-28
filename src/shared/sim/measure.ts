// Measurements the workbench makes by running the circuit: frequency response and distortion from real sine bursts
// (so they include the tubes' operating point), and live playing through the audio thread.
import { End } from '../circuit';
import type { Sim } from '../sim';

/** One sine at frequency f through the circuit: the input and output at that frequency (amplitude, phase) and one cycle of output. */
export function toneBurst(
  host: Sim,
  f: number,
  level: number,
  inA: number,
  inB: number,
  oA: number,
  oB: number,
  spc: number,
  harm: number,
) {
  const X = host.V0,
    dt = 1 / (f * spc);
  host.gen = { wave: 'sine', f, level };
  host.tin = host.t;
  const settle = Math.max(4, Math.ceil(0.15 * f)),
    meas = Math.max(4, Math.ceil(0.04 * f));
  for (let i = 0; i < settle * spc; i++) host.step(dt);
  const N = meas * spc,
    re = new Float64Array(harm + 1),
    im = new Float64Array(harm + 1);
  let ir = 0,
    ii = 0,
    dc = 0;
  const cyc = new Float32Array(spc);
  for (let i = 0; i < N; i++) {
    host.step(dt);
    const vo = X(oA) - X(oB),
      vi = X(inA) - X(inB),
      ph = (2 * Math.PI * (i + 1)) / spc;
    dc += vo;
    ir += vi * Math.cos(ph);
    ii += vi * Math.sin(ph);
    for (let k = 1; k <= harm; k++) {
      re[k] += vo * Math.cos(k * ph);
      im[k] += vo * Math.sin(k * ph);
    }
    if (i >= N - spc) cyc[i - (N - spc)] = vo;
  }
  const amp = (r: number, m: number) => (2 * Math.hypot(r, m)) / N,
    H: number[] = [];
  for (let k = 1; k <= harm; k++) H.push(amp(re[k], im[k]));
  return {
    inAmp: amp(ir, ii),
    inPh: Math.atan2(ii, ir),
    outAmp: H[0],
    outPh: Math.atan2(im[1], re[1]),
    H,
    dc: dc / N,
    cyc,
  };
}

export function inputOutput(host: Sim, input: End | null, out: { a: End; b?: End | null }) {
  const sig = host.setup.c.parts.find(part => part.kind === 'sig'),
    jin = host.setup.c.parts.find(part => part.kind === 'jack' && host.setup.jacks?.[part.id] === 'in');
  const ia = input
      ? host.ends(input)
      : sig
        ? host.ends({ part: sig.id, pin: '+' })
        : jin
          ? host.ends({ part: jin.id, pin: 'tip' })
          : -1,
    ib =
      !input && sig
        ? host.ends({ part: sig.id, pin: '−' })
        : !input && jin
          ? host.ends({ part: jin.id, pin: 'sleeve' })
          : -1;
  return { ia, ib, oa: host.ends(out.a), ob: out.b ? host.ends(out.b) : -1, ok: !!(input || sig || jin) };
}

/** Gain and phase from input to output at each frequency, from real sine runs (so it includes the tubes' operating point). */
export function response(
  host: Sim,
  o: { f: number[]; level: number; out: { a: End; b?: End | null }; input?: End | null },
  prog?: (f: number) => void,
) {
  const warn = host.ready(),
    io = inputOutput(host, o.input ?? null, o.out);
  if (!io.ok) return { pts: [], warn: [...warn, 'Add a signal source or an input jack to measure against.'] };
  const z = host.snap(),
    pts: { f: number; gain: number; phase: number }[] = [];
  o.f.forEach((f, i) => {
    host.restore(z);
    const r = toneBurst(host, f, o.level, io.ia, io.ib, io.oa, io.ob, 96, 1);
    let ph = ((r.outPh - r.inPh) * 180) / Math.PI;
    while (ph > 180) ph -= 360;
    while (ph < -180) ph += 360;
    pts.push({ f, gain: r.inAmp > 1e-12 ? r.outAmp / r.inAmp : 0, phase: ph });
    prog?.((i + 1) / o.f.length);
  });
  return { pts, warn };
}

/** Harmonics at one frequency, at one or more input levels. */
export function harmonics(
  host: Sim,
  o: { f: number; levels: number[]; out: { a: End; b?: End | null }; input?: End | null },
  prog?: (f: number) => void,
) {
  const warn = host.ready(),
    io = inputOutput(host, o.input ?? null, o.out);
  if (!io.ok) return { runs: [], warn: [...warn, 'Add a signal source or an input jack to measure against.'] };
  const z = host.snap(),
    runs = o.levels.map((lv, i) => {
      host.restore(z);
      const r = toneBurst(host, o.f, lv, io.ia, io.ib, io.oa, io.ob, 256, 12),
        h2 = r.H.slice(1).reduce((a, b) => a + b * b, 0);
      prog?.((i + 1) / o.levels.length);
      return {
        level: lv,
        inAmp: r.inAmp,
        H: r.H,
        thd: r.H[0] > 1e-12 ? Math.sqrt(h2) / r.H[0] : 0,
        dc: r.dc,
        cyc: r.cyc,
      };
    });
  return { runs, warn };
}

/** Live processing, one block at a time: input samples in volts at the input, output volts out. */
export function live(host: Sim, o: { fs: number; os: number; out: { a: End; b?: End | null } }) {
  const warn = host.ready(),
    dt = 1 / (o.fs * o.os);
  host.gen = { wave: 'live', f: 0, level: 1 };
  host.tin = host.t;
  const pa = host.ends(o.out.a),
    pb = o.out.b ? host.ends(o.out.b) : -1,
    X = host.V0;
  for (let i = 0; i < o.fs * o.os * 0.05; i++) host.step(dt);
  return {
    warn,
    block: (inp: Float32Array, out: Float32Array) => {
      for (let i = 0; i < out.length; i++) {
        host.liveV = inp[i] ?? 0;
        let s = 0;
        for (let k = 0; k < o.os; k++) {
          host.step(dt);
          s += X(pa) - X(pb);
        }
        out[i] = s / o.os;
      }
    },
  };
}
