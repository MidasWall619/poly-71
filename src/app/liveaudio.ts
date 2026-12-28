// Plays a live instrument or microphone through the simulated circuit. Small circuits run in real time; the meter shows
// how hard the audio thread is working, so you know when a circuit is too big to run live and should be rendered instead.
import workletUrl from './simworklet.ts?worker&url';
import type { Circuit, End } from '../shared/circuit';
import { tubesFor, gate } from './simclient';

let ctx: AudioContext | null = null,
  node: AudioWorkletNode | null = null,
  stream: MediaStream | null = null;
/** True while an instrument or microphone is playing through the circuit. */
export const liveOn = () => !!node;
/** The audio inputs on this machine. */
export async function inputs(): Promise<MediaDeviceInfo[]> {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  } catch {
    return [];
  }
}
/** Starts playing an input through the simulated circuit, out of the speakers. */
export async function startLive(
  circuit: Circuit,
  o: { out: { a: End; b?: End | null }; device?: string; inPeak: number; outDb: number },
  on: { load: (x: number) => void; ready: (warn: string[]) => void; err: (m: string) => void },
) {
  const tubes = await tubesFor(circuit),
    data = gate(circuit, tubes, 'Playing live', ['sim']);
  await stopLive();
  ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
  await ctx.audioWorklet.addModule(workletUrl);
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: o.device ? { exact: o.device } : undefined,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  const src = ctx.createMediaStreamSource(stream);
  node = new AudioWorkletNode(ctx, 'kk-sim', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  node.port.onmessage = ({ data: d }) => {
    if (d.load !== undefined) on.load(d.load);
    else if (d.ready) on.ready(d.warn ?? []);
    else if (d.err) on.err(d.err);
  };
  setLevels(o.inPeak, o.outDb);
  node.port.postMessage({
    setup: { c: { ...circuit, snaps: undefined }, tubes, mains: 60, jacks: circuit.bench?.jacks, data },
    os: 1,
    out: o.out,
  });
  src.connect(node).connect(ctx.destination);
}
/** inPeak: volts at the circuit input for a full-scale input signal. outDb: output gain, 0 dB meaning 10 V is full scale. */
export function setLevels(inPeak: number, outDb: number) {
  node?.port.postMessage({ inK: inPeak, outK: Math.pow(10, outDb / 20) / 10 });
}
/** Stops live playing. */
export async function stopLive() {
  node?.disconnect();
  node = null;
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  if (ctx) {
    await ctx.close().catch(() => {});
    ctx = null;
  }
}
