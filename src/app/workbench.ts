// The workbench: a signal generator, two scope probes and a meter clipped to the circuit, and a way to hear it.
// Everything runs on this machine. Audio files you load are read here and never leave it.
import type { Circuit, End } from '../shared/circuit';
import { KIND, netNames } from '../shared/circuit';
import type { RunResult, GenSpec, Wave } from '../shared/sim/types';
import { sigOf } from '../shared/sim/values';
import { fmtV } from '../shared/opcheck';
import { simRun, stopRun, simResponse, simHarmonics, stopAnalysis, type Resp, type Harm } from './simclient';
import { startLive, stopLive, setLevels, inputs as audioInputs, liveOn } from './liveaudio';
import { icon } from './icons';
import { toast } from './tools';
import { esc, pinName } from './schem';

/** A scope channel. */
export type Ch = 'ch1' | 'ch2';
/** How many times each measurement ran, for the lessons to check. */
export const stats = { scope: 0, resp: 0, thd: 0, listen: 0 };
/** What the workbench needs from the Circuit section. */
export interface WbHost {
  c(): Circuit;
  set(circuit: Circuit): void;
  probe(ch: Ch): void;
  dc(end: End): number | null;
}
const COL = { ch1: '#e8b400', ch2: '#1aa3c9' } as const;
/** Each scope probe's colour. */
export const PROBE_COLOR = COL;
const benchState = {
  inPeak: 0.2,
  outDb: 0,
  wave: 'part' as Wave,
  f: 440,
  level: 1,
  file: null as Float32Array | null,
  fileName: '',
  dur: 2,
  fast: false,
  auto: true,
  loop: false,
  out: 'auto',
  ac: true,
};
let last: { r: RunResult; at: number } | null = null,
  scope: RunResult | null = null,
  audio: AudioContext | null = null,
  playing: AudioBufferSourceNode | null = null,
  busy = false;

/** Shows the workbench in host: signal generator, scope, meter and listening. */
export function benchPanel(host: HTMLElement, h: WbHost, onClose: () => void) {
  const el = document.createElement('aside');
  el.className = 'wb';
  el.setAttribute('aria-label', 'Workbench');
  el.innerHTML = `<header><h3>Workbench</h3><button class="ib" data-x aria-label="Close the workbench">${icon('x')}</button></header><div class="body">
  <section><h4>Signal generator</h4><label><span>Signal</span><select data-k="wave"><option value="part">Each source's own setting</option><option value="sine">Sine</option><option value="square">Square</option><option value="tri">Triangle</option><option value="sweep">Sweep, 20 Hz to 20 kHz</option><option value="pluck">Plucked strings</option><option value="chord">Major chord</option><option value="noise">Noise</option><option value="file">Audio file…</option></select></label>
    <div class="two"><label><span>Frequency</span><input data-k="f" type="number" min="1" max="40000" step="1"><i>Hz</i></label><label><span>Level</span><input data-k="level" type="number" min="0.001" max="500" step="0.01"><i>V peak</i></label></div>
    <p class="file" hidden><button class="tb" data-file>${icon('file')}Choose an audio file</button> <span></span></p><div class="jacks"></div></section>
  <section><h4>Probes</h4><div class="probe" data-ch="ch1"></div><div class="probe" data-ch="ch2"></div></section>
  <section><h4>Scope</h4><canvas width="640" height="340" aria-label="Scope screen"></canvas><div class="row"><button class="tb" data-scope>${icon('play')}Run the scope</button><label class="chk"><input type="checkbox" data-k="ac"> AC coupled</label></div><table class="read"></table></section>
  <section><h4>Listen</h4><label><span>Hear</span><select data-k="out"></select></label><div class="two"><label><span>Length</span><input data-k="dur" type="number" min="0.2" max="12" step="0.1"><i>s</i></label><label><span>Quality</span><select data-k="fast"><option value="0">Fine (96 kHz inside)</option><option value="1">Quick (48 kHz)</option></select></label></div>
    <label class="chk"><input type="checkbox" data-k="auto"> Bring the level up to full scale</label><label class="chk"><input type="checkbox" data-k="loop"> Loop</label>
    <div class="row"><button class="tb pri" data-listen>${icon('play')}Render and play</button><button class="tb" data-stop>Stop</button><button class="tb" data-wav>Save WAV</button></div><progress max="1" value="0" hidden></progress><p class="note out"></p></section>
  <section><h4>Analyzer</h4><p class="note">Measured at the output you hear, against the signal input.</p><div class="row"><button class="tb" data-resp>Frequency response</button><button class="tb" data-thd>Distortion</button><button class="tb" data-anstop hidden>Stop</button></div><progress class="anp" max="1" value="0" hidden></progress><canvas class="an" width="640" height="320" hidden aria-label="Analyzer graph"></canvas><table class="read an"></table></section>
  <section><h4>Play live</h4><p class="note">Plays your audio interface or microphone input through the circuit in real time. Small circuits keep up; the load meter shows when one is too big to run live.</p><label><span>Input</span><select data-livein><option value="">Default input</option></select></label><div class="two"><label><span>Full-scale input is</span><input data-k="inPeak" type="number" min="0.001" max="200" step="0.01"><i>V peak</i></label><label><span>Output trim</span><input data-k="outDb" type="number" min="-60" max="40" step="1"><i>dB</i></label></div>
    <div class="row"><button class="tb pri" data-live>${icon('play')}Play live</button><button class="tb" data-livestop>Stop</button></div><p class="note live"></p><meter class="load" min="0" max="1" low="0.6" high="0.85" optimum="0.2" value="0" hidden></meter></section></div>`;
  host.append(el);
  const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const setUi = () => {
    for (const i of el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]')) {
      const k = i.dataset.k as keyof typeof benchState;
      if (i instanceof HTMLInputElement && i.type === 'checkbox') i.checked = !!benchState[k];
      else if (k === 'fast') i.value = benchState.fast ? '1' : '0';
      else if (k !== 'out') i.value = String(benchState[k]);
    }
    $('.file').hidden = benchState.wave !== 'file';
    $('.file span').textContent = benchState.fileName || 'None chosen yet.';
    el.querySelectorAll<HTMLInputElement>('[data-k="f"],[data-k="level"]').forEach(
      input =>
        (input.disabled =
          benchState.wave === 'part' ||
          (input.dataset.k === 'f' &&
            (benchState.wave === 'file' || benchState.wave === 'noise' || benchState.wave === 'sweep'))),
    );
  };
  const desc = (circuit: Circuit, end: End | null | undefined) => {
    if (!end) return '';
    const part = circuit.parts.find(part => part.id === end.part);
    if (!part || !(end.pin in (KIND[part.kind]?.pins ?? {}))) return '';
    return `${part.ref}${part.unit ?? ''} ${pinName(part, end.pin)}, net ${netNames(circuit).of(end) || '?'}`;
  };
  const refresh = () => {
    const circuit = h.c(),
      b = circuit.bench ?? {};
    for (const ch of ['ch1', 'ch2'] as Ch[]) {
      const end = b[ch],
        box = el.querySelector<HTMLElement>(`.probe[data-ch="${ch}"]`)!,
        d = desc(circuit, end),
        v = end && d ? h.dc(end) : null;
      box.innerHTML = `<i style="background:${COL[ch]}"></i><b>${ch === 'ch1' ? 'Channel 1' : 'Channel 2'}</b><span>${d ? esc(d) : 'Not clipped on'}${v !== null && v !== undefined ? ` <em>${fmtV(v)} DC</em>` : ''}</span><button class="tb" data-clip="${ch}">${d ? 'Move' : 'Clip on'}</button>${d ? `<button class="ib" data-unclip="${ch}" aria-label="Unclip ${ch === 'ch1' ? 'channel 1' : 'channel 2'}">${icon('x')}</button>` : ''}`;
    }
    const jacks = circuit.parts.filter(part => part.kind === 'jack');
    $('.jacks').innerHTML = jacks.length
      ? `<p class="note">Jacks</p>${jacks.map(part => `<label><span>${esc(part.ref)} ${esc(part.value)}</span><select data-jack="${part.id}">${(['off', 'in', 'out'] as const).map(r => `<option value="${r}"${(b.jacks?.[part.id] ?? 'off') === r ? ' selected' : ''}>${r === 'off' ? 'Not used' : r === 'in' ? 'Input from the generator' : 'Output, into 100k'}</option>`).join('')}</select></label>`).join('')}`
      : '';
    const outs = outputs(circuit),
      sel = $<HTMLSelectElement>('[data-k="out"]');
    sel.innerHTML = outs.map(o => `<option value="${o.key}">${esc(o.name)}</option>`).join('');
    if (!outs.some(o => o.key === benchState.out)) benchState.out = 'auto';
    sel.value = benchState.out;
    setUi();
    paint();
  };
  const paint = () => {
    const canvas = $<HTMLCanvasElement>('canvas'),
      g = canvas.getContext('2d')!,
      W = canvas.width,
      H = canvas.height,
      dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light';
    g.fillStyle = '#0d1a14';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1f3a2c';
    g.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      g.beginPath();
      g.moveTo((i * W) / 10, 0);
      g.lineTo((i * W) / 10, H);
      g.stroke();
    }
    for (let i = 1; i < 8; i++) {
      g.beginPath();
      g.moveTo(0, (i * H) / 8);
      g.lineTo(W, (i * H) / 8);
      g.stroke();
    }
    g.strokeStyle = '#2f5a44';
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(W, H / 2);
    g.stroke();
    void dark;
    const read = $('.read');
    if (!scope) {
      g.fillStyle = '#7fbf9a';
      g.font = '15px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('Clip a probe on, then run the scope.', W / 2, H / 2 - 12);
      read.innerHTML = '';
      return;
    }
    const rows: string[] = [],
      circuit = h.c();
    scope.ch.forEach((d, j) => {
      const ch = (['ch1', 'ch2'] as Ch[])[j];
      if (!circuit.bench?.[ch] || !d.length) return;
      const m = d.reduce((a, b) => a + b, 0) / d.length;
      let pp = 0,
        lo = 1e9,
        hi = -1e9,
        ss = 0;
      for (const v of d) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
        ss += (v - m) ** 2;
      }
      pp = hi - lo;
      const rms = Math.sqrt(ss / d.length);
      const vd = div(Math.max(benchState.ac ? pp : Math.max(Math.abs(hi), Math.abs(lo)) * 2, 1e-4) / 7),
        off = benchState.ac ? m : 0;
      g.strokeStyle = COL[ch];
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < d.length; i++) {
        const x = (i / (d.length - 1)) * W,
          y = H / 2 - ((d[i] - off) / vd) * (H / 8);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      let z = 0,
        first = -1,
        lastZ = -1;
      for (let i = 1; i < d.length; i++)
        if (d[i - 1] - m < 0 && d[i] - m >= 0) {
          z++;
          if (first < 0) first = i;
          lastZ = i;
        }
      const f = z > 1 ? (z - 1) / ((lastZ - first) / scope!.fs) : 0;
      rows.push(
        `<tr><th style="color:${COL[ch]}">${j ? 'Channel 2' : 'Channel 1'}</th><td>${fmtV(m)} DC</td><td>${fmtV(rms)} rms</td><td>${fmtV(pp)} pp</td><td>${f ? (f >= 1000 ? (f / 1000).toFixed(2) + ' kHz' : f.toFixed(f < 100 ? 1 : 0) + ' Hz') : '—'}</td><td>${fmtV(vd).replace(' V', '')} V/div</td></tr>`,
      );
    });
    if (scope.ch.length === 2 && circuit.bench?.ch1 && circuit.bench?.ch2) {
      const r = (d: Float32Array) => {
          const m = d.reduce((a, b) => a + b, 0) / d.length;
          return Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length);
        },
        a = r(scope.ch[0]),
        b = r(scope.ch[1]);
      if (a > 1e-6 && b > 1e-9)
        rows.push(
          `<tr><th>Gain</th><td colspan="5">Channel 2 is ${(b / a).toFixed(b / a >= 10 ? 1 : 3)}× channel 1, ${(20 * Math.log10(b / a)).toFixed(1)} dB</td></tr>`,
        );
    }
    const ms = scope.ch[0]?.length ? ((scope.ch[0].length / scope.fs) * 1000) / 10 : 0;
    g.fillStyle = '#7fbf9a';
    g.font = '13px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(
      `${ms >= 1 ? ms.toFixed(ms < 10 ? 2 : 1) + ' ms' : (ms * 1000).toFixed(0) + ' µs'}/div${benchState.ac ? ', AC' : ', DC'}`,
      8,
      H - 8,
    );
    read.innerHTML = rows.join('');
  };
  const genSpec = (): GenSpec => ({
    wave: benchState.wave,
    f: benchState.f,
    level: benchState.level,
    file: benchState.wave === 'file' ? (benchState.file ?? undefined) : undefined,
    fileRate: 48000,
  });
  const runScope = async () => {
    const circuit = h.c(),
      pr = [circuit.bench?.ch1 ?? null, circuit.bench?.ch2 ?? null];
    if (!pr[0] && !pr[1]) {
      toast('Clip a probe onto a pin first.');
      return;
    }
    const f =
      benchState.wave === 'part'
        ? circuit.parts.find(part => part.kind === 'sig')
          ? sigOf(circuit.parts.find(part => part.kind === 'sig')!.value).f
          : 1000
        : benchState.wave === 'sweep' || benchState.wave === 'noise' || benchState.wave === 'file'
          ? 1000
          : benchState.f;
    const dur = Math.min(0.25, Math.max(0.004, 4 / f));
    busy = true;
    $<HTMLButtonElement>('[data-scope]').disabled = true;
    try {
      stats.scope++;
      scope = await simRun(circuit, { fs: 192000, os: 1, dur, gen: genSpec(), probes: pr, out: null, pre: 0.15 });
      for (const w of scope.warn) toast(w);
      paint();
    } catch (e) {
      if ((e as Error).message !== 'stopped') toast(`The scope run failed: ${(e as Error).message}`, 'bad');
    } finally {
      busy = false;
      $<HTMLButtonElement>('[data-scope]').disabled = false;
    }
  };
  const listen = async () => {
    const circuit = h.c(),
      o = outputs(circuit).find(x => x.key === benchState.out) ?? outputs(circuit)[0];
    if (!o?.a) {
      toast('There is nothing to listen to yet: add a speaker, an output jack, or clip on a probe.');
      return;
    }
    stop();
    const bar = $<HTMLProgressElement>('progress'),
      note = $('.note.out');
    bar.hidden = false;
    bar.value = 0;
    note.textContent = 'Working it out…';
    $<HTMLButtonElement>('[data-listen]').disabled = true;
    try {
      const r = await simRun(
        circuit,
        {
          fs: 48000,
          os: benchState.fast ? 1 : 2,
          dur: benchState.dur,
          gen: genSpec(),
          probes: [],
          out: { a: o.a, b: o.b },
          pre: 0.1,
        },
        f => (bar.value = f),
      );
      last = { r, at: Date.now() };
      stats.listen++;
      const k = r.out ? shape(r.out) : 1;
      note.textContent = `${o.name}: ${r.out ? `${fmtV(peak(r.out))} peak` : ''}, worked out in ${(r.ms / 1000).toFixed(1)} s${r.warn.length ? '. ' + r.warn.join(' ') : ''}.`;
      void k;
      play();
    } catch (e) {
      if ((e as Error).message !== 'stopped') {
        note.textContent = '';
        toast(`Couldn't simulate that: ${(e as Error).message}`, 'bad');
      } else note.textContent = 'Stopped.';
    } finally {
      bar.hidden = true;
      $<HTMLButtonElement>('[data-listen]').disabled = false;
    }
  };
  const play = () => {
    if (!last?.r.out) return;
    audio ??= new AudioContext();
    const out = processed(last.r.out),
      buf = audio.createBuffer(1, out.length, 48000);
    buf.copyToChannel(out, 0);
    const s = audio.createBufferSource();
    s.buffer = buf;
    s.loop = benchState.loop;
    s.connect(audio.destination);
    s.start();
    playing = s;
    s.onended = () => {
      if (playing === s) playing = null;
    };
  };
  const stop = () => {
    try {
      playing?.stop();
    } catch {
      /* already stopped */
    }
    playing = null;
    stopRun();
  };
  el.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const d = b.dataset;
    if (d.x !== undefined) onClose();
    else if (d.clip) h.probe(d.clip as Ch);
    else if (d.unclip) {
      const circuit = h.c();
      h.set({ ...circuit, bench: { ...circuit.bench, [d.unclip]: null } });
    } else if (d.scope !== undefined) void runScope();
    else if (d.listen !== undefined) void listen();
    else if (d.stop !== undefined) stop();
    else if (d.wav !== undefined) {
      if (!last?.r.out) {
        toast('Render something first.');
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([wav(processed(last.r.out), 48000)], { type: 'audio/wav' }));
      a.download = `${(document.querySelector<HTMLInputElement>('.circ .cname')?.value || 'circuit').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'circuit'}.wav`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('WAV saved. Drag it into Ableton or any audio app.');
    } else if (d.resp !== undefined) void analyse('resp');
    else if (d.thd !== undefined) void analyse('thd');
    else if (d.anstop !== undefined) stopAnalysis();
    else if (d.live !== undefined) void goLive();
    else if (d.livestop !== undefined) {
      void stopLive();
      $('.note.live').textContent = 'Stopped.';
      $<HTMLMeterElement>('meter.load').hidden = true;
    } else if (d.file !== undefined) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*,.wav,.aif,.aiff,.mp3,.m4a,.flac,.ogg';
      input.onchange = () => {
        const f = input.files?.[0];
        if (f) void loadFile(f).then(() => refresh());
      };
      input.click();
    }
  };
  el.onchange = e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.jack) {
      const circuit = h.c();
      h.set({
        ...circuit,
        bench: {
          ...circuit.bench,
          jacks: { ...circuit.bench?.jacks, [t.dataset.jack]: t.value as 'in' | 'out' | 'off' },
        },
      });
      return;
    }
    const k = t.dataset.k as keyof typeof benchState;
    if (!k) return;
    if (t instanceof HTMLInputElement && t.type === 'checkbox') (benchState as any)[k] = t.checked;
    else if (k === 'fast') benchState.fast = t.value === '1';
    else if (k === 'wave' || k === 'out') (benchState as any)[k] = t.value;
    else {
      const v = parseFloat(t.value);
      if (isFinite(v) && (v > 0 || k === 'outDb'))
        (benchState as any)[k] = k === 'dur' ? Math.min(12, Math.max(0.2, v)) : v;
    }
    setUi();
    if (k === 'ac') paint();
    if (k === 'loop' && playing) playing.loop = benchState.loop;
    if ((k === 'inPeak' || k === 'outDb') && liveOn()) setLevels(benchState.inPeak, benchState.outDb);
  };
  const loadFile = async (f: File) => {
    try {
      audio ??= new AudioContext();
      const dec = await audio.decodeAudioData(await f.arrayBuffer()),
        len = Math.min(dec.duration, 12),
        off = new OfflineAudioContext(1, Math.ceil(len * 48000), 48000),
        src = off.createBufferSource();
      src.buffer = dec;
      src.connect(off.destination);
      src.start();
      const r = (await off.startRendering()).getChannelData(0).slice();
      const pk = peak(r) || 1;
      for (let i = 0; i < r.length; i++) r[i] /= pk;
      benchState.file = r;
      benchState.fileName = `${f.name}, ${len.toFixed(1)} s`;
      benchState.wave = 'file';
      if (benchState.dur > len) benchState.dur = Math.max(0.2, +len.toFixed(1));
    } catch {
      toast("That audio file couldn't be read here.", 'bad');
    }
  };
  const outNow = () => {
    const circuit = h.c();
    return outputs(circuit).find(x => x.key === benchState.out) ?? outputs(circuit)[0];
  };
  const srcLevel = () => {
    const circuit = h.c(),
      part = circuit.parts.find(part => part.kind === 'sig');
    return benchState.wave === 'part'
      ? part
        ? sigOf(part.value)
        : { a: 0.1, f: 1000 }
      : {
          a: benchState.level,
          f:
            benchState.wave === 'sine' || benchState.wave === 'square' || benchState.wave === 'tri'
              ? benchState.f
              : 1000,
        };
  };
  let an: { kind: 'resp'; r: Resp } | { kind: 'thd'; r: Harm; base: number; ohm: number } | null = null;
  const analyse = async (kind: 'resp' | 'thd') => {
    const o = outNow();
    if (!o?.a) {
      toast('There is no output to measure: add a speaker, an output jack, or clip on a probe.');
      return;
    }
    const circuit = h.c();
    if (
      !circuit.parts.some(part => part.kind === 'sig') &&
      !circuit.parts.some(part => part.kind === 'jack' && circuit.bench?.jacks?.[part.id] === 'in')
    ) {
      toast('Add a signal source, or set a jack as the input, to measure against.');
      return;
    }
    const bar = $<HTMLProgressElement>('progress.anp');
    bar.hidden = false;
    bar.value = 0;
    $('[data-anstop]').hidden = false;
    el.querySelectorAll<HTMLButtonElement>('[data-resp],[data-thd]').forEach(button => (button.disabled = true));
    const { a, f } = srcLevel(),
      sp = circuit.parts.find(part => part.id === o.a?.part && part.kind === 'spk'),
      ohm = sp ? parseFloat(sp.value) || 8 : 0;
    try {
      if (kind === 'resp') {
        const fr: number[] = [];
        for (let i = 0; i <= 30; i++) fr.push(10 * Math.pow(4000, i / 30));
        an = {
          kind,
          r: await simResponse(
            circuit,
            { f: fr, level: Math.max(1e-3, a * 0.1), out: { a: o.a, b: o.b } },
            x => (bar.value = x),
          ),
        };
      } else {
        const mult = [0.1, 0.2, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4],
          base = a;
        an = {
          kind,
          base,
          ohm,
          r: await simHarmonics(
            circuit,
            { f, levels: mult.map(m => m * base), out: { a: o.a, b: o.b } },
            x => (bar.value = x),
          ),
        };
      }
      stats[kind]++;
      drawAn();
    } catch (e) {
      if ((e as Error).message !== 'stopped') toast(`The analysis failed: ${(e as Error).message}`, 'bad');
    } finally {
      bar.hidden = true;
      $('[data-anstop]').hidden = true;
      el.querySelectorAll<HTMLButtonElement>('[data-resp],[data-thd]').forEach(button => (button.disabled = false));
    }
  };
  const drawAn = () => {
    const canvas = $<HTMLCanvasElement>('canvas.an'),
      g = canvas.getContext('2d')!,
      W = canvas.width,
      H = canvas.height,
      tb = $('table.an');
    canvas.hidden = !an;
    if (!an) return;
    g.fillStyle = '#0d1a14';
    g.fillRect(0, 0, W, H);
    g.font = '13px system-ui, sans-serif';
    g.lineWidth = 1;
    const L = 52,
      Rr = W - 50,
      T = 16,
      B = H - 34,
      grid = (x: number, y: number, x2: number, y2: number) => {
        g.strokeStyle = '#1f3a2c';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x2, y2);
        g.stroke();
      },
      txt = (s: string, x: number, y: number, al: CanvasTextAlign = 'center', col = '#7fbf9a') => {
        g.fillStyle = col;
        g.textAlign = al;
        g.fillText(s, x, y);
      };
    if (an.kind === 'resp') {
      const p = an.r.pts.filter(q => q.gain > 0);
      if (!p.length) {
        txt(an.r.warn[0] ?? 'No output.', W / 2, H / 2);
        tb.innerHTML = '';
        return;
      }
      const db = p.map(q => 20 * Math.log10(q.gain)),
        top = Math.ceil((Math.max(...db) + 3) / 6) * 6,
        bot = top - 48,
        X = (f: number) => L + ((Math.log10(f) - 1) / (Math.log10(40000) - 1)) * (Rr - L),
        Y = (d: number) => T + ((top - d) / (top - bot)) * (B - T),
        Yp = (ph: number) => T + ((180 - ph) / 360) * (B - T);
      for (const f of [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
        grid(X(f), T, X(f), B);
        txt(f >= 1000 ? f / 1000 + 'k' : String(f), X(f), H - 14);
      }
      for (let d = bot; d <= top; d += 6) {
        grid(L, Y(d), Rr, Y(d));
        txt(`${d}`, L - 6, Y(d) + 4, 'right');
      }
      txt('dB', L - 6, T - 2, 'right');
      txt('Hz', Rr + 22, H - 14);
      for (const ph of [-180, -90, 0, 90, 180]) txt(`${ph}°`, Rr + 6, Yp(ph) + 4, 'left', '#4f9fbf');
      g.strokeStyle = '#1aa3c9';
      g.setLineDash([5, 4]);
      g.lineWidth = 1.5;
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(X(q.f), Yp(q.phase)) : g.moveTo(X(q.f), Yp(q.phase))));
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = '#e8b400';
      g.lineWidth = 2.5;
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(X(q.f), Y(db[i])) : g.moveTo(X(q.f), Y(db[i]))));
      g.stroke();
      const mx = Math.max(...db),
        im = db.indexOf(mx),
        corner = (dir: number) => {
          for (let i = im; i >= 0 && i < p.length; i += dir)
            if (db[i] < mx - 3) {
              const j = i - dir,
                t = (mx - 3 - db[j]) / (db[i] - db[j]);
              return Math.pow(10, Math.log10(p[j].f) + t * (Math.log10(p[i].f) - Math.log10(p[j].f)));
            }
          return 0;
        },
        lo = corner(-1),
        hi = corner(1),
        fmt = (f: number) =>
          f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + ' kHz' : f.toFixed(f < 100 ? 1 : 0) + ' Hz';
      tb.innerHTML = `<tr><th>Gain</th><td>${Math.pow(10, mx / 20).toFixed(mx > 20 ? 1 : 3)}×, ${mx.toFixed(1)} dB</td></tr><tr><th>−3 dB points</th><td>${lo ? fmt(lo) : 'below 10 Hz'} to ${hi ? fmt(hi) : 'above 40 kHz'}</td></tr><tr><th>Phase at 1 kHz</th><td>${p.reduce((a, q) => (Math.abs(q.f - 1000) < Math.abs(a.f - 1000) ? q : a)).phase.toFixed(0)}°</td></tr>`;
    } else {
      const A = an,
        r = A.r.runs;
      if (!r.length) {
        txt(A.r.warn[0] ?? 'No output.', W / 2, H / 2);
        tb.innerHTML = '';
        return;
      }
      const pw = (v: number) => (A.ohm ? (v * v) / 2 / A.ohm : 0),
        mid = W / 2 - 10,
        ref = r.reduce((a, q) => (Math.abs(q.level - A.base) < Math.abs(a.level - A.base) ? q : a));
      txt(`Harmonics at ${an.base.toPrecision(3)} V in`, (L + mid) / 2, T, 'center');
      const bw = (mid - L) / 11;
      for (let k = 0; k < 10; k++) {
        const d = k ? 20 * Math.log10(Math.max(1e-9, ref.H[k] / ref.H[0])) : 0,
          hgt = Math.max(0, (d + 100) / 100) * (B - T - 14);
        g.fillStyle = k ? '#e8b400' : '#7fbf9a';
        g.fillRect(L + bw * (k + 0.5), B - hgt, bw * 0.7, hgt);
        txt(String(k + 1), L + bw * (k + 0.85), B + 14);
        if (k) txt(d.toFixed(0), L + bw * (k + 0.85), B - hgt - 4, 'center', '#e8b400');
      }
      txt('dBc', L - 6, T + 10, 'right');
      const X0 = mid + 40,
        X1 = Rr,
        cy = ref.cyc,
        mxv = Math.max(...Array.from(cy).map(v => Math.abs(v - ref.dc))) || 1;
      txt('One cycle', (X0 + X1) / 2, T);
      grid(X0, (T + B) / 2, X1, (T + B) / 2);
      g.strokeStyle = '#e8b400';
      g.lineWidth = 2;
      g.beginPath();
      cy.forEach((v, i) => {
        const x = X0 + (i / (cy.length - 1)) * (X1 - X0),
          y = (T + B) / 2 - (((v - ref.dc) / mxv) * (B - T - 20)) / 2;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
      const clean = r.filter(q => q.thd < 0.01).pop(),
        five = r.filter(q => q.thd < 0.05).pop();
      tb.innerHTML = `<tr><th>In</th><th>Out</th>${A.ohm ? '<th>Power</th>' : ''}<th>THD</th><th>2nd</th><th>3rd</th></tr>${r.map(q => `<tr${q === ref ? ' class="on"' : ''}><td>${fmtV(q.inAmp)}</td><td>${fmtV(q.H[0])}</td>${A.ohm ? `<td>${pw(q.H[0]).toFixed(pw(q.H[0]) < 1 ? 2 : 1)} W</td>` : ''}<td>${(q.thd * 100).toFixed(q.thd < 0.01 ? 2 : 1)}%</td><td>${((q.H[1] / q.H[0]) * 100).toFixed(2)}%</td><td>${((q.H[2] / q.H[0]) * 100).toFixed(2)}%</td></tr>`).join('')}${A.ohm && clean ? `<tr><th colspan="6">Clean (under 1%) to ${pw(clean.H[0]).toFixed(1)} W${five ? `, 5% at ${pw(five.H[0]).toFixed(1)} W` : ''}</th></tr>` : ''}`;
    }
  };
  const goLive = async () => {
    const o = outNow();
    if (!o?.a) {
      toast('There is no output to hear: add a speaker or an output jack.');
      return;
    }
    const note = $('.note.live'),
      meter = $<HTMLMeterElement>('meter.load');
    note.textContent = 'Starting…';
    try {
      await startLive(
        h.c(),
        {
          out: { a: o.a, b: o.b },
          device: $<HTMLSelectElement>('[data-livein]').value || undefined,
          inPeak: benchState.inPeak,
          outDb: benchState.outDb,
        },
        {
          load: x => {
            meter.hidden = false;
            meter.value = Math.min(1, x);
            note.textContent =
              x > 0.95
                ? `Too big to run live (${Math.round(x * 100)}% load): you'll hear dropouts. Render it with Listen instead.`
                : `Live through ${o.name}. Audio thread load ${Math.round(x * 100)}%.`;
          },
          ready: w => {
            note.textContent = `Live through ${o.name}.${w.length ? ' ' + w.join(' ') : ''}`;
          },
          err: m => {
            note.textContent = '';
            toast(`Live play failed: ${m}`, 'bad');
            void stopLive();
          },
        },
      );
      const sel = $<HTMLSelectElement>('[data-livein]'),
        had = sel.value,
        l = await audioInputs();
      sel.innerHTML =
        '<option value="">Default input</option>' +
        l.map(d => `<option value="${d.deviceId}">${esc(d.label || 'Audio input')}</option>`).join('');
      sel.value = had;
    } catch (e) {
      note.textContent = '';
      toast(
        /denied|NotAllowed/i.test(String(e))
          ? 'Live play needs permission to use an audio input. Allow it and try again.'
          : `Live play couldn't start: ${(e as Error).message}`,
        'bad',
      );
      void stopLive();
    }
  };
  refresh();
  return { el, refresh, paint, busy: () => busy, analyse };
}
const div = (v: number) => {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 5, 10]) if (m * e >= v) return m * e;
  return 10 * e;
};
const peak = (d: Float32Array) => {
  let p = 0;
  for (const v of d) p = Math.max(p, Math.abs(v));
  return p;
};
function shape(d: Float32Array) {
  return peak(d);
}
/** DC blocked (as a coupling capacitor into an amp input would), then either brought up to −1 dBFS or left at 1 V = full scale. */
function processed(d: Float32Array) {
  const o = new Float32Array(d.length),
    a = Math.exp((-2 * Math.PI * 8) / 48000);
  let x1 = d[0] ?? 0,
    y1 = 0;
  for (let i = 0; i < d.length; i++) {
    const y = a * (y1 + d[i] - x1);
    x1 = d[i];
    y1 = y;
    o[i] = y;
  }
  const fade = Math.min(480, o.length >> 2);
  for (let i = 0; i < fade; i++) {
    o[i] *= i / fade;
    o[o.length - 1 - i] *= i / fade;
  }
  const p = peak(o),
    k = benchState.auto ? (p > 1e-9 ? 0.89 / p : 1) : 1;
  for (let i = 0; i < o.length; i++) o[i] = Math.max(-1, Math.min(1, o[i] * k));
  return o;
}
function wav(d: Float32Array, fs: number) {
  const b = new DataView(new ArrayBuffer(44 + d.length * 2)),
    s = (o: number, t: string) => {
      for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
    };
  s(0, 'RIFF');
  b.setUint32(4, 36 + d.length * 2, true);
  s(8, 'WAVE');
  s(12, 'fmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, fs, true);
  b.setUint32(28, fs * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  s(36, 'data');
  b.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, d[i])) * 32767), true);
  return b.buffer;
}
/** What can be listened to: speakers, output jacks, the probes. */
export function outputs(circuit: Circuit): { key: string; name: string; a?: End; b?: End | null }[] {
  const o: { key: string; name: string; a?: End; b?: End | null }[] = [];
  for (const part of circuit.parts)
    if (part.kind === 'spk')
      o.push({
        key: part.id,
        name: `Speaker ${part.ref}`,
        a: { part: part.id, pin: '+' },
        b: { part: part.id, pin: '−' },
      });
    else if (
      part.kind === 'jack' &&
      (circuit.bench?.jacks?.[part.id] === 'out' || (!circuit.bench?.jacks?.[part.id] && /phone/i.test(part.value)))
    )
      o.push({
        key: part.id,
        name: `Jack ${part.ref}`,
        a: { part: part.id, pin: 'tip' },
        b: { part: part.id, pin: 'sleeve' },
      });
  if (circuit.bench?.ch1) o.push({ key: 'ch1', name: 'Channel 1 probe', a: circuit.bench.ch1 });
  if (circuit.bench?.ch2) o.push({ key: 'ch2', name: 'Channel 2 probe', a: circuit.bench.ch2 });
  return [
    { key: 'auto', name: o[0] ? `${o[0].name} (picked for you)` : 'Nothing to hear yet', a: o[0]?.a, b: o[0]?.b },
    ...o,
  ];
}
/** Renders a circuit (a broken copy from the troubleshooter, say) at the workbench settings and plays it. */
export async function hear(circuit: Circuit) {
  const o = outputs(circuit)[0];
  if (!o?.a) {
    toast('There is nothing to listen to: add a speaker or an output jack, or clip on a probe.');
    return;
  }
  try {
    playing?.stop();
  } catch {
    /* already stopped */
  }
  toast('Working it out…');
  try {
    const r = await simRun(circuit, {
      fs: 48000,
      os: 1,
      dur: Math.min(benchState.dur, 3),
      gen: {
        wave: benchState.wave,
        f: benchState.f,
        level: benchState.level,
        file: benchState.wave === 'file' ? (benchState.file ?? undefined) : undefined,
        fileRate: 48000,
      },
      probes: [],
      out: { a: o.a, b: o.b },
      pre: 0.1,
    });
    if (!r.out) return;
    audio ??= new AudioContext();
    const out = processed(r.out),
      buf = audio.createBuffer(1, out.length, 48000);
    buf.copyToChannel(out, 0);
    const s = audio.createBufferSource();
    s.buffer = buf;
    s.connect(audio.destination);
    s.start();
    playing = s;
  } catch (e) {
    if ((e as Error).message !== 'stopped') toast(`Couldn't simulate that: ${(e as Error).message}`, 'bad');
  }
}
