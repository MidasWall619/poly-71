// Big meshes live here, outside the design itself, so undo, autosave and dragging never copy them around.
// Designs refer to them by name. They're kept in the browser's own database, and packed into .cub files when you save.
import { docStore } from './store';
import { shelfDB } from './platform';
import type { Doc, Node } from '../shared/types';
const have = new Map<string, ArrayBuffer>();
/** Ids of every stored mesh these nodes (and their children) use. */
export const used = (l: Node[], o = new Set<string>()): Set<string> => {
  for (const node of l) {
    if (node.params.asset) o.add(node.params.asset);
    if (node.children) used(node.children, o);
  }
  return o;
};
async function name(b: ArrayBuffer): Promise<string> {
  try {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-1', b));
    return (
      'm' +
      [...h]
        .slice(0, 10)
        .map(x => x.toString(16).padStart(2, '0'))
        .join('')
    );
  } catch {
    let h = 2166136261;
    const u = new Uint32Array(b, 0, b.byteLength >> 2);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    return 'm' + (h >>> 0).toString(16) + b.byteLength.toString(16);
  }
}
/** Stores a mesh and returns its id, which is a hash of its bytes, so the same mesh is kept once. */
export async function keep(b: ArrayBuffer): Promise<string> {
  const id = await name(b);
  have.set(id, b);
  await docStore.call('asset', { id, data: b });
  void shelfDB.put(id, b);
  return id;
}
/** Make sure the geometry engine holds every mesh a design mentions. */
export async function fetchFor(doc: Doc): Promise<string[]> {
  const lost: string[] = [];
  for (const id of used(doc.nodes)) {
    let b = have.get(id);
    if (!b) {
      b = (await shelfDB.get(id)) ?? undefined;
      if (b) have.set(id, b);
    }
    if (b) await docStore.call('asset', { id, data: b });
    else lost.push(id);
  }
  return lost;
}
docStore.revive = async () => {
  for (const [id, data] of have) await docStore.call('asset', { id, data });
};
const squash = async (b: ArrayBuffer, how: 'gzip' | 'gunzip') =>
  new Response(
    new Blob([b])
      .stream()
      .pipeThrough(how === 'gzip' ? new CompressionStream('gzip') : new DecompressionStream('gzip')) as any,
  ).arrayBuffer();
const to64 = (b: ArrayBuffer) => {
    const u = new Uint8Array(b);
    let s = '';
    const o: string[] = [];
    for (let i = 0; i < u.length; i += 24573) {
      s = String.fromCharCode(...u.subarray(i, i + 24573));
      o.push(btoa(s));
    }
    return o.join('');
  },
  from64 = (s: string) => {
    const r = atob(s),
      u = new Uint8Array(r.length);
    for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i);
    return u.buffer as ArrayBuffer;
  };
/** A .cub file that stands on its own: the design plus its meshes, squeezed. */
export async function pack(doc: Doc): Promise<string> {
  const ids = [...used(doc.nodes)].filter(i => have.has(i));
  if (!ids.length) return JSON.stringify(doc);
  const meshes: Record<string, string> = {};
  for (const i of ids) meshes[i] = to64(await squash(have.get(i)!, 'gzip'));
  return JSON.stringify({ ...doc, meshes });
}
/** A saved design file back into a document, storing the meshes that travel inside it. */
export async function unpack(d: any): Promise<Doc> {
  const { meshes, ...doc } = d;
  for (const i in meshes || {}) {
    const b = await squash(from64(meshes[i]), 'gunzip');
    have.set(i, b);
    void shelfDB.put(i, b);
  }
  await fetchFor(doc);
  return doc;
}
/** Throw out meshes nothing mentions any more. */
export async function sweep(docs: Doc[], also: string[] = []) {
  const u = new Set<string>(also);
  for (const doc of docs) used(doc.nodes, u);
  for (const k of await shelfDB.keys()) if (!u.has(k) && !have.has(k)) void shelfDB.del(k);
}
