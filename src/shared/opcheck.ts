// Reads a simulated operating point and flags parts that are past, or close to, what they are rated for.
import { KIND, nets, netNames, type Circuit, type CPart } from './circuit';
import { fuseOf, meterOf, lampOf, ptxOf, heaterOf, ratedW, ratedV } from './sim/values';
import { type OpResult, type Stat, type TubeSpec } from './sim/types';

/** How serious a flag is: bad (past a rating), warn (close to one), info. */
export type Level = 'bad' | 'warn' | 'info';
/** One finding about the operating point, optionally about one part. */
export interface Flag {
  level: Level;
  part?: string;
  text: string;
}
/** checkOp()'s findings, and each net's voltage written for people, to print on the schematic. */
export interface Check {
  flags: Flag[];
  volts: Map<string, string>;
  lines: Map<string, string[]>;
  worst: Level | 'ok';
  heat?: Heaters;
}
/** The heater load: each tube's heater, and the total current at each heater voltage. */
export interface Heaters {
  rows: { ref: string; type: string; v: number; a: number; heat: string }[];
  byV: Record<string, number>;
  winding?: { v: number; a: number };
  over: boolean;
  missing: string[];
}
/** Adds up every tube's heater current by heater voltage, and checks it against the power transformer's heater winding. */
export function heaters(circuit: Circuit, tubes: Record<string, TubeSpec>): Heaters {
  const rows: Heaters['rows'] = [],
    byV: Record<string, number> = {},
    seen = new Set<string>(),
    missing: string[] = [],
    ptx = circuit.parts.find(part => part.kind === 'ptx'),
    w = ptx ? ptxOf(ptx.value) : null;
  for (const p of circuit.parts) {
    if (!/^(triode|pentode|tdiode)$/.test(p.kind) || seen.has(p.ref)) continue;
    seen.add(p.ref);
    const h = tubes[p.value.toUpperCase()]?.heat;
    if (!h) {
      missing.push(`${p.ref} ${p.value}`);
      continue;
    }
    const want = w ? w.ht : 6.3,
      a = heaterOf(h, want),
      match = /([\d.]+)\s*\/\s*([\d.]+)/.exec(h),
      v = a ? want : match ? parseFloat(match[1]) : 0,
      amp = a || (match ? parseFloat(match[2]) : 0);
    rows.push({ ref: p.ref, type: p.value, v, a: amp, heat: h });
    byV[String(v)] = (byV[String(v)] ?? 0) + amp;
  }
  const on = w ? (byV[String(w.ht)] ?? 0) : 0;
  return {
    rows,
    byV,
    winding: w && isFinite(w.ha) ? { v: w.ht, a: w.ha } : undefined,
    over: !!(w && isFinite(w.ha) && on > w.ha),
    missing,
  };
}

/** A voltage for people to read (mV or V). */
export const fmtV = (v: number) => {
  const a = Math.abs(v);
  if (a < 5e-4) return '0 V';
  return `${v < 0 ? '−' : ''}${a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a >= 1 ? a.toFixed(2) : a.toFixed(3)} V`;
};
/** A current for people to read (µA, mA or A). */
export const fmtI = (i: number) => {
  const a = Math.abs(i),
    s = i < 0 ? '−' : '';
  return a >= 1
    ? `${s}${a.toFixed(2)} A`
    : a >= 1e-3
      ? `${s}${(a * 1e3).toFixed(a >= 0.1 ? 0 : a >= 0.01 ? 1 : 2)} mA`
      : `${s}${(a * 1e6).toFixed(a >= 1e-4 ? 0 : 1)} µA`;
};
/** A power for people to read (mW or W). */
export const fmtW = (p: number) => {
  const a = Math.abs(p);
  return a >= 1
    ? `${a.toFixed(a >= 10 ? 1 : 2)} W`
    : a >= 1e-3
      ? `${(a * 1e3).toFixed(0)} mW`
      : `${(a * 1e6).toFixed(0)} µW`;
};
/** Reverse voltage and average current ratings, from the makers' datasheets. */
const PIV: [RegExp, number, number][] = [
  [/1N4001\b/, 50, 1],
  [/1N4002\b/, 100, 1],
  [/1N4003\b/, 200, 1],
  [/1N4004\b/, 400, 1],
  [/1N4005\b/, 600, 1],
  [/1N4006\b/, 800, 1],
  [/1N4007|UF4007/, 1000, 1],
  [/1N540[0-8]/, 1000, 3],
  [/1N4148|1N914/, 100, 0.2],
  [/1N34/, 60, 0.05],
];
/** Standard wattages to suggest: at least twice what the part burns. */
export const pickW = (p: number) =>
  [0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 25, 50].find(w => w >= 2 * p) ?? Math.ceil(p * 2);
/** The smallest standard capacitor voltage rating with a quarter to spare above v volts. */
export const pickV = (v: number) =>
  [16, 25, 35, 50, 63, 100, 160, 250, 350, 400, 450, 500, 630, 1000, 1600, 2000, 3000].find(r => r >= 1.25 * v) ??
  Math.ceil((v * 1.5) / 100) * 100;

/** Ratings come from the part's value or its data; a rating nobody has filled in is reported, never assumed. */
export function checkOp(
  circuit: Circuit,
  op: OpResult,
  tubes: Record<string, TubeSpec>,
  data: Record<string, Record<string, number | string>> = {},
): Check {
  const flags: Flag[] = [],
    lines = new Map<string, string[]>(),
    volts = new Map<string, string>(),
    nm = nets(circuit),
    names = netNames(circuit);
  const ref = (part: CPart) => part.ref + (part.unit ?? '');
  const say = (part: CPart, ...l: string[]) => lines.set(part.id, [...(lines.get(part.id) ?? []), ...l]);
  const flag = (level: Level, part: CPart, text: string) =>
    flags.push({ level, part: part.id, text: `${ref(part)}: ${text}` });
  for (const [root, st] of Object.entries(op.nodes))
    volts.set(
      root,
      fmtV(st.mean) + (op.ac && st.max - st.min > 0.05 ? `, ${fmtV(st.max - st.min).replace(' V', '')} V ripple` : ''),
    );
  if (!op.ok)
    return {
      flags: [{ level: 'bad', text: op.warn[op.warn.length - 1] ?? 'No operating point.' }],
      volts,
      lines,
      worst: 'bad',
    };
  for (const w of op.warn) flags.push({ level: 'info', text: w });
  for (const p of circuit.parts)
    if (p.kind === 'ppxfmr') {
      const q = op.parts[p.id]?.q;
      if (!q) continue;
      const a = Math.abs(q.ip1?.mean ?? 0),
        b = Math.abs(q.ip2?.mean ?? 0),
        d = Math.abs(a - b) / Math.max(1e-9, (a + b) / 2);
      say(p, `plate currents ${fmtI(a)} and ${fmtI(b)}`);
      if (a + b > 0.01 && d > 0.1)
        flag(
          'warn',
          p,
          `the two halves draw ${fmtI(a)} and ${fmtI(b)}, ${Math.round(d * 100)}% apart. Unbalanced current saturates the core and lets hum through: match the output tubes.`,
        );
    }
  for (const p of circuit.parts) {
    const q = op.parts[p.id]?.q;
    if (!q) continue;
    const g = (k: string): Stat => q[k] ?? { mean: 0, rms: 0, min: 0, max: 0 };
    const across = (a: string, b: string) => {
      const A = g(`v:${a}`),
        B = g(`v:${b}`);
      return {
        mean: A.mean - B.mean,
        peak: Math.max(Math.abs(A.max - B.min), Math.abs(A.min - B.max), Math.abs(A.mean - B.mean)),
      };
    };
    const dv = (k: string) => {
        const v = data[p.id]?.[k];
        return typeof v === 'number' && isFinite(v) ? v : NaN;
      },
      noRating = (what: string) => flag('info', p, `has no ${what} filled in, so it isn't checked against one.`);
    switch (p.kind) {
      case 'res': {
        const P = Math.abs(g('p').mean),
          W = ratedW(p.value) > 0 ? ratedW(p.value) : dv('pmax'),
          VM = dv('vmax'),
          v = across('a', 'b');
        say(p, `${fmtV(v.mean)} across, ${fmtI(g('i').mean)}, ${fmtW(P)}${W > 0 ? ` of ${W} W` : ''}`);
        if (W > 0) {
          if (P > W) flag('bad', p, `burns ${fmtW(P)}, more than its ${W} W rating. Use ${pickW(P)} W or more.`);
          else if (P > 0.6 * W) flag('warn', p, `runs hot at ${fmtW(P)}, over 60% of its ${W} W rating.`);
        } else noRating('power rating');
        if (VM > 0) {
          if (v.peak > VM) flag('bad', p, `has ${fmtV(v.peak)} across it, over its ${VM} V working voltage.`);
        } else noRating('maximum working voltage');
        break;
      }
      case 'pot': {
        const P = Math.abs(g('p').mean),
          W = dv('pmax');
        say(p, `wiper at ${fmtV(g('v:w').mean)}, ${fmtW(P)}`);
        if (W > 0) {
          if (P > W) flag('bad', p, `dissipates ${fmtW(P)}, over its ${W} W rating.`);
          else if (P > 0.6 * W) flag('warn', p, `dissipates ${fmtW(P)}, over 60% of its ${W} W rating.`);
        } else noRating('power rating');
        break;
      }
      case 'cap':
      case 'ecap':
      case 'vcap': {
        const [a, b] = p.kind === 'ecap' ? ['+', '−'] : ['a', 'b'],
          v = across(a, b),
          R = ratedV(p.value) > 0 ? ratedV(p.value) : dv('vmax');
        say(p, `${fmtV(v.mean)} across${op.ac ? `, ${fmtV(v.peak)} peak` : ''}${R > 0 ? `, rated ${R} V` : ''}`);
        if (!(R > 0)) noRating('voltage rating');
        else if (v.peak > R) flag('bad', p, `sees ${fmtV(v.peak)}, over its ${R} V rating. Use ${pickV(v.peak)} V.`);
        else if (v.peak > 0.8 * R)
          flag('warn', p, `sees ${fmtV(v.peak)} on a ${R} V rating, under the usual 25% margin.`);
        else if (!(R > 0) && v.peak > 50)
          flag(
            'info',
            p,
            `has no voltage rating in its value; it sees ${fmtV(v.peak)}, so pick ${pickV(v.peak)} V or more (type it like “${p.value} ${pickV(v.peak)}V”).`,
          );
        if (p.kind === 'ecap' && v.mean < -1)
          flag(
            'bad',
            p,
            `is in backwards: its minus end sits ${fmtV(-v.mean)} above its plus end. Electrolytics fail, sometimes violently, when reversed.`,
          );
        break;
      }
      case 'canecap': {
        const R = ratedV(p.value);
        for (const s of ['+1', '+2', '+3']) {
          const v = across(s, '−');
          if (Math.abs(v.mean) < 0.01) continue;
          say(p, `section ${s.slice(1)}: ${fmtV(v.mean)}`);
          if (R > 0 && v.peak > R)
            flag('bad', p, `section ${s.slice(1)} sees ${fmtV(v.peak)}, over its ${R} V rating.`);
          if (v.mean < -1) flag('bad', p, `section ${s.slice(1)} is reversed.`);
        }
        break;
      }
      case 'triode':
      case 'pentode':
      case 'tdiode': {
        const spec = tubes[p.value.toUpperCase()],
          va = g('v:a').mean - g('v:k').mean,
          ia = g('ia').mean,
          pa = g('pa').mean,
          PA = spec?.pa || (dv('pa') > 0 ? dv('pa') : 0),
          VA = spec?.va || (dv('va') > 0 ? dv('va') : 0),
          PG2 = dv('pg2');
        if (!PA && p.kind !== 'tdiode') noRating('plate dissipation rating');
        if (p.kind === 'tdiode') {
          say(p, `${fmtI(ia)} average, ${fmtI(g('ia').max)} peak`);
          break;
        }
        const vg = g(p.kind === 'pentode' ? 'v:g1' : 'v:g').mean - g('v:k').mean;
        say(
          p,
          `plate ${fmtV(g('v:a').mean)}, cathode ${fmtV(g('v:k').mean)}, grid to cathode ${fmtV(vg)}`,
          `plate current ${fmtI(ia)}, dissipation ${fmtW(pa)}${PA ? ` of ${PA} W (${Math.round((pa / PA) * 100)}%)` : ''}`,
        );
        if (p.kind === 'pentode') {
          const pg2 = g('pg2').mean;
          say(p, `screen ${fmtV(g('v:g2').mean)}, ${fmtI(g('ig2').mean)}, ${fmtW(pg2)}`);
          if (PG2 > 0) {
            if (pg2 > PG2)
              flag(
                'bad',
                p,
                `screen grid dissipates ${fmtW(pg2)}, over its ${PG2} W rating. Add or raise the screen resistor.`,
              );
            else if (pg2 > 0.85 * PG2)
              flag('warn', p, `screen grid runs at ${Math.round((pg2 / PG2) * 100)}% of its ${PG2} W rating.`);
          } else noRating('screen dissipation rating');
        }
        if (PA && pa > PA)
          flag(
            'bad',
            p,
            `plate dissipates ${fmtW(pa)}, over its ${PA} W rating (${Math.round((pa / PA) * 100)}%). It will redplate. Raise the cathode resistor or plate load.`,
          );
        else if (PA && pa > 0.85 * PA)
          flag(
            'warn',
            p,
            `plate runs at ${Math.round((pa / PA) * 100)}% of its ${PA} W rating. Fine for a hot amp, short for tube life; 70% is the usual target.`,
          );
        if (VA && g('v:a').max - g('v:k').min > VA * 1.1 && va > 0)
          flag(
            'warn',
            p,
            `plate-to-cathode voltage reaches ${fmtV(Math.max(va, g('v:a').max - g('v:k').min))}, above the ${VA} V design maximum.`,
          );
        if (vg > 0.2)
          flag('warn', p, `grid sits ${fmtV(vg)} positive of the cathode, so grid current flows. Check the bias.`);
        if (ia < 2e-6 && va > 20) flag('info', p, 'is cut off: no plate current flows at this bias.');
        break;
      }
      case 'diode':
      case 'led':
      case 'selen': {
        const rv = Math.max(0, -(g('v:a').min - g('v:k').max), -(g('v:a').mean - g('v:k').mean)),
          i = g('i'),
          u = p.value.toUpperCase(),
          pv = PIV.find(([re]) => re.test(u));
        say(
          p,
          `${fmtI(i.mean)} average${op.ac ? `, ${fmtI(i.max)} peak, ${fmtV(rv)} reverse peak` : `, ${fmtV(g('v:a').mean - g('v:k').mean)} forward`}`,
        );
        if (p.kind === 'led') {
          const im = dv('imax') * 1e-3;
          if (im > 0) {
            if (i.mean > im)
              flag('bad', p, `carries ${fmtI(i.mean)}, over its ${fmtI(im)} rating. Add series resistance.`);
            else if (i.mean > 0.8 * im) flag('warn', p, `runs at ${fmtI(i.mean)}, over 80% of its ${fmtI(im)} rating.`);
          } else noRating('maximum current');
        } else if (dv('piv') > 0 && !pv) {
          const P2 = dv('piv');
          if (rv > P2) flag('bad', p, `sees ${fmtV(rv)} reverse, past its ${P2} V rating.`);
          else if (rv > 0.8 * P2) flag('warn', p, `sees ${fmtV(rv)} reverse on a ${P2} V part.`);
        } else if (!pv) noRating('reverse voltage rating');
        else if (pv) {
          if (rv > pv[1])
            flag(
              'bad',
              p,
              `sees ${fmtV(rv)} reverse, past the ${pv[1]} V the ${p.value} can block. Use a 1N4007 or two in series.`,
            );
          else if (rv > 0.8 * pv[1]) flag('warn', p, `sees ${fmtV(rv)} reverse on a ${pv[1]} V part.`);
          if (Math.abs(i.mean) > pv[2]) flag('bad', p, `averages ${fmtI(i.mean)}, over its ${pv[2]} A rating.`);
        }
        break;
      }
      case 'fuse': {
        const I = g('i').rms,
          R = fuseOf(p.value);
        if (!isFinite(R)) {
          say(p, `${fmtI(I)} rms`);
          noRating('current rating in its value');
          break;
        }
        say(p, `${fmtI(I)} rms of ${R} A`);
        if (I > R) flag('bad', p, `would blow: ${fmtI(I)} through a ${R} A fuse.`);
        else if (I > 0.75 * R)
          flag('warn', p, `runs at ${Math.round((I / R) * 100)}% of its rating; nuisance blows are likely.`);
        break;
      }
      case 'lamp': {
        const I = g('i').rms,
          L0 = lampOf(p.value),
          L = { A: isFinite(L0.A) ? L0.A : dv('ir') };
        say(p, `${fmtI(I)} of ${fmtI(L.A)} rated`);
        if (I > 1.15 * L.A)
          flag('warn', p, `is overdriven (${Math.round((I / L.A) * 100)}% current) and will burn out early.`);
        else if (I < 0.5 * L.A && I > 1e-4) flag('info', p, 'glows dim at under half its rated current.');
        break;
      }
      case 'meter': {
        const m = meterOf(p.value),
          r = m.volt ? Math.abs(g('v:+').mean - g('v:−').mean) : Math.abs(g('i').mean);
        if (!isFinite(m.full)) {
          say(p, `reads ${m.volt ? fmtV(r) : fmtI(r)}`);
          noRating('full-scale reading in its value');
          break;
        }
        say(p, `reads ${m.volt ? fmtV(r) : fmtI(r)} of ${m.volt ? fmtV(m.full) : fmtI(m.full)}`);
        if (r > m.full * 1.02) flag('bad', p, 'is pinned past full scale. Add a shunt or a multiplier resistor.');
        break;
      }
      case 'neon': {
        say(p, `${op.parts[p.id].state ?? 'dark'}, ${fmtI(g('i').mean)}`);
        const im = dv('imax') * 1e-3;
        if (im > 0) {
          if (g('i').max > im)
            flag('warn', p, `passes ${fmtI(g('i').max)}, over its ${fmtI(im)} rating. Raise its series resistor.`);
        } else noRating('maximum current');
        break;
      }
      case 'dc':
        say(p, `delivers ${fmtI(g('i').mean)}, ${fmtW(g('p').mean)}`);
        break;
      case 'spk':
        say(p, `${fmtW(g('p').mean)} average`);
        break;
      case 'xfmr': {
        const ip = g('ip').mean;
        say(p, `${fmtI(ip)} DC in the primary`);
        if (Math.abs(ip) > 0.01)
          flag('info', p, `carries ${fmtI(ip)} of DC in its primary, so it must be a gapped single-ended transformer.`);
        break;
      }
      case 'ptx':
        say(p, `HV winding ${fmtI(g('ihv').rms)} rms, heaters ${fmtI(g('ih').rms)} rms`);
        break;
      case 'relay':
      case 'sw':
      case 'hgsw': {
        const s = op.parts[p.id].state;
        if (s) say(p, s);
        break;
      }
    }
  }
  // grids with no DC path to anything float; the simulator holds them near 0 V, a real one won't
  for (const p of circuit.parts)
    if (p.kind === 'triode' || p.kind === 'pentode') {
      const pin = p.kind === 'pentode' ? 'g1' : 'g',
        r = nm.get(`${p.id}.${pin}`);
      const dcPath = circuit.wires.some(wire =>
        [wire.a, wire.b].some(
          end =>
            nm.get(`${end.part}.${end.pin}`) === r &&
            !(end.part === p.id && end.pin === pin) &&
            !/^(cap|vcap|xtal)$/.test(circuit.parts.find(part => part.id === end.part)?.kind ?? ''),
        ),
      );
      if (!dcPath)
        flag(
          'warn',
          p,
          `grid has no DC path to ground (${names.of({ part: p.id, pin })}). Add a grid leak resistor or it will drift.`,
        );
    }
  void KIND;
  const heat = heaters(circuit, tubes);
  if (heat.winding) {
    const on = heat.byV[String(heat.winding.v)] ?? 0,
      ptx = circuit.parts.find(part => part.kind === 'ptx')!;
    if (on > heat.winding.a)
      flag(
        'bad',
        ptx,
        `the tubes' heaters draw ${on.toFixed(2)} A from a ${heat.winding.a} A ${heat.winding.v} V winding. It will run hot and the heater voltage will sag.`,
      );
    else if (on > 0.85 * heat.winding.a)
      flag('warn', ptx, `heaters draw ${on.toFixed(2)} A of the ${heat.winding.a} A winding, close to its limit.`);
  }
  const order: Level[] = ['bad', 'warn', 'info'];
  flags.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  return {
    heat,
    flags,
    volts,
    lines,
    worst: flags.some(f => f.level === 'bad') ? 'bad' : flags.some(f => f.level === 'warn') ? 'warn' : 'ok',
  };
}
