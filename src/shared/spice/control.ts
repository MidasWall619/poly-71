// A SPICE deck's own .control block, run on FurForm's solver: op, alter, ac, tran, print and meas, enough to repeat
// the analyses a reference deck or a maker's test circuit asks for and to compare the numbers it prints.
import type { Sim } from '../sim';
import type { DeckBuilt } from '../sim/stamps/spice';
import { acAnalysis } from '../sim/smallsignal';
import { spiceNumber } from './expr';
import { dcSourceCurrent } from '../sim/current';

export interface ControlResult {
  /** each printed or measured value, by the name SPICE would print it under, in order */
  values: { name: string; v: number }[];
  /** text lines as SPICE would print them */
  out: string[];
  /** commands that aren't run here, and anything else to know */
  warn: string[];
  /** the last transient run: time and each named node */
  tran?: { t: number[]; v: Map<string, number[]> };
}

type Cx = [number, number];

/** Runs a deck's .control lines on a solver built from it. */
export function runControl(
  sim: Sim,
  deck: DeckBuilt,
  lines: string[],
  opts: {
    record?: string[];
    /** called now and then in a transient run with the time reached */ progress?: (t: number) => void;
    /** transient runs choose their own steps under an error limit (Sim.advance), up to tmax (or tstep x 16 if none is
     *  given); results come every tstep, straight-line between the steps either side */ adaptive?: { rel?: number; dtMax?: number };
  } = {},
): ControlResult {
  const res: ControlResult = { values: [], out: [], warn: [] };
  // a transient run keeps only the nodes the lines read (print, meas, wrdata, plot), or those asked for; else all
  const read = new Set<string>(opts.record?.map(n => n.toLowerCase()));
  if (!opts.record)
    for (const l of lines)
      if (/^(print|meas|measure|wrdata|plot)\b/i.test(l.trim()))
        for (const [, a, b] of l.toLowerCase().matchAll(/\bv[a-z]*\(\s*([^,)\s]+)\s*(?:,\s*([^)\s]+))?\s*\)/g)) {
          read.add(a);
          if (b) read.add(b);
        }
  const kept = deck.names.map((n, k) => (!read.size || read.has(n) ? k : -1)).filter(k => k >= 0);
  const idx = new Map(deck.names.map((n, k) => [n, k]));
  let mode: 'op' | 'ac' | 'tran' | null = null,
    acRes: { f: number[]; re: Float64Array[]; im: Float64Array[] } | null = null,
    tranRes: { t: number[]; v: Float64Array[] } | null = null;
  const nodeAt = (n: string) => {
    if (n === '0' || n === 'gnd') return -1;
    const k = idx.get(n);
    if (k === undefined) throw new Error(`there's no node "${n}" in the deck`);
    return k;
  };
  const opV = (n: string) => {
    const k = nodeAt(n);
    return k < 0 ? 0 : deck.at[k] < 0 ? 0 : sim.x[deck.at[k]];
  };
  const opI = (name: string) => {
    const s = deck.vsrc.get(name);
    if (!s) throw new Error(`i(${name}): there's no voltage source "${name}" to read a current through`);
    return dcSourceCurrent(sim, s);
  };
  const acV = (n: string, j: number): Cx => {
    const k = nodeAt(n);
    return k < 0 ? [0, 0] : [acRes!.re[k][j], acRes!.im[k][j]];
  };
  /** a vector by its SPICE name at the present result: v(a), v(a,b), i(vx), vm(a), vp(a), vdb(a), vr, vi */
  function vec(expr: string): { name: string; at: (j: number) => number; n: number } {
    const m = /^(v|vm|vp|vdb|vr|vi|i|im|ip)\(([^,)]+)(?:,([^)]+))?\)$/.exec(expr.replace(/\s+/g, '').toLowerCase());
    if (!m) throw new Error(`"${expr}" isn't a vector this can read (v(node), v(a,b), i(source), vm, vp, vdb)`);
    const [, fn, a, b] = m;
    if (mode === 'op') {
      if (fn.startsWith('i')) return { name: expr, n: 1, at: () => opI(a) };
      return { name: expr, n: 1, at: () => opV(a) - (b ? opV(b) : 0) };
    }
    if (mode === 'ac') {
      if (fn.startsWith('i')) throw new Error(`${expr}: currents in an AC result aren't read yet`);
      const c = (j: number): Cx => {
        const x = acV(a, j),
          y: Cx = b ? acV(b, j) : [0, 0];
        return [x[0] - y[0], x[1] - y[1]];
      };
      const mag = (j: number) => Math.hypot(...c(j));
      const f: Record<string, (j: number) => number> = {
        v: mag,
        vm: mag,
        vdb: j => 20 * Math.log10(mag(j)),
        vp: j => Math.atan2(c(j)[1], c(j)[0]),
        vr: j => c(j)[0],
        vi: j => c(j)[1],
      };
      return { name: expr, n: acRes!.f.length, at: f[fn] };
    }
    if (mode === 'tran') {
      if (fn.startsWith('i')) throw new Error(`${expr}: currents in a transient result aren't recorded yet`);
      const ka = nodeAt(a),
        kb = b ? nodeAt(b) : -1,
        va = ka < 0 ? null : tranRes!.v[ka],
        vb = kb < 0 ? null : tranRes!.v[kb];
      if ((va && !va.length && tranRes!.t.length) || (vb && !vb.length && tranRes!.t.length))
        throw new Error(`${expr}: that node wasn't recorded in the run`);
      return { name: expr, n: tranRes!.t.length, at: j => (va ? va[j] : 0) - (vb ? vb[j] : 0) };
    }
    throw new Error(`${expr}: nothing has been run yet`);
  }
  const num = (s: string) => {
    const v = spiceNumber(s);
    if (v === null) throw new Error(`"${s}" isn't a number`);
    return v;
  };
  for (const raw of lines) {
    const line = raw.trim(),
      low = line.toLowerCase(),
      tok = low.split(/\s+/),
      cmd = tok[0];
    if (!line || line.startsWith('*') || ['run', 'quit', 'exit', 'set', 'unset', 'echo', 'destroy', 'reset'].includes(cmd))
      continue;
    if (cmd === 'op') {
      sim.t = 0;
      sim.x.fill(0);
      const dc = sim.dcSolve();
      if (!dc.ok) throw new Error("the operating point didn't converge");
      mode = 'op';
    } else if (cmd === 'alter') {
      // alter vx dc=v, alter vx = v, alter vx v
      const m = /^alter\s+(\S+)\s*(?:dc\s*=?\s*|=\s*)?(\S+)$/.exec(low);
      if (!m) throw new Error(`can't read "${line}"`);
      const st = deck.dcOf.get(m[1]);
      if (!st) throw new Error(`alter: there's no source "${m[1]}"`);
      st.dc = num(m[2]);
    } else if (cmd === 'ac') {
      const [, kind, np, f1, f2] = tok,
        a = num(f1),
        b = num(f2),
        n = Math.round(num(np)),
        f: number[] = [];
      if (kind === 'lin') for (let i = 0; i < n; i++) f.push(n === 1 ? a : a + ((b - a) * i) / (n - 1));
      else {
        const per = kind === 'dec' ? 10 : kind === 'oct' ? 2 : NaN;
        if (!per) throw new Error(`ac ${kind} isn't a sweep this knows (lin, dec, oct)`);
        const steps = Math.floor(Math.log(b / a) / Math.log(per) * n + 1e-9);
        for (let i = 0; i <= steps; i++) f.push(a * Math.pow(per, i / n));
      }
      const r = acAnalysis(sim, { f, at: deck.names.map((r, k) => ({ r, i: deck.at[k] })) });
      acRes = { f, re: r.re, im: r.im };
      mode = 'ac';
    } else if (cmd === 'tran') {
      const nums = tok.slice(1).filter(x => x !== 'uic'),
        tstep = num(nums[0]),
        tstop = num(nums[1]),
        tstart = nums[2] ? num(nums[2]) : 0,
        tmax = nums[3] ? num(nums[3]) : Infinity,
        dt = Math.min(tstep, tmax, (tstop - tstart) / 50);
      sim.t = 0;
      sim.x.fill(0);
      // UIC: start from every node at zero (a circuit switched on, or one with no steady state such as an astable)
      if (tok.includes('uic')) sim.startAtZero();
      else if (!sim.dcSolve().ok) res.warn.push("The operating point didn't converge; the run starts from zero.");
      const t: number[] = [],
        v = deck.names.map(() => [] as number[]),
        rec = () => {
          t.push(sim.t);
          for (const k of kept) {
            const i = deck.at[k];
            v[k].push(i < 0 ? 0 : sim.x[i]);
          }
        };
      if (opts.adaptive) {
        // results every tstep, straight-line between the solver's own steps
        let next = Math.max(0, Math.ceil(tstart / tstep - 1e-9)) * tstep;
        if (next <= 1e-15) {
          rec();
          next += tstep;
        }
        sim.resetAdapt();
        const dtMax = opts.adaptive.dtMax ?? (isFinite(tmax) ? tmax : tstep * 16);
        let last = 0;
        sim.advance(tstop, {
          dtMax,
          rel: opts.adaptive.rel,
          each: (ta, xa, tb, xb) => {
            while (next <= tb + 1e-12 && next <= tstop + 1e-12) {
              const f = tb > ta ? (next - ta) / (tb - ta) : 1;
              t.push(next);
              for (const k of kept) {
                const i = deck.at[k];
                v[k].push(i < 0 ? 0 : xa[i] + f * (xb[i] - xa[i]));
              }
              next += tstep;
            }
            if (opts.progress && tb - last > tstop / 200) {
              opts.progress(tb);
              last = tb;
            }
          },
        });
        const A = sim.adapt;
        res.warn.push(`Variable steps: ${A.steps} kept, ${A.rejected} taken again smaller${A.forced ? `, ${A.forced} kept at the smallest size over the error limit` : ''}.`);
      } else {
        const n = Math.round(tstop / dt);
        if (tstart <= 0) rec();
        for (let s = 1; s <= n; s++) {
          sim.step(dt);
          if (sim.t >= tstart - dt / 2) rec();
          if (opts.progress && s % 5000 === 0) opts.progress(sim.t);
        }
      }
      tranRes = { t, v: v.map(a => Float64Array.from(a)) };
      res.tran = { t, v: new Map(kept.map(k => [deck.names[k], v[k]])) };
      mode = 'tran';
    } else if (cmd === 'print') {
      for (const e of line.slice(5).trim().match(/[a-z]+\([^)]*\)/gi) ?? []) {
        const x = vec(e);
        for (let j = 0; j < x.n; j++) {
          const val = x.at(j);
          res.values.push({ name: e.toLowerCase(), v: val });
          res.out.push(`${e.toLowerCase()} = ${val.toExponential(6)}`);
        }
      }
    } else if (cmd === 'meas' || cmd === 'measure') {
      // meas tran name max|min|pp|avg|rms v(x) [from=a] [to=b], and meas tran name find v(x) at=t
      const m = /^meas(?:ure)?\s+(\w+)\s+(\S+)\s+(max|min|pp|avg|rms|find)\s+(\S+\([^)]*\))\s*(.*)$/.exec(low);
      if (!m) {
        res.warn.push(`Not run: "${line}" (only max, min, pp, avg, rms and find … at= are measured here).`);
        continue;
      }
      const [, , name, fn, what, rest] = m,
        x = vec(what),
        opt: Record<string, number> = {};
      for (const [, k, val] of rest.matchAll(/(from|to|at)\s*=\s*(\S+)/g)) opt[k] = num(val);
      const tv = tranRes?.t ?? [];
      let val: number;
      if (fn === 'find') {
        if (opt.at === undefined) throw new Error(`${line}: find needs at=`);
        let j = tv.findIndex(t => t >= opt.at);
        if (j < 0) j = tv.length - 1;
        const j0 = Math.max(0, j - 1),
          u = tv[j] === tv[j0] ? 0 : (opt.at - tv[j0]) / (tv[j] - tv[j0]);
        val = x.at(j0) + (x.at(j) - x.at(j0)) * u;
      } else {
        const js: number[] = [];
        for (let j = 0; j < x.n; j++) {
          const t = tv[j] ?? 0;
          if ((opt.from === undefined || t >= opt.from) && (opt.to === undefined || t <= opt.to)) js.push(j);
        }
        const ys = js.map(j => x.at(j));
        if (fn === 'max') val = Math.max(...ys);
        else if (fn === 'min') val = Math.min(...ys);
        else if (fn === 'pp') val = Math.max(...ys) - Math.min(...ys);
        else {
          // trapezoid average over time, as ngspice does
          let s = 0,
            s2 = 0;
          for (let q = 1; q < js.length; q++) {
            const h = tv[js[q]] - tv[js[q - 1]],
              a = ys[q - 1],
              b = ys[q];
            s += (h * (a + b)) / 2;
            s2 += (h * (a * a + b * b)) / 2;
          }
          const span = tv[js[js.length - 1]] - tv[js[0]];
          val = fn === 'avg' ? s / span : Math.sqrt(s2 / span);
        }
      }
      res.values.push({ name, v: val });
      res.out.push(`${name} = ${val.toExponential(6)}`);
    } else res.warn.push(`Not run: "${line}".`);
  }
  return res;
}
