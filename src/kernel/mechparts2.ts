// More of the maker library: linear motion, more drives, aluminium extrusion, panel cutouts, cable management and
// camera parts. Same rules as mechparts.ts: centred on X/Y, sitting on Z = 0; sizes a person picks are theirs;
// sizes that must match something bought come from the tables below, each with its source.
import * as replicad from 'replicad';
import { metric } from './threads';
import { gearOutline } from './gears';
import { BEARINGS } from './maker';
import { GT2 } from './mechparts';
import { wormSection } from './worm';
import { vslotProfile } from './vslot';
import { eLens, kBody, eAdapter, gopro } from './camparts';

type S = any;
type P2 = [number, number];

// ---------- sizes from standards, data sheets and published drawings ----------

/** LM8UU linear ball bearing: [outside, length, shaft] in mm. 8 × 15 × 24 mm (McMaster-Carr; 3D Printing Canada). */
export const LINEAR: Record<string, [number, number, number]> = { lm8uu: [15, 24, 8] };

/**
 * T8 lead screw flange nut: [flange outside, screw hole, hole circle] in mm: 22 mm flange, 3.5 mm holes on a 16 mm
 * circle (VXB, brass T8 trapezoidal nut). Its body's width isn't given, so the mount's centre hole is a size the
 * person sets; the largest that keeps the screw holes whole is the default.
 */
export const T8NUT = { flange: 22, hole: 3.5, circle: 16 };

/**
 * MGN12 miniature linear guide (HIWIN MGN catalogue; LILY's HIWIN-compatible sheets).
 * Rail: 12 wide, 8 high, 3.5 mm holes with 6 mm counterbores 4.5 deep, every 25 mm.
 * MGN12H block: 27 wide, 45.4 long, 13 mm from rail bottom to block top, block 3 mm above the rail bottom,
 * four M3 holes 20 × 20 mm apart, 3.5 mm deep.
 */
export const MGN12 = {
  rw: 12,
  rh: 8,
  hole: 3.5,
  cb: 6,
  cbDepth: 4.5,
  pitch: 25,
  W: 27,
  L: 45.4,
  H: 13,
  H1: 3,
  B: 20,
  C: 20,
  M: 3,
  depth: 3.5,
};

/**
 * Roller chain: [pitch, roller diameter, roller width] in mm.
 * ANSI 25: 1/4 in pitch, 0.130 in roller, 1/8 in wide. ANSI 35: 3/8 in, 0.200 in (a bushing), 3/16 in.
 * ANSI 40: 1/2 in, 0.312 in, 5/16 in. ANSI 41: 1/2 in, 0.306 in, 1/4 in. (Martin Sprocket engineering data.)
 */
const IN = 25.4;
export const CHAINS: Record<string, [number, number, number]> = {
  '25': [0.25 * IN, 0.13 * IN, 0.125 * IN],
  '35': [0.375 * IN, 0.2 * IN, 0.188 * IN],
  '40': [0.5 * IN, 0.312 * IN, 0.313 * IN],
  '41': [0.5 * IN, 0.306 * IN, 0.25 * IN],
};

/**
 * Computer fans: hole spacing (centre to centre) by fan size, mm (Wikipedia, "Computer fan", which lists the
 * standard sizes). Screw holes: 3.5 mm on ARCTIC's 40 mm fan drawing and 4.4 mm on its 92 mm fan drawing.
 */
export const FANS: Record<string, [number, number]> = {
  '40': [32, 3.5],
  '50': [40, 4.4],
  '60': [50, 4.4],
  '80': [71.5, 4.4],
  '92': [82.5, 4.4],
  '120': [105, 4.4],
  '140': [124.5, 4.4],
};

/**
 * Lens mounts: [flange focal distance, throat diameter] in mm. Pentax K: 45.46, 44 (Wikipedia, "Lens mount").
 * M42 × 1 screw mount: 45.46 flange (Pentax Forums, "The Evolution of the Pentax M42 Mount"), 42 thread.
 * Sony E: 18, 46.1. Canon EF: 44, 54. Nikon F: 46.5, 44. Fujifilm X: 17.7, 44. Micro Four Thirds: 20, 44.
 * Canon RF: 20, 54. Nikon Z: 16, 55. Leica L: 20, 51.6. Canon EF-M: 18, 46.5. (Wikipedia "Sony E-mount";
 * SLR Lounge's mount table.) The bayonet lugs themselves are not published (Sony gives E-mount's only under licence).
 */
export const MOUNTS: Record<string, [number, number, string]> = {
  k: [45.46, 44, 'Pentax K'],
  m42: [45.46, 42, 'M42 × 1 screw'],
  ef: [44, 54, 'Canon EF'],
  f: [46.5, 44, 'Nikon F'],
  e: [18, 46.1, 'Sony E'],
  x: [17.7, 44, 'Fujifilm X'],
  mft: [20, 44, 'Micro Four Thirds'],
  rf: [20, 54, 'Canon RF'],
  z: [16, 55, 'Nikon Z'],
  l: [20, 51.6, 'Leica L'],
  efm: [18, 46.5, 'Canon EF-M'],
};

// ---------- helpers ----------

const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
const atLeast = (v: any, what: string, min = 0) => {
  if (!(+v >= min)) throw new Error(`${what} can't be less than ${min}.`);
  return +v;
};
const poly = (p: number[][]) => {
  let q = replicad.draw(p[0] as P2);
  for (const x of p.slice(1)) q = q.lineTo(x as P2);
  return q.close();
};
const prism = (d: any, h: number): S => (d.sketchOnPlane('XY') as any).extrude(h);
const spin = (p: number[][]): S => (poly(p).sketchOnPlane('XZ') as any).revolve();
const cyl = (
  r: number,
  h: number,
  at: [number, number, number] = [0, 0, 0],
  d: [number, number, number] = [0, 0, 1],
): S => replicad.makeCylinder(r, h, at, d);
const box = (a: [number, number, number], b: [number, number, number]): S => replicad.makeBox(a, b) as S;
const thru = (r: number, x = 0, y = 0, h = 1000): S => cyl(r, h, [x, y, -h / 2]);
const tapDrill = (m: number) => m - metric(m)[0];
const clear = (m: number) => metric(m)[5];
const rad = (d: number) => (d * Math.PI) / 180;
/** A profile drawn across (x, up) and stretched along Y by L, centred. */
const along = (d: any, L: number): S => (d.sketchOnPlane('XZ') as any).extrude(-L).translate([0, -L / 2, 0]);

/** Shape types this module builds. */
export const MECH2 = [
  'rodclamp',
  'lmholder',
  't8mount',
  'mgn12',
  'worm',
  'wormwheel',
  'bevelgear',
  'geneva',
  'idler',
  'tensioner',
  'sprocket',
  'vslot',
  'tnut',
  'extbracket',
  'panelcut',
  'dragchain',
  'cableclip',
  'tieanchor',
  'grommet',
  'lensspacer',
  'bayonet',
  'pk2e',
  'goprotab',
];

export function mech2(type: string, p: any): S {
  switch (type) {
    case 'rodclamp':
      return clampBlock(need(p.bore, 'Rod') + 2 * (+p.gap || 0), need(p.w, 'Length along the rod'), p);
    case 'lmholder': {
      const B = LINEAR[p.bearing];
      if (!B) throw new Error('Pick a bearing from the list.');
      return clampBlock(B[0] + 2 * (+p.gap || 0), B[1] + 2, p);
    }
    case 't8mount':
      return t8mount(p);
    case 'mgn12':
      return mgn12(p);
    case 'worm':
      return worm(p);
    case 'wormwheel':
      return wormwheel(p);
    case 'bevelgear':
      return bevel(p);
    case 'geneva':
      return geneva(p);
    case 'idler':
      return idler(p);
    case 'tensioner':
      return tensioner(p);
    case 'sprocket':
      return sprocket(p);
    case 'vslot':
      return prism(vslotProfile(p.size === '2040' ? 2 : 1, atLeast(p.bore, 'Centre hole') / 2), need(p.h, 'Length'));
    case 'tnut':
      return tnut(p);
    case 'extbracket':
      return extbracket(p);
    case 'panelcut':
      return panelcut(p);
    case 'dragchain':
      return dragchain(p);
    case 'cableclip': {
      const r = need(p.size, 'Bundle width') / 2 + (+p.gap || 0),
        t = need(p.t, 'Thickness'),
        w = need(p.w, 'Width'),
        m = atLeast(p.m, 'Screw, M'),
        base = Math.max(m > 0 ? metric(m)[3] + 4 : 6, r * 2 + 2 * t),
        mouth = r * 1.4;
      // a ring standing on a pad, open at the top so the bundle snaps in
      let prof = replicad
        .drawCircle(r + t)
        .cut(replicad.drawCircle(r))
        .translate(0, t + r)
        .fuse(replicad.drawRectangle(base, t).translate(0, t / 2))
        .cut(replicad.drawRectangle(mouth, t * 2 + 1).translate(0, t * 2 + r * 2));
      let s = along(prof, w);
      if (m > 0)
        s = s.cut(cyl(clear(m) / 2, t + 2, [0, 0, -1])).cut(cyl(metric(m)[3] / 2 + 0.3, r * 2 + t * 2, [0, 0, t]));
      return s;
    }
    case 'tieanchor': {
      const tw = need(p.tie, 'Tie width') + 0.4,
        tt = need(p.tiet, 'Tie thickness') + 0.4,
        L = need(p.w, 'Base size'),
        h = need(p.h, 'Height'),
        m = atLeast(p.m, 'Screw, M');
      if (h <= tt + 1.2) throw new Error('Make it taller than the tie is thick.');
      // a square pad with a tunnel across it for the tie
      let s = prism(replicad.drawRoundedRectangle(L, L, Math.min(3, L / 4)), h).cut(
        box([-L, -tw / 2, h - tt - 1.2], [L, tw / 2, h - 1.2]),
      );
      if (m > 0) s = s.cut(thru(clear(m) / 2)).cut(cyl(metric(m)[3] / 2 + 0.3, h, [0, 0, h - tt - 1.2]));
      return s;
    }
    case 'grommet': {
      const R = need(p.hole, 'Panel hole') / 2,
        t = need(p.panel, 'Panel thickness'),
        c = atLeast(p.cable, 'Cable') / 2,
        F = need(p.flange, 'Flange');
      if (c >= R - 0.8) throw new Error('The cable is too big for this panel hole.');
      const ft = Math.max(1, F * 0.5);
      return spin([
        [c, 0],
        [R + F, 0],
        [R + F, ft],
        [R, ft],
        [R, ft + t],
        [R + F * 0.7, ft + t],
        [R + F * 0.4, ft * 2 + t],
        [c, ft * 2 + t],
      ]);
    }
    case 'bayonet': {
      const R = need(p.w, 'Width') / 2,
        bore = need(p.bore, 'Light hole') / 2;
      if (p.kind === 'kbody')
        return kBody(need(p.t, 'Thickness'), R, bore, need(p.gap, 'Lug gaps'), atLeast(p.fit, 'Lip gap'));
      return eLens(need(p.t, 'Flange thickness'), R, bore);
    }
    case 'pk2e':
      return eAdapter(p);
    case 'goprotab':
      return gopro(p);
    case 'lensspacer': {
      const A = MOUNTS[p.lens],
        B = MOUNTS[p.body];
      if (!A || !B) throw new Error('Pick both mounts from the lists.');
      const L = A[0] - B[0],
        wall = need(p.t, 'Wall');
      if (L <= 0.5)
        throw new Error(
          `${A[2]} lenses sit ${A[0]} mm from the sensor and ${B[2]} bodies need ${B[0]} mm, so there's no room for an adapter that keeps infinity focus.`,
        );
      const bore = Math.min(A[1], B[1]) / 2,
        R = Math.max(A[1], B[1]) / 2 + wall;
      return cyl(R, L).cut(thru(bore - 0.5));
    }
  }
  throw new Error('Unknown library part.');
}

// ---------- linear motion ----------

/** A block that grips a round thing (a rod or a linear bearing) on a base with two screw holes, split and clamped by a screw. */
function clampBlock(D: number, L: number, p: any): S {
  const R = D / 2,
    wall = need(p.t, 'Wall'),
    H = Math.max(need(p.h, 'Centre height'), R + wall),
    base = need(p.base, 'Base length'),
    bt = Math.min(wall + 1, H - R),
    m = atLeast(p.m, 'Screws, M'),
    cm = atLeast(p.cm, 'Clamp screw, M'),
    bw = 2 * (R + wall);
  if (m > 0 && base < bw + 2 * (clear(m) + 4)) throw new Error('Make the base longer to leave room for its screws.');
  let s = box([-base / 2, -L / 2, 0], [base / 2, L / 2, bt]).fuse(box([-bw / 2, -L / 2, 0], [bw / 2, L / 2, H]));
  s = s.fuse(cyl(R + wall, L, [0, -L / 2, H], [0, 1, 0]));
  // a slot from the bore up through the top, so the screw can squeeze it shut
  if (cm > 0) {
    const ear = Math.max(metric(cm)[3] + 3, 7),
      top = H + R + wall;
    s = s.fuse(box([-bw / 2 - ear / 2, -L / 2, H + R * 0.2], [bw / 2 + ear / 2, L / 2, top]));
    s = s.cut(box([-0.75, -L, H], [0.75, L, top + 1]));
    s = s.cut(cyl(clear(cm) / 2, bw + ear + 2, [-(bw + ear) / 2 - 1, 0, (H + R * 0.2 + top) / 2], [1, 0, 0]));
  }
  s = s.cut(cyl(R, L + 2, [0, -L / 2 - 1, H], [0, 1, 0]));
  if (m > 0) for (const x of [-1, 1]) s = s.cut(thru(clear(m) / 2, (x * (base / 2 + bw / 2)) / 2, 0));
  return s;
}

function t8mount(p: any): S {
  const t = need(p.t, 'Thickness'),
    W = need(p.w, 'Width'),
    hole = need(p.hole, 'Centre hole') / 2,
    m = atLeast(p.m, 'Mounting screws, M'),
    rc = T8NUT.circle / 2;
  if (W < T8NUT.flange + 4) throw new Error('Make the plate at least a little wider than the nut.');
  if (hole > rc - T8NUT.hole / 2 - 1) throw new Error('That centre hole would cut into the nut screw holes.');
  // ears either side for the plate's own screws
  const e = m > 0 ? clear(m) + 6 : 0;
  let d = replicad.drawRoundedRectangle(W + 2 * e, W, 3).cut(replicad.drawCircle(hole));
  // the nut's M3 screws go straight into the plastic
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    d = d.cut(replicad.drawCircle(tapDrill(3) / 2).translate(rc * Math.cos(a), rc * Math.sin(a)));
  }
  if (m > 0) for (const x of [-1, 1]) d = d.cut(replicad.drawCircle(clear(m) / 2).translate(x * (W / 2 + e / 2), 0));
  return prism(d, t);
}

function mgn12(p: any): S {
  const G = MGN12;
  if (p.style === 'rail') {
    const L = need(p.h, 'Rail length'),
      n = Math.max(1, Math.floor((L - 20) / G.pitch) + 1),
      e = (L - (n - 1) * G.pitch) / 2;
    let s = box([-G.rw / 2, -L / 2, 0], [G.rw / 2, L / 2, G.rh]);
    for (let i = 0; i < n; i++) {
      const y = -L / 2 + e + i * G.pitch;
      s = s.cut(cyl(G.hole / 2, G.rh + 2, [0, y, -1])).cut(cyl(G.cb / 2, G.cbDepth + 1, [0, y, G.rh - G.cbDepth]));
    }
    return s;
  }
  if (p.style === 'block') {
    // the block's outline and screw holes, for fitting parts to it: not its insides
    const bh = G.H - G.H1;
    let s = box([-G.W / 2, -G.L / 2, 0], [G.W / 2, G.L / 2, bh]).cut(
      box([-G.rw / 2 - 0.5, -G.L, -1], [G.rw / 2 + 0.5, G.L, G.rh - G.H1]),
    );
    for (const x of [-G.B / 2, G.B / 2])
      for (const y of [-G.C / 2, G.C / 2]) s = s.cut(cyl(tapDrill(G.M) / 2, G.depth + 0.01, [x, y, bh - G.depth]));
    return s;
  }
  // a plate that bolts onto the block
  const W = need(p.w, 'Plate width'),
    L = need(p.d, 'Plate length'),
    t = need(p.t, 'Thickness');
  if (W < G.B + 8 || L < G.C + 8) throw new Error('The plate has to reach past the block screws.');
  let d = replicad.drawRoundedRectangle(W, L, 3);
  for (const x of [-G.B / 2, G.B / 2])
    for (const y of [-G.C / 2, G.C / 2]) d = d.cut(replicad.drawCircle(clear(G.M) / 2).translate(x, y));
  return prism(d, t);
}

// ---------- drives ----------

/**
 * A worm. Its real teeth are built as triangles, like screw threads (threads.ts); here, for STEP files and drawings,
 * it's the plain outside cylinder, as engineers draw one.
 */
function worm(p: any): S {
  const w = wormSection(p);
  let s = cyl(w.ro, w.L);
  if (w.bore > 0) s = s.cut(thru(w.bore));
  return s;
}

/** The gear a worm drives: a helical gear whose teeth lean at the worm's lead angle. */
function wormwheel(p: any): S {
  const z = Math.round(need(p.teeth, 'Teeth')),
    m = need(p.module, 'Module'),
    b = need(p.h, 'Face width'),
    dw = need(p.wormw, 'Worm pitch width'),
    starts = Math.max(1, Math.round(+p.starts || 1)),
    bore = atLeast(p.bore, 'Centre hole'),
    gamma = Math.atan((starts * m) / dw);
  return helical(z, m, b, gamma, bore);
}
/** A helical gear: the spur outline lofted in straight steps along its helix, never more than 0.01 mm off it. */
function helical(z: number, m: number, h: number, beta: number, bore: number): S {
  const rp = (m * z) / 2,
    ro = rp + m,
    twist = (h * Math.tan(beta)) / rp,
    K = Math.min(24, Math.max(1, Math.ceil(Math.abs(twist) / (2 * Math.acos(1 - 0.01 / ro))))),
    secs: any[] = [];
  for (let i = 0; i <= K; i++)
    secs.push(
      (gearOutline(z, m, bore).rotate(((twist * i) / K) * (180 / Math.PI), [0, 0]) as any).sketchOnPlane(
        'XY',
        (i / K) * h,
      ),
    );
  let s = (K ? secs[0].loftWith(secs.slice(1), { ruled: true }) : null) as S;
  if (bore > 0) s = s.cut(thru(bore / 2));
  return s;
}

/**
 * A straight bevel gear for a right-angle pair: its spur outline shrunk straight towards the cone's tip, so every
 * tooth points at the apex the pair shares. (The teeth are the planar outline scaled down the cone, not a
 * spherical involute.)
 */
function bevel(p: any): S {
  const z = Math.round(need(p.teeth, 'Teeth')),
    zm = Math.round(need(p.mate, 'Mating gear teeth')),
    m = need(p.module, 'Module'),
    b = need(p.h, 'Face width'),
    bore = atLeast(p.bore, 'Centre hole'),
    delta = Math.atan2(z, zm),
    rp = (m * z) / 2,
    R = rp / Math.sin(delta);
  if (b > R / 3) throw new Error(`Keep the face width under a third of the cone, ${(R / 3).toFixed(1)} mm here.`);
  const s = (R - b) / R,
    front = gearOutline(z, m * s, 0),
    back = gearOutline(z, m, 0);
  let g = (back.sketchOnPlane('XY') as any).loftWith([front.sketchOnPlane('XY', b * Math.cos(delta)) as any], {
    ruled: true,
  }) as S;
  if (bore > 0) g = g.cut(thru(bore / 2));
  return g;
}

/**
 * A Geneva drive: the drive wheel's pin enters a slot and turns the star wheel one slot, then its round locking
 * disc holds the star still. For n slots and centres a apart, the pin runs at a·sin(180°/n) and the star's slots
 * open at a·cos(180°/n), so the pin enters and leaves square to them.
 */
function geneva(p: any): S {
  const n = Math.max(3, Math.round(need(p.slots, 'Slots'))),
    a = need(p.w, 'Centre distance'),
    pin = need(p.pin, 'Pin width') / 2,
    h = need(p.h, 'Thickness'),
    g = atLeast(p.gap, 'Moving gap'),
    bore = atLeast(p.bore, 'Centre hole') / 2,
    r = a * Math.sin(Math.PI / n),
    Rw = a * Math.cos(Math.PI / n),
    outer = Math.hypot(Rw, pin * 1.6),
    lock = r - pin * 2.2;
  if (lock <= bore + 1.5)
    throw new Error('The locking disc would be too small. Space the wheels further apart or use a thinner pin.');
  if (p.style === 'wheel') {
    let d = replicad.drawCircle(outer);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2,
        mid = t + Math.PI / n,
        deep = a - r - pin - g,
        L = outer - deep + 1;
      // a slot for the pin, and a hollow between slots that the locking disc turns in
      d = d.cut(
        replicad
          .drawRoundedRectangle(L, 2 * (pin + g), pin + g - 0.001)
          .translate(deep + L / 2, 0)
          .rotate((t * 180) / Math.PI, [0, 0]),
      );
      d = d.cut(replicad.drawCircle(lock + g).translate(a * Math.cos(mid), a * Math.sin(mid)));
    }
    if (bore > 0) d = d.cut(replicad.drawCircle(bore));
    return prism(d, h);
  }
  // the drive: a crank disc with the pin, and on top the locking disc with its clearance cut facing the pin
  const crank = prism(replicad.drawCircle(r + pin * 1.6), h),
    pinS = cyl(pin, h * 2, [r, 0, h]),
    lk = prism(replicad.drawCircle(lock).cut(replicad.drawCircle(outer + g).translate(a, 0)), h).translate([0, 0, h]);
  let s = crank.fuse(lk).fuse(pinS);
  if (bore > 0) s = s.cut(thru(bore));
  return s;
}

/** A smooth (or toothed) pulley the belt runs round, on a ball bearing pressed into it. */
function idler(p: any): S {
  const B = BEARINGS[p.bearing];
  if (!B) throw new Error('Pick a bearing from the list.');
  const bw = need(p.belt, 'Belt width'),
    g = atLeast(p.gap, 'Extra room', -0.2),
    fl = 1.2,
    w = Math.max(bw + 1, B[1]),
    rb = B[0] / 2 + g,
    toothed = p.style === 'toothed',
    n = Math.round(+p.teeth || 20),
    OD = toothed ? (n * GT2.pitch) / Math.PI - 2 * GT2.pld : Math.max(+p.w || 0, B[0] + 4),
    FR = OD / 2 + 1.6;
  if (OD / 2 - (toothed ? GT2.depth : 0) < rb + 1.2)
    throw new Error(
      toothed
        ? 'Use more teeth: the bearing does not fit inside this pulley.'
        : 'Make the pulley wider than the bearing.',
    );
  let d = replicad.drawCircle(OD / 2);
  if (toothed)
    for (let i = 0; i < n; i++)
      d = d.cut(
        replicad
          .drawCircle(GT2.width / 2)
          .translate(
            (OD / 2 - GT2.depth + GT2.width / 2) * Math.cos((i / n) * Math.PI * 2),
            (OD / 2 - GT2.depth + GT2.width / 2) * Math.sin((i / n) * Math.PI * 2),
          ),
      );
  let s = prism(d, w)
    .translate([0, 0, fl])
    .fuse(cyl(FR, fl))
    .fuse(cyl(FR, fl, [0, 0, fl + w]));
  // the bearing presses in from one side; a lip on the other keeps it from going through
  s = s.cut(cyl(rb, B[1] + 0.01, [0, 0, w + 2 * fl - B[1]])).cut(thru(B[0] / 2 - 1.2));
  return s;
}

/** A belt tensioner: a slotted plate the idler's bolt slides along, pulled by a screw in the end block. */
function tensioner(p: any): S {
  const m = need(p.m, 'Idler bolt, M'),
    travel = need(p.travel, 'Travel'),
    w = need(p.w, 'Width'),
    t = need(p.t, 'Thickness'),
    sm = need(p.sm, 'Pull screw, M'),
    r = clear(m) / 2,
    L = travel + 2 * r + 16,
    end = Math.max(sm * 2 + 4, 8);
  if (w < 2 * r + 6) throw new Error('Make it wider than the idler bolt.');
  let s = box([-L / 2, -w / 2, 0], [L / 2, w / 2, t]).cut(
    prism(replicad.drawRoundedRectangle(travel + 2 * r, 2 * r, r - 0.001), t + 2).translate([0, 0, -1]),
  );
  // the end block takes the pull screw, which pushes on a nut riding in the slot
  s = s
    .fuse(box([L / 2, -w / 2, 0], [L / 2 + end, w / 2, t + w * 0.8]))
    .cut(cyl(clear(sm) / 2, end + 2, [L / 2 - 1, 0, t + w * 0.4], [1, 0, 0]));
  return s.translate([-end / 2, 0, 0]);
}

/**
 * A roller chain sprocket. Pitch circle P / sin(180°/N), teeth tips at about P(0.6 + cot(180°/N)) (ASME B29.1 as
 * given by AMESweb). Each tooth gap is the roller's own circle on the pitch circle, plus the printing gap, opening
 * straight out to the tips: a simplified tooth form, not B29.1's seating and working curves.
 */
function sprocket(p: any): S {
  const C = CHAINS[String(p.chain)];
  if (!C) throw new Error('Pick a chain from the list.');
  const [P, Dr, Wr] = C,
    N = Math.round(need(p.teeth, 'Teeth')),
    g = atLeast(p.gap, 'Printing gap'),
    bore = atLeast(p.bore, 'Centre hole') / 2,
    hub = atLeast(p.hub, 'Hub length');
  if (N < 9) throw new Error('Sprockets need at least 9 teeth.');
  const PD = P / Math.sin(Math.PI / N),
    OD = P * (0.6 + 1 / Math.tan(Math.PI / N)),
    rs = Dr / 2 + g,
    t = Math.max(1, Wr - 2 * g - 0.4);
  if (bore >= PD / 2 - Dr) throw new Error('The centre hole is too wide for this sprocket.');
  let d = replicad.drawCircle(OD / 2);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.PI / N,
      c: P2 = [(PD / 2) * Math.cos(a), (PD / 2) * Math.sin(a)],
      // straight flanks from the seat out past the tips
      spread = rs * 1.35,
      o = OD / 2 + 2,
      tang = [-Math.sin(a), Math.cos(a)];
    d = d.cut(replicad.drawCircle(rs).translate(c[0], c[1]));
    d = d.cut(
      poly([
        [c[0] - tang[0] * rs, c[1] - tang[1] * rs],
        [c[0] + tang[0] * rs, c[1] + tang[1] * rs],
        [o * Math.cos(a) + tang[0] * spread, o * Math.sin(a) + tang[1] * spread],
        [o * Math.cos(a) - tang[0] * spread, o * Math.sin(a) - tang[1] * spread],
      ]),
    );
  }
  if (bore > 0) d = d.cut(replicad.drawCircle(bore));
  let s = prism(d, t);
  if (hub > 0)
    s = s.fuse(cyl(Math.max(bore + 3, Math.min(PD / 2 - Dr - 1, bore * 2.2)), hub, [0, 0, t]).cut(thru(bore)));
  return s;
}

// ---------- aluminium extrusion ----------

/**
 * A slide-in T-nut for the 20 series slot: a neck through the 6.25 mm opening between the lips and a body that
 * fills the space behind them (11 mm wide, 1.8 mm lips, chamfered by the webs), from the same OpenBuilds model.
 */
function tnut(p: any): S {
  const m = need(p.m, 'Screw, M'),
    L = need(p.h, 'Length'),
    g = atLeast(p.gap, 'Printing gap'),
    neck = 6.25 - 2 * g,
    lip = 1.8,
    body = 11 - 2 * g,
    deep = 2.9;
  if (clear(m) >= neck) throw new Error('That screw is too big for the slot. Use M5 or smaller.');
  // the body sits behind the lips (y from 0 to -deep), the neck rises through them to just under the face
  const prof = poly([
    [-neck / 2, lip - 0.2],
    [neck / 2, lip - 0.2],
    [neck / 2, 0],
    [body / 2, 0],
    [body / 2, -1.4],
    [body / 2 - 1.5, -deep],
    [-body / 2 + 1.5, -deep],
    [-body / 2, -1.4],
    [-body / 2, 0],
    [-neck / 2, 0],
  ]);
  let s = along(prof, L).translate([0, 0, deep]);
  s = s.cut(cyl((p.style === 'tapped' ? tapDrill(m) : clear(m)) / 2, deep + lip + 2, [0, 0, -1]));
  if (p.style !== 'tapped')
    s = s.cut(
      prism(replicad.drawPolysides(metric(m)[1] / Math.sqrt(3) + g, 6), Math.min(metric(m)[2], deep - 0.6) + 0.01),
    );
  return s;
}

/** A corner bracket for 20 series extrusion: screw holes on the slot's centre line and a key that sits in the slot. */
function extbracket(p: any): S {
  const L = need(p.w, 'Leg length'),
    t = need(p.t, 'Thickness'),
    n = Math.max(1, Math.round(+p.holes || 1)),
    m = need(p.m, 'Screws, M'),
    key = p.key !== 'no',
    w = 20;
  if (L < t + clear(m) + 4) throw new Error('Make the legs longer.');
  let s = box([0, -w / 2, 0], [L, w / 2, t]).fuse(box([0, -w / 2, 0], [t, w / 2, L]));
  s = s.fuse(
    along(
      poly([
        [t, t],
        [t + L * 0.55, t],
        [t, t + L * 0.55],
      ]),
      Math.min(t, 4),
    ),
  );
  // keys ride in the slot's opening (6.25 mm between the lips) to square the bracket up
  if (key) s = s.fuse(box([t + 1, -2.8, -1.6], [L - 1, 2.8, 0])).fuse(box([-1.6, -2.8, t + 1], [0, 2.8, L - 1]));
  const at = Array.from({ length: n }, (_, i) => t + ((L - t) * (i + 1)) / (n + 1));
  for (const x of at) s = s.cut(cyl(clear(m) / 2, t + 4, [x, 0, -2]));
  for (const z of at) s = s.cut(cyl(clear(m) / 2, t + 4, [-2, 0, z], [1, 0, 0]));
  return s.translate([-L / 2, 0, key ? 1.6 : 0]);
}

// ---------- panel cutouts ----------

/**
 * A hole for something mounted in a panel. Its depth is the panel's thickness and more.
 * Rocker switch: 19.2 × 12.9 mm, widening to 19.4 for panels 1.25-2 mm thick and 19.8 for 2-3 mm (Würth Elektronik
 * WS-RSTV; the same cutout as C&K D1 and Carling rockers). KCD1 size rocker: 21.2 × 15.0 (LCSC's KCD1 guide).
 * USB-C: the receptacle's 8.34 × 2.56 mm face (GCT USB4235 and others). 16×2 LCD: 66 × 16 mm window, four holes
 * 75 × 31 mm apart, 2.5 mm (Vishay LCD-016N002B). 0.96" OLED: the panel's 21.744 × 10.864 mm active area
 * (DisplayModule DM-OLED096-624). Fans: see FANS.
 */
function panelcut(p: any): S {
  const h = need(p.h, 'Depth'),
    g = atLeast(p.gap, 'Extra room'),
    t = +p.t || 1,
    H = h + 0.01,
    k = p.kind;
  const rect = (w: number, d: number, r = 0) =>
    prism(r > 0 ? replicad.drawRoundedRectangle(w, d, r) : replicad.drawRectangle(w, d), H);
  switch (k) {
    case 'round':
    case 'dflat': {
      const D = need(p.size, 'Hole size') + 2 * g;
      let d = replicad.drawCircle(D / 2);
      if (k === 'dflat') {
        const f = need(p.flat, 'Across the flat') + g;
        if (f >= D) throw new Error('The flat has to be narrower than the hole.');
        d = d.cut(replicad.drawRectangle(D, D).translate(0, f - D / 2 + D / 2));
      }
      return prism(d, H);
    }
    case 'rect':
      return rect(need(p.size, 'Width') + 2 * g, need(p.d, 'Height') + 2 * g, atLeast(p.r, 'Corner'));
    case 'rocker':
      if (t > 3) throw new Error('These snap-in rockers fit panels up to 3 mm thick.');
      return rect((t <= 1.25 ? 19.2 : t <= 2 ? 19.4 : 19.8) + 2 * g, 12.9 + 2 * g);
    case 'kcd1':
      return rect(21.2 + 2 * g, 15 + 2 * g);
    case 'usbc':
      return rect(8.34 + 2 * g, 2.56 + 2 * g, 2.56 / 2 + g - 0.001);
    case 'lcd1602': {
      let s = rect(66 + 2 * g, 16 + 2 * g);
      for (const x of [-37.5, 37.5]) for (const y of [-15.5, 15.5]) s = s.fuse(cyl(clear(2.5) / 2, H, [x, y, 0]));
      return s;
    }
    case 'oled096':
      return rect(21.744 + 2 * g + 2 * atLeast(p.r, 'Border'), 10.864 + 2 * g + 2 * atLeast(p.r, 'Border'));
    case 'fan': {
      const F = FANS[String(p.fan)];
      if (!F) throw new Error('Pick a fan size from the list.');
      const size = +p.fan,
        R = size / 2 - 1.5,
        bar = Math.max(1.6, size / 40),
        gapw = Math.max(2.4, size / 16);
      // rings of air with four spokes across them: the grille is what's left of the panel
      let d: any = null;
      for (let r = R; r > bar * 2; r -= gapw + bar) {
        const ring = replicad.drawCircle(r).cut(replicad.drawCircle(Math.max(0.01, r - gapw)));
        d = d ? d.fuse(ring) : ring;
      }
      for (let i = 0; i < 4; i++) d = d.cut(replicad.drawRectangle(size, bar).rotate(45 + i * 45 * 2, [0, 0]));
      let s = prism(d, H);
      for (const x of [-F[0] / 2, F[0] / 2])
        for (const y of [-F[0] / 2, F[0] / 2]) s = s.fuse(cyl(F[1] / 2 + g, H, [x, y, 0]));
      return s;
    }
  }
  throw new Error('Pick what the cutout is for.');
}

// ---------- cable management ----------

/**
 * One link of a drag chain. Its narrow front end fits inside the next link's wide back end, where pins snap into
 * holes; a bar top and bottom holds the cables in.
 */
function dragchain(p: any): S {
  const iw = need(p.w, 'Inside width'),
    ih = need(p.ih, 'Inside height'),
    P = need(p.pitch, 'Link length'),
    wall = need(p.t, 'Wall'),
    pin = need(p.pin, 'Pin width') / 2,
    g = atLeast(p.gap, 'Moving gap'),
    H = ih + 2 * wall,
    a = iw / 2;
  if (pin * 2 + 2 > H) throw new Error('The pins are too big for this height.');
  if (P < H + 2) throw new Error('Make the links longer than they are tall.');
  // a side plate seen from the side: from x0 to x1, with a round end of the link's height at one end
  const plate = (x0: number, x1: number, roundAt: number) =>
    replicad
      .drawRectangle(x1 - x0, H)
      .translate((x0 + x1) / 2, H / 2)
      .fuse(replicad.drawCircle(H / 2).translate(roundAt, H / 2));
  const slab = (d: any, y0: number, y1: number): S =>
    (d.sketchOnPlane('XZ') as any).extrude(-(y1 - y0)).translate([0, y0, 0]);
  let s: S = null;
  for (const sd of [-1, 1]) {
    const f0 = a,
      f1 = a + wall,
      b0 = a + wall + g,
      b1 = a + 2 * wall + g,
      y = (u: number, v: number): [number, number] => (sd > 0 ? [u, v] : [-v, -u]);
    // front plates fit inside the next link's back plates; a short wall joins them in the middle
    const front = slab(plate(0, P / 2, P / 2), ...y(f0, f1)),
      back = slab(plate(-P / 2, 0, -P / 2), ...y(b0, b1)),
      jog = box([-wall / 2, y(f0, b1)[0], 0], [wall / 2, y(f0, b1)[1], H]),
      pinS = cyl(pin, wall + g + 0.01, [P / 2, sd > 0 ? f1 : -f1, H / 2], [0, sd, 0]);
    const part = front.fuse(back).fuse(jog).fuse(pinS);
    s = s ? s.fuse(part) : part;
  }
  // holes in the back plates for the last link's pins
  s = s.cut(cyl(pin + g, 2 * (a + 2 * wall + g) + 2, [-P / 2, -(a + 2 * wall + g) - 1, H / 2], [0, 1, 0]));
  // bars top and bottom across the middle of the inside hold the cables in
  return s.fuse(box([-P / 4, -a, 0], [P / 4, a, wall])).fuse(box([-P / 4, -a, H - wall], [P / 4, a, H]));
}
