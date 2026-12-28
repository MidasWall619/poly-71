// Named sizes (parameters): "width = 40", "lid = width/2 + 1". Every box that takes a number understands them, and
// sketch sizes typed with a name stay tied to it: change the name's value and every sketch using it follows.
import { setNames, validName } from '../shared/expr';
import type { Doc, Node } from '../shared/types';
import { namedValues, relinkSketch, type Named } from './sketch/names';
import { docStore, fmt, UNIT_MM } from './store';
export { namedValues, relinkSketch, linkedValue, type Named } from './sketch/names';
import { icon } from './icons';
import { toast } from './tools';

/** The design's named sizes, worked out (mm). */
export const docNames = (doc: Doc = docStore.doc) =>
  namedValues(doc.params ?? [], UNIT_MM[doc.units]).values;

// every number box looks up the design's names
setNames(() => docNames());

/** The design with every sketch's linked sizes brought up to date. Counts sketches that couldn't follow. */
export function relinkDoc(doc: Doc): { doc: Doc; failed: number } {
  const names = docNames(doc);
  let failed = 0;
  const walk = (nodes: Node[]): Node[] =>
    nodes.map(n => {
      let out = n;
      if (n.type === 'sketch' && n.params.constraints?.some((c: any) => c.x)) {
        const r = relinkSketch(n.params.entities, n.params.constraints, names, UNIT_MM[doc.units]);
        if (r.failed) failed++;
        if (r.changed) out = { ...n, params: { ...n.params, entities: r.ents, constraints: r.rules } };
      }
      if (n.children) {
        const kids = walk(n.children);
        if (kids.some((k, i) => k !== n.children![i])) out = { ...out, children: kids };
      }
      return out;
    });
  return { doc: { ...doc, nodes: walk(doc.nodes) }, failed };
}

/** Changes the design's named sizes and brings every linked sketch along. */
export function setNamed(list: Named[], then?: () => void) {
  const r = relinkDoc({ ...docStore.doc, params: list });
  docStore.set(r.doc);
  if (r.failed)
    toast(`${r.failed} sketch${r.failed === 1 ? '' : 'es'} couldn't follow: the new size fights its rules.`, 'bad');
  then?.();
}

/** Opens the list of named sizes for adding, changing and removing them. */
export function namedSizes(onChange?: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'named';
  document.body.append(dialog);
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => dialog.remove();
  const units = docStore.doc.units;
  const draw = () => {
    const list = docStore.doc.params ?? [],
      { values, bad } = namedValues(list, UNIT_MM[units]);
    dialog.innerHTML =
      `<header><h2 style="flex:1">Named sizes</h2><button class="ib" data-x aria-label="Close">${icon('x')}</button></header>` +
      `<p class="say">Use a name anywhere you type a size: <b>width/2</b>, <b>lid + 3mm</b>. Sketch sizes typed with a name follow it when it changes.</p>` +
      `<table><thead><tr><th>Name</th><th>Equals</th><th>Comes to</th><th></th></tr></thead><tbody>` +
      list
        .map(
          (n, i) =>
            `<tr data-i="${i}"><td><input data-f="name" value="${n.name}" aria-label="Name" spellcheck="false"></td><td><input data-f="expr" value="${n.expr.replace(/"/g, '&quot;')}" aria-label="Equals" spellcheck="false"></td><td class="${bad[n.name] ? 'bad' : ''}">${bad[n.name] ?? `${fmt(values[n.name.toLowerCase()])} ${units}`}</td><td><button class="ib" data-del="${i}" aria-label="Remove ${n.name}">${icon('trash')}</button></td></tr>`,
        )
        .join('') +
      `</tbody></table><form class="add"><input name="name" placeholder="Name, like width" aria-label="New name" spellcheck="false"><input name="expr" placeholder="40" aria-label="New value" spellcheck="false"><button class="tb hot">Add</button></form>`;
  };
  const save = (list: Named[]) => {
    setNamed(list, onChange);
    draw();
  };
  dialog.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-x]')) dialog.close();
    const del = t.closest<HTMLElement>('[data-del]');
    if (del) save((docStore.doc.params ?? []).filter((_, i) => i !== +del.dataset.del!));
  });
  dialog.addEventListener('change', e => {
    const input = e.target as HTMLInputElement,
      row = input.closest<HTMLElement>('tr[data-i]');
    if (!row) return;
    const list = [...(docStore.doc.params ?? [])],
      i = +row.dataset.i!,
      f = input.dataset.f as 'name' | 'expr',
      v = input.value.trim();
    if (f === 'name' && (!validName(v) || list.some((n, j) => j !== i && n.name.toLowerCase() === v.toLowerCase()))) {
      toast(
        validName(v) ? 'That name is taken.' : 'A name starts with a letter and has only letters, digits and _.',
        'bad',
      );
      draw();
      return;
    }
    list[i] = { ...list[i], [f]: v };
    save(list);
  });
  dialog.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement,
      name = (f.elements.namedItem('name') as HTMLInputElement).value.trim(),
      expr = (f.elements.namedItem('expr') as HTMLInputElement).value.trim();
    const list = docStore.doc.params ?? [];
    if (!validName(name)) return toast('A name starts with a letter and has only letters, digits and _.', 'bad');
    if (list.some(n => n.name.toLowerCase() === name.toLowerCase())) return toast('That name is taken.', 'bad');
    if (!expr) return toast('Give it a value, like 40.', 'bad');
    save([...list, { name, expr }]);
    dialog.querySelector<HTMLInputElement>('form.add input')?.focus();
  });
  draw();
  dialog.showModal();
}
