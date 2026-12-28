// Reads circuit netlists from other programs (SPICE decks and KiCad netlist exports) into a FurForm circuit, and lays
// the parts out on the sheet in signal order so the schematic and 3D build come up ready to tidy.
import { KIND, emptyCircuit, tubePin, parseVal, useKinds, type Circuit, type CPart, type CWire, type MyKind } from './circuit';
import { isPoint, isSwitch, relaySpec, sectionsOf, switchTable, type Contacts, type PinIn, type Sections } from './importparts';
import { FAMILY_NAME, heaterChip } from './chips';
import { anyChipOf } from './chips2';

interface Raw {
  kind: string;
  ref: string;
  value: string;
  unit?: string;
  pins: Record<string, string>; /* pin -> net */
  /** values that came with the part in the file (a SPICE .model), each with where it came from */
  data?: CPart['data'];
  /** the symbol it was drawn with in the program it came from */
  sym?: string;
  /** the design's pin number for each of the part's pins */
  pinNo?: Record<string, string>;
  contacts?: Contacts;
  sections?: Sections;
  /** the maker's part number the design gives (its MPN field) */
  mpn?: string;
  sheet?: string;
}
/** What an import brought in, part by part: everything in the file is listed, and why any part isn't simulated. */
export interface ImportReport {
  file: { parts: number; pins: number; nets: number };
  /** every part in the file: as 'model' (simulated), 'nomodel' (kept with all its pins, left out of simulation) or
   *  'point' (a connector, test point or hole: nothing to simulate) */
  parts: { ref: string; value: string; sym: string; pins: number; as: 'model' | 'nomodel' | 'point'; why?: string }[];
  /** tube sockets whose tube must be chosen */
  sockets: { ref: string; value: string }[];
  /** values that aren't numbers */
  unread: { ref: string; value: string; why: string }[];
  /** values written with more than a number (a rating, a material), and what they were read as */
  read: { ref: string; value: string; as: number; note?: string }[];
  /** the part kinds made for parts FurForm has no built-in kind for */
  kinds: Record<string, MyKind>;
  /** pins joined to another pin by a wire */
  wired?: number;
}
/** An imported netlist as a circuit, with warnings about anything that didn't carry over. */
export interface Imported {
  c: Circuit;
  warn: string[];
  from: string;
  /** what was brought in, part by part (KiCad netlists) */
  report?: ImportReport;
}
// Circuit ground. The case metal (CHASSIS, EARTH) is a net of its own: a design joins it to ground in one place, with a
// part or wire of its own, so it is only taken as ground when a file has no other ground at all (and then it says so).
const GROUND = /^(0|GND|GNDA|GNDD|AGND|DGND)$/i,
  CASE = /^(CHASSIS|EARTH)$/i;
let caseIsGround = false;
const isGnd = (n: string) => {
  const s = n.replace(/^\//, '');
  return GROUND.test(s) || (caseIsGround && CASE.test(s));
};
const fmt = (v: number) => {
  const a = Math.abs(v),
    u: [number, string][] = [
      [1e6, 'M'],
      [1e3, 'k'],
      [1, ''],
      [1e-3, 'm'],
      [1e-6, 'u'],
      [1e-9, 'n'],
      [1e-12, 'p'],
    ];
  for (const [k, s] of u) if (a >= k * 0.999) return `${+(v / k).toPrecision(4)}${s}`;
  return String(v);
};
const spiceNum = (s: string) => {
  const match = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(meg|mil|[tgkmunpf])?/i.exec(s);
  if (!match) return NaN;
  const k: Record<string, number> = {
    t: 1e12,
    g: 1e9,
    meg: 1e6,
    k: 1e3,
    m: 1e-3,
    mil: 25.4e-6,
    u: 1e-6,
    n: 1e-9,
    p: 1e-12,
    f: 1e-15,
  };
  return parseFloat(match[1]) * (match[2] ? k[match[2].toLowerCase()] : 1);
};

/** Reads a SPICE deck or KiCad netlist into a circuit and lays it out on the sheet. isTube says which models are tubes. */
export function importNetlist(
  text: string,
  isTube: (name: string) => 'triode' | 'pentode' | 'tdiode' | null,
): Imported {
  const t = text.trimStart();
  if (t.startsWith('(kicad_sch')) {
    const k = kicadSchToNetlist(text),
      r = kicad(k.netlist, isTube);
    return { ...r, warn: [...k.warn, ...r.warn], from: 'KiCad schematic' };
  }
  return t.startsWith('(export') || /\(components/.test(t) ? kicad(text, isTube) : spice(text, isTube);
}

function spice(text: string, isTube: (n: string) => 'triode' | 'pentode' | 'tdiode' | null): Imported {
  const warn: string[] = [],
    raw: Raw[] = [],
    lines: string[] = [];
  for (const l of text.replace(/\r/g, '').split('\n')) {
    if (/^\s*\+/.test(l) && lines.length) lines[lines.length - 1] += ' ' + l.replace(/^\s*\+/, '');
    else lines.push(l);
  }
  let depth = 0,
    control = false;
  // diode models in the file: their values go on the parts that use them, with the file as their source
  const models = new Map<string, Record<string, number>>();
  for (const l of lines) {
    const match = /^\s*\.model\s+(\S+)\s+D\b\s*\(?([^)]*)\)?/i.exec(l);
    if (!match) continue;
    const o: Record<string, number> = {};
    for (const [, k, v] of match[2].matchAll(/(\w+)\s*=\s*([^\s,]+)/g)) o[k.toLowerCase()] = spiceNum(v);
    models.set(match[1].toUpperCase(), o);
  }
  const fromModel = (name: string) => {
    const m = models.get(name.toUpperCase());
    if (!m) return undefined;
    const d: NonNullable<CPart['data']> = {},
      src = `SPICE model ${name} in the imported file`;
    for (const k of ['is', 'n', 'rs', 'bv', 'ibv', 'nbv'])
      if (isFinite(m[k])) d[k] = { v: m[k], src };
    if (isFinite(m.tt)) d.tt = { v: m.tt * 1e9, src };
    return d;
  };
  lines.forEach((l, i) => {
    const s = l.replace(/[;$].*$/, '').trim();
    if (/^\.control\b/i.test(s)) control = true;
    if (/^\.endc\b/i.test(s)) {
      control = false;
      return;
    }
    if (control) return;
    if (!s || s.startsWith('*') || (i === 0 && !/^[rcldvxk]\w*\s/i.test(s))) return;
    const tk = s.split(/\s+/),
      c = tk[0][0].toUpperCase();
    if (/^\.subckt/i.test(s)) {
      depth++;
      return;
    }
    if (/^\.ends/i.test(s)) {
      depth = Math.max(0, depth - 1);
      return;
    }
    if (depth || s.startsWith('.')) return;
    const ref = tk[0];
    switch (c) {
      case 'R':
        raw.push({ kind: 'res', ref, value: fmt(spiceNum(tk[3])), pins: { a: tk[1], b: tk[2] } });
        break;
      case 'C': {
        const v = spiceNum(tk[3]);
        raw.push(
          v >= 1e-6
            ? { kind: 'ecap', ref, value: fmt(v), pins: { '+': tk[1], '−': tk[2] } }
            : { kind: 'cap', ref, value: fmt(v), pins: { a: tk[1], b: tk[2] } },
        );
        break;
      }
      case 'L':
        raw.push({ kind: 'ind', ref, value: fmt(spiceNum(tk[3])) + 'H', pins: { a: tk[1], b: tk[2] } });
        break;
      case 'D':
        raw.push({
          kind: /led/i.test(tk[3] ?? '') ? 'led' : 'diode',
          ref,
          value: /led/i.test(tk[3] ?? '') ? 'red' : (tk[3] ?? '1N4007'),
          pins: { a: tk[1], k: tk[2] },
          ...(fromModel(tk[3] ?? '') ? { data: fromModel(tk[3]) } : {}),
          ...(isFinite(models.get((tk[3] ?? '').toUpperCase())?.bv ?? NaN) ? { sym: 'D_Zener' } : {}),
        });
        break;
      case 'V':
      case 'I': {
        if (c === 'I') {
          warn.push(`${ref}: current sources are not supported, skipped.`);
          break;
        }
        const rest = tk.slice(3).join(' '),
          sin = /SIN\s*\(\s*[\d.e+-]+\s+([\d.e+-]+\w*)\s+([\d.e+-]+\w*)/i.exec(rest),
          match = /\bAC\s+([\d.e+-]+\w*)/i.exec(rest),
          dc = /(?:DC\s+)?([+-]?[\d.]+(?:e[+-]?\d+)?\w*)/i.exec(rest);
        if (sin || match) {
          const a = spiceNum(sin?.[1] ?? match![1]),
            f = sin ? spiceNum(sin[2]) : 1000;
          raw.push({
            kind: 'sig',
            ref,
            value: `${a >= 1 ? +a.toPrecision(3) + 'V' : +(a * 1000).toPrecision(3) + 'mV'} ${f >= 1000 ? +(f / 1000).toPrecision(3) + 'kHz' : +f.toPrecision(3) + 'Hz'}`,
            pins: { '+': tk[1], '−': tk[2] },
          });
        } else {
          // SPICE sources are ideal; a negative one is the same supply turned round
          const v = spiceNum(dc?.[1] ?? '0'),
            neg = v < 0;
          raw.push({
            kind: 'dc',
            ref,
            value: `${+Math.abs(v).toPrecision(4)}V`,
            pins: neg ? { '+': tk[2], '−': tk[1] } : { '+': tk[1], '−': tk[2] },
            data: { rsrc: { v: 0, src: 'Ideal source in the SPICE file' } },
          });
        }
        break;
      }
      case 'X': {
        const nodes = tk.slice(1).filter(x => !x.includes('=') && !/^params:?$/i.test(x)),
          model = nodes.pop() ?? '',
          kind =
            isTube(model) ??
            (nodes.length === 3 ? 'triode' : nodes.length === 4 ? 'pentode' : nodes.length === 2 ? 'tdiode' : null);
        if (!kind) {
          warn.push(`${ref}: subcircuit ${model} with ${nodes.length} pins isn't a part FurForm knows, skipped.`);
          break;
        }
        if (!isTube(model))
          warn.push(`${ref}: ${model} isn't in the tube catalogue; read as a ${kind} by its pin count.`);
        raw.push({
          kind,
          ref,
          value: model,
          pins:
            kind === 'triode'
              ? { a: nodes[0], g: nodes[1], k: nodes[2] }
              : kind === 'pentode'
                ? { a: nodes[0], g2: nodes[1], g1: nodes[2], k: nodes[3] }
                : { a: nodes[0], k: nodes[1] },
        });
        break;
      }
      case 'K':
        warn.push(`${ref}: coupled inductors become separate chokes. Swap in a transformer part to keep the coupling.`);
        break;
      default:
        warn.push(`${ref}: ${c} elements are not supported, skipped.`);
    }
  });
  return { ...layout(raw, warn), from: 'SPICE netlist' };
}

type SX = string | SX[];
function sexpr(s: string): SX {
  let i = 0;
  const read = (): SX => {
    while (/\s/.test(s[i])) i++;
    if (s[i] === '(') {
      i++;
      const l: SX[] = [];
      for (;;) {
        while (/\s/.test(s[i])) i++;
        if (s[i] === ')') {
          i++;
          return l;
        }
        if (i >= s.length) return l;
        l.push(read());
      }
    }
    if (s[i] === '"') {
      let o = '';
      i++;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\') i++;
        o += s[i++];
      }
      i++;
      return o;
    }
    let o = '';
    while (i < s.length && !/[\s()]/.test(s[i])) o += s[i++];
    return o;
  };
  return read();
}
const kids = (x: SX, name: string): SX[][] =>
  Array.isArray(x) ? (x.filter(y => Array.isArray(y) && y[0] === name) as SX[][]) : [];
const val = (x: SX[], name: string) => {
  const k = kids(x, name)[0];
  return k && typeof k[1] === 'string' ? k[1] : '';
};
function kicad(text: string, isTube: (n: string) => 'triode' | 'pentode' | 'tdiode' | null): Imported {
  const warn: string[] = [],
    root = sexpr(text) as SX[],
    comps = kids(kids(root, 'components')[0] ?? [], 'comp'),
    netsL = kids(kids(root, 'nets')[0] ?? [], 'net'),
    pinNet = new Map<string, string>(),
    pinsOf = new Map<string, PinIn[]>();
  let netCount = 0,
    pinCount = 0;
  for (const n of netsL) {
    const name = val(n, 'name') || `N${val(n, 'code')}`,
      nodes = kids(n, 'node');
    if (nodes.length >= 2) netCount++;
    for (const nd of nodes) {
      const ref = val(nd, 'ref'),
        pin = val(nd, 'pin');
      pinCount++;
      // a pin on a net of its own ("unconnected-(U1-Pad5)") is kept on its part but joins nothing
      if (nodes.length >= 2) pinNet.set(`${ref}.${pin}`, name);
      (pinsOf.get(ref) ?? pinsOf.set(ref, []).get(ref)!).push({ pin, fn: val(nd, 'pinfunction'), type: val(nd, 'pintype') });
    }
  }
  const raw: Raw[] = [],
    report: ImportReport = {
      file: { parts: comps.length, pins: pinCount, nets: netCount },
      parts: [],
      sockets: [],
      unread: [],
      read: [],
      kinds: {},
    };
  /** A kind for parts FurForm has no model for, or that are only places to connect: one per symbol, with every pin. */
  const boxKind = (sym: string, pre: string, pins: PinIn[], point: boolean): string => {
    const id = `my-k-${(sym || pre).replace(/[^\w-]+/g, '_')}`,
      k = (report.kinds[id] ??= {
        name: sym || pre,
        pre,
        val: '',
        pins: [],
        acts: 'none',
        shape: 'box',
        size: [10, 6, 5],
        color: point ? '#b8b8b8' : '#3a3a3a',
        note: point
          ? 'A place to connect, from the imported design: nothing in it to simulate.'
          : 'From the imported design. FurForm has no model for it yet: it keeps all its pins but the simulator leaves it out.',
        labels: {},
        imported: point ? 'point' : 'nomodel',
      });
    for (const q of pins) {
      if (!k.pins.includes(q.pin)) k.pins.push(q.pin);
      if (q.fn && !k.labels![q.pin]) k.labels![q.pin] = q.fn;
    }
    k.pins.sort((a, b) => (+a - +b || 0) || a.localeCompare(b, undefined, { numeric: true }));
    return id;
  };
  for (const c of comps) {
    const ref = val(c, 'ref'),
      value = val(c, 'value'),
      lib = kids(c, 'libsource')[0] ?? [],
      sym = val(lib, 'part') || '',
      desc = val(lib, 'description') || '',
      part = sym.toUpperCase(),
      pre = ref.replace(/\d.*$/, '').toUpperCase(),
      pins = (pinsOf.get(ref) ?? []).sort((a, b) => a.pin.localeCompare(b.pin, undefined, { numeric: true })),
      pn = (n: string | number) => pinNet.get(`${ref}.${n}`) ?? '',
      all = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, n]) => [k, pn(n)]));
    const n0 = raw.length,
      entry: ImportReport['parts'][number] = { ref, value, sym, pins: pins.length, as: 'model' };
    report.parts.push(entry);
    /** Takes the part as a built-in kind if that kind has a pin for every one of the part's pins. */
    const fits = (kind: string, map: Record<string, string>) => {
      const mapped = new Set(Object.values(map));
      if (pins.length > Object.keys(map).length || pins.some(q => !mapped.has(q.pin))) return false;
      raw.push({ kind, ref, value, pins: all(map), pinNo: map });
      return true;
    };
    const box = (point: boolean, why: string) => {
      const kind = boxKind(sym, pre, pins, point);
      raw.push({ kind, ref, value, pins: Object.fromEntries(pins.map(q => [q.pin, pn(q.pin)])) });
      entry.as = point ? 'point' : 'nomodel';
      if (!point) entry.why = why;
    };
    // tubes and tube sockets: the halves of a twin triode as units A and B, and the heater as a section of its own
    const socket = (/socket/i.test(value) && /NOVAL|9A/i.test(sym + value)) || (/^NOVAL_9A/i.test(sym) && /socket/i.test(desc));
    const tk = socket ? 'triode' : (isTube(value) ?? isTube(part));
    if (tk || (pre === 'V' && /^\d+[A-Z]+\d|^E[CLF]|^KT|^6|^12/.test(value.toUpperCase()))) {
      const kind = tk ?? 'triode',
        model = socket ? '' : value,
        units = kind === 'triode' ? ['A', 'B'] : [undefined],
        used = new Set<string>();
      for (const u of units) {
        const pinsU: Record<string, string> = {},
          noU: Record<string, string> = {};
        for (const pin of Object.keys(KIND[kind].pins)) {
          const n = String(tubePin(kind, model || '12AX7', u, pin));
          used.add(n);
          if (pn(n)) pinsU[pin] = pn(n);
          noU[pin] = n;
        }
        // a half the file has no pins for (one half of a twin triode drawn alone) isn't brought in
        if (Object.values(noU).some(n => pins.some(q => q.pin === n)))
          raw.push({ kind, ref, value: model, unit: kind === 'triode' ? u : undefined, pins: pinsU, pinNo: noU });
      }
      const rest = pins.filter(q => !used.has(q.pin));
      if (rest.length) {
        // the heater (and any other pins the tube's units don't use) as section H, so no pin is lost
        const k = boxKind(`${sym || 'tube'} heater`, 'V', rest, false),
          hc = heaterChip(rest);
        report.kinds[k].note = hc
          ? "A tube's heater, from the imported design: its two halves at their working (hot) resistance, from the tube's heater voltage and current. Warm-up isn't simulated: the tube runs as if warm."
          : "A tube's heater pins, from the imported design. These pins don't match a noval heater, so the heater isn't simulated: the tube runs as if warm.";
        if (hc) {
          report.kinds[k].acts = 'chip';
          report.kinds[k].chip = hc;
          report.kinds[k].imported = 'model';
        }
        raw.push({ kind: k, ref, value: model, unit: 'H', pins: Object.fromEntries(rest.map(q => [q.pin, pn(q.pin)])) });
      }
      if (socket) report.sockets.push({ ref, value });
      entry.as = 'model';
      if (socket) entry.why = 'a tube socket: choose the tube that goes in it';
    } else if (isPoint(sym, ref)) box(true, '');
    else if (relaySpec(sym, pins)) {
      // a relay: its coil and contacts from the symbol's pins; its data (coil, timing, contacts) from the parts table
      const spec = relaySpec(sym, pins)!,
        kind = boxKind(sym, pre, pins, false);
      const k = report.kinds[kind];
      k.acts = 'relay';
      k.relay = spec;
      k.imported = 'model';
      k.note = `A relay from the imported design: coil on pins ${spec.coil.join(' and ')}, ${spec.poles.length} changeover contact${spec.poles.length > 1 ? 's' : ''}.`;
      raw.push({ kind, ref, value, pins: Object.fromEntries(pins.map(q => [q.pin, pn(q.pin)])) });
      entry.why = 'a relay: simulated from its data, once that is filled in';
    }
    else if (isSwitch(sym, ref)) {
      const t = switchTable(sym, desc, value, pins);
      if (typeof t === 'string') box(false, `a switch: ${t}`);
      else if (pins.length === 2 && t.positions.length === 2) fits('sw', { a: pins[0].pin, b: pins[1].pin });
      else {
        const kind = boxKind(sym, pre, pins, false);
        report.kinds[kind].acts = 'msw';
        report.kinds[kind].imported = 'model';
        report.kinds[kind].note = `A switch from the imported design. Its positions come from ${t.from}.`;
        raw.push({
          kind,
          ref,
          value,
          pins: Object.fromEntries(pins.map(q => [q.pin, pn(q.pin)])),
          contacts: t,
        });
      }
    } else {
      const two = { a: '1', b: '2' },
        ok =
          (pre === 'R' && /^(R|RES)(_|$)/.test(part) && fits('res', two)) ||
          ((pre === 'RV' || /POT/.test(part)) && fits('pot', { a: '1', w: '2', b: '3' })) ||
          (pre === 'C' &&
            (/CP|POL|ELEC/.test(part) ? fits('ecap', { '+': '1', '−': '2' }) : fits('cap', two))) ||
          (pre === 'L' && /^L(_|$)/.test(part) && fits('ind', two)) ||
          (pre === 'D' && /LED/.test(part) && fits('led', { k: '1', a: '2' })) ||
          (pre === 'D' && /^D(_|$)/.test(part) && fits('diode', { k: '1', a: '2' })) ||
          // a suppressor drawn with pins a and b: two-way parts have no cathode, so either way round is the same
          (/^TVS/.test(part) && fits('diode', { a: '1', k: '2' })) ||
          (pre === 'F' && fits('fuse', two)) ||
          ((pre === 'NE' || /NEON/.test(part)) && fits('neon', two)) ||
          ((pre === 'BT' || /BATTERY/.test(part)) && fits('dc', { '+': '1', '−': '2' })) ||
          ((pre === 'LS' || /SPEAKER/.test(part)) && fits('spk', { '+': '1', '−': '2' })) ||
          (/^CRYSTAL$/.test(part) && fits('xtal', two));
      if (!ok) {
        const ch = anyChipOf(value, sym, pins);
        box(false, typeof ch === 'string' ? `FurForm has no model for it: ${ch}` : 'FurForm has no model for it yet');
        const s = sectionsOf(value, pins);
        if (s) raw[raw.length - 1].sections = s;
        if (ch && typeof ch === 'object') {
          // simulated from its data: one kind per symbol and pinout
          let id = raw[raw.length - 1].kind;
          const k0 = report.kinds[id];
          if (k0.chip && JSON.stringify(k0.chip) !== JSON.stringify(ch)) {
            const id2 = `${id}-${value.replace(/[^\w-]+/g, '_')}`;
            report.kinds[id2] ??= { ...k0, labels: { ...k0.labels }, pins: [...k0.pins] };
            id = raw[raw.length - 1].kind = id2;
          }
          const k = report.kinds[id];
          k.acts = 'chip';
          k.chip = ch;
          k.imported = 'model';
          k.note = `From the imported design: ${FAMILY_NAME[ch.family]}, simulated from its data (pinout: ${ch.from}).`;
          entry.as = 'model';
          entry.why = `${FAMILY_NAME[ch.family]}: simulated from its data, once that's filled in`;
        }
      }
    }
    const mpn = kids(c, 'property').find(q => q[1] === 'MPN' || (Array.isArray(q[1]) && q[1][1] === 'MPN'));
    const sheetP = kids(c, 'property').find(q => Array.isArray(q[1]) && q[1][1] === 'Sheetname'),
      sheetV = sheetP && Array.isArray(sheetP[2]) ? String(sheetP[2][1] ?? '') : '';
    const mpnV = mpn ? (Array.isArray(mpn[2]) ? String(mpn[2][1] ?? '') : '') : '';
    for (let i = n0; i < raw.length; i++) {
      if (sym) raw[i].sym = sym;
      if (mpnV && mpnV !== value) raw[i].mpn = mpnV;
      if (sheetV) raw[i].sheet = sheetV;
    }
    // values: what each was read as, and any that can't be read
    const r0 = raw[n0];
    if (r0 && /^(res|pot|cap|ecap|ind)$/.test(r0.kind)) {
      const v = parseVal(value);
      if (!isFinite(v)) report.unread.push({ ref, value, why: 'not a number: put the value in before simulating' });
      else if (!/^\s*\d*\.?\d+\s*([pnuµmkKMGR]\d*)?\s*(Ω|ohm|F|H)?\s*$/.test(value))
        report.read.push({
          ref,
          value,
          as: v,
          ...(/\bSELECT\b/i.test(value) ? { note: 'marked SELECT: picked when built; simulated at the marked value' } : {}),
        });
    }
  }
  for (const r of raw) for (const k of Object.keys(r.pins)) if (!r.pins[k]) delete r.pins[k];
  for (const k of Object.values(report.kinds)) k.size = [Math.max(6, k.pins.length * 1.4), 6, 5];
  useKinds(report.kinds);
  const out = layout(raw, warn, true);
  out.c.kinds = { ...report.kinds };
  const gnd = new Set(out.c.parts.filter(p => p.kind === 'gnd').map(p => p.id));
  report.wired = new Set(
    out.c.wires.flatMap(w => [w.a, w.b]).filter(e => !gnd.has(e.part)).map(e => `${e.part}.${e.pin}`),
  ).size;
  return { ...out, from: 'KiCad netlist', report };
}

/** Lays parts out in columns by how far their nets are from the inputs, wires each net as a chain, and adds ground symbols. */
function layout(raw: Raw[], warn: string[], keepRefs = false): { c: Circuit; warn: string[] } {
  const circuit = emptyCircuit(),
    all = raw.flatMap(r => Object.values(r.pins)).map(n => n.replace(/^\//, ''));
  caseIsGround = !all.some(n => GROUND.test(n)) && all.some(n => CASE.test(n));
  if (caseIsGround)
    warn.push(
      `This file has no ground net, so ${all.find(n => CASE.test(n))} is taken as ground. If the case metal is meant to be separate, add a GND net.`,
    );
  else if (all.some(n => CASE.test(n)))
    warn.push(
      `${all.find(n => CASE.test(n))} (the case metal) is kept as a net of its own, apart from GND. Nothing in this file joins them; in the real build they meet at one place.`,
    );
  let n = 0;
  const id = () => 'i' + (Date.now() % 1e6).toString(36) + (n++).toString(36);
  const netsOf = (r: Raw) => Object.values(r.pins).filter(x => x && !isGnd(x)),
    byNet = new Map<string, Raw[]>();
  for (const r of raw) for (const x of netsOf(r)) (byNet.get(x) ?? byNet.set(x, []).get(x)!).push(r);
  const rail = new Set<string>();
  for (const r of raw) if (r.kind === 'dc') rail.add(r.pins['+']);
  for (const [x, l] of byNet) if (l.length > Math.max(6, raw.length / 3)) rail.add(x);
  const src = raw.filter(r => r.kind === 'sig'),
    level = new Map<Raw, number>(),
    q: Raw[] = [...(src.length ? src : raw.slice(0, 1))];
  q.forEach(r => level.set(r, 0));
  while (q.length) {
    const r = q.shift()!,
      L = level.get(r)!;
    for (const x of netsOf(r)) {
      if (rail.has(x)) continue;
      for (const o of byNet.get(x) ?? [])
        if (!level.has(o)) {
          level.set(o, L + (/^(triode|pentode)$/.test(o.kind) ? 2 : 1));
          q.push(o);
        }
    }
  }
  let maxL = Math.max(0, ...level.values());
  for (const r of raw) if (!level.has(r)) level.set(r, ++maxL);
  const cols = new Map<number, Raw[]>();
  for (const r of raw) (cols.get(level.get(r)!) ?? cols.set(level.get(r)!, []).get(level.get(r)!)!).push(r);
  const used = new Set(raw.map(r => r.ref.toUpperCase())),
    cnt = new Map<string, number>(),
    refFor = (r: Raw) => {
      // a design's own reference numbers are kept as they are, so a part can be found by its number
      if (keepRefs && r.ref) return r.ref;
      const pre = KIND[r.kind]?.pre ?? 'U',
        match = /(\d+)/.exec(r.ref);
      if (match) return pre + match[1];
      let k = cnt.get(pre) ?? 1;
      while (used.has(pre + k)) k++;
      cnt.set(pre, k + 1);
      used.add(pre + k);
      return pre + k;
    };
  const refs = new Map<Raw, string>();
  for (const r of raw) refs.set(r, refFor(r));
  const parts = new Map<Raw, CPart>();
  let x = 0;
  for (const L of [...cols.keys()].sort((a, b) => a - b)) {
    const l = cols.get(L)!;
    l.forEach((r, i) => {
      const tube = /^(triode|pentode|tdiode)$/.test(r.kind),
        vert =
          !tube &&
          Object.keys(r.pins).length === 2 &&
          !/^(dc|sig|spk)$/.test(r.kind) &&
          Object.values(r.pins).some(isGnd);
      const part: CPart = {
        id: id(),
        kind: r.kind,
        ref: refs.get(r)!,
        value: r.value,
        unit: r.unit,
        ...(r.data ? { data: r.data } : {}),
        ...(r.sym ? { sym: r.sym } : {}),
        ...(r.mpn ? { mpn: r.mpn } : {}),
        ...(r.sheet ? { sheet: r.sheet } : {}),
        ...(r.pinNo ? { pinNo: r.pinNo } : {}),
        ...(r.contacts ? { contacts: r.contacts } : {}),
        ...(r.sections ? { sections: r.sections } : {}),
        x,
        y: i * 11 - (l.length - 1) * 5.5,
        r: vert ? 90 : 0,
        p3: [0, 0, 0],
        r3: 0,
      };
      part.y = Math.round(part.y);
      parts.set(r, part);
    });
    x += cols.get(L)!.some(r => /^(triode|pentode)$/.test(r.kind)) ? 14 : 11;
  }
  // twin triode halves share a reference
  circuit.parts = [...parts.values()];
  const wires: CWire[] = [],
    pinAt = (part: CPart, pin: string) => {
      const q = KIND[part.kind].pins[pin],
        r = part.r === 90 ? [-q[1], q[0]] : q;
      return [part.x + r[0], part.y + r[1]];
    };
  const groups = new Map<string, { p: CPart; pin: string }[]>();
  for (const [r, p] of parts)
    for (const [pin, net] of Object.entries(r.pins)) {
      if (!(pin in KIND[p.kind].pins)) continue;
      if (isGnd(net)) {
        const [gx, gy] = pinAt(p, pin),
          part: CPart = { id: id(), kind: 'gnd', ref: 'GND', value: '', x: gx, y: gy + 3, r: 0, p3: [0, 0, 0], r3: 0 };
        circuit.parts.push(part);
        wires.push({ id: id(), a: { part: p.id, pin }, b: { part: part.id, pin: 'g' }, net: 'GND' });
      } else (groups.get(net) ?? groups.set(net, []).get(net)!).push({ p, pin });
    }
  for (const [net, l] of groups) {
    l.sort((a, b) => pinAt(a.p, a.pin)[0] - pinAt(b.p, b.pin)[0] || pinAt(a.p, a.pin)[1] - pinAt(b.p, b.pin)[1]);
    for (let i = 1; i < l.length; i++)
      wires.push({ id: id(), a: { part: l[i - 1].p.id, pin: l[i - 1].pin }, b: { part: l[i].p.id, pin: l[i].pin }, net });
  }
  circuit.wires = wires;
  circuit.follow = true;
  circuit.parts = circuit.parts.map(part => ({ ...part, p3: [part.x * 3, -part.y * 3, 0], r3: (360 - part.r) % 360 }));
  if (!raw.length) warn.push('No parts were found in that file.');
  return { c: circuit, warn };
}

// ---------- KiCad schematics (.kicad_sch): connectivity worked out from the drawing itself ----------
/** Reads a KiCad 6–9 schematic sheet into the same form as a KiCad netlist export: every part, and which pins share a net. */
export function kicadSchToNetlist(text: string): { netlist: string; warn: string[] } {
  const warn: string[] = [],
    root = sexpr(text) as SX[],
    num = (x: SX | undefined) => (typeof x === 'string' ? parseFloat(x) : 0),
    K = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  // pins of each library symbol, by unit (unit 0 = common to every unit)
  const lib = new Map<string, { unit: number; num: string; x: number; y: number }[]>();
  for (const s of kids(kids(root, 'lib_symbols')[0] ?? [], 'symbol')) {
    const name = String(s[1]),
      pins: { unit: number; num: string; x: number; y: number }[] = [];
    const walk = (x: SX[], unit: number) => {
      for (const k of kids(x, 'pin')) {
        const at = kids(k, 'at')[0],
          n = val(k, 'number');
        if (at) pins.push({ unit, num: n, x: num(at[1]), y: num(at[2]) });
      }
      for (const sub of kids(x, 'symbol')) {
        const match = /_(\d+)_(\d+)$/.exec(String(sub[1]));
        walk(sub, match ? +match[1] : unit);
      }
    };
    walk(s, 0);
    lib.set(name, pins);
  }
  // union-find over points on the sheet
  const par = new Map<string, string>(),
    find = (a: string): string => {
      let r = a;
      while (par.get(r) !== r) r = par.get(r)!;
      let x = a;
      while (par.get(x) !== r) {
        const n = par.get(x)!;
        par.set(x, r);
        x = n;
      }
      return r;
    },
    add = (k: string) => {
      if (!par.has(k)) par.set(k, k);
      return k;
    },
    join = (a: string, b: string) => {
      par.set(find(add(a)), find(add(b)));
    };
  const wires: [number, number, number, number][] = [];
  for (const w of [...kids(root, 'wire'), ...kids(root, 'bus')]) {
    const p = kids(kids(w, 'pts')[0] ?? [], 'xy');
    if (p.length >= 2) {
      const a = [num(p[0][1]), num(p[0][2])],
        b = [num(p[p.length - 1][1]), num(p[p.length - 1][2])];
      wires.push([a[0], a[1], b[0], b[1]]);
      join(K(a[0], a[1]), K(b[0], b[1]));
    }
  }
  const named = new Map<string, string[]>();
  const nameAt = (name: string, x: number, y: number) => {
    const k = add(K(x, y));
    named.set(name, [...(named.get(name) ?? []), k]);
  };
  for (const tag of ['label', 'global_label', 'hierarchical_label'])
    for (const l of kids(root, tag)) {
      const at = kids(l, 'at')[0];
      if (at) nameAt(String(l[1]), num(at[1]), num(at[2]));
    }
  for (const j of kids(root, 'junction')) {
    const at = kids(j, 'at')[0];
    if (at) add(K(num(at[1]), num(at[2])));
  }
  // place each symbol's pins: library Y points up, the sheet's points down; try both orders of rotate and mirror, keep the one whose pins land on the drawing
  type Pl = { ref: string; value: string; part: string; pins: { num: string; k: string }[]; power: boolean };
  const placed: Pl[] = [],
    anchors = () => new Set(par.keys());
  const syms = kids(root, 'symbol');
  let seen = anchors();
  for (const s of syms) {
    const id = val(s, 'lib_id'),
      at = kids(s, 'at')[0],
      unit = num(kids(s, 'unit')[0]?.[1]) || 1,
      mir = val(s, 'mirror'),
      props = new Map(kids(s, 'property').map(p => [String(p[1]), String(p[2] ?? '')]));
    let ref = props.get('Reference') ?? '';
    const inst = kids(kids(s, 'instances')[0] ?? [], 'project')
      .flatMap(p => kids(p, 'path'))
      .map(p => val(p, 'reference'))
      .find(Boolean);
    if (inst && (!ref || /\?$/.test(ref))) ref = inst;
    const pins = (lib.get(id) ?? []).filter(p => p.unit === 0 || p.unit === unit);
    if (!at || !pins.length) continue;
    const x0 = num(at[1]),
      y0 = num(at[2]),
      th = (num(at[3]) * Math.PI) / 180,
      c = Math.round(Math.cos(th)),
      sn = Math.round(Math.sin(th));
    const place = (order: 0 | 1) =>
      pins.map(p => {
        let x = p.x,
          y = -p.y;
        const m = () => {
            if (mir === 'x') y = -y;
            else if (mir === 'y') x = -x;
          },
          r = () => {
            const nx = x * c + y * sn,
              ny = -x * sn + y * c;
            x = nx;
            y = ny;
          };
        if (order) {
          m();
          r();
        } else {
          r();
          m();
        }
        return { num: p.num, k: K(x0 + x, y0 + y) };
      });
    const a = place(0),
      b = place(1),
      score = (l: { k: string }[]) => l.filter(p => seen.has(p.k) || onWire(p.k)).length,
      pick = score(b) > score(a) ? b : a;
    placed.push({
      ref,
      value: props.get('Value') ?? '',
      part: id.split(':').pop() ?? id,
      pins: pick,
      power: id.startsWith('power:') || ref.startsWith('#'),
    });
  }
  function onWire(k: string) {
    const [x, y] = k.split(',').map(v => +v / 100);
    return wires.some(
      ([x1, y1, x2, y2]) =>
        Math.abs((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) < 0.01 * Math.hypot(x2 - x1, y2 - y1) &&
        x >= Math.min(x1, x2) - 0.01 &&
        x <= Math.max(x1, x2) + 0.01 &&
        y >= Math.min(y1, y2) - 0.01 &&
        y <= Math.max(y1, y2) + 0.01,
    );
  }
  for (const p of placed) for (const q of p.pins) add(q.k);
  // anything lying along a wire joins it: pins, labels, other wires' ends
  seen = anchors();
  for (const k of seen) {
    const [x, y] = k.split(',').map(v => +v / 100);
    for (const [x1, y1, x2, y2] of wires) {
      const L = Math.hypot(x2 - x1, y2 - y1);
      if (
        L &&
        Math.abs((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) < 0.01 * L &&
        x >= Math.min(x1, x2) - 0.01 &&
        x <= Math.max(x1, x2) + 0.01 &&
        y >= Math.min(y1, y2) - 0.01 &&
        y <= Math.max(y1, y2) + 0.01
      )
        join(k, K(x1, y1));
    }
  }
  // power symbols name their net by value; labels by text; the same name anywhere is one net
  for (const p of placed)
    if (p.power)
      for (const q of p.pins) nameAt(p.value || p.part, ...(q.k.split(',').map(v => +v / 100) as [number, number]));
  for (const ks of named.values()) for (const k of ks.slice(1)) join(ks[0], k);
  const netName = new Map<string, string>();
  for (const [name, ks] of named) {
    const r = find(ks[0]);
    if (!netName.has(r) || /^gnd/i.test(name)) netName.set(r, name);
  }
  let n = 0;
  const nameOf = (k: string) => {
    const r = find(k);
    if (!netName.has(r)) netName.set(r, `N${++n}`);
    return netName.get(r)!;
  };
  const comps = new Map<string, { value: string; part: string; pins: Map<string, string> }>();
  let floating = 0;
  for (const p of placed) {
    if (p.power || !p.ref) continue;
    const c = comps.get(p.ref) ?? { value: p.value, part: p.part, pins: new Map() };
    for (const q of p.pins) {
      const touches = [...par.keys()].some(k => k !== q.k && find(k) === find(q.k));
      if (!touches) {
        floating++;
        continue;
      }
      c.pins.set(q.num, nameOf(q.k));
    }
    comps.set(p.ref, c);
  }
  if (floating) warn.push(`${floating} pin${floating > 1 ? 's' : ''} in the drawing touch nothing.`);
  const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`,
    byNet = new Map<string, string[]>();
  // a power symbol named for a voltage (+250V, B+ 300V, -45V) brings its own supply to ground, so the sheet runs as drawn
  const names = [...new Set(netName.values())],
    gndNet = names.find(n => /^(gnd|gnda|0)$/i.test(n)) ?? names.find(n => /^(earth|chassis)$/i.test(n));
  let bn = 1 + Math.max(0, ...[...comps.keys()].map(r => (/^BT?(\d+)$/.test(r) ? +r.replace(/\D/g, '') : 0)));
  if (gndNet)
    for (const [name] of named) {
      const match = /^([+-])?\s*(?:B\+\s*)?(\d+(?:\.\d+)?)\s*V(?:DC)?$/i.exec(name.trim());
      if (!match || !placed.some(p => p.power && (p.value || p.part) === name)) continue;
      const v = +match[2] * (match[1] === '-' ? -1 : 1),
        ref = `BT${bn++}`;
      comps.set(ref, {
        value: `${Math.abs(v)}V`,
        part: 'Battery',
        pins: new Map(
          v >= 0
            ? [
                ['1', name],
                ['2', gndNet],
              ]
            : [
                ['1', gndNet],
                ['2', name],
              ],
        ),
      });
      warn.push(`Added a ${Math.abs(v)} V supply for the ${name} power symbol.`);
    }
  for (const [ref, c] of comps)
    for (const [pin, net] of c.pins)
      byNet.set(net, [...(byNet.get(net) ?? []), `(node (ref ${q(ref)}) (pin ${q(pin)}))`]);
  const netlist = `(export (version "E") (components ${[...comps].map(([ref, c]) => `(comp (ref ${q(ref)}) (value ${q(c.value)}) (libsource (part ${q(c.part)})))`).join(' ')}) (nets ${[...byNet].map(([name, nodes], i) => `(net (code "${i + 1}") (name ${q(name)}) ${nodes.join(' ')})`).join(' ')}))`;
  if (kids(root, 'sheet').length)
    warn.push('This sheet links to other sheets; only this one was read. Open each sheet file to bring in the rest.');
  return { netlist, warn };
}
