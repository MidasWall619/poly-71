// The bookshelf: the person's tube manuals and data books. The PDFs and their recognised text stay on this device
// (or come bundled in a desktop build made on the person's own computer); the app ships only titles, page counts and
// which pages hold each tube's entry. Every page can be searched by its words and shown as the real scanned page.
import * as platform from './platform';
import { icon } from './icons';
import { toast } from './tools';

/** One book as the app ships it: id, title t, file name and exact size (for matching), page count, and page offset. */
export interface Book {
  id: string;
  t: string;
  file: string;
  bytes: number;
  pages: number;
  read: number;
  off: number;
}
interface Index {
  v: number;
  books: Book[];
  types: Record<string, [number, number, number][]>;
}
/** A page in a book for something looked up: rank 0 is the entry itself, 1 a heading that names it. have: the book is here. */
export interface Hit {
  book: Book;
  page: number;
  rank: number;
  have: boolean;
}

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** A tube type in the form the index uses: capitals, no spaces, dashes, slashes or dots. */
export const normType = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, '');
const fileKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/^[0-9a-f]{8}-/, '')
    .replace(/\.pdf$/, '')
    .replace(/[^a-z0-9]/g, '');
const assetUrl = (f: string) => new URL(f, document.baseURI).href;

let idx: Promise<Index> | null = null;
/** The list of books and each tube's pages, shipped with the app. An empty index if it can't be read. */
export const index = (): Promise<Index> =>
  (idx ??= fetch(assetUrl('books/index.json'))
    .then(r => {
      if (!r.ok) throw 0;
      return r.json();
    })
    .catch(() => {
      idx = null;
      return { v: 0, books: [], types: {} } as Index;
    }));

// ---------- which books are here ----------
interface Near {
  p: string;
  n: string;
  s: number;
}
let bundled: Promise<{ dir: string; files: Near[] }> | null = null; // the desktop app's Books folder, next to the program
const bundle = (): Promise<{ dir: string; files: Near[] }> =>
  (bundled ??= platform.isDesktop
    ? fetch(assetUrl('bookfiles/'))
        .then(r => (r.ok ? r.json() : { dir: '', files: [] }))
        .catch(() => ({ dir: '', files: [] }))
    : Promise.resolve({ dir: '', files: [] }));
const nearFor = (book: Book, fs: Near[]) =>
  fs.find(f => /\.pdf$/i.test(f.n) && f.s === book.bytes) ??
  fs.find(f => /\.pdf$/i.test(f.n) && fileKey(f.n) === fileKey(book.file));
let haveSet: Promise<Set<string>> | null = null;
/** Ids of the books on this device: added ones, and ones in the desktop app's Books folder. */
export const have = () =>
  (haveSet ??= (async () => {
    const [ix, mine, b] = await Promise.all([index(), platform.bookDB.keys('books'), bundle()]),
      s = new Set(mine);
    for (const book of ix.books) if (nearFor(book, b.files)) s.add(book.id);
    return s;
  })());
const fresh = () => {
  haveSet = null;
  textAll = null;
  bundled = null;
  bundledTextLoad = null;
};

async function pdfBlob(book: Book): Promise<Blob | null> {
  const own = await platform.bookDB.get<Blob>('books', book.id);
  if (own) return own;
  const f = nearFor(book, (await bundle()).files);
  if (!f) return null;
  const r = await fetch(assetUrl('bookfiles/' + f.p.split('/').map(encodeURIComponent).join('/')));
  return r.ok ? r.blob() : null;
}
async function pageTexts(id: string): Promise<string[] | null> {
  await bundledText();
  return platform.bookDB.get<string[]>('booktext', id);
}
let bundledTextLoad: Promise<void> | null = null; // a desktop build can carry the text pack too: read it in once
// a text pack in the Books folder is read in once per device, and again whenever a different one is put there
const bundledText = () =>
  (bundledTextLoad ??= (async () => {
    const n = (await bundle()).files.find(x => /\.kkbooks$/i.test(x.n));
    if (!n || (await platform.bookDB.get<string>('booktext', '#pack')) === `${n.n}:${n.s}`) return;
    const r = await fetch(assetUrl('bookfiles/' + n.p.split('/').map(encodeURIComponent).join('/')));
    if (r.ok) {
      await readPack(await r.blob());
      await platform.bookDB.put('booktext', '#pack', `${n.n}:${n.s}`);
      textAll = null;
    }
  })().catch(() => {}));

/** Pages that are this tube's entry (rank 0) or name it in their heading (rank 1), best first. Twin sections and
 *  suffixes fall back to the base type, so a 12AX7A still finds the 12AX7 pages. */
export async function pagesFor(...names: string[]): Promise<Hit[]> {
  const ix = await index(),
    h = await have(),
    out: Hit[] = [],
    seen = new Set<string>();
  const add = (k: string, near: boolean) => {
    for (const [b, page, rank] of ix.types[k] ?? []) {
      const book = ix.books[b],
        key = book.id + ':' + page;
      if (!book || seen.has(key)) continue;
      seen.add(key);
      out.push({ book, page, rank: rank + (near ? 2 : 0), have: h.has(book.id) });
    }
  };
  const ks = names.filter(Boolean).map(normType);
  for (const k of ks) add(k, false);
  if (!out.length)
    for (const k of ks) {
      let s = k;
      for (let i = 0; i < 3; i++) {
        const t = s.replace(/(GTB|GTA|GT|GC|GB|WA|WB|EH|A|B|G|W)$/, '');
        if (t === s || t.length < 3) break;
        s = t;
        add(s, true);
      }
    }
  // a tube's own data sheet first, then the newest manuals
  const yr = (book: Book) => +(/\((\d{4})\)/.exec(book.t)?.[1] ?? 0),
    sheet = (book: Book) => (book.pages <= 24 ? 0 : 1);
  return out.sort(
    (hit, b) =>
      hit.rank - b.rank ||
      +b.have - +hit.have ||
      sheet(hit.book) - sheet(b.book) ||
      yr(b.book) - yr(hit.book) ||
      hit.book.t.localeCompare(b.book.t, undefined, { numeric: true }),
  );
}
/** A source note such as "RCA RC-30 Receiving Tube Manual (1975), p. 414; RCA RC-26 …, p. 415" as links to those pages. */
export async function citeHits(src: string): Promise<Hit[]> {
  const ix = await index(),
    h = await have(),
    out: Hit[] = [];
  for (const part of src.split(/;\s*/)) {
    const match = /^(.*?),\s*p\.\s*(\d+)/.exec(part.trim());
    if (!match) continue;
    const book = ix.books.find(book => book.t === match[1].trim());
    if (book)
      out.push({ book, page: Math.min(Math.max(1, +match[2] + book.off), book.pages), rank: 0, have: h.has(book.id) });
  }
  return out;
}
const printed = (book: Book, p: number) => (book.off && p - book.off > 0 ? `, printed page ${p - book.off}` : '');
/** A page as people read it: book title, PDF page, and the printed page where it differs. */
export const where = (hit: Hit) => `${hit.book.t}, page ${hit.page}${printed(hit.book, hit.page)}`;

// ---------- bringing books in ----------
async function readPack(blob: Blob) {
  const j = JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  if (j?.kind !== 'kittykad-books') throw new Error("That isn't a FurForm book text file.");
  let n = 0;
  for (const [id, pages] of Object.entries(j.books as Record<string, string[]>)) {
    await platform.bookDB.put('booktext', id, pages);
    n++;
  }
  return n;
}
const pick = (folder: boolean): Promise<File[]> =>
  new Promise(r => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) (input as any).webkitdirectory = true;
    else if (!platform.isPhone && !/iP(hone|ad|od)/.test(navigator.userAgent)) input.accept = '.pdf,.kkbooks';
    input.onchange = () => r([...(input.files || [])]);
    input.oncancel = () => r([]);
    input.click();
  });
/** Takes PDFs and the text pack. A PDF is matched to its book by exact size, or failing that by its file name. */
export async function addFiles(files: File[]): Promise<string> {
  const ix = await index();
  let pdfs = 0,
    texts = 0;
  const odd: string[] = [];
  await platform.persist();
  for (const f of files) {
    if (/\.kkbooks$/i.test(f.name)) {
      try {
        texts += await readPack(f);
      } catch (e: any) {
        odd.push(`${f.name} (${e.message})`);
      }
      continue;
    }
    if (!/\.pdf$/i.test(f.name)) continue;
    const book =
      ix.books.find(book => book.bytes === f.size) ?? ix.books.find(book => fileKey(book.file) === fileKey(f.name));
    if (!book) {
      odd.push(f.name);
      continue;
    }
    await platform.bookDB.put('books', book.id, f);
    pdfs++;
  }
  fresh();
  return (
    [
      pdfs ? `${pdfs} book${pdfs > 1 ? 's' : ''} added.` : '',
      texts ? `Text of ${texts} book${texts > 1 ? 's' : ''} added, so every page can be searched.` : '',
      odd.length
        ? `Not part of the tube library, so left out: ${odd.slice(0, 4).join(', ')}${odd.length > 4 ? ` and ${odd.length - 4} more` : ''}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ') || 'Nothing was added.'
  );
}

// ---------- searching every page ----------
// The text of every page is read in once, the first time something is searched, and dropped when the Books window
// closes. Only the original text is kept (about 26 MB for all 68 books); each search lower-cases page by page as it
// goes, so no second copy stays in memory.
let textAll: Promise<{ b: Book; raw: string[] }[]> | null = null;
const allText = () =>
  (textAll ??= (async () => {
    const ix = await index(),
      out = [];
    for (const book of ix.books) {
      const raw = await pageTexts(book.id);
      if (raw) out.push({ b: book, raw });
    }
    return out;
  })());
const terms = (q: string) =>
  [...q.toLowerCase().matchAll(/"([^"]+)"|(\S+)/g)]
    .map(match => (match[1] ?? match[2]).trim())
    .filter(t => t.length > 1);
/** Pages that contain every word of the query, best first: more mentions, and mentions near the top, score higher. */
export async function search(q: string, limit = 300) {
  const ts = terms(q);
  if (!ts.length) return { list: [], total: 0, books: 0 };
  const all = await allText(),
    hits: { b: Book; page: number; score: number; raw: string }[] = [];
  for (const x of all)
    x.raw.forEach((raw, i) => {
      const t = raw.toLowerCase();
      let score = 0;
      for (const w of ts) {
        let j = t.indexOf(w),
          n = 0;
        if (j < 0) return;
        score += j < 400 ? 6 : 0;
        while (j >= 0 && n < 50) {
          n++;
          j = t.indexOf(w, j + w.length);
        }
        score += n;
      }
      hits.push({ b: x.b, page: i + 1, score, raw });
    });
  hits.sort((a, b) => b.score - a.score);
  // snippets only for the results that will be shown
  const list = hits.slice(0, limit).map(h => ({ b: h.b, page: h.page, score: h.score, snip: snippet(h.raw, ts) }));
  return { list, total: hits.length, books: all.length };
}
function snippet(raw: string, ts: string[]) {
  const low = raw.toLowerCase(),
    j = Math.max(0, low.indexOf(ts[0])),
    s = Math.max(0, j - 90),
    part = raw.slice(s, j + 160).replace(/\s+/g, ' ');
  let h = esc(part);
  for (const w of ts)
    h = h.replace(
      new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/&/g, '&#38;'), 'gi'),
      m => `<mark>${m}</mark>`,
    );
  return (s ? '…' : '') + h + '…';
}

// ---------- showing the real page ----------
let pdfjs: Promise<typeof import('pdfjs-dist')> | null = null;
export const pdfLib = () =>
  (pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs').then(m => {
    (m as any).GlobalWorkerOptions.workerSrc = assetUrl('pdfjs/pdf.worker.js');
    return m as any;
  })); // the worker ships as a plain file, so it works offline everywhere
// One book is open at a time. Its PDF is read in pieces as pages are shown, straight from the stored file, so even
// the 78 MB Glow Lamp Manual costs only the pages looked at, not the whole file in memory.
let openDoc: { id: string; doc: Promise<any> } | null = null;
async function pdfOf(book: Book) {
  if (openDoc?.id === book.id) return openDoc.doc;
  closeDoc();
  const doc = (async () => {
    const blob = await pdfBlob(book);
    if (!blob) throw new Error(`${book.t} isn't on this device yet.`);
    const m: any = await pdfLib();
    const first = new Uint8Array(await blob.slice(0, Math.min(blob.size, 65536)).arrayBuffer());
    const range = new m.PDFDataRangeTransport(blob.size, first);
    range.requestDataRange = (begin: number, end: number) =>
      void blob
        .slice(begin, end)
        .arrayBuffer()
        .then(a => range.onDataRange(begin, new Uint8Array(a)));
    return m.getDocument({
      range,
      length: blob.size,
      rangeChunkSize: 262144,
      disableAutoFetch: true,
      disableStream: true,
      standardFontDataUrl: assetUrl('pdfjs/standard_fonts/'),
      isEvalSupported: false,
    }).promise;
  })();
  openDoc = { id: book.id, doc };
  doc.catch(() => {
    if (openDoc?.doc === doc) openDoc = null;
  });
  return doc;
}
function closeDoc() {
  if (!openDoc) return;
  void openDoc.doc.then(d => d.destroy()).catch(() => {});
  openDoc = null;
}

let dlg: { d: HTMLDialogElement; go: (o: Opts) => void } | null = null;
interface Opts {
  q?: string;
  book?: string;
  page?: number;
  tube?: string;
  find?: string;
}
/** The Books window. Pass a tube to list its pages, a search to run it, or a book and page to show that page. */
export async function bookshelf(o: Opts = {}) {
  if (platform.isDesktop) fresh(); // books copied into the folder since last time show up
  if (dlg) {
    if (!dlg.d.open) dlg.d.showModal();
    dlg.go(o);
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'lib books';
  dialog.innerHTML = `<header><h2>Books</h2><input type="search" aria-label="Search every page" placeholder="Search every page: 6L6GC, grid leak, mica spacer" spellcheck="false"><button class="tb" data-add>${icon('file')}Add books</button>${platform.isDesktop ? '<button class="tb" data-folder>Books folder</button>' : ''}<button class="ib" data-x aria-label="Close">${icon('x')}</button></header>
  <div class="bk"><aside><div class="count" role="status"></div><div class="list"></div></aside><section class="pv"><div class="pbar"><b class="bkt"></b><button class="tb" data-prev aria-label="Previous page">‹</button><input data-pg inputmode="numeric" aria-label="Page"><span class="pn"></span><button class="tb" data-next aria-label="Next page">›</button><button class="tb" data-zo aria-label="Smaller">−</button><button class="tb" data-zi aria-label="Larger">+</button><button class="tb" data-txt aria-pressed="false">Text</button></div><div class="page"><p class="note">Pick a page on the left. Search a tube type, or any words: every page of every book on this device is searched.</p></div></section></div>`;
  document.body.append(dialog);
  dialog.onkeydown = e => {
    e.stopPropagation();
    if ((e.target as HTMLElement).matches('input')) return;
    if (e.key === 'ArrowRight') turn(1);
    if (e.key === 'ArrowLeft') turn(-1);
  };
  const box = dialog.querySelector<HTMLInputElement>('header input')!,
    list = dialog.querySelector<HTMLElement>('.list')!,
    count = dialog.querySelector<HTMLElement>('.count')!,
    view = dialog.querySelector<HTMLElement>('.page')!,
    bar = dialog.querySelector<HTMLElement>('.pbar')!;
  let cur: { b: Book; page: number } | null = null,
    zoom = 1,
    showText = false,
    run = 0;
  const shelfList = async () => {
    const ix = await index(),
      h = await have();
    await bundledText();
    const tx = new Set((await platform.bookDB.keys('booktext')).filter(k => k !== '#pack'));
    const n = ix.books.filter(book => h.has(book.id)).length;
    count.textContent = `${n} of ${ix.books.length} books on this device${tx.size ? `, ${tx.size} searchable` : ''}.`;
    const dir = (await bundle()).dir;
    list.innerHTML =
      (dir
        ? `<p class="note">FurForm reads the Books folder next to the program: <b>${esc(dir)}</b>. Copy PDFs and the FurForm book text file there, in subfolders or not, then press Look again. Copying the program folder copies its books too.</p><button class="tb wide" data-rescan>Look again</button>`
        : '') +
      (n < ix.books.length || !tx.size
        ? `<p class="note">${n < ix.books.length ? (dir ? 'Or use Add books, which keeps them on this computer only.' : 'Add your PDFs with Add books: pick them all, or their folder. Each one is matched to its book and kept on this device.') : ''}${!tx.size ? ' To search inside the pages, add the FurForm book text file too.' : ''}</p>`
        : '') +
      ix.books
        .map(
          book =>
            `<button data-b="${esc(book.id)}" data-p="1"${h.has(book.id) ? '' : ' class="off"'}><b>${esc(book.t)}</b><small>${book.pages} pages${h.has(book.id) ? '' : ', not added yet'}</small></button>`,
        )
        .join('');
  };
  const listHits = (title: string, hs: Hit[], find = '') => {
    count.textContent = title;
    list.innerHTML = hs.length
      ? hs
          .map(
            hit =>
              `<button data-b="${esc(hit.book.id)}" data-p="${hit.page}" data-find="${esc(find)}"${hit.have ? '' : ' class="off"'}><b>${esc(hit.book.t)}</b><small>Page ${hit.page}${printed(hit.book, hit.page)}${hit.rank === 1 ? ', named in a heading' : hit.rank >= 2 ? ', a close relative' : ''}${hit.have ? '' : ', book not added yet'}</small></button>`,
          )
          .join('')
      : '<p class="note">No pages found.</p>';
  };
  const find = async (q: string) => {
    const me = ++run,
      ix = await index(),
      k = normType(q),
      byType = q.trim() && !/\s/.test(q.trim()) && ix.types[k] ? await pagesFor(q.trim()) : [];
    if (byType.length)
      listHits(
        `${q.trim()}: ${byType.length} entr${byType.length > 1 ? 'ies' : 'y'} in the books. Full-text matches follow.`,
        byType,
        q.trim(),
      );
    const r = await search(q);
    if (me !== run) return;
    if (!r.books) {
      if (!byType.length) {
        count.textContent = 'Searching inside pages needs the FurForm book text file. Add it with Add books.';
        list.innerHTML = '';
      }
      return;
    }
    const more = r.list
      .map(
        x =>
          `<button data-b="${esc(x.b.id)}" data-p="${x.page}"><b>${esc(x.b.t)}</b><small>Page ${x.page}${printed(x.b, x.page)}</small><span class="snip">${x.snip}</span></button>`,
      )
      .join('');
    if (byType.length) list.insertAdjacentHTML('beforeend', `<h3>Every page that mentions it</h3>${more}`);
    else {
      count.textContent = r.total
        ? `${r.total.toLocaleString()} page${r.total > 1 ? 's' : ''} in ${r.books} books${r.total > r.list.length ? `, best ${r.list.length} shown` : ''}.`
        : `No page in the ${r.books} searchable books has all of those words.`;
      list.innerHTML = more;
    }
  };
  const show = async (book: Book, page: number, find = '') => {
    cur = { b: book, page: Math.min(Math.max(1, page), book.pages) };
    const me = ++run;
    bar.querySelector('.bkt')!.textContent = book.t;
    bar.querySelector('.pn')!.textContent = `of ${book.pages}${printed(book, cur.page)}`;
    bar.querySelector<HTMLInputElement>('[data-pg]')!.value = String(cur.page);
    list
      .querySelectorAll('[data-b]')
      .forEach(x =>
        x.toggleAttribute(
          'aria-current',
          (x as HTMLElement).dataset.b === book.id && +(x as HTMLElement).dataset.p! === cur!.page,
        ),
      );
    if (showText) {
      const t = (await pageTexts(book.id))?.[cur.page - 1];
      view.innerHTML =
        t != null
          ? `<pre class="ocr">${esc(t)}</pre><p class="note">Text as recognised from the scan. Check numbers against the page itself.</p>`
          : '<p class="note">The text of this book isn\'t on this device yet.</p>';
      return;
    }
    view.innerHTML = '<p class="note">Opening the page…</p>';
    try {
      const doc = await pdfOf(book),
        pg = await doc.getPage(cur.page);
      if (me !== run) return;
      const w = Math.max(320, view.clientWidth - 24),
        v1 = pg.getViewport({ scale: 1 }),
        s = (w / v1.width) * zoom,
        // Sharp on high-density screens, but never more than 12 million pixels (48 MB) for one page, however far
        // it is zoomed: a big zoom on a weak machine would otherwise need hundreds of megabytes.
        density = Math.min(devicePixelRatio, Math.sqrt(12e6 / (v1.width * v1.height * s * s))),
        vp = pg.getViewport({ scale: s * density }),
        canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      canvas.style.width = `${vp.width / density}px`;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${book.t}, page ${cur.page}`);
      await pg.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
      if (me !== run) return;
      view.replaceChildren(canvas);
      view.scrollTop = 0;
      // an entry often starts part way down its page: scroll to where the recognised text first names the tube
      if (find) {
        const t = (await pageTexts(book.id))?.[cur.page - 1];
        if (t) {
          const ls = t.split('\n'),
            k = normType(find),
            i = ls.findIndex(l => normType(l).includes(k));
          if (i > 2) view.scrollTop = Math.max(0, (canvas.offsetHeight * i) / ls.length - 60);
        }
      }
    } catch (e: any) {
      if (me !== run) return;
      const missing = !(await have()).has(book.id);
      view.innerHTML = missing
        ? `<p class="note">${esc(book.t)} isn't on this device yet. Its file is <b>${esc(book.file)}</b>. Add it with Add books, then this page opens here.</p><button class="tb" data-add>${icon('file')}Add books</button>`
        : `<p class="note">That page couldn't be shown (${esc(e?.message || 'unreadable')}).</p>`;
    }
  };
  const turn = (n: number) => {
    if (cur) void show(cur.b, cur.page + n);
  };
  dialog.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-x]') || e.target === dialog) return dialog.close();
    if (t.closest('[data-folder]')) {
      (window as any).cubDesktop?.openBooks?.();
      return;
    }
    if (t.closest('[data-rescan]')) {
      fresh();
      return void shelfList();
    }
    if (t.closest('[data-add]')) {
      const fs = await pick(false);
      if (!fs.length) return;
      toast('Adding books…');
      toast(await addFiles(fs));
      if (box.value.trim()) void find(box.value);
      else void shelfList();
      if (cur) void show(cur.b, cur.page);
      return;
    }
    const b = t.closest<HTMLElement>('[data-b]');
    if (b) {
      const ix = await index(),
        book = ix.books.find(book => book.id === b.dataset.b);
      if (book) void show(book, +b.dataset.p! || 1, b.dataset.find);
      return;
    }
    if (t.closest('[data-prev]')) turn(-1);
    else if (t.closest('[data-next]')) turn(1);
    else if (t.closest('[data-zi]')) {
      zoom = Math.min(4, zoom * 1.25);
      turn(0);
    } else if (t.closest('[data-zo]')) {
      zoom = Math.max(0.5, zoom / 1.25);
      turn(0);
    } else if (t.closest('[data-txt]')) {
      showText = !showText;
      t.closest('[data-txt]')!.setAttribute('aria-pressed', String(showText));
      turn(0);
    }
  });
  bar.querySelector<HTMLInputElement>('[data-pg]')!.onchange = e => {
    if (cur) void show(cur.b, +(e.target as HTMLInputElement).value || 1);
  };
  let tm = 0;
  box.oninput = () => {
    clearTimeout(tm);
    tm = window.setTimeout(() => (box.value.trim() ? void find(box.value) : void shelfList()), 250);
  };
  dialog.addEventListener('dragover', e => e.preventDefault());
  dialog.addEventListener('drop', async e => {
    e.preventDefault();
    const fs = [...(e.dataTransfer?.files || [])];
    if (fs.length) {
      toast(await addFiles(fs));
      void shelfList();
    }
  });
  const go = async (o: Opts) => {
    if (o.tube) {
      box.value = o.tube;
      const hs = await pagesFor(o.tube);
      listHits(
        hs.length
          ? `${o.tube}: ${hs.length} entr${hs.length > 1 ? 'ies' : 'y'} in the books.`
          : `No entry for ${o.tube} in the books.`,
        hs,
        o.tube,
      );
      const first = hs.find(hit => hit.have) ?? hs[0];
      if (first) void show(first.book, first.page, o.tube);
      return;
    }
    if (o.book) {
      const book = (await index()).books.find(book => book.id === o.book);
      if (book) {
        if (!box.value) await shelfList();
        void show(book, o.page ?? 1, o.find);
      }
      return;
    }
    if (o.q) {
      box.value = o.q;
      return void find(o.q);
    }
    await shelfList();
  };
  // closing the window gives back the open book and the page text; both come back quickly when needed
  dialog.addEventListener('close', () => {
    closeDoc();
    textAll = null;
    view.replaceChildren();
    cur = null;
  });
  dlg = { d: dialog, go: o => void go(o) };
  dialog.showModal();
  await go(o);
}
/** Opens the best page for a tube straight away. */
export const openTube = (name: string) => bookshelf({ tube: name });
/** Opens Books at a page. find scrolls to where the page's text first names it. */
export const openPage = (book: string, page: number, find = '') => bookshelf({ book, page, find });

const hitBtn = (hit: Hit, find = '') =>
  `<button class="bkhit${hit.have ? '' : ' off'}" data-bk="${esc(hit.book.id)}" data-pg="${hit.page}" data-find="${esc(find)}" title="${esc(where(hit))}${hit.have ? '' : ' (book not added yet)'}"><b>${esc(hit.book.t)}</b><small>Page ${hit.page}${printed(hit.book, hit.page)}${hit.rank === 1 ? ', heading' : hit.rank >= 2 ? ', close relative' : ''}</small></button>`;
const wire = (el: HTMLElement) =>
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-bk],[data-bktube]');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.bktube) void openTube(b.dataset.bktube);
    else void openPage(b.dataset.bk!, +b.dataset.pg!, b.dataset.find);
  });
/** In the Tube Lab: this tube's pages in the books, under its spec sheet. */
export async function fillPages(sheet: HTMLElement) {
  const el = sheet.querySelector<HTMLElement>('[data-bp]');
  if (!el) return;
  const names = el.dataset.bp!.split('|'),
    hs = await pagesFor(...names);
  if (!el.isConnected) return;
  const n = (await index()).books.length;
  if (!n) return;
  el.innerHTML = `<h4>In the books</h4>${
    hs.length
      ? `<div class="bkhits">${hs
          .slice(0, 8)
          .map(hit => hitBtn(hit, names[0]))
          .join(
            '',
          )}</div>${hs.length > 8 ? `<p class="note">${hs.length - 8} more entries.</p>` : ''}<button class="tb wide" data-bktube="${esc(names[0])}">${icon('file')}See every page for ${esc(names[0])}</button>`
      : `<p class="note">No entry for ${esc(names[0])} in your ${n} books. Search the words in Books to find mentions.</p>`
  }`;
  wire(el);
}
/** In the Data section: the cited pages, each a link to that page. */
export async function citeLinks(host: HTMLElement, srcs: string[]) {
  const seen = new Set<string>(),
    hs: Hit[] = [];
  for (const s of srcs)
    for (const hit of await citeHits(s)) {
      const k = hit.book.id + hit.page;
      if (!seen.has(k)) {
        seen.add(k);
        hs.push(hit);
      }
    }
  if (!hs.length || !host.isConnected) return;
  host.querySelector('.cites')?.remove();
  const el = document.createElement('div');
  el.className = 'cites';
  el.innerHTML = `<h4>Cited pages</h4><div class="bkhits">${hs.map(hit => hitBtn(hit)).join('')}</div>`;
  host.append(el);
  wire(el);
}
