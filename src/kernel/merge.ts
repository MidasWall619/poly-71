// Merging for 3D printing. Overlapping pieces become one watertight skin, using Manifold on fine meshes:
// far quicker and sturdier than exact solid maths when a figure is a dozen soft blobs.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';

let lib: any = null;
/** Loads the Manifold engine for merging (once). */
export async function ready(wasmBinary?: ArrayBuffer) {
  if (lib) return lib;
  lib = await (Module as any)(
    wasmBinary ? { wasmBinary } : { locateFile: () => new URL(wasmUrl, self.location.href).href },
  );
  lib.setup();
  return lib;
}
function weld(m: { vertices: number[]; triangles: number[] }) {
  const ids = new Map<string, number>(),
    v: number[] = [],
    map = new Uint32Array(m.vertices.length / 3),
    t: number[] = [];
  for (let i = 0; i < map.length; i++) {
    const a = m.vertices[i * 3],
      b = m.vertices[i * 3 + 1],
      c = m.vertices[i * 3 + 2],
      k = `${Math.round(a * 2e4)},${Math.round(b * 2e4)},${Math.round(c * 2e4)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = v.length / 3;
      ids.set(k, id);
      v.push(a, b, c);
    }
    map[i] = id;
  }
  for (let i = 0; i < m.triangles.length; i += 3) {
    const a = map[m.triangles[i]],
      b = map[m.triangles[i + 1]],
      c = map[m.triangles[i + 2]];
    if (a !== b && b !== c && a !== c) t.push(a, b, c);
  }
  return { v, t };
}
/** Binary STL of everything merged, or null when a piece isn't a clean closed mesh. */
export async function mergedSTL(shapes: any[], wasm?: ArrayBuffer): Promise<ArrayBuffer | null> {
  const M = await ready(wasm),
    parts: any[] = [];
  let all: any = null;
  try {
    for (const s of shapes)
      for (const p of s.solids) {
        const w = weld(p.mesh({ tolerance: 0.008, angularTolerance: 0.07 })),
          mesh = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(w.v), triVerts: new Uint32Array(w.t) });
        const o = new M.Manifold(mesh);
        if (o.status() !== 'NoError' || !(o.volume() > 0)) return null;
        parts.push(o);
      }
    if (!parts.length) return null;
    all = M.Manifold.union(parts);
    if (all.status() !== 'NoError') return null;
    const m = all.getMesh(),
      n = m.numTri,
      P = m.vertProperties,
      np = m.numProp,
      b = new ArrayBuffer(84 + n * 50),
      d = new DataView(b);
    d.setUint32(80, n, true);
    for (let i = 0; i < n; i++) {
      const q = [0, 1, 2].map(k => {
          const j = m.triVerts[i * 3 + k] * np;
          return [P[j], P[j + 1], P[j + 2]];
        }),
        u = q[1].map((x, k) => x - q[0][k]),
        v = q[2].map((x, k) => x - q[0][k]),
        N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        L = Math.hypot(...(N as [number, number, number])) || 1,
        o = 84 + i * 50;
      for (let k = 0; k < 3; k++) {
        d.setFloat32(o + k * 4, N[k] / L, true);
        for (let j = 0; j < 3; j++) d.setFloat32(o + 12 + j * 12 + k * 4, q[j][k], true);
      }
    }
    return b;
  } catch {
    return null;
  } finally {
    parts.forEach(p => p.delete());
    all?.delete();
  }
}
