// Circuit files: saving and opening, importing netlists from other programs, and a picture to trace under the sheet.
import { kindsUsed, emptyCircuit, useKinds } from '../../shared/circuit';
import { circuitStore } from '../cstore';
import { refresh, setView } from '../schematic';
import { toast } from '../tools';
import { netlistText } from './inspector';
import { currentCircuit, put } from './common';
import { fitSheet, hint, paintPalette } from './sheet';
import { editor } from './state';
import { esc } from '../schem';

// ---------- files ----------
export function download(name: string, text: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const safe = (s: string) => s.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'circuit';
export async function openFile(f: File) {
  try {
    const j = JSON.parse(await f.text()),
      c = j.circuit ?? j;
    if (!Array.isArray(c.parts) || !Array.isArray(c.wires)) throw new Error();
    useKinds(c.kinds);
    paintPalette();
    circuitStore.load(c, j.name ?? f.name.replace(/(\.kkcircuit)?\.json$/i, ''));
    editor.sel = null;
    editor.fitted3d = false;
    editor.fittedSheet = false;
    setView(editor.view);
    toast(`Opened ${circuitStore.name}.`);
  } catch {
    toast("That file isn't a FurForm circuit.", 'bad');
  }
}
export function fileAct(a: string) {
  if (a === 'new') {
    if (
      currentCircuit().parts.length &&
      !confirm('Start a new, empty circuit? Save this one first if you want to keep it.')
    )
      return;
    circuitStore.load(emptyCircuit(), 'My circuit');
    editor.sel = null;
    editor.fitted3d = false;
    toast('New circuit.');
  } else if (a === 'save') {
    download(
      `${safe(circuitStore.name)}.kkcircuit.json`,
      JSON.stringify(
        {
          furform: 'circuit',
          v: 1,
          name: circuitStore.name,
          circuit: { ...currentCircuit(), kinds: kindsUsed(currentCircuit()) },
        },
        null,
        1,
      ),
    );
    toast('Circuit saved as a file.');
  } else if (a === 'open') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void openFile(f);
    };
    input.click();
  } else if (a === 'cir')
    void import('../simclient')
      .then(async m => {
        const sp = await m.simSpice(
          { ...currentCircuit(), kinds: kindsUsed(currentCircuit()) },
          { analysis: '.op', title: circuitStore.name },
        );
        download(`${safe(circuitStore.name)}.cir`, sp.text, 'text/plain');
      })
      .catch(() => download(`${safe(circuitStore.name)}.cir`, netlistText(), 'text/plain'));
  else if (a === 'import' || a === 'under') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = a === 'import' ? '.kicad_sch,.cir,.net,.sp,.spi,.spice,.ckt,.txt' : 'image/*';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void (a === 'import' ? importNet(f) : placeUnder(f));
    };
    input.click();
  } else if (a === 'specs') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void loadSpecTable(f);
    };
    input.click();
  } else if (a === 'models') {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.lib,.mod,.model,.sub,.cir,.txt,.301,.csv,text/csv';
    input.onchange = () => {
      if (input.files?.length) void loadModelFiles([...input.files]);
    };
    input.click();
  } else if (a === 'mem') {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.bin,.hex,.rom,.csv,text/csv';
    input.onchange = () => {
      if (input.files?.length) void loadMemoryImages([...input.files]);
    };
    input.click();
  } else if (a === 'vals') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void loadPartValues(f);
    };
    input.click();
  } else if (a === 'pns') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void loadPartNumbers(f);
    };
    input.click();
  } else if (a === 'pins') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void loadPinTable(f);
    };
    input.click();
  }
}
/** Loads a data-sheet table (part, quantity, condition, min, typical, max, unit, label, source) into the part library:
 *  every part it gives the simulator values for, with each value's source. */
export async function loadSpecTable(f: File) {
  try {
    const { readSpecs, readValueTable, specLibrary } = await import('../../shared/specs'),
      { DEFS } = await import('../../shared/partdata'),
      { mergePartLib } = await import('../simclient'),
      text = await f.text();
    // a filled value table (kind, part, value key, value, unit, label, source) goes in as it is
    if (/^[^\n]*\bvalue key\b/i.test(text)) {
      const v = readValueTable(text, DEFS as never);
      if (v.used) {
        mergePartLib(v.lib);
        circuitStore.set({ ...circuitStore.c });
      }
      toast(v.used ? `Added ${v.used} value${v.used > 1 ? 's' : ''} to your library${v.skipped.length ? `; ${v.skipped.length} row${v.skipped.length > 1 ? 's' : ''} not used (marked not available, or not a value FurForm takes)` : ''}.` : 'Nothing in that table is a value the simulator uses.');
      return;
    }
    const r = specLibrary(readSpecs(text));
    mergePartLib(r.lib);
    circuitStore.set({ ...circuitStore.c });
    toast(
      r.values
        ? `Added ${r.values} value${r.values > 1 ? 's' : ''} for ${r.parts} part${r.parts > 1 ? 's' : ''} to your library${r.unused.length ? `; ${r.unused.length} part${r.unused.length > 1 ? 's' : ''} in it give${r.unused.length > 1 ? '' : 's'} nothing the simulator uses yet` : ''}.`
        : 'Nothing in that table is a value the simulator uses.',
    );
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
}
/** Loads makers' model files into the part library. A CSV among them is read as the links table (part, model name
 *  inside, file, sha256) that says which model is which part; without one each file files under its own name. */
export async function loadModelFiles(fs: File[]) {
  try {
    const { modelLibrary, readModelLinks, sha256 } = await import('../../shared/modelfiles'),
      { mergePartLib } = await import('../simclient');
    const table = fs.find(f => /\.csv$/i.test(f.name)),
      links = table ? readModelLinks(await table.text()) : [];
    const files = await Promise.all(
      fs
        .filter(f => f !== table)
        .map(async f => {
          const buf = await f.arrayBuffer();
          return { name: f.name, text: new TextDecoder('latin1').decode(buf), sha256: await sha256(buf) };
        }),
    );
    const r = modelLibrary(files, links);
    if (r.filed.length) {
      mergePartLib(r.lib);
      circuitStore.set({ ...circuitStore.c });
    }
    const done = r.filed.length ? `Added ${r.filed.length} maker model${r.filed.length > 1 ? 's' : ''} to your library.` : 'No model in those files was added.';
    if (!r.problems.length) toast(done);
    else {
      const { cdlg } = await import('../cdialog'),
        { esc } = await import('../schem');
      cdlg('Maker models', 'irep', `<p>${esc(done)}</p><h4>Not used</h4><ul>${r.problems.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    }
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
}
/** Loads memory images into ROM chips: the image files with a table (chip, image file, sha256, offset range). */
export async function loadMemoryImages(fs: File[]) {
  const { applyMemoryImages } = await import('../../shared/pintables'),
    { sha256 } = await import('../../shared/modelfiles');
  const table = fs.find(f => /\.csv$/i.test(f.name));
  if (!table) return toast('Add the table that says which image goes in which chip (a CSV file) with the images.', 'bad');
  const files = await Promise.all(
    fs
      .filter(f => f !== table)
      .map(async f => {
        const buf = await f.arrayBuffer();
        return { name: f.name, bytes: new Uint8Array(buf), sha256: await sha256(buf) };
      }),
  );
  const r = applyMemoryImages(currentCircuit(), await table.text(), files);
  if (r.set.length) put(r.c);
  const done = r.set.length ? `${r.set.length} chip${r.set.length > 1 ? 's' : ''} now hold${r.set.length > 1 ? '' : 's'} ${r.set.length > 1 ? 'their' : 'its'} memory image: ${r.set.join(', ')}.` : 'No chip in this circuit took an image.';
  toast(r.problems.length ? `${done} ${r.problems.join(' ')}` : done, r.problems.length ? 'bad' : undefined);
}
/** Loads values for parts by reference (SELECT parts and the like): reference, value. */
export async function loadPartValues(f: File) {
  const { applyPartValues } = await import('../../shared/pintables'),
    r = applyPartValues(currentCircuit(), await f.text());
  if (r.set.length) put(r.c);
  toast(r.set.length ? `${r.set.length} part${r.set.length > 1 ? 's' : ''} took ${r.set.length > 1 ? 'their' : 'its'} value: ${r.set.join(', ')}.` : 'No part in this circuit is in that table.');
}
/** Loads a part-number table (value, part number, optionally symbol): parts with that value look up their data by
 *  that part number. */
export async function loadPartNumbers(f: File) {
  const { applyPartNumbers } = await import('../../shared/pintables'),
    r = applyPartNumbers(currentCircuit(), await f.text());
  if (r.problems.length) return toast(r.problems.join('; '), 'bad');
  if (r.set) put(r.c);
  toast(r.set ? `${r.set} part${r.set > 1 ? 's' : ''} now look${r.set > 1 ? '' : 's'} up ${r.set > 1 ? 'their' : 'its'} data by part number.` : 'No part in this circuit has a value that table names.');
}
/** Loads a pin table for switches (reference, position, pins joined) into the circuit, and says what it did. */
export async function loadPinTable(f: File) {
  const { applyPinTable } = await import('../../shared/pintables'),
    r = applyPinTable(currentCircuit(), await f.text(), f.name);
  if (r.applied.length) put(r.c);
  const done = r.applied.length
    ? `${r.applied.length} switch${r.applied.length > 1 ? 'es' : ''} now ${r.applied.length > 1 ? 'have their' : 'has its'} pin table: ${r.applied.join(', ')}.`
    : 'No switch took a pin table from that file.';
  if (!r.problems.length) toast(done);
  else {
    const { cdlg } = await import('../cdialog'),
      { esc } = await import('../schem');
    cdlg(
      'Pin tables',
      'irep',
      `<p>${esc(done)}</p><h4>Not used</h4><ul>${r.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`,
      '',
    );
  }
}
export async function importNet(f: File) {
  try {
    const { importNetlist } = await import('../../shared/netimport'),
      { tubeInfo } = await import('../circuit3d/catalog');
    const isTube = (n: string) => {
      const t = tubeInfo(n);
      if (!t) return null;
      return /^(T|TT|NUV|DT|DDT)$/.test(t.st)
        ? ('triode' as const)
        : /^(P|BT|TP|DDP)$/.test(t.st)
          ? ('pentode' as const)
          : /^(D|DD)$/.test(t.st)
            ? ('tdiode' as const)
            : null;
    };
    const r = importNetlist(await f.text(), isTube);
    if (!r.c.parts.length) {
      toast(r.warn[0] ?? 'No parts found in that file.', 'bad');
      return;
    }
    if (
      currentCircuit().parts.length &&
      !confirm(`Replace the current circuit with ${f.name}? Save it first if you want to keep it.`)
    )
      return;
    circuitStore.load({ ...r.c, board: currentCircuit().board }, f.name.replace(/\.\w+$/, ''));
    editor.sel = null;
    editor.fitted3d = false;
    editor.fittedSheet = false;
    setView(editor.view);
    if (r.report) {
      const { showImportReport } = await import('../importreport'),
        { tubeNames } = await import('../circuit3d/catalog');
      showImportReport(r.report, f.name, r.warn, tubeNames('triode'), (ref, value) => {
        const c = currentCircuit();
        put({ ...c, parts: c.parts.map(q => (q.ref === ref ? { ...q, value } : q)) });
      });
      return;
    }
    toast(
      `Read ${r.c.parts.filter(part => part.kind !== 'gnd').length} parts from the ${r.from}.${r.warn.length ? ' ' + r.warn.slice(0, 3).join(' ') + (r.warn.length > 3 ? ` And ${r.warn.length - 3} more notes.` : '') : ''} The layout is a starting point: drag parts to tidy it.`,
    );
  } catch (e) {
    toast(`Couldn't read that netlist: ${(e as Error).message}`, 'bad');
  }
}
export async function placeUnder(f: File) {
  try {
    const url = URL.createObjectURL(f),
      img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 2400 / Math.max(img.width, img.height)),
      canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * k);
    canvas.height = Math.round(img.height * k);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const src = canvas.toDataURL('image/jpeg', 0.85),
      circuit = currentCircuit(),
      w = 120,
      h = (w * canvas.height) / canvas.width;
    put({ ...circuit, under: { src, x: -w / 2, y: -h / 2, w, h, op: 0.45, name: f.name } });
    editor.fittedSheet = false;
    setView(editor.view === '3d' ? 'both' : editor.view);
    requestAnimationFrame(() => fitSheet());
    editor.sel = null;
    refresh();
    toast('Picture placed under the sheet. Size and fade it on the right, then draw over it.');
  } catch {
    toast("That picture couldn't be read.", 'bad');
  }
}
export function underAct(a: string) {
  const circuit = currentCircuit();
  if (!circuit.under) return;
  if (a === 'move') {
    editor.movingUnder = !editor.movingUnder;
    editor.probing = null;
    hint();
    refresh();
  } else if (a === 'lock') put({ ...circuit, under: { ...circuit.under, lock: !circuit.under.lock } });
  else if (a === 'del') {
    if (confirm('Remove the picture from under the sheet?')) {
      editor.movingUnder = false;
      put({ ...circuit, under: undefined });
    }
  } else if (a === 'hide') {
    editor.underHidden = !editor.underHidden;
    refresh();
  }
}
export function underInsp() {
  const u = currentCircuit().under;
  if (!u) return '';
  return `<h4>Tracing picture</h4><p class="note">${esc(u.name ?? 'Picture')}. Place parts over its symbols, then wire them; the picture itself isn't part of the circuit.</p><label class="knob"><span>Fade</span><input type="range" min="5" max="100" value="${Math.round(u.op * 100)}" data-uo="op"></label><label class="knob"><span>Size</span><input type="range" min="20" max="600" value="${Math.round(u.w)}" data-uo="w"></label><div class="row"><button class="tb${editor.movingUnder ? ' on' : ''}" data-ul="move">${editor.movingUnder ? 'Done moving' : 'Move it'}</button><button class="tb" data-ul="hide">${editor.underHidden ? 'Show' : 'Hide'}</button><button class="tb bad" data-ul="del">Remove</button></div>`;
}
