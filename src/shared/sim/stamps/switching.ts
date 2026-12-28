// Diodes, LEDs, selenium rectifiers, switches (including mercury tilt switches) and neon lamps.
import { stampDiodeModel } from './chips';
import { VT, diodeIV } from '../elements';
import { isZener, isTwoWay } from '../../circuit';
import { knobOf } from '../values';
import type { PartStamp } from './context';

/** Part kinds: 'diode', 'led', 'selen'. */
export function stampDiode(ctx: PartStamp): void {
  const { D, add, e, has, nn, p0, refNow, res, two, host } = ctx;
  // a diode with its own SPICE model in its data is laid in as that model
  if (ctx.hasText('model')) return stampDiodeModel(ctx);

  const mid = nn();
  res(mid, e('k'), D('rs'), false);
  // reverse breakdown: a zener or suppressor must have it; any other diode uses it when its data gives it
  const brk = isZener(p0) || has('bv'),
    n = D('n');
  const d = add(host.diodes, {
    a: e('a'),
    b: mid,
    is: D('is'),
    nvt: n * VT,
    vl: 0,
    ref: refNow,
    ...(brk
      ? { bv: D('bv'), ibv: D('ibv'), nvtb: (has('nbv') ? D('nbv') : n) * VT, bi: isTwoWay(p0) }
      : {}),
  });
  two(
    x => {
      const v = (d.a < 0 ? 0 : x[d.a]) - (d.b < 0 ? 0 : x[d.b]);
      return diodeIV(d, v)[0];
    },
    'a',
    'k',
  );
  return;
}

/** Part kinds: 'sw', 'hgsw'. */
export function stampSwitch(ctx: PartStamp): void {
  const { D, V, e, ideal, p, sw, host } = ctx;

  const on = p.kind === 'sw' ? knobOf(p, 1) >= 0.5 : knobOf(p, 0) >= 0.5,
    s0 = sw(e('a'), e('b'), on, 'sw', ideal(D('rcon') * 1e-3), 1 / (D('rins') * 1e6));
  host.meters.push({
    part: p,
    f: x => {
      const va = V('a')(x),
        vb = V('b')(x);
      return { 'v:a': va, 'v:b': vb, i: (va - vb) * (s0.on ? s0.gOn : s0.gOff) };
    },
    state: () => (s0.on ? 'closed' : 'open'),
  });
  return;
}

/** Part kinds: 'msw', a switch with any number of poles and positions; its contact table is on the part. */
export function stampMultiSwitch(ctx: PartStamp): void {
  const { D, V, e, ideal, need, p0, sw, host } = ctx;

  const t = p0.contacts;
  need(!!t && t.positions.length > 0, 'has no contact table: send its pin table');
  const n = t!.positions.length,
    at = Math.round(knobOf(p0, 0) * (n - 1)),
    gOn = ideal(D('rcon') * 1e-3),
    gOff = 1 / (D('rins') * 1e6),
    key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`),
    pairs = new Map<string, [string, string]>();
  for (const l of t!.closed) for (const [a, b] of l) pairs.set(key(a, b), [a, b]);
  const shut = new Set(t!.closed[at].map(([a, b]) => key(a, b)));
  const els = [...pairs].map(([k, [a, b]]) => ({ a, b, s: sw(e(a), e(b), shut.has(k), 'sw', gOn, gOff) }));
  host.meters.push({
    part: p0,
    f: x => {
      const o: Record<string, number> = {};
      for (const el of els) o[`i:${el.a}-${el.b}`] = (V(el.a)(x) - V(el.b)(x)) * (el.s.on ? el.s.gOn : el.s.gOff);
      return o;
    },
    state: () => t!.positions[at],
  });
}

/** Part kinds: 'neon'. */
export function stampNeonLamp(ctx: PartStamp): void {
  const { D, e, sw, two, host } = ctx;

  const s0 = sw(e('a'), e('b'), false, 'neon', 1 / (D('rd') * 1e3), 1 / (D('roff') * 1e9), {
    strike: D('vs'),
    maint: D('vm'),
    iext: D('iext') * 1e-6,
    i: 0,
  });
  two(() => s0.i ?? 0, 'a', 'b');
  host.meters[host.meters.length - 1].state = () => (s0.on ? 'lit' : 'dark');
  return;
}
