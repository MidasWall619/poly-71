// The tube synthesizer's pass-or-fail tests (prompt "simulate the tube synthesizer"), stage by stage.
// Reference decks and netlists come from the owner's handoff package; set SYNTH to its folder (default test/synth/).
// Expected numbers are ngspice's on the same decks with generic models: they show two simulators agree, not that the
// hardware will.
import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { importNetlist } from '../src/shared/netimport';
import { applyPinTable, csvRows } from '../src/shared/pintables';
import { parseVal, isZener, nets, KIND, MYK, useKinds, type Circuit, type CPart, type End } from '../src/shared/circuit';
import { readDeck } from '../src/shared/spice/deck';
import { runControl } from '../src/shared/spice/control';
import { bOverA, frequency, peak, thd, worstStep, type O1Run } from './o1check';
import { board27 } from './board27';
import { readdirSync } from 'fs';
import { resolve } from '../src/shared/partdata';
import { Sim } from '../src/shared/sim';

const H = process.env.SYNTH ?? join(process.cwd(), 'test', 'synth'),
  /** the owner's data batches (pin tables, part data), kept out of the repository like the design */
  D = process.env.SYNTH_DATA ?? join(process.cwd(), 'test', 'synth-data');
let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, got: unknown = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '  ok  ' : 'FAIL  '} ${name}${got !== '' ? `  (${typeof got === 'number' ? +got.toPrecision(6) : got})` : ''}`);
};
const isTube = (n: string) => (/^12A[XUT]7|^ECC8[1-3]/i.test(n) ? ('triode' as const) : null);
const deck = (rel: string) => importNetlist(readFileSync(join(H, rel), 'utf8'), isTube);
/** A deck from the package with its includes put in, as one SPICE part, run with its own .control lines. */
function inline(p: string): string {
  return readFileSync(p, 'utf8').replace(/^\s*\.include\s+(\S+).*$/gim, (_, f: string) => inline(join(dirname(p), f.replace(/^["']|["']$/g, ''))));
}
function deckRun(rel: string) {
  return deckRunWith(rel);
}
function deckRunWith(rel: string, record?: string[], atZero = false) {
  const p = join(H, 'reference-circuits', rel),
    text = inline(p),
    kinds: Circuit['kinds'] = {
      'my-deck': { name: 'deck', pre: 'X', val: '', pins: [], acts: 'spice', shape: 'box', size: [10, 10, 10], color: '#888', spice: { text, ports: [], from: rel } },
    };
  useKinds(kinds);
  const c = { parts: [{ id: 'd1', kind: 'my-deck', ref: 'X1', value: '', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 }], wires: [], board: 'turret', follow: true, at: [0, 0, 0], kinds } as unknown as Circuit;
  const s = new Sim({ c, tubes: {}, data: resolve(c, {}) });
  const lines = readDeck(text).control.map(l => (atZero && /^\s*tran\b/i.test(l) && !/\buic\b/i.test(l) ? l + ' uic' : l));
  return runControl(s, s.decks.get('d1')!, lines, record ? { record } : {});
}
/** Operating point of a circuit, from the data on its own parts only (no library). */
function op(c: Circuit) {
  const s = new Sim({ c, tubes: {}, data: resolve(c, {}) }),
    r = s.op(),
    v = (end: End) => {
      const i = s.nodeIndex(end);
      return i < 0 ? 0 : r.nodes[(s as unknown as { roots: string[] }).roots[i]].mean;
    };
  return { r, v };
}

if (!existsSync(join(H, 'reference-circuits'))) {
  console.log(`synth: the handoff package isn't at ${H}; set SYNTH to its folder. Skipped.`);
  process.exit(0);
}

// ---------- Stage 0 ----------
{
  // T0.2: values that carry a rating, a material or a letter for the decimal point
  const want: [string, number][] = [
    ['1 1W', 1],
    ['10 5W', 10],
    ['470 1W', 470],
    ['680 2W', 680],
    ['10 3W wirewound', 10],
    ['0.15 1W', 0.15],
    ['4R7', 4.7],
    ['2k2', 2200],
    ['2.49M', 2.49e6],
    ['1000u 35V', 1000e-6],
    ['100n film', 100e-9],
  ];
  const bad = want.filter(([s, x]) => Math.abs(parseVal(s) - x) > x * 1e-9);
  ok('T0.2 values read without their ratings', !bad.length, bad.map(([s]) => `${s} → ${parseVal(s)}`).join(', ') || 'all 11');
  ok('T0.2 "SELECT" is not a number', Number.isNaN(parseVal('SELECT')));
}
{
  // T0.3: B1, 24 V through 1k into a 12 V zener, with the deck's own generic model
  const im = deck('reference-circuits/1-basics/B1-zener-clamp.cir'),
    d = im.c.parts.find(p => p.kind === 'diode')!;
  ok('T0.3 the deck\'s model makes D1 a zener', isZener(d) && d.data?.bv?.v === 12, d.data?.bv?.src);
  ok('T0.3 no control lines read as parts', !im.warn.some(w => /\b[OP] elements/.test(w)), im.warn.join('; '));
  const { v } = op(im.c);
  const k = v({ part: d.id, pin: 'k' });
  ok('T0.3 B1 zener clamp 12.11 V within 0.1 V', Math.abs(k - 12.11) <= 0.1, k);
}
{
  // T0.4: B2, two equal resistors, the first written "1 1W"
  const im = deck('reference-circuits/1-basics/B2-wattage-value.cir'),
    r1 = im.c.parts.find(p => p.kind === 'res')!;
  r1.value = '1 1W';
  const { v } = op(im.c);
  const m = v({ part: r1.id, pin: r1.pins === undefined ? 'b' : 'b' });
  ok('T0.4 B2 middle 12.000 V within 0.01 V', Math.abs(m - 12) <= 0.01, m);
}
{
  // T0.5: GND and CHASSIS, not joined, with 1 V between them
  const text = `(export (version "E")
  (components
    (comp (ref "BT1") (value "24V") (libsource (lib "Device") (part "Battery")))
    (comp (ref "R1") (value "1k") (libsource (lib "Device") (part "R")))
    (comp (ref "BT2") (value "1V") (libsource (lib "Device") (part "Battery")))
    (comp (ref "R2") (value "10k") (libsource (lib "Device") (part "R"))))
  (nets
    (net (code "1") (name "GND") (node (ref "BT1") (pin "2")) (node (ref "R1") (pin "2")) (node (ref "BT2") (pin "2")))
    (net (code "2") (name "V24") (node (ref "BT1") (pin "1")) (node (ref "R1") (pin "1")))
    (net (code "3") (name "CHASSIS") (node (ref "BT2") (pin "1")) (node (ref "R2") (pin "1")) (node (ref "R2") (pin "2")))))`;
  const im = importNetlist(text, isTube);
  for (const p of im.c.parts) if (p.kind === 'dc') p.data = { rsrc: { v: 0, src: 'test: ideal source' } };
  const bt2 = im.c.parts.find(p => p.ref === 'BT2')!,
    r2 = im.c.parts.find(p => p.ref === 'R2')!;
  ok('T0.5 the case metal stays a net of its own', !!r2 && im.warn.some(w => /CHASSIS.*kept as a net of its own/.test(w)));
  const { v } = op(im.c);
  const vc = v({ part: bt2.id, pin: '+' }),
    vg = v({ part: bt2.id, pin: '−' });
  ok('T0.5 1 V remains between CHASSIS and GND', Math.abs(vc - vg - 1) < 1e-3 && Math.abs(vg) < 1e-6, vc - vg);
}

{
  // T0.1: every netlist, every part and pin. Each file net must still be one net, and no two file nets may merge
  // (circuit grounds GND, GNDA, AGND and DGND are one ground on purpose and count as one).
  const files = readdirSync(join(H, 'netlists')).filter(f => f.endsWith('.net')),
    gndName = /^\/?(0|GND|GNDA|GNDD|AGND|DGND)$/i;
  let allParts = 0,
    model = 0,
    nomodel = 0,
    points = 0,
    worst = '';
  for (const f of files) {
    const text = readFileSync(join(H, 'netlists', f), 'utf8');
    const refs = [...text.matchAll(/\(comp \(ref "([^"]+)"\)/g)].map(m => m[1]);
    const fileNets = [...text.matchAll(/\(net \(code "\d+"\) \(name "([^"]*)"\)[^\n]*\n((?:\s+\(node[^\n]*\n?)*)/g)].map(m => ({
      name: m[1],
      nodes: [...m[2].matchAll(/\(ref "([^"]+)"\) \(pin "([^"]+)"\)/g)].map(n => `${n[1]}.${n[2]}`),
    }));
    const im = importNetlist(text, isTube),
      rep = im.report!;
    const map = new Map<string, string>();
    for (const part of im.c.parts) {
      if (part.kind === 'gnd') continue;
      for (const pin of Object.keys(KIND[part.kind]?.pins ?? {})) map.set(`${part.ref}.${part.pinNo?.[pin] ?? pin}`, `${part.id}.${pin}`);
    }
    const root = nets(im.c);
    let lost = 0,
      split = 0,
      merged = 0;
    const seen = new Map<string, string>();
    for (const n of fileNets) {
      const keys = n.nodes.map(k => map.get(k));
      lost += keys.filter(k => !k).length;
      if (n.nodes.length < 2) continue;
      const roots = new Set(keys.filter(Boolean).map(k => root.get(k!)));
      if (roots.size > 1) split++;
      const r = [...roots][0]!,
        label = gndName.test(n.name) ? 'GND' : n.name;
      if (seen.has(r) && seen.get(r) !== label) merged++;
      seen.set(r, label);
    }
    const sameCount = rep.parts.length === refs.length && new Set(rep.parts.map(p => p.ref)).size === new Set(refs).size;
    allParts += rep.parts.length;
    model += rep.parts.filter(p => p.as === 'model').length;
    nomodel += rep.parts.filter(p => p.as === 'nomodel').length;
    points += rep.parts.filter(p => p.as === 'point').length;
    if (!sameCount || lost || split || merged)
      worst += ` ${f}: parts ${rep.parts.length}/${refs.length}, lost ${lost}, split ${split}, merged ${merged};`;
  }
  ok(`T0.1 all ${files.length} netlists: every part listed, no pin lost, no net split or merged`, !worst, worst || `${allParts} parts`);
  console.log(`       simulated ${model}, kept without a model ${nomodel}, connection points ${points}`);
}

{
  // T0.6: every switch type in the package, in every position. Each pin is driven in turn through 1k from 1 V, with
  // 1k from every pin to ground; a pin the position joins to the driven one sits at half a volt. The pin tables below
  // are written from each symbol's pin names and description, apart from the importer's code.
  type Table = (fn: Record<string, string>, positions: string[]) => [string, string][][];
  const pinOf = (fn: Record<string, string>, name: string) => Object.keys(fn).find(k => fn[k].toLowerCase() === name)!;
  const TABLES: Record<string, Table> = {
    ROTARY_1P4T: fn => [1, 2, 3, 4].map(k => [[pinOf(fn, 'wiper'), pinOf(fn, `pos_${k}`)]]),
    ROTARY_1P5T: fn => [1, 2, 3, 4, 5].map(k => [[pinOf(fn, 'wiper'), pinOf(fn, `pos_${k}`)]]),
    TOGGLE_DPDT: (fn, pos) => pos.map(t => ['a', 'b'].map(pl => [pinOf(fn, `${pl}_com`), pinOf(fn, `${pl}_${t}`)] as [string, string])),
    THUMBWHEEL_BCD: fn =>
      Array.from({ length: 10 }, (_, d) => [1, 2, 4, 8].filter(b => d & b).map(b => [pinOf(fn, 'c'), pinOf(fn, String(b))] as [string, string])),
    AudioJack2_SwitchT: () => [[['T', 'TN']], []],
  };
  const files = readdirSync(join(H, 'netlists')).filter(f => f.endsWith('.net')),
    found = new Map<string, CPart>(),
    asks = new Map<string, string>();
  for (const f of files) {
    const im = importNetlist(readFileSync(join(H, 'netlists', f), 'utf8'), isTube);
    for (const p of im.c.parts) if (p.sym && (p.contacts || p.kind === 'sw') && !found.has(p.sym)) found.set(p.sym, p);
    for (const r of im.report!.parts) if (r.as === 'nomodel' && /a switch/.test(r.why ?? '')) asks.set(r.sym, r.why!);
  }
  // the pairs a table joins, and every pair joined through them (pins on one common are joined to each other)
  const joinedBy = (pairs: [string, string][]) => {
    const grp = new Map<string, Set<string>>();
    for (const [a, b] of pairs) {
      const g = new Set([...(grp.get(a) ?? [a]), ...(grp.get(b) ?? [b])]);
      for (const x of g) grp.set(x, g);
    }
    const out = new Set<string>();
    for (const g of new Set(grp.values())) for (const a of g) for (const b of g) if (a < b) out.add(`${a}-${b}`);
    return out;
  };
  const closedIn = (sw: CPart, knob: number) => {
    const pins = Object.keys(KIND[sw.kind].pins),
      out = new Set<string>();
    for (const drive of pins) {
      const parts: CPart[] = [{ ...sw, id: 'S', knob, data: { rcon: { v: 0, src: 'test' }, rins: { v: 100, src: 'test' } } }],
        wires: Circuit['wires'] = [],
        P = (id: string, kind: string, value: string, data?: CPart['data']): CPart => ({ id, kind, ref: id, value, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0, data });
      parts.push(P('B', 'dc', '1V', { rsrc: { v: 0, src: 'test' } }), P('G', 'gnd', ''));
      wires.push({ id: 'wb', a: { part: 'B', pin: '−' }, b: { part: 'G', pin: 'g' } });
      for (const pin of pins) {
        parts.push(P('R' + pin, 'res', '1k'));
        wires.push({ id: 'w1' + pin, a: { part: 'R' + pin, pin: 'a' }, b: { part: 'S', pin } });
        wires.push({ id: 'w2' + pin, a: { part: 'R' + pin, pin: 'b' }, b: pin === drive ? { part: 'B', pin: '+' } : { part: 'G', pin: 'g' } });
      }
      const c: Circuit = { parts, wires, board: 'turret', follow: true, at: [0, 0, 0], kinds: { [sw.kind]: MYK[sw.kind] } };
      if (!sw.kind.startsWith('my-')) delete c.kinds;
      const { v } = op(c);
      // open contacts leak through 100 MΩ, about 10 µV here; any joined pin sits at 0.2 V or more
      for (const pin of pins) if (pin !== drive && v({ part: 'S', pin }) > 1e-3) out.add([drive, pin].sort().join('-'));
    }
    return out;
  };
  for (const [sym, sw] of [...found].sort()) {
    const fn = MYK[sw.kind]?.labels ?? {},
      positions = sw.contacts?.positions ?? ['open', 'closed'];
    const want: [string, string][][] =
      sw.kind === 'sw' ? [[], [['a', 'b']]] : TABLES[sym]?.(fn, positions) ?? [];
    if (!TABLES[sym] && sw.kind !== 'sw') {
      ok(`T0.6 ${sym}: a pin table to test against`, false, 'none written in the test');
      continue;
    }
    const bad: string[] = [];
    positions.forEach((name, i) => {
      const got = closedIn(sw, positions.length > 1 ? i / (positions.length - 1) : 0),
        exp = joinedBy(want[i]);
      if (got.size !== exp.size || [...exp].some(x => !got.has(x))) bad.push(`${name}: got ${[...got].join(',') || 'none'}, want ${[...exp].join(',') || 'none'}`);
    });
    ok(`T0.6 ${sym}: ${positions.length} positions close the pins of its table`, !bad.length, bad.join('; ') || positions.join(' / '));
  }
  // a switch whose pins don't settle it takes the owner's pin table; each one must then close exactly the pins of
  // its rows, in every position
  const table = join(D, 'tables', 'switch-pins.csv');
  for (const [sym, why] of asks) {
    if (!existsSync(table)) {
      ok(`T0.6 ${sym}: needs the owner's pin table`, false, why);
      continue;
    }
    const text = readFileSync(table, 'utf8'),
      rows = csvRows(text).slice(1),
      refs = [...new Set(rows.map(r => r[0]))];
    const file = files.find(f => {
      const t = readFileSync(join(H, 'netlists', f), 'utf8');
      return refs.some(r => t.includes(`(ref "${r}")`));
    })!;
    const im = importNetlist(readFileSync(join(H, 'netlists', file), 'utf8'), isTube),
      res = applyPinTable(im.c, text, 'switch-pins.csv');
    const ofSym = res.c.parts.filter(p => p.sym === sym);
    ok(`T0.6 ${sym}: every one takes the pin table`, !res.problems.length && ofSym.every(p => p.contacts), res.problems.join('; ') || `${ofSym.length} switches`);
    const bad: string[] = [];
    for (const sw of ofSym) {
      const fn = MYK[sw.kind]?.labels ?? {},
        pinOfFn = (n: string) => Object.keys(fn).find(k => fn[k].toLowerCase() === n.toLowerCase())!;
      sw.contacts!.positions.forEach((name, i) => {
        const row = rows.find(r => r[0] === sw.ref && r[1] === name)!,
          want = joinedBy(row[2] ? row[2].split(/[;+]/).map(pr => pr.split('-').map(x => pinOfFn(x.trim())) as [string, string]) : []),
          got = closedIn(sw, sw.contacts!.positions.length > 1 ? i / (sw.contacts!.positions.length - 1) : 0);
        if (got.size !== want.size || [...want].some(x => !got.has(x))) bad.push(`${sw.ref} ${name}`);
      });
    }
    ok(`T0.6 ${sym}: every position closes the pins of the owner's table`, !bad.length, bad.join(', ') || `${ofSym.length} switches, labelled ${ofSym[0]?.contacts?.label}`);
  }
}

// ---- Stage 1: the audio path. The reference decks run whole on FurForm's SPICE engine, with their own .control lines.
{
  const near = (got: number | undefined, want: number, rel: number) => got !== undefined && Math.abs(got - want) <= rel * Math.abs(want);
  const val = (r: ReturnType<typeof deckRun>, name: string, k = 0) => r.values.filter(v => v.name === name)[k]?.v;
  const b3 = deckRun('1-basics/B3-npn-stage.cir');
  ok('T1.1 B3 base 2.061 V within 1 %', near(val(b3, 'v(b)'), 2.061, 0.01), val(b3, 'v(b)'));
  ok('T1.1 B3 collector 5.503 V within 1 %', near(val(b3, 'v(c)'), 5.503, 0.01), val(b3, 'v(c)'));
  ok('T1.1 B3 emitter 1.388 V within 1 %', near(val(b3, 'v(e)'), 1.388, 0.01), val(b3, 'v(e)'));
  ok('T1.1 B3 gain 4.584 at 1 kHz within 2 %', near(val(b3, 'vm(c)'), 4.584, 0.02), val(b3, 'vm(c)'));
  const b4 = deckRun('1-basics/B4-opamp-stage.cir');
  ok('T1.2 B4 1.000 V peak for 0.1 V in, within 1 %', near(val(b4, 'o1max'), 1.0, 0.01) && near(-val(b4, 'o1min')!, 1.0, 0.01), `${val(b4, 'o1max')} / ${val(b4, 'o1min')}`);
  ok('T1.2 B4 clips at 10.41 V within 0.2 V', Math.abs(val(b4, 'o2max')! - 10.41) <= 0.2 && Math.abs(-val(b4, 'o2min')! - 10.41) <= 0.2, `${val(b4, 'o2max')} / ${val(b4, 'o2min')}`);
  const b5 = deckRun('1-basics/B5-coupled-coils.cir');
  ok('T1.3 B5 open coil 0.2728 V within 1 %', near(val(b5, 'vm(s)'), 0.2728, 0.01), val(b5, 'vm(s)'));
  const b6 = deckRun('1-basics/B6-triode-table.cir');
  ok('T1.4 B6 12AX7 at -2 V: 0.952 mA within 1 %', near(val(b6, 'i(vk7)', 0), 0.952e-3, 0.01), val(b6, 'i(vk7)', 0));
  ok('T1.4 B6 12AU7 at -2 V: 32.71 mA within 1 %', near(val(b6, 'i(vk8)', 0), 32.71e-3, 0.01), val(b6, 'i(vk8)', 0));
  ok('T1.4 B6 12AX7 at -8.5 V: 0.25 uA (leakage) within 1 %', near(val(b6, 'i(vk7)', 1), 0.25e-6, 0.01), val(b6, 'i(vk7)', 1));
  ok('T1.4 B6 12AU7 at -8.5 V: 10.39 mA within 1 %', near(val(b6, 'i(vk8)', 1), 10.39e-3, 0.01), val(b6, 'i(vk8)', 1));
}

// T1.5: one relay with two changeover contacts, driven from 5 V through a switch that opens at 20 ms, with and without a
// diode across the coil. Relay values: Omron G6A-274P DC5 data sheet (125 ohm, must operate 70 %, must release 10 %
// of 5 V, operate 5 ms, release 3 ms). Its coil inductance isn't in the data sheet: 0.1 H here is generic, for the
// test only. The switch and diode are small SPICE decks with generic values (the diode is a 1N4148-class junction).
{
  const deckKind = (text: string, ports: string[]): MyKindT => ({ name: 'deck', pre: 'X', val: '', pins: ports, acts: 'spice', shape: 'box', size: [5, 5, 5], color: '#888', spice: { text, ports, from: 'T1.5' } });
  type MyKindT = NonNullable<Circuit['kinds']>[string];
  const relay = (diode: boolean) => {
    const kinds: Circuit['kinds'] = {
      'my-k2c': { name: 'Relay, two changeovers', pre: 'K', val: '', pins: ['A1', 'A2', '11', '12', '14', '21', '22', '24'], acts: 'relay', shape: 'box', size: [10, 10, 10], color: '#888', relay: { coil: ['A1', 'A2'], poles: [{ com: '11', nc: '12', no: '14' }, { com: '21', nc: '22', no: '24' }] } },
      'my-drive': deckKind('S1 a b c 0 SW\nV1 c 0 PWL(0 1 20m 1 20.001m 0)\n.model SW SW(VT=0.5 RON=0.1 ROFF=1G)\n', ['a', 'b']),
      'my-dio': deckKind('D1 a k DX\n.model DX D(IS=2.5n N=1.75 RS=0.6)\n', ['a', 'k']),
    };
    useKinds(kinds);
    const P = (id: string, kind: string, ref: string, value = '', data: Record<string, number> = {}): CPart =>
      ({ id, kind, ref, value, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { v, src: 'T1.5' }])) }) as CPart;
    const parts = [
      P('b', 'dc', 'B1', '5V', { rsrc: 0 }),
      P('g', 'gnd', 'G1'),
      P('k', 'my-k2c', 'K1', 'G6A-274P DC5', { rcoil: 125, ipull: 28, idrop: 4, top: 5, trel: 3, lcoil: 100, rcon: 50, rins: 1000 }),
      P('s', 'my-drive', 'X1'),
      ...(diode ? [P('d', 'my-dio', 'X2')] : []),
    ];
    const W = (a: [string, string], b: [string, string]) => ({ id: a.join() + b.join(), a: { part: a[0], pin: a[1] }, b: { part: b[0], pin: b[1] } });
    const wires = [
      W(['b', '+'], ['s', 'a']),
      W(['s', 'b'], ['k', 'A1']),
      W(['k', 'A2'], ['g', 'g']),
      W(['b', '−'], ['g', 'g']),
      ...(diode ? [W(['d', 'k'], ['k', 'A1']), W(['d', 'a'], ['k', 'A2'])] : []),
    ];
    const c = { parts, wires, board: 'turret', follow: true, at: [0, 0, 0], kinds } as unknown as Circuit;
    const sim = new Sim({ c, tubes: {}, data: resolve(c, {}) });
    sim.t = 0;
    sim.x.fill(0);
    const dcr = sim.dcSolve();
    const r = sim.relays[0],
      no = r.contacts.filter(x => !x.nc),
      nc = r.contacts.filter(x => x.nc);
    let together = no.length === 2 && nc.length === 2,
      pulled = r.closed,
      released = NaN;
    for (let k = 0; k < 60000 && sim.t < 0.06; k++) {
      sim.step(1e-6);
      if (no[0].on !== no[1].on || nc[0].on !== nc[1].on || no[0].on === nc[0].on) together = false;
      if (sim.t < 0.02) pulled ||= r.closed;
      else if (!r.closed && isNaN(released)) released = (sim.t - 0.02) * 1e3;
    }
    return { together, pulled, released, warn: sim.warn };
  };
  const plain = relay(false),
    slow = relay(true);
  ok('T1.5 the relay pulls in while driven, and both changeovers move together', plain.pulled && plain.together && slow.together, `${plain.pulled} ${plain.together} ${slow.together}`);
  ok('T1.5 it releases after its release time with no diode', plain.released >= 3 && plain.released < 3.2, `${plain.released.toFixed(3)} ms`);
  ok('T1.5 a diode across the coil makes the release slower', slow.released > plain.released + 1, `${slow.released.toFixed(3)} ms against ${plain.released.toFixed(3)} ms`);
}

// ---- T3: the one-tube oscillator deck O1, 15 seconds of it (about half an hour of computing until the stage 2 solver), only with T3=1.
// ---------- Stage 2 ----------
/** A tube section deck's bias, grid, cathode and plate nets, in that order, from its wrdata line (the names end _VB,
 *  _G, _K and _P), lower case as the deck runner keeps them. */
const sectionNets = (deck: string) => {
  const names = [...(deck.match(/^\s*wrdata\b.*$/im)?.[0] ?? '').matchAll(/v\(([^)]+)\)/gi)].map(m => m[1].toLowerCase());
  return ['_vb', '_g', '_k', '_p'].map(e => names.find(x => x.endsWith(e)) ?? `(no net ending ${e})`);
};

// T2.1: the four tube section decks (about 7 to 14 s each). The expected numbers are read from the package's
// expected-results.md at run time, so no design value sits in this file. The reference runs started with every
// capacitor uncharged (their plate still climbs in the first window, and only that start reproduces it: with a
// settled start the first T-g0 plate is 247.53 V, and the audio decks' grids sit about 12 % of the bias lower,
// because the 100 nF input capacitor has nothing left to charge). So these runs start the same way ("uic").
if (!process.env.T2 || process.env.T2 === '2') console.log('  skip  T2.1 tube section decks run only with T2=1 (about a minute)');
else {
  const md = readFileSync(join(H, 'reference-circuits', 'expected-results.md'), 'utf8'),
    rows = md.split('\n').filter(l => /^\| T-(g0|gmax|ax|au)\b/.test(l)).map(l => l.split('|').slice(1, -1).map(x => x.trim()));
  const num = (x: string) => [...x.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => +m[0]);
  const runs = new Map<string, ReturnType<typeof deckRunWith>>(),
    nets = new Map<string, string[]>();
  for (const [file, win, vb, g, k, pl] of rows) {
    const name = file.split(' ')[0];
    if (!runs.has(name)) {
      // the bias, grid, cathode and plate nets, as the deck's own wrdata line names them
      const w = sectionNets(inline(join(H, 'reference-circuits', '2-tube-section', `${name}.cir`)));
      nets.set(name, w);
      runs.set(name, deckRunWith(`2-tube-section/${name}.cir`, w, true));
    }
    const [nVB, nG, nK, nP] = nets.get(name)!;
    const r = runs.get(name)!,
      [t0, t1] = num(win).map(x => x / 1000);
    const span = (n: string) => {
      const t = r.tran!.t, v = r.tran!.v.get(n)!;
      let lo = Infinity, hi = -Infinity, sum = 0, m = 0;
      for (let i = 0; i < t.length; i++) if (t[i] >= t0 && t[i] <= t1) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); sum += v[i]; m++; }
      return { lo, hi, mean: sum / m };
    };
    const lim = (want: number) => Math.max(0.02 * Math.abs(want), 0.02);
    // one number is the mean ("mean") or the whole span (lowest = highest); two are lowest and highest; "within x mV" is a swing
    const check = (sig: string, n: string, cell: string) => {
      const got = span(n), w = num(cell);
      if (/within/.test(cell)) return ok(`T2.1 ${file}, ${win}: ${sig} ${cell}`, Math.max(Math.abs(got.lo), Math.abs(got.hi)) <= w[0] * (/mV/.test(cell) ? 1e-3 : 1) + 0.02, `${got.lo.toFixed(4)} to ${got.hi.toFixed(4)}`);
      if (w.length >= 2) return ok(`T2.1 ${file}, ${win}: ${sig} ${w[0]} to ${w[1]}`, Math.abs(got.lo - w[0]) <= lim(w[0]) && Math.abs(got.hi - w[1]) <= lim(w[1]), `${got.lo.toFixed(4)} to ${got.hi.toFixed(4)}`);
      const v = /mean/.test(cell) ? got.mean : (got.lo + got.hi) / 2;
      return ok(`T2.1 ${file}, ${win}: ${sig} ${w[0]}${/mean/.test(cell) ? ' mean' : ''}`, Math.abs(v - w[0]) <= lim(w[0]), v.toFixed(4));
    };
    check('VB', nVB, vb);
    check('G', nG, g);
    check('K', nK, k);
    check('P', nP, pl);
  }
}

// T2.2: the same section cut out of netlist 01-02 (R2.2), every edge net held by the fixed source the T-g0 deck gives it,
// the parts simulated from the owner's data (not the deck's generic models), except the tube: it takes the deck's own
// triode model, so the plate is compared like with like. Started uncharged, as the reference was. Which parts make the
// section, and every edge value, are read from the deck at run time.
if (!process.env.T2) console.log('  skip  T2.2 the section from netlist 01-02 runs only with T2=1');
else if (!existsSync(join(D, 'tables'))) console.log('  skip  T2.2 needs the owner\'s data batch (SYNTH_DATA)');
else {
  const { loadBoard, lib: boardLib, tubesOf } = await import('./boardload');
  const { partOf, partOfReport } = await import('../src/shared/partof');
  const deckText = inline(join(H, 'reference-circuits', '2-tube-section', 'T-g0.cir')),
    full = loadBoard('01-02-tube-and-computer-boards.net').c;
  const refsIn = new Set(full.parts.map(p => p.ref)),
    lines = deckText.split('\n').map(l => l.trim()),
    sub = lines.indexOf(lines.find(l => /^\.subckt\s+TRIODE\b/i.test(l))!);
  const refs = new Set<string>(),
    unmatched: string[] = [],
    hold: Record<string, string> = {};
  let depth = 0,
    tubeLine = '';
  for (const l of lines) {
    if (/^\.(subckt|control)/i.test(l)) depth++;
    if (/^\.(ends|endc)/i.test(l)) depth--;
    if (depth || !/^[A-Za-z]/.test(l) || /^\./.test(l)) continue;
    const tok = l.split(/\s+/);
    if (/^V/i.test(tok[0]) && tok[2] === '0') {
      hold[tok[1]] = l.slice(l.indexOf(tok[2]) + 2).trim(); // the deck's supplies and controls hold the edge
      continue;
    }
    if (/\bTRIODE\b/.test(l)) {
      tubeLine = l;
      continue;
    }
    const n = tok[0].slice(1),
      ref = [n, n.replace(/\d$/, ''), n.replace(/[a-z]$/, '')].find(x => refsIn.has(x));
    if (ref) refs.add(ref);
    else unmatched.push(tok[0]);
  }
  const tok = tubeLine.split(/\s+/),
    plateNet = tok[1],
    tube = full.parts.find(p => p.kind === 'triode' && full.wires.some(w => w.net === plateNet && ((w.a.part === p.id && w.a.pin === 'a') || (w.b.part === p.id && w.b.pin === 'a'))));
  ok('T2.2 every part of the deck is found in netlist 01-02, and the tube on its plate net', !unmatched.length && !!tube, unmatched.join(' ') || tube?.ref);
  if (tube) {
    const subckt = lines.slice(sub, lines.findIndex((l, i) => i > sub && /^\.ends/i.test(l)) + 1).join('\n'),
      dg = lines.filter(l => /^\.model\s+DG\b/i.test(l)).join('\n'),
      swapText = `${subckt}\n${dg}\nXt a g k ${tok.slice(4).join(' ')}\n`;
    const r = partOf(full, { refs: [...refs, tube.ref + (tube.unit ?? '')], swap: { [tube.ref + (tube.unit ?? '')]: { text: swapText, ports: ['a', 'g', 'k'], pins: ['a', 'g', 'k'] } } }, hold);
    for (const l of partOfReport(r).slice(0, 3)) console.log('        ' + l);
    // the deck's supplies and controls hold their nets; where the deck simply leaves parts off, the cut does the same
    const notHeld = Object.keys(hold).filter(x => !r.edge.some(e => e.net === x && e.held === hold[x]));
    ok('T2.2 the edge is visible, and every net the deck drives is held by its fixed source', r.edge.length > 0 && !notHeld.length && !r.problems.length, notHeld.concat(r.problems).join('; ') || `${r.edge.filter(e => e.held).length} held, ${r.edge.filter(e => !e.held).length} where parts are left off`);
    ok('T2.2 the result says what was replaced', r.left.length > 0 && r.edge.some(e => e.replaces.length > 0) && r.swapped.length === 1);
    useKinds(r.c.kinds);
    // The deck's generic op-amp has no input offset; the data sheets' typical offsets (a few millivolts) are multiplied
    // by the bias loop's gain into tens of millivolts at VB. Like with like, the offsets are set to zero here (as
    // T2_VOS=1 leaves them, to see their effect).
    const data = resolve(r.c, boardLib);
    if (!process.env.T2_VOS) for (const p of r.c.parts) if (data[p.id] && 'vos' in data[p.id]) data[p.id].vos = 0;
    const sim = new Sim({ c: r.c, tubes: tubesOf(r.c), data });
    const endOf = (net: string) => {
      const w = r.c.wires.find(x => x.net === net);
      return w ? sim.nodeIndex(w.a) : -1;
    };
    const watch = sectionNets(deckText).map(x => x.toUpperCase()).map(endOf),
      t: number[] = [],
      v = watch.map(() => [] as number[]);
    sim.t = 0;
    sim.x.fill(0);
    sim.startAtZero();
    const dt = 0.5e-6;
    const steps = Math.round(+(process.env.T2_MS ?? 60) / 1000 / dt),
      tw = Date.now();
    for (let s = 1; s <= steps; s++) {
      sim.step(dt);
      if (s === 2000) console.log(`        ${sim.n} nodes${sim.sparse ? ' (sparse)' : ''}; 2,000 steps in ${Date.now() - tw} ms`);
      t.push(sim.t);
      watch.forEach((i, k) => v[k].push(i < 0 ? NaN : sim.x[i]));
    }
    const md = readFileSync(join(H, 'reference-circuits', 'expected-results.md'), 'utf8'),
      num = (x: string) => [...x.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => +m[0]);
    for (const row of md.split('\n').filter(l => /^\| T-g0\b/.test(l)).map(l => l.split('|').slice(1, -1).map(x => x.trim()))) {
      const [t0, t1] = num(row[1]).map(x => x / 1000);
      row.slice(2).forEach((cell, k) => {
        let sum = 0,
          m = 0;
        for (let i = 0; i < t.length; i++) if (t[i] >= t0 && t[i] <= t1) (sum += v[k][i]), m++;
        const got = sum / m,
          want = num(cell)[0];
        ok(`T2.2 ${row[0]}, ${row[1]}: ${['VB', 'G', 'K', 'P'][k]} ${want}`, Math.abs(got - want) <= Math.max(0.02 * Math.abs(want), 0.02), got.toFixed(4));
      });
    }
  }
}

// T2.3: ladders of 100, 500, 1,000 and 2,000 nets: a 10 V supply into a chain of 1 k resistors, each net with 10 nF
// and a diode to ground, so every net is nonlinear. Time for the operating point and for 2 ms at 48 kHz x 4 should grow
// about in step with size (the dense solver grew with its cube, fault F8).
{
  const ladder = (n: number) => {
    const parts: CPart[] = [],
      wires: { id: string; a: End; b: End }[] = [],
      P = (id: string, kind: string, value: string, data?: Record<string, number | string>) =>
        parts.push({ id, kind, ref: id, value, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0, ...(data ? { data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { v, src: 'T2.3' }])) } : {}) } as CPart),
      W = (a: End, b: End) => wires.push({ id: `w${wires.length}`, a, b });
    P('B', 'dc', '10V', { rsrc: 1 });
    P('G', 'gnd', '');
    W({ part: 'B', pin: '−' }, { part: 'G', pin: 'g' });
    let at: End = { part: 'B', pin: '+' };
    for (let i = 0; i < n; i++) {
      P(`R${i}`, 'res', '1k');
      P(`C${i}`, 'cap', '10n');
      P(`D${i}`, 'diode', '1N4148', { model: '.model DL D(IS=2.5n N=1.75 RS=0.6)' });
      P(`g${i}`, 'gnd', '');
      W(at, { part: `R${i}`, pin: 'a' });
      at = { part: `R${i}`, pin: 'b' };
      W(at, { part: `C${i}`, pin: 'a' });
      W(at, { part: `D${i}`, pin: 'a' });
      W({ part: `C${i}`, pin: 'b' }, { part: `g${i}`, pin: 'g' });
      W({ part: `D${i}`, pin: 'k' }, { part: `g${i}`, pin: 'g' });
    }
    return { parts, wires } as unknown as Circuit;
  };
  const rows: { n: number; op: number; run: number; nodes: number; ok: boolean }[] = [];
  for (const n of [100, 500, 1000, 2000]) {
    const c = ladder(n),
      t0 = performance.now(),
      sim = new Sim({ c, tubes: {}, data: resolve(c, {}) }),
      op = sim.op(0.0005),
      t1 = performance.now();
    const dt = 1 / (48000 * 4);
    for (let k = 0; k < Math.round(0.002 / dt); k++) sim.step(dt);
    rows.push({ n, op: t1 - t0, run: performance.now() - t1, nodes: sim.n, ok: op.ok });
  }
  console.log('        ' + rows.map(r => `${r.n} nets (${r.nodes} solver nodes): working point ${r.op.toFixed(0)} ms, 2 ms of sound ${r.run.toFixed(0)} ms`).join('; '));
  ok('T2.3 every ladder finds its working point, the 2,000 net one included', rows.every(r => r.ok));
  // growth from 500 to 2,000 nets: 4 times the size; in step with size is 4, the cube would be 64
  const grow = (k: 'op' | 'run') => rows[3][k] / rows[1][k];
  ok('T2.3 working point time grows about in step with size (500 to 2,000 nets: under 8 times for 4 times the size)', grow('op') < 8, grow('op').toFixed(2));
  ok('T2.3 run time grows about in step with size (500 to 2,000 nets: under 8 times for 4 times the size)', grow('run') < 8, grow('run').toFixed(2));
}

if (!process.env.T3) console.log('  skip  T3.1–T3.4 O1 runs only with T3=1 (it takes about half an hour)');
else {
  const t0 = Date.now(),
    r = deckRunWith('4-one-tube-oscillator/O1-whole-story-15-seconds.cir', ['out', 'ja', 'jb']),
    run: O1Run = { t: r.tran!.t, out: r.tran!.v.get('out')!, a: r.tran!.v.get('ja')!, b: r.tran!.v.get('jb')! };
  console.log(`        O1 ran in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const near = (x: number, want: number, rel: number) => Math.abs(x - want) <= rel * Math.abs(want);
  const windows = [
    { name: '4.6–5 s, B inverted', t0: 4.6, t1: 5, inv: true },
    { name: '5.7–6 s, B normal', t0: 5.7, t1: 6, inv: false },
    { name: '11.6–12 s, after STOP and play', t0: 11.6, t1: 12, inv: true },
    { name: '13–13.5 s, after the gravity trip', t0: 13, t1: 13.5, inv: false },
  ];
  for (const w of windows) {
    const f = frequency(run, run.out, w.t0, w.t1),
      po = peak(run, run.out, w.t0, w.t1),
      pa = peak(run, run.a, w.t0, w.t1),
      d = thd(run, run.out, f, w.t0, w.t1),
      ba = bOverA(run, f, w.t0, w.t1);
    ok(`T3.1 ${w.name}: 332.95 Hz within 0.5 %`, near(f, 332.95, 0.005), `${f.toFixed(3)} Hz`);
    ok(`T3.1 ${w.name}: OUT 1.99 V and A 0.44 V peak within 3 %`, near(po, 1.99, 0.03) && near(pa, 0.44, 0.03), `${po.toFixed(4)} V, ${pa.toFixed(4)} V`);
    ok(`T3.1 ${w.name}: distortion of OUT below 0.6 %`, d < 0.006, `${(d * 100).toFixed(3)} %`);
    ok(`T3.2 ${w.name}: B equals A within 2 %, at ${w.inv ? 180 : 0} degrees within 2`, near(ba.ratio, 1, 0.02) && (w.inv ? 180 - Math.abs(ba.deg) : Math.abs(ba.deg)) <= 2, `${ba.ratio.toFixed(4)}, ${ba.deg.toFixed(2)} degrees`);
  }
  const f = frequency(run, run.out, 5.7, 6);
  for (const [t, want] of [[7.5, 0.386], [8, 0.272], [8.5, 0.155]]) {
    const a = peak(run, run.a, t - 1 / f, t);
    ok(`T3.3 STOP: A ${want} V at ${t} s within 5 %`, near(a, want, 0.05), `${a.toFixed(4)} V`);
  }
  const quiet = peak(run, run.a, 9.4 - 1 / f, 9.4);
  ok('T3.3 STOP: A below 1 mV at 9.4 s', quiet < 1e-3, `${(quiet * 1e3).toFixed(3)} mV`);
  const step = worstStep(run, run.a, f, 7, 9.4);
  ok('T3.3 STOP: A falls with no step or click (no sample-to-sample jump beyond a sine of its own size)', step <= 1.05, step.toFixed(3));
  const after = [12.4, 12.8, 13.2].map(t => bOverA(run, f, t, t + 0.3));
  ok('T3.4 gravity trip at 12 s: B back to normal by itself, and still normal until RESET at 13.5 s', after.every(x => Math.abs(x.deg) <= 2 && near(x.ratio, 1, 0.02)), after.map(x => `${x.deg.toFixed(1)}°`).join(' '));
}

// ---- T3.5: board 27 from its netlist, complete with its supply, switched on at 24 V. After power-on the oscillator
// waits for RESET (O1 presses it at 2.6 s; O1 itself, switched on from zero, stays silent until then), so it is
// compared with T3.1 in 3.9–4.2 s. About three and a half hours of computing until the stage 2 solver: T35=1 only.
if (!process.env.T35) console.log('  skip  T3.5 board 27 runs only with T35=1 (about 3.5 hours of computing)');
else {
  process.env.VIN ??= 'VIN24 v24_in 0 PWL(0 0 1m 24)';
  const b = board27(H, D),
    t0 = Date.now(),
    out = b.outputs,
    watch = [...b.supplies.map(x => x[0]), ...out];
  for (const g of b.generic) console.log(`        generic: ${g}`);
  const r = runControl(b.sim, b.sim.decks.get('outside')!, ['tran 2u 4.2 0 2u uic'], { record: watch });
  console.log(`        board 27 ran 4.2 s in ${((Date.now() - t0) / 60000).toFixed(0)} min; ${b.sim.stepsUnsettled} steps unsettled`);
  // O1's outputs: OUT, then outputs A and B, in the order its run writes them
  const run: O1Run = { t: r.tran!.t, out: r.tran!.v.get(out[0])!, a: r.tran!.v.get(out[1])!, b: r.tran!.v.get(out[2])! },
    at = (n: string) => {
      const v = r.tran!.v.get(n)!;
      return v[v.length - 1];
    };
  // the board's own supplies, against the fixed values O1 gives them: within 2 %
  for (const [n, want] of b.supplies)
    if (r.tran!.v.has(n)) ok(`T3.5 starts: a supply O1 fixes at ${want} V comes up within 2 %`, Math.abs(at(n) / want - 1) <= 0.02, at(n));
  const w0 = 3.9,
    w1 = 4.2,
    f = frequency(run, run.out, w0, w1),
    po = peak(run, run.out, w0, w1),
    pa = peak(run, run.a, w0, w1),
    d = thd(run, run.out, f, w0, w1),
    ba = bOverA(run, f, w0, w1);
  ok('T3.5 oscillates near T3.1 after RESET: 332.95 Hz within 0.5 % (3.9–4.2 s)', Math.abs(f / 332.95 - 1) <= 0.005, `${f.toFixed(3)} Hz`);
  ok('T3.5 OUT 1.99 V and A 0.44 V within 3 %', Math.abs(po / 1.99 - 1) <= 0.03 && Math.abs(pa / 0.44 - 1) <= 0.03, `${po.toFixed(4)} V, ${pa.toFixed(4)} V`);
  ok('T3.5 distortion of OUT below 0.6 %', d < 0.006, `${(d * 100).toFixed(3)} %`);
  ok('T3.5 B equals A at 0 degrees (B normal at this time)', Math.abs(ba.ratio - 1) <= 0.02 && Math.abs(ba.deg) <= 2, `${ba.ratio.toFixed(4)}, ${ba.deg.toFixed(2)} degrees`);
}

console.log(`synth: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
