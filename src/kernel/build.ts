// Turns document nodes into exact solids (OpenCascade via replicad), then into meshes.
import * as replicad from 'replicad';
import { isSuit } from './suit';
import type { Node, Step, Ref, V3, Built, FaceInfo, EdgeInfo, Quat } from '../shared/types';
import { MAKER, maker } from './maker';
import { MECH, mech } from './mechparts';
import { MECH2, mech2 } from './mechparts2';
import { gearOutline } from './gears';
import { regionsOf, type Seg } from '../shared/sketch2d';
import { linesBuilt, loft, sweep, wireOf } from './sweep';
import { isLines } from '../shared/paths';
import { scaleAllOf } from './shapes';

type S = any; // replicad's Shape3D union fights more than it helps here
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(...a);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tup = (v: any): V3 => v.toTuple();
const pos = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};

// ---------- basic shapes: centred on X/Y, sitting on Z = 0 ----------
const spin = (pts: [number, number][]) => {
  // solid of revolution from an (x, z) outline
  let p = replicad.draw(pts[0]);
  for (const q of pts.slice(1)) p = p.lineTo(q);
  return (p.close().sketchOnPlane('XZ') as any).revolve() as S;
};
const poly = (pts: [number, number][], h: number, plane: 'XY' | 'XZ' = 'XY') => {
  let p = replicad.draw(pts[0]);
  for (const q of pts.slice(1)) p = p.lineTo(q);
  return (p.close().sketchOnPlane(plane) as any).extrude(h) as S;
};
const caps: Record<string, number> = {};
function text(str: string, size: number, h: number, font?: string): S {
  // designs from before the round letters keep the lettering they were made with
  const fontFamily = font === 'round' ? 'round' : 'default';
  if (!String(str).trim()) throw new Error('Type some words first.');
  const capHeight = (caps[fontFamily] ??=
    replicad.drawText('H', { fontSize: 100, fontFamily }).boundingBox.height / 100);
  const d = replicad.drawText(String(str), { fontSize: size / capHeight, fontFamily }),
    b = d.boundingBox;
  return (d.translate(-b.center[0], -b.center[1]).sketchOnPlane('XY') as any).extrude(h);
}
function gear(z: number, m: number, h: number, bore: number): S {
  let s = (gearOutline(z, m, bore).sketchOnPlane('XY') as any).extrude(h);
  if (bore > 0) s = s.cut(replicad.makeCylinder(bore / 2, h + 2, [0, 0, -1]));
  return s;
}
// ---------- critter bits ----------
const ball = (a: number, b: number, c: number, at: V3): S => (replicad.makeEllipsoid(a, b, c) as S).translate(at);
/** A soft tube through rings of different widths. The last ring can close to a point. */
const rings = (l: { at: V3; dir: V3; r: number }[], tip: V3): S =>
  replicad.loft(
    l.map(x => replicad.assembleWire([replicad.makeCircle(x.r, x.at, x.dir)])),
    { ruled: false, endPoint: tip } as any,
  ) as S;
function critter(kind: string, p: any): S {
  const w = pos(p.w, 'Width'),
    d = +p.d,
    h = +p.h;
  switch (kind) {
    case 'earpoint':
    case 'earround': {
      pos(d, 'Thickness');
      const pt = kind === 'earpoint'; // outline facing front, then a tapered scoop out of the front face
      const point = (a: number, H: number): any =>
          replicad
            .draw([-a, 0])
            .threePointsArcTo([0, H], [-a * 0.66, H * 0.56])
            .threePointsArcTo([a, 0], [a * 0.66, H * 0.56])
            .close(),
        oval = (a: number, b: number): any =>
          Math.abs(a - b) < 1e-6
            ? replicad.drawCircle(a)
            : replicad.drawEllipse(Math.max(a, b), Math.min(a, b)).rotate(a >= b ? 0 : 90);
      const b = h * 0.6,
        whole = pt
          ? point(w / 2, h)
          : oval(w / 2, b)
              .translate(0, h - b)
              .cut(replicad.drawRectangle(w * 2, h * 2).translate(0, -h));
      let s = (whole.sketchOnPlane('XZ') as any).extrude(d).translate([0, d / 2, 0]) as S;
      const r = Math.min(d * 0.42, w * 0.12, h * 0.12);
      for (const y of [-d / 2, d / 2])
        try {
          const q = s.fillet(r, (e: any) => e.inPlane('XZ', y).not((f: any) => f.inPlane('XY', 0))) as S;
          if (replicad.measureVolume(q) > 0) s = q;
        } catch {
          /* sharp edges are fine too */
        }
      const c = +p.scoop;
      if (c > 0.01) {
        const dp = d * c,
          io = pt ? point(w * 0.29, h * 0.62).translate(0, -h * 0.24) : oval(w * 0.3, b * 0.62),
          z = pt ? h * 0.36 : h - b * 1.02;
        s = s.cut(
          (io.sketchOnPlane('XZ') as any)
            .extrude(-(dp + 0.5), { extrusionProfile: { profile: 'linear', endFactor: 0.45 } })
            .translate([0, -d / 2 - 0.5, z]),
        );
      }
      return s;
    }
    case 'paw': {
      const u = w / 28.4,
        t = Math.round(p.toes),
        b = h * 0.55;
      let flat: any = replicad.drawCircle(8.2 * u).translate(0, -2.6 * u); // a palm with squishy beans on it
      const add = (x: number, y: number, r: number) => {
        flat = flat.fuse(replicad.drawCircle(r).translate(x, y));
      };
      for (const i of [-1, 1]) add(i * 4.7 * u, -6.2 * u, 6.2 * u);
      const caps: S[] = [],
        cap = (x: number, y: number, r: number, c: number) => {
          const q = (r * r + c * c) / (2 * c);
          caps.push(
            (replicad.makeSphere(q) as S)
              .translate([x, y, b + c - q])
              .cut(replicad.makeBaseBox(w * 4, w * 4, q * 4).translate([0, 0, b - 0.01 - q * 4])),
          );
        };
      const hi = h - b;
      cap(0, -3.4 * u, 5.4 * u, Math.min(hi, 5 * u));
      for (const i of [-1, 1]) cap(i * 4.3 * u, -6.8 * u, 4 * u, Math.min(hi * 0.86, 3.8 * u));
      const claws: S[] = [];
      for (let i = 0; i < t; i++) {
        const f = (i / (t - 1)) * 2 - 1,
          A = f * (t === 5 ? 1.16 : t === 3 ? 0.78 : 1),
          x = Math.sin(A) * 10.6 * u,
          y = -2.6 * u + Math.cos(A) * 12 * u,
          r = (t === 5 ? 3.5 : 4.1) * u;
        add(x, y, r);
        add(x * 0.72, y * 0.62 - 0.8 * u, r * 0.9);
        cap(x, y, r * 0.74, Math.min(hi * 0.9, r * 0.7));
        if (+p.claws > 0.05) {
          const L = +p.claws,
            D: V3 = [Math.sin(A), Math.cos(A), 0],
            o: V3 = [x + D[0] * r * 0.7, y + D[1] * r * 0.7, b * 0.5],
            cr = Math.min(r * 0.36, b * 0.46);
          claws.push(
            replicad.loft([replicad.assembleWire([replicad.makeCircle(cr, o, D)])], {
              endPoint: [o[0] + D[0] * (L + r * 0.4), o[1] + D[1] * (L + r * 0.4), b * 0.3],
              ruled: true,
            } as any) as S,
          );
        }
      }
      return [...caps, ...claws].reduce((a, c) => a.fuse(c), (flat.sketchOnPlane('XY') as any).extrude(b) as S);
    }
    case 'nose': {
      pos(d, 'Depth');
      const x = w / 2,
        y = (d / 2) * 0.953;
      let s = (
        replicad
          .draw([-x * 0.34, -y])
          .lineTo([x * 0.34, -y])
          .threePointsArcTo([x, y * 0.42], [x * 0.86, -y * 0.28])
          .threePointsArcTo([0, y], [x * 0.66, y * 0.98])
          .threePointsArcTo([-x, y * 0.42], [-x * 0.66, y * 0.98])
          .threePointsArcTo([-x * 0.34, -y], [-x * 0.86, -y * 0.28])
          .close()
          .sketchOnPlane('XY') as any
      ).extrude(h) as S;
      for (const k of [0.28, 0.18])
        try {
          const q = s.fillet(Math.min(h, d, w) * k, (e: any) => e.inPlane('XY', h)) as S;
          if (replicad.measureVolume(q) > 0) {
            s = q;
            break;
          }
        } catch {
          /* try softer */
        }
      for (const i of [-1, 1])
        s = s.cut(
          (replicad.makeSphere(Math.min(x * 0.22, y * 0.34)) as S).translate([i * x * 0.42, -y * 0.1, h * 1.01]),
        );
      return s;
    }
    case 'claw':
    case 'tail': {
      const C = ((kind === 'claw' ? +p.curve : +p.curl) * Math.PI) / 180,
        N = kind === 'claw' ? 5 : 9,
        R0 = w / 2,
        at = (t: number): { p: V3; d: V3 } => {
          // bend by a steady arc, or an S for tails
          const steps = 24;
          let x = 0,
            z = 0;
          const ang = (q: number) => (kind === 'claw' ? C * q : C * Math.sin(q * Math.PI * 1.15) * (q < 0.87 ? 1 : 1));
          for (let i = 0; i < steps; i++) {
            const q = ((i + 0.5) / steps) * t;
            x += (Math.sin(ang(q)) / steps) * t;
            z += (Math.cos(ang(q)) / steps) * t;
          }
          return { p: [x, 0, z], d: [Math.sin(ang(t)), 0, Math.cos(ang(t))] };
        };
      const prof = (t: number) =>
          kind === 'claw'
            ? Math.max(0.04, 1 - t ** 1.35)
            : 0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 1.02) ** 1.25) ** 0.85,
        end = at(1),
        k = h / Math.max(end.p[2], 0.35),
        st = Array.from({ length: N }, (_, i) => {
          const t = i / N,
            q = at(t);
          return { at: q.p.map(v => v * k) as V3, dir: q.d, r: R0 * prof(t) };
        });
      if (kind === 'tail') st[st.length - 1].r = Math.max(st[st.length - 1].r, R0 * 0.34);
      return rings(st, end.p.map(v => v * k) as V3);
    }
    case 'bone': {
      pos(d, 'Depth');
      const r = d * 0.29,
        x = w / 2 - r * 1.02,
        y = d / 2 - r;
      if (w < d * 1.1) throw new Error('A bone needs to be longer than it is wide.');
      let q = replicad.drawRectangle(w - r * 2, d * 0.42) as any;
      for (const i of [-1, 1]) for (const j of [-1, 1]) q = q.fuse(replicad.drawCircle(r).translate(i * x, j * y));
      const s = (q.sketchOnPlane('XY') as any).extrude(h) as S;
      try {
        const z = s.fillet(Math.min(h, r) * 0.3, (e: any) => e.inPlane('XY', h)) as S;
        if (replicad.measureVolume(z) > 0) return z;
      } catch {
        /* flat top then */
      }
      return s;
    }
  }
  throw new Error('Unknown critter bit.');
}
/** One piece of a sketch outline as an exact edge. */

function sketch(p: any): S {
  const { outlines } = regionsOf(p.entities || [], p.toggles || []);
  if (!outlines.length) throw new Error('This sketch has no closed area to make solid.');
  const parts = outlines.map(o => {
    if (p.op === 'revolve') {
      const f = replicad.makeFace(wireOf(o.outer), o.holes.map(wireOf)),
        a = p.axis?.a ?? [0, 0],
        b = p.axis?.b ?? [0, 1];
      return replicad.revolution(
        f,
        [a[0], a[1], 0],
        [b[0] - a[0], b[1] - a[1], 0],
        Math.min(360, Math.max(1, Math.abs(+p.angle))),
      ) as S;
    }
    const h = Math.abs(+p.h);
    if (h < 1e-4) throw new Error('Give the sketch some height.');
    if (+p.taper === 1 && !+p.twist)
      return replicad.basicFaceExtrusion(
        replicad.makeFace(wireOf(o.outer), o.holes.map(wireOf)),
        new replicad.Vector([0, 0, h]),
      ) as S;
    const ex = (w: Seg[]) =>
      new replicad.Sketch(wireOf(w), { defaultOrigin: [0, 0, 0], defaultDirection: [0, 0, 1] }).extrude(h, {
        extrusionProfile: +p.taper === 1 ? undefined : { profile: 'linear', endFactor: +p.taper },
        twistAngle: +p.twist || undefined,
        origin: [0, 0, 0],
      } as any) as S;
    return o.holes.reduce((s, w) => s.cut(ex(w)), ex(o.outer));
  });
  let s = parts.reduce((a, b) => a.fuse(b));
  if (p.op !== 'revolve' && +p.h < 0) s = s.translate([0, 0, +p.h]);
  return s;
}
/** A part's base shape, with any overall scale it has been given. */
function base(node: Node): S {
  const s = shapeOf(node),
    k = scaleAllOf(node);
  return k === 1 ? s : s.scale(k, [0, 0, 0]);
}
function shapeOf(node: Node): S {
  const p = node.params,
    w = +p.w,
    d = +p.d,
    h = +p.h;
  if (p.h !== undefined && node.type !== 'sketch') pos(h, 'Height');
  switch (node.type) {
    case 'box':
      return replicad.makeBaseBox(pos(w, 'Width'), pos(d, 'Depth'), h);
    case 'cylinder':
      pos(w, 'Width');
      pos(d, 'Depth');
      return Math.abs(w - d) < 1e-6
        ? replicad.makeCylinder(w / 2, h)
        : (replicad.drawEllipse(w / 2, d / 2).sketchOnPlane('XY') as any).extrude(h);
    case 'sphere':
      return (
        Math.abs(w - d) + Math.abs(w - h) < 1e-6
          ? replicad.makeSphere(pos(w, 'Width') / 2)
          : replicad.makeEllipsoid(pos(w, 'Width') / 2, pos(d, 'Depth') / 2, h / 2)
      ).translate([0, 0, h / 2]);
    case 'dome': {
      const e =
        Math.abs(w - d) + Math.abs(w / 2 - h) < 1e-6
          ? replicad.makeSphere(pos(w, 'Width') / 2)
          : replicad.makeEllipsoid(pos(w, 'Width') / 2, pos(d, 'Depth') / 2, h);
      return (e as S).cut(replicad.makeBaseBox(w * 2, d * 2, h * 2).translate([0, 0, -h * 2]));
    }
    case 'cone': {
      const b = w / 2,
        t = +p.top / 2;
      if (b <= 0 && t <= 0) throw new Error('A cone needs some width.');
      if (Math.abs(b - t) < 1e-6) return replicad.makeCylinder(b, h);
      const o: [number, number][] = [[0, 0]];
      if (b > 0) o.push([b, 0]);
      if (t > 0) o.push([t, h]);
      o.push([0, h]);
      return spin(o);
    }
    case 'roof':
      return poly(
        [
          [-w / 2, 0],
          [w / 2, 0],
          [0, h],
        ],
        d,
        'XZ',
      ).translate([0, d / 2, 0]);
    case 'wedge':
      return poly(
        [
          [-w / 2, 0],
          [w / 2, 0],
          [w / 2, h],
        ],
        d,
        'XZ',
      ).translate([0, d / 2, 0]);
    case 'pyramid': {
      const s = Math.round(p.sides),
        r = s === 4 ? w / Math.SQRT2 : w / 2;
      return (
        replicad
          .drawPolysides(pos(r, 'Width'), s)
          .rotate(s === 4 ? 45 : 0)
          .sketchOnPlane('XY') as any
      ).loftWith([], { endPoint: [0, 0, h], ruled: true });
    }
    case 'polygon': {
      const sk = replicad.drawPolysides(pos(w, 'Width') / 2, Math.round(p.sides)).sketchOnPlane('XY') as any;
      return sk.extrude(h, {
        extrusionProfile: +p.taper === 1 ? undefined : { profile: 'linear', endFactor: +p.taper },
        twistAngle: +p.twist || undefined,
      });
    }
    case 'tube': {
      const r = pos(w, 'Width') / 2,
        i = r - pos(p.wall, 'Wall');
      if (i <= 1e-6) return replicad.makeCylinder(r, h);
      return spin([
        [i, 0],
        [r, 0],
        [r, h],
        [i, h],
      ]);
    }
    case 'torus': {
      const t = pos(p.tube, 'Thickness') / 2,
        r = w / 2 - t;
      if (r <= t) throw new Error('The ring is too thick for its width.');
      return (replicad.drawCircle(t).translate(r, t).sketchOnPlane('XZ') as any).revolve();
    }
    case 'star': {
      const n = Math.round(p.points),
        o: [number, number][] = [];
      for (let i = 0; i < n * 2; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / n,
          r = (pos(w, 'Width') / 2) * (i % 2 ? +p.inner : 1);
        o.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return poly(o, h);
    }
    case 'gear':
      return gear(+p.teeth, pos(p.module, 'Module'), h, +p.bore);
    case 'spring': {
      const t = pos(p.wire, 'Wire') / 2,
        r = w / 2 - t,
        rise = h - 2 * t;
      if (r <= t) throw new Error('The wire is too thick for this width.');
      if (rise <= 0) throw new Error('The spring is too short for its wire.');
      if (rise / p.turns < 2.05 * t) throw new Error('The coils would overlap. Use fewer turns or thinner wire.');
      const path = replicad.makeHelix(rise / p.turns, rise, r);
      const prof = replicad.assembleWire([replicad.makeCircle(t, [r, 0, 0], [0, 1, 0])]);
      return (replicad.genericSweep(prof, path, { frenet: true }) as S).translate([0, 0, t]);
    }
    case 'text':
      return text(p.text, pos(p.size, 'Letter height'), h, p.font);
    case 'earpoint':
    case 'earround':
    case 'paw':
    case 'nose':
    case 'claw':
    case 'tail':
    case 'bone':
      return critter(node.type, p);
    case 'sketch':
      return sketch(p);
    case 'import': {
      const s = replicad.deserializeShape(p.brep) as S;
      return +p.scale === 1 ? s : s.scale(+p.scale, [0, 0, 0]);
    }
    case 'group':
      return group(node);
    case 'loft':
      return loft(node);
    case 'sweep':
      return sweep(node);
    case 'headbase':
    case 'eyeblank':
    case 'jawset':
    case 'jawhinge':
    case 'suitnose':
    case 'sewclaw':
    case 'suithorn':
    case 'fanmount':
    case 'footsole':
    case 'tailclip':
    case 'bodyform':
    case 'mesh':
      throw new Error('This needs exact shapes, and this part is a mesh. Use STL or OBJ for it.');
  }
  if (MAKER.includes(node.type)) return maker(node.type, p);
  if (MECH.includes(node.type)) return mech(node.type, p);
  if (MECH2.includes(node.type)) return mech2(node.type, p);
  throw new Error(`Unknown shape "${node.type}".`);
}
function group(node: Node): S {
  const kids = (node.children || []).filter(node => !node.off && !isLines(node)),
    solids = kids.filter(node => !node.hole),
    holes = kids.filter(node => node.hole);
  if (!kids.length) throw new Error('Everything in this group is switched off in the history.');
  const placed = (node: Node) => place(solid(node).shape, node);
  let s: S;
  const cutAll = (x: S) => holes.reduce((a, node) => a.cut(placed(node)), x);
  if (node.params.op === 'bundle' && solids.length)
    s = replicad.makeCompound(solids.map(node => (holes.length ? cutAll(placed(node)) : placed(node)))); // loose overlapping pieces, merged only when printed
  else if (!solids.length) s = holes.map(placed).reduce((a, b) => a.fuse(b));
  else {
    s = solids.map(placed).reduce((a, b) => (node.params.op === 'intersect' ? a.intersect(b) : a.fuse(b)));
    for (const h of holes) s = s.cut(placed(h));
  }
  return +node.params.scale === 1 ? s : s.scale(+node.params.scale, [0, 0, 0]);
}
/** A solid moved and turned to a node's place in the world. */
export function place(s: S, n: { pos: V3; q: Quat }): S {
  const [x, y, z, w] = n.q,
    a = (2 * Math.acos(Math.min(1, Math.abs(w))) * 180) / Math.PI,
    sg = w < 0 ? -1 : 1;
  let o = s.clone();
  if (a > 1e-6) o = o.rotate(a, [0, 0, 0], [x * sg, y * sg, z * sg]);
  return o.translate(n.pos);
}

// ---------- faces and edges that keep their identity when sizes change ----------
const box = (s: S) => {
  const [a, b] = s.boundingBox.bounds as [V3, V3];
  return { a, b, size: sub(b, a) };
};
const rel = (p: V3, b: ReturnType<typeof box>): V3 =>
  [0, 1, 2].map(i => (b.size[i] > 1e-9 ? (p[i] - b.a[i]) / b.size[i] : 0.5)) as V3;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const faceRef = (f: any, b: any): Ref => {
  const c = tup(f.center),
    ref: Ref = { k: f.geomType, n: rel(c, b), p: c, d: unit(tup(f.normalAt())) };
  try {
    ref.L = r4(replicad.measureArea(f));
    if (f.geomType === 'CYLINDRE') {
      const e = f.edges.find((x: any) => x.geomType === 'CIRCLE'),
        q = e && circle3(tup(e.pointAt(0)), tup(e.pointAt(0.31)), tup(e.pointAt(0.67)));
      if (q) ref.r = r4(q.r);
    }
  } catch {
    /* size is a help, not a must */
  }
  return ref;
};
/** An edge's reference; with the faces that meet at it, their normals there too. */
const edgeRef = (e: any, b: any, faces?: any[]): Ref => {
  const c = tup(e.pointAt(0.5)),
    ref: Ref = { k: e.geomType, n: rel(c, b), p: c, d: unit(tup(e.tangentAt(0.5))) };
  try {
    ref.L = r4(replicad.measureLength(e));
    if (e.geomType === 'CIRCLE') {
      const q = circle3(tup(e.pointAt(0)), tup(e.pointAt(0.31)), tup(e.pointAt(0.67)));
      if (q) ref.r = r4(q.r);
    }
    if (faces?.length)
      ref.adj = faces.map(f => {
        let v: V3;
        try {
          v = unit(tup(f.normalAt(c)));
        } catch {
          v = unit(tup(f.normalAt()));
        }
        return v.map(r4) as V3;
      });
  } catch {
    /* as above */
  }
  return ref;
};
/** The faces that meet at each edge, by the edge's hash. */
function facesOfEdges(s: S): Map<number, any[]> {
  const m = new Map<number, any[]>();
  for (const f of s.faces)
    for (const e of f.edges) {
      const l = m.get(e.hashCode);
      if (!l) m.set(e.hashCode, [f]);
      else if (!l.includes(f)) l.push(f);
    }
  return m;
}
/**
 * How alike two references are in themselves, leaving out where they are: direction, kind, size, radius, and for
 * an edge the faces it lies between. 0 is the same; null is not the same thing at all.
 */
function likeness(ref: Ref, c: Ref, what: 'face' | 'edge'): number | null {
  const dd = dot(ref.d, c.d),
    turn = what === 'face' ? 1 - dd : 1 - Math.abs(dd);
  if (turn > 0.5) return null;
  let q = turn + (ref.k === c.k ? 0 : 0.3);
  if (ref.adj?.length && c.adj?.length) {
    const m = (a: V3[], b: V3[]) => a.reduce((t, x) => t + Math.min(...b.map(y => 1 - dot(x, y))), 0) / a.length;
    q += Math.max(m(ref.adj, c.adj), m(c.adj, ref.adj)) + (ref.adj.length === c.adj.length ? 0 : 0.2);
  }
  if (ref.r && c.r) q += Math.min(0.5, Math.abs(ref.r - c.r) / Math.max(ref.r, 0.5));
  else if (ref.r && !c.r) q += 0.2;
  if (ref.L && c.L) q += Math.min(0.3, Math.abs(Math.log(c.L / ref.L)) * 0.1);
  return q;
}
/** A note about how the last step's edges or faces were found, for the history (null: found where they were). */
let lastNote: string | null = null;
/**
 * The faces or edges a step was made on, found again on the shape as it is now. First by where they are and what
 * they're like (each reference taking its best match, the best matches first, none shared); a reference with no
 * match nearby is then found by what it's like alone, if exactly one face or edge fits; and an edge that an earlier
 * change has cut into pieces brings all its pieces.
 */
function find(s: S, refs: Ref[], what: 'face' | 'edge'): any[] {
  const b = box(s),
    big = Math.max(...b.size) || 1,
    adj = what === 'edge' ? facesOfEdges(s) : null,
    all: { x: any; r: Ref }[] = (what === 'face' ? s.faces : s.edges).map((x: any) => ({
      x,
      r: what === 'face' ? faceRef(x, b) : edgeRef(x, b, adj!.get(x.hashCode)),
    })),
    pairs: { i: number; j: number; q: number }[] = [],
    like: (number | null)[][] = refs.map(ref => all.map(c => likeness(ref, c.r, what)));
  refs.forEach((ref, i) =>
    all.forEach((c, j) => {
      const l = like[i][j];
      if (l === null) return;
      // where it is: relative to the part's size, or in mm, or (a straight edge) on the old edge's line and length
      let at = Math.min(len(sub(ref.n, c.r.n)), len(sub(ref.p, c.r.p)) / big);
      if (ref.k === 'LINE' && c.r.k === 'LINE' && ref.L) {
        const off = sub(c.r.p, ref.p),
          along = dot(off, ref.d),
          across = len(sub(off, ref.d.map(x => x * along) as V3));
        at = Math.min(at, across / big + (Math.abs(along) <= ref.L / 2 + 1e-6 ? 0 : 0.3));
      }
      const q = l + 1.5 * at;
      if (q < 0.35) pairs.push({ i, j, q });
    }),
  );
  pairs.sort((x, y) => x.q - y.q);
  const got = new Map<number, number>(),
    used = new Set<number>();
  for (const { i, j } of pairs) {
    if (got.has(i) || used.has(j)) continue;
    got.set(i, j);
    used.add(j);
  }
  // by likeness alone, when one candidate clearly stands out
  let byShape = 0;
  refs.forEach((ref, i) => {
    if (got.has(i) || !(ref.adj || ref.r)) return;
    const ranked = all
      .map((_, j) => ({ j, l: like[i][j] }))
      .filter(x => x.l !== null && !used.has(x.j))
      .sort((x, y) => x.l! - y.l!);
    if (ranked.length && ranked[0].l! < 0.08 && (ranked.length === 1 || ranked[1].l! > ranked[0].l! + 0.1)) {
      got.set(i, ranked[0].j);
      used.add(ranked[0].j);
      byShape++;
    }
  });
  // an edge in pieces: the other pieces along the same line, between the same faces, within the old length
  if (what === 'edge')
    for (const [i, j] of [...got]) {
      const ref = refs[i],
        c = all[j].r;
      if (c.k !== 'LINE' || !ref.L) continue;
      all.forEach((x, k) => {
        if (used.has(k) || x.r.k !== 'LINE' || Math.abs(dot(x.r.d, c.d)) < 0.9995) return;
        const off = sub(x.r.p, c.p),
          along = dot(off, c.d),
          across = len(sub(off, c.d.map(v => v * along) as V3));
        if (across > big * 1e-4 + 1e-6) return;
        if (Math.abs(dot(sub(x.r.p, ref.p), ref.d)) > ref.L! / 2 + 1e-6) return;
        const l = likeness({ ...ref, L: undefined }, { ...x.r, L: undefined }, 'edge');
        if (l === null || l > 0.05) return;
        used.add(k);
      });
    }
  if (!got.size)
    throw new Error(
      `The ${what} this step was made on is gone. Use Pick again to choose it on the shape as it is now.`,
    );
  const lost = refs.filter((_, i) => !got.has(i)).length;
  lastNote =
    lost > 0
      ? `${lost} of the ${refs.length} ${what}s this step was made on couldn't be found, so it was done on the rest. Use Pick again to choose them.`
      : byShape
        ? `The ${what}${refs.length > 1 ? 's' : ''} moved, and ${byShape > 1 ? 'were' : 'was'} found again by ${byShape > 1 ? 'their' : 'its'} shape. Check it's the right one.`
        : lastNote;
  return [...used].map(j => all[j].x);
}

// ---------- steps ----------
/** Second way to hollow, for openings that run smoothly into a rounded edge, where the usual one gives up:
 *  shrink the whole solid, push that core out through the open faces, and cut it away. */
function carve(s: S, open: any[], t: number): S {
  const b = box(s);
  let core = replicad.makeOffset(s as any, -t) as S;
  if (!core.solids.length) core = replicad.makeSolid([core]) as S;
  let tool = core;
  for (const f of open) {
    if (f.geomType !== 'PLANE') throw new Error('flat only');
    const n = unit(tup(f.normalAt())),
      c = tup(f.center);
    for (const g of core.faces) {
      if (
        g.geomType !== 'PLANE' ||
        (dot(unit(tup(g.normalAt())), n) < 0.9999 && dot(unit(tup(g.normalAt())), n) > -0.9999)
      )
        continue;
      const d = dot(sub(c, tup(g.center)), n);
      if (Math.abs(d - t) > 1e-3) continue;
      const L = t + Math.max(...b.size) * 0.01 + 0.1;
      tool = tool.fuse(replicad.basicFaceExtrusion(g, new replicad.Vector([n[0] * L, n[1] * L, n[2] * L])));
    }
  }
  if (tool === core) throw new Error('no opening');
  return s.cut(tool);
}
const apart = (a: any, b: any) => [0, 1, 2].some(i => a.b[i] < b.a[i] - 1e-6 || b.b[i] < a.a[i] - 1e-6);
function join(list: S[]): S {
  const bs = list.map(box);
  const clear = list.every((_, i) => list.every((_, j) => j <= i || apart(bs[i], bs[j])));
  return clear ? replicad.makeCompound(list) : list.reduce((a, b) => a.fuse(b));
}
function apply(s: S, st: Step): S {
  switch (st.type) {
    case 'round':
    case 'bevel': {
      if (Math.abs(st.v) < 1e-4) return s;
      const es = find(s, st.refs, 'edge');
      try {
        return st.type === 'round'
          ? s.fillet(st.v, (e: any) => e.inList(es))
          : s.chamfer(st.v, (e: any) => e.inList(es));
      } catch {
        throw new Error(
          `${st.type === 'round' ? 'Rounding' : 'Bevelling'} by ${+st.v.toFixed(2)} doesn't fit here. Try a smaller size.`,
        );
      }
    }
    case 'push': {
      if (Math.abs(st.v) < 1e-4) return s;
      for (const f of find(s, st.refs, 'face')) {
        if (f.geomType !== 'PLANE') throw new Error('Only flat faces can be pushed or pulled.');
        const n = unit(tup(f.normalAt())),
          t = replicad.basicFaceExtrusion(f, new replicad.Vector([n[0] * st.v, n[1] * st.v, n[2] * st.v])) as S;
        s = st.v > 0 ? s.fuse(t) : s.cut(t);
      }
      return s;
    }
    case 'hollow': {
      const fs = find(s, st.refs, 'face'),
        t = pos(st.v, 'Wall'),
        v0 = replicad.measureVolume(s),
        done = (x: S) => {
          const v = replicad.measureVolume(x);
          return v > 1e-7 && v < v0 * (1 - 1e-6);
        };
      try {
        const x = s.shell(t, (f: any) => f.inList(fs));
        if (done(x)) return x;
      } catch {
        /* try the other way */
      }
      try {
        const x = carve(s, fs, t);
        if (done(x)) return x;
      } catch {
        /* fall through */
      }
      throw new Error(
        `Walls of ${+st.v.toFixed(2)} don't fit this shape. Try thinner walls, or hollow it before rounding.`,
      );
    }
    case 'flip': {
      const b = box(s),
        c: V3 = [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2];
      return s.clone().mirror(({ x: 'YZ', y: 'XZ', z: 'XY' } as const)[st.axis], c);
    }
    case 'slice': {
      const b = box(s),
        i = 'xyz'.indexOf(st.axis),
        at = b.a[i] + st.v,
        lo = b.a.map(v => v - 5) as V3,
        hi = b.b.map(v => v + 5) as V3;
      if (st.keep === 'high') lo[i] = at;
      else hi[i] = at;
      if (hi[i] - lo[i] < 5.001) throw new Error('That cut misses the part.');
      return s.intersect(replicad.makeBox(lo, hi));
    }
    case 'thin':
      throw new Error('Only meshes need simplifying. This part is exact already.');
    case 'grid': {
      const l: S[] = [];
      const N = [st.nx, st.ny, st.nz].map(v => Math.max(1, Math.round(v)));
      if (N[0] * N[1] * N[2] > 400) throw new Error('That is more than 400 copies. Use fewer.');
      for (let i = 0; i < N[0]; i++)
        for (let j = 0; j < N[1]; j++)
          for (let k = 0; k < N[2]; k++) l.push(s.clone().translate([i * st.dx, j * st.dy, k * st.dz]));
      return l.length < 2 ? s : join(l);
    }
    case 'ring': {
      const n = Math.max(1, Math.round(st.n));
      if (n > 400) throw new Error('That is more than 400 copies. Use fewer.');
      const full = Math.abs(Math.abs(st.angle) - 360) < 1e-6,
        inc = full ? st.angle / n : st.angle / Math.max(1, n - 1),
        l: S[] = [];
      for (let i = 0; i < n; i++)
        l.push(
          s
            .clone()
            .translate([st.r, 0, 0])
            .rotate(i * inc, [0, 0, 0], [0, 0, 1]),
        );
      return l.length < 2 ? l[0] : join(l);
    }
  }
}

// ---------- cache ----------
interface Entry {
  shape: S;
  errors: (string | null)[];
  notes?: (string | null)[];
}
const cache = new Map<string, Entry>();
const LIMIT = 400;
const geo = (node: Node): any => ({
  t: node.type,
  p: node.params,
  // a change's place in the history doesn't change the shape, so it isn't part of the key
  s: node.steps.map(({ seq: _, ...s }) => s),
  c: node.children?.map(node => ({ g: geo(node), pos: node.pos, q: node.q, h: node.hole, o: node.off })),
});
/** A key that is the same for any two nodes with the same geometry (type, sizes, steps, children), wherever they sit. */
export const keyOf = (node: Node) => JSON.stringify(geo(node));
const remember = (k: string, e: Entry) => {
  cache.delete(k);
  cache.set(k, e);
  if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
  return e;
};
/** Exact solid for a node in its own space. A failing step is skipped and reported, never fatal. */
export function solid(node: Node): Entry {
  const k = keyOf(node),
    hit = cache.get(k);
  if (hit) return remember(k, hit);
  if (!node.steps.length) return remember(k, { shape: base(node), errors: [], notes: [] });
  const prev = solid({ ...node, steps: node.steps.slice(0, -1) }),
    st = node.steps[node.steps.length - 1],
    notes = prev.notes ?? prev.errors.map(() => null);
  if (st.off) return remember(k, { shape: prev.shape, errors: [...prev.errors, null], notes: [...notes, null] }); // switched off in the history
  lastNote = null;
  try {
    const s = apply(prev.shape, st);
    const v = replicad.measureVolume(s);
    if (!(v > 1e-7)) throw new Error('This step removes the whole shape.');
    if (
      s !== prev.shape &&
      (st.type === 'round' || st.type === 'bevel' || st.type === 'push') &&
      Math.abs(st.v) > 1e-3 &&
      s.faces.length === prev.shape.faces.length &&
      Math.abs(v - replicad.measureVolume(prev.shape)) < v * 1e-9
    )
      throw new Error("This step didn't change anything here. Try another size.");
    return remember(k, { shape: s, errors: [...prev.errors, null], notes: [...notes, lastNote] });
  } catch (e: any) {
    return remember(k, {
      shape: prev.shape,
      errors: [
        ...prev.errors,
        typeof e?.message === 'string' && e.constructor === Error
          ? e.message
          : "This step can't be done on this shape.",
      ],
      notes: [...notes, null],
    });
  }
}

const circle3 = (a: V3, b: V3, c: V3) => {
  const u = sub(b, a),
    v = sub(c, a),
    n = cross(u, v),
    d = 2 * dot(n, n);
  if (d < 1e-12) return null;
  const t = cross(n, u).map(x => x * dot(v, v)),
    w = cross(v, n).map(x => x * dot(u, u)),
    o = [0, 1, 2].map(i => (t[i] + w[i]) / d) as V3;
  return { r: len(o), c: [a[0] + o[0], a[1] + o[1], a[2] + o[2]] as V3 };
};
const built = new Map<string, Built>();
/** A node's mesh, faces and edges for drawing and picking, from its exact solid. A failure comes back as a 'fatal' message, never thrown. */
export function build(node: Node): Built {
  const key = keyOf(node),
    old = built.get(key);
  if (old) return { ...old, id: node.id };
  if (isLines(node)) return linesBuilt(node, key);
  let e: Entry;
  try {
    e = solid(node);
    if (!(replicad.measureVolume(e.shape) > 1e-9)) throw new Error('Nothing is left of this shape.');
  } catch (x: any) {
    return {
      id: node.id,
      key,
      pos: new Float32Array(),
      nor: new Float32Array(),
      idx: new Uint32Array(),
      lines: new Float32Array(),
      faces: [],
      edges: [],
      min: [-5, -5, 0],
      max: [5, 5, 10],
      volume: 0,
      area: 0,
      errors: [],
      fatal: x?.constructor === Error ? x.message : "This shape can't be built with these numbers.",
    };
  }
  const s = e.shape,
    b = box(s),
    big = Math.max(...b.size),
    soft = node.params.op === 'bundle',
    fine = {
      tolerance: Math.max(0.004, Math.min(0.05, big / (soft ? 700 : 1600))),
      angularTolerance: soft ? 0.16 : 0.08,
    };
  const m = s.mesh(fine),
    many = m.faceGroups.length > 1500,
    em = many ? ({ lines: [], edgeGroups: [] } as any) : s.meshEdges(fine);
  const fs: any[] = many ? [] : s.faces,
    es: any[] = many ? [] : s.edges, // scanned meshes: treat as one lump, picking single triangles helps nobody
    fg = new Map<number, any>(m.faceGroups.map((g: any) => [g.faceId, g])),
    eg = new Map<number, any>(em.edgeGroups.map((g: any) => [g.edgeId, g]));
  const uses = new Map<number, any[]>();
  for (const f of fs)
    for (const h of new Set<number>(f.edges.map((x: any) => x.hashCode)))
      uses.has(h) ? uses.get(h)!.push(f) : uses.set(h, [f]);
  const smooth = (f: any, g: any, p: V3) => {
    if (f.geomType === 'PLANE' && g.geomType === 'PLANE') return false;
    try {
      return dot(unit(tup(f.normalAt(p))), unit(tup(g.normalAt(p)))) > 0.9995;
    } catch {
      return false;
    }
  };
  const faces: FaceInfo[] = [],
    edges: EdgeInfo[] = [],
    lines: number[] = [];
  for (const f of fs) {
    const g = fg.get(f.hashCode);
    if (!g) continue;
    const ref = faceRef(f, b),
      c = f.edges.find((x: any) => x.geomType === 'CIRCLE');
    let r: number | undefined;
    if (f.geomType === 'CYLINDRE' && c) r = circle3(tup(c.pointAt(0)), tup(c.pointAt(0.31)), tup(c.pointAt(0.67)))?.r;
    faces.push({
      start: g.start,
      count: g.count,
      kind: f.geomType === 'PLANE' ? 'flat' : f.geomType === 'CYLINDRE' ? 'cylinder' : 'curved',
      c: ref.p,
      n: ref.d,
      area: replicad.measureArea(f),
      ref,
      r,
    });
  }
  for (const x of es) {
    const g = eg.get(x.hashCode),
      us = uses.get(x.hashCode);
    if (!g || g.count < 2 || us?.length === 1) continue; // used by one face = a seam, not a real edge
    const ref = edgeRef(x, b, us);
    if (us?.length === 2 && smooth(us[0], us[1], ref.p)) continue; // where a curve runs flush into its neighbour
    const start = lines.length / 3;
    for (let i = g.start * 3; i < (g.start + g.count) * 3; i++) lines.push(em.lines[i]);
    const info: EdgeInfo = {
      start,
      count: g.count,
      kind: x.geomType === 'LINE' ? 'line' : x.geomType === 'CIRCLE' ? 'circle' : 'curve',
      m: ref.p,
      a: tup(x.startPoint),
      b: tup(x.endPoint),
      len: replicad.measureLength(x),
      ref,
    };
    if (info.kind === 'circle') {
      const q = circle3(tup(x.pointAt(0)), tup(x.pointAt(0.31)), tup(x.pointAt(0.67)));
      if (q) {
        info.r = q.r;
        info.c = q.c;
      }
    }
    edges.push(info);
  }
  const min: V3 = [1e9, 1e9, 1e9],
    max: V3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.vertices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = m.vertices[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  // meshes cut corners on curves, so take the exact extent wherever the two agree to within the mesh tolerance
  for (let k = 0; k < 3; k++) {
    const t = Math.max(0.02, b.size[k] * 0.006);
    if (Math.abs(min[k] - b.a[k]) < t) min[k] = +b.a[k].toFixed(5);
    if (Math.abs(max[k] - b.b[k]) < t) max[k] = +b.b[k].toFixed(5);
  }
  const out: Built = {
    id: node.id,
    key,
    pos: new Float32Array(m.vertices),
    nor: new Float32Array(m.normals),
    idx: new Uint32Array(m.triangles),
    lines: new Float32Array(lines),
    faces,
    edges,
    min,
    max,
    volume: replicad.measureVolume(s),
    area: replicad.measureArea(s),
    errors: e.errors,
    notes: e.notes,
  };
  built.set(key, out);
  if (built.size > 200) built.delete(built.keys().next().value!);
  return out;
}

/** Everything visible and solid, in world position, for exports and drawings. */
const raw = (node: Node): boolean => node.type === 'mesh' || isSuit(node) || !!node.children?.some(raw);
/** The separate solids inside a shape. */
export const exactSolids = (s: S): S[] => {
  const l = s.solids as S[];
  return l?.length ? l : [s];
};
/** Every visible, solid (not hole, not mesh) node's solid, placed in the world. */
export const worldSolids = (nodes: Node[]) =>
  nodes
    .filter(node => !node.hole && !node.hidden && !raw(node) && !isLines(node))
    .map(node => ({ n: node, shape: place(solid(node).shape, node) as S }));
const loose = (node: Node): boolean =>
  node.type === 'group' && (node.params.op === 'bundle' || !!node.children?.some(loose));
/**
 * Interference: every pair of these parts that overlaps, with the exact overlapping volume (mm³) and a mesh of the
 * overlap in world coordinates, to show it. Parts that only touch have no volume in common and aren't listed.
 */
export function interference(nodes: Node[]): { a: string; b: string; volume: number; pos: number[]; idx: number[] }[] {
  const l = worldSolids(nodes),
    out: { a: string; b: string; volume: number; pos: number[]; idx: number[] }[] = [];
  const boxes = l.map(x => x.shape.boundingBox.bounds as [V3, V3]);
  for (let i = 0; i < l.length; i++)
    for (let k = i + 1; k < l.length; k++) {
      const [a0, a1] = boxes[i],
        [b0, b1] = boxes[k];
      if ([0, 1, 2].some(d => a1[d] < b0[d] - 1e-6 || b1[d] < a0[d] - 1e-6)) continue;
      let common: S;
      try {
        common = l[i].shape.clone().intersect(l[k].shape.clone()) as S;
      } catch {
        continue;
      }
      const volume = replicad.measureVolume(common);
      if (!(volume > 1e-6)) continue;
      const m = common.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
      out.push({ a: l[i].n.id, b: l[k].n.id, volume, pos: Array.from(m.vertices), idx: Array.from(m.triangles) });
    }
  return out;
}
/** Every visible solid joined into one, for export. Throws if there's nothing solid. */
export const fuseAll = (nodes: Node[]): S => {
  const l = worldSolids(nodes);
  if (!l.length) throw new Error('There is nothing solid to export yet.');
  const s = l.map(x => x.shape);
  if (nodes.some(loose)) return replicad.makeCompound(s);
  try {
    return join(s);
  } catch {
    return replicad.makeCompound(s);
  }
};

/**
 * Section view: where a flat cut through point p, square to n, passes through each part, as exact flat faces.
 * Gives each part's cut face as a mesh in world coordinates and its exact area (mm²). Parts the cut misses are left
 * out; scanned meshes have no exact solid, so they are listed as skipped.
 */
export function sectionCaps(nodes: Node[], p: V3, n: V3) {
  const l = worldSolids(nodes),
    k = unit(n),
    u = unit(Math.abs(k[2]) < 0.9 ? cross(k, [0, 0, 1]) : cross(k, [1, 0, 0])),
    v = cross(k, u),
    out: { id: string; pos: number[]; idx: number[]; area: number }[] = [];
  for (const { n: node, shape } of l) {
    const bb = shape.boundingBox.bounds as [V3, V3],
      big = 2 * Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]) + 10,
      c: V3 = [(bb[0][0] + bb[1][0]) / 2, (bb[0][1] + bb[1][1]) / 2, (bb[0][2] + bb[1][2]) / 2],
      // the middle of the part, brought onto the cut plane, so the cutting sheet is sure to cover it
      o = sub(c, k.map(x => x * dot(sub(c, p), k)) as V3);
    const corner = (a: number, b: number): V3 => [0, 1, 2].map(i => o[i] + big * (a * u[i] + b * v[i])) as V3;
    let cut: S;
    try {
      cut = shape
        .clone()
        .intersect(replicad.makePolygon([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]) as any);
    } catch {
      continue;
    }
    const area = replicad.measureArea(cut);
    if (!(area > 1e-9)) continue;
    const m = cut.mesh({ tolerance: 0.01, angularTolerance: 0.1 });
    out.push({ id: node.id, pos: Array.from(m.vertices as number[]), idx: Array.from(m.triangles as number[]), area });
  }
  return { caps: out, skipped: nodes.filter(node => !node.hidden && !node.hole && raw(node)).map(node => node.id) };
}
