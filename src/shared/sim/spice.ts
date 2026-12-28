// Writing the circuit out as a SPICE netlist (ngspice or LTspice), with notes on anything that doesn't carry over.
// Tubes go out as subcircuits from their own models.
import type { Sim } from '../sim';
import { Ex, parseEx } from '../tubemodel';
import { VT, GMIN, TubeElement } from './elements';

/** A SPICE netlist of exactly what this engine simulates, for ngspice or LTspice. */
export function spice(
  host: Sim,
  o: { title?: string; analysis?: string; dialect?: 'ngspice' | 'ltspice'; hints?: boolean } = {},
): {
  text: string;
  names: Map<string, string>;
  notes: string[];
} {
  const lt = o.dialect === 'ltspice',
    L: string[] = [
      `* ${o.title ?? 'FurForm circuit'}`,
      '* Written by FurForm from the same parts and models its own engine uses.',
    ],
    notes: string[] = [],
    nm = (i: number) => (i < 0 ? '0' : `n${i}`),
    names = new Map<string, string>();
  for (const [r, i] of host.nodeOf) names.set(r, nm(i));
  const subs = new Map<string, string[]>(),
    num = (v: number) => +v.toPrecision(8);
  host.resistors.forEach((res, j) => L.push(`R${j} ${nm(res.a)} ${nm(res.b)} ${num(1 / res.g)}`));
  host.capacitors.forEach((cap, j) => L.push(`C${j} ${nm(cap.a)} ${nm(cap.b)} ${num(cap.c)}`));
  host.inductors.forEach((ind, j) => L.push(`L${j} ${nm(ind.a)} ${nm(ind.b)} ${num(ind.l)}`));
  host.sources.forEach((v, j) => {
    L.push(`V${j} v${j} ${nm(v.b)} ${v.sp}${v.input ? ' AC 1' : ''}`, `RV${j} ${nm(v.a)} v${j} ${num(1 / v.g)}`);
  });
  host.windings.forEach((wind, j) => {
    wind.w.forEach(([a, b], q) => L.push(`LK${j}_${q} ${nm(a)} ${nm(b)} ${num(wind.Lw[q])}`));
    for (let p = 0; p < wind.w.length; p++)
      for (let q = p + 1; q < wind.w.length; q++) L.push(`KK${j}_${p}${q} LK${j}_${p} LK${j}_${q} ${wind.kc}`);
  });
  host.diodes.forEach((diode, j) => {
    const brk = isFinite(diode.bv ?? Infinity)
      ? ` BV=${num(diode.bv!)} IBV=${num(diode.ibv!)} NBV=${num((diode.nvtb ?? diode.nvt) / VT)}`
      : '';
    if (diode.bi)
      // a two-way suppressor as two breakdown diodes back to back; each adds its forward drop, so it clamps a little higher
      L.push(
        `D${j}a ${nm(diode.a)} d${j}m DM${j}`,
        `D${j}b ${nm(diode.b)} d${j}m DM${j}`,
        `.model DM${j} D(IS=${num(diode.is)} N=${num(diode.nvt / VT)}${brk})`,
      );
    else L.push(`D${j} ${nm(diode.a)} ${nm(diode.b)} DM${j}`, `.model DM${j} D(IS=${num(diode.is)} N=${num(diode.nvt / VT)}${brk})`);
  });
  if (host.diodes.some(diode => diode.bi))
    notes.push('Two-way suppressors are written as two diodes back to back, so they clamp about one diode drop higher in SPICE.');
  host.switches.forEach((sw, j) => L.push(`RS${j} ${nm(sw.a)} ${nm(sw.b)} ${num(1 / (sw.on ? sw.gOn : sw.gOff))}`));
  if (host.switches.some(sw => sw.kind === 'neon'))
    notes.push(
      "Neon lamps are written as fixed resistors in their present state, so relaxation oscillators won't oscillate in SPICE.",
    );
  if (host.cores.length)
    notes.push(
      "Transformer cores are linear in SPICE: core saturation and hysteresis are only in FurForm's own engine.",
    );
  host.tubes.forEach((tube, j) => {
    const name = subckt(host, tube, subs, lt);
    const pin = (i: number) => (i === -2 ? nm(tube.pk) : nm(i));
    L.push(
      `X${j} ${pin(tube.pa)} ${tube.kind === 'dio' ? nm(tube.pk) : pin(tube.pg)} ${tube.kind === 'pen' ? pin(tube.ps) : pin(tube.pa)} ${nm(tube.pk)} ${name}`,
    );
  });
  for (const s of subs.values()) L.push(...s);
  {
    const used = new Set(L.join(' ').split(/\s+/));
    for (let i = 0; i < host.n; i++) if (used.has(nm(i))) L.push(`RGMIN${i} ${nm(i)} 0 ${num(1 / GMIN)}`);
  } // the same tiny leak to ground at every node that FurForm uses, so no node floats
  if (o.hints !== false && host.n) {
    host.t = 0;
    host.x.fill(0);
    if (host.dcSolve().ok) {
      const h: string[] = [];
      const used = new Set(L.join(' ').split(/\s+/));
      for (let i = 0; i < host.n; i++) if (used.has(nm(i))) h.push(`V(${nm(i)})=${num(host.x[i])}`);
      for (let i = 0; i < h.length; i += 8) L.push('.nodeset ' + h.slice(i, i + 8).join(' '));
      notes.push(
        "Starting hints (.nodeset) come from FurForm's own DC solution; the SPICE engine still finds its own answer.",
      );
    }
  }
  L.push(
    '.options method=gear maxord=2 reltol=1e-4 gmin=1e-12 itl1=500 itl4=200',
    '.temp 27',
    o.analysis ?? '.op',
    '.end',
  );
  return { text: L.join('\n'), names, notes };
}

export function subckt(host: Sim, tube: TubeElement, subs: Map<string, string[]>, lt: boolean): string {
  const d = tube.tab.def,
    key = `${tube.tab === undefined ? '' : JSON.stringify(d.kind === 'flat' ? { n: d.flat.name, s: d.flat.src, a: d.asTriode } : d)}|${tube.kind}|${tube.k}|${tube.tab.gridOwn}`;
  let name = 'TUBE' + (subs.size + 1);
  for (const [k, v] of subs) if (k === key) return v[0].split(' ')[1];
  const k = tube.k,
    L: string[] = [`.subckt ${name} a g s k`];
  const ex = (e: Ex, map: (n: string) => string): string => {
    switch (e.k) {
      default:
        return '0';
      case 'n':
        return String(e.v);
      case 'p':
        return e.n;
      case 'v':
        return e.b === '0' || e.b === 'GND' ? `V(${map(e.a)})` : `V(${map(e.a)},${map(e.b)})`;
      case 'u':
        return e.o === '!' ? `(1-(${ex(e.x, map)}))` : `(${e.o}(${ex(e.x, map)}))`;
      case 'b':
        return e.o === '^' || e.o === '**'
          ? lt
            ? `pwr(${ex(e.a, map)},${ex(e.b, map)})`
            : `pwr(abs(${ex(e.a, map)}),${ex(e.b, map)})`
          : `(${ex(e.a, map)}${e.o}${ex(e.b, map)})`;
      case 'f': {
        const a = e.a.map(x => ex(x, map));
        switch (e.n) {
          case 'PWR':
            return lt ? `pwr(${a[0]},${a[1]})` : `pwr(abs(${a[0]}),${a[1]})`;
          case 'PWRS':
            return lt ? `pwrs(${a[0]},${a[1]})` : `pwr(${a[0]},${a[1]})`;
          case 'EXP':
            return `exp(min(${a[0]},700))`;
          case 'LOG':
          case 'LN':
            return `ln(max(${a[0]},1e-30))`;
          case 'LOG10':
            return `log10(max(${a[0]},1e-30))`;
          case 'SQRT':
            return `sqrt(max(${a[0]},0))`;
          case 'IF':
            return lt ? `if(${a[0]},${a[1]},${a[2]})` : `((${a[0]})?(${a[1]}):(${a[2]}))`;
          case 'LIMIT':
            return `min(max(${a[0]},${a[1]}),${a[2]})`;
          case 'URAMP':
            return `uramp(${a[0]})`;
          case 'SGN':
            return `sgn(${a[0]})`;
          default:
            return `${e.n.toLowerCase()}(${a.join(',')})`;
        }
      }
    }
  };
  if (d.kind === 'flat') {
    const f = d.flat,
      port = (i: number) => {
        if (i < 0) return '0';
        if (i < f.pins.length) {
          const r = f.roles[i];
          return r === 'A'
            ? 'a'
            : r === 'G1'
              ? 'g'
              : r === 'G2'
                ? d.asTriode
                  ? 'a'
                  : 's'
                : r === 'K' || r === 'G3'
                  ? 'k'
                  : r === 'H'
                    ? '0'
                    : `x${i}`;
        }
        return `x${i}`;
      };
    // a role this circuit leaves unused (the second anode of a twin diode) is tied to the cathode
    const firstA = f.roles.indexOf('A'),
      portUse = (i: number) => (i < f.pins.length && f.roles[i] === 'A' && i !== firstA ? 'k' : port(i)),
      map = (s: string) => portUse(/^N(\d+)$/i.test(s) ? +s.slice(1) : -1);
    f.els.forEach((e, j) => {
      if (e.t === 'E') L.push(`BE${j} ${portUse(e.n)} ${portUse(e.m)} V=${ex(parseEx(e.x), map)}`);
      else if (e.t === 'G')
        L.push(`BG${j} ${portUse(e.n)} ${portUse(e.m)} I=${k !== 1 ? `${k}*` : ''}(${ex(parseEx(e.x), map)})`);
      else if (e.t === 'R') L.push(`R${j} ${portUse(e.n)} ${portUse(e.m)} ${e.r}`);
      else if (e.t === 'D')
        L.push(
          `D${j} ${portUse(e.n)} ${portUse(e.m)} DG${j}`,
          `.model DG${j} D(IS=${e.is} N=${e.nn}${e.rs ? ` RS=${e.rs}` : ''})`,
        );
    });
    if (!tube.tab.gridOwn && tube.kind !== 'dio') L.push(`BGG g k I=${tube.tab.gridK * k}*pwr(uramp(V(g,k)),1.5)`);
  } else if (d.kind === 'kt')
    L.push(
      `BA a k I=${k}*2/${d.kg1}*pwr(uramp(uramp(V(a,k))/${d.kp}*ln(1+exp(min(${d.kp}*(1/${d.mu}+V(g,k)/sqrt(${d.kvb}+pwr(uramp(V(a,k)),2))),700)))),${d.ex})`,
      `BGG g k I=${tube.tab.gridK * k}*pwr(uramp(V(g,k)),1.5)`,
      'RS s k 1e12',
    );
  else if (d.kind === 'kp')
    L.push(
      `BA a k I=${k}*2/${d.kg1}*pwr(uramp(uramp(V(s,k))/${d.kp}*ln(1+exp(min(${d.kp}*(1/${d.mu}+V(g,k)/max(V(s,k),1e-3)),700)))),${d.ex})*atan(uramp(V(a,k))/${d.kvb})`,
      `BS s k I=${k}*pwr(uramp(V(g,k)+uramp(V(s,k))/${d.mu}),${d.ex})/${d.kg2}`,
      `BGG g k I=${tube.tab.gridK * k}*pwr(uramp(V(g,k)),1.5)`,
    );
  else L.push(`BA a k I=${k}*${d.k}*pwr(uramp(V(a,k)),1.5)`, 'RG g k 1e12', 'RS s k 1e12');
  L.push(`.ends ${name}`);
  subs.set(key, L);
  void name;
  return L[0].split(' ')[1];
}
