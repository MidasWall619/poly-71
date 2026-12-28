// The fursuit library: kits that come with the app, files the person has collected, and free files on makers' own pages.
import { MeshoptDecoder as D } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { docStore, make, uid, tidy } from './store';
import { viewport } from './view';
import { commands } from './commands';
import { actions } from './actions';
import { icon } from './icons';
import { toast as puff } from './tools';
import { unzip, isZip } from '../shared/zip';
import { FINDS, SITES } from './findlist';
import { APP } from '../shared/name';
import * as assetStore from './assets';
import * as platform from './platform';
import type { Node, V3 } from '../shared/types';

interface Part {
  n: string;
  g?: string;
  t: number;
  of: number;
  s: V3;
  ok: number;
  nv: number;
  lo: V3;
  k: number;
  a: [number, number];
  b: [number, number];
}
interface Kit {
  id: string;
  cat: string;
  t: string;
  by: string;
  lic: string;
  licAt: string;
  url: string;
  about: string;
  bytes: number;
  parts: Part[];
  whole?: number[];
  json?: 1;
  pics?: [string, string][];
}
const esc = (s: any) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  at = (f: string) => new URL('library/' + f, document.baseURI).href;
let kits: Promise<Kit[]> | null = null;
const loadKits = () =>
  (kits ??= fetch(at('index.json'))
    .then(r => {
      if (!r.ok) throw 0;
      return r.json();
    })
    .catch(() => {
      kits = null;
      throw new Error("The library couldn't be read. Check your connection and try again.");
    }));
const got = new Map<string, Promise<Uint8Array>>(),
  raw = (kit: Kit) => {
    let p = got.get(kit.id);
    if (!p) {
      got.set(
        kit.id,
        (p = fetch(at(kit.id + (kit.json ? '.json' : '.bin')))
          .then(async r => {
            if (!r.ok) throw 0;
            await D.ready;
            const b = kit.json
              ? Uint8Array.from(atob((await r.json()).gzip), c => c.charCodeAt(0))
              : new Uint8Array(await r.arrayBuffer());
            return new Uint8Array(
              await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
            );
          })
          .catch(() => {
            got.delete(kit.id);
            throw new Error("That kit couldn't be loaded. Check your connection and try again.");
          })),
      );
      if (got.size > 3) got.delete(got.keys().next().value!);
    }
    return p;
  };
/** One part, unpacked to plain corners and triangles, in the maker's own position. */
async function soup(kit: Kit, p: Part) {
  const b = await raw(kit),
    q = new Uint16Array(p.nv * 4),
    t = new Uint32Array(p.t * 3),
    v = new Float32Array(p.nv * 3);
  D.decodeVertexBuffer(new Uint8Array(q.buffer), p.nv, 8, b.subarray(p.a[0], p.a[0] + p.a[1]));
  D.decodeIndexBuffer(new Uint8Array(t.buffer), p.t * 3, 4, b.subarray(p.b[0], p.b[0] + p.b[1]));
  for (let i = 0; i < p.nv; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] = p.lo[c] + q[i * 4 + c] * p.k;
  return { v, t };
}
const PAL = ['#f3a6c0', '#f7d9c4', '#8fd0c8', '#b9a7e8', '#f2c12e', '#6b4a5e'],
  credit = (kit: Kit) => ({ by: kit.by, lic: kit.lic, url: kit.url });
async function toNode(kit: Kit, i: number, color: string): Promise<{ n: Node; mid: V3 }> {
  const p = kit.parts[i],
    s = await soup(kit, p),
    mid: V3 = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let j = 0; j < s.v.length; j++) {
    const c = j % 3;
    if (s.v[j] < mid[c]) mid[c] = s.v[j];
    if (s.v[j] > hi[c]) hi[c] = s.v[j];
  }
  const r = await docStore.call<any>('kit', s),
    asset = await assetStore.keep(r.data);
  return {
    n: make('mesh', { asset }, { name: p.n, color, credit: credit(kit) }),
    mid: [(mid[0] + hi[0]) / 2, (mid[1] + hi[1]) / 2, mid[2]],
  };
}
/** Put parts on the rug: where they belong if they fit together, in a row if they don't. */
export async function addParts(kit: Kit, list: number[], together: boolean) {
  toast(list.length > 1 ? `Bringing in ${list.length} parts of ${kit.t}.` : `Bringing in ${kit.parts[list[0]].n}.`);
  const l: { n: Node; mid: V3 }[] = [];
  for (const [j, i] of list.entries()) l.push(await toNode(kit, i, PAL[j % PAL.length]));
  const size = list.map(i => kit.parts[i].s);
  if (together && l.length > 1) {
    const lo = [0, 1, 2].map(c => Math.min(...l.map((x, j) => x.mid[c] - (c < 2 ? size[j][c] / 2 : 0)))),
      hi = [0, 1].map(c => Math.max(...l.map((x, j) => x.mid[c] + size[j][c] / 2))),
      c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2],
      tie = uid();
    actions.bring(
      o =>
        l.map(x => ({
          ...x.n,
          tie,
          pos: [tidy(x.mid[0] - c[0] + o[0]), tidy(x.mid[1] - c[1] + o[1]), tidy(x.mid[2] - lo[2])] as V3,
        })),
      hi[0] - lo[0] + 10,
      hi[1] - lo[1] + 10,
    );
  } else {
    const wide = size.reduce((a, s) => a + s[0] + 10, -10),
      deep = Math.max(...size.map(s => s[1]));
    let x = -wide / 2;
    actions.bring(
      o =>
        l.map((q, j) => {
          const pos: V3 = [tidy(o[0] + x + size[j][0] / 2), tidy(o[1]), 0];
          x += size[j][0] + 10;
          return { ...q.n, pos };
        }),
      wide + 10,
      deep + 10,
    );
  }
  await docStore.settled();
  toast(
    l.length > 1 && together
      ? `${kit.t} is in, put together. Click a part twice to reach just that one.`
      : l.length > 1
        ? `${l.length} parts are in.`
        : `${kit.parts[list[0]].n} is in. Cut it, resize it or group it like any part.`,
  );
}

// ---------- the person's own finds ----------
const KIND = /\.(stl|obj|3mf|step|stp)$/i,
  ID = async (d: ArrayBuffer, name: string) => {
    const x = name.toLowerCase().split('.').pop()!;
    if (x === 'step' || x === 'stp') {
      const brep = await docStore.call<string>('read', { data: d, kind: 'step' }),
        id = 'lib' + uid(),
        stl = await docStore.call<ArrayBuffer>('stl', { nodes: [make('import', { brep }, { id })] });
      return docStore.call<any>('mesh', { data: stl, kind: 'stl', keep: true });
    }
    return docStore.call<any>('mesh', { data: d, kind: x, keep: true });
  };
/** Adds files (STL, OBJ, 3MF, zips of them) to the person's own library, with where they came from. */
export async function collect(
  files: { name: string; data: ArrayBuffer }[],
  from: { by?: string; url?: string; title?: string } = {},
): Promise<platform.Find | null> {
  const todo: { name: string; data: () => Promise<ArrayBuffer> }[] = [],
    bad: string[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || (isZip(f.data) && !/\.3mf$/i.test(f.name)))
      try {
        for (const e of unzip(f.data))
          if (KIND.test(e.name)) todo.push({ name: e.name.split('/').pop()!, data: e.data });
      } catch (e: any) {
        bad.push(`${f.name}: ${e.message}`);
      }
    else if (KIND.test(f.name)) todo.push({ name: f.name, data: async () => f.data });
    else bad.push(`${f.name} isn't a 3D file.`);
  }
  if (!todo.length) {
    toast(bad[0] || 'There are no 3D files in there.', 'bad');
    return null;
  }
  if (todo.length > 400) {
    toast(`That has ${todo.length} files in it. Bring in fewer at a time.`, 'bad');
    return null;
  }
  const parts: platform.Find['parts'] = [];
  let pic = '',
    most = 0;
  for (const [i, f] of todo.entries()) {
    toast(`Reading ${f.name}${todo.length > 1 ? `, ${i + 1} of ${todo.length}` : ''}.`);
    try {
      const r = await ID(await f.data(), f.name),
        asset = await assetStore.keep(r.data);
      parts.push({
        n:
          f.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_+]+/g, ' ')
            .trim()
            .slice(0, 60) || 'Part',
        asset,
        t: r.tris,
        s: r.size,
        ok: r.closed,
      });
      const big = Math.max(...r.size);
      if ((big > most && todo.length < 60) || !pic) {
        most = big;
        const b = (
          await docStore.call<any[]>('build', { nodes: [make('mesh', { asset }, { id: 'pic' })], have: {} })
        )[0];
        if (!b.fatal) pic = viewport.thumbs([b], () => '#f3a6c0').pic || pic;
      }
    } catch (e: any) {
      bad.push(`${f.name}: ${e.message}`);
    }
  }
  if (!parts.length) {
    toast(bad[0] || "Those files couldn't be read.", 'bad');
    return null;
  }
  const one = files[0].name
      .replace(/\.[^.]+$/, '')
      .replace(/[_+]+/g, ' ')
      .trim(),
    find: platform.Find = {
      id: uid(),
      at: Date.now(),
      name: (from.title || (files.length === 1 ? one : `${parts.length} files`)).slice(0, 80),
      by: from.by,
      url: from.url,
      pic,
      parts,
    };
  await platform.findsDB.put(find);
  toast(
    `${find.name} is in your library${bad.length ? `. ${bad.length} file${bad.length > 1 ? 's' : ''} couldn't be read: ${bad[0]}` : '.'}`,
    bad.length ? 'bad' : undefined,
  );
  return find;
}
async function addFind(find: platform.Find, list: number[]) {
  const ns = list.map(i =>
    make(
      'mesh',
      { asset: find.parts[i].asset },
      {
        name: find.parts[i].n,
        color: PAL[i % PAL.length],
        ...(find.by || find.url
          ? { credit: { by: find.by || new URL(find.url!).hostname.replace(/^www\./, ''), url: find.url } }
          : {}),
      },
    ),
  );
  const lost = await assetStore.fetchFor({ ...docStore.doc, nodes: ns });
  if (lost.length) return toast('That file went missing from this browser. Add it again.', 'bad');
  const wide = list.reduce((a, i) => a + find.parts[i].s[0] + 10, -10),
    deep = Math.max(...list.map(i => find.parts[i].s[1]));
  let x = -wide / 2;
  actions.bring(
    o =>
      ns.map((node, j) => {
        const s = find.parts[list[j]].s,
          pos: V3 = [tidy(o[0] + x + s[0] / 2), tidy(o[1]), 0];
        x += s[0] + 10;
        return { ...node, pos };
      }),
    wide + 10,
    deep + 10,
  );
  await docStore.settled();
  toast(list.length > 1 ? `${list.length} parts are in.` : `${find.parts[list[0]].n} is in.`);
}

// ---------- the window ----------
/** The window covers the mascot, so while it's open she talks in its footer too. */
function toast(m: string, kind?: 'bad') {
  puff(m, kind);
  const f = open?.d.querySelector('footer');
  if (f) {
    f.textContent = m;
    f.className = kind || '';
  }
}
let open: { d: HTMLDialogElement; show: (v?: string) => void } | null = null;
const hands = matchMedia('(hover:hover)').matches; // a mouse, so there's something to drop with
const dims = (s: V3) => s.map(v => (v >= 10 ? Math.round(v) : +v.toFixed(1))).join(' × ') + ' mm',
  host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };
/** Opens the fursuit library, at view if given. */
export async function library(view = '') {
  if (open) {
    open.show(view);
    return;
  }
  if (docStore.op) docStore.endOp(true);
  let ks: Kit[] = [],
    fs: platform.Find[] = [],
    q = '',
    v = view,
    seq = 0;
  const dialog = document.createElement('dialog');
  dialog.className = 'lib';
  dialog.innerHTML = `<header><button class="ib" data-back aria-label="Back to the library" hidden>${icon('undo')}</button><h2>Fursuit library</h2><input type="search" aria-label="Search the library" placeholder="Search heads, eyes, claws" spellcheck="false"><button class="tb hot" data-add>${icon('file')}<span>Add my files</span></button><button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="body" tabindex="-1"></div><footer role="status"></footer>`;
  document.body.append(dialog);
  const body = dialog.querySelector<HTMLElement>('.body')!,
    back = dialog.querySelector<HTMLElement>('[data-back]')!,
    box = dialog.querySelector('input')!,
    h = dialog.querySelector('h2')!,
    hit = (...t: (string | undefined)[]) => {
      const s = t.join(' ').toLowerCase();
      return q
        .toLowerCase()
        .split(/\s+/)
        .every(w => s.includes(w));
    };
  const card = (id: string, pic: string, t: string, by: string, tag: string) =>
    `<button class="card" data-go="${id}"><i${pic ? ` style="background-image:url('${pic}')"` : ''}></i><b>${esc(t)}</b><span>${esc(by)}</span><small>${esc(tag)}</small></button>`;
  const home = () => {
    const k = ks.filter(kit => hit(kit.t, kit.by, kit.cat, kit.about, ...kit.parts.map(p => p.n))),
      m = fs.filter(find => hit(find.name, find.by, ...find.parts.map(p => p.n))),
      cats = [...new Set(k.map(kit => kit.cat))],
      links = FINDS.map(([c, l]) => [c, l.filter(x => hit(c, x[0], x[1], x[3]))] as const).filter(x => x[1].length),
      s = encodeURIComponent((/fursuit|protogen|furry|kigurumi/i.test(q) ? '' : 'fursuit ') + q);
    return (
      (m.length || !q
        ? `<h3>My files</h3>${m.length ? `<div class="grid">${m.map(find => card('find:' + find.id, find.pic || '', find.name, find.by || (find.url ? host(find.url) : `${find.parts.length} part${find.parts.length > 1 ? 's' : ''}`), find.parts.length > 1 ? `${find.parts.length} parts` : dims(find.parts[0].s))).join('')}</div>` : `<button class="drop" data-add>${hands ? 'Drop' : 'Tap to add'} STL, OBJ, 3MF, STEP or zip files${hands ? ' here' : ''} to keep them. ${APP} remembers them for every design.</button>`}`
        : '') +
      cats
        .map(
          c =>
            `<h3>${esc(c)}</h3><div class="grid">${k
              .filter(kit => kit.cat === c)
              .map(kit =>
                card(
                  'kit:' + kit.id,
                  at((kit.pics ? kit.pics[0][0] : kit.id) + '.webp'),
                  kit.t,
                  kit.by,
                  kit.parts.length > 1
                    ? `${kit.parts.length} parts`
                    : kit.pics
                      ? `${kit.pics.length} pictures`
                      : dims(kit.parts[0].s),
                ),
              )
              .join('')}</div>`,
        )
        .join('') +
      `<h3>More free files, on their makers' pages</h3><p class="note">${platform.isDesktop ? 'These open in a window of their own. Press download there and the file lands in My files by itself.' : `These open in a new tab. Download what you like, then ${hands ? 'drop it here' : 'add it with the green button'}.`} Check each maker\'s terms before you sell anything made from it.</p><div class="sites"><span>Search for "${esc(decodeURIComponent(s).trim())}" on</span>${SITES.map(([n, f]) => `<a class="tb wide" href="${esc(f(s.trim()))}" target="_blank" rel="noopener" data-url>${n}</a>`).join('')}</div>` +
      links
        .map(
          ([c, l]) =>
            `<h4>${esc(c)}</h4><div class="links">${l.map(x => `<a href="${esc(x[2])}" target="_blank" rel="noopener" data-url><b>${esc(x[0])}</b><span>${esc(x[1])}, ${host(x[2])}${x[3] ? `. ${esc(x[3])}` : ''}</span></a>`).join('')}</div>`,
        )
        .join('')
    );
  };
  const kitView = (kit: Kit) => {
    const gs = [...new Set(kit.parts.map(p => p.g || ''))],
      thin = kit.parts.some(p => p.of > p.t * 1.02),
      ln = /^https/.test(kit.licAt) ? kit.licAt : at('licences/' + kit.licAt);
    return (
      `<div class="kit"><div class="pic" style="background-image:url('${at((kit.pics ? kit.pics[0][0] : kit.id) + '.webp')}')"></div><div><p class="about">${esc(kit.about)}</p><p>Made by <b>${esc(kit.by)}</b>. Licence: <a href="${esc(ln)}" target="_blank" rel="noopener">${esc(kit.lic)}</a>. <a href="${esc(kit.url)}" target="_blank" rel="noopener">Project page</a></p>${thin ? `<p class="note">Very dense meshes were slimmed down for this library. The surface moved by less than a tenth of a millimetre. The originals are on the project page.</p>` : ''}${kit.parts.length ? `<div class="go">${kit.whole ? `<button class="tb hot" data-whole>${icon('group')}Add it put together</button>` : ''}${kit.parts.length > 1 && kit.parts.length <= 20 ? `<button class="tb ${kit.whole ? 'wide' : 'hot'}" data-all>Add every part</button>` : ''}</div>` : ''}</div></div>` +
      (kit.pics
        ? `<div class="sheets">${kit.pics.map(([f, t]) => `<figure><img src="${at(f + '.webp')}" alt="${esc(t)}" loading="lazy"><figcaption>${esc(t)}</figcaption></figure>`).join('')}</div>`
        : '') +
      gs
        .map(
          g =>
            `${g ? `<h4>${esc(g.replace(/([a-z])([A-Z])/g, (_, a, b) => a + ' ' + b.toLowerCase()))}</h4>` : ''}<div class="parts">${kit.parts.map((p, i) => ((p.g || '') !== g ? '' : `<button data-p="${i}" title="Add ${esc(p.n)}"><i style="background-image:url('${at(kit.id + '-parts.webp')}');background-position:${((i % 8) / 7) * 100}% ${(n => (n > 1 ? (Math.floor(i / 8) / (n - 1)) * 100 : 0))(Math.ceil(kit.parts.length / 8))}%;background-size:800% auto"></i><b>${esc(p.n)}</b><span>${dims(p.s)}${p.ok ? '' : '. View only'}</span></button>`)).join('')}</div>`,
        )
        .join('')
    );
  };
  const findView = (find: platform.Find) =>
    `<div class="kit"><div class="pic small" style="background-image:url('${find.pic || ''}')"></div><div><label class="f w"><span>Name</span><input type="text" data-k="name" value="${esc(find.name)}" maxlength="80"></label><label class="f w"><span>Made by</span><input type="text" data-k="by" value="${esc(find.by || '')}" maxlength="60"></label>${find.url ? `<p><a href="${esc(find.url)}" target="_blank" rel="noopener">Where it came from</a></p>` : ''}<div class="go">${find.parts.length <= 20 ? `<button class="tb hot" data-all>${find.parts.length > 1 ? 'Add every part' : 'Add to the design'}</button>` : ''}<button class="tb wide" data-bin>${icon('trash')}Remove from my files</button></div></div></div>${find.parts.length > 1 ? `<div class="parts plain">${find.parts.map((p, i) => `<button data-p="${i}"><b>${esc(p.n)}</b><span>${dims(p.s)}${p.ok ? '' : '. Has gaps, so view only'}</span></button>`).join('')}</div>` : ''}`;
  const kit = () => (v.startsWith('kit:') ? ks.find(kit => kit.id === v.slice(4)) : undefined),
    find = () => (v.startsWith('find:') ? fs.find(find => find.id === v.slice(5)) : undefined);
  const show = async (to?: string) => {
    const me = ++seq;
    if (to !== undefined) v = to;
    try {
      if (!ks.length) ks = await loadKits();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    fs = await platform.findsDB.all();
    if (me !== seq || !dialog.isConnected) return;
    const k = kit(),
      f = find(),
      top = !k && !f;
    back.hidden = top;
    box.hidden = !top;
    h.textContent = k?.t || f?.name || 'Fursuit library';
    body.innerHTML = k ? kitView(k) : f ? findView(f) : home();
    body.scrollTop = 0;
    if (!top || !hands) body.focus();
  };
  const close = () => dialog.close(),
    go = (f: () => Promise<any>) => {
      close();
      void f().catch((e: any) => toast(e?.message || 'That did not work.', 'bad'));
    };
  dialog.onclose = () => {
    dialog.remove();
    open = null;
  };
  dialog.onkeydown = e => e.stopPropagation();
  let wait = 0;
  box.oninput = () => {
    clearTimeout(wait);
    wait = window.setTimeout(() => {
      q = box.value.trim();
      void show();
    }, 120);
  };
  const add = async () => {
    const l = await platform.openFiles();
    if (l.length) {
      const find = await collect(l);
      if (find) void show('');
    }
  };
  dialog.onclick = e => {
    const t = e.target as HTMLElement,
      on = (s: string) => t.closest<HTMLElement>(s);
    if (t === dialog || on('[data-x]')) return close();
    if (on('[data-back]')) return void show('');
    if (on('[data-add]')) return void add();
    const g = on('[data-go]'),
      u = on('[data-url]'),
      p = on('[data-p]'),
      k = kit(),
      f = find();
    if (g) return void show(g.dataset.go!);
    if (u) {
      if (platform.isDesktop) {
        e.preventDefault();
        platform.visit((u as HTMLAnchorElement).href);
      }
      return;
    }
    if (k && on('[data-whole]')) return go(() => addParts(k, k.whole!, true));
    if (k && on('[data-all]'))
      return go(() =>
        addParts(
          k,
          k.parts.map((_, i) => i),
          false,
        ),
      );
    if (k && p) return go(() => addParts(k, [+p.dataset.p!], false));
    if (f && on('[data-all]'))
      return go(() =>
        addFind(
          f,
          f.parts.map((_, i) => i),
        ),
      );
    if (f && p) return go(() => addFind(f, [+p.dataset.p!]));
    if (f && on('[data-bin]')) {
      const b = on('[data-bin]')!;
      if (b.dataset.sure) void platform.findsDB.del(f.id).then(() => show(''));
      else {
        b.dataset.sure = '1';
        b.innerHTML = `${icon('trash')}Press again to remove it`;
      }
    }
  };
  body.onchange = e => {
    const input = e.target as HTMLInputElement,
      f = find();
    if (f && input.dataset.k)
      void platform.findsDB
        .put({ ...f, [input.dataset.k]: input.value.trim() || (input.dataset.k === 'name' ? f.name : undefined) })
        .then(async () => {
          fs = await platform.findsDB.all();
          h.textContent = find()!.name;
        });
  };
  dialog.addEventListener('dragover', e => e.preventDefault());
  open = { d: dialog, show: to => void show(to) };
  dialog.showModal();
  await show();
}
/** Files dropped anywhere while the library is open, or several at once, go to the library. */
export const wants = (l: { name: string }[]) => !!open || l.length > 1 || /\.zip$/i.test(l[0]?.name || '');
/** Files dropped on the app: adds them to the library and shows them. */
export async function dropped(l: { name: string; data: ArrayBuffer }[]) {
  const find = await collect(l);
  if (find) await library('find:' + find.id);
}
platform.onFound(async x => {
  if (x.busy) return toast(`Fetching ${x.name}.`);
  if (x.error || !x.data) return toast(x.error || `${x.name} didn't download.`, 'bad');
  if (/\.(pdf|djvu)$/i.test(x.name)) {
    await platform.docsDB.put({
      id: `${Date.now()}-${x.name}`,
      at: Date.now(),
      name: x.name,
      title: x.title,
      url: x.url,
      type: x.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/vnd.djvu',
      tags: [],
      data: x.data,
    });
    toast(`${x.name} is saved in the Tube Lab, under Documents.`);
    return;
  }
  const find = await collect([{ name: x.name, data: x.data }], { url: x.url, title: x.title });
  if (find && open) open.show('');
});
commands.library = library;
