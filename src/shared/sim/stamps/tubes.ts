// Vacuum tubes: triodes, pentodes and tube rectifiers, from their curve tables, with grid current and capacitances.
import { TubeElement } from '../elements';
import { tubeTable, exactEval, tabEval } from '../tubes';
import type { PartStamp } from './context';

/** Part kinds: 'triode', 'pentode', 'tdiode'. */
export function stampTube(ctx: PartStamp): void {
  const { D, cap, e, has, need, p, p0, refNow, vary, host } = ctx;

  const spec = host.setup.tubes[p.value.toUpperCase()] ?? { name: p.value },
    kind = p.kind === 'triode' ? 'tri' : p.kind === 'pentode' ? 'pen' : 'dio';
  need(
    !!p.value.trim(),
    'is a tube socket with no tube chosen yet: put the tube type (such as 12AX7 or 12AU7) in its value',
  );
  need(!!spec.flat, `${p.value} has no measured curve model: add its SPICE model to the tube catalogue`);
  const tab = tubeTable(kind, spec, has('ig1') ? D('ig1') : undefined);
  need(
    !tab.generic,
    `${p.value}'s catalogue model is a ${kind === 'pen' ? 'triode' : 'different'} model, not a ${p.kind} one: add a ${p.kind} model for it`,
  );
  need(!tab.gridMissing, `${p.value}'s model has no grid current: fill in its grid current at +1 V`);
  if (kind !== 'dio') {
    const pinOf: Record<string, string> = {
        A: 'a',
        G1: kind === 'pen' ? 'g1' : 'g',
        G2: kind === 'pen' ? 'g2' : 'a',
        K: 'k',
      },
      fl = spec.flat!;
    let any = false;
    if (fl.caps)
      for (const [key, cv] of Object.entries(fl.caps)) {
        const [x, y] = key.split('-'),
          rx = fl.roles[fl.pins.indexOf(x)],
          ry = fl.roles[fl.pins.indexOf(y)],
          px = pinOf[rx],
          py = pinOf[ry];
        if (px && py && px !== py && cv > 0 && cv < 1e-9) {
          cap(e(px), e(py), cv);
          any = true;
        }
      }
    if (!any) {
      if (kind === 'tri') {
        cap(e('g'), e('k'), D('cgk') * 1e-12);
        cap(e('g'), e('a'), D('cgp') * 1e-12);
        cap(e('a'), e('k'), D('cpk') * 1e-12);
      } else {
        cap(e('g1'), e('k'), D('cin') * 1e-12);
        cap(e('a'), e('k'), D('cout') * 1e-12);
        cap(e('g1'), e('a'), D('cgp') * 1e-12);
      }
    }
  }
  const tube: TubeElement = {
    pa: e('a'),
    pg: kind === 'dio' ? -2 : e(kind === 'pen' ? 'g1' : 'g'),
    ps: kind === 'pen' ? e('g2') : -2,
    pk: e('k'),
    tab,
    I: new Float64Array(3),
    J: new Float64Array(9),
    k: (p.fault === 'weak' ? 0.4 : p.fault === 'dead' || p.fault === 'open' ? 1e-6 : 1) * vary,
    ref: refNow,
    kind,
    pins: new Int32Array(3),
    vv: new Float64Array(3),
    req: has('req') ? D('req') : NaN,
    fc: has('fc') ? D('fc') : NaN,
    id: p0.id,
  };
  host.tubes.push(tube);
  const v = (i: number, x: Float64Array) => (i < 0 ? 0 : x[i]);
  host.meters.push({
    part: p,
    f: x => {
      const vk = v(tube.pk, x),
        va = v(tube.pa, x) - vk,
        vg = tube.pg === -2 ? 0 : v(tube.pg, x) - vk,
        vs = tube.ps === -2 ? 0 : v(tube.ps, x) - vk,
        I = new Float64Array(3),
        J = new Float64Array(9);
      (host.exact ? exactEval : tabEval)(tab, va, vg, vs, I, J);
      for (let z = 0; z < 3; z++) I[z] *= tube.k;
      const o: Record<string, number> = {
        'v:a': va + vk,
        'v:k': vk,
        ia: I[0],
        ik: -(I[0] + I[1] + I[2]),
        pa: va * I[0],
        gm: J[1] * tube.k,
      };
      if (kind !== 'dio') {
        o[kind === 'pen' ? 'v:g1' : 'v:g'] = vg + vk;
        o.ig = I[1];
      }
      if (kind === 'pen') {
        o['v:g2'] = vs + vk;
        o.ig2 = I[2];
        o.pg2 = vs * I[2];
      }
      return o;
    },
  });
  return;
}
