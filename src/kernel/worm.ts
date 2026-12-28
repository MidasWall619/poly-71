// A worm's cross-section: a screw whose thread has the straight 20° sides of a gear rack, so a gear of the same
// module runs on it. Right-handed, as most are. Cut square to the axis, the thread is a curve r(θ); twisting that curve along the axis by one
// turn per lead gives the exact worm.
const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
export function wormSection(p: any) {
  const m = need(p.module, 'Module'),
    starts = Math.max(1, Math.round(+p.starts || 1)),
    d = need(p.w, 'Pitch width'),
    L = need(p.h, 'Length'),
    bore = Math.max(0, +p.bore || 0) / 2,
    P = Math.PI * m,
    lead = P * starts,
    rp = d / 2,
    ro = rp + m,
    rr = rp - 1.25 * m;
  if (rr <= bore + 1) throw new Error('The worm is too thin for its module and centre hole.');
  const tn = Math.tan((20 * Math.PI) / 180),
    N = Math.max(120, starts * 60),
    pts: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2,
      // how far along the axis this angle is from a tooth's middle, within one tooth pitch
      u0 = ((((lead * th) / (2 * Math.PI)) % P) + P) % P,
      u = Math.min(u0, P - u0),
      r = Math.max(rr, Math.min(ro, rp + (P / 4 - u) / tn));
    pts.push([r * Math.cos(th), r * Math.sin(th)]);
  }
  return { pts, L, lead, bore, ro, rr, twist: (360 * L) / lead };
}
