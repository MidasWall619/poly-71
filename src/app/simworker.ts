// Runs the circuit simulator off the main thread, so the sheet and the 3D view stay smooth.
import { Sim } from '../shared/sim';
import { type RunOpts, type SimSetup } from '../shared/sim/types';
import { emptyRng, varied } from '../shared/montecarlo';
import { route } from '../shared/pcbroute';
import { emission } from '../shared/emspec';
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
type Msg = {
  id: number;
  t: 'op' | 'run' | 'ops' | 'resp' | 'harm' | 'ac' | 'noise' | 'spice' | 'mc' | 'sweep' | 'pcb' | 'em';
  setup: SimSetup;
  setups?: SimSetup[];
  opts?: any;
};
const outEnd = (s: Sim, root: string) => {
  const i = s.nodeByRoot(root);
  return i;
};
self.onmessage = ({ data: d }: MessageEvent<Msg>) => {
  try {
    const pr = (f: number) => post({ id: d.id, progress: f });
    if (d.t === 'ops') {
      const out = d.setups!.map((setup, i) => {
        pr(i / d.setups!.length);
        try {
          return new Sim(setup).op();
        } catch {
          return null;
        }
      });
      post({ id: d.id, op: out });
      return;
    }
    if (d.t === 'pcb') {
      post({ id: d.id, op: route(d.opts) });
      return;
    }
    if (d.t === 'em') {
      const r = emission(d.setup, d.opts);
      post(
        { id: d.id, op: r },
        r.srcs.map(x => x.S.buffer),
      );
      return;
    }
    if (d.t === 'mc' || d.t === 'sweep') {
      const o = d.opts,
        trials: SimSetup[] =
          d.t === 'mc'
            ? Array.from({ length: o.n }, (_, i) => varied(d.setup, emptyRng(o.seed + i * 7919)))
            : o.values.map((v: string) => ({
                ...d.setup,
                c: {
                  ...d.setup.c,
                  parts: d.setup.c.parts.map(part => (part.id === o.part ? { ...part, value: v } : part)),
                },
              }));
      const out = trials.map((setup, i) => {
        pr(i / trials.length);
        try {
          const sim = new Sim(setup),
            op = sim.op();
          let gain: number | null = null;
          if (o.out) {
            const a = sim.acAnalysis({ f: [o.f ?? 1000], nets: [o.out] });
            gain = Math.hypot(a.re[0][0], a.im[0][0]) / Math.max(1e-30, Math.hypot(a.inRe[0], a.inIm[0]));
          }
          const nodes: Record<string, number> = {};
          for (const [k, v] of Object.entries(op.nodes)) nodes[k] = v.mean;
          return { ok: op.ok, nodes, gain };
        } catch {
          return null;
        }
      });
      post({ id: d.id, op: out });
      return;
    }
    const s = new Sim(d.setup);
    if (d.t === 'op') post({ id: d.id, op: s.op() });
    else if (d.t === 'resp') post({ id: d.id, op: s.response(d.opts, pr) });
    else if (d.t === 'harm') post({ id: d.id, op: s.harmonics(d.opts, pr) });
    else if (d.t === 'ac') post({ id: d.id, op: s.acAnalysis(d.opts) });
    else if (d.t === 'noise') {
      const r = (s as any).ends;
      const i = outEnd(s, d.opts.out);
      (s as any).ends = (e: any) => (e.part === '__out' ? i : r(e));
      post({ id: d.id, op: s.noise({ ...d.opts, out: { a: { part: '__out', pin: 'x' } } }) });
    } else if (d.t === 'spice') {
      const r = s.spice(d.opts);
      post({ id: d.id, op: { text: r.text, names: Object.fromEntries(r.names), notes: r.notes } });
    } else {
      const r = s.run(d.opts as RunOpts, pr);
      post({ id: d.id, run: r }, [
        ...(r.out ? [r.out.buffer] : []),
        ...r.ch.map(c => c.buffer),
        ...(r.nets ?? []).map(c => c.buffer),
      ]);
    }
  } catch (e) {
    post({ id: d.id, err: e instanceof Error ? e.message : String(e) });
  }
};
