// Chips from their data (chips.ts): each family in a small circuit, checked against what its data sheet values say it
// must do. Values come from the data-sheet table that ships with FurForm; where a test needs one the table lacks, it
// gives it here and says so. Also: the data-sheet table loader, pinout checks against a design's pin names, POLY
// sources, and model files.
import { isLogPot, useKinds, type Circuit, type CPart } from '../src/shared/circuit';
import { chipOf, compText, darlText, gateText, mc34063Text, nregText, tl494Text, opampText, pumpText, regText, shText, shuntText, switchText, t555Text } from '../src/shared/chips';
import { DEFS, orderKey, resolve, valueOf } from '../src/shared/partdata';
import { applyMemoryImages, applyPartNumbers, applyPartValues } from '../src/shared/pintables';
import { vdmosText } from '../src/shared/sim/stamps/chips';
import { extractModel, modelLibrary, readModelLinks } from '../src/shared/modelfiles';
import { relaySpec } from '../src/shared/importparts';
import { Sim, valueInText } from '../src/shared/sim';
import { runControl } from '../src/shared/spice/control';
import { readValueTable, specLibrary, type SpecRow } from '../src/shared/specs';
import SPECS from '../src/shared/specs/part-values.json';

let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, got: unknown = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '  ok  ' : 'FAIL  '} ${name}${got !== '' ? `  (${typeof got === 'number' ? +got.toPrecision(6) : got})` : ''}`);
};
const near = (x: number | undefined, want: number, tol: number) => x !== undefined && Math.abs(x - want) <= tol;
function run(text: string, ctl: string[], adaptive = false) {
  const kinds: Circuit['kinds'] = {
    'my-deck': { name: 'deck', pre: 'X', val: '', pins: [], acts: 'spice', shape: 'box', size: [10, 10, 10], color: '#888', spice: { text: 'test\n' + text, ports: [], from: 'test' } },
  };
  useKinds(kinds);
  const c = { parts: [{ id: 'd1', kind: 'my-deck', ref: 'X1', value: '', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 }], wires: [], board: 'turret', follow: true, at: [0, 0, 0], kinds } as unknown as Circuit;
  const s = new Sim({ c, tubes: {}, data: resolve(c, {}) });
  return runControl(s, s.decks.get('d1')!, ctl, adaptive ? { adaptive: {} } : {});
}
const val = (r: ReturnType<typeof run>, n: string, k = 0) => r.values.filter(v => v.name === n)[k]?.v;

// ---- the shipped data-sheet table
const lib = specLibrary(SPECS as SpecRow[]).lib;
const data = (key: string, extra: Record<string, number> = {}) => (k: string) => {
  const v = extra[k] ?? (lib[key]?.[k]?.v as number | undefined);
  if (typeof v !== 'number') throw new Error(`${key} has no ${k}`);
  return v;
};
ok('the shipped table gives the TL074 its gain, bandwidth, slew rate, swing and output resistance', ['aol', 'gbw', 'sr', 'hp', 'hn', 'ro', 'vos', 'ib', 'isup'].every(k => lib['opamp|TL074']?.[k]));
ok('every shipped value names its source', Object.values(lib).every(e => Object.values(e).every(x => x.src && x.src.length > 10)));
ok("the TL074's headroom says how it was worked out", /calculated: 15 V minus the ±13.5 V swing/.test(String(lib['opamp|TL074']?.hp?.src)));
ok('the LM393 on-resistance comes from VOL over its sink current: 130 mV at 4 mA', near(lib['comp|LM393']?.ron?.v as number, 32.5, 1e-9));
ok('a relay keeps its coil voltage in its name, and pull-in is its must-operate share of it', near(lib['relay|G2RL-2 DC5']?.ipull?.v as number, 56, 1e-9) && near(lib['relay|G2RL-2 DC24']?.ipull?.v as number, 11.67, 0.01));

// ---- op-amp (TL074 values): inverting gain of 10, clipping short of each supply, slew rate
{
  const op = opampText(data('opamp|TL074'));
  const ac = run(`${op}\nVp vp 0 15\nVn vn 0 -15\nVin in 0 DC 0 AC 0.1\nR1 in m 10k\nR2 m out 100k\nX0 0 m out vp vn FFOPAMP\nRl out 0 10k\n`, ['ac lin 1 1000 1000', 'print vm(out)']);
  ok('op-amp: inverting gain of 10 at 1 kHz, from 200 V/mV and 5.25 MHz', near(val(ac, 'vm(out)'), 1, 0.002), val(ac, 'vm(out)'));
  const clip = run(`${op}\nVp vp 0 15\nVn vn 0 -15\nVin in 0 SIN(0 3 1000)\nR1 in m 10k\nR2 m out 100k\nX0 0 m out vp vn FFOPAMP\nRl out 0 10k\n`, ['tran 2u 3m 1m', 'meas tran hi max v(out)', 'meas tran lo min v(out)']);
  ok('op-amp: clips 1.5 V short of each supply (±13.5 V into 10k, less what the 125 ohm output loses)', near(val(clip, 'hi'), 13.33, 0.1) && near(-val(clip, 'lo')!, 13.33, 0.1), `${val(clip, 'hi')} / ${val(clip, 'lo')}`);
  const sr = run(`${op}\nVp vp 0 15\nVn vn 0 -15\nVin in 0 PULSE(-5 5 1u 1n 1n 10u 20u)\nX0 in out out vp vn FFOPAMP\nRl out 0 10k\n`, ['tran 5n 4u 0 5n', 'meas tran a find v(out) at=1.2u', 'meas tran b find v(out) at=1.4u']);
  const slope = (val(sr, 'b')! - val(sr, 'a')!) / 0.2;
  ok('op-amp: a follower slews at the data sheet 20 V/µs', near(slope, 20, 0.5), `${slope.toFixed(2)} V/µs`);
}
// ---- comparator (LM393 values; its response time is not in the table: 0.2 µs given here)
{
  const cp = compText(data('comp|LM393', { tresp: 0.2 }));
  const r = run(`${cp}\nVp vp 0 5\nVin in 0 PULSE(1 3 10u 1n 1n 20u 40u)\nVr ref 0 2\nRl vp out 1k\nX0 in ref out 0 vp FFCOMP\n`, ['tran 20n 25u 0 20n', 'meas tran low find v(out) at=5u', 'meas tran high find v(out) at=25u']);
  ok('comparator: output low with 4 mA through 1k sits near VOL (130 mV at 4 mA)', near(val(r, 'low'), 5 * 32.5 / 1032.5, 0.01), val(r, 'low'));
  ok('comparator: output off once + is above −, pulled up to 5 V', near(val(r, 'high'), 5, 0.01), val(r, 'high'));
}
// ---- 555 (ICM7555 values; control-pin resistance not in the table: 100 kohm given here)
{
  const t = t555Text(data('t555|ICM7555', { rcv: 100 }));
  const r = run(`${t}\nVd vdd 0 12.45\nRa vdd dis 1k\nRb dis th 15k\nC1 th 0 1n\nCc cv 0 10n\nX0 0 th q vdd cv th dis vdd FF555\nRl q 0 10k\n`, ['tran 0.1u 8m 7m', 'meas tran thmax max v(th)', 'meas tran thmin min v(th)', 'meas tran qmax max v(q)'], true);
  ok('555: the timing capacitor swings between 67 % and 32 % of the supply', near(val(r, 'thmax'), 0.67 * 12.45, 0.05) && near(val(r, 'thmin'), 0.32 * 12.45, 0.05), `${val(r, 'thmax')} / ${val(r, 'thmin')}`);
  const q = r.tran!.v.get('q')!,
    tt = r.tran!.t;
  let n = 0,
    a = 0,
    b = 0;
  for (let i = 1; i < q.length; i++)
    if (q[i - 1] < 6 && q[i] >= 6) {
      if (!n) a = tt[i];
      b = tt[i];
      n++;
    }
  const f = (n - 1) / (b - a),
    // the discharge transistor (13.3 ohm on, from the table) leaves the DIS pin at Vdd x 13.3 / (1k + 13.3), the
    // level the capacitor falls toward through Rb
    vdis = (12.45 * 13.3333) / (1000 + 13.3333),
    want = 1 / (16e-6 * Math.log((12.45 - 0.32 * 12.45) / (12.45 - 0.67 * 12.45)) + 15e-6 * Math.log((0.67 * 12.45 - vdis) / (0.32 * 12.45 - vdis)));
  ok('555: an astable runs at the frequency its thresholds give (within 3 %)', Math.abs(f / want - 1) < 0.03, `${(f / 1e3).toFixed(2)} kHz against ${(want / 1e3).toFixed(2)}`);
}
// ---- regulators (LM317T and MC79L12 values; the LM317's dropout isn't in the table: 2 V given here)
{
  const r = run(`${regText(data('reg|LM317T', { vdo: 2 }), k => k === 'vref')}\nVin in 0 24\nX0 in out adj FFREG\nR1 out adj 240\nR2 adj 0 2150\nRl out 0 100\n`, ['op', 'print v(out)']);
  const want = 1.25 * (1 + 2150 / 240) + 50e-6 * 2150;
  ok('LM317: 1.25 V across 240 ohm, plus the 50 µA adjust current through 2.15k', near(val(r, 'v(out)'), want, 0.005), val(r, 'v(out)'));
  const z = run(`${regText(data('reg|LM317T', { vdo: 2 }), k => k === 'vref')}\nVin in 0 0\nX0 in out adj FFREG\nR1 out adj 240\nR2 adj 0 2150\nRl out 0 100\n`, ['op', 'print v(out)']);
  ok('LM317: no input, no output (a series regulator only sources)', near(val(z, 'v(out)'), 0, 1e-6), val(z, 'v(out)'));
  const m = run(`${nregText(data('nreg|MC79L12'))}\nVin in 0 -18\nX0 in out 0 FFNREG\nRl out 0 1k\n`, ['op', 'print v(out)']);
  ok('MC79L12: −12 V', near(val(m, 'v(out)'), -12, 0.001), val(m, 'v(out)'));
  const d = run(`${nregText(data('nreg|MC79L12'))}\nVin in 0 -13\nX0 in out 0 FFNREG\nRl out 0 1k\n`, ['op', 'print v(out)']);
  ok('MC79L12: in dropout, 1.7 V above its input', near(val(d, 'v(out)'), -11.3, 0.001), val(d, 'v(out)'));
}
// ---- CMOS NOR (CD4001B: delay from the table; levels and output resistance given here)
{
  const g = gateText(data('logic|CD4001B', { vil: 30, vih: 70, rout: 500 }), 'nor', true);
  const rows: [number, number, number][] = [
    [0, 0, 10],
    [10, 0, 0],
    [0, 10, 0],
    [10, 10, 0],
  ];
  const got = rows.map(([a, b]) => val(run(`${g}\nVd vdd 0 10\nVa a 0 ${a}\nVb b 0 ${b}\nX0 a b y vdd 0 FFGATE\nRl y 0 1Meg\n`, ['tran 10n 1u 0 10n uic', 'meas tran y find v(y) at=1u']), 'y')!);
  ok('CD4001B: a NOR gate from rail to rail', got.every((v, i) => near(v, rows[i][2], 0.01)), got.map(v => v.toFixed(3)).join(' '));
}
// ---- analog switch (CD4053B values; off resistance given here)
{
  const sw = switchText(data('asw|CD4053B', { roff: 1000 }), '(V(ctl,0)>2.15)?1:0', ['ctl']);
  const on = run(`${sw}\nVs a 0 1\nVc ctl 0 5\nX0 a b ctl FFSW\nRl b 0 10k\n`, ['tran 10n 5u 0 10n uic', 'meas tran v find v(b) at=5u']);
  const off = run(`${sw}\nVs a 0 1\nVc ctl 0 0\nX0 a b ctl FFSW\nRl b 0 10k\n`, ['tran 10n 5u 0 10n uic', 'meas tran v find v(b) at=5u']);
  ok('CD4053B: on, 470 ohm into 10k', near(val(on, 'v'), 10e3 / 10470, 0.001), val(on, 'v'));
  ok('CD4053B: off', near(val(off, 'v'), 0, 1e-4), val(off, 'v'));
}
// ---- sample and hold (LF398 values; switch resistance given here)
{
  const sh = shText(data('sh|LF398', { ron: 200 }));
  const r = run(`${sh}\nVp vp 0 15\nVn vn 0 -15\nVin in 0 PWL(0 2 50u 2 50.1u 5)\nVl logic 0 PULSE(5 0 40u 1n 1n 1 2)\nCh ch 0 1n\nX0 in out ch logic 0 vp vn FFSH\nRl out 0 10k\n`, ['tran 10n 100u 0 10n uic', 'meas tran s find v(out) at=39u', 'meas tran h find v(out) at=99u']);
  ok('LF398: samples its input (2 V, less its 2 mV offset)', near(val(r, 's'), 1.998, 0.002), val(r, 's'));
  ok('LF398: then holds it while the input moves to 5 V', near(val(r, 'h'), 1.998, 0.002), val(r, 'h'));
}
// ---- POLY sources (as in makers' models)
{
  const r = run(`Va a 0 2\nVb b 0 3\nE1 p 0 POLY(2) a 0 b 0 1 0 0 0 1\nR1 p 0 1k\nV1 x 0 0\nR2 a x 1k\nF1 0 q POLY(1) V1 0 2000\nR3 q 0 1k\n`, ['op', 'print v(p) v(q)']);
  ok('POLY(2): 1 + a·b', near(val(r, 'v(p)'), 7, 1e-6), val(r, 'v(p)'));
  ok('POLY(1) on a current: 2000 × 2 mA into 1k (to the solver tolerance, 1e-5 of the value)', near(val(r, 'v(q)'), 4000, 0.04), val(r, 'v(q)'));
}
// ---- pinouts against the design's own pin names
{
  const quad = (swap: boolean) => {
    const fn: Record<string, string> = { '2': '-', '3': '+', '4': 'V+', '5': '+', '6': '-', '9': '-', '10': '+', '11': 'V-', '12': '+', '13': '-' };
    if (swap) [fn['2'], fn['3']] = [fn['3'], fn['2']];
    return Array.from({ length: 14 }, (_, i) => ({ pin: String(i + 1), fn: fn[String(i + 1)] ?? '' }));
  };
  const a = chipOf('TL074', 'TL074', quad(false)),
    b = chipOf('TL074', 'TL074', quad(true));
  ok('a TL074 whose pin names match the maker pinout is an op-amp with four sections', typeof a === 'object' && a?.family === 'opamp' && a.units.length === 4);
  ok('one whose names disagree keeps no model, and says which pin', typeof b === 'string' && /pin 2 is named \+/.test(b), String(b));
  const k = chipOf('CD4053B', 'CD4053B', ['Y1', 'Y0', 'Z1', 'Z', 'Z0', 'Inh', 'VEE', 'VSS', 'C', 'B', 'A', 'X0', 'X1', 'X', 'Y', 'VDD'].map((fn, i) => ({ pin: String(i + 1), fn })));
  ok('a CD4053B is read by its own pin names: three changeovers, X by A', typeof k === 'object' && k?.units.length === 6 && k.units[0].A === '11' && k.units[0].b === '12');
}

// ---- logic chips (LogicChip): a CD4520 counting a 1 kHz clock, from CD4520B values; 5 V supply
{
  const pinsOf = (n: number) => Array.from({ length: n }, (_, k) => String(k + 1));
  const roles = { 'CK.A': '1', 'EN.A': '2', 'Q1.A': '3', 'Q2.A': '4', 'Q3.A': '5', 'Q4.A': '6', 'R.A': '7', 'CK.B': '9', 'EN.B': '10', 'Q1.B': '11', 'Q2.B': '12', 'Q3.B': '13', 'Q4.B': '14', 'R.B': '15' };
  const kinds = {
    'my-4520': { name: 'CD4520', pre: 'U', val: '', pins: pinsOf(16), acts: 'chip', shape: 'box', size: [10, 10, 10], color: '#888', chip: { family: 'digital', fn: '4520', units: [roles], shared: { VDD: '16', VSS: '8' }, from: 'test' } },
  } as unknown as Circuit['kinds'];
  useKinds(kinds);
  const P = (id: string, kind: string, ref: string, value: string, data: Record<string, number> = {}) => ({ id, kind, ref, value, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { v, src: 'test' }])) });
  const W = (a: string, ap: string, b: string, bp: string) => ({ id: `w${a}${ap}${b}${bp}`, a: { part: a, pin: ap }, b: { part: b, pin: bp } });
  const c = {
    parts: [P('v', 'dc', 'V1', '5V', { rsrc: 0 }), P('s', 'sig', 'IN1', '5V 1kHz', { rsrc: 0 }), P('g', 'gnd', 'GND', ''), P('u', 'my-4520', 'U1', 'CD4520B'), P('r', 'res', 'R1', '100k')],
    wires: [W('v', '−', 'g', 'g'), W('s', '−', 'g', 'g'), W('u', '8', 'g', 'g'), W('u', '16', 'v', '+'), W('u', '1', 's', '+'), W('u', '2', 'v', '+'), W('u', '7', 'g', 'g'), W('u', '15', 'v', '+'), W('u', '9', 'g', 'g'), W('u', '10', 'g', 'g'), W('r', 'a', 'u', '6'), W('r', 'b', 'g', 'g')],
    board: 'turret',
    follow: true,
    at: [0, 0, 0],
    kinds,
  } as unknown as Circuit;
  let sim: Sim | null = null,
    err = '';
  try {
    sim = new Sim({ c, tubes: {}, data: resolve(c, lib) });
  } catch (e) {
    err = String((e as Error).message);
  }
  ok('CD4520: builds from the shipped CD4520B values (thresholds, output resistance)', !!sim, err);
  if (sim) {
    const q = (pin: string) => sim!.x[sim!.nodeIndex({ part: 'u', pin })];
    // the source plays its own setting from t = 0 (as a run does)
    Object.assign(sim, { tin: 0, gen: { wave: 'part' } });
    sim.startAtZero();
    const seen: number[] = [];
    for (let k = 1; k <= 18; k++) {
      for (let i = 0; i < 100; i++) sim.step(1e-5);
      seen.push((q('3') > 2.5 ? 1 : 0) + (q('4') > 2.5 ? 2 : 0) + (q('5') > 2.5 ? 4 : 0) + (q('6') > 2.5 ? 8 : 0));
    }
    ok('CD4520: section A counts the 1 kHz clock, once a period, wrapping at 16', seen.slice(0, 17).every((v, i) => v === (i + 1) % 16), seen.join(','));
    ok('CD4520: section B, held in reset, stays at 0', ['11', '12', '13', '14'].every(p => q(p) < 0.5));
    // Q4 high at count 8 to 15: 100k to ground through 192.3 ohm from VDD
    for (let i = 0; i < 700; i++) sim.step(1e-5);
    ok('CD4520: a high output into 100k sits its output resistance (192.3 ohm) below VDD', near(q('6'), 5 * 100000 / 100192.3, 1e-4), q('6'));
  }
}
// ---- TL431 (TL431C values): the usual shunt with REF tied to the cathode holds 2.495 V
{
  const t = run(`${shuntText(data('shunt|TL431C'))}\nV1 vin 0 12\nR1 vin k 1k\nX0 k 0 k FFSHUNT\n`, ['op', 'print v(k)']);
  ok('TL431: REF tied to the cathode holds the reference, 2.495 V plus 9.5 mA through its 0.2 ohm', near(val(t, 'v(k)'), 2.495 + 0.0095 * 0.2, 0.003), val(t, 'v(k)'));
}
// ---- ULN2003A (its values): 200 mA by 2.4 V in (the line through its two input points), saturation through its line
{
  const d = data('darl|ULN2003A');
  const t = run(`${darlText(d)}\nV1 i 0 2.4\nV2 vcc 0 12\nR1 vcc o 30\nV3 com 0 12\nX0 i o 0 com FFDARL\n`, ['op', 'print v(o)', 'print i(v1)']);
  const io = (12 - val(t, 'v(o)')!) / 30;
  ok('ULN2003A: 2.4 V in sinks the 200 mA its data sheet gives for it', near(io, 0.2, 0.002), `${(io * 1e3).toFixed(1)} mA at ${val(t, 'v(o)')!.toFixed(3)} V`);
  const sat = run(`${darlText(d)}\nV1 i 0 3.85\nV2 vcc 0 12\nR1 vcc o 34.3\nV3 com 0 12\nX0 i o 0 com FFDARL\n`, ['op', 'print v(o)']);
  ok('ULN2003A: driven hard into 350 mA, it sits on its saturation line (1.2 V at 350 mA)', near(val(sat, 'v(o)'), 0.78 + 1.2 * (12 - val(sat, 'v(o)')!) / 34.3, 0.01), val(sat, 'v(o)'));
}
// ---- ICL7660S: inverts 5 V into a light load, less its output resistance
{
  const t = run(`${pumpText(data('pump|ICL7660S'))}\nV1 vdd 0 5\nC1 cp cm 10u\nC2 out 0 10u\nRl out 0 10k\nX0 cp cm out vdd 0 FF7660\n`, ['tran 2u 30m 25m 2u uic', 'meas tran vo avg v(out)']);
  const want = -5 * (10000 / (10000 + 60));
  ok('ICL7660S: −5 V in, about −4.97 V out into 10k (60 ohm output resistance)', near(val(t, 'vo'), want, 0.08), val(t, 'vo'));
}
// ---- MC34063A: the oscillator on 1 nF runs at the data sheet's 33 kHz
{
  // FB held high (no regulation asked for): the oscillator alone; its period from where CT crosses the middle rising
  const deck = `${mc34063Text(data('pwm|MC34063A'))}\nV1 vcc 0 12\nVfb fb 0 2\nCt ct 0 1n\nR1 vcc swc 1k\nX0 swc 0 ct fb vcc vcc vcc 0 FF34063\n`;
  const t = run(deck, ['tran 0.1u 300u 100u 0.1u uic', 'meas tran hi max v(ct)', 'meas tran lo min v(ct)', 'meas tran pp pp v(ct)']);
  ok('MC34063A: CT swings 0.915 V (the swing that gives its 33 kHz on 1 nF)', near(val(t, 'pp'), 0.915, 0.03), `${val(t, 'lo')} to ${val(t, 'hi')}`);
  const sw = (lo: number, hi: number) => 1e-9 * (hi - lo) * (1 / 35e-6 + 1 / 220e-6);
  ok('MC34063A: so its period is the data sheet 30.3 µs (33 kHz)', near(sw(val(t, 'lo')!, val(t, 'hi')!), 1 / 33e3, 1.5e-6), `${(sw(val(t, 'lo')!, val(t, 'hi')!) * 1e6).toFixed(2)} µs`);
}
// ---- TL494C: f = k/(RT·CT): 12k and 10 nF give the data sheet's 10 kHz
{
  const deck = `${tl494Text(data('pwm|TL494C'))}\nV1 vcc 0 15\nRt rt 0 12k\nCt ct 0 10n\nVfb fb 0 0\nVd dtc 0 0\nR1 vcc c1 1k\nR2 vcc c2 1k\nX0 0 0 0 0 fb dtc ct rt c1 0 c2 0 ref ref vcc 0 FF494\n`;
  const t = run(deck, ['tran 0.2u 1.2m 0.2m 0.2u uic', 'meas tran pp pp v(ct)', 'meas tran c1 avg v(c1)', 'meas tran c2 avg v(c2)']);
  ok('TL494C: the sawtooth peaks at its 3.4 V zero-duty threshold', near(val(t, 'pp'), 3.4, 0.1), val(t, 'pp'));
  // push-pull (OUTCTRL at REF): each output on at most 45 % of the time, so each collector's mean is above 55 % of 15 V
  ok('TL494C: push-pull, each output on about its 45 % maximum duty', near(val(t, 'c1'), 15 * 0.55 + 0.5 * 0.45, 0.6) && near(val(t, 'c2'), 15 * 0.55 + 0.5 * 0.45, 0.6), `${val(t, 'c1')} / ${val(t, 'c2')}`);
}
// ---- part numbers, ordering codes, maker model files, relay pins
{
  const R = (v: string) => ({ id: v, kind: 'relay', ref: 'K1', value: v, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 }) as unknown as CPart;
  const relayLib = specLibrary(SPECS as SpecRow[]).lib;
  ok('an ordering code finds its part: G6A-274P-ST-US-DC5 is the G6A-274P DC5, not the DC24', orderKey('relay', 'G6A-274P-ST-US-DC5', relayLib) === 'relay|G6A-274P DC5', orderKey('relay', 'G6A-274P-ST-US-DC5', relayLib) ?? 'none');
  ok('… "OP07CPZ or OP07CP" is the OP07C; "OP275" is not the OP27', orderKey('opamp', 'OP07CPZ or OP07CP', relayLib) === 'opamp|OP07C' && orderKey('opamp', 'OP275GPZ', relayLib) === null);
  const p = { ...R('SIG 2C 5V RANGE'), mpn: 'G6A-274P-ST-US-DC5' };
  ok('a part with that part number reads the relay data sheet values', valueOf(p, 'rcoil', relayLib)?.v === 125, String(valueOf(p, 'rcoil', relayLib)?.v));
  const q = { ...R('SIG 2C 5V RANGE'), mpn: 'Sealed armature relay 5 V, 2 changeover (Omron G6A-274P type)' };
  ok('a description naming the part ("Omron G6A-274P type", 5 V) finds it too', valueOf(q, 'rcoil', relayLib)?.v === 125);
  const c = { parts: [R('SIG 2C 5V RANGE'), R('OTHER')], wires: [], kinds: {} } as unknown as Circuit;
  const pn = applyPartNumbers(c, 'value,symbol,part number\nSIG 2C 5V RANGE,,G6A-274P-ST-US-DC5\nNOT HERE,,X1\n');
  ok('a part-number table gives the parts of that value their number, and says which rows matched nothing', pn.set === 1 && pn.c.parts[0].mpn === 'G6A-274P-ST-US-DC5' && !pn.c.parts[1].mpn && pn.unmatched.join() === 'NOT HERE');
  const lib1 = `* a maker file\n.model Q2n3904 NPN(IS=6.734f BF=416.4\n+ VAF=74.03)\n.SUBCKT d1n5340b 1 2\nD1 1 3 dz\nX1 3 2 inner\n.model dz D(IS=1e-12 BV=6)\n.ends\n.subckt inner a b\nR1 a b 0.1\n.ends\n.subckt unused a b\nR1 a b 1\n.ends\n`;
  const m1 = extractModel(lib1, 'Q2n3904'),
    m2 = extractModel(lib1, 'd1n5340b');
  ok('a .model card comes out whole, its continuation line joined', !!m1 && m1.type === 'npn' && /VAF=74.03/.test(m1.text));
  ok('a subcircuit comes out with the subcircuits and cards it uses, and nothing else', !!m2 && /\.subckt inner/i.test(m2.text) && /\.model dz D/.test(m2.text) && !/unused/.test(m2.text));
  const ml = modelLibrary([{ name: 'X.LIB', text: lib1, sha256: 'ab' }], readModelLinks('part,model name inside,file,download link,sha256 of the downloaded file\n2N3904,Q2n3904,X.LIB,https://x,ab\n1N5340B,d1n5340b (subcircuit),X.LIB,https://x,cd\nCD4001B,CD4001B,X.LIB,,\n'));
  ok('a links table files each model under its part and kind, checked by checksum where it matches', ml.lib['bjt|2N3904']?.model?.src.includes('checked') === true && !!ml.lib['diode|1N5340B']);
  ok('… and says which file differs from its checksum and which models it has no use for', ml.problems.some(x => /1N5340B.*checksum/.test(x)) && ml.problems.some(x => /CD4001B/.test(x)), ml.problems.join('; '));
  const pins = (xs: [string, string][]) => xs.map(([pin, fn]) => ({ pin, fn, type: 'passive' }));
  const g2 = relaySpec('G2RL-2', pins([['A1', ''], ['A2', ''], ['11', ''], ['12', ''], ['14', ''], ['21', ''], ['22', ''], ['24', '']]));
  ok('EN 50005 relay pins: A1/A2 the coil, n1 common, n2 break, n4 make', JSON.stringify(g2) === JSON.stringify({ coil: ['A1', 'A2'], poles: [{ com: '11', no: '14', nc: '12' }, { com: '21', no: '24', nc: '22' }] }));
  const sg = relaySpec('SIGNAL_RELAY_2C', pins([['1', 'coil'], ['4', '1_com'], ['6', '1_rest'], ['8', '1_on'], ['9', '2_on'], ['11', '2_rest'], ['13', '2_com'], ['16', 'coil']]));
  ok('named relay pins: coil, and each contact by its common, rest and on pins', sg?.poles.length === 2 && sg.poles[1].com === '13' && sg.poles[1].no === '9' && sg.poles[1].nc === '11');
}
// ---- diode curves from the data-sheet table
ok('a diode with three or more forward points gets IS, N and RS (BAT85S: N near 1)', near(lib['diode|BAT85S']?.n?.v as number, 1, 0.05) && (lib['diode|BAT85S']?.rs?.v as number) > 0);
ok('two forward points high up the curve give nothing (the series resistance would pass for N)', !lib['diode|1N5819']?.n);
ok('a zener: breakdown at its test current, in amps', lib['diode|1N4742A']?.bv?.v === 12 && lib['diode|1N4742A']?.ibv?.v === 0.021);
// ---- a filled value table, SELECT values, memory images, VDMOS models, library notes in model cards
{
  const vt = readValueTable(
    'kind,part,value key,parts that need it,first reference,value,unit,unit basis,label,source,condition,note\n' +
      'opamp,OP-07,aol,47,U1,4.99e5,V/V,assumed,calculated,a macromodel,,\n' +
      'logic,CD4511B,vil,21,U2,1.5,V,assumed,generic,a sheet,VDD = 5 V,\n' +
      'asw,CD4051B,roff,40,U3,60,Gohm,assumed,calculated,a sheet,,\n' +
      'relay,KH1,lcoil,2,K1,4.27,H,assumed,generic,a sheet,,"ASSUMES a 24 V coil; if it is 12 V use 1.15 H, if 5 V use 0.20 H."\n' +
      'ecap,22u,ileak,73,C1,,,,not available,,,"send the series"\n',
    DEFS as never,
  );
  ok('a filled table: gain in V/V becomes V/mV, a logic level in volts a share of the supply named', vt.lib['opamp|OP-07']?.aol?.v === 499 && vt.lib['logic|CD4511B']?.vil?.v === 30);
  ok('… a relay coil inductance is filed by coil voltage, the note’s other voltages too, in mH', vt.lib['relay|KH1 DC24']?.lcoil?.v === 4270 && vt.lib['relay|KH1 DC5']?.lcoil?.v === 200 && !vt.lib['relay|KH1']);
  ok('… and "not available" rows are listed, not used', vt.skipped.some(x => /ileak: not available/.test(x)));
  const K = { id: 'k', kind: 'relay', ref: 'K1', value: 'KH1 tap connect 5V DC', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 } as unknown as CPart;
  ok('a relay finds its coil inductance by the coil voltage in its value', valueOf(K, 'lcoil', vt.lib)?.v === 200);
  const pv = applyPartValues({ parts: [{ ...K, kind: 'cap', ref: 'C5', value: '51p SELECT PP' }, { ...K, kind: 'res', ref: 'R9', value: 'SELECT' }], wires: [] } as unknown as Circuit, 'board,reference,value to simulate now\n19,"C5, C6",51 pF\n22,R9,not fitted (open)\n');
  ok('SELECT values come from a table by reference; "not fitted" stays as the value', pv.c.parts[0].value === '51 pF' && pv.c.parts[1].value === 'not fitted (open)' && pv.problems.join() === 'C6 isn\'t in this circuit');
  const img = applyMemoryImages({ parts: [{ ...K, kind: 'my-rom', ref: 'U7', value: '27C64' }], wires: [] } as unknown as Circuit, 'board,chip,image file,sha256,file offset range\n1,U7,a.bin,ab,0002 to 0003 hex\n', [{ name: 'a.bin', bytes: Uint8Array.from([1, 2, 3, 4, 5]), sha256: 'ab' }]);
  ok('a memory image goes into its chip, cut to the address range the table gives', img.set.join() === 'U7' && img.c.parts[0].data?.image?.v === 'base64:' + btoa(String.fromCharCode(3, 4)));
  const vd = vdmosText('.model IRF9530S vdmos pchan VTO=-3.214 RS=0.09611 KP=7.673 RD=0.1247 RG=17.932 mfg=International_Rectifier Vds=-100 CGDMAX=1.40n CGDMIN=4.00E-11 Cjo=2.20E-10 IS=1.27e-25 Rb=0.069 TT=1.506e-07 Cgs=7.55E-10 Ksubthres=0.1');
  ok('a VDMOS power MOSFET card becomes a P-channel level 1 MOSFET with its body diode and the mean gate-drain capacitance', !!vd && /PMOS\(LEVEL=1 KP=7.673 VTO=-3.214/.test(vd) && /Cgd gi di 7\.2e-10/.test(vd) && /Db di db/.test(vd), vd?.split('\n').find(l => /Cgd/.test(l)));
  const q = run('.model Q1 NPN(IS=1E-14 BF=300 Vceo=40 Icrating=200m mfg=NXP)\nV1 c 0 5\nVb b 0 0.65\nQ0 c b 0 Q1\n', ['op', 'print i(v1)']);
  ok('a model card with library notes (mfg=NXP, Vceo, Icrating) runs, the notes left out', (val(q, 'i(v1)') ?? 0) !== 0);
  const pot = (v: string) => isLogPot({ ...K, kind: 'pot', value: v });
  ok('a pot is audio taper only by a letter after a value: "100k A" is, "GRID A GRID1A" is not', pot('100k A') && !pot('GRID A GRID1A'));
  ok('a part whose value is a label takes its number from its part number field, by its kind', valueInText('pot', '9 mm potentiometer 10k linear') === '10k' && valueInText('pot', 'RD901F-40-15R1-B10K-00D') === '10k' && valueInText('ind', 'radial choke 1 mH, 0.2 A') === '1m' && valueInText('res', '0.25 W metal film 4.7 ohm') === '4.7' && valueInText('cap', '3 mm film 100n 63 V') === '100n' && valueInText('res', '9 mm knob') === undefined);
  const indKey = Object.keys(lib).find(k => /^ind\|1120-222K/.test(k));
  ok('an inductor\'s DC resistance comes from its data sheet row (Bourns 1120-222K)', !!indKey && (lib[indKey] as Record<string, { v: number }>).dcr?.v === 1.54, indKey);
}
console.log(`chips: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
