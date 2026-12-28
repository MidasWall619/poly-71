// The fursuit pattern library: patterns made to your measurements (handpaws, tail, ears, feetpaws, and the bodysuit
// and head through the body form), free patterns on their makers' pages, and resizing a pattern file you already have.
import { dialog } from './ui/topbar';
import { toast } from './tools';
import { icon } from './icons';
import * as platform from './platform';
import { printHtml } from './cdialog';
import { bodyForm } from './pattern';
import { FINDS } from './findlist';
import { PARTS, partChecks, partProblem, partSheet, type PartDef } from '../shared/pattern/parts';
import { patternDXF, patternPages, patternSVG, PAPERS, PATTERN_DEFAULTS, tilePages } from '../shared/pattern/layout';
import { gradeScale, gradedSVG, gradedSVGContent, svgSize, type Grade } from '../shared/pattern/resize';

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const KEEP = 'kk.parts';
const num = (s: string) => parseFloat((s || '').replace(',', '.'));
function kept(): Record<string, Record<string, number>> {
  try {
    return JSON.parse(localStorage.getItem(KEEP) || '{}');
  } catch {
    return {};
  }
}
function keep(id: string, v: Record<string, number>) {
  try {
    localStorage.setItem(KEEP, JSON.stringify({ ...kept(), [id]: v }));
  } catch {
    /* storage off */
  }
}
const paperPick = () =>
  `<label>Paper <select data-k="paper">${Object.keys(PAPERS)
    .map(k => `<option value="${k}">${k === 'letter' ? 'US Letter' : k.toUpperCase()}</option>`)
    .join('')}</select></label>`;

/** Opens the pattern library. */
export function patternLibrary(tab: 'size' | 'makers' | 'resize' = 'size') {
  const d = dialog(
    'Fursuit patterns',
    `<div class="plib"><nav class="tabs" role="tablist"><button role="tab" data-t="size">Made to your size</button><button role="tab" data-t="makers">From makers</button><button role="tab" data-t="resize">Resize a pattern you have</button></nav><div class="pane"></div></div>`,
  );
  d.classList.add('patlib');
  const pane = d.querySelector<HTMLElement>('.pane')!;
  const show = (t: typeof tab) => {
    d.querySelectorAll<HTMLElement>('[data-t]').forEach(b =>
      b.setAttribute('aria-selected', String(b.dataset.t === t)),
    );
    if (t === 'size') sizePane(pane, d);
    else if (t === 'makers') makersPane(pane, d);
    else resizePane(pane);
  };
  d.querySelectorAll<HTMLElement>('[data-t]').forEach(b => (b.onclick = () => show(b.dataset.t as typeof tab)));
  show(tab);
  return d;
}

// ---------- made to your size ----------
function sizePane(pane: HTMLElement, d: HTMLDialogElement) {
  pane.innerHTML =
    `<p class="lead">Patterns drawn from your own measurements, in millimetres. Everything stays on this device.</p><div class="cards">` +
    PARTS.map(
      p => `<button class="card" data-p="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.what)}</span></button>`,
    ).join('') +
    `<button class="card" data-body><b>Bodysuit and head</b><span>From 25 measurements: a body form you can see, with the seams placed, then Pattern on each piece.</span></button></div>`;
  pane.querySelectorAll<HTMLElement>('[data-p]').forEach(
    b =>
      (b.onclick = () =>
        partPane(
          pane,
          d,
          PARTS.find(p => p.id === b.dataset.p)!,
        )),
  );
  pane.querySelector<HTMLElement>('[data-body]')!.onclick = () => {
    d.close();
    bodyForm();
  };
}

function partPane(pane: HTMLElement, d: HTMLDialogElement, def: PartDef) {
  const k = kept()[def.id] ?? {};
  pane.innerHTML =
    `<button class="tb" data-back>All patterns</button><h3>${esc(def.name)}</h3><p class="lead">${esc(def.what)}</p>` +
    `<div class="pform">${def.fields
      .map(
        f =>
          `<label class="bm"><span>${esc(f.name)}<small>${esc(f.how)}</small></span><input type="text" inputmode="decimal" data-f="${f.key}" value="${k[f.key] ?? f.start ?? ''}" placeholder="${f.unit === 'count' ? '' : f.unit}"></label>`,
      )
      .join('')}</div>` +
    `<div class="popts"><label>Seam allowance <input type="text" inputmode="decimal" data-o="allowance" value="${PATTERN_DEFAULTS.allowance}"> mm</label><label>Fabric width <input type="text" inputmode="decimal" data-o="fabric" value="${PATTERN_DEFAULTS.fabric}"> mm</label>${paperPick()}</div>` +
    `<p class="bad" hidden></p><div class="pview"></div><p class="note checks"></p>` +
    `<div class="go"><button class="tb hot" data-k="print">${icon('drop')}Print at full size</button><button class="tb" data-k="svg">Save SVG</button><button class="tb" data-k="dxf">Save DXF</button></div>`;
  pane.querySelector<HTMLElement>('[data-back]')!.onclick = () => sizePane(pane, d);
  const bad = pane.querySelector<HTMLElement>('.bad')!,
    view = pane.querySelector<HTMLElement>('.pview')!,
    checks = pane.querySelector<HTMLElement>('.checks')!;
  const read = () => {
    const v: Record<string, number> = {};
    for (const f of def.fields) v[f.key] = num(pane.querySelector<HTMLInputElement>(`[data-f=${f.key}]`)!.value);
    const o = {
      ...PATTERN_DEFAULTS,
      name: def.name,
      allowance: num(pane.querySelector<HTMLInputElement>('[data-o=allowance]')!.value),
      fabric: num(pane.querySelector<HTMLInputElement>('[data-o=fabric]')!.value),
    };
    return { v, o };
  };
  const make = () => {
    const { v, o } = read();
    let problem = partProblem(def, v);
    if (!problem && !(o.allowance >= 0 && o.allowance <= 50)) problem = 'Seam allowance has to be between 0 and 50 mm.';
    if (!problem && !(o.fabric >= 200)) problem = 'Fabric width has to be at least 200 mm.';
    bad.hidden = !problem;
    bad.textContent = problem;
    if (problem) {
      view.innerHTML = '';
      checks.textContent = '';
      return null;
    }
    keep(def.id, v);
    const drafts = def.make(v),
      sh = partSheet(drafts, o);
    view.innerHTML = `<svg viewBox="0 0 ${sh.width} ${sh.height}" xmlns="http://www.w3.org/2000/svg">${patternSVG(sh, o, true, false)}</svg>`;
    checks.textContent = [
      `${sh.pieces.length} pieces, ${(sh.width / 1000).toFixed(2)} × ${(sh.height / 1000).toFixed(2)} m of fabric laid out as shown.`,
      ...partChecks(def.id, drafts).map(([what, a, b]) => `${what}: ${a.toFixed(0)} and ${b.toFixed(0)} mm.`),
    ].join(' ');
    return { sh, o };
  };
  pane.querySelectorAll<HTMLInputElement>('input').forEach(i => (i.oninput = () => void make()));
  make();
  const paper = () => pane.querySelector<HTMLSelectElement>('[data-k=paper]')!.value;
  pane.querySelector<HTMLElement>('[data-k=print]')!.onclick = () => {
    const r = make();
    if (!r) return;
    const { html, pages } = patternPages(r.sh, r.o, paper());
    printHtml(html);
    toast(`${pages} page${pages === 1 ? '' : 's'}. Print at 100% ("actual size"), then check the 100 mm line.`);
  };
  pane.querySelector<HTMLElement>('[data-k=svg]')!.onclick = async () => {
    const r = make();
    if (r && (await platform.saveFile(`${def.name}.svg`, patternSVG(r.sh, r.o)))) toast('Saved.');
  };
  pane.querySelector<HTMLElement>('[data-k=dxf]')!.onclick = async () => {
    const r = make();
    if (r && (await platform.saveFile(`${def.name}.dxf`, patternDXF(r.sh)))) toast('Saved.');
  };
}

// ---------- from makers ----------
function makersPane(pane: HTMLElement, d: HTMLDialogElement) {
  const links = FINDS.find(([g]) => g === 'Sewing patterns and guides')?.[1] ?? [];
  pane.innerHTML =
    `<p class="lead">Free patterns on their makers' own pages. They're linked, not copied: download one there, keeping to the maker's terms, then resize your copy here.</p><div class="links">` +
    links
      .map(
        (x, i) =>
          `<div class="lk"><a href="${esc(x[2])}" target="_blank" rel="noopener" data-url><b>${esc(x[0])}</b><span>${esc(x[1])}${x[3] ? `. ${esc(x[3])}` : ''}</span></a><button class="tb" data-r="${i}">Resize my copy</button></div>`,
      )
      .join('') +
    `</div><p class="note">Using a pattern for commissions or to sell things often needs the maker's say-so: check each page.</p>`;
  pane
    .querySelectorAll<HTMLElement>('[data-r]')
    .forEach(b => (b.onclick = () => resizePane(pane, links[+b.dataset.r!][0])));
  void d;
}

// ---------- resize a pattern you have ----------
interface Loaded {
  name: string;
  /** Each page (or the one drawing) in millimetres at its original size, and how to draw it at a size. */
  pages: { w: number; h: number; draw: (w: number, h: number) => string }[];
  sure: boolean;
  svg?: string;
}
let loaded: Loaded | null = null;

async function loadPattern(f: { name: string; data: ArrayBuffer }): Promise<Loaded> {
  if (/\.svg$/i.test(f.name)) {
    const svg = new TextDecoder().decode(f.data),
      s = svgSize(svg);
    if (!s) throw new Error('That SVG has no size or drawing area FurForm can read.');
    return {
      name: f.name,
      sure: s.sure,
      svg,
      pages: [
        {
          w: s.w,
          h: s.h,
          draw: (w, h) => gradedSVGContent(svg, w / s.w, h / s.h)!.g,
        },
      ],
    };
  }
  if (!/\.pdf$/i.test(f.name)) throw new Error('Choose a PDF or SVG pattern.');
  const m: any = await (await import('./books')).pdfLib(),
    doc = await m.getDocument({ data: new Uint8Array(f.data), isEvalSupported: false }).promise,
    pages: Loaded['pages'] = [];
  if (doc.numPages > 60) throw new Error('That PDF has more than 60 pages: open just the pattern pages.');
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i),
      vp1 = page.getViewport({ scale: 1 }),
      w = (vp1.width / 72) * 25.4,
      h = (vp1.height / 72) * 25.4,
      // 200 dots per inch at the original size: fine lines stay sharp when printed
      vp = page.getViewport({ scale: 200 / 72 }),
      c = document.createElement('canvas');
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise;
    const url = c.toDataURL('image/png');
    pages.push({
      w,
      h,
      draw: (W, H) =>
        `<image href="${url}" x="0" y="0" width="${W.toFixed(3)}" height="${H.toFixed(3)}" preserveAspectRatio="none"/>`,
    });
  }
  return { name: f.name, pages, sure: true };
}

function resizePane(pane: HTMLElement, forName?: string) {
  const g: Grade = {};
  pane.innerHTML =
    `<p class="lead">${forName ? `Resizing <b>${esc(forName)}</b>. ` : ''}Choose the pattern file you downloaded (PDF or SVG). It's resized here, on this device, and not copied into the app. Type a measurement the pattern was made for (it's usually printed on it, or in its instructions) and yours: a round measurement sets the width, a length sets the height. With only one, both change together.</p>` +
    `<div class="go"><button class="tb hot" data-k="open">${icon('drop')}Choose the pattern file</button><span class="fname">${loaded ? esc(loaded.name) : 'No file yet.'}</span></div>` +
    `<div class="grade"><div><h4>Round (sets the width)</h4><label>Made for <input type="text" inputmode="decimal" data-g="a0" placeholder="mm"></label><label>Yours <input type="text" inputmode="decimal" data-g="a1" placeholder="mm"></label></div><div><h4>Length (sets the height)</h4><label>Made for <input type="text" inputmode="decimal" data-g="b0" placeholder="mm"></label><label>Yours <input type="text" inputmode="decimal" data-g="b1" placeholder="mm"></label></div></div>` +
    `<p class="bad" hidden></p><p class="note res"></p><div class="pview"></div>` +
    `<div class="go">${paperPick()}<button class="tb hot" data-k="print">Print at the new size</button><button class="tb" data-k="svg" hidden>Save the resized SVG</button></div>` +
    `<p class="note">Seam allowances drawn on the pattern change with it: at 110% a 10 mm allowance becomes 11 mm. Lettering and markings stretch too.</p>`;
  const bad = pane.querySelector<HTMLElement>('.bad')!,
    res = pane.querySelector<HTMLElement>('.res')!,
    view = pane.querySelector<HTMLElement>('.pview')!,
    gv = (k: string) => num(pane.querySelector<HTMLInputElement>(`[data-g=${k}]`)!.value);
  const update = () => {
    g.across = [gv('a0'), gv('a1')];
    g.along = [gv('b0'), gv('b1')];
    const s = gradeScale(g);
    pane.querySelector<HTMLElement>('[data-k=svg]')!.hidden = !loaded?.svg;
    if (!loaded) {
      bad.hidden = true;
      view.innerHTML = '';
      res.textContent = '';
      return null;
    }
    if (typeof s === 'string') {
      bad.hidden = false;
      bad.textContent = s;
      return null;
    }
    bad.hidden = true;
    const [sx, sy] = s,
      p0 = loaded.pages[0];
    res.textContent =
      `${(sx * 100).toFixed(1)}% across, ${(sy * 100).toFixed(1)}% along. ${loaded.pages.length} page${loaded.pages.length === 1 ? '' : 's'} in the file.` +
      (loaded.sure
        ? ''
        : " This SVG doesn't say its units, so it's read as screen pixels: check the 100 mm line on the first printed page against the pattern's own scale mark.");
    view.innerHTML = `<svg viewBox="0 0 ${(p0.w * sx).toFixed(2)} ${(p0.h * sy).toFixed(2)}" xmlns="http://www.w3.org/2000/svg" style="background:#fff">${p0.draw(p0.w * sx, p0.h * sy)}</svg>`;
    return s;
  };
  pane.querySelectorAll<HTMLInputElement>('[data-g]').forEach(i => (i.oninput = () => void update()));
  pane.querySelector<HTMLElement>('[data-k=open]')!.onclick = async () => {
    const f = await platform.openAny('.pdf,.svg');
    if (!f) return;
    try {
      loaded = await loadPattern(f);
      pane.querySelector<HTMLElement>('.fname')!.textContent = loaded.name;
      update();
    } catch (e) {
      bad.hidden = false;
      bad.textContent = (e as Error).message;
    }
  };
  pane.querySelector<HTMLElement>('[data-k=print]')!.onclick = () => {
    const s = update();
    if (!s || !loaded) return;
    const [sx, sy] = s,
      gap = 20,
      parts: string[] = [],
      rects: [number, number, number, number][] = [];
    let y = 16,
      W = 110;
    // the pages one under another, each at the new size, with the check line at the top
    for (const p of loaded.pages) {
      const w = p.w * sx,
        h = p.h * sy;
      parts.push(`<g transform="translate(0 ${y.toFixed(3)})">${p.draw(w, h)}</g>`);
      rects.push([0, y, w, h]);
      y += h + gap;
      W = Math.max(W, w);
    }
    const head = `<text x="0" y="6" font-size="4" font-family="sans-serif" fill="#c0392b">${esc(loaded.name)}: ${(sx * 100).toFixed(1)}% across, ${(sy * 100).toFixed(1)}% along. This line is 100 mm:</text><path d="M0 10h100M0 8v4M100 8v4" stroke="#c0392b" stroke-width="0.4"/>`;
    const { html, pages } = tilePages(
      head + parts.join(''),
      W,
      y - gap,
      loaded.name,
      pane.querySelector<HTMLSelectElement>('[data-k=paper]')!.value,
      (x0, y0, w, h) => rects.some(([rx, ry, rw, rh]) => rx < x0 + w && rx + rw > x0 && ry < y0 + h && ry + rh > y0),
    );
    printHtml(html);
    toast(`${pages} page${pages === 1 ? '' : 's'}. Print at 100% ("actual size"), then check the 100 mm line.`);
  };
  pane.querySelector<HTMLElement>('[data-k=svg]')!.onclick = async () => {
    const s = update();
    if (!s || !loaded?.svg) return;
    const out = gradedSVG(loaded.svg, s[0], s[1]);
    if (out && (await platform.saveFile(loaded.name.replace(/\.svg$/i, '') + ' resized.svg', out))) toast('Saved.');
  };
  update();
}
