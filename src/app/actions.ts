// Every verb in the app. Buttons, menus, shortcuts and typed commands all call these.
import * as THREE from 'three';
import { closeMotion, motionShowing } from './motion';
import {
  docStore,
  uid,
  bounds,
  boundsAll,
  cloneAll,
  emptyDoc,
  fmt,
  group,
  combine,
  ungroup,
  make,
  tidy,
  tidy3,
  turn,
  toV3,
  matrixOf,
  scaleNode,
  unitFactor,
  fromEuler,
  onPlate,
} from './store';
import { viewport } from './view';
import { SHAPES } from '../kernel/shapes';
import { toast, setTool } from './tools';
import { addShape } from './tools/shelf';
import { beginOp } from './tools/ops';
import { sketcher } from './sketchmode';
import * as assetStore from './assets';
import { ask } from './picture';
import * as platform from './platform';
import { sona, figure, badge } from './critters';
import { APP, EXT } from '../shared/name';
import type { Doc, Fur, Node, Step, V3, Quat } from '../shared/types';

/** A typed size is final, so keep it as soon as the shape has been rebuilt. */
const typed = (v?: number) => {
  if (v !== undefined && docStore.op) void docStore.settled().then(() => docStore.endOp(true));
};
const need = (n = 1) => {
  if (motionShowing()) closeMotion();
  if (docStore.op) docStore.endOp(true);
  if (docStore.picked.length < n) {
    toast(n === 1 ? 'Select a part first.' : 'Select two or more parts first. Shift-click adds to the selection.');
    return false;
  }
  return true;
};
const ext = (node: Node) => bounds(node).getSize(new THREE.Vector3());
const addStep = (st: Step) => {
  if (!need()) return;
  docStore.set(docStore.patchAll(node => ({ steps: [...node.steps, st] })));
};

/** Every verb in 3D Design (delete, copy, group, export…). Buttons, menus, shortcuts and typed commands all call these. */
export const actions = {
  del() {
    if (!need()) return;
    const i = docStore.sel;
    docStore.set({ ...docStore.doc, nodes: docStore.doc.nodes.filter(node => !i.includes(node.id)) });
    docStore.select([]);
  },
  /** Copies in place. Move the copy, press again, and the next one repeats the same move. */
  dup() {
    if (!need()) return;
    const l = docStore.picked,
      again =
        docStore.lastDup &&
        docStore.lastDup.to.length === l.length &&
        docStore.lastDup.to.every((id, i) => id === l[i].id)
          ? docStore.lastDup
          : null;
    const c = cloneAll(l).map((node, i) => {
      const n = l[i],
        f = again?.from[i];
      if (f) {
        const q0 = new THREE.Quaternion(...f.q).invert(),
          dq = new THREE.Quaternion(...n.q).multiply(q0),
          p = new THREE.Vector3(...n.pos).sub(new THREE.Vector3(...f.pos)),
          off = p.applyQuaternion(dq),
          q = dq
            .clone()
            .multiply(new THREE.Quaternion(...n.q))
            .normalize();
        node.pos = tidy3([n.pos[0] + off.x, n.pos[1] + off.y, n.pos[2] + off.z]);
        node.q = [q.x, q.y, q.z, q.w];
      }
      return node;
    });
    docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, ...c] });
    docStore.select(c.map(node => node.id));
    docStore.lastDup = { from: l, to: c.map(node => node.id) };
    if (!again) toast('Copied in place. Move it, then duplicate again to repeat the same move.');
  },
  group() {
    if (!need(2)) return;
    const id = group(docStore.sel);
    docStore.commit();
    if (id) docStore.select([id]);
  },
  overlap() {
    if (!need(2)) return;
    const id = group(docStore.sel, 'intersect');
    docStore.commit();
    if (id) docStore.select([id]);
  },
  cut() {
    if (!need(2)) return;
    const [keep, ...rest] = docStore.sel;
    docStore.live(docStore.patchAll(node => ({ hole: node.id !== keep ? true : false })));
    const nm = docStore.node(keep)!.name,
      id = group([keep, ...rest]);
    docStore.commit();
    if (id) docStore.select([id]);
    toast(`Cut the rest out of ${nm}. Ungroup to get the pieces back.`);
  },
  /** Loft through the picked sketches, in the order they were picked. */
  loft() {
    if (!need()) return;
    const l = docStore.picked,
      bad = l.find(n => n.type !== 'sketch');
    if (bad) return toast(`${bad.name} isn't a sketch. A loft is made from sketches only.`, 'bad');
    const profiles = l.filter(n => n.params.op !== 'lines'),
      lines = l.filter(n => n.params.op === 'lines');
    if (lines.length > 1) return toast('A loft can follow only one centre line. Pick one sketch kept as lines.', 'bad');
    if (!profiles.length) return toast('Pick the shapes to loft through: sketches with a closed area.', 'bad');
    const one = profiles.length === 1,
      id = combine(
        'loft',
        [...profiles.map(n => n.id), ...lines.map(n => n.id)],
        one ? { tip: Math.abs(+profiles[0].params.h) || 20 } : {},
      );
    docStore.commit();
    if (id) docStore.select([id]);
    toast(
      one
        ? 'Lofted to a point. Set how far the point is in the panel.'
        : `Lofted through ${profiles.length} profiles, in the order you picked them.${lines.length ? ' It follows the centre line.' : ''}`,
    );
  },
  /** Sweep the picked closed sketch along the picked line sketch (and a second line sketch as a guide rail). */
  sweep() {
    if (!need(2)) return;
    const l = docStore.picked,
      bad = l.find(n => n.type !== 'sketch');
    if (bad) return toast(`${bad.name} isn't a sketch. A sweep is made from sketches only.`, 'bad');
    const profiles = l.filter(n => n.params.op !== 'lines'),
      lines = l.filter(n => n.params.op === 'lines');
    if (profiles.length !== 1) return toast('Pick one profile (a sketch with a closed area) to sweep.', 'bad');
    if (!lines.length || lines.length > 2)
      return toast('Pick a path: a sketch kept as lines. A second one becomes a guide rail.', 'bad');
    const id = combine('sweep', [profiles[0].id, ...lines.map(n => n.id)]);
    docStore.commit();
    if (id) docStore.select([id]);
    toast(lines.length === 2 ? 'Swept along the path, following the guide rail.' : 'Swept along the path.');
  },
  ungroup() {
    if (!need()) return;
    const g = docStore.picked.filter(node => node.type === 'group' || node.type === 'loft' || node.type === 'sweep');
    if (!g.length) return toast('Only groups, lofts and sweeps can be taken apart.');
    const k = g.reduce((a, node) => a + node.steps.length, 0),
      ids = ungroup(g.map(node => node.id));
    docStore.commit();
    docStore.select(ids);
    if (k) toast(`Taken apart. ${k} step${k > 1 ? 's' : ''} made on the group went with it. Undo brings them back.`);
  },
  hole(on = true) {
    if (!need()) return;
    docStore.set(docStore.patchAll(() => ({ hole: on })));
  },
  /** Fluff is a look, kept with the part. 0 shaves it off. */
  fluff(len?: number) {
    if (!need()) return;
    const v = len ?? (docStore.picked.every(node => node.fur) ? 0 : undefined);
    docStore.set(
      docStore.patchAll(node => ({
        fur:
          v === 0
            ? undefined
            : {
                mark: 'plain',
                c2: '#ffffff',
                ...node.fur,
                len: Math.min(
                  40,
                  v ??
                    node.fur?.len ??
                    Math.max(0.6, tidy(+(Math.max(ext(node).x, ext(node).y, ext(node).z) * 0.05).toFixed(1))),
                ),
              },
      })),
    );
  },
  marks(p: Partial<Fur>) {
    if (!need()) return;
    docStore.set(
      docStore.patchAll(node => ({
        fur: { len: Math.max(0.6, +(Math.max(ext(node).x, ext(node).y) * 0.05).toFixed(1)), ...node.fur, ...p },
      })),
    );
  },
  tie() {
    if (!need()) return;
    const on = docStore.picked.some(node => !node.tie) || new Set(docStore.picked.map(node => node.tie)).size > 1,
      t = on ? uid() : undefined;
    if (on && docStore.picked.length < 2) return toast('Pick two or more parts to stick together.');
    docStore.set(docStore.patchAll(() => ({ tie: t })));
    toast(
      on
        ? 'Stuck together. They move as one now. Click one of them again to reach just that part.'
        : 'Unstuck. Each part moves by itself again.',
    );
  },
  /** Drop a ready-made bundle on a clear bit of the mat. */
  bring(f: (o: V3) => Node[], w: number, d: number) {
    if (docStore.op) docStore.endOp(true);
    const t = docStore.doc.nodes.filter(node => !node.hidden).map(bounds),
      free = (a: number, b: number) =>
        !t.some(q => a + w / 2 > q.min.x && a - w / 2 < q.max.x && b + d / 2 > q.min.y && b - d / 2 < q.max.y);
    let at: [number, number] = [0, 0];
    out: for (let r = 0; r < 30; r++)
      for (let i = 0; i < Math.max(1, r * 8); i++) {
        const a = (i / Math.max(1, r * 8)) * Math.PI * 2,
          x = Math.round(r * Math.cos(a)) * 10,
          y = Math.round(r * Math.sin(a)) * 10;
        if (free(x, y)) {
          at = [x, y];
          break out;
        }
      }
    const l = f([at[0], at[1], 0]);
    docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, ...l] });
    docStore.select(l.map(node => node.id));
    void docStore.settled().then(() => viewport.fit(docStore.sel));
  },
  color(c: string) {
    if (!need()) return;
    docStore.set(docStore.patchAll(() => ({ color: c, hole: false })));
  },
  drop() {
    if (!need()) return;
    docStore.set(
      docStore.patchAll(node => ({ pos: tidy3([node.pos[0], node.pos[1], node.pos[2] - bounds(node).min.z]) })),
    );
  },
  flip(axis: 'x' | 'y' | 'z') {
    if (!need()) return;
    docStore.set(
      docStore.patchAll(node => {
        const l = node.steps[node.steps.length - 1];
        return {
          steps:
            l?.type === 'flip' && l.axis === axis ? node.steps.slice(0, -1) : [...node.steps, { type: 'flip', axis }],
        };
      }),
    );
  },
  /** Saw a part in two with a flat cut through the middle. Each half remembers the cut, so it can be moved later. */
  slice(axis: 'x' | 'y' | 'z', at?: number) {
    if (!need()) return;
    const node = docStore.picked[0],
      built = docStore.built.get(node.id);
    if (!built) return;
    const i = 'xyz'.indexOf(axis),
      v = at ?? tidy((built.max[i] - built.min[i]) / 2),
      half = (keep: 'low' | 'high'): Node => ({
        ...node,
        id: uid(),
        name: node.name + (keep === 'low' ? ' A' : ' B'),
        steps: [...node.steps, { type: 'slice', axis, v, keep }],
      }),
      a = half('low'),
      c = half('high');
    docStore.set({ ...docStore.doc, nodes: docStore.doc.nodes.flatMap(m => (m.id === node.id ? [a, c] : [m])) });
    docStore.select([c.id]);
    toast('Cut in two. Slide this half away, or change "Distance in" to move the cut.');
  },
  thin(v?: number) {
    if (!need()) return;
    const node = docStore.picked[0];
    if (!docStore.built.get(node.id)?.mesh) return toast('Only meshes need simplifying. This part is exact already.');
    docStore.set(
      docStore.patch(node.id, {
        steps: [
          ...node.steps,
          {
            type: 'thin',
            v: v ?? Math.max(0.01, +(Math.max(ext(node).x, ext(node).y, ext(node).z) / 2000).toFixed(3)),
          },
        ],
      }),
    );
  },
  turn(axis: V3, deg: number) {
    if (!need()) return;
    docStore.set(docStore.patchAll(node => onPlate(node, { ...node, ...turn(node, axis, deg, false) })));
  },
  move(d: V3) {
    if (!need()) return;
    docStore.set(
      docStore.patchAll(node =>
        node.locked ? null : { pos: tidy3([node.pos[0] + d[0], node.pos[1] + d[1], node.pos[2] + d[2]]) },
      ),
    );
  },
  scale(k: number) {
    if (!need()) return;
    if (!(k > 0)) return toast('Scale must be more than zero.', 'bad');
    const b = boundsAll(docStore.picked),
      c = b.getCenter(new THREE.Vector3()).setZ(b.min.z);
    docStore.set(
      docStore.patchAll(node => {
        const p = new THREE.Vector3(...node.pos).sub(c).multiplyScalar(k).add(c);
        return { ...scaleNode(node, k), pos: tidy3(toV3(p)) };
      }),
    );
  },
  align(axis: 0 | 1 | 2, where: -1 | 0 | 1) {
    if (!need(2)) return;
    const all = boundsAll(docStore.picked),
      g = (b: THREE.Box3) => {
        const a = toV3(b.min)[axis],
          z = toV3(b.max)[axis];
        return where < 0 ? a : where > 0 ? z : (a + z) / 2;
      },
      to = g(all);
    docStore.set(
      docStore.patchAll(node => {
        const p = [...node.pos] as V3;
        p[axis] += to - g(bounds(node));
        return { pos: tidy3(p) };
      }),
    );
  },
  grid(nx?: number, ny?: number, dx?: number, dy?: number) {
    if (!need()) return;
    const e = ext(docStore.picked[0]),
      r = (v: number) => Math.ceil(v + 4);
    addStep({
      type: 'grid',
      nx: nx ?? 3,
      ny: ny ?? (nx ? 1 : 2),
      nz: 1,
      dx: dx ?? r(e.x),
      dy: dy ?? dx ?? r(e.y),
      dz: 0,
    });
  },
  ring(n?: number, r?: number) {
    if (!need()) return;
    const e = ext(docStore.picked[0]),
      k = n ?? 6;
    addStep({
      type: 'ring',
      n: k,
      r: r ?? Math.ceil((Math.max(e.x, e.y) * 0.7) / Math.sin(Math.PI / Math.max(2, k))),
      angle: 360,
    });
  },
  hollow(t?: number) {
    if (docStore.op) docStore.endOp(true);
    if (docStore.sub?.kind === 'face') {
      beginOp('hollow', t);
      typed(t);
      return;
    }
    if (!need()) return;
    const node = docStore.picked[0],
      built = docStore.built.get(node.id),
      up = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...node.q).invert());
    if (!built) return;
    let best = -1,
      s = -1e9;
    built.faces.forEach((f, i) => {
      if (f.kind !== 'flat') return;
      const d = new THREE.Vector3(...f.n).dot(up);
      if (d > 0.7) {
        const z = new THREE.Vector3(...f.c).dot(up) + f.area * 1e-6;
        if (z > s) {
          s = z;
          best = i;
        }
      }
    });
    if (best < 0) return toast('Click the flat face that should be open, then choose Hollow.');
    docStore.sel = [node.id];
    docStore.sub = { id: node.id, kind: 'face', ids: [best] };
    beginOp('hollow', t);
    typed(t);
  },
  /** Round or bevel the picked edges. With a whole part picked, every edge at once. */
  edge(kind: 'round' | 'bevel', v?: number) {
    if (docStore.op) docStore.endOp(true);
    if (docStore.sub?.kind === 'edge') {
      beginOp(kind, v);
      typed(v);
      return;
    }
    if (!need()) return;
    const node = docStore.picked[0],
      built = docStore.built.get(node.id);
    if (!built?.edges.length) return toast('This part has no sharp edges.');
    const only = docStore.sub?.kind === 'face' ? built.faces[docStore.sub.ids[0]] : null;
    let ids = built.edges.map((_, i) => i);
    if (only)
      ids = ids.filter(i => {
        const e = built.edges[i],
          d = (p: V3) =>
            Math.abs((p[0] - only.c[0]) * only.n[0] + (p[1] - only.c[1]) * only.n[1] + (p[2] - only.c[2]) * only.n[2]) <
            1e-3;
        return d(e.a) && d(e.b) && d(e.m);
      });
    if (!ids.length) return toast('Click an edge first.');
    docStore.sel = [node.id];
    docStore.sub = { id: node.id, kind: 'edge', ids };
    beginOp(kind, v);
    typed(v);
  },
  push(v?: number) {
    beginOp('push', v);
    typed(v);
  },
  sketch() {
    const node = docStore.picked[0];
    if (docStore.op) docStore.endOp(true);
    if (!docStore.sub && docStore.picked.length === 1 && node.type === 'sketch') return sketcher.edit(node.id);
    if (!docStore.sub && docStore.picked.length === 1 && (node.type === 'loft' || node.type === 'sweep'))
      return sketcher.edit(node.children![0].id);
    sketcher.begin();
  },
  ruler() {
    if (docStore.ruler) {
      docStore.ruler = null;
      toast('Ruler put away.');
      docStore.ping();
      return;
    }
    if (docStore.tool === 'ruler') {
      setTool('select');
      return;
    }
    setTool('ruler');
    toast('Click where the ruler should start. Corners and centres snap.');
  },
  /** Lay a picture down and trace it. */
  async trace(f?: Blob | null) {
    f ??= await ask();
    if (!f) return;
    if (!sketcher.on) {
      if (docStore.picked.length === 1 && docStore.picked[0].type === 'sketch' && !docStore.sub)
        sketcher.edit(docStore.picked[0].id);
      else sketcher.begin();
    }
    await sketcher.load(f);
  },
  measure() {
    setTool(docStore.tool === 'measure' ? 'select' : 'measure');
  },
  hide() {
    if (!need()) return;
    docStore.set(docStore.patchAll(node => ({ hidden: !node.hidden })));
    docStore.select([]);
  },
  showAll() {
    docStore.set({ ...docStore.doc, nodes: docStore.doc.nodes.map(node => ({ ...node, hidden: false })) });
  },
  lock() {
    if (!need()) return;
    const on = !docStore.picked.every(node => node.locked);
    docStore.set(docStore.patchAll(() => ({ locked: on })));
  },
  all() {
    docStore.select(docStore.doc.nodes.filter(node => !node.hidden).map(node => node.id));
  },
  size(v: (number | undefined)[]) {
    if (!need()) return;
    docStore.set(
      docStore.patchAll(node => {
        const d = SHAPES[node.type],
          p = { ...node.params };
        (['x', 'y', 'z'] as const).forEach((a, i) => {
          const k = d[a];
          if (k && v[i] !== undefined && v[i]! > 0) p[k] = tidy(v[i]!);
        });
        return { params: p };
      }),
    );
  },
  angles(e: V3) {
    if (!need()) return;
    const node = docStore.picked[0],
      q = fromEuler(e);
    docStore.set(
      docStore.patchAll(m => {
        if (m.id !== node.id) return null;
        const built = docStore.built.get(node.id)!,
          c = new THREE.Vector3(
            (built.min[0] + built.max[0]) / 2,
            (built.min[1] + built.max[1]) / 2,
            (built.min[2] + built.max[2]) / 2,
          ),
          w = c.clone().applyMatrix4(matrixOf(node)).sub(c.applyQuaternion(q));
        return onPlate(m, { ...m, q: [q.x, q.y, q.z, q.w] as Quat, pos: tidy3(toV3(w)) });
      }),
    );
  },
};

// ---------- files ----------
let path: string | undefined,
  clean: Doc | null = null;
/** True when the open design has changes not yet saved to a file. */
export const dirty = () => clean !== docStore.doc && docStore.doc.nodes.length > 0;
const safe = (s: string) => s.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim() || 'Untitled';
const guard = async <R>(f: () => Promise<R>) => {
  try {
    return await f();
  } catch (e: any) {
    toast(e?.message || 'That did not work.', 'bad');
    return null;
  }
};
const told = (w: string | null | undefined, what: string) => {
  if (w) toast(`${what} saved${platform.isDesktop ? ' to ' + w : /take the/.test(w) ? ' as ' + w : ''}.`);
};
/** New, open, save, import and export for 3D designs. */
export const Files = {
  async fresh() {
    if (docStore.op) docStore.endOp(true);
    if (docStore.doc.nodes.length) await platform.keep(docStore.doc);
    path = undefined;
    const d = { ...emptyDoc(), units: docStore.doc.units, snap: docStore.doc.snap, mat: docStore.doc.mat };
    docStore.load(d);
    clean = d;
    viewport.look([0.5, -0.87, 0.68], new THREE.Box3(new THREE.Vector3(-75, -75, 0), new THREE.Vector3(75, 75, 10)));
    toast('New design. The last one is safe under File, Earlier versions.');
  },
  save(as = false) {
    return guard(async () => {
      if (docStore.op) docStore.endOp(true);
      const w = await platform.saveFile(
        safe(docStore.doc.name) + (platform.hosted ? `.${EXT}.json` : `.${EXT}`),
        await assetStore.pack(docStore.doc),
        as ? undefined : path,
      );
      if (w) {
        if (platform.isDesktop) path = w;
        clean = docStore.doc;
        platform.title(docStore.doc.name, false);
      }
      told(w, 'Design');
    });
  },
  open() {
    return guard(async () => {
      const f = await platform.openFile();
      if (f) await Files.take(f);
    });
  },
  async take(f: { name: string; path?: string; data: ArrayBuffer }) {
    const x = f.name.toLowerCase().split('.').pop()!;
    const nm = f.name.replace(/(\.(cub|kitty|furform))?\.[^.]+$/, '');
    if (x === 'cub' || x === 'kitty' || x === EXT || x === 'json') {
      let d: any;
      try {
        d = JSON.parse(new TextDecoder().decode(f.data));
      } catch {
        throw new Error(`That file isn't a ${APP} design.`);
      }
      if (d?.v !== 1 || !Array.isArray(d.nodes)) throw new Error(`That file isn't a ${APP} design.`);
      if (docStore.doc.nodes.length) await platform.keep(docStore.doc);
      d = await assetStore.unpack(d);
      docStore.load(d);
      clean = d;
      path = platform.isDesktop ? f.path : undefined;
      await docStore.settled();
      viewport.fit([]);
      return;
    }
    if (x === 'stl' || x === 'obj' || x === '3mf') {
      const mb = f.data.byteLength / 1e6;
      toast(mb > 8 ? `Reading ${f.name}, ${mb.toFixed(0)} MB. Every triangle is kept.` : `Reading ${f.name}.`);
      const r = await docStore.call<any>('mesh', { data: f.data, kind: x }),
        node = r.exact
          ? make('import', { brep: r.exact }, { name: nm })
          : make('mesh', { asset: await assetStore.keep(r.data) }, { name: nm });
      docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, node] });
      docStore.select([node.id]);
      await docStore.settled();
      viewport.fit(docStore.sel);
      const big = Math.max(...(r.size || [10])),
        hint =
          big < 3
            ? ' It looks tiny, so it may be in metres or inches: type the real size on its labels.'
            : big > 1500
              ? ' It looks huge: type the real size on its labels.'
              : '';
      toast(
        (r.exact
          ? `${nm} is in, with real faces and edges you can round and push.`
          : !r.closed
            ? `${nm} is in at full detail, but its surface has gaps that couldn't be closed. You can move, size and export it, not cut it.`
            : `${nm} is in with all ${r.tris.toLocaleString()} triangles${r.mended ? `, and I closed ${r.mended} gap${r.mended === 1 ? '' : 's'} in it` : ''}.`) +
          hint,
      );
      return;
    }
    if (x === 'zip') {
      await (await import('./library')).dropped([f]);
      return;
    }
    if (!['step', 'stp'].includes(x))
      throw new Error(`${APP} opens .furform, .kitty, .cub, .step, .stp, .stl, .obj, .3mf and .zip files.`);
    toast(`Reading ${f.name}. Big files can take a minute.`);
    const brep = await docStore.call<string>('read', { data: f.data, kind: x === 'stl' ? 'stl' : 'step' }),
      n = make('import', { brep }, { name: nm });
    docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, n] });
    docStore.select([n.id]);
    await docStore.settled();
    viewport.fit(docStore.sel);
    toast(`${nm} is in. You can cut it, round it and group it like any part.`);
  },
  async export(kind: 'stl' | 'step' | 'obj') {
    return guard(async () => {
      if (docStore.op) docStore.endOp(true);
      const picked = docStore.picked.filter(node => !node.hole),
        nodes = picked.length ? picked : docStore.doc.nodes;
      const loose = !picked.length && docStore.doc.nodes.some(node => node.hole && !node.hidden);
      const d = await docStore.call<ArrayBuffer>(kind, { nodes, name: docStore.doc.name });
      const w = await platform.saveFile(safe(picked.length === 1 ? picked[0].name : docStore.doc.name) + '.' + kind, d);
      told(w, kind.toUpperCase());
      if (w && loose) toast('Saved. Holes that are not grouped with a part were left out.');
    });
  },
  async outline() {
    return guard(async () => {
      const s = docStore.sub,
        node = s && docStore.node(s.id);
      if (!node || s!.kind !== 'face')
        return toast('Click a flat face first. Its outline is saved at true size for cutting.');
      const d = await docStore.call<string>('outline', { node: node, face: s!.ids[0] });
      told(await platform.saveFile(safe(node.name) + ' outline.dxf', d), 'Cutting outline');
    });
  },
  raw: (name: string, data: string) =>
    guard(async () => told(await platform.saveFile(safe(docStore.doc.name) + name, data), 'Drawing')),
  mark(doc: Doc) {
    clean = doc;
  },
};

/** A small first design, so there is someone to say hello. */
export async function starter() {
  const critter = sona(),
    coaster = make('paw', { w: 52, h: 7, toes: 4 }, { name: 'Paw coaster', color: critter.bean, pos: [58, -34, 0] });
  docStore.load({
    ...emptyDoc('My first kitty'),
    nodes: [...figure(critter, [-8, 22, 0]), ...badge(critter, [-38, -56, 0]), coaster],
  });
  clean = docStore.doc;
}
/** A box with a lid that screws on: posts, matching holes, and a lip with room to fit. All of it stays editable. */
export function projectBox(w = 90, d = 60, h = 35, o: V3 = [0, 0, 0]): Node[] {
  const wall = 2.4,
    m = 3,
    e = (W: number, D: number, H: number): any[] =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => ({
        k: 'LINE',
        n: [(i + 1) / 2, (j + 1) / 2, 0.5],
        p: [(i * W) / 2, (j * D) / 2, H / 2],
        d: [0, 0, 1],
      })),
    top: any = { k: 'PLANE', n: [0.5, 0.5, 1], p: [0, 0, h], d: [0, 0, 1] },
    px = w / 2 - wall - 3.2,
    py = d / 2 - wall - 3.2,
    at = (x: number, y: number, z: number): V3 => [o[0] + x, o[1] + y, o[2] + z],
    four = (f: (x: number, y: number) => Node) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => f(i * px, j * py));
  const body = make(
    'group',
    {},
    {
      name: 'Box',
      color: '#3d6fe0',
      pos: at(0, 0, 0),
      children: [
        make(
          'box',
          { w, d, h },
          {
            steps: [
              { type: 'round', refs: e(w, d, h), v: 5 },
              { type: 'hollow', refs: [top], v: wall },
            ],
          },
        ),
        ...four((x, y) =>
          make('standoff', { m, w: 7, h: h - wall - 2.6, flare: 0, style: 'screw' }, { pos: [x, y, wall - 0.1] }),
        ),
      ],
    },
  );
  const lid = make(
    'group',
    {},
    {
      name: 'Lid',
      color: '#f2c12e',
      pos: at(w + 12, 0, 0),
      children: [
        make('box', { w, d, h: 3 }, { steps: [{ type: 'round', refs: e(w, d, 3), v: 5 }] }),
        make(
          'group',
          {},
          {
            pos: [0, 0, 2.9],
            children: [
              make(
                'box',
                { w: w - wall * 2 - 0.5, d: d - wall * 2 - 0.5, h: 2.4 },
                { steps: [{ type: 'round', refs: e(w - wall * 2 - 0.5, d - wall * 2 - 0.5, 2.4), v: 2.6 }] },
              ),
              make('box', { w: w - wall * 4 - 0.5, d: d - wall * 4 - 0.5, h: 4 }, { hole: true, pos: [0, 0, -0.1] }),
            ],
          },
        ),
        ...four((x, y) => make('cylinder', { w: 8.4, d: 8.4, h: 4 }, { hole: true, pos: [x, y, 3] })),
        ...four((x, y) =>
          make('screwhole', { m, h: 3.02, style: 'flat' }, { hole: true, pos: [x, y, 3.01], q: [1, 0, 0, 0] }),
        ),
      ],
    },
  );
  return [body, lid];
}
export { addShape };
