// T3.5 harness: board 27 brought in whole from its netlist, with its own supply, every part simulated from its data.
// Data: the public data-sheet table that ships with FurForm, the maker's LM13700 model from the owner's data batch,
// and, where neither has what a model needs, the owner's reference deck O1's generic models (labelled so). The
// panel, the lamps and the 24 V input are outside the board: those come from O1's own external elements (switch
// positions as 0.1 ohm links, the loads on the outputs, the timed control sources), placed on the board's nets of
// the same names. Only for tests: none of it goes in the repository.
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { useKinds, MYK, type Circuit, type CPart, type MyKind } from '../src/shared/circuit';
import { importNetlist } from '../src/shared/netimport';
import { missing, resolve, type Library } from '../src/shared/partdata';
import { readSpecs, specLibrary, type SpecRow } from '../src/shared/specs';
import SPECS from '../src/shared/specs/part-values.json';
import { Sim } from '../src/shared/sim';

export interface Board27 {
  c: Circuit;
  sim: Sim;
  /** every value given here that isn't a data-sheet or maker value, with why */
  generic: string[];
  /** O1's elements placed outside the board, and those left out because the board makes them itself */
  external: string[];
  replaced: string[];
  /** a solver node by net name */
  net: (name: string) => number;
  /** the supplies O1 fixes and the board makes itself: net and O1's value */
  supplies: [string, number][];
  /** the nets O1's own run writes out */
  outputs: string[];
}

const isTube = (n: string) => (/^12A[XUT]7|^ECC8[1-3]/i.test(n) ? ('triode' as const) : null);

export function board27(H: string, D: string): Board27 {
  const netText = readFileSync(join(H, 'netlists', '27-one-tube-oscillator.net'), 'utf8'),
    o1Path = join(H, 'reference-circuits', '4-one-tube-oscillator', 'O1-whole-story-15-seconds.cir'),
    o1 = readFileSync(o1Path, 'utf8');
  const r = importNetlist(netText, isTube),
    c = r.c;
  useKinds(c.kinds);
  const generic: string[] = [],
    replaced: string[] = [];
  // ---- the library: shipped data-sheet values, then models
  const lib: Library = { ...specLibrary(SPECS as SpecRow[]).lib };
  const put = (k: string, key: string, v: number | string, src: string) => {
    lib[k] = { ...(lib[k] ?? {}), [key]: { v, src } };
  };
  const card = (name: string) => {
    const m = new RegExp(`^\\.model\\s+${name}\\s.*$`, 'im').exec(o1);
    if (!m) throw new Error(`O1 has no .model ${name}`);
    return m[0];
  };
  const GEN = "generic: the owner's reference deck O1";
  for (const [k, name, why] of [
    ['bjt|2N3904', 'Q3904', ''],
    ['bjt|2N3906', 'Q3906', ''],
    ['bjt|BD139', 'Q139', ''],
    ['bjt|BD140', 'Q140', ''],
    ['bjt|2N5551', 'Q3904', ', its 2N3904 model standing in (O1 has no 2N5551; its maker model is only a link)'],
    ['jfet|J113', 'NJQ201', ''],
    ['diode|1N4148', 'D4148', ''],
    ['diode|1N4937', 'D4937', ''],
    ['diode|1N5822', 'DS', ''],
    ['diode|1N4740A', 'DZD401', ''],
  ] as const) {
    put(k, 'model', card(name), GEN + why);
    generic.push(`${k.split('|')[1]}: model ${name} from O1${why}`);
  }
  // zeners O1 has no model for: breakdown through the data sheet's Vz at Izt, RS its Zzt, IS as O1's zeners
  const rows = readSpecs(readFileSync(join(D, 'tables', 'board-27-part-values.csv'), 'utf8'));
  for (const pn of ['1N4733A', '1N4735A', '1N4754A']) {
    const vz = rows.find(x => x.part === pn && x.quantity === 'Vz')!,
      zz = rows.find(x => x.part === pn && x.quantity === 'Zzt')!,
      izt = /Izt=([\d.]+)\s*mA/.exec(vz.condition)![1];
    put(`diode|${pn}`, 'model', `.model DZ${pn} D(IS=1e-14 BV=${vz.typical} IBV=${+izt / 1e3} RS=${zz.max})`, `calculated: BV and IBV from Vz at Izt, RS from the largest Zzt; data sheet: ${vz.source}; IS generic as O1's zeners`);
    generic.push(`${pn}: IS=1e-14 as O1's zeners (BV ${vz.typical} V at ${izt} mA and RS ${zz.max} ohm from the data sheet)`);
  }
  if (process.env.OTA === 'maker')
    put('ota|LM13700', 'model', readFileSync(join(D, 'models', 'LM13700.MOD'), 'utf8'), "maker model: National Semiconductor's LM13700.MOD, from the owner's data batch");
  else {
    // O1's own half-OTA, in the nine-pin order of the maker's model (its buffers left out, as O1 has them)
    const half = /^\.subckt HALFOTA [\s\S]*?^\.ends\s*$/im.exec(o1)![0];
    put('ota|LM13700', 'model', `${half}\n.subckt FFHALF abc db p m o vm bin bout vp\nX1 p m db abc o vm HALFOTA\n.ends\n`, `${GEN} (its HALFOTA)`);
    generic.push("LM13700: O1's HALFOTA, as in the reference (the maker's LM13700.MOD doesn't settle in this board yet)");
  }
  // values no data sheet in the table gives
  put('comp|LM393', 'tresp', 0.3e-6 * Math.LN2 * 1e6, `${GEN} (its comparator's 1 kohm, 300 pF lag)`);
  generic.push("LM393 response time: 0.21 us, O1's comparator lag (1 kohm, 300 pF); the table has none");
  put('logic|CD4001B', 'vil', (6 / 12.45) * 100, `${GEN} (its gates switch at 6 V of 12.45 V)`);
  put('logic|CD4001B', 'vih', (6 / 12.45) * 100, `${GEN} (its gates switch at 6 V of 12.45 V)`);
  put('logic|CD4001B', 'rout', 500, `${GEN} (its gates' 500 ohm)`);
  generic.push("CD4001B input threshold 6 V and output resistance 500 ohm, as O1's gates; the table has neither");
  put('t555|ICM7555', 'rcv', 100, 'generic: assumed; the data sheet gives no control-pin resistance');
  generic.push('ICM7555 control-pin resistance: 100 kohm assumed; no data sheet gives it');
  put('reg|LM317T', 'vdo', 2, 'generic: assumed; the table gives no dropout');
  generic.push('LM317T dropout: 2 V assumed; the table gives none (it never limits here: 24 V in, 12.45 V out)');
  // electrolytics: no part numbers in the design, so no data sheet; O1's capacitors are ideal
  put('ecap|*', 'ileak', 0, `${GEN} (its capacitors have no leakage)`);
  put('ecap|*', 'vleak', 1, `${GEN} (no leakage, so the test voltage is immaterial)`);
  generic.push("Electrolytic capacitors: no leakage, as O1's; the design names no capacitor part numbers");
  // the two offset trimmers: at the middle, as O1 has them (two 50 kohm halves)
  put('pot|*', 'tap50', 50, `${GEN} (its trimmers are two equal halves)`);
  for (const p of c.parts) if (p.kind === 'pot') p.knob = 0.5;
  generic.push("Offset trimmers RV401 and RV402: at the middle, as O1's 50k/50k");
  // ---- the tube: O1's own tube formula for both halves (the reference's Koren numbers and grid current)
  const tg = /^\.subckt TG [\s\S]*?^\.ends\s*$/im.exec(o1)![0];
  const tgKind: MyKind = {
    name: '12AU7 half (O1 formula)',
    pre: 'V',
    val: '',
    pins: ['a', 'g', 'k'],
    acts: 'spice',
    shape: 'box',
    size: [6, 6, 6],
    color: '#888',
    spice: { text: `${tg}\nX1 a g k TG MU=21.5 EX=1.3 KG1=1180 KP=84 KVB=300\n`, ports: ['a', 'g', 'k'], from: 'O1 (generic)' },
  };
  c.kinds = { ...(c.kinds ?? {}), 'my-tg': tgKind };
  for (const p of c.parts)
    if (p.kind === 'triode') {
      p.kind = 'my-tg';
      replaced.push(`${p.ref}${p.unit ?? ''}: O1's TG formula`);
    }
  generic.push("12AU7 halves: O1's Koren formula (MU 21.5, EX 1.3, KG1 1180, KP 84, KVB 300) with its grid current");
  // for finding a difference's cause: the op-amps as O1's generic OPH instead of from their data (OPAMP=o1)
  if (process.env.OPAMP === 'o1') {
    const oph = /^\.subckt OPH [\s\S]*?^\.ends\s*$/im.exec(readFileSync(join(H, 'reference-circuits', 'models.inc'), 'utf8'))![0];
    for (const [id, k] of Object.entries(c.kinds ?? {}))
      if (k.chip?.family === 'opamp') {
        const ch = k.chip,
          pins = k.pins,
          n = (pin: string) => `n${pins.indexOf(pin)}`;
        const text = `${oph}\n${ch.units.map((u, i) => `X${i} ${n(u['+'])} ${n(u['-'])} ${n(u.out)} ${n(ch.shared['V+'])} ${n(ch.shared['V-'])} OPH GBW=3e6 HP=1.5 HN=1.5 SR=13e6`).join('\n')}\n`;
        c.kinds![id] = { ...k, acts: 'spice', spice: { text, ports: pins.map((_, i) => `n${i}`), from: 'O1 (generic OPH)' } };
        replaced.push(`${k.name}: O1's OPH (GBW 3 MHz, SR 13 V/µs, 1.5 V headroom, no offset)`);
      }
  }
  // ---- nets by name: a pin on each, from the netlist
  const netOf = new Map<string, { ref: string; pin: string }>();
  {
    const nets = netText.slice(netText.indexOf('(nets'));
    for (const m of nets.matchAll(/\(net \(code "?\d+"?\) \(name "([^"]*)"\)([\s\S]*?)(?=\(net \(code|$)/g)) {
      const node = /\(node \(ref "([^"]+)"\) \(pin "([^"]+)"\)/.exec(m[2]);
      if (node) netOf.set(m[1].replace(/^\//, '').toLowerCase(), { ref: node[1], pin: node[2] });
    }
  }
  // the board part and pin name for a netlist (ref, pin number)
  const endOf = (ref: string, pinNo: string): { part: string; pin: string } | null => {
    for (const p of c.parts.filter(q => q.ref === ref)) {
      const my = MYK[p.kind];
      if (p.pinNo) {
        const role = Object.entries(p.pinNo).find(([, n]) => n === pinNo)?.[0];
        if (role) return { part: p.id, pin: role };
      } else if (my?.pins.includes(pinNo)) return { part: p.id, pin: pinNo };
    }
    return null;
  };
  // ---- O1's elements outside the board
  const refs = new Set(c.parts.map(p => p.ref));
  const lines = o1.split('\n'),
    keep: string[] = [],
    external: string[] = [],
    ports = new Set<string>();
  let inSub = 0,
    inCtl = false;
  // O1's fixed supplies: voltage sources from a net to ground with a plain value, on nets the board drives itself
  const fixed: [string, number][] = [];
  for (const l of lines) {
    const t = l.trim();
    if (/^\.subckt/i.test(t)) inSub++;
    if (/^\.ends/i.test(t)) {
      inSub--;
      continue;
    }
    if (/^\.control/i.test(t)) inCtl = true;
    if (/^\.endc/i.test(t)) {
      inCtl = false;
      continue;
    }
    if (inSub || inCtl || !t || t.startsWith('*') || /^\.(include|end)\b/i.test(t)) continue;
    if (/^\.model/i.test(t)) {
      keep.push(t);
      continue;
    }
    const name = t.split(/\s+/)[0];
    // a board part: O1 names it with its type letter before the board's reference (RR301 is R301, XU2010 is U201)
    const guess = [name.slice(1), name.slice(1).replace(/\d$/, ''), name.slice(1).replace(/[a-z]$/, ''), name.slice(1, -1)].find(g => refs.has(g.toUpperCase()));
    if (guess || /^RV201h$/i.test(name) || /^BU50/i.test(name) || /^[RC]U502y/i.test(name)) continue;
    const sv = /^v\S*\s+(\S+)\s+0\s+(?:dc\s+)?([-+]?[\d.]+)\s*$/i.exec(t);
    if (sv && netOf.has(sv[1].toLowerCase()) && +sv[2] !== 0) {
      fixed.push([sv[1].toLowerCase(), +sv[2]]);
      external.push(`${name}: left out, the board makes this supply itself`);
      continue;
    }
    keep.push(t);
    external.push(t);
    const tk = t.split(/\s+/),
      nn = /^[rcldvisw]/i.test(name) ? (name[0].toLowerCase() === 's' ? 4 : 2) : 0;
    for (const n of tk.slice(1, 1 + nn)) if (n !== '0' && netOf.has(n.toLowerCase())) ports.add(n.toLowerCase());
  }
  // nets to read (a 1e15 ohm tap, far below the solver's own 1e-12 S on every node)
  const outputs = (/^\s*wrdata\s+\S+\s+(.*)$/im.exec(o1)?.[1] ?? '').match(/v\(([^)]+)\)/gi)?.map(x => x.slice(2, -1).toLowerCase()) ?? [];
  for (const n of [...fixed.map(f => f[0]), ...outputs])
    if (netOf.has(n)) {
      keep.push(`RWATCH_${n} ${n} 0 1e15`);
      ports.add(n);
    }
  // the 24 V input on J101 (plus on V24_IN, minus on ground)
  keep.push(process.env.VIN ?? 'VIN24 v24_in 0 24');
  ports.add('v24_in');
  external.push('VIN24 v24_in 0 24: the board\'s 24 V input on J101');
  const portList = [...ports];
  const hk: MyKind = {
    name: 'Outside board 27 (from O1)',
    pre: 'X',
    val: '',
    pins: portList,
    acts: 'spice',
    shape: 'box',
    size: [6, 6, 6],
    color: '#888',
    spice: { text: keep.join('\n') + '\n', ports: portList, from: 'O1' },
  };
  c.kinds['my-outside'] = hk;
  const hp: CPart = { id: 'outside', kind: 'my-outside', ref: 'X900', value: '', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 };
  c.parts.push(hp);
  for (const n of portList) {
    const at = netOf.get(n)!,
      e = endOf(at.ref, at.pin);
    if (!e) throw new Error(`no board pin found for net ${n} (${at.ref}.${at.pin})`);
    c.wires.push({ id: `w-out-${n}`, a: { part: 'outside', pin: n }, b: e });
  }
  // for finding faults: families or references to leave out (FURFORM_DROP=ota,comp or =U401)
  const drop = new Set((process.env.FURFORM_DROP ?? '').split(',').filter(Boolean));
  if (drop.size)
    c.parts = c.parts.filter(p => !drop.has(c.kinds?.[p.kind]?.chip?.family ?? '') && !drop.has(p.ref) && !drop.has(p.kind));
  useKinds(c.kinds);
  const need = missing(c, ['sim'], lib, p => ({ inValue: k => new RegExp(`\\d\\s*${k}\\b`).test(p.value.replace(/^\\S+/, '')) }));
  if (need.length) {
    const by = new Map<string, string[]>();
    for (const m of need) {
      const k = `${m.part?.kind}|${m.def.key}`;
      (by.get(k) ?? by.set(k, []).get(k)!).push(`${m.part?.ref}${m.part?.unit ?? ''} ${m.part?.value}`);
    }
    const e = new Error(`board 27 still needs ${need.length} values:\n` + [...by].map(([k, v]) => `  ${k}: ${v.length} (${v.slice(0, 4).join(', ')})`).join('\n'));
    (e as Error & { need: typeof need }).need = need;
    throw e;
  }
  const sim = new Sim({ c, tubes: {}, data: resolve(c, lib) });
  const net = (name: string) => {
    const at = netOf.get(name.toLowerCase());
    if (!at) return -1;
    const e = endOf(at.ref, at.pin);
    return e ? sim.nodeIndex(e) : -1;
  };
  return { c, sim, generic, external, replaced, net, supplies: fixed, outputs };
}
export { dirname };
