// The simulator running inside the audio thread, for playing an instrument through a circuit live.
import { Sim } from '../shared/sim';
declare const sampleRate: number;
declare function registerProcessor(name: string, c: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
class KkSim extends AudioWorkletProcessor {
  private block: ((i: Float32Array, o: Float32Array) => void) | null = null;
  private inK = 1;
  private outK = 0.1;
  private tmp = new Float32Array(128);
  private sIn = new Float32Array(128);
  private spent = 0;
  private n = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data: d }) => {
      if (d.setup) {
        try {
          const s = new Sim(d.setup),
            r = s.live({ fs: sampleRate, os: d.os ?? 1, out: d.out });
          this.block = r.block;
          this.port.postMessage({ ready: true, warn: r.warn });
        } catch (e) {
          this.port.postMessage({ err: e instanceof Error ? e.message : String(e) });
        }
      }
      if (d.inK !== undefined) this.inK = d.inK;
      if (d.outK !== undefined) this.outK = d.outK;
    };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const out = outputs[0];
    if (!out?.[0]) return true;
    const N = out[0].length;
    if (!this.block) {
      for (const ch of out) ch.fill(0);
      return true;
    }
    if (this.tmp.length !== N) {
      this.tmp = new Float32Array(N);
      this.sIn = new Float32Array(N);
    }
    const inp = inputs[0]?.[0];
    for (let i = 0; i < N; i++) this.sIn[i] = (inp?.[i] ?? 0) * this.inK;
    const t0 = Date.now();
    this.block(this.sIn, this.tmp);
    this.spent += Date.now() - t0;
    if (++this.n >= 100) {
      this.port.postMessage({ load: this.spent / (((this.n * N) / sampleRate) * 1000) });
      this.spent = 0;
      this.n = 0;
    }
    for (let i = 0; i < N; i++) {
      const v = this.tmp[i] * this.outK;
      this.tmp[i] = (v / (1 + Math.abs(v))) * 1.1;
    }
    for (const ch of out) ch.set(this.tmp);
    return true;
  }
}
registerProcessor('kk-sim', KkSim);
