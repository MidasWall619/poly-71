// Involute spur gear outlines, shared by the gear shape and the maker library's gears.
import * as replicad from 'replicad';

/**
 * The outline of an involute spur gear with z teeth of module m, 20 degree pressure angle, centred on the origin,
 * one tooth pointing along +X. Very small gears get their tips trimmed so the teeth don't come to a point.
 */
export function gearOutline(z: number, m: number, bore = 0): any {
  z = Math.round(z);
  if (z < 4) throw new Error('A gear needs at least 4 teeth.');
  if (!(m > 0)) throw new Error('Module must be more than zero.');
  const rp = (m * z) / 2,
    pa = (20 * Math.PI) / 180,
    rb = rp * Math.cos(pa),
    ro = rp + m,
    rr = Math.max(rp - 1.25 * m, m * 0.5);
  if (bore / 2 >= rr) throw new Error('The centre hole is too wide for this gear.');
  const inv = (r: number) => {
    const a = Math.acos(Math.min(1, rb / r));
    return Math.tan(a) - a;
  };
  const half = Math.PI / (2 * z) + inv(rp),
    rs = Math.max(rb, rr),
    at = (r: number, t: number): [number, number] => [r * Math.cos(t), r * Math.sin(t)];
  let rTip = ro;
  if (half - inv(ro) < (0.02 / z) * 4) rTip = rp + m * 0.7; // keep very small gears from getting pointed teeth
  const rm = (rs + rTip) / 2,
    step = (2 * Math.PI) / z;
  let p: any = null;
  for (let i = 0; i < z; i++) {
    const c = i * step,
      a0 = half - inv(rs),
      am = half - inv(rm),
      a1 = half - inv(rTip);
    const L0 = at(rr, c - a0),
      L1 = at(rs, c - a0),
      L2 = at(rTip, c - a1),
      R2 = at(rTip, c + a1),
      R1 = at(rs, c + a0),
      R0 = at(rr, c + a0);
    if (!p) p = replicad.draw(L0);
    else p = p.threePointsArcTo(L0, at(rr, c - step / 2));
    if (rs > rr + 1e-6) p = p.lineTo(L1);
    p = p
      .threePointsArcTo(L2, at(rm, c - am))
      .threePointsArcTo(R2, at(rTip, c))
      .threePointsArcTo(R1, at(rm, c + am));
    if (rs > rr + 1e-6) p = p.lineTo(R0);
  }
  p = p.threePointsArcTo(at(rr, -(half - inv(rs))), at(rr, -step / 2)).close();
  return p;
}
