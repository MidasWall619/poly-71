// Your own parts: a name, pins, how it behaves in the simulator and a simple 3D shape. Kept on this machine, and copied
// into any circuit file that uses one, so the file opens the same anywhere.
import { MYK, useKinds, KIND, PALETTE, type MyKind } from '../shared/circuit';
import { esc } from './schem';
import { cdlg } from './cdialog';
import { toast } from './tools';

const KEY = 'kittykad.myparts.v1';
/** Registers the person's own part kinds from this machine. */
export function loadMyParts() {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    useKinds(k);
  } catch {
    /* storage blocked or empty */
  }
}
const store = () => {
  const o: Record<string, MyKind> = {};
  try {
    Object.assign(o, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    /* none */
  }
  return o;
};
const keep = (o: Record<string, MyKind>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    toast("Couldn't save your parts on this machine.", 'bad');
  }
};
const ACTS: [MyKind['acts'], string][] = [
  ['none', 'Nothing (layout only)'],
  ['res', 'A resistor between the first two pins'],
  ['cap', 'A capacitor between the first two pins'],
  ['ind', 'An inductor between the first two pins'],
  ['diode', 'A diode, first pin the anode'],
  ['lamp', 'A lamp'],
  ['fuse', 'A fuse'],
  ['sw', 'A switch'],
];
const SHAPES: [MyKind['shape'], string][] = [
  ['box', 'Block'],
  ['cyl', 'Cylinder'],
  ['can', 'Metal can'],
  ['disc', 'Disc'],
];
const blank = (): MyKind => ({
  name: '',
  pre: 'U',
  val: '',
  pins: ['1', '2'],
  acts: 'none',
  shape: 'box',
  size: [12, 8, 10],
  color: '#5b6b8a',
  note: '',
});

/** Opens the window for making your own parts; changed runs after any change. */
export function myParts(changed: () => void) {
  let edit: string | null = null,
    cur = blank();
  const dialog = cdlg(
    'My parts',
    'myparts',
    `<div class="mp"><div class="list"></div><form class="opts" autocomplete="off"><label><span>Name</span><input data-m="name" required placeholder="Vibrator, say" spellcheck="false"></label><label><span>Reference letters</span><input data-m="pre" size="4" spellcheck="false"></label><label><span>Default value</span><input data-m="val" spellcheck="false"></label><label class="wide"><span>Pins, in order, separated by commas</span><input data-m="pins" spellcheck="false"></label>
    <label class="wide"><span>In the simulator it acts as</span><select data-m="acts">${ACTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label><span>3D shape</span><select data-m="shape">${SHAPES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label><span>Width, depth, height</span><input data-m="size" spellcheck="false" placeholder="12, 8, 10"><i>mm</i></label><label><span>Colour</span><input data-m="color" type="color"></label><label class="wide"><span>Note</span><input data-m="note" spellcheck="false" placeholder="Shown when the part is picked"></label>
    <div class="row wide"><button class="tb pri" data-save>Save part</button><button class="tb" data-new>New part</button><button class="tb bad" data-del hidden>Delete</button></div></form></div>`,
  );
  const fill = () => {
    for (const i of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-m]')) {
      const k = i.dataset.m as keyof MyKind,
        v = cur[k];
      i.value = Array.isArray(v) ? v.join(', ') : String(v ?? '');
    }
    (dialog.querySelector('[data-del]') as HTMLElement).hidden = !edit;
  };
  const list = () => {
    const all = store();
    dialog.querySelector('.list')!.innerHTML = Object.keys(all).length
      ? Object.entries(all)
          .map(
            ([id, k]) =>
              `<button data-pick="${id}" class="${id === edit ? 'on' : ''}"><b>${esc(k.name)}</b><span>${k.pins.length} pins, ${esc(ACTS.find(a => a[0] === k.acts)?.[1].toLowerCase() ?? '')}</span></button>`,
          )
          .join('')
      : '<p class="note">None yet. Fill in the form to make your first part. It appears at the end of the parts list on the left.</p>';
  };
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const q = b.dataset;
    if (q.pick) {
      edit = q.pick;
      cur = { ...store()[q.pick] };
      fill();
      list();
    } else if (q.new !== undefined) {
      e.preventDefault();
      edit = null;
      cur = blank();
      fill();
      list();
    } else if (q.del !== undefined) {
      e.preventDefault();
      if (!edit || !confirm(`Delete ${cur.name}? Circuits that use it keep their own copy.`)) return;
      const all = store();
      delete all[edit];
      keep(all);
      const i = PALETTE.indexOf(edit);
      if (i >= 0) PALETTE.splice(i, 1);
      edit = null;
      cur = blank();
      fill();
      list();
      changed();
    } else if (q.save !== undefined) {
      e.preventDefault();
      for (const i of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-m]')) {
        const k = i.dataset.m!;
        (cur as any)[k] =
          k === 'pins'
            ? i.value
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
            : k === 'size'
              ? i.value
                  .split(/[,x×\s]+/)
                  .map(Number)
                  .filter(n => n > 0)
                  .concat([12, 8, 10])
                  .slice(0, 3)
              : i.value.trim();
      }
      cur.pins = [...new Set(cur.pins)].slice(0, 12);
      if (!cur.name) {
        toast('Give the part a name.');
        return;
      }
      if (cur.pins.length < 1) {
        toast('A part needs at least one pin.');
        return;
      }
      if (cur.acts !== 'none' && cur.pins.length < 2) {
        toast('That behaviour needs two pins.');
        return;
      }
      cur.pre =
        (cur.pre || 'U')
          .replace(/[^A-Za-z]/g, '')
          .slice(0, 3)
          .toUpperCase() || 'U';
      const all = store();
      let id =
        edit ??
        `my-${
          cur.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'part'
        }`;
      if (!edit) {
        let n = 2;
        const b0 = id;
        while (all[id] || KIND[id]) id = `${b0}-${n++}`;
      }
      all[id] = cur;
      keep(all);
      useKinds({ [id]: cur });
      edit = id;
      list();
      fill();
      changed();
      toast(`${cur.name} saved. It's at the end of the parts list.`);
    }
  });
  fill();
  list();
  void MYK;
}
