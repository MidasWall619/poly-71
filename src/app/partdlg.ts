// Entering part data: the Data section of the inspector, the dialog an analysis opens when it is missing values, the fill-in sheet, and the room settings.
// Every value carries its source (a datasheet, a measurement). Nothing here supplies a number of its own.
import { KIND, type Circuit, type CPart } from '../shared/circuit';
import {
  DEFS,
  kindFor,
  libKey,
  pnKey,
  valueOf,
  sheet,
  readSheet,
  USE_NAME,
  MissingData,
  type Missing,
  type Def,
  type DataVal,
  type Use,
} from '../shared/partdata';
import { circuitStore } from './cstore';
import { cdlg, saveText, safeName } from './cdialog';
import { partLib, savePartLib, mergePartLib, needsFor, tubesFor, ctxFor } from './simclient';

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const ALL: Use[] = ['sim', 'sat', 'hum', 'noise', 'mc', 'rating', 'em'];
const fmt = (val: DataVal | undefined) => (val === undefined ? '' : String(val.v));
const parseIn = (def: Def, s: string): number | string | null => {
  const t = s.trim();
  if (!t) return null;
  if (def.text) return t;
  const n = Number(t.replace(',', '.'));
  return isFinite(n) ? n : null;
};
const usesText = (u: Use[]) => u.map(x => USE_NAME[x]).join(', ');

/** Writes one value: to this part only, or to the library for every part of this kind and value. */
type Scope = 'part' | 'lib' | 'kind';
const kindName = (part: CPart) => (KIND[part.kind]?.name ?? part.kind).toLowerCase();
function store(circuit: Circuit, part: CPart | null, key: string, val: DataVal | null, scope: Scope): Circuit {
  if (!part) {
    const lib = partLib(),
      e = { ...(lib['env|*'] ?? {}) };
    if (val) e[key] = val;
    else delete e[key];
    lib['env|*'] = e;
    savePartLib(lib);
    if (circuit.env?.[key]) {
      const env = { ...circuit.env };
      delete env[key];
      return { ...circuit, env };
    }
    return circuit;
  } // the room is yours, not one circuit's
  if (scope !== 'part') {
    const lib = partLib(),
      k = scope === 'kind' ? `${kindFor(part)}|*` : libKey(part),
      e = { ...(lib[k] ?? {}) };
    if (val) e[key] = val;
    else delete e[key];
    lib[k] = e;
    savePartLib(lib);
    return circuit;
  }
  return {
    ...circuit,
    parts: circuit.parts.map(q => {
      if (q.id !== part.id) return q;
      const d = { ...(q.data ?? {}) };
      if (val) d[key] = val;
      else delete d[key];
      return { ...q, data: d };
    }),
  };
}

/** The Data section for one part: every value it can carry, where each one comes from, and what uses it. */
export async function dataSection(host: HTMLElement, part: CPart) {
  const circuit = circuitStore.c,
    defs = DEFS[kindFor(part)];
  if (!defs?.length) {
    host.innerHTML = '';
    return;
  }
  const tubes = await tubesFor(circuit),
    ctx = ctxFor(circuit, tubes)(part),
    lib = partLib(),
    live = defs.filter(def => !def.when || def.when(part, ctx, k => valueOf(part, k, lib)));
  const rows = live
    .map(def => {
      const own = part.data?.[def.key],
        val = lib[libKey(part)]?.[def.key] ?? lib[pnKey(part)]?.[def.key],
        kindV = !val ? lib[`${kindFor(part)}|*`]?.[def.key] : undefined,
        v = own ?? val ?? kindV;
      return `<tr data-k="${def.key}"${v ? '' : ' class="empty"'}><th scope="row">${esc(def.label)}${def.unit ? ` <i>${esc(def.unit)}</i>` : ''}<small>${esc(usesText(def.uses))}</small></th><td>${def.key === 'model' ? `<textarea data-v rows="4" spellcheck="false" aria-label="${esc(def.label)}" placeholder="${def.optional ? 'optional' : 'needed'}">${esc(fmt(v))}</textarea><label class="tb file">Load model file<input type="file" data-mf hidden accept=".lib,.mod,.cir,.sub,.txt,.inc,.301,text/plain"></label>` : `<input data-v value="${esc(fmt(v))}" inputmode="${def.text ? 'text' : 'decimal'}" aria-label="${esc(def.label)}" placeholder="${def.zero ? `0 = ${esc(def.zero)}` : def.optional ? 'optional' : 'needed'}">`}</td><td><input data-s value="${esc(v?.src ?? '')}" placeholder="source" aria-label="Source for ${esc(def.label)}"></td><td><select data-scope aria-label="Applies to"><option value="lib"${own || kindV ? '' : ' selected'}>every ${esc(part.value)}</option><option value="kind"${kindV && !own ? ' selected' : ''}>every ${esc(kindName(part))}</option><option value="part"${own ? ' selected' : ''}>this ${esc(part.ref)} only</option></select></td></tr><tr class="where"><td colspan="4">${esc(def.where)}</td></tr>`;
    })
    .join('');
  const empty = live.filter(def => !valueOf(part, def.key, lib)).length;
  host.innerHTML = `<h4>Data${empty ? ` <span class="pdempty">${empty} empty</span>` : ''}</h4><p class="note">Values from your datasheets or measurements, each with its source. An analysis that needs an empty one won't run.</p><table class="pdata"><tbody>${rows}</tbody></table>`;
  {
    const srcs = [...new Set(live.map(def => valueOf(part, def.key, lib)?.src).filter(Boolean) as string[])];
    if (srcs.length) void import('./books').then(m => m.citeLinks(host, srcs));
  }
  host.onchange = e => {
    const tr = (e.target as HTMLElement).closest('tr[data-k]') as HTMLTableRowElement | null;
    if (!tr) return;
    // a model file: its text goes in the box, its name in the source if that's empty, then saves as if typed
    const mf = (e.target as HTMLElement).closest<HTMLInputElement>('[data-mf]');
    if (mf) {
      const f = mf.files?.[0];
      if (!f)
        return;
      void f.text().then(t => {
        tr.querySelector<HTMLTextAreaElement>('[data-v]')!.value = t;
        const si = tr.querySelector<HTMLInputElement>('[data-s]')!;
        if (!si.value.trim()) si.value = `${f.name}, the maker's model file`;
        tr.querySelector('[data-v]')!.dispatchEvent(new Event('change', { bubbles: true }));
      });
      return;
    }
    const def = live.find(def => def.key === tr.dataset.k)!,
      raw = tr.querySelector<HTMLInputElement>('[data-v]')!.value,
      src = tr.querySelector<HTMLInputElement>('[data-s]')!.value.trim(),
      scope = tr.querySelector<HTMLSelectElement>('[data-scope]')!.value as Scope,
      v = parseIn(def, raw);
    if (raw.trim() && v === null) {
      tr.querySelector<HTMLInputElement>('[data-v]')!.setCustomValidity('Enter a number');
      tr.querySelector<HTMLInputElement>('[data-v]')!.reportValidity();
      return;
    }
    tr.querySelector<HTMLInputElement>('[data-v]')!.setCustomValidity('');
    if (v !== null && !src) {
      tr.querySelector<HTMLInputElement>('[data-s]')!.focus();
      return;
    }
    // moving a value between this part and the library clears it from the other place
    let circuit = circuitStore.c;
    for (const o of ['part', 'lib', 'kind'] as Scope[])
      if (o !== scope) circuit = store(circuit, part, def.key, null, o);
    circuit = store(circuit, part, def.key, v === null ? null : { v, src }, scope);
    if (circuit !== circuitStore.c) circuitStore.set(circuit);
    else circuitStore.set({ ...circuitStore.c });
  };
}

let open: HTMLDialogElement | null = null;
/** The list of what an analysis is missing, ready to fill in. Saved values go to the library unless marked for one part. */
export function needDialog(list: Missing[], what: string, after?: () => void) {
  open?.close();
  const rows = list
    .map(
      (missing, i) =>
        `<tr data-i="${i}"><th scope="row">${missing.part ? `<b>${esc(missing.part.ref)}</b> ${esc(missing.part.value)}` : '<b>Room</b>'}</th><td>${esc(missing.def.label)}${missing.def.unit ? ` <i>${esc(missing.def.unit)}</i>` : ''}<small>${esc(missing.def.where)}</small></td><td><input data-v inputmode="${missing.def.text ? 'text' : 'decimal'}" aria-label="${esc(missing.def.label)}"${missing.def.zero ? ` placeholder="0 = ${esc(missing.def.zero)}"` : ''}></td><td><input data-s placeholder="source" aria-label="Source"></td><td>${missing.part ? `<select data-scope aria-label="Applies to"><option value="lib">every ${esc(missing.part.value)}</option><option value="kind">every ${esc(kindName(missing.part))}</option><option value="part">this ${esc(missing.part.ref)} only</option></select>` : ''}</td></tr>`,
    )
    .join('');
  const dialog = (open = cdlg(
    `${esc(what)} needs part data`,
    'needdata',
    `<p>${list.length} value${list.length > 1 ? 's' : ''} aren't filled in yet. Nothing is assumed, so this waits until they are. Each needs a source: the datasheet, the SPICE model, or your measurement.</p>
    <div class="ndscroll"><table class="needs"><thead><tr><th>Part</th><th>Value</th><th>Enter</th><th>Source</th><th>Applies to</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Or fill them in elsewhere: download the sheet, complete the value and source columns, and import it.</p>
    <div class="row"><button class="tb" data-csv>Download fill-in sheet</button><label class="tb file">Import filled sheet<input type="file" data-imp accept=".csv,.json,text/csv,application/json" hidden></label><span class="grow"></span><span class="ndmsg" role="status"></span><button class="tb pri" data-save>Save values</button></div>`,
  ));
  const msg = dialog.querySelector<HTMLElement>('.ndmsg')!;
  dialog.addEventListener('close', () => {
    if (open === dialog) open = null;
  });
  dialog
    .querySelector('[data-csv]')!
    .addEventListener('click', () =>
      saveText(`${safeName(circuitStore.name || 'circuit')} part data.csv`, sheet(list), 'text/csv'),
    );
  dialog.querySelector<HTMLInputElement>('[data-imp]')!.addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = importSheet(await f.text());
    msg.textContent = r;
    dialog.close();
    after?.();
  });
  dialog.querySelector('[data-save]')!.addEventListener('click', () => {
    let circuit = circuitStore.c,
      n = 0,
      bad = 0;
    dialog.querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach(tr => {
      const missing = list[+tr.dataset.i!],
        input = tr.querySelector<HTMLInputElement>('[data-v]')!,
        si = tr.querySelector<HTMLInputElement>('[data-s]')!,
        v = parseIn(missing.def, input.value),
        src = si.value.trim();
      input.removeAttribute('aria-invalid');
      si.removeAttribute('aria-invalid');
      if (!input.value.trim()) return;
      if (v === null) {
        input.setAttribute('aria-invalid', 'true');
        bad++;
        return;
      }
      if (!src) {
        si.setAttribute('aria-invalid', 'true');
        bad++;
        return;
      }
      circuit = store(
        circuit,
        missing.part ? (circuit.parts.find(part => part.id === missing.part!.id) ?? missing.part) : null,
        missing.def.key,
        { v, src },
        (tr.querySelector<HTMLSelectElement>('[data-scope]')?.value ?? 'lib') as Scope,
      );
      n++;
    });
    if (bad) {
      msg.textContent = `${bad} row${bad > 1 ? 's need' : ' needs'} a number and a source.`;
      return;
    }
    circuitStore.set({ ...circuit });
    msg.textContent = n ? `Saved ${n}.` : 'Nothing entered.';
    if (n) {
      dialog.close();
      after?.();
    }
  });
}

/** Imports a filled sheet into the library (room values into this circuit). Rows without a source are left out and counted. */
export function importSheet(text: string): string {
  const r = readSheet(text),
    n = Object.values(r.lib).reduce((a, e) => a + Object.keys(e).length, 0),
    ne = Object.keys(r.env).length;
  mergePartLib({ ...r.lib, ...(ne ? { 'env|*': r.env } : {}) });
  circuitStore.set({ ...circuitStore.c });
  return `Imported ${n + ne} value${n + ne === 1 ? '' : 's'}${r.skipped.length ? `; left out ${r.skipped.length} without a value or source` : ''}.`;
}

/** The whole circuit's sheet: every value any analysis could need, filled or not, so it can be completed in one go. */
export async function circuitSheet(circuit: Circuit) {
  const all = await needsFor(circuit, ALL);
  saveText(`${safeName(circuitStore.name || 'circuit')} part data.csv`, sheet(all), 'text/csv');
  return all.length;
}
/** How many values the circuit still needs, in all and for each use. */
export async function dataStatus(circuit: Circuit) {
  const list = await needsFor(circuit, ALL),
    by: Partial<Record<Use, number>> = {};
  for (const missing of list) for (const u of missing.uses) by[u] = (by[u] ?? 0) + 1;
  return { list, by };
}

/** Any analysis that refuses opens the list once; quiet refusals (the live operating point) only show in the status line. */
let lastSig = '';
/** If e is a MissingData refusal, opens the dialog to fill the values and returns true; after runs once they're in. */
export function onRefused(e: unknown, after?: () => void): boolean {
  if (!(e instanceof MissingData) && !(e as { list?: unknown })?.list) return false;
  const m = e as MissingData,
    sig = m.what + m.list.map(missing => `${missing.part?.id}.${missing.def.key}`).join();
  if (sig !== lastSig || !open) {
    lastSig = sig;
    needDialog(m.list, m.what, after);
  }
  return true;
}
/** The room: temperature, and how far the wiring sits above the chassis, for spectrum vision. */
export function roomDialog() {
  const room = { ...(partLib()['env|*'] ?? {}), ...(circuitStore.c.env ?? {}) },
    defs = DEFS.env;
  const dialog = cdlg(
    'Room',
    'needdata',
    `<p class="note">Your workshop, for every circuit: spectrum vision uses it for the thermal background and the wiring's fields.</p><table class="needs"><tbody>${defs.map(def => `<tr data-k="${def.key}"><th scope="row">${esc(def.label)} <i>${esc(def.unit)}</i><small>${esc(def.where)}</small></th><td><input data-v value="${esc(fmt(room[def.key]))}" inputmode="decimal" aria-label="${esc(def.label)}"></td><td><input data-s value="${esc(room[def.key]?.src ?? '')}" placeholder="source" aria-label="Source"></td></tr>`).join('')}</tbody></table><div class="row"><span class="grow"></span><button class="tb pri" data-save>Save</button></div>`,
  );
  dialog.querySelector('[data-save]')!.addEventListener('click', () => {
    let circuit = circuitStore.c;
    dialog.querySelectorAll<HTMLTableRowElement>('tr[data-k]').forEach(tr => {
      const def = defs.find(def => def.key === tr.dataset.k)!,
        v = parseIn(def, tr.querySelector<HTMLInputElement>('[data-v]')!.value),
        s = tr.querySelector<HTMLInputElement>('[data-s]')!.value.trim();
      circuit = store(circuit, null, def.key, v !== null && s ? { v, src: s } : null, 'part');
    });
    circuitStore.set(circuit);
    dialog.close();
  });
}
