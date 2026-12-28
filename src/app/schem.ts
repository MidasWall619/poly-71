// Draws circuits as schematic sheets: the live editor, printed sheets and version compares all use this.
import { KIND, MYK, nets, netNames, parseVal, type Circuit, type CPart } from '../shared/circuit';
import { crtPinName } from './circuit3d/crt';
import { sockPin, twin } from './circuit3d/catalog';

/** One schematic grid step, in sheet pixels. Part pins sit on whole grid steps. */
export const GRID_PX = 10,
  esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A point on the schematic sheet. */
export type XY = [number, number];
/** Turns a point about the origin by a quarter-turn rotation r (0, 90, 180 or 270 degrees). */
export const rot = (q: XY, r: number): XY =>
  r === 90 ? [-q[1], q[0]] : r === 180 ? [-q[0], -q[1]] : r === 270 ? [q[1], -q[0]] : [q[0], q[1]];
/** Where a part's pin is on the sheet, in grid steps. */
export const pinAt = (part: CPart, pin: string): XY => {
  const q = rot(KIND[part.kind].pins[pin], part.r);
  return [part.x + q[0], part.y + q[1]];
};

// ---------- symbols, in grid steps ----------
export const SYM: Record<string, (p: CPart) => [string, string?]> = {
  res: () => ['M-3 0H-1.8L-1.5 -.8L-.9 .8L-.3 -.8L.3 .8L.9 -.8L1.5 .8L1.8 0H3'],
  pot: () => ['M-3 0H-1.8L-1.5 -.8L-.9 .8L-.3 -.8L.3 .8L.9 -.8L1.5 .8L1.8 0H3M0 -3V-1.1M-.45 -1.7L0 -1.05L.45 -1.7'],
  cap: () => ['M-2 0H-.3M-.3 -1.2V1.2M.3 -1.2V1.2M.3 0H2'],
  ecap: () => ['M-3 0H-.3M-.3 -1.2V1.2M.75 -1.2Q.15 0 .75 1.2M.3 0H3M-1.5 -1.1H-.8M-1.15 -1.45V-.75'],
  ind: part => [
    'M-3 0H-2A.5 .5 0 0 1 -1 0A.5 .5 0 0 1 0 0A.5 .5 0 0 1 1 0A.5 .5 0 0 1 2 0H3' +
      (parseVal(part.value) >= 0.05 ? 'M-2 -.9H2M-2 -1.25H2' : ''),
  ],
  diode: () => ['M-2 0H-.7M-.7 -.8V.8L.7 0Z M.7 -.8V.8M.7 0H2'],
  led: () => [
    'M-2 0H-.7M-.7 -.8V.8L.7 0Z M.7 -.8V.8M.7 0H2M.1 -1.1L.9 -1.9M.55 -1.9H.9V-1.55M.8 -.9L1.6 -1.7M1.25 -1.7H1.6V-1.35',
  ],
  triode: () => ['M3 0A3 3 0 1 1 -3 0A3 3 0 1 1 3 0M-1.2 -2H1.2M0 -2V-4M-4 0H-1.6M-1 4V2H1.1', 'M-1.6 0H1.6'],
  pentode: () => [
    'M3 0A3 3 0 1 1 -3 0A3 3 0 1 1 3 0M-1.2 -2.2H1.2M0 -2.2V-4M1.6 -1H4M-4 1H-1.6M-1 4V2H1.1',
    'M-1.6 -1H1.6M-1.6 1H1.6M-1.3 -1.6H1.3',
  ],
  tdiode: () => ['M2.6 0A2.6 2.6 0 1 1 -2.6 0A2.6 2.6 0 1 1 2.6 0M-1 -1.2H1M0 -1.2V-4M-1 1.2H1M0 1.2V4'],
  xfmr: () => [
    'M-3 -2H-1A.5 .5 0 0 1 -1 -1A.5 .5 0 0 1 -1 0A.5 .5 0 0 1 -1 1A.5 .5 0 0 1 -1 2H-3M3 -2H1A.5 .5 0 0 0 1 -1A.5 .5 0 0 0 1 0A.5 .5 0 0 0 1 1A.5 .5 0 0 0 1 2H3M-.25 -2.2V2.2M.25 -2.2V2.2',
  ],
  dc: () => ['M0 -3V-.9M-1.2 -.9H1.2M-.6 -.3H.6M-1.2 .3H1.2M-.6 .9H.6M0 .9V3M.9 -1.9H1.5M1.2 -2.2V-1.6'],
  sig: () => ['M1.6 0A1.6 1.6 0 1 1 -1.6 0A1.6 1.6 0 1 1 1.6 0M-1 0Q-.5 -1.1 0 0T1 0M0 -3V-1.6M0 1.6V3'],
  jack: () => ['M-2 0H-.7L-.3 -.6L.1 0M2 0H1V-1.2H-1.4'],
  spk: () => ['M-2 -2H-.6V-1M-2 2H-.6V1M-.6 -1H.2V1H-.6ZM.2 -1L1.5 -2.1V2.1L.2 1'],
  sw: () => ['M-2 0H-1M1 0H2M-1 0L.9 -1'],
  ppxfmr: () => [
    'M-3 -3H-1A.5 .5 0 0 1 -1 -2A.5 .5 0 0 1 -1 -1A.5 .5 0 0 1 -1 0A.5 .5 0 0 1 -1 1A.5 .5 0 0 1 -1 2A.5 .5 0 0 1 -1 3H-3M-3 0H-1M3 -2H1A.5 .5 0 0 0 1 -1A.5 .5 0 0 0 1 0A.5 .5 0 0 0 1 1A.5 .5 0 0 0 1 2H3M-.25 -3.2V3.2M.25 -3.2V3.2',
  ],
  bias: () => [
    'M0 -3V-.9M-1.2 -.9H1.2M-.6 -.3H.6M-1.2 .3H1.2M-.6 .9H.6M0 .9V3M.9 1.6H1.6M-1.6 1.4L1.4 -1.6M.8 -1.6H1.4V-1',
  ],
  gnd: () => ['M0 -1V0M-1 0H1M-.6 .4H.6M-.25 .8H.25'],
  ptx: () => [
    'M-4 -2H-1.2A.5 .5 0 0 1 -1.2 -1A.5 .5 0 0 1 -1.2 0A.5 .5 0 0 1 -1.2 1A.5 .5 0 0 1 -1.2 2H-4M4 -5H1.2A.5 .5 0 0 0 1.2 -4A.5 .5 0 0 0 1.2 -3A.5 .5 0 0 0 1.2 -2A.5 .5 0 0 0 1.2 -1H4M1.2 -3H4M4 2H1.2A.5 .5 0 0 0 1.2 3A.5 .5 0 0 0 1.2 4H4M-.25 -5.2V4.2M.25 -5.2V4.2',
  ],
  vcap: () => ['M-3 0H-.3M-.3 -1.2V1.2M.3 -1.2V1.2M.3 0H3M-1.4 1.3L1.4 -1.4M.75 -1.4H1.4V-.75'],
  relay: () => [
    'M-3 -2H-2V-1.4M-3 2H-2V1.4M-2.6 -1.4H-1.4V1.4H-2.6ZM3 0H1.2L.3 1.5M3 -2H.5V-1.5M3 2H.3V1.6',
    'M-1.4 0H.75',
  ],
  hgsw: () => ['M1.6 0A1.6 1.6 0 1 1 -1.6 0A1.6 1.6 0 1 1 1.6 0M-3 0H-.9M.9 0H3M-.9 .5Q0 1.4 .9 .5'],
  neon: () => ['M1.4 0A1.4 1.4 0 1 1 -1.4 0A1.4 1.4 0 1 1 1.4 0M-2 0H-.5M.5 0H2M-.5 -.7V.7M.5 -.7V.7M0 .8V.9'],
  lamp: () => ['M1.3 0A1.3 1.3 0 1 1 -1.3 0A1.3 1.3 0 1 1 1.3 0M-2 0H-1.3M1.3 0H2M-.9 -.9L.9 .9M-.9 .9L.9 -.9'],
  meter: () => ['M1.8 0A1.8 1.8 0 1 1 -1.8 0A1.8 1.8 0 1 1 1.8 0M-3 0H-1.8M1.8 0H3M-.9 .9L.9 -.9M.35 -.9H.9V-.35'],
  fuse: () => ['M-3 0H-1.6M1.6 0H3M-1.6 -.6H1.6V.6H-1.6ZM-1.6 0H1.6'],
  xtal: () => ['M-2 0H-.8M-.8 -1V1M.8 -1V1M.8 0H2M-.45 -.8H.45V.8H-.45Z'],
  selen: () => ['M-3 0H-.8M-.8 -.9V.9L.8 0Z M.8 -.9V.9M.8 0H3', 'M-1.8 -1.3H1.8V1.3H-1.8Z'],
  canecap: () => [
    'M-3 -2H-.3M-.3 -2.6V-1.4M-3 0H-.3M-.3 -.6V.6M-3 2H-.3M-.3 1.4V2.6M.4 -2.6Q0 -2 .4 -1.4M.4 -.6Q0 0 .4 .6M.4 1.4Q0 2 .4 2.6M.2 -2H1M.2 0H1M.2 2H1M1 -2V2M1 0H3',
  ],
  tag: () => ['M-3.7 .9H3.7M-3 0V.9M-1 0V.9M1 0V.9M3 0V.9M0 .9V1.6'],
  crt: () => [
    'M-6 -1.2H-1L4 -4Q5.4 0 4 4L-1 1.2H-6ZM-8 1H-5.4V.5M-8 -1H-6.4M2 -6V-2.9M-4 5V1.2M-2 5V1.2M0 6V1.8M2 6V2.9',
    'M-5 -.8V.8M-3.6 -1.7V1.7M-1.6 -1.7V1.7',
  ],
};
/** The rectangle a kind of part's symbol covers, in grid steps: [x0, y0, x1, y1]. */
export const box = (kind: string): [number, number, number, number] => {
  const ps = Object.values(KIND[kind].pins);
  let x0 = Math.min(...ps.map(p => p[0])),
    x1 = Math.max(...ps.map(p => p[0])),
    y0 = Math.min(...ps.map(p => p[1])),
    y1 = Math.max(...ps.map(p => p[1]));
  if (/triode|pentode|tdiode/.test(kind)) {
    x0 = Math.min(x0, -3);
    x1 = Math.max(x1, 3);
  }
  if (kind === 'crt') {
    x1 = 5.5;
    y0 = -4.5;
    y1 = 4.5;
  }
  y0 = Math.min(y0, -1.3);
  y1 = Math.max(y1, 1.3);
  x0 = Math.min(x0, -1.3);
  x1 = Math.max(x1, 1.3);
  if (kind === 'gnd') {
    y1 = 1;
  }
  return [x0, y0, x1, y1];
};
/** A part's schematic symbol as SVG, placed and turned. */
export const symbol = (part: CPart, cls = '') => {
  const [a, b] = symOf(part),
    [x0, y0, x1, y1] = box(part.kind);
  // an imported part's box shows the design's pin numbers beside its pins
  const my = MYK[part.kind],
    nums = my?.imported
      ? Object.entries(KIND[part.kind].pins)
          .map(
            ([k, [x, y]]) =>
              `<text class="pn" x="${x < 0 ? x + 0.3 : x - 0.3}" y="${y - 0.25}" text-anchor="${x < 0 ? 'start' : 'end'}">${esc(k)}</text>`,
          )
          .join('')
      : '';
  return `<g class="p${cls}" data-part="${part.id}" transform="translate(${part.x * GRID_PX} ${part.y * GRID_PX}) rotate(${part.r}) scale(${GRID_PX})"><rect class="hit" x="${x0 - 0.4}" y="${y0 - 0.4}" width="${x1 - x0 + 0.8}" height="${y1 - y0 + 0.8}"/><path class="sym" d="${a}"/>${b ? `<path class="sym dash" d="${b}"/>` : ''}${nums}</g>`;
};
/** A part's reference and value as SVG text: above a wide symbol, beside a tall one, at the top right of a tube. */
export function label(part: CPart) {
  if (part.kind === 'gnd') return '';
  const ps = Object.keys(KIND[part.kind].pins).map(k => pinAt(part, k)),
    tube = /triode|pentode|tdiode/.test(part.kind),
    xs = ps.map(q => q[0]),
    ys = ps.map(q => q[1]),
    wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const ref = part.ref + (part.unit && twin(part) ? part.unit : ''),
    [x, y, anchor] =
      part.kind === 'crt'
        ? [part.x + 6, part.y - 3, 'start']
        : tube
          ? [part.x + 3.6, part.y - 2.6, 'start']
          : wide
            ? [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys) - 2.7, 'middle']
            : [Math.max(...xs) + 1.6, (Math.min(...ys) + Math.max(...ys)) / 2 - 0.6, 'start'];
  const none = MYK[part.kind]?.imported === 'nomodel';
  return `<text class="ref" x="${x * GRID_PX}" y="${y * GRID_PX}" text-anchor="${anchor}">${esc(ref)}</text><text class="val" x="${x * GRID_PX}" y="${y * GRID_PX + 12}" text-anchor="${anchor}">${esc(part.value)}</text>${none ? `<text class="val nomodel" x="${x * GRID_PX}" y="${y * GRID_PX + 24}" text-anchor="${anchor}">no model</text>` : ''}`;
}
/** A wire's path from a pin: out along the pin's own direction first, then across, so wires leave parts cleanly. */
export const route = (part: CPart, pin: string, A: XY, B: XY) => {
  const o = rot(KIND[part.kind].pins[pin], part.r),
    hz = Math.abs(o[0]) >= Math.abs(o[1]);
  return hz
    ? `M${A[0] * GRID_PX} ${A[1] * GRID_PX}H${B[0] * GRID_PX}V${B[1] * GRID_PX}`
    : `M${A[0] * GRID_PX} ${A[1] * GRID_PX}V${B[1] * GRID_PX}H${B[0] * GRID_PX}`;
};
/** A small picture of a kind of part's symbol, for the palette. */
export const mini = (kind: string) => {
  const part = { id: '', kind, ref: '', value: KIND[kind].val, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 } as CPart,
    [x0, y0, x1, y1] = box(kind),
    w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    s = Math.max(w, h);
  return `<svg viewBox="${(x0 + x1) / 2 - s / 2} ${(y0 + y1) / 2 - s / 2} ${s} ${s}" width="30" height="30" aria-hidden="true"><path class="sym" d="${symOf(part)[0]}"/>${symOf(part)[1] ? `<path class="sym dash" d="${symOf(part)[1]}"/>` : ''}</svg>`;
};

/** What a pin is called on screen for this part (a CRT's pins depend on its type). */
export const pinName = (part: CPart, k: string): string =>
  part.kind === 'crt'
    ? crtPinName(part.value, k)
    : ((
        {
          c1: 'coil',
          c2: 'coil',
          no: 'normally open',
          nc: 'normally closed',
          h1: 'HV secondary',
          h2: 'HV secondary',
          f1: 'heater 6.3 V',
          f2: 'heater 6.3 V',
          '+1': 'section 1 plus',
          '+2': 'section 2 plus',
          '+3': 'section 3 plus',
          t1: 'lug 1',
          t2: 'lug 2',
          t3: 'lug 3',
          t4: 'lug 4',
          ...{
            a: /triode|pentode|tdiode/.test(part.kind)
              ? 'plate'
              : part.kind === 'diode' || part.kind === 'led'
                ? 'anode'
                : 'end a',
            b: 'end b',
            k: /triode|pentode|tdiode/.test(part.kind) ? 'cathode' : 'cathode',
            g: part.kind === 'gnd' ? 'ground' : 'grid',
            g1: 'control grid',
            g2: 'screen grid',
            w: 'wiper',
            p1: part.kind === 'ppxfmr' ? 'plate 1' : 'primary start',
            p2: part.kind === 'ppxfmr' ? 'plate 2' : 'primary end',
            ct: part.kind === 'ppxfmr' ? 'centre tap (B+)' : 'centre tap',
            out: 'bias out',
            com: 'common',
            s1: 'secondary start',
            s2: 'secondary end',
            '+': 'plus',
            '−': 'minus',
            tip: 'tip',
            sleeve: 'sleeve',
          },
        } as Record<string, string>
      )[k] ?? k);

/** Symbol for a kind: built in, or a labelled box for parts the user made. */
export function symOf(part: CPart): [string, string?] {
  const f = SYM[part.kind];
  if (f) return f(part);
  const [x0, y0, x1, y1] = box(part.kind),
    ps = Object.values(KIND[part.kind]?.pins ?? {});
  let d = `M-2.4 ${y0 + 0.4}H2.4V${y1 - 0.4}H-2.4Z`;
  for (const [x, y] of ps) d += x < 0 ? `M${x} ${y}H-2.4` : `M${x} ${y}H2.4`;
  void x0;
  void x1;
  return [d];
}
/** Options for ink(): marks for a version compare, voltages to print on nets, and similar. */
export interface InkOpts {
  mark?: Map<string, 'add' | 'chg' | 'del'>;
  volts?: Map<string, string>;
  dim?: boolean;
  sock?: boolean;
}
/** A whole sheet as SVG markup (no interaction), in grid units times G. */
export function ink(circuit: Circuit, o: InkOpts = {}): { svg: string; box: [number, number, number, number] } {
  const n = nets(circuit),
    names = netNames(circuit);
  let h = '',
    x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  const grow = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  const count = new Map<string, number>();
  for (const wire of circuit.wires)
    for (const end of [wire.a, wire.b])
      count.set(`${end.part}.${end.pin}`, (count.get(`${end.part}.${end.pin}`) ?? 0) + 1);
  for (const w of circuit.wires) {
    const part = circuit.parts.find(part => part.id === w.a.part),
      pb = circuit.parts.find(part => part.id === w.b.part);
    if (!part || !pb) continue;
    h += `<path class="wl" d="${route(part, w.a.pin, pinAt(part, w.a.pin), pinAt(pb, w.b.pin))}"/>`;
  }
  for (const p of circuit.parts) {
    const m = o.mark?.get(p.id);
    h += symbol(p, m ? ' m-' + m : '') + label(p);
    const [a, b, cc, d] = box(p.kind);
    for (const q of [
      [a, b],
      [cc, d],
    ] as XY[]) {
      const r = rot(q, p.r);
      grow(p.x + r[0], p.y + r[1]);
    }
  }
  for (const p of circuit.parts)
    for (const k of Object.keys(KIND[p.kind]?.pins ?? {})) {
      const [x, y] = pinAt(p, k),
        m = count.get(`${p.id}.${k}`) ?? 0;
      if (m > 1) h += `<circle class="dot" cx="${x * GRID_PX}" cy="${y * GRID_PX}" r="2.4"/>`;
    }
  if (o.sock)
    for (const p of circuit.parts)
      if (/^(triode|pentode|tdiode)$/.test(p.kind))
        for (const k of Object.keys(KIND[p.kind].pins)) {
          const [x, y] = pinAt(p, k),
            q = rot(KIND[p.kind].pins[k], p.r),
            hz = Math.abs(q[0]) >= Math.abs(q[1]);
          h += `<text class="sn" x="${x * GRID_PX + (hz ? 0 : 3)}" y="${y * GRID_PX + (hz ? -3 : 0)}" text-anchor="${hz ? 'middle' : 'start'}">${sockPin(p, k)}</text>`;
        }
  if (o.volts) {
    const seen = new Set<string>();
    for (const wire of circuit.wires) {
      const r = n.get(`${wire.a.part}.${wire.a.pin}`) ?? '';
      if (seen.has(r) || names.of(wire.a) === 'GND') continue;
      const v = o.volts.get(r);
      if (!v) continue;
      seen.add(r);
      const part = circuit.parts.find(part => part.id === wire.a.part)!,
        [x, y] = pinAt(part, wire.a.pin);
      h += `<g class="vt" transform="translate(${x * GRID_PX + 4} ${y * GRID_PX - 5})"><rect x="-1.5" y="-8.5" width="${v.length * 5.6 + 3}" height="11" rx="2"/><text>${esc(v)}</text></g>`;
    }
  }
  if (!circuit.parts.length) {
    x0 = y0 = -10;
    x1 = y1 = 10;
  }
  return { svg: h, box: [x0 * GRID_PX - 40, y0 * GRID_PX - 40, x1 * GRID_PX + 60, y1 * GRID_PX + 40] };
}
