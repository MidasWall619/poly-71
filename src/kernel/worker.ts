// The geometry kernel lives here, off the main thread, so dragging never stutters.
import init from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import fontUrl from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url';
import roundUrl from '@fontsource/fredoka/files/fredoka-latin-700-normal.woff?url';
import * as replicad from 'replicad';
import type { Node, Built } from '../shared/types';
import { build, worldSolids, fuseAll, keyOf, interference, sectionCaps } from './build';
import { cachedMesh, storeMesh } from './meshcache';
import { sheet, faceOutline, dxf } from './drawing';
import { SHAPES } from './shapes';
import { readSTL } from './stl';
import { buildMesh, isMesh, manifoldReady, parseSTL, parseOBJ, intake, put, skin, toSTL, toOBJ, weld } from './mesh';
import { read3MF } from './threemf';
import { makePattern } from '../shared/pattern/run';

const post = (m: any, t: Transferable[] = []) => (self as any).postMessage(m, t);
const shout = console.error;
console.error = (...a) => {
  if (!/compute a normal/.test(String(a[0]))) shout(...a);
}; // poles of egg shapes have no normal, which is fine
console.log = () => {}; // OpenCascade chats to the console on every STEP export
async function boot() {
  const res = await fetch(new URL(wasmUrl, self.location.href));
  const total = 22942327;
  let got = 0;
  const parts: Uint8Array[] = [];
  const rd = res.body!.getReader();
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    post({ progress: Math.min(1, got / total) });
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  replicad.setOC(await (init as any)({ wasmBinary: buf.buffer }));
  await replicad.loadFont(await (await fetch(new URL(fontUrl, self.location.href))).arrayBuffer());
  await replicad.loadFont(await (await fetch(new URL(roundUrl, self.location.href))).arrayBuffer(), 'round');
}
const one = (node: Node): Built => {
  if (!isMesh(node)) return build(node);
  try {
    return buildMesh(node);
  } catch (x: any) {
    if (x instanceof WebAssembly.RuntimeError) throw x;
    return {
      id: node.id,
      key: 'x' + Math.random(),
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
};
const ready = Promise.all([boot(), manifoldReady()]).then(
  () => post({ ready: true }),
  e => {
    post({ dead: String(e?.message || e) });
    throw e;
  },
);

const jobs: Record<string, (a: any) => any> = {
  /** Meshes for these parts. An unchanged part comes from the mesh cache instead of being rebuilt. */
  build: async ({ nodes, have }: { nodes: Node[]; have: Record<string, string> }) => {
    const out: Built[] = [];
    for (const node of nodes) {
      const key = isMesh(node) ? '' : keyOf(node);
      const kept = key ? await cachedMesh(key) : undefined;
      const built = kept ? { ...kept, id: node.id } : one(node);
      if (key && !kept) void storeMesh(key, built);
      out.push(have[node.id] === built.key ? ({ id: node.id, same: true } as any) : built);
    }
    return out;
  },
  /** Whichever of these parts already have a saved mesh, all at once, so a reopened design appears in one go. */
  cached: async ({ nodes }: { nodes: Node[] }) => {
    const out: Built[] = [];
    for (const node of nodes) {
      if (isMesh(node)) continue;
      const kept = await cachedMesh(keyOf(node));
      if (kept) out.push({ ...kept, id: node.id });
    }
    return out;
  },
  thumbs: () =>
    Object.entries(SHAPES)
      .filter(([, d]) => d.shelf !== false)
      .map(([type, d]) =>
        one({
          id: type,
          type,
          name: '',
          params: { ...d.params, ...(type === 'headbase' ? { fine: 6, wall: 7, vents: 'none' } : {}) },
          pos: [0, 0, 0],
          q: [0, 0, 0, 1],
          color: d.color,
          hole: false,
          steps: [],
        }),
      ),
  asset: ({ id, data }) => {
    put(id, data);
  },
  /** Library parts come ready welded, so they go straight in. */
  kit: ({ v, t }) => intake({ v, t }),
  mesh: async ({ data, kind, keep }) => {
    const s = kind === '3mf' ? weld(await read3MF(data)) : kind === 'obj' ? parseOBJ(data) : parseSTL(data),
      n = s.t.length / 3;
    if (n <= 4000 && !keep)
      try {
        const e = readSTL(toSTL(s), replicad.getOC()),
          b = e.boundingBox.bounds;
        return {
          exact: e.translate([-(b[0][0] + b[1][0]) / 2, -(b[0][1] + b[1][1]) / 2, -b[0][2]]).serialize(),
          tris: n,
        };
      } catch {
        /* keep it as a mesh then */
      }
    return intake(s);
  },
  obj: ({ nodes, name }) => toOBJ(skin(nodes), name),
  stl: ({ nodes }) => {
    try {
      return toSTL(skin(nodes));
    } catch (e: any) {
      if (nodes.some(isMesh) || /nothing solid/.test(e?.message)) throw e;
      return fuseAll(nodes).blobSTL({ tolerance: 0.006, angularTolerance: 0.05, binary: true }).arrayBuffer();
    }
  },
  step: ({ nodes }) => {
    const l = worldSolids(nodes);
    if (!l.length) throw new Error('STEP holds exact shapes only. Use STL or OBJ for meshes.');
    return replicad
      .exportSTEP(
        l.map(x => ({ shape: x.shape, color: x.n.color, name: x.n.name })),
        { unit: 'MM', modelUnit: 'MM' } as any,
      )
      .arrayBuffer();
  },
  sheet: ({ nodes }) => sheet(nodes),
  interfere: ({ nodes }) => interference(nodes),
  section: ({ nodes, p, n }) => sectionCaps(nodes, p, n),
  pattern: (a: any) => makePattern(a),
  dxf: ({ layers }) => dxf(layers),
  outline: ({ node, face }) => dxf([{ name: 'CUT', color: 1, prims: faceOutline(node, face) }]),
  read: async ({ data, kind }) => {
    let s: any;
    try {
      s = await replicad.importSTEP(new Blob([data]));
    } catch (e: any) {
      if (e?.constructor === Error && e.message.length > 8) throw e;
      throw new Error("That file couldn't be read. It may be damaged or not a solid.");
    }
    const b = s.boundingBox.bounds,
      c = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, b[0][2]];
    return s.translate([-c[0], -c[1], -c[2]]).serialize();
  },
};
self.onmessage = async ({ data: { id, job, args } }) => {
  try {
    await ready;
    const r = await jobs[job](args),
      tr: Transferable[] = [];
    if (r instanceof ArrayBuffer) tr.push(r);
    if (r?.data instanceof ArrayBuffer) tr.push(r.data);
    if (job === 'build') for (const b of r) if (b.mesh) tr.push(b.pos.buffer, b.nor.buffer, b.idx.buffer);
    post({ id, r }, tr);
  } catch (e: any) {
    if (e instanceof WebAssembly.RuntimeError) {
      post({
        id,
        crash: true,
        err: 'That was too much for the geometry engine, so it restarted. Your design is safe. Try it a simpler way.',
      });
      return;
    }
    post({ id, err: e?.constructor === Error ? e.message : "That didn't work on this shape." });
  }
};
