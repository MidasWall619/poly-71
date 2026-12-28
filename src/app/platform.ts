// The only file that knows whether this is the desktop app, a plain browser, or a hosted page.
import { Capacitor } from '@capacitor/core';
import type { Doc, V3 } from '../shared/types';
import { APP } from '../shared/name';
const desk = (window as any).cubDesktop as
  | undefined
  | {
      save(name: string, data: ArrayBuffer, path?: string): Promise<string | null>;
      open(): Promise<{ name: string; path: string; data: ArrayBuffer } | null>;
      onMenu(f: (cmd: string) => void): void;
      onOpen(f: (x: { name: string; path: string; data: ArrayBuffer }) => void): void;
      title(s: string, dirty: boolean): void;
      ready(): void;
      find(url: string): void;
      onFound(f: (x: Found) => void): void;
    };
/** A file the desktop app's browsing window downloaded, or progress and errors while it does. */
export interface Found {
  name: string;
  data?: ArrayBuffer;
  url?: string;
  title?: string;
  busy?: boolean;
  error?: string;
}
/** Open a maker's page. The desktop app uses its own window, so anything downloaded there lands in the library. */
export const visit = (url: string) => {
    if (desk?.find) desk.find(url);
    else window.open(url, '_blank', 'noopener');
  },
  onFound = (f: (x: Found) => void) => desk?.onFound?.(f);
/** True in the desktop app (Electron); isPhone is true in the phone and tablet apps (Capacitor: iOS and Android). */
export const isDesktop = !!desk,
  isPhone = Capacitor.isNativePlatform();
/** A tiny tap you can feel, in the phone apps only. */
export const buzz = (big = false) => {
  if (isPhone)
    void import('@capacitor/haptics')
      .then(h => h.Haptics.impact({ style: big ? h.ImpactStyle.Medium : h.ImpactStyle.Light }))
      .catch(() => {});
};
let downloadApi: any;
/** True when running as a hosted page that offers a downloads capability instead of normal file saving. */
export const hosted = !!(window as any).claude?.use;
if (hosted)
  (window as any).claude.use('downloads').then(
    (d: any) => (downloadApi = d),
    () => {},
  );

/** Returns where it went, or null if the person backed out. */
export async function saveFile(name: string, data: string | ArrayBuffer, path?: string): Promise<string | null> {
  const buf = typeof data === 'string' ? (new TextEncoder().encode(data).buffer as ArrayBuffer) : data;
  if (desk) return desk.save(name, buf, path);
  if (isPhone) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share'),
      ]),
      b64 = await new Promise<string>((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1]);
        r.onerror = () => no(new Error('That file could not be prepared.'));
        r.readAsDataURL(new Blob([buf]));
      });
    const f = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache });
    try {
      await Share.share({ files: [f.uri], dialogTitle: name });
      return name;
    } catch (e: any) {
      if (/cancel/i.test(String(e?.message))) return null;
      throw e;
    }
  } // the share sheet offers Files, AirDrop, Messages and the rest
  if (hosted) {
    if (!downloadApi) throw new Error("Saving files isn't available in this view. Use the desktop app.");
    const odd = /\.(dxf|obj)$/i.test(name);
    try {
      await downloadApi.save({ filename: odd ? name + '.txt' : name, data: new Blob([buf]) });
      return odd ? name + '.txt (take the .txt off the end to use it)' : name;
    } catch (e: any) {
      if (/declin|denied|cancel|abort/i.test(String(e?.code) + e?.message)) return null;
      throw new Error(`This page can't save that kind of file (${e?.message || 'refused'}). The desktop app can.`);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 9000);
  return name;
}
// iOS greys out file types it has never heard of, so there the picker shows everything
export async function openFile(): Promise<{ name: string; path?: string; data: ArrayBuffer } | null> {
  if (desk) return desk.open();
  return new Promise(r => {
    const input = document.createElement('input');
    input.type = 'file';
    if (
      !isPhone &&
      !/iP(hone|ad|od)/.test(navigator.userAgent) &&
      !(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    )
      input.accept = '.furform,.kitty,.cub,.json,.step,.stp,.stl,.obj,.3mf,.zip';
    input.onchange = async () => {
      const f = input.files?.[0];
      r(f ? { name: f.name, data: await f.arrayBuffer() } : null);
    };
    input.oncancel = () => r(null);
    input.click();
  });
}
/** One file of the given types (for example '.pdf,.svg'), through the system's file picker. */
export const openAny = (accept: string): Promise<{ name: string; data: ArrayBuffer } | null> =>
  new Promise(r => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      r(f ? { name: f.name, data: await f.arrayBuffer() } : null);
    };
    input.oncancel = () => r(null);
    input.click();
  });
/** Several files at once, for the library. */
export const openFiles = (): Promise<{ name: string; data: ArrayBuffer }[]> =>
  new Promise(r => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (!isPhone && !/iP(hone|ad|od)/.test(navigator.userAgent)) input.accept = '.stl,.obj,.3mf,.zip,.step,.stp';
    input.onchange = async () =>
      r(await Promise.all([...(input.files || [])].map(async f => ({ name: f.name, data: await f.arrayBuffer() }))));
    input.oncancel = () => r([]);
    input.click();
  });
/** Tells the desktop app the page is ready, so it can open a file it was started with. */
export const deskReady = () => desk?.ready();
/** Runs f with the command name when a desktop menu item is chosen. */
export const onMenu = (f: (c: string) => void) => desk?.onMenu(f);
/** Runs f with a file the desktop app was asked to open (double-click, drag onto the icon). */
export const onOpen = (f: (x: any) => void) => desk?.onOpen(f);
/** Sets the window title, marking unsaved changes (and the document-edited dot on a Mac). */
export const title = (s: string, dirty: boolean) => {
  document.title = s + (dirty ? ' (unsaved)' : '') + ' - ' + APP;
  desk?.title(s, dirty);
};

// ---------- autosave: the current design plus a trail of earlier versions ----------
let database: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (database ??= new Promise(r => {
    try {
      const q = indexedDB.open('cub', 5);
      q.onupgradeneeded = () => {
        const n = q.result.objectStoreNames;
        if (!n.contains('now')) q.result.createObjectStore('now');
        if (!n.contains('versions')) q.result.createObjectStore('versions', { keyPath: 'at' });
        if (!n.contains('meshes')) q.result.createObjectStore('meshes');
        if (!n.contains('finds')) q.result.createObjectStore('finds', { keyPath: 'id' });
        if (!n.contains('docs')) q.result.createObjectStore('docs', { keyPath: 'id' });
        if (!n.contains('books')) q.result.createObjectStore('books');
        if (!n.contains('booktext')) q.result.createObjectStore('booktext');
      };
      q.onblocked = () => r(null);
      q.onsuccess = () => r(q.result);
      q.onerror = () => r(null);
    } catch {
      r(null);
    }
  }));
const ask = async <R>(
  store: string,
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<R>,
): Promise<R | null> => {
  const d = await open();
  if (!d) return null;
  return new Promise(r => {
    try {
      const q = f(d.transaction(store, mode).objectStore(store));
      q.onsuccess = () => r(q.result);
      q.onerror = () => r(null);
    } catch {
      r(null);
    }
  });
};
/** Big imported meshes, by asset id, kept outside the document (see assets.ts). */
export const shelfDB = {
  put: (k: string, b: ArrayBuffer) => ask('meshes', 'readwrite', store => store.put(b, k)),
  get: (k: string) => ask<ArrayBuffer>('meshes', 'readonly', store => store.get(k)),
  del: (k: string) => ask('meshes', 'readwrite', store => store.delete(k)),
  keys: async () => ((await ask('meshes', 'readonly', store => store.getAllKeys())) || []) as string[],
};
/** Files the person brought into their own library. */
export interface Find {
  id: string;
  at: number;
  name: string;
  by?: string;
  url?: string;
  pic?: string;
  parts: { n: string; asset: string; t: number; s: V3; ok: boolean }[];
}
/** The person's own library entries (see library.ts). */
export const findsDB = {
  all: async () =>
    ((await ask<Find[]>('finds', 'readonly', store => store.getAll())) || []).sort((find, b) => b.at - find.at),
  put: (find: Find) => ask('finds', 'readwrite', store => store.put(find)),
  del: (id: string) => ask('finds', 'readwrite', store => store.delete(id)),
};
/** The user's own documents: PDFs and scans, kept on this device. */
export interface MyDoc {
  id: string;
  at: number;
  name: string;
  title?: string;
  url?: string;
  type: string;
  tags: string[];
  data: ArrayBuffer;
}
/** Documents the person added in the Tube Lab, kept on this device. */
export const docsDB = {
  all: async () =>
    ((await ask<MyDoc[]>('docs', 'readonly', store => store.getAll())) || []).sort((doc, b) => b.at - doc.at),
  put: (doc: MyDoc) => ask('docs', 'readwrite', store => store.put(doc)),
  del: (id: string) => ask('docs', 'readwrite', store => store.delete(id)),
};
/** Tube manuals and data books: each PDF as the person's own file, and the recognised text of every page. Kept on this device only. */
export const bookDB = {
  put: (store: 'books' | 'booktext', k: string, v: any) => ask(store, 'readwrite', store => store.put(v, k)),
  get: <R>(store: 'books' | 'booktext', k: string) => ask<R>(store, 'readonly', store => store.get(k)),
  del: (store: 'books' | 'booktext', k: string) => ask(store, 'readwrite', store => store.delete(k)),
  keys: async (store: 'books' | 'booktext') =>
    ((await ask(store, 'readonly', store => store.getAllKeys())) || []) as string[],
};
/** One saved earlier version of the design, for the version list. */
export interface Version {
  at: number;
  name: string;
  parts: number;
  doc: Doc;
}
let last = 0;
const GAP = 120000,
  KEEP = 40;
/** Saves the open design, and adds it to the version trail at most every two minutes. */
export async function autosave(doc: Doc) {
  await ask('now', 'readwrite', store => store.put(doc, 'doc'));
  if (Date.now() - last > GAP && doc.nodes.length) {
    last = Date.now();
    await keep(doc);
  }
}
/** Adds this design to the version trail now, keeping the newest 40. */
export async function keep(doc: Doc) {
  await ask('versions', 'readwrite', store =>
    store.put({ at: Date.now(), name: doc.name, parts: doc.nodes.length, doc }),
  );
  const k = await ask('versions', 'readonly', store => store.getAllKeys());
  if (k && k.length > KEEP)
    for (const x of k.slice(0, k.length - KEEP)) await ask('versions', 'readwrite', store => store.delete(x));
}
/** Ask the browser not to tidy our saved work away. */
export const persist = async () => {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* not offered here */
  }
};
/** The design that was open last time, or null. */
export const restore = () => ask<Doc>('now', 'readonly', store => store.get('doc'));
/** The saved earlier versions, newest first. */
export const versions = async (): Promise<Version[]> =>
  ((await ask<Version[]>('versions', 'readonly', store => store.getAll())) || []).reverse();
