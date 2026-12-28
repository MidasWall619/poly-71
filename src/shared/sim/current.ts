// The current through a voltage source at the DC operating point, from the other parts at its nodes.
// A source is a large conductance in this solver, so g·(Va − Vb − v) loses the small current of a high-voltage node in
// rounding (a 0.25 µA leak at 250 V reads 0.256 µA). The sum of the other branch currents at the node has no such loss.
import type { Sim } from '../sim';
import { diodeIV, GMIN, LDC, type VoltageSource } from './elements';

/** Current into the source's + node, through it, out of its − node (SPICE's sign), at the DC solution in host.x. */
export function dcSourceCurrent(host: Sim, s: VoltageSource): number {
  const X = host.V0,
    direct = s.g * (X(s.a) - X(s.b) - s.v);
  const side = (node: number) => {
    // currents leaving the node through everything but s, and how much rounding they carry
    let sum = GMIN * X(node),
      err = 0;
    const two = (a: number, b: number, g: number) => {
      if (a !== node && b !== node) return;
      const i = g * (X(a) - X(b));
      sum += a === node ? i : -i;
      err += Math.abs(g) * (Math.abs(X(a)) + Math.abs(X(b)));
    };
    for (const r of host.resistors) two(r.a, r.b, r.g);
    for (const v of host.sources)
      if (v !== s && (v.a === node || v.b === node)) {
        const i = v.g * (X(v.a) - X(v.b) - v.v);
        sum += v.a === node ? i : -i;
        err += v.g * (Math.abs(X(v.a)) + Math.abs(X(v.b)) + Math.abs(v.v));
      }
    for (const d of host.diodes)
      if (d.a === node || d.b === node) {
        const i = diodeIV(d, X(d.a) - X(d.b))[0];
        sum += d.a === node ? i : -i;
      }
    for (const w of host.switches) two(w.a, w.b, w.on ? w.gOn : w.gOff);
    for (const l of host.inductors) two(l.a, l.b, LDC);
    for (const w of host.windings) for (const [a, b] of w.w) two(a, b, LDC);
    for (const d of host.devices)
      d.nodes.forEach((n, p) => {
        // I holds the current into the device at each terminal, at the accepted point
        if (n === node) sum += d.I[p];
      });
    // tubes and saturating cores aren't summed here: a node with one keeps the direct reading
    for (const t of host.tubes) if ([t.pa, t.pg, t.ps, t.pk].includes(node)) return null;
    for (const c of host.cores) if (c.a === node || c.b === node) return null;
    return { sum, err };
  };
  let best: { i: number; err: number } | null = null;
  for (const [node, sign] of [
    [s.a, -1],
    [s.b, 1],
  ] as const) {
    if (node < 0) continue;
    const r = side(node);
    if (r && (!best || r.err < best.err)) best = { i: sign * r.sum, err: r.err };
  }
  // keep the direct reading unless the sum is the finer one (it carries less rounding than g·|V|)
  const directErr = s.g * (Math.abs(X(s.a)) + Math.abs(X(s.b)) + Math.abs(s.v));
  return best && best.err < directErr ? best.i : direct;
}
