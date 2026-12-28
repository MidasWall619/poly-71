// Talks to the simulator worker and finds each tube's curve model in the catalogue. Everything stays on this machine.
import type { Circuit, CPart } from '../shared/circuit';
import type { RunResult, RunOpts, OpResult, TubeSpec, NoiseResult, AcResult, SimSetup } from '../shared/sim/types';
import { checkOp, type Check } from '../shared/opcheck';
import { missing, resolve, MissingData, type Library, type Use, type Ctx, type PartData } from '../shared/partdata';
import { modelInfo } from '../shared/sim/tubes';
import { lampOf, ptxOf, jackRole } from '../shared/sim/values';
// ---------- part data: every value beyond a part's own marking comes from here, and an analysis refuses while any it needs is empty ----------
const LIB_KEY = 'kk.partdata';
/** Your part library: values filled in once for a kind and value (every 12AX7, every 100k ½ W) apply to each part like it. */
export function partLib(): Library {
  seeded();
  try {
    return JSON.parse(localStorage.getItem(LIB_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
/** Saves the whole part library and lets open windows know it changed (dataTick). */
export function savePartLib(lib: Library) {
  try {
    localStorage.setItem(LIB_KEY, JSON.stringify(lib));
  } catch {
    /* storage full or off */
  }
  dataTick++;
}
/** Adds values to the library; for each entry, the new values replace old ones with the same key. */
export function mergePartLib(add: Library) {
  const lib = partLib();
  for (const [k, v] of Object.entries(add)) lib[k] = { ...(lib[k] ?? {}), ...v };
  savePartLib(lib);
}
/** Goes up each time the part library changes, so views can tell they need to redraw. */
export let dataTick = 0;
/** The datasheet library that ships with FurForm: values gathered from makers' datasheets and SPICE models, each with its source (partlib-seed.csv). It's merged into your library once per edition; anything you've entered yourself always wins. */
import SEED from './partlib-seed.json';
import SPECS from '../shared/specs/part-values.json';
import { specLibrary, type SpecRow } from '../shared/specs';
const SEED_ED = 'kk.partdata.seed',
  SEED_V = '2026-12-24a';
function seeded() {
  try {
    if (localStorage.getItem(SEED_ED) === SEED_V) return;
    const own: Library = JSON.parse(localStorage.getItem(LIB_KEY) ?? '{}') ?? {},
      seed = { ...(SEED as Library) };
    // the data-sheet table that ships with FurForm (public part specs, each value with its sheet and page)
    for (const [k, e] of Object.entries(specLibrary(SPECS as SpecRow[]).lib)) seed[k] = { ...(seed[k] ?? {}), ...e };
    for (const [k, e] of Object.entries(seed)) {
      const o: any = own[k] ?? {},
        m: any = { ...e };
      for (const [key, x] of Object.entries(o))
        if (!(key in m) || JSON.stringify((x as any)?.v) !== JSON.stringify((m[key] as any)?.v)) m[key] = x;
      own[k] = m;
    }
    /* your own values win; one equal to the shipped value takes its newer source */ localStorage.setItem(
      LIB_KEY,
      JSON.stringify(own),
    );
    localStorage.setItem(SEED_ED, SEED_V);
  } catch {
    /* storage off */
  }
}
/** What each part's catalogue entry already supplies, so the data sheet only asks for what's really missing. */
export function ctxFor(circuit: Circuit, tubes: Record<string, TubeSpec>): (part: CPart) => Ctx {
  let hv = 0;
  for (const part of circuit.parts) {
    if (part.kind === 'dc') hv = Math.max(hv, parseFloat(part.value) || 0);
    if (part.kind === 'ptx') hv = Math.max(hv, (ptxOf(part.value).hv || 0) * Math.SQRT2);
    if (part.kind === 'crt' && part.data?.va) hv = Math.max(hv, +part.data.va.v * 1000 || 0);
  }
  return part => {
    const spec = tubes[part.value.toUpperCase()],
      v = part.value.replace(/^\S+/, '');
    return {
      model: /triode|pentode|tdiode/.test(part.kind) ? modelInfo(part.kind, spec) : undefined,
      rated: spec ? { pa: !!spec.pa, va: !!spec.va } : undefined,
      heat: !!spec?.heat && /\d/.test(spec.heat),
      jack: part.kind === 'jack' ? jackRole(part, circuit.bench?.jacks) : undefined,
      lampKnown: part.kind === 'lamp' ? lampOf(part.value).known : undefined,
      hv,
      inValue: k => new RegExp(`\\d\\s*${k}\\b`).test(v),
    };
  };
}
/** The uses an analysis needs: the circuit itself, plus whatever its switches turn on. */
const usesOf = (f: SimFlags = {}, extra: Use[] = []): Use[] => [
  'sim',
  ...(f.hum ? ['hum' as Use] : []),
  ...(f.sat ? ['sat' as Use] : []),
  ...extra,
];
/** Checks the circuit has every value the analysis needs; refuses with the full list if not. */
export function gate(
  circuit: Circuit,
  tubes: Record<string, TubeSpec>,
  what: string,
  uses: Use[],
  quiet = false,
): Record<string, Record<string, number | string>> {
  const lib = partLib(),
    miss = missing(circuit, uses, lib, ctxFor(circuit, tubes));
  if (miss.length) {
    const e = new MissingData(miss, what);
    if (!quiet && typeof dispatchEvent === 'function' && typeof CustomEvent === 'function')
      dispatchEvent(new CustomEvent('kk-needdata', { detail: e }));
    throw e;
  }
  return resolve(circuit, lib);
}
/** The values this circuit still needs filled in for the given analyses (simulation by default). */
export const needsFor = async (circuit: Circuit, uses: Use[] = ['sim']) => {
  const tubes = await tubesFor(circuit);
  return missing(circuit, uses, partLib(), ctxFor(circuit, tubes));
};
export type { PartData };

const norm = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, '');
let book: Promise<Map<string, import('./tubelab').Tube>> | null = null;
const tubeBook = () =>
  (book ??= import('./tubelab').then(async m => {
    const { tubes } = await m.catalogue(),
      map = new Map<string, import('./tubelab').Tube>();
    for (const tube of tubes)
      for (const k of [tube.n, ...tube.aka]) {
        const q = norm(k);
        if (!map.has(q) || (norm(tube.n) === q && tube.models.length)) map.set(q, tube);
      }
    return map;
  }));
/** Curve model and ratings for every tube type the circuit uses. */
export async function tubesFor(circuit: Circuit): Promise<Record<string, TubeSpec>> {
  const out: Record<string, TubeSpec> = {},
    want = circuit.parts.filter(part => /triode|pentode|tdiode/.test(part.kind));
  if (!want.length) return out;
  const map = await tubeBook();
  for (const p of want) {
    const key = p.value.toUpperCase();
    if (out[key]) continue;
    let tube = map.get(norm(p.value));
    for (let s = norm(p.value); !tube && s.length > 2;) {
      s = s.replace(/(GTB|GTA|GT|GC|GB|WA|WB|W|G|A|B|S)$/, '');
      if (s === norm(p.value)) break;
      tube = map.get(s);
      if (!/(GTB|GTA|GT|GC|GB|WA|WB|W|G|A|B|S)$/.test(s)) break;
    }
    const pen = p.kind === 'pentode',
      ms = tube?.models ?? [],
      m =
        ms.find(x => pen === x.roles.includes('G2') && (p.kind !== 'tdiode' || x.roles.length <= 3)) ??
        ms.find(x => p.kind !== 'tdiode' || !x.roles.includes('G1')) ??
        null;
    out[key] = {
      name: p.value,
      flat: m ? { ...m } : null,
      mu: tube?.mu,
      gm: tube?.gm,
      rp: tube?.rp,
      va: parseFloat(tube?.va ?? '') || undefined,
      pa: parseFloat(tube?.pa ?? '') || undefined,
      heat: tube?.heat,
    };
  }
  return out;
}

class Pool {
  private w: Worker | null = null;
  private n = 0;
  private calls = new Map<number, { ok: (v: any) => void; no: (e: Error) => void; prog?: (f: number) => void }>();
  private get worker() {
    if (!this.w) {
      this.w = new Worker(new URL('./simworker.ts', import.meta.url), { type: 'module' });
      this.w.onmessage = ({ data: d }) => {
        const c = this.calls.get(d.id);
        if (!c) return;
        if (d.progress !== undefined) return c.prog?.(d.progress);
        this.calls.delete(d.id);
        if (d.err) c.no(new Error(d.err));
        else c.ok(d.op ?? d.run);
      };
      this.w.onerror = e => {
        const all = [...this.calls.values()];
        this.calls.clear();
        this.w?.terminate();
        this.w = null;
        all.forEach(c => c.no(new Error(e.message || 'The simulator stopped.')));
      };
    }
    return this.w;
  }
  call<R>(msg: object, prog?: (f: number) => void): Promise<R> {
    const id = ++this.n;
    return new Promise<R>((ok, no) => {
      this.calls.set(id, { ok, no, prog });
      this.worker.postMessage({ id, ...msg });
    });
  }
  stop() {
    if (!this.w) return;
    this.w.terminate();
    this.w = null;
    const all = [...this.calls.values()];
    this.calls.clear();
    all.forEach(c => c.no(new Error('stopped')));
  }
}
const opPool = new Pool(),
  runPool = new Pool();
const strip = (circuit: Circuit): Circuit => ({ ...circuit, snaps: undefined });
const opSeq: Record<string, number> = {};
/** Operating point plus the rating check. Older requests that finish late are dropped. */
export async function simOp(
  circuit: Circuit,
  mains = 60,
  key = 'any',
): Promise<{ op: OpResult; check: Check; tubes: Record<string, TubeSpec> } | null> {
  const me = (opSeq[key] = (opSeq[key] ?? 0) + 1),
    tubes = await tubesFor(circuit);
  if (me !== opSeq[key]) return null;
  const data = gate(circuit, tubes, 'The operating point', ['sim'], key === 'sheet');
  const op = await opPool.call<OpResult>({
    t: 'op',
    setup: { c: strip(circuit), tubes, mains, jacks: circuit.bench?.jacks, data },
  });
  if (me !== opSeq[key]) return null;
  return { op, check: checkOp(circuit, op, tubes, resolve(circuit, partLib())), tubes };
}
/** A time-domain run for the workbench (scope and meter). Stops any earlier workbench run. */
export async function simRun(
  circuit: Circuit,
  opts: RunOpts,
  prog?: (f: number) => void,
  mains = 60,
): Promise<RunResult> {
  runPool.stop();
  const tubes = await tubesFor(circuit),
    data = gate(circuit, tubes, 'The workbench run', usesOf({}, opts.noise !== false ? ['noise'] : []));
  return runPool.call<RunResult>(
    { t: 'run', setup: { c: strip(circuit), tubes, mains, jacks: circuit.bench?.jacks, data }, opts },
    prog,
  );
}
/** Stops the workbench run in progress. */
export const stopRun = () => runPool.stop();
const anPool = new Pool();
const setupOf = async (circuit: Circuit, mains = 60, what = 'This analysis', uses: Use[] = ['sim']) => {
  const tubes = await tubesFor(circuit);
  return { c: strip(circuit), tubes, mains, jacks: circuit.bench?.jacks, data: gate(circuit, tubes, what, uses) };
};
/** Operating points for many variants of one circuit (the fault search), in one worker trip. */
export async function simOps(cs: Circuit[], prog?: (f: number) => void) {
  const tubes = await tubesFor(cs[0]);
  return anPool.call<(OpResult | null)[]>(
    {
      t: 'ops',
      setup: null,
      setups: cs.map(circuit => ({
        c: strip(circuit),
        tubes,
        mains: 60,
        jacks: circuit.bench?.jacks,
        data: gate(circuit, tubes, 'The fault search', ['sim']),
      })),
    },
    prog,
  );
}
/** A frequency response: gain in dB and phase in degrees at each frequency in Hz. */
export interface Resp {
  pts: { f: number; gain: number; phase: number }[];
  warn: string[];
}
/** A distortion measurement at several input levels: harmonic levels, total harmonic distortion and the output cycle. */
export interface Harm {
  runs: { level: number; inAmp: number; H: number[]; thd: number; dc: number; cyc: Float32Array }[];
  warn: string[];
}
/** Measures the frequency response by simulation. Refuses (MissingData) if part data it needs is empty. */
export async function simResponse(circuit: Circuit, opts: object, prog?: (f: number) => void) {
  return anPool.call<Resp>({ t: 'resp', setup: await setupOf(circuit, 60, 'The frequency response'), opts }, prog);
}
/** Measures distortion by simulation. Refuses (MissingData) if part data it needs is empty. */
export async function simHarmonics(circuit: Circuit, opts: object, prog?: (f: number) => void) {
  return anPool.call<Harm>({ t: 'harm', setup: await setupOf(circuit, 60, 'The distortion measurement'), opts }, prog);
}
/** Stops a response or distortion measurement in progress. */
export const stopAnalysis = () => anPool.stop();
// ---------- the Simulate window's analyses ----------

/** Extras for the Simulate window's analyses: hum pickup level, transformer core saturation, mains frequency in Hz. */
export interface SimFlags {
  hum?: number;
  sat?: boolean;
  mains?: number;
}
const setupF = async (
  circuit: Circuit,
  f: SimFlags = {},
  what = 'This analysis',
  extra: Use[] = [],
): Promise<SimSetup> => ({
  ...(await setupOf(circuit, f.mains ?? 60, what, usesOf(f, extra))),
  hum: f.hum,
  sat: f.sat,
});
const bigPool = new Pool();
/** Small-signal AC analysis at the given frequencies (Hz), optionally only for some nets. */
export const simAc = async (circuit: Circuit, opts: { f: number[]; nets?: string[] }, f?: SimFlags) =>
  bigPool.call<AcResult>({ t: 'ac', setup: await setupF(circuit, f, 'The AC analysis'), opts });
/** Noise analysis at the output net, at the given frequencies (Hz). */
export const simNoise = async (circuit: Circuit, opts: { f: number[]; out: string }, f?: SimFlags) =>
  bigPool.call<NoiseResult>({ t: 'noise', setup: await setupF(circuit, f, 'The noise analysis', ['noise']), opts });
/** The circuit as a SPICE netlist for ngspice or LTspice, with notes on anything that doesn't carry over. */
export const simSpice = async (
  circuit: Circuit,
  opts: { analysis?: string; dialect?: 'ngspice' | 'ltspice'; title?: string; hints?: boolean },
  f?: SimFlags,
) =>
  bigPool.call<{ text: string; names: Record<string, string>; notes: string[] }>({
    t: 'spice',
    setup: await setupF(circuit, f, 'The SPICE export'),
    opts,
  });
/** One run of a tolerance or sweep series: whether it solved, node voltages, and gain if asked for. */
export type Trial = { ok: boolean; nodes: Record<string, number>; gain: number | null } | null;
/** n tolerance trials with every part at a random value within its tolerance. The same seed gives the same trials. */
export const simMonteCarlo = async (
  circuit: Circuit,
  opts: { n: number; seed: number; out?: string; f?: number },
  prog?: (f: number) => void,
  f?: SimFlags,
) => bigPool.call<Trial[]>({ t: 'mc', setup: await setupF(circuit, f, 'The tolerance run', ['mc']), opts }, prog);
/** Runs the circuit once for each listed value of one part. */
export const simSweep = async (
  circuit: Circuit,
  opts: { part: string; values: string[]; out?: string; f?: number },
  prog?: (f: number) => void,
  f?: SimFlags,
) => bigPool.call<Trial[]>({ t: 'sweep', setup: await setupF(circuit, f, 'The sweep'), opts }, prog);
/** A time-domain (transient) run for the Simulate window. */
export const simTran = async (circuit: Circuit, opts: RunOpts, prog?: (f: number) => void, f?: SimFlags) =>
  bigPool.call<RunResult>(
    { t: 'run', setup: await setupF(circuit, f, 'The transient run', opts.noise !== false ? ['noise'] : []), opts },
    prog,
  );
/** Stops the Simulate window's analysis in progress. */
export const stopSim = () => bigPool.stop();
/** ngspice, bundled and offline. A run that hangs is stopped after a minute and the engine restarted. */
let ngW: Worker | null = null,
  ngN = 0;
/** What ngspice returns: each vector by name (real and, for AC, imaginary parts), the point count and any errors. */
export interface NgOut {
  vecs: { name: string; re: Float64Array; im: Float64Array | null }[];
  points: number;
  errors: string[];
}
/** Runs a netlist in the bundled ngspice. A run that takes longer than ms is stopped and the engine restarted. */
export function ngspice(netlist: string, ms = 60000): Promise<NgOut> {
  if (!ngW) ngW = new Worker(new URL('./ngworker.ts', import.meta.url), { type: 'module' });
  const w = ngW,
    id = ++ngN;
  return new Promise((ok, no) => {
    const t = setTimeout(() => {
      w.terminate();
      if (ngW === w) ngW = null;
      no(new Error('ngspice took too long and was stopped.'));
    }, ms);
    const on = ({ data: d }: MessageEvent) => {
      if (d.id !== id) return;
      clearTimeout(t);
      w.removeEventListener('message', on);
      d.err ? no(new Error(d.err)) : ok(d.ok);
    };
    w.addEventListener('message', on);
    w.postMessage({ id, netlist });
  });
}
/** Stops ngspice and frees its memory. It loads again when next needed. */
export const stopNg = () => {
  ngW?.terminate();
  ngW = null;
};

/** Routes a single-sided board in the worker (see shared/pcbroute.ts). */
export const simPcb = (o: import('../shared/pcbroute').RouteIn) =>
  bigPool.call<import('../shared/pcbroute').RouteOut>({ t: 'pcb', setup: null, opts: o });
const emPool = new Pool();
/** What the circuit gives off across the spectrum, part by part, for spectrum vision. */
export const simEm = async (
  circuit: Circuit,
  opts: {
    r: number;
    groupOf: Record<string, string>;
    names: Record<string, string>;
    geom: import('../shared/emspec').Geom;
  },
  f?: SimFlags,
) => {
  emPool.stop();
  return emPool.call<import('../shared/emspec').EmReport>({
    t: 'em',
    setup: await setupF(circuit, f, 'Spectrum vision', ['em']),
    opts,
  });
};
