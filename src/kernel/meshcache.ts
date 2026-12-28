// Remembers finished part meshes between launches, in the browser's own database, so a design that hasn't changed
// opens without rebuilding. Building the mascot alone takes about 14 seconds on an ordinary laptop; from here it's
// a fraction of a second.
//
// Entries are keyed by the part's geometry (the same key the in-memory cache uses) plus KERNEL_BUILD, a hash of the
// geometry code made at build time. Any change to how parts are built gives a new hash, so stale meshes are never
// shown. The exact solid is not stored: when an export or a boolean needs it, the kernel builds it then.
import type { Built } from '../shared/types';

declare const KERNEL_BUILD: string;
const DB = 'kittykad-meshes';
const STORE = 'built';
/** Most entries kept. Oldest-used go first. A typical part is 50 to 500 KB. */
const MAX_ENTRIES = 300;

let db: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  db ??= new Promise(resolve => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch {
      resolve(null); // no database in this browser: everything still works, just without the head start
    }
  });
  return db;
}

const fullKey = (geometryKey: string) => `${KERNEL_BUILD}|${geometryKey}`;

/** The stored mesh for this geometry, or undefined. Never throws. */
export async function cachedMesh(geometryKey: string): Promise<Built | undefined> {
  const d = await open();
  if (!d) return undefined;
  await seeded(d);
  return new Promise(resolve => {
    try {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(fullKey(geometryKey));
      req.onsuccess = () => resolve(req.result?.built);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

let writes = 0;
/** Stores a freshly built mesh. The database copies it at once, so the caller may hand the buffers on afterwards. */
export async function storeMesh(geometryKey: string, built: Built): Promise<void> {
  if (built.fatal) return; // a failed build is cheap to repeat and may succeed after an update
  const d = await open();
  if (!d) return;
  try {
    d.transaction(STORE, 'readwrite').objectStore(STORE).put({ at: Date.now(), built }, fullKey(geometryKey));
  } catch {
    return; // out of space or private browsing: skip quietly
  }
  if (++writes % 25 === 0) void prune(d);
}

/** Drops entries from older builds of the app, then the least recently stored beyond MAX_ENTRIES. */
async function prune(d: IDBDatabase) {
  const store = d.transaction(STORE, 'readwrite').objectStore(STORE);
  const req = store.openCursor();
  const kept: [number, IDBValidKey][] = [];
  req.onsuccess = () => {
    const c = req.result;
    if (c) {
      if (!String(c.key).startsWith(KERNEL_BUILD + '|')) c.delete();
      else kept.push([c.value.at, c.key]);
      c.continue();
      return;
    }
    kept.sort((a, b) => a[0] - b[0]);
    for (const [, key] of kept.slice(0, Math.max(0, kept.length - MAX_ENTRIES))) store.delete(key);
  };
}

// ---------- the meshes that ship with the app ----------
// public/kernel/starter-meshes.bin holds the finished meshes of the design a new user starts with, made by
// `npm run starter-meshes`. On the first lookup of a build it is copied into the database once, so even the very
// first launch opens without building the mascot. If it was made by a different build of the kernel it is ignored.
//
// File layout: "KKM1", header length (uint32, little-endian), header JSON, padding to 4 bytes, then the arrays.
// Header: { build, entries: [{ key, built (without its arrays), arrays: [[name, 'f' | 'u', byteOffset, length]] }] }
const ARRAYS = ['pos', 'nor', 'idx', 'lines'] as const;

let seeding: Promise<void> | null = null;
function seeded(d: IDBDatabase): Promise<void> {
  seeding ??= (async () => {
    const mark = `${KERNEL_BUILD}|#seeded`;
    if (await get(d, mark)) return;
    try {
      const res = await fetch(
        new URL('kernel/starter-meshes.bin', self.location.href.replace(/\/assets\/[^/]*$/, '/')),
      );
      if (!res.ok) return;
      const pack = decodePack(await res.arrayBuffer());
      if (pack.build !== KERNEL_BUILD) return; // made by another version of the kernel: build as normal
      const store = d.transaction(STORE, 'readwrite').objectStore(STORE);
      for (const e of pack.entries) store.put({ at: 0, built: e.built }, fullKey(e.key));
      store.put({ at: 0, built: true }, mark);
    } catch {
      /* no pack, or unreadable: build as normal */
    }
  })();
  return seeding;
}
const get = (d: IDBDatabase, key: string) =>
  new Promise<any>(resolve => {
    const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(undefined);
  });

/** One part's mesh in a starter-meshes file, by geometry key. */
export interface PackEntry {
  key: string;
  built: Built;
}
/** Reads a starter-meshes file. */
export function decodePack(buf: ArrayBuffer): { build: string; entries: PackEntry[] } {
  const view = new DataView(buf);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'KKM1') throw new Error('not a mesh pack');
  const len = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
  const base = 8 + len + ((4 - ((8 + len) % 4)) % 4);
  const entries = header.entries.map((e: any) => {
    const built = { ...e.built };
    for (const [name, kind, off, n] of e.arrays)
      built[name] = kind === 'u' ? new Uint32Array(buf, base + off, n) : new Float32Array(buf, base + off, n);
    return { key: e.key, built };
  });
  return { build: header.build, entries };
}
/** Writes a starter-meshes file. */
export function encodePack(build: string, entries: PackEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  let off = 0;
  const head = entries.map(({ key, built }) => {
    const rest: any = { ...built },
      arrays: [string, string, number, number][] = [];
    for (const name of ARRAYS) {
      const a = built[name] as Float32Array | Uint32Array;
      delete rest[name];
      arrays.push([name, a instanceof Uint32Array ? 'u' : 'f', off, a.length]);
      chunks.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength).slice());
      off += a.byteLength;
    }
    return { key, built: rest, arrays };
  });
  const json = new TextEncoder().encode(JSON.stringify({ build, entries: head }));
  const pad = (4 - ((8 + json.length) % 4)) % 4;
  const out = new Uint8Array(8 + json.length + pad + off);
  out.set(new TextEncoder().encode('KKM1'), 0);
  new DataView(out.buffer).setUint32(4, json.length, true);
  out.set(json, 8);
  let p = 8 + json.length + pad;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
