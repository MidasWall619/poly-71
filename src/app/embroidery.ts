// The Embroidery window: picked sketches become stitches (fill, satin or a running line per area or line), shown as
// thread in the hoop, saved for any machine, or sent straight to a Game Boy embroidery machine over a USB bridge.
import { docStore } from './store';
import { dialog } from './ui/topbar';
import { toast } from './tools';
import { icon } from './icons';
import * as platform from './platform';
import { regionsOf } from '../shared/sketch2d';
import { isLines, pathOf, samplePath } from '../shared/paths';
import type { Node } from '../shared/types';
import { digitize, DEFAULTS, suggestKind, type EmbObject, type StitchKind } from '../shared/embroidery/digitize';
import { lettering, STROKE_FONTS, type LetterFont, type LetterOptions } from '../shared/embroidery/lettering';
import { pictureToStitches, type Picture } from '../shared/embroidery/picture';
import opentype, { type Font } from 'opentype.js';
import roundUrl from '@fontsource/fredoka/files/fredoka-latin-700-normal.woff?url';
import boldUrl from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url';
import { FORMATS } from '../shared/embroidery/formats';
import { designSVG } from '../shared/embroidery/preview';
import { bounds, colorChanges, stitchCount, type Design } from '../shared/embroidery/design';
import firmware from '../../firmware/gb-embroidery-bridge/gb-embroidery-bridge.ino?raw';
import { AREA, gbCalibration, gbProblem, gbSessions, STATUS, type GBSession } from '../shared/embroidery/gameboy';

type V2 = [number, number];
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const num = (s: string) => parseFloat((s || '').replace(',', '.'));
const rgbOf = (hex: string) => parseInt(hex.replace('#', '').slice(0, 6), 16) || 0;
const hexOf = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0');
const KEEP = 'kk.gbstep';

export const HOOPS: [string, number, number][] = [
  ['100 × 100 mm (4 × 4 in)', 100, 100],
  ['130 × 180 mm (5 × 7 in)', 130, 180],
  ['150 × 240 mm (6 × 10 in)', 150, 240],
  ['200 × 200 mm (8 × 8 in)', 200, 200],
  ['200 × 300 mm (8 × 12 in)', 200, 300],
  ['50 × 50 mm', 50, 50],
];

/** One entry in the list: a group of shapes sewn alike (a sketch's area, some words, one colour of a picture). */
export interface Item {
  label: string;
  kind: StitchKind;
  /** The stitch types it can be. */
  kinds: StitchKind[];
  thread: { rgb: number; name: string };
  objs: EmbObject[];
  /** What was changed in the list, for every piece: stitch settings, and a move (mm). */
  set: Partial<EmbObject> & { dx?: number; dy?: number };
}
const KIND_NAME: Record<StitchKind, string> = { fill: 'Fill', satin: 'Satin', run: 'Running line' };

/** Each closed area of a picked sketch, and each lines sketch, as something to stitch. */
export function itemsFrom(nodes: Node[]): Item[] {
  const out: Item[] = [];
  for (const n of nodes) {
    if (n.type !== 'sketch') continue;
    const dx = n.pos[0],
      dy = n.pos[1],
      move = (p: V2): V2 => [p[0] + dx, p[1] + dy],
      thread = { rgb: rgbOf(n.color || '#000000'), name: n.name || 'Thread' };
    if (isLines(n)) {
      const path = pathOf(n.params.entities || []);
      if (!path) continue;
      out.push({
        label: `${n.name || 'Lines'}: line`,
        kind: 'run',
        kinds: ['run', 'satin'],
        thread,
        objs: [{ kind: 'run', thread, outer: samplePath(path, 0.5).pts.map(move), closed: path.closed }],
        set: {},
      });
      continue;
    }
    const { regions } = regionsOf(n.params.entities || [], n.params.toggles || []);
    regions
      .filter(r => r.on !== false)
      .forEach((r, i) => {
        const outer = r.loop.poly.map(move),
          kind = suggestKind(outer);
        out.push({
          label: `${n.name || 'Sketch'}: area ${i + 1}`,
          kind,
          kinds: ['fill', 'satin', 'run'],
          thread,
          objs: [{ kind, thread, outer, holes: r.holes.map(h => h.poly.map(move)), closed: true }],
          set: {},
        });
      });
  }
  return out;
}

/** The pieces of every item as the digitiser takes them: the item's type, thread, settings and move applied. */
export function objectsOf(items: Item[], scale = 1): EmbObject[] {
  return items.flatMap(it => {
    const { dx = 0, dy = 0, ...set } = it.set,
      mv = (p: V2): V2 => [(p[0] + dx) * scale, (p[1] + dy) * scale];
    return it.objs.map(o => ({
      ...o,
      ...set,
      kind: it.kind,
      thread: it.thread,
      outer: o.outer.map(mv),
      holes: o.holes?.map(h => h.map(mv)),
      // an area (it has holes, even none) sewn as a line or a border goes all the way round
      closed: o.closed ?? !!o.holes,
    }));
  });
}

// ---------- fonts for lettering ----------
let fontsP: Promise<Partial<Record<LetterFont, Font>>> | null = null;
const loadFonts = () =>
  (fontsP ??= Promise.all(
    [fetch(roundUrl), fetch(boldUrl)].map(async r => opentype.parse(await (await r).arrayBuffer())),
  ).then(([Round, Bold]) => ({ Round, Bold })));

/** Opens the Embroidery window: the picked sketches, and lettering and pictures added in it. */
export function embroideryFor() {
  const items: Item[] = itemsFrom(docStore.picked);
  let hoop = 0,
    scale = 100,
    design: Design | null = null;
  const d = dialog(
    'Embroidery',
    `<div class="emb"><div class="eside"><h3>What's stitched</h3><div class="elist"></div>` +
      `<div class="erow add"><button class="tb" data-k="addtext">Add lettering</button><button class="tb" data-k="addpic">Add a picture</button><input type="file" accept="image/*" hidden></div>` +
      `<div class="eform" hidden></div>` +
      `<h3>Size and hoop</h3><div class="erow"><label>Size <input type="text" inputmode="decimal" data-k="scale" value="100"> %</label><label>Hoop <select data-k="hoop">${HOOPS.map((h, i) => `<option value="${i}">${h[0]}</option>`).join('')}</select></label></div>` +
      `<p class="note stats"></p><p class="bad" hidden></p>` +
      `<h3>Save for a machine</h3><div class="erow"><select data-k="fmt">${FORMATS.map((f, i) => `<option value="${i}">${f.name} (.${f.ext}): ${esc(f.for)}</option>`).join('')}</select><button class="tb hot" data-k="save">${icon('drop')}Save</button></div>` +
      `<p class="note">Most machines read a USB stick or memory card: save the file onto it, in the folder your machine's manual names.</p>` +
      `<h3>Game Boy embroidery machine</h3><p class="note">For the Jaguar JN-2000 with the EM-2000 arm (and the JN-100 or Singer IZEK 1500), through a USB bridge in place of the Game Boy.</p><div class="erow"><button class="tb" data-k="gb">Connect and send</button></div>` +
      `</div><div class="eview"></div></div>`,
  );
  d.classList.add('embroidery');
  const list = d.querySelector<HTMLElement>('.elist')!,
    view = d.querySelector<HTMLElement>('.eview')!,
    stats = d.querySelector<HTMLElement>('.stats')!,
    bad = d.querySelector<HTMLElement>('.bad')!,
    form = d.querySelector<HTMLElement>('.eform')!;
  const val = (it: Item, k: keyof EmbObject, def: number) =>
    (it.set[k] as number | undefined) ?? (it.objs[0]?.[k] as number | undefined) ?? def;
  const row = (it: Item, i: number) =>
    `<div class="eit" data-i="${i}"><div class="eh"><input type="color" data-f="color" value="${hexOf(it.thread.rgb)}" aria-label="Thread colour"><b>${esc(it.label)}</b><span class="mv"><button class="ib" data-f="up" aria-label="Sew earlier" ${i ? '' : 'disabled'}>↑</button><button class="ib" data-f="down" aria-label="Sew later" ${i < items.length - 1 ? '' : 'disabled'}>↓</button><button class="ib" data-f="del" aria-label="Leave out">${icon('x')}</button></span></div>` +
    `<div class="ef"><select data-f="kind">${it.kinds.map(k => `<option value="${k}" ${k === it.kind ? 'selected' : ''}>${KIND_NAME[k]}</option>`).join('')}</select>` +
    (it.kind === 'fill'
      ? `<label>Angle <input type="text" inputmode="decimal" data-f="angle" value="${val(it, 'angle', DEFAULTS.fill.angle).toFixed(0)}">°</label><label>Rows <input type="text" inputmode="decimal" data-f="spacing" value="${val(it, 'spacing', DEFAULTS.fill.spacing)}"> mm</label>`
      : it.kind === 'satin'
        ? `<label>Width <input type="text" inputmode="decimal" data-f="width" value="${val(it, 'width', DEFAULTS.satin.width)}"> mm</label>`
        : `<label>Stitch <input type="text" inputmode="decimal" data-f="length" value="${val(it, 'length', DEFAULTS.run.length)}"> mm</label><label><input type="checkbox" data-f="triple" ${(it.set.triple ?? it.objs[0]?.triple) ? 'checked' : ''}> Triple</label>`) +
    `<label>Move <input type="text" inputmode="decimal" data-f="dx" value="${it.set.dx ?? 0}" aria-label="Move right, mm">, <input type="text" inputmode="decimal" data-f="dy" value="${it.set.dy ?? 0}" aria-label="Move up, mm"> mm</label>` +
    `</div></div>`;
  const draw = () => {
    list.innerHTML = items.length
      ? items.map(row).join('')
      : `<p class="note">Nothing yet. Pick sketches in the design before opening this, or add lettering or a picture.</p>`;
    make();
  };
  const make = () => {
    design = null;
    if (!items.length) {
      view.innerHTML = '';
      stats.textContent = '';
      bad.hidden = true;
      return;
    }
    try {
      design = digitize(objectsOf(items, scale / 100), { name: docStore.doc.name || 'FurForm' });
    } catch (e) {
      bad.hidden = false;
      bad.textContent = (e as Error).message;
      return;
    }
    const [l, t, r, b] = bounds(design),
      w = (r - l) / 10,
      h = (b - t) / 10,
      H = HOOPS[hoop],
      fits = (w <= H[1] && h <= H[2]) || (w <= H[2] && h <= H[1]);
    bad.hidden = fits;
    bad.textContent = fits
      ? ''
      : `The design is ${w.toFixed(0)} × ${h.toFixed(0)} mm: bigger than the ${H[0]} hoop. Make it smaller or pick a bigger hoop.`;
    stats.textContent = `${w.toFixed(1)} × ${h.toFixed(1)} mm, ${stitchCount(design).toLocaleString()} stitches, ${colorChanges(design) + 1} thread${colorChanges(design) ? 's' : ''}.`;
    view.innerHTML = designSVG(design, [H[1], H[2]]);
  };
  list.addEventListener('input', e => {
    const el = e.target as HTMLInputElement,
      host = el.closest<HTMLElement>('[data-i]');
    if (!host) return;
    const it = items[+host.dataset.i!],
      f = el.dataset.f!;
    if (f === 'color') it.thread = { ...it.thread, rgb: rgbOf(el.value) };
    else if (f === 'kind') {
      it.kind = el.value as StitchKind;
      return draw();
    } else if (f === 'triple') it.set.triple = el.checked;
    else {
      const v = num(el.value);
      if (!Number.isFinite(v)) return;
      if (f === 'dx' || f === 'dy') it.set[f] = v;
      else if (f === 'angle') it.set.angle = v;
      else if (!(v > 0)) return;
      else if (f === 'spacing') it.set.spacing = Math.max(0.2, v);
      else if (f === 'length') it.set.length = Math.max(0.5, Math.min(12, v));
      else if (f === 'width') it.set.width = Math.min(12, v);
    }
    make();
  });
  list.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-f=up],[data-f=down],[data-f=del]');
    if (!b) return;
    const i = +b.closest<HTMLElement>('[data-i]')!.dataset.i!;
    if (b.dataset.f === 'del') items.splice(i, 1);
    else {
      const j = b.dataset.f === 'up' ? i - 1 : i + 1;
      [items[i], items[j]] = [items[j], items[i]];
    }
    draw();
  });
  // ---- lettering ----
  d.querySelector<HTMLElement>('[data-k=addtext]')!.onclick = () => {
    form.hidden = false;
    form.innerHTML =
      `<h4>Lettering</h4><textarea data-l="text" rows="2" placeholder="Your words (Enter for a new line)"></textarea>` +
      `<div class="erow"><label>Font <select data-l="font"><option value="Sans">Sans (satin)</option><option value="Script">Script (satin)</option><option value="Round">Round (filled)</option><option value="Bold">Bold (filled)</option></select></label>` +
      `<label>Height <input type="text" inputmode="decimal" data-l="height" value="10"> mm</label><input type="color" data-l="color" value="#3b2a4a" aria-label="Thread colour"></div>` +
      `<p class="note">Height is a capital letter's. Satin letters read from 4 mm up; filled ones from 8 mm.</p>` +
      `<div class="erow"><button class="tb hot" data-l="add">Add these words</button><button class="tb" data-l="cancel">Cancel</button></div><p class="bad" hidden></p>`;
    const g = (k: string) => form.querySelector<HTMLInputElement>(`[data-l=${k}]`)!,
      lbad = form.querySelector<HTMLElement>('.bad')!;
    g('cancel').onclick = () => ((form.hidden = true), (form.innerHTML = ''));
    g('add').onclick = async () => {
      const font = g('font').value as LetterFont,
        stroke = STROKE_FONTS.includes(font),
        o: LetterOptions = {
          text: g('text').value,
          font,
          height: num(g('height').value),
          kind: stroke ? 'satin' : 'fill',
        },
        thread = { rgb: rgbOf(g('color').value), name: 'Lettering' };
      try {
        const objs = lettering(o, thread, stroke ? {} : await loadFonts());
        // under what's there already
        const others = objectsOf(items).flatMap(x => x.outer),
          below = others.length ? Math.min(...others.map(p => p[1])) - o.height * 1.2 : 0;
        items.push({
          label: `"${o.text.replace(/\n/g, ' ').slice(0, 24)}" (${font})`,
          kind: o.kind,
          kinds: stroke ? ['satin', 'run'] : ['fill', 'satin', 'run'],
          thread,
          objs,
          set: { dy: Math.round(below) },
        });
        form.hidden = true;
        form.innerHTML = '';
        draw();
      } catch (e) {
        lbad.hidden = false;
        lbad.textContent = (e as Error).message;
      }
    };
    g('text').focus();
  };
  // ---- a picture ----
  const file = d.querySelector<HTMLInputElement>('input[type=file]')!;
  d.querySelector<HTMLElement>('[data-k=addpic]')!.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    let pic: Picture;
    try {
      pic = await readPicture(f);
    } catch (e) {
      bad.hidden = false;
      bad.textContent = (e as Error).message;
      return;
    }
    form.hidden = false;
    form.innerHTML =
      `<h4>Picture: ${esc(f.name)}</h4><div class="erow"><label>Width <input type="text" inputmode="decimal" data-p="width" value="80"> mm</label><label>Thread colours <input type="text" inputmode="numeric" data-p="colors" value="4"></label><label><input type="checkbox" data-p="bg" checked> Leave out the background</label></div>` +
      `<p class="note">Works best on a logo or drawing with flat colours. A photo needs more colours and comes out simplified.</p>` +
      `<div class="erow"><button class="tb hot" data-p="add">Turn it into stitches</button><button class="tb" data-p="cancel">Cancel</button></div><p class="bad" hidden></p>`;
    const g = (k: string) => form.querySelector<HTMLInputElement>(`[data-p=${k}]`)!,
      pbad = form.querySelector<HTMLElement>('.bad')!;
    g('cancel').onclick = () => ((form.hidden = true), (form.innerHTML = ''));
    g('add').onclick = () => {
      try {
        const r = pictureToStitches(pic, {
          width: num(g('width').value),
          colors: num(g('colors').value),
          dropBackground: g('bg').checked,
        });
        // below what's there already (the picture comes centred on 0, 0)
        const others = objectsOf(items).flatMap(x => x.outer),
          mine = r.objects.flatMap(o => o.outer),
          dy = others.length
            ? Math.round(Math.min(...others.map(p => p[1])) - Math.max(...mine.map(p => p[1])) - 5)
            : 0;
        r.threads.forEach((t, k) => {
          const objs = r.objects.filter(o => o.thread === t);
          if (objs.length)
            items.push({
              label: `${f.name}: colour ${k + 1}`,
              kind: 'fill',
              kinds: ['fill', 'satin', 'run'],
              thread: t,
              objs,
              set: dy ? { dy } : {},
            });
        });
        form.hidden = true;
        form.innerHTML = '';
        draw();
      } catch (e) {
        pbad.hidden = false;
        pbad.textContent = (e as Error).message;
      }
    };
  };
  d.querySelector<HTMLInputElement>('[data-k=scale]')!.oninput = e => {
    const v = num((e.target as HTMLInputElement).value);
    if (v >= 10 && v <= 1000) {
      scale = v;
      make();
    }
  };
  d.querySelector<HTMLSelectElement>('[data-k=hoop]')!.onchange = e => {
    hoop = +(e.target as HTMLSelectElement).value;
    make();
  };
  d.querySelector<HTMLElement>('[data-k=save]')!.onclick = async () => {
    if (!design) return;
    const f = FORMATS[+d.querySelector<HTMLSelectElement>('[data-k=fmt]')!.value];
    try {
      const data = f.write(design),
        name = `${(design.name || 'Embroidery').replace(/[^\w\- ]+/g, '')}.${f.ext}`;
      if (
        await platform.saveFile(
          name,
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
        )
      )
        toast(`Saved ${name}.`);
    } catch (e) {
      bad.hidden = false;
      bad.textContent = (e as Error).message;
    }
  };
  d.querySelector<HTMLElement>('[data-k=gb]')!.onclick = () =>
    design ? gameBoyWindow(design) : toast('Add something to stitch first.');
  draw();
  return d;
}

/** An image file as pixels, at most 1600 pixels across. */
async function readPicture(f: Blob): Promise<Picture> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(f);
  } catch {
    throw new Error("That file couldn't be read as a picture. Try a PNG or JPEG.");
  }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)),
    w = Math.max(1, Math.round(bmp.width * k)),
    h = Math.max(1, Math.round(bmp.height * k)),
    c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

// ---------- the Game Boy machine ----------
interface Port {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}
/** The USB bridge, over Web Serial: one request, one answer. */
export class Bridge {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private buf: number[] = [];
  constructor(private port: Port) {}
  static async pick(): Promise<Bridge> {
    const serial = (navigator as any).serial;
    if (!serial)
      throw new Error(
        "This browser can't reach USB serial devices. Use the desktop app, or Chrome or Edge on a computer.",
      );
    const port: Port = await serial.requestPort();
    await port.open({ baudRate: 115200 });
    const b = new Bridge(port);
    // an Arduino restarts when the port opens: give it a moment
    await new Promise(r => setTimeout(r, 1800));
    return b;
  }
  private pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  private async read(n: number, ms: number): Promise<number[]> {
    this.reader ??= this.port.readable!.getReader();
    const end = Date.now() + ms;
    while (this.buf.length < n) {
      const left = end - Date.now();
      if (left <= 0)
        throw new Error('The bridge stopped answering. Check the USB cable and that the bridge has its firmware.');
      // one read stays outstanding across calls, so nothing that arrives late is lost
      this.pending ??= this.reader.read();
      const r = await Promise.race([this.pending, new Promise<null>(res => setTimeout(() => res(null), left))]);
      if (!r) continue;
      this.pending = null;
      if (r.done) throw new Error('The bridge was unplugged.');
      this.buf.push(...r.value);
    }
    return this.buf.splice(0, n);
  }
  private async write(b: number[]) {
    const w = this.port.writable!.getWriter();
    await w.write(new Uint8Array(b));
    w.releaseLock();
  }
  async version(): Promise<string> {
    await this.write([0x56]);
    const s = String.fromCharCode(...(await this.read(7, 3000)));
    if (!s.startsWith('KKGB')) throw new Error("That device isn't the FurForm Game Boy bridge.");
    return s.trim();
  }
  async status(): Promise<number> {
    await this.write([0x53]);
    const r = await this.read(1, 5000);
    if (r[0] === 0x54) {
      await this.read(2, 1000);
      throw new Error("The machine didn't answer. Check it's on and its link cable is in the bridge.");
    }
    return (await this.read(1, 1000))[0];
  }
  /** Sends bytes in pieces of 64, reporting progress; returns the machine's last status. */
  async send(bytes: number[], progress: (f: number) => void): Promise<number> {
    let last = 0;
    for (let i = 0; i < bytes.length; i += 64) {
      const part = bytes.slice(i, i + 64);
      await this.write([0x44, part.length >> 8, part.length & 255, ...part]);
      const r = await this.read(1, 60000);
      if (r[0] === 0x54) {
        const [hi, lo] = await this.read(2, 1000);
        throw new Error(
          `The machine stopped taking stitches at byte ${i + ((hi << 8) | lo)}. Check the hoop is on and nothing is paused.`,
        );
      }
      last = (await this.read(1, 1000))[0];
      progress(Math.min(1, (i + part.length) / bytes.length));
    }
    return last;
  }
  async close() {
    try {
      this.reader?.releaseLock();
      await this.port.close();
    } catch {
      /* already closed */
    }
  }
}

export function statusText(s: number): string {
  const parts = [
    s & STATUS.arm ? 'embroidery arm on' : 'no embroidery arm',
    s & STATUS.smallHoop ? (s & STATUS.largeHoop ? 'large hoop' : 'small hoop') : 'no hoop',
  ];
  if (s & STATUS.pedal) parts.push('pedal down');
  if (s & STATUS.paused) parts.push('paused');
  return parts.join(', ');
}

function gameBoyWindow(design: Design) {
  let bridge: Bridge | null = null,
    step = num(localStorage.getItem(KEEP) || '');
  const d = dialog(
    'Game Boy embroidery machine',
    `<div class="gbm"><p class="lead">Connect the FurForm bridge (a 5 V Arduino with its firmware, wired to a Game Boy link port as the firmware's first lines show) to this computer, and the machine's link cable to the bridge. Put the EM-2000 arm and the hoop on.</p>` +
      `<div class="erow"><button class="tb" data-k="fw">${icon('drop')}Save the bridge firmware</button></div>` +
      `<p class="note">Built from Shonumi's published notes on these machines; it hasn't been tried on a real one yet. Two things the notes don't give are settings here: how far one step moves (stitch the square and measure it) and the order of the checksum's two bytes.</p>` +
      `<div class="erow"><button class="tb hot" data-k="connect">Connect</button><span class="gbs">Not connected.</span></div>` +
      `<h3>1. Calibrate</h3><p class="note">Stitches a square 100 steps a side. Measure one side in millimetres and type it here.</p><div class="erow"><button class="tb" data-k="cal" disabled>Stitch the square</button><label>It measured <input type="text" inputmode="decimal" data-k="side" value="${step > 0 ? (step * 100).toFixed(1) : ''}"> mm</label></div>` +
      `<h3>2. Send the design</h3><p class="note sess"></p><div class="erow"><button class="tb hot" data-k="send" disabled>Send the next thread</button><label>Checksum <select data-k="order"><option value="le">low byte first</option><option value="be">high byte first</option></select></label></div>` +
      `<progress max="1" value="0" hidden></progress><p class="bad" hidden></p></div>`,
  );
  d.classList.add('gbdlg');
  const say = d.querySelector<HTMLElement>('.gbs')!,
    bad = d.querySelector<HTMLElement>('.bad')!,
    sess = d.querySelector<HTMLElement>('.sess')!,
    bar = d.querySelector<HTMLProgressElement>('progress')!;
  let sessions: GBSession[] = [],
    next = 0;
  const fail = (e: unknown) => {
    bad.hidden = false;
    bad.textContent = (e as Error).message;
  };
  const plan = () => {
    const order = d.querySelector<HTMLSelectElement>('[data-k=order]')!.value as 'le' | 'be',
      problem = gbProblem(design, { step });
    (d.querySelector('[data-k=send]') as HTMLButtonElement).disabled = !!problem || !bridge;
    if (problem) {
      sess.textContent = problem;
      sessions = [];
      return;
    }
    sessions = gbSessions(design, { step, order });
    next = 0;
    sess.textContent = `${sessions.length} thread${sessions.length === 1 ? '' : 's'}, ${sessions.reduce((a, s) => a + s.stitches, 0).toLocaleString()} stitches. The arm reaches ${(AREA.w * step).toFixed(0)} × ${(AREA.h * step).toFixed(0)} mm.`;
  };
  d.querySelector<HTMLInputElement>('[data-k=side]')!.oninput = e => {
    const v = num((e.target as HTMLInputElement).value);
    step = v > 0 ? v / 100 : 0;
    if (step > 0) localStorage.setItem(KEEP, String(step));
    plan();
  };
  d.querySelector<HTMLSelectElement>('[data-k=order]')!.onchange = plan;
  d.querySelector<HTMLElement>('[data-k=fw]')!.onclick = async () => {
    if (await platform.saveFile('gb-embroidery-bridge.ino', firmware))
      toast('Saved. Open it in the Arduino IDE (it wants it in a folder of the same name) and upload it to the board.');
  };
  d.querySelector<HTMLElement>('[data-k=connect]')!.onclick = async () => {
    bad.hidden = true;
    try {
      bridge = await Bridge.pick();
      const v = await bridge.version();
      say.textContent = `${v}: ${statusText(await bridge.status())}.`;
      (d.querySelector('[data-k=cal]') as HTMLButtonElement).disabled = false;
      plan();
    } catch (e) {
      fail(e);
    }
  };
  const run = async (bytes: number[], what: string) => {
    bad.hidden = true;
    bar.hidden = false;
    try {
      const st = await bridge!.send(bytes, f => (bar.value = f));
      say.textContent = `${what} sent: ${statusText(st)}.`;
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      bar.hidden = true;
    }
  };
  d.querySelector<HTMLElement>('[data-k=cal]')!.onclick = () =>
    void run(
      gbCalibration({ order: d.querySelector<HTMLSelectElement>('[data-k=order]')!.value as 'le' | 'be' }).bytes,
      'The square',
    );
  d.querySelector<HTMLElement>('[data-k=send]')!.onclick = async () => {
    if (!sessions.length) return;
    const s = sessions[next];
    if (await run(s.bytes, `Thread ${next + 1} of ${sessions.length}`)) {
      next = (next + 1) % sessions.length;
      sess.textContent =
        next === 0
          ? 'All threads sent. Sending again starts from the first.'
          : `When the machine has finished, change to thread ${next + 1} (${design.threads[sessions[next].thread]?.name || 'next'}) and send it.`;
    }
  };
  d.addEventListener('close', () => void bridge?.close());
  plan();
}
