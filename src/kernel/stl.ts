// STL files are loose triangles. Sew them into real solids so imported parts can be cut, rounded and measured.
import * as replicad from 'replicad';

function triangles(buf: ArrayBuffer): Float64Array {
  const d = new DataView(buf);
  if (buf.byteLength >= 84 && buf.byteLength === 84 + d.getUint32(80, true) * 50) {
    const n = d.getUint32(80, true),
      o = new Float64Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) o[i * 9 + k] = d.getFloat32(84 + i * 50 + 12 + k * 4, true);
    return o;
  }
  const m = new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g),
    o: number[] = [];
  for (const match of m) o.push(+match[1], +match[2], +match[3]);
  if (!o.length || o.length % 9) throw new Error('That STL file is damaged or empty.');
  return Float64Array.from(o);
}
/** Sews an STL's loose triangles into an exact OpenCascade solid. */
export function readSTL(buf: ArrayBuffer, oc: any): any {
  const t = triangles(buf),
    n = t.length / 9;
  if (n > 60000)
    throw new Error(`This STL has ${n.toLocaleString()} triangles. This handles up to 60,000, so simplify it first.`);
  const ids = new Map<string, number>(),
    up: number[] = [],
    find = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    v = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const k = `${t[i * 3].toFixed(4)},${t[i * 3 + 1].toFixed(4)},${t[i * 3 + 2].toFixed(4)}`;
    let id = ids.get(k);
    if (id === undefined) {
      ids.set(k, (id = up.length));
      up.push(id);
    }
    v[i] = id;
  }
  for (let i = 0; i < n; i++) {
    up[find(v[i * 3 + 1])] = find(v[i * 3]);
    up[find(v[i * 3 + 2])] = find(v[i * 3]);
  }
  const bodies = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (v[i * 3] === v[i * 3 + 1] || v[i * 3] === v[i * 3 + 2] || v[i * 3 + 1] === v[i * 3 + 2]) continue;
    const r = find(v[i * 3]);
    bodies.has(r) ? bodies.get(r)!.push(i) : bodies.set(r, [i]);
  }
  const out: any[] = [];
  for (const tri of bodies.values()) {
    if (tri.length < 4) continue;
    const b = new ArrayBuffer(84 + tri.length * 50),
      d = new DataView(b);
    d.setUint32(80, tri.length, true);
    tri.forEach((i, j) => {
      for (let k = 0; k < 9; k++) d.setFloat32(84 + j * 50 + 12 + k * 4, t[i * 9 + k], true);
    });
    oc.FS.writeFile('/in.stl', new Uint8Array(b));
    const raw = new oc.TopoDS_Shape(),
      rd = new oc.StlAPI_Reader(),
      ok = rd.Read(raw, 'in.stl');
    oc.FS.unlink('/in.stl');
    if (!ok) throw new Error('read');
    // the reader already shares edges between neighbouring triangles, so no slow sewing is needed
    const bl = new oc.TopoDS_Builder(),
      shell = new oc.TopoDS_Shell();
    bl.MakeShell(shell);
    const ex = new oc.TopExp_Explorer(raw, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; ex.More(); ex.Next()) bl.Add(shell, ex.Current());
    let s = replicad.makeSolid([replicad.cast(shell) as any]) as any;
    if (replicad.measureVolume(s) < 0) s = replicad.cast(s.wrapped.Reversed());
    try {
      const q = s.simplify();
      if (Math.abs(replicad.measureVolume(q) - replicad.measureVolume(s)) < Math.abs(replicad.measureVolume(s)) * 1e-3)
        s = q;
    } catch {
      /* keep the triangles */
    }
    if (replicad.measureVolume(s) > 1e-9) out.push(s);
  }
  if (!out.length) throw new Error("This STL isn't a closed shape, so it can't become a solid.");
  return out.length > 1 ? replicad.makeCompound(out) : out[0];
}
