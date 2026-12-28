// Transformers (output, push-pull and power) and relays.
import { MYK } from '../../circuit';
import type { Relay } from '../elements';
import { CoupledWindings, coupled, VoltageSource } from '../elements';
import { xfmrOf, ptxOf, heaterOf } from '../values';
import type { PartStamp } from './context';

/** Part kinds: 'xfmr', 'ppxfmr'. */
export function stampOutputTransformer(ctx: PartStamp): void {
  const { D, V, add, cap, e, need, nn, p, refNow, res, sat, vary, host } = ctx;

  const pp = p.kind === 'ppxfmr',
    q = xfmrOf(p.value);
  need(q.zp > 0 && q.zs > 0, 'needs its impedances in its value, like 5k:8');
  const Lp = D('lp') * vary,
    Ls = (Lp * q.zs) / q.zp,
    llk = D('llk') * 1e-3,
    kc = Math.sqrt(Math.max(0, 1 - llk / Lp)),
    xs = nn();
  let wind: CoupledWindings;
  need(kc > 0, 'has a leakage inductance as big as its primary inductance');
  if (pp) {
    const x1 = nn(),
      x2 = nn();
    res(e('p1'), x1, D('rp') / 2);
    res(e('p2'), x2, D('rp') / 2);
    res(e('s1'), xs, D('rs'));
    wind = add(host.windings, {
      w: [
        [x1, e('ct')],
        [e('ct'), x2],
        [xs, e('s2')],
      ],
      Lw: [Lp / 4, Lp / 4, Ls],
      kc,
      G: coupled([Lp / 4, Lp / 4, Ls], kc),
      i: [0, 0, 0],
      i2: [0, 0, 0],
      ref: refNow,
    });
  } else {
    const x1 = nn();
    res(e('p1'), x1, D('rp'));
    res(e('s1'), xs, D('rs'));
    wind = add(host.windings, {
      w: [
        [x1, e('p2')],
        [xs, e('s2')],
      ],
      Lw: [Lp, Ls],
      kc,
      G: coupled([Lp, Ls], kc),
      i: [0, 0],
      i2: [0, 0],
      ref: refNow,
    });
  }
  const cpv = D('cp');
  if (cpv > 0) cap(e('p1'), e('p2'), cpv * 1e-12);
  if (sat) {
    // saturation: the flux at full rated power at the lowest rated frequency, plus (single-ended) the rated DC; the loop's width from the measured coercive current
    const P = D('pmax'),
      fl = D('flow'),
      L0 = wind.Lw[0],
      vw = Math.sqrt(P * q.zp) / (pp ? 2 : 1),
      phac = (Math.SQRT2 * vw) / (2 * Math.PI * fl),
      idc = pp ? 0 : D('idc') * 1e-3,
      phis = phac + L0 * idc;
    const [wa, wb] = wind.w[0];
    add(host.cores, { a: wa, b: wb, L0, phis, phi: 0, phi2: 0, h: 0, hc: D('hc') * 1e-3, k: wind, ref: refNow });
  }
  const K0 = wind;
  host.meters.push({
    part: p,
    f: (x): Record<string, number> =>
      pp
        ? {
            'v:p1': V('p1')(x),
            'v:ct': V('ct')(x),
            'v:p2': V('p2')(x),
            'v:s1': V('s1')(x),
            'v:s2': V('s2')(x),
            ip1: K0.i[0],
            ip2: -K0.i[1],
            is: K0.i[2],
            ip: K0.i[0] - K0.i[1],
          }
        : {
            'v:p1': V('p1')(x),
            'v:p2': V('p2')(x),
            'v:s1': V('s1')(x),
            'v:s2': V('s2')(x),
            ip: K0.i[0],
            is: K0.i[1],
          },
  });
  return;
}

/** Part kinds: 'ptx'. */
export function stampPowerTransformer(ctx: PartStamp): void {
  const { D, V, c, e, need, p, res, src, host } = ctx;

  host.ac = true;
  const q = ptxOf(p.value);
  need(isFinite(q.hv) && isFinite(q.ht), 'needs its winding voltages in its value, like 350-0-350 V, 6.3 V');
  const w = 2 * Math.PI * host.mains,
    pk = q.hv * Math.SQRT2,
    hk = q.ht * Math.SQRT2,
    vp = D('vpri'),
    rp = D('rpri');
  // each half of the high-voltage winding, and the heater winding, as a source behind its own resistance plus the primary's, reflected by the turns ratio
  const rw = D('rhv') / 2 + rp * Math.pow(q.hv / vp, 2),
    rh = D('rht') + rp * Math.pow(q.ht / vp, 2);
  const f = (amp: number) => (t: number, dc: boolean) => (dc ? amp * 0.93 : amp * Math.sin(w * t)),
    sp = (amp: number) => `DC 0 SIN(0 ${amp} ${host.mains})`;
  const seen = new Set<string>();
  let hA = 0;
  for (const part of c.parts)
    if (/^(triode|pentode|tdiode)$/.test(part.kind) && !seen.has(part.ref)) {
      seen.add(part.ref);
      const hd = host.setup.data?.[part.id],
        vh = typeof hd?.vh === 'number' ? hd.vh : NaN,
        ih = typeof hd?.ih === 'number' ? hd.ih : NaN;
      hA +=
        isFinite(vh) && Math.abs(vh - q.ht) / q.ht < 0.08
          ? ih
          : heaterOf(host.setup.tubes[part.value.toUpperCase()]?.heat, q.ht);
    }
  if (hA > 0) res(e('f1'), e('f2'), q.ht / hA, false);
  const s1 = src(e('h1'), e('ct'), 1 / rw, f(pk), sp(pk)),
    s2 = src(e('ct'), e('h2'), 1 / rw, f(pk), sp(pk)),
    s3 = src(e('f1'), e('f2'), 1 / rh, f(hk), sp(hk));
  const cur = (s: VoltageSource, a: string, b: string, x: Float64Array) => (s.v - (V(a)(x) - V(b)(x))) * s.g;
  host.meters.push({
    part: p,
    f: x => {
      const i1 = cur(s1, 'h1', 'ct', x),
        i2 = cur(s2, 'ct', 'h2', x);
      return {
        'v:h1': V('h1')(x),
        'v:ct': V('ct')(x),
        'v:h2': V('h2')(x),
        'v:f1': V('f1')(x),
        'v:f2': V('f2')(x),
        ihv: i1 - i2,
        i1,
        i2,
        ih: cur(s3, 'f1', 'f2', x),
      };
    },
  });
  return;
}

/** Part kinds: 'relay', and custom kinds that act as a relay (any number of changeover contacts). */
export function stampRelay(ctx: PartStamp): void {
  const { D, has, V, e, ideal, p, p0, res, sw, host, refNow, add } = ctx;
  const spec = MYK[p0.kind]?.relay ?? { coil: ['c1', 'c2'] as [string, string], poles: [{ com: 'com', no: 'no', nc: 'nc' }] };
  const lcoil = has('lcoil') ? D('lcoil') * 1e-3 : 0,
    // with an inductance, the coil is its resistance in series with it; the inductor's current is the coil current
    mid = lcoil > 0 ? ctx.nn() : e(spec.coil[1]),
    coil = res(e(spec.coil[0]), mid, D('rcoil'), false),
    ind = lcoil > 0 ? add(host.inductors, { a: mid, b: e(spec.coil[1]), l: lcoil, i: 0, i2: 0 }) : undefined,
    gOn = ideal(D('rcon') * 1e-3),
    gOff = 1 / (D('rins') * 1e6);
  const missing = [lcoil > 0 ? '' : 'coil inductance', has('top') ? '' : 'operate time', has('trel') ? '' : 'release time'].filter(Boolean);
  if (missing.length)
    host.warn.push(`${refNow} has no ${missing.join(', ')} in its data, so ${missing.length > 1 ? 'those are' : 'that is'} taken as zero: its contacts move at once${lcoil > 0 ? '' : ', and a diode across its coil doesn\'t delay the release'}.`);
  const relay: Relay = {
    ref: refNow,
    coil,
    ind,
    pull: D('ipull') * 1e-3,
    drop: D('idrop') * 1e-3,
    top: has('top') ? D('top') * 1e-3 : 0,
    trel: has('trel') ? D('trel') * 1e-3 : 0,
    closed: false,
    contacts: [],
  };
  host.relays.push(relay);
  const pins: { pole: number; to: 'no' | 'nc'; s: ReturnType<typeof sw> }[] = [];
  spec.poles.forEach((pole, k) => {
    for (const to of ['no', 'nc'] as const) {
      const pin = pole[to];
      if (!pin) continue;
      const s0 = sw(e(pole.com), e(pin), to === 'nc', 'relay', gOn, gOff, { relay, nc: to === 'nc' });
      relay.contacts.push(s0);
      pins.push({ pole: k, to, s: s0 });
    }
  });
  const coilI = (x: Float64Array) => (ind ? ind.i : (V(spec.coil[0])(x) - (mid < 0 ? 0 : x[mid])) * coil.g);
  host.meters.push({
    part: p,
    f: x => {
      const o: Record<string, number> = { i: coilI(x) };
      const one = spec.poles.length === 1;
      for (const c of pins) {
        const pole = spec.poles[c.pole];
        o[`i${c.to}${one ? '' : c.pole + 1}`] = (V(pole.com)(x) - V(pole[c.to]!)(x)) * (c.s.on ? c.s.gOn : c.s.gOff);
      }
      return o;
    },
    state: () => (relay.closed ? 'pulled in' : 'released'),
  });
}
