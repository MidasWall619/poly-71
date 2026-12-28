// Bias cells, DC supplies, signal sources and jacks.
import { VoltageSource, Resistor } from '../elements';
import { knobOf, sigOf, jackRole } from '../values';
import type { PartStamp } from './context';

/** Part kinds: 'bias'. */
export function stampBiasCell(ctx: PartStamp): void {
  const { D, V, e, ideal, need, p, src, host } = ctx;

  const v0 = parseFloat(p.value);
  need(isFinite(v0) && v0 !== 0, 'has no voltage in its value');
  const full = -Math.abs(v0),
    vv = full * (0.5 + 0.5 * knobOf(p, 1)),
    s0 = src(e('out'), e('com'), ideal(D('rsrc')), () => vv, `DC ${vv}`);
  host.meters.push({
    part: p,
    f: x => {
      const vo = V('out')(x),
        vc = V('com')(x);
      return { 'v:out': vo, 'v:com': vc, i: (s0.v - (vo - vc)) * s0.g };
    },
  });
  return;
}

/** Part kinds: 'dc'. */
export function stampDcSupply(ctx: PartStamp): void {
  const { D, V, e, ideal, need, p, src, val, val0, host } = ctx;

  need(val0 > 0, 'has no voltage in its value');
  const vv = val,
    s0 = src(e('+'), e('−'), ideal(D('rsrc')), () => vv, `DC ${vv}`);
  host.meters.push({
    part: p,
    f: x => {
      const vp = V('+')(x),
        vm = V('−')(x),
        i = (s0.v - (vp - vm)) * s0.g;
      return { 'v:+': vp, 'v:−': vm, i, p: i * (vp - vm) };
    },
  });
  return;
}

/** Part kinds: 'sig'. */
export function stampSignalSource(ctx: PartStamp): void {
  const { D, V, e, ideal, need, p, src, host } = ctx;

  const g0 = sigOf(p.value);
  need(g0.ok, 'needs a level and frequency in its value, like 100mV 1kHz');
  const { a, f } = g0,
    s0 = src(
      e('+'),
      e('−'),
      ideal(D('rsrc')),
      (t, dc) => (dc ? 0 : host.input(t, a, f)),
      `DC 0 SIN(0 ${a} ${f})`,
      true,
    );
  host.sigs.push({ s: s0, a, f });
  host.meters.push({
    part: p,
    f: x => {
      const vp = V('+')(x),
        vm = V('−')(x);
      return { 'v:+': vp, 'v:−': vm, i: (s0.v - (vp - vm)) * s0.g };
    },
  });
  return;
}

/** Part kinds: 'jack'. */
export function stampJack(ctx: PartStamp): void {
  const { D, V, cur2, e, ideal, p, res, src, host } = ctx;

  const role = jackRole(p, host.setup.jacks);
  let s0: VoltageSource | null = null,
    rl: Resistor | null = null;
  if (role === 'in')
    s0 = src(
      e('tip'),
      e('sleeve'),
      ideal(D('rsrc')),
      (t, dc) => (dc ? 0 : host.input(t, 0.1, 440)),
      'DC 0 SIN(0 0.1 440)',
      true,
    );
  else if (role === 'out') rl = res(e('tip'), e('sleeve'), D('rload'));
  host.meters.push({
    part: p,
    f: x => {
      const vt = V('tip')(x),
        vs = V('sleeve')(x);
      return { 'v:tip': vt, 'v:sleeve': vs, i: s0 ? (s0.v - (vt - vs)) * s0.g : rl ? cur2(rl)(x) : 0 };
    },
  });
  return;
}
