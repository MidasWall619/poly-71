// The designed tube as real 3D parts: envelope, cathode, helical grids, plate, micas, getter, base and pins, built to the design's
// dimensions in millimetres. Each part is an ordinary mesh part, tied together, so it can be cut, measured, printed or exported.
import { toast } from './tools';
import { physics } from '../shared/tubephys';
import { type Design, BEAMWAVE } from '../shared/tubephys/design';
import { cathOf, BASE } from '../shared/tubephys/materials';
import type { V3 } from '../shared/types';

/** A mesh under construction: flat lists of corners and triangles. */
export interface M {
  v: number[];
  t: number[];
}
/** A new empty mesh, and pt() adds a corner and returns its index. */
export const newMesh = (): M => ({ v: [], t: [] }),
  pt = (mesh: M, x: number, y: number, z: number) => (mesh.v.push(x, y, z), mesh.v.length / 3 - 1);
/** Spin a closed outline of (radius, height) points round the axis. */
/** Mesh smoothness: segments around turned parts and wires are multiplied by this. */
export const QUALITY = { seg: 2 };
/** Spins a profile of (radius, height) points about the vertical axis into a closed surface. */
export function revolve(mesh: M, prof: [number, number][], seg = 64) {
  seg = Math.min(160, Math.round(seg * QUALITY.seg));
  const b = mesh.v.length / 3,
    n = prof.length;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 2 * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a);
    for (const [r, z] of prof) pt(mesh, r * c, r * s, z);
  }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < n; j++) {
      const a = b + i * n + j,
        b2 = b + ((i + 1) % seg) * n + j,
        c = b + i * n + ((j + 1) % n),
        d = b + ((i + 1) % seg) * n + ((j + 1) % n);
      mesh.t.push(a, b2, d, a, d, c);
    }
}
/** A round wire swept along a path, capped at both ends. */
export function wire(mesh: M, path: V3[], r: number, sides = 6) {
  if (path.length < 2) return;
  sides = Math.round(sides * QUALITY.seg);
  const b = mesh.v.length / 3;
  let nx = [0, 0, 1];
  for (let i = 0; i < path.length; i++) {
    const p = path[i],
      q = path[Math.min(i + 1, path.length - 1)],
      o = path[Math.max(i - 1, 0)],
      tg = [q[0] - o[0], q[1] - o[1], q[2] - o[2]],
      tl = Math.hypot(...tg) || 1;
    for (let k = 0; k < 3; k++) tg[k] /= tl;
    // a normal kept as steady as possible from point to point
    let u = [nx[1] * tg[2] - nx[2] * tg[1], nx[2] * tg[0] - nx[0] * tg[2], nx[0] * tg[1] - nx[1] * tg[0]];
    let ul = Math.hypot(...u);
    if (ul < 1e-6) {
      nx = [1, 0, 0];
      u = [nx[1] * tg[2] - nx[2] * tg[1], nx[2] * tg[0] - nx[0] * tg[2], nx[0] * tg[1] - nx[1] * tg[0]];
      ul = Math.hypot(...u);
    }
    u = u.map(x => x / ul);
    const w = [tg[1] * u[2] - tg[2] * u[1], tg[2] * u[0] - tg[0] * u[2], tg[0] * u[1] - tg[1] * u[0]];
    nx = w;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * 2 * Math.PI,
        c = Math.cos(a) * r,
        s = Math.sin(a) * r;
      pt(mesh, p[0] + u[0] * c + w[0] * s, p[1] + u[1] * c + w[1] * s, p[2] + u[2] * c + w[2] * s);
    }
  }
  for (let i = 0; i < path.length - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = b + i * sides + k,
        c = b + i * sides + ((k + 1) % sides),
        d = a + sides,
        e = c + sides;
      mesh.t.push(a, c, e, a, e, d);
    }
  const e0 = pt(mesh, ...path[0]),
    e1 = pt(mesh, ...path[path.length - 1]),
    last = b + (path.length - 1) * sides;
  for (let k = 0; k < sides; k++) {
    mesh.t.push(e0, b + ((k + 1) % sides), b + k);
    mesh.t.push(e1, last + k, last + ((k + 1) % sides));
  }
}
/** Adds a cylinder at (x, y) from z0 to z1 with radius r. */
export const cyl = (mesh: M, x: number, y: number, z0: number, z1: number, r: number, seg = 20) => {
  const b = mesh.v.length / 3;
  revolve(
    mesh,
    [
      [0, z0],
      [r, z0],
      [r, z1],
      [0, z1],
    ],
    seg,
  );
  for (let i = b; i < mesh.v.length / 3; i++) {
    mesh.v[i * 3] += x;
    mesh.v[i * 3 + 1] += y;
  }
};
/** A thin wall following a closed loop in plan, from z0 to z1. */
export function wall(mesh: M, loop: [number, number][], t: number, z0: number, z1: number) {
  const n = loop.length,
    b = mesh.v.length / 3,
    nr = loop.map((p, i) => {
      const a = loop[(i + n - 1) % n],
        c = loop[(i + 1) % n],
        dx = c[0] - a[0],
        dy = c[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      return [dy / l, -dx / l];
    });
  for (const z of [z0, z1])
    for (const [i, p] of loop.entries()) {
      pt(mesh, p[0], p[1], z);
      pt(mesh, p[0] + nr[i][0] * t, p[1] + nr[i][1] * t, z);
    }
  const id = (lvl: number, i: number, o: number) => b + lvl * n * 2 + (i % n) * 2 + o;
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    for (const o of [0, 1]) {
      mesh.t.push(id(0, i, o), id(0, j, o), id(1, j, o), id(0, i, o), id(1, j, o), id(1, i, o));
    }
    for (const l of [0, 1]) mesh.t.push(id(l, i, 0), id(l, j, 1), id(l, j, 0), id(l, i, 0), id(l, i, 1), id(l, j, 1));
  }
}
/** A rounded slot (stadium): straight sides 2a long, ends of radius r. */
export const stadium = (a: number, r: number, k = 12): [number, number][] => {
  const o: [number, number][] = [];
  for (let i = 0; i <= k; i++) {
    const t = -Math.PI / 2 + (i / k) * Math.PI;
    o.push([a + r * Math.cos(t), r * Math.sin(t)]);
  }
  for (let i = 0; i <= k; i++) {
    const t = Math.PI / 2 + (i / k) * Math.PI;
    o.push([-a + r * Math.cos(t), r * Math.sin(t)]);
  }
  return o;
};
/** Walk a closed loop at a steady speed: for helical grids round flat cathodes. */
function along(loop: [number, number][], f: number): [number, number] {
  const seg = loop.map((p, i) =>
      Math.hypot(loop[(i + 1) % loop.length][0] - p[0], loop[(i + 1) % loop.length][1] - p[1]),
    ),
    tot = seg.reduce((a, b) => a + b, 0);
  let d = (((f % 1) + 1) % 1) * tot;
  for (let i = 0; i < loop.length; i++) {
    if (d <= seg[i]) {
      const p = loop[i],
        q = loop[(i + 1) % loop.length],
        t = d / (seg[i] || 1);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    }
    d -= seg[i];
  }
  return loop[0];
}

/** One part of a designed tube in 3D: name, colour, look and mesh. */
export interface Part {
  name: string;
  color: string;
  m: M;
  see?: number;
  shine?: boolean;
}
const ANODE_COLOUR: Record<string, string> = {
  ni: '#c9ccd1',
  cni: '#3a3c40',
  alfe: '#8a8d91',
  graphite: '#26272a',
  mo: '#b9bcc4',
  ta: '#aaa9b8',
  cuair: '#c77b30',
  cuwater: '#c77b30',
};
/** Every part of the designed tube, in millimetres, with the tube standing on its axis at x = y = 0. */
export function parts(design: Design): Part[] {
  const phys = physics(design),
    C = cathOf(design.cath, design.kind === 'regulator' || design.kind === 'glow'),
    out: Part[] = [],
    R = design.bulbD / 2,
    H = design.bulbL,
    w = Math.max(0.2, design.wall),
    L = design.len,
    n = ['diode', 'gasdiode', 'regulator', 'glow'].includes(design.kind)
      ? 0
      : ['triode', 'thyratron'].includes(design.kind)
        ? 1
        : design.kind === 'pentode'
          ? 3
          : 2;
  const metal = design.glass === 'steel' || design.shape === 'metal' || design.glass.startsWith('el:'),
    ceramic = design.glass === 'alumina' || design.shape === 'ceramic';
  // ---------- envelope: outline of the glass, outside up and over, inside back down ----------
  const neck = design.shape === 'ST' ? R * 0.72 : design.shape === 'G' ? R * 0.5 : R,
    dome = Math.min(R, H / 3),
    outer: [number, number][] = [],
    arc = (cx: number, cz: number, r: number, a0: number, a1: number, k = 10) =>
      Array.from({ length: k + 1 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / k;
        return [cx + r * Math.cos(a), cz + r * Math.sin(a)] as [number, number];
      });
  if (design.shape === 'ST')
    outer.push(
      [neck, 0],
      [neck, H * 0.35],
      [R, H * 0.55],
      ...arc(R - dome, H - dome, dome, 0, Math.PI / 2).map(([x, z]) => [Math.max(0, x), z] as [number, number]),
      [0, H],
    );
  else if (design.shape === 'G')
    outer.push([neck, 0], [neck, H * 0.12], ...arc(0, H * 0.55, Math.min(R, H * 0.45), -Math.PI / 3, Math.PI / 2, 16));
  else if (design.shape === 'acorn')
    outer.push(
      ...arc(0, H / 2, 1, -Math.PI / 2, Math.PI / 2, 18).map(
        ([x, z]) => [x * R, H / 2 + ((z - H / 2) * H) / 2] as [number, number],
      ),
    );
  else if (metal || ceramic || design.shape === 'nuvistor') outer.push([R, 0], [R, H - 1], [R - 1, H], [0, H]);
  else
    outer.push(
      [R, 0],
      [R, H - dome],
      ...arc(R - dome, H - dome, dome, 0, Math.PI / 2).map(([x, z]) => [Math.max(0, x), z] as [number, number]),
      [0, H],
    );
  const rAt = (z: number) => {
    for (let i = 0; i < outer.length - 1; i++) {
      const [r0, z0] = outer[i],
        [r1, z1] = outer[i + 1];
      if (z >= Math.min(z0, z1) && z <= Math.max(z0, z1)) return r0 + (r1 - r0) * ((z - z0) / (z1 - z0 || 1));
    }
    return R;
  };
  const inner = outer.map(([r, z]) => [Math.max(0, r - w), Math.min(z, H - w)] as [number, number]).reverse(),
    shell: [number, number][] = [[0, 0], ...outer, ...inner.filter(([r]) => r > 0 || true), [0, w]];
  {
    const mesh = newMesh();
    revolve(
      mesh,
      shell.filter((q, i, a) => i === 0 || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]),
    );
    out.push({
      name: metal ? 'metal shell' : ceramic ? 'ceramic body' : 'glass envelope',
      color: metal ? '#4a4d52' : ceramic ? '#efe9dc' : '#cfe6ee',
      m: mesh,
      see: metal || ceramic ? undefined : 0.78,
      shine: metal,
    });
  }
  // ---------- electrode stack ----------
  const z0 = design.shape === 'ST' ? H * 0.42 : Math.max(w + 4, H * 0.18),
    z1 = z0 + L,
    plan = design.layout === 'plan',
    kr = plan ? design.kr / 2 : C.direct ? 0.3 : design.kr,
    half = plan ? design.kw / 2 : 0;
  {
    const mesh = newMesh();
    if (C.direct) {
      const k = Math.max(1, design.hn),
        r = Math.max(0.02, design.hwire / 2000);
      for (let i = 0; i < k; i++) {
        const x = k > 1 ? -half + (2 * half * i) / (k - 1) : 0;
        wire(
          mesh,
          [
            [x, 0, z0 - 1],
            [x, 0, z1 + 1],
          ],
          r,
          8,
        );
      }
    } else if (plan) wall(mesh, stadium(half, kr, 8), -kr * 0.9, z0, z1);
    else cyl(mesh, 0, 0, z0 - 0.5, z1 + 0.5, kr, 24);
    out.push({
      name: C.direct ? 'filament' : 'cathode',
      color: C.cold ? '#a6abb3' : C.el ? '#b9bcc4' : '#e9e4da',
      m: mesh,
      shine: !!C.el || C.cold,
    });
  }
  const loopAt = (gap: number): [number, number][] =>
    plan
      ? stadium(half, kr + gap, 10)
      : Array.from({ length: 32 }, (_, i) => {
          const a = (i / 32) * 2 * Math.PI;
          return [(kr + gap) * Math.cos(a), (kr + gap) * Math.sin(a)] as [number, number];
        });
  const grid = (g: Design['g1'], name: string, color: string) => {
    const mesh = newMesh(),
      loop = loopAt(g.at),
      r = Math.max(0.01, g.d / 2000),
      seg = loop.length,
      rod = Math.max(0.25, r * 3);
    if (g.type === 'cage') {
      const per = loop.reduce(
          (a, p, i) => a + Math.hypot(loop[(i + 1) % seg][0] - p[0], loop[(i + 1) % seg][1] - p[1]),
          0,
        ),
        k = Math.max(4, Math.round(per / g.pitch));
      for (let i = 0; i < k; i++) {
        const [x, y] = along(loop, i / k);
        wire(
          mesh,
          [
            [x, y, z0],
            [x, y, z1],
          ],
          r,
          6,
        );
      }
    } else {
      let z = z0;
      const pts: V3[] = [],
        wide = Math.max(0, Math.min(1, g.remote)),
        turns = Math.min(600, L / g.pitch);
      let f = 0;
      while (z < z1 && pts.length < 60000) {
        const pitch = (z - z0) / L > 0.5 - wide / 2 && (z - z0) / L < 0.5 + wide / 2 ? g.pitch * g.wide : g.pitch,
          [x, y] = along(loop, f);
        pts.push([x, y, z]);
        f += 1 / seg;
        z += pitch / seg;
      }
      if (turns) wire(mesh, pts, r, 5);
      if (g.type === 'mesh')
        for (let i = 0; i < 24; i++) {
          const [x, y] = along(loop, i / 24);
          wire(
            mesh,
            [
              [x, y, z0],
              [x, y, z1],
            ],
            r,
            5,
          );
        }
    }
    const sx = plan ? half + kr + g.at : 0,
      sy = plan ? 0 : kr + g.at;
    for (const s of [-1, 1]) cyl(mesh, plan ? s * sx : 0, plan ? 0 : s * sy, z0 - 2.5, z1 + 2.5, rod, 10);
    out.push({ name, color, m: mesh, shine: true });
  };
  if (n >= 1) grid(design.g1, n > 1 ? 'control grid' : 'grid', '#b9bcc4');
  if (n >= 2) grid(design.g2, 'screen grid', '#8fb0d0');
  if (n >= 3) grid(design.g3, 'suppressor grid', '#a9c98a');
  // ---------- plate ----------
  {
    const mesh = newMesh(),
      t = 0.15;
    if (plan) {
      wall(mesh, stadium(half + 0.6, kr + design.ar, 10), t, z0 - 1.5, z1 + 1.5);
      if (design.fins > 1.2)
        for (const s of [-1, 1]) {
          const ww = (design.fins - 1) * 2 + 1;
          wall(
            mesh,
            [
              [s * (half + 0.6 + kr + design.ar), -t],
              [s * (half + 0.6 + kr + design.ar + ww), -t],
              [s * (half + 0.6 + kr + design.ar + ww), t],
              [s * (half + 0.6 + kr + design.ar), t],
            ],
            0.01,
            z0 - 1.5,
            z1 + 1.5,
          );
        }
    } else
      revolve(
        mesh,
        [
          [kr + design.ar, z0 - 1.5],
          [kr + design.ar + t, z0 - 1.5],
          [kr + design.ar + t, z1 + 1.5],
          [kr + design.ar, z1 + 1.5],
        ],
        48,
      );
    out.push({
      name: 'plate',
      color: design.black ? '#3a3c40' : ANODE_COLOUR[design.anode] || '#b0b4bb',
      m: mesh,
      shine: !design.black && !['cni', 'graphite', 'alfe'].includes(design.anode),
    });
  }
  // ---------- micas, getter, top cap, base and pins ----------
  if (!metal) {
    const mesh = newMesh();
    for (const z of [z0 - 2.8, z1 + 2.8]) {
      const rr = Math.max(1, rAt(z) - w - 0.3);
      cyl(mesh, 0, 0, z, z + 0.15, rr, 40);
    }
    out.push({ name: 'mica spacers', color: '#e8dcb0', m: mesh, see: 0.6 });
  }
  if (design.getter !== 'none' && !metal) {
    const mesh = newMesh(),
      zg = Math.min(H - dome * 0.6, z1 + 6);
    cyl(mesh, 0, 0, zg, zg + 0.6, Math.min(2.5, R * 0.3), 20);
    out.push({ name: 'getter', color: design.getter === 'ba' ? '#d8d8dc' : '#9a9aa2', m: mesh, shine: true });
  }
  if (design.cap) {
    const mesh = newMesh();
    cyl(mesh, 0, 0, H - 0.5, H + 5, Math.min(3, R * 0.35), 24);
    out.push({ name: 'top cap', color: '#c9ccd1', m: mesh, shine: true });
  }
  const pins = BASE[design.base] ?? 9,
    big = [
      'UX4 4-pin',
      'UX5 5-pin',
      'UX6 6-pin',
      'UX7 7-pin',
      'Octal',
      'Loctal',
      'Compactron (12-pin)',
      'Novar',
      'Magnoval',
    ].includes(design.base);
  if (design.base === 'Flying leads') {
    const mesh = newMesh();
    for (const s of [-1, 1])
      wire(
        mesh,
        [
          [s * Math.min(1, R / 3), 0, w],
          [s * Math.min(1, R / 3), 0, -20],
        ],
        0.25,
        8,
      );
    out.push({ name: 'leads', color: '#c9ccd1', m: mesh, shine: true });
  } else if (big && pins < 20) {
    const bh = Math.min(16, H * 0.2),
      br = Math.min(neck * 0.95, 17),
      mesh = newMesh();
    cyl(mesh, 0, 0, -bh, 0.5, br, 48);
    out.push({ name: 'base', color: '#3a2f28', m: mesh });
    const pm = newMesh(),
      pc = br * 0.62;
    for (let i = 0; i < pins; i++) {
      const a = (i / pins) * 2 * Math.PI + (pins === 8 ? Math.PI / 8 : 0);
      cyl(pm, pc * Math.cos(a), pc * Math.sin(a), -bh - 9, -bh, design.base.startsWith('UX') ? 1.6 : 1.2, 12);
    }
    if (design.base === 'Octal' || design.base === 'Loctal') cyl(pm, 0, 0, -bh - 11, -bh, 3.9, 24);
    out.push({ name: 'pins', color: '#c9ccd1', m: pm, shine: true });
  } else if (pins < 20) {
    const mesh = newMesh(),
      pc = Math.min(R * 0.62, design.base.startsWith('Nuvistor') ? 3.5 : design.base === 'Noval (9-pin)' ? 5.95 : 4.76);
    for (let i = 0; i < pins; i++) {
      const a = ((i + 0.5) / (pins + 1)) * 2 * Math.PI;
      cyl(mesh, pc * Math.cos(a), pc * Math.sin(a), -7, w, 0.5, 10);
    }
    out.push({ name: 'pins', color: '#c9ccd1', m: mesh, shine: true });
  }
  void phys;
  return out;
}
let bench: { d: HTMLDialogElement; b: import('./cview').Bench; des: Design; cut: boolean } | null = null,
  seq = 0;
/** Show the designed tube on its own bench, in the Circuit section's engine. Nothing goes into 3D Design. */
export async function build3d(design: Design, cut = false) {
  if (BEAMWAVE.includes(design.kind)) {
    toast('The 3D build covers gridded and gas tubes so far.', 'bad');
    return;
  }
  const { Bench } = await import('./cview'),
    { icon } = await import('./icons');
  if (!bench) {
    const dialog = document.createElement('dialog');
    dialog.className = 'lib tbench';
    dialog.innerHTML = `<header><h2>Tube bench</h2><div class="kind tabs" role="tablist"><button role="tab" data-cut="0">Whole</button><button role="tab" data-cut="1">Cut open</button></div><button class="tb" data-fit>Fit</button><button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="tb3"></div><p class="note">To scale in millimetres. Drag to turn it, scroll to zoom. Cut open shows the electrodes inside.</p>`;
    document.body.append(dialog);
    dialog.onkeydown = e => e.stopPropagation();
    dialog.showModal();
    bench = { d: dialog, b: new Bench(dialog.querySelector<HTMLElement>('.tb3')!), des: design, cut };
    dialog.onclick = e => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!q || !bench) return;
      if (q.dataset.x !== undefined) dialog.close();
      else if (q.dataset.cut) {
        bench.cut = q.dataset.cut === '1';
        show();
      } else if (q.dataset.fit !== undefined) bench.b.fit();
    };
  } else if (!bench.d.open) bench.d.showModal();
  bench.des = design;
  bench.cut = cut;
  show();
  const w = window as any;
  if (w.cub) w.cub.tubeBench = bench.b;
}
function show() {
  if (!bench) return;
  const { des: d, cut, b } = bench,
    list = parts(d),
    n = ++seq;
  if (cut)
    for (const q of list)
      if (/envelope|shell|body|plate|mica|base|screen|suppressor/.test(q.name)) {
        const v = q.m.v,
          keep: number[] = [];
        for (let i = 0; i < q.m.t.length; i += 3) {
          const y = (v[q.m.t[i] * 3 + 1] + v[q.m.t[i + 1] * 3 + 1] + v[q.m.t[i + 2] * 3 + 1]) / 3;
          if (y >= -1e-6) keep.push(q.m.t[i], q.m.t[i + 1], q.m.t[i + 2]);
        }
        q.m.t = keep;
        if (/envelope|shell|body/.test(q.name)) q.see = Math.min(q.see ?? 0, 0.55);
      }
  b.show(
    list
      .filter(q => q.m.t.length)
      .map(q => ({
        id: q.name,
        group: q.name,
        key: `t${n}|${q.name}`,
        origin: [0, 0, 0] as V3,
        color: q.color,
        see: q.see,
        shine: q.shine,
        name: `${d.name}: ${q.name}`,
        mesh: () => q.m,
      })),
  );
  bench.d
    .querySelectorAll<HTMLElement>('[data-cut]')
    .forEach(x => x.classList.toggle('on', (x.dataset.cut === '1') === cut));
  b.fit();
}
