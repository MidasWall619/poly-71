// Resistors, potentiometers, capacitors, crystals, inductors, lamps, meters, speakers and fuses.
import { isLogPot } from '../../circuit';
import { parseVal } from '../../circuit';
import { lampOf, knobOf } from '../values';
import type { PartStamp } from './context';

/** Part kinds: 'res'. */
export function stampResistor(ctx: PartStamp): void {
  const { cur2, e, need, res, two, val, val0, p0 } = ctx;

  need(val0 > 0, /\bSELECT\b/i.test(p0.value) ? 'is marked SELECT: put in the value chosen for it' : 'has no resistance in its value');
  const r = res(e('a'), e('b'), val, true);
  two(cur2(r), 'a', 'b');
  return;
}

/** Part kinds: 'lamp'. */
export function stampLamp(ctx: PartStamp): void {
  const { D, cur2, e, p, res, two, p0 } = ctx;

  const L = lampOf(p.value),
    Vr = isFinite(L.V) ? L.V : D('vr'),
    Ir = isFinite(L.A) ? L.A : D('ir'),
    r = res(e('a'), e('b'), Vr / Ir, false);
  two(cur2(r), 'a', 'b');
  return;
}

/** Part kinds: 'meter'. */
export function stampMeter(ctx: PartStamp): void {
  const { D, cur2, e, res, two, p0 } = ctx;

  const r = res(e('+'), e('−'), D('rm'), false);
  two(cur2(r), '+', '−');
  return;
}

/** Part kinds: 'spk'. */
export function stampSpeaker(ctx: PartStamp): void {
  const { D, V, add, cap, cur2, e, nn, p, res, host, p0 } = ctx;

  const re = D('re'),
    le = D('le') * 1e-3,
    fs = D('fs'),
    qms = D('qms'),
    qes = D('qes'),
    w = 2 * Math.PI * fs,
    rres = (re * qms) / qes,
    m1 = nn(),
    m2 = nn();
  const r = res(e('+'), m1, re, true);
  add(host.inductors, { a: m1, b: m2, l: le, i: 0, i2: 0 });
  res(m2, e('−'), rres, false);
  add(host.inductors, { a: m2, b: e('−'), l: rres / (w * qms), i: 0, i2: 0 });
  cap(m2, e('−'), qms / (w * rres));
  host.meters.push({
    part: p,
    f: x => {
      const va = V('+')(x),
        vb = V('−')(x),
        i = cur2(r)(x);
      return { 'v:+': va, 'v:−': vb, i, p: (va - vb) * i };
    },
  });
  return;
}

/** Part kinds: 'pot'. */
export function stampPotentiometer(ctx: PartStamp): void {
  const { D, V, e, need, p, res, val, val0, host, p0 } = ctx;

  need(val0 > 0, /\bSELECT\b/i.test(p0.value) ? 'is marked SELECT: put in the value chosen for it' : 'has no resistance in its value');
  const kb = knobOf(p),
    log = isLogPot(p0);
  // a log taper through the datasheet's midpoint: R(k) = (b^k − 1)/(b − 1), with b = (1/t − 1)² so that R(½) = t
  let f = kb;
  if (log) {
    const t = D('tap50') / 100;
    need(t > 0 && t < 0.5, 'needs a half-rotation value under 50% for a log taper');
    const b = Math.pow(1 / t - 1, 2);
    f = (Math.pow(b, kb) - 1) / (b - 1);
  }
  f = Math.max(1e-6, Math.min(1 - 1e-6, f));
  const r1 = res(e('a'), e('w'), val * (1 - f)),
    r2 = res(e('w'), e('b'), val * f);
  host.meters.push({
    part: p,
    f: x => {
      const va = V('a')(x),
        vw = V('w')(x),
        vb = V('b')(x),
        i1 = (va - vw) * r1.g,
        i2 = (vw - vb) * r2.g;
      return { 'v:a': va, 'v:w': vw, 'v:b': vb, i: i1, i2, p: (va - vw) * i1 + (vw - vb) * i2 };
    },
  });
  return;
}

/** Part kinds: 'cap', 'ecap'. */
export function stampCapacitor(ctx: PartStamp): void {
  const { D, cap, e, need, p, res, two, val, val0, p0 } = ctx;

  need(val0 > 0, /\bSELECT\b/i.test(p0.value) ? 'is marked SELECT: put in the value chosen for it' : 'has no capacitance in its value');
  const [a, b] = p.kind === 'ecap' ? ['+', '−'] : ['a', 'b'],
    cp = cap(e(a), e(b), val);
  if (p.kind === 'ecap') {
    const il = D('ileak');
    if (il > 0) res(e(a), e(b), D('vleak') / (il * 1e-6), false);
  }
  two(() => cp.i, a, b);
  return;
}

/** Part kinds: 'vcap'. */
export function stampVariableCapacitor(ctx: PartStamp): void {
  const { D, cap, e, need, p, two, val, val0, p0 } = ctx;

  need(val0 > 0, /\bSELECT\b/i.test(p0.value) ? 'is marked SELECT: put in the value chosen for it' : 'has no maximum capacitance in its value');
  const cmin = D('cmin') * 1e-12,
    cp = cap(e('a'), e('b'), cmin + (val - cmin) * knobOf(p));
  two(() => cp.i, 'a', 'b');
  return;
}

/** Part kinds: 'xtal'. */
export function stampCrystal(ctx: PartStamp): void {
  const { D, add, cap, cur2, e, nn, res, two, host, p0 } = ctx;

  const n1 = nn(),
    n2 = nn(),
    rm = res(e('a'), n1, D('rm'), true);
  add(host.inductors, { a: n1, b: n2, l: D('lm') * 1e-3, i: 0, i2: 0 });
  cap(n2, e('b'), D('cm') * 1e-15);
  const c0 = cap(e('a'), e('b'), D('c0') * 1e-12);
  two(x => cur2(rm)(x) + c0.i, 'a', 'b');
  return;
}

/** Part kinds: 'canecap'. */
export function stampCanCapacitor(ctx: PartStamp): void {
  const { D, F, V, cap, e, need, p, res, vary, host, p0 } = ctx;

  const sec = p.value
    .split(/\+/)
    .map(q => parseVal(q))
    .filter(v => v > 0);
  need(sec.length > 0, 'has no capacitances in its value');
  const il = D('ileak'),
    vl = il > 0 ? D('vleak') : 0;
  const cs = ['+1', '+2', '+3'].map((pin, i) => {
    const cv = sec[i] ?? sec[sec.length - 1];
    if (il > 0) res(e(pin), e('−'), vl / (il * 1e-6), false);
    return cap(e(pin), e('−'), (cv > 1e-3 ? cv * 1e-6 : cv) * (F === 'dry' ? 0.04 : 1) * vary);
  });
  host.meters.push({
    part: p,
    f: x => ({
      'v:+1': V('+1')(x),
      'v:+2': V('+2')(x),
      'v:+3': V('+3')(x),
      'v:−': V('−')(x),
      i1: cs[0].i,
      i2: cs[1].i,
      i3: cs[2].i,
    }),
  });
  return;
}

/** Part kinds: 'ind'. */
export function stampInductor(ctx: PartStamp): void {
  const { D, add, e, need, nn, res, two, val, val0, host, p0 } = ctx;

  need(val0 > 0, /\bSELECT\b/i.test(p0.value) ? 'is marked SELECT: put in the value chosen for it' : 'has no inductance in its value');
  const mid = nn();
  res(e('a'), mid, D('dcr'));
  const l = add(host.inductors, { a: mid, b: e('b'), l: val, i: 0, i2: 0 });
  two(() => l.i, 'a', 'b');
  return;
}

/** Part kinds: 'fuse'. */
export function stampFuse(ctx: PartStamp): void {
  const { D, e, ideal, p, sw, two, p0 } = ctx;

  const g0 = ideal(D('rcold')),
    s0 = sw(e('a'), e('b'), true, 'fuse', g0, 1e-12, { part: p.id });
  two(x => ((s0.a < 0 ? 0 : x[s0.a]) - (s0.b < 0 ? 0 : x[s0.b])) * (s0.on ? s0.gOn : s0.gOff), 'a', 'b');
  return;
}
