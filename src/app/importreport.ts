// The import report: what a design file held, what came in, what the simulator will use, and what it leaves out.
// Nothing an import can't handle is skipped quietly: every part is listed, with the reason for any it can't simulate.
import type { ImportReport } from '../shared/netimport';
import { cdlg, saveText, safeName } from './cdialog';
import { esc } from './schem';

const csvq = (s: string | number) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
const fmtNum = (v: number) => {
  const a = Math.abs(v);
  for (const [k, u] of [
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
    [1e-12, 'p'],
  ] as [number, string][])
    if (a >= k * 0.999) return `${+(v / k).toPrecision(4)} ${u}`;
  return String(v);
};

/** The whole report as a CSV file: a summary, then one row per part, then the values and what they were read as. */
export function reportCsv(r: ImportReport, name: string, warn: string[]): string {
  const L: string[] = [
    `Import report,${csvq(name)}`,
    `Parts in the file,${r.file.parts}`,
    `Pins in the file,${r.file.pins}`,
    `Nets with two or more pins,${r.file.nets}`,
    `Simulated,${r.parts.filter(p => p.as === 'model').length}`,
    `Kept without a model (left out of simulation),${r.parts.filter(p => p.as === 'nomodel').length}`,
    `Places to connect (nothing to simulate),${r.parts.filter(p => p.as === 'point').length}`,
    `Pins joined by wires,${r.wired ?? ''}`,
    ...warn.map(w => `Note,${csvq(w)}`),
    '',
    'Reference,Value,Symbol,Pins,Status,Reason',
    ...r.parts.map(p =>
      [p.ref, p.value, p.sym, p.pins, { model: 'simulated', nomodel: 'no model', point: 'place to connect' }[p.as], p.why ?? '']
        .map(csvq)
        .join(','),
    ),
    '',
    'Reference,Value as written,Read as,Note',
    ...r.unread.map(u => [u.ref, u.value, 'not understood', u.why].map(csvq).join(',')),
    ...r.read.map(u => [u.ref, u.value, u.as, u.note ?? ''].map(csvq).join(',')),
  ];
  return L.join('\n') + '\n';
}

/** Shows the report after an import. setTube puts a tube type in a socket (every section with that reference). */
export function showImportReport(
  r: ImportReport,
  name: string,
  warn: string[],
  tubes: string[],
  setTube: (ref: string, value: string) => void,
) {
  const count = (as: string) => r.parts.filter(p => p.as === as).length,
    nomodel = r.parts.filter(p => p.as === 'nomodel'),
    bySym = new Map<string, { n: number; why: string; refs: string[]; value: string }>();
  for (const p of nomodel) {
    const k = `${p.sym}|${p.why ?? ''}`,
      e = bySym.get(k) ?? bySym.set(k, { n: 0, why: p.why ?? '', refs: [], value: p.value }).get(k)!;
    e.n++;
    if (e.refs.length < 8) e.refs.push(p.ref);
  }
  const groups = [...bySym].sort((a, b) => b[1].n - a[1].n);
  const body = `<p>${esc(name)} holds <b>${r.file.parts}</b> parts with <b>${r.file.pins}</b> pins on <b>${r.file.nets}</b> nets. Every part came in with all its pins.</p>
<table class="stab"><tbody>
<tr><td>Simulated</td><td>${count('model')}</td></tr>
<tr><td>Kept without a model: on the sheet with all their pins, left out of simulation, and named in every result</td><td>${count('nomodel')}</td></tr>
<tr><td>Places to connect (connectors, test points, holes): nothing in them to simulate</td><td>${count('point')}</td></tr>
<tr><td>Pins joined to another pin</td><td>${r.wired ?? '–'}</td></tr>
</tbody></table>
${warn.length ? `<ul class="warn">${warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
${
  r.sockets.length
    ? `<h4>Tube sockets: choose the tube in each</h4>${r.sockets
        .map(
          s =>
            `<label class="row"><span>${esc(s.ref)} (${esc(s.value)})</span><input data-sock="${esc(s.ref)}" list="irtubes" placeholder="12AX7 or 12AU7" spellcheck="false"></label>`,
        )
        .join('')}<datalist id="irtubes">${tubes.map(t => `<option value="${esc(t)}">`).join('')}</datalist><p class="note">You can change it later in the part's value.</p>`
    : ''
}
${
  r.unread.length
    ? `<h4>Values that aren't numbers</h4><p class="note">These parts need their value put in before a simulation can use them.</p><ul>${r.unread
        .map(u => `<li><b>${esc(u.ref)}</b> “${esc(u.value)}”: ${esc(u.why)}</li>`)
        .join('')}</ul>`
    : ''
}
${
  r.read.length
    ? `<details><summary>${r.read.length} values written with a rating, a material or a note, and what they were read as</summary><table class="stab"><tbody>${r.read
        .map(u => `<tr><td>${esc(u.ref)}</td><td>${esc(u.value)}</td><td>${fmtNum(u.as)}</td><td>${esc(u.note ?? '')}</td></tr>`)
        .join('')}</tbody></table></details>`
    : ''
}
${
  groups.length
    ? `${groups.some(([, g]) => /a switch/.test(g.why)) ? '<p class="note">A switch that needs its pin table can take one from a CSV file: File, Load pin tables for switches.</p>' : ''}<h4>Kept without a model</h4><table class="stab"><thead><tr><th>Symbol</th><th>How many</th><th>Why</th><th>For example</th></tr></thead><tbody>${groups
        .map(
          ([k, g]) =>
            `<tr><td>${esc(k.split('|')[0])}</td><td>${g.n}</td><td>${esc(g.why)}</td><td>${esc(g.refs.join(', '))}${g.n > g.refs.length ? ', …' : ''}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : ''
}`;
  const dlg = cdlg(
    'Import report',
    'irep',
    body,
    '<button class="tb" data-save>Save the report</button>',
  );
  dlg.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-save]'))
      saveText(`${safeName(name)} import report.csv`, reportCsv(r, name, warn), 'text/csv');
  });
  dlg.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.sock && t.value.trim()) setTube(t.dataset.sock, t.value.trim());
  });
  return dlg;
}
