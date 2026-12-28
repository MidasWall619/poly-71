// The simulator's inputs and results: what goes in (setup, run options, generator) and what comes back.
import type { Circuit, End } from '../circuit';
import type { Flat } from '../tubemodel';

/** What the simulator knows about one tube type: its curve model (flat) when there is one, else catalogue figures. */

export interface TubeSpec {
  name: string;
  flat?: Flat | null;
  mu?: number;
  gm?: number;
  rp?: number;
  va?: number;
  pa?: number;
  heat?: string;
}
/** The signal generator's waveforms. 'part' plays the circuit's own source; 'file' and 'live' play recorded or live audio. */

export type Wave = 'part' | 'sine' | 'square' | 'tri' | 'sweep' | 'pluck' | 'chord' | 'noise' | 'file' | 'live';
/** The signal generator's setting: waveform, frequency in Hz, peak level in volts, or audio to play. */

export interface GenSpec {
  wave: Wave;
  f: number;
  /** peak volts */ level: number;
  file?: Float32Array;
  fileRate?: number;
}
/** Everything a simulation needs: the circuit, its tubes, resolved part data and the mains frequency in Hz. */

export interface SimSetup {
  /** every part's resolved data, by part id (see partdata.ts) */ data?: Record<
    string,
    Record<string, number | string>
  >;
  c: Circuit;
  tubes: Record<string, TubeSpec>;
  mains?: number;
  jacks?: Record<string, 'in' | 'out' | 'off'>;
  /** Hum pickup from heater wiring: 0 none, 1 tidy, 2 typical, 3 poor. */ hum?: number;
  /** Output and power transformer cores saturate (on unless false). */ sat?: boolean;
  /** How the circuit's equations are solved: 'dense' (small circuits), 'sparse' (big boards), or 'auto' (by size, the default). */ solver?: 'dense' | 'sparse' | 'auto';
}
/** A quantity over a run: mean, root-mean-square, lowest and highest. */

export interface Stat {
  mean: number;
  rms: number;
  min: number;
  max: number;
}
/** One part at the operating point: its quantities (currents, dissipation…) and a state word where useful. */

export interface PartOp {
  q: Record<string, Stat>;
  state?: string;
}
/** The DC operating point: whether it solved, each net's voltage, each part's quantities, warnings and iterations. */

export interface OpResult {
  /** when it didn't converge: the nets still moving, by a part pin on each */
  /** When no steady state was found even by switching the circuit on and running it: how long it ran, in seconds. */ fromRun?: number;
  unsettled?: string[];
  ok: boolean;
  ac: boolean;
  nodes: Record<string, Stat>;
  parts: Record<string, PartOp>;
  warn: string[];
  iters: number;
}
/**
 * A time-domain run: sample rate fs (Hz) with os times oversampling, duration dur (s), the generator, up to two scope
 * probes and an output to listen to. pre is settling time before recording starts.
 */

export interface RunOpts {
  fs: number;
  os: number;
  dur: number;
  gen: GenSpec;
  probes: (End | null)[];
  out?: { a: End; b?: End | null } | null;
  pre?: number;
  /** Thermal and shot noise in the run (on unless false). */ noise?: boolean;
  /** Extra nodes to record, by net root. */ nets?: string[];
  /** Part quantities to record (a current, say), by part id and quantity name. */ parts?: { id: string; q: string }[];
  /** Steps of the solver's own choosing under an error limit (R2.4) instead of os fixed steps a sample; rel is the
   *  limit's relative part (default 1e-3). */ adaptive?: boolean;
  rel?: number;
}
/** A run's recordings: the output to listen to, each probe channel, extra nets and part quantities, and how long it took. */

export interface RunResult {
  fs: number;
  out: Float32Array | null;
  ch: Float32Array[];
  warn: string[];
  ms: number;
  nets?: Float32Array[];
  parts?: Float32Array[];
  /** With adaptive steps: how many were kept, and how many were taken again smaller. */ steps?: { taken: number; again: number };
}
/** Small-signal AC analysis: each net's complex voltage at each frequency. */
export interface AcResult {
  f: number[];
  nodes: string[];
  re: Float64Array[];
  im: Float64Array[];
  inRe: Float64Array;
  inIm: Float64Array;
  warn: string[];
}
/** Noise analysis: output noise density at each frequency, and how much each part contributes. */
export interface NoiseResult {
  f: number[];
  out: Float64Array;
  inp: Float64Array;
  gain: Float64Array;
  total: number;
  totalIn: number;
  aWeighted: number;
  top: { name: string; share: number }[];
  warn: string[];
}
