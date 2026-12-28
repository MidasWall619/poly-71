// Print-ready schematics: the sheet fitted to paper with a title block, in one of three looks of FurForm's own.
import type { Circuit } from '../shared/circuit';
import { ink, esc } from './schem';
import { simOp } from './simclient';
import { cdlg, saveText, safeName, printHtml } from './cdialog';
import { icon } from './icons';

type Look = 'clean' | 'blueprint' | 'service';
const PAPER: Record<string, [number, number, string]> = {
  letter: [279.4, 215.9, 'Letter, landscape'],
  a4: [297, 210, 'A4, landscape'],
  tabloid: [431.8, 279.4, 'Tabloid, landscape'],
  a3: [420, 297, 'A3, landscape'],
};
const LOOK: Record<
  Look,
  { name: string; bg: string; ink: string; soft: string; grid?: string; vt: [string, string, string]; mark: string }
> = {
  clean: {
    name: 'Clean',
    bg: '#ffffff',
    ink: '#141414',
    soft: '#555555',
    vt: ['#ffffff', '#b3261e', '#b3261e'],
    mark: '#141414',
  },
  blueprint: {
    name: 'Blueprint',
    bg: '#17457d',
    ink: '#eef5ff',
    soft: '#b8cdec',
    grid: '#2a5a95',
    vt: ['#17457d', '#ffd166', '#ffd166'],
    mark: '#eef5ff',
  },
  service: {
    name: 'Service sheet',
    bg: '#f4eddc',
    ink: '#2a2119',
    soft: '#6b5b4a',
    vt: ['#2a2119', '#2a2119', '#f4eddc'],
    mark: '#2a2119',
  },
};
const settings = {
  look: 'clean' as Look,
  paper: 'letter',
  title: '',
  by: '',
  rev: 'A',
  volts: true,
  sock: true,
  notes: '',
};

/** The schematic laid out on paper with a title block, as SVG; volts prints net voltages. */
export function sheetSvg(circuit: Circuit, name: string, volts: Map<string, string> | undefined, o = settings): string {
  const [W, H] = PAPER[o.paper],
    L = LOOK[o.look],
    m = 10,
    tb = { w: 128, h: 30 },
    { svg, box } = ink(circuit, { volts: o.volts ? volts : undefined, sock: o.sock });
  const aw = W - 2 * m - 4,
    ah = H - 2 * m - tb.h - 8,
    bw = box[2] - box[0],
    bh = box[3] - box[1],
    k = Math.min(aw / bw, ah / bh, 0.75),
    ox = m + 2 + (aw - bw * k) / 2 - box[0] * k,
    oy = m + 2 + (ah - bh * k) / 2 - box[1] * k;
  const date = new Date().toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }),
    tx = W - m - tb.w,
    ty = H - m - tb.h,
    title = o.title || name;
  const grid = L.grid
    ? `<g stroke="${L.grid}" stroke-width=".25">${Array.from({ length: Math.floor(W / 10) }, (_, i) => `<path d="M${i * 10} 0V${H}"/>`).join('')}${Array.from({ length: Math.floor(H / 10) }, (_, i) => `<path d="M0 ${i * 10}H${W}"/>`).join('')}</g>`
    : '';
  const zones =
    Array.from(
      { length: 6 },
      (_, i) => `<text x="${m + ((W - 2 * m) * (i + 0.5)) / 6}" y="${m - 2.6}" class="z">${i + 1}</text>`,
    ).join('') +
    Array.from(
      { length: 4 },
      (_, i) => `<text x="${m - 4.4}" y="${m + ((H - 2 * m) * (i + 0.5)) / 4 + 1.2}" class="z">${'ABCD'[i]}</text>`,
    ).join('');
  const cell = (x: number, y: number, w: number, lab: string, val: string, big = false) =>
    `<text x="${x + 2}" y="${y + 4}" class="tl">${esc(lab)}</text><text x="${x + 2}" y="${y + (big ? 12.5 : 10.5)}" class="${big ? 'tt' : 'tv'}">${esc(val.slice(0, Math.floor(w / (big ? 2.6 : 1.9))))}</text>`;
  const notes =
    (o.volts && volts ? 'Voltages are simulated DC to ground, no signal. ' : '') +
    (o.sock ? 'Small numbers are tube socket pins. ' : '') +
    o.notes;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" font-family="Lexend, 'Lexend Variable', Arial, sans-serif"><style>
  .sym{stroke:${L.ink};stroke-width:.17;fill:none;stroke-linecap:round;stroke-linejoin:round}.sym.dash{stroke-dasharray:.45 .3}.hit{fill:none}.wl{stroke:${L.ink};stroke-width:1.3;fill:none;stroke-linejoin:round}.dot{fill:${L.ink}}
  text{fill:${L.ink};font-size:9px;font-weight:600}text.val{font-weight:400;fill:${L.soft}}.sn{font-size:5.6px;font-weight:500;fill:${L.soft}}.vt rect{fill:${L.vt[0]};stroke:${L.vt[1]};stroke-width:.7}.vt text{fill:${L.vt[2]};font-size:8px;font-weight:600}
  .z{font-size:3.2px;fill:${L.soft};text-anchor:middle;font-weight:500}.tl{font-size:2.3px;fill:${L.soft};font-weight:500}.tv{font-size:3.6px;fill:${L.ink};font-weight:500}.tt{font-size:5.4px;fill:${L.ink};font-weight:700}.nt{font-size:2.5px;fill:${L.soft};font-weight:400}</style>
  <rect width="${W}" height="${H}" fill="${L.bg}"/>${grid}<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="${L.mark}" stroke-width="${o.look === 'service' ? 0.7 : 0.45}"/>${o.look === 'service' ? `<rect x="${m + 1.2}" y="${m + 1.2}" width="${W - 2 * m - 2.4}" height="${H - 2 * m - 2.4}" fill="none" stroke="${L.mark}" stroke-width=".25"/>` : ''}${zones}
  <g transform="translate(${ox} ${oy}) scale(${k})">${svg}</g>
  <g stroke="${L.mark}" stroke-width=".35" fill="none"><rect x="${tx}" y="${ty}" width="${tb.w}" height="${tb.h}" fill="${L.bg}"/><path d="M${tx} ${ty + 15}H${tx + tb.w}M${tx + 58} ${ty + 15}V${ty + tb.h}M${tx + 88} ${ty + 15}V${ty + tb.h}M${tx + 108} ${ty + 15}V${ty + tb.h}"/></g>
  ${cell(tx, ty, tb.w, 'Title', title, true)}${cell(tx, ty + 15, 58, 'Drawn by', o.by || '—')}${cell(tx + 58, ty + 15, 30, 'Date', date)}${cell(tx + 88, ty + 15, 20, 'Revision', o.rev || '—')}${cell(tx + 108, ty + 15, 20, 'Sheet', '1 of 1')}
  ${notes.trim() ? `<text x="${m + 3}" y="${H - m - 3}" class="nt">${esc(notes.trim())}</text>` : ''}<text x="${tx + tb.w}" y="${ty - 1.6}" class="nt" text-anchor="end">FurForm Circuit</text></svg>`;
}

/** Opens the print window for the schematic. */
export async function printSheet(circuit: Circuit, name: string) {
  settings.title ||= name;
  let volts: Map<string, string> | undefined;
  const dialog = cdlg(
    'Print the schematic',
    'psheet',
    `<div class="opts"><label><span>Look</span><select data-o="look">${Object.entries(LOOK)
      .map(([k, v]) => `<option value="${k}">${v.name}</option>`)
      .join('')}</select></label><label><span>Paper</span><select data-o="paper">${Object.entries(PAPER)
      .map(([k, v]) => `<option value="${k}">${v[2]}</option>`)
      .join('')}</select></label>
    <label><span>Title</span><input data-o="title" spellcheck="false"></label><label><span>Drawn by</span><input data-o="by" spellcheck="false"></label><label><span>Revision</span><input data-o="rev" spellcheck="false" size="4"></label><label class="chk"><input type="checkbox" data-o="volts"> Voltages at each node</label><label class="chk"><input type="checkbox" data-o="sock"> Socket pin numbers</label><label class="wide"><span>Note on the sheet</span><input data-o="notes" spellcheck="false" placeholder="Optional"></label></div><div class="paper"></div>`,
    `<button class="tb" data-print>${icon('print')}Print or save PDF</button><button class="tb" data-svg>Save SVG</button>`,
  );
  for (const i of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-o]')) {
    const k = i.dataset.o as keyof typeof settings;
    if (i instanceof HTMLInputElement && i.type === 'checkbox') i.checked = !!settings[k];
    else i.value = String(settings[k]);
  }
  const draw = () => {
    dialog.querySelector('.paper')!.innerHTML = sheetSvg(circuit, name, volts);
  };
  dialog.addEventListener('input', e => {
    const input = e.target as HTMLInputElement;
    const k = input.dataset.o as keyof typeof settings;
    if (!k) return;
    (settings as any)[k] = input.type === 'checkbox' ? input.checked : input.value;
    draw();
  });
  dialog.addEventListener('change', e => {
    const select = e.target as HTMLSelectElement;
    const k = select.dataset.o as keyof typeof settings;
    if (k && select.tagName === 'SELECT') {
      (settings as any)[k] = select.value;
      draw();
    }
  });
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const svg = sheetSvg(circuit, name, volts),
      [W, H] = PAPER[settings.paper];
    if (b.dataset.svg !== undefined)
      saveText(`${safeName(settings.title || name)} schematic.svg`, svg, 'image/svg+xml');
    else if (b.dataset.print !== undefined)
      printHtml(
        `<!doctype html><html><head><meta charset="utf-8"><title>${esc(settings.title || name)}</title><style>@page{size:${W}mm ${H}mm;margin:0}html,body{margin:0;padding:0}svg{display:block;width:${W}mm;height:${H}mm}</style></head><body>${svg}</body></html>`,
      );
  });
  draw();
  try {
    const r = await simOp(circuit);
    if (r?.op.ok) {
      volts = r.check.volts;
      draw();
    }
  } catch {
    /* sheet without voltages */
  }
}
