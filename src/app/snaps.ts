// Snapshots: named versions saved inside the circuit, restored or compared side by side on the sheet and in 3D.
import type { Circuit, Snap } from '../shared/circuit';
import { ink, esc } from './schem';
import { plan } from './circuit3d';
import { Bench, type Shape } from './cview';
import { cdlg } from './cdialog';
import { icon } from './icons';
import { toast } from './tools';

const bare = (circuit: Circuit): Circuit => ({ ...circuit, snaps: undefined });
type Mark = Map<string, 'add' | 'chg' | 'del'>;
/** What changed between two versions of a circuit: parts and wires added, changed and removed. */
export function diff(circuit: Circuit, b: Circuit) {
  const A = new Map(circuit.parts.map(part => [part.id, part])),
    B = new Map(b.parts.map(part => [part.id, part])),
    left: Mark = new Map(),
    right: Mark = new Map(),
    lines: string[] = [];
  const name = (part: Circuit['parts'][number]) => `${part.ref}${part.unit ?? ''} ${part.value}`.trim();
  for (const [id, p] of A) {
    const part = B.get(id);
    if (!part) {
      if (p.kind !== 'gnd') {
        left.set(id, 'del');
        lines.push(`Removed ${name(p)}`);
      }
      continue;
    }
    const ch: string[] = [];
    if (p.value !== part.value) ch.push(`value ${p.value} → ${part.value}`);
    if (p.ref !== part.ref || p.unit !== part.unit)
      ch.push(`reference ${p.ref}${p.unit ?? ''} → ${part.ref}${part.unit ?? ''}`);
    if (p.kind !== part.kind) ch.push('kind');
    if ((p.knob ?? 0.5) !== (part.knob ?? 0.5))
      ch.push(`knob ${Math.round((p.knob ?? 0.5) * 100)}% → ${Math.round((part.knob ?? 0.5) * 100)}%`);
    if (Math.hypot(p.p3[0] - part.p3[0], p.p3[1] - part.p3[1]) > 0.5 || p.x !== part.x || p.y !== part.y)
      ch.push('moved');
    if (ch.length) {
      left.set(id, 'chg');
      right.set(id, 'chg');
      lines.push(`${name(part)}: ${ch.join(', ')}`);
    }
  }
  for (const [id, q] of B)
    if (!A.has(id) && q.kind !== 'gnd') {
      right.set(id, 'add');
      lines.push(`Added ${name(q)}`);
    }
  const key = (wire: Circuit['wires'][number]) =>
      [`${wire.a.part}.${wire.a.pin}`, `${wire.b.part}.${wire.b.pin}`].sort().join('|'),
    wa = new Set(circuit.wires.map(key)),
    wb = new Set(b.wires.map(key)),
    wadd = [...wb].filter(k => !wa.has(k)).length,
    wdel = [...wa].filter(k => !wb.has(k)).length;
  if (wadd) lines.push(`${wadd} wire${wadd > 1 ? 's' : ''} added`);
  if (wdel) lines.push(`${wdel} wire${wdel > 1 ? 's' : ''} removed`);
  if (circuit.board !== b.board) lines.push(`Board ${circuit.board} → ${b.board}`);
  return { left, right, lines };
}
const sheet = (circuit: Circuit, m: Mark) => {
  const { svg, box } = ink(circuit, { mark: m });
  return `<svg viewBox="${box[0]} ${box[1]} ${box[2] - box[0]} ${box[3] - box[1]}" class="cmpsheet">${svg}</svg>`;
};
const TINT = { add: '#2e9e4a', del: '#d23a2a', chg: '#e8a400' } as const;

/** Opens the snapshots window: save, restore and compare named versions. */
export function snapshots(circuit: Circuit, put: (c: Circuit) => void, name: string) {
  const dialog = cdlg(
    'Snapshots',
    'snaps',
    `<form class="row new"><input data-n placeholder="Name this version, like “before the tone stack”" spellcheck="false"><button class="tb pri">${icon('camera')}Save a snapshot</button></form><div class="slist"></div><p class="note">Snapshots are saved inside the circuit, so they travel with the circuit file.</p>`,
  );
  const cur = () => circuit;
  const list = () => {
    const s = cur().snaps ?? [];
    dialog.querySelector('.slist')!.innerHTML = s.length
      ? [...s]
          .reverse()
          .map(
            x =>
              `<div class="srow"><div><b>${esc(x.name)}</b><span>${new Date(x.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, ${x.c.parts.filter(part => part.kind !== 'gnd').length} parts</span></div><button class="tb" data-cmp="${x.id}">Compare with now</button><button class="tb" data-rest="${x.id}">Restore</button><button class="ib" data-del="${x.id}" aria-label="Delete ${esc(x.name)}">${icon('trash')}</button></div>`,
          )
          .join('')
      : '<p class="note">No snapshots yet.</p>';
  };
  dialog.querySelector('form')!.addEventListener('submit', e => {
    e.preventDefault();
    const input = dialog.querySelector<HTMLInputElement>('[data-n]')!,
      s: Snap = {
        id: Math.random().toString(36).slice(2, 10),
        name: input.value.trim() || `Version ${(circuit.snaps?.length ?? 0) + 1}`,
        at: new Date().toISOString(),
        c: bare(circuit),
      };
    circuit = { ...circuit, snaps: [...(circuit.snaps ?? []), s] };
    put(circuit);
    input.value = '';
    list();
    toast(`Snapshot “${s.name}” saved.`);
  });
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const q = b.dataset,
      s = circuit.snaps?.find(x => x.id === (q.cmp ?? q.rest ?? q.del));
    if (q.del && s) {
      if (!confirm(`Delete the snapshot “${s.name}”?`)) return;
      circuit = { ...circuit, snaps: circuit.snaps!.filter(x => x.id !== s.id) };
      put(circuit);
      list();
    } else if (q.rest && s) {
      if (
        !confirm(
          `Restore “${s.name}”? Take a snapshot of the current version first if you want to keep it. Undo also brings it back.`,
        )
      )
        return;
      circuit = { ...s.c, snaps: circuit.snaps };
      put(circuit);
      dialog.close();
      toast(`Restored “${s.name}”.`);
    } else if (q.cmp && s) {
      dialog.close();
      compare(s.c, bare(circuit), s.name, name);
    }
  });
  list();
}

/** Shows two versions side by side with their differences marked. */
export function compare(circuit: Circuit, b: Circuit, an: string, bn: string) {
  const { left, right, lines } = diff(circuit, b);
  const dialog = cdlg(
    `Compare: ${esc(an)} and now`,
    'compare',
    `<div class="tabs" role="tablist"><button role="tab" data-v="2d" class="on">Schematic</button><button role="tab" data-v="3d">3D</button></div><div class="cmp"><div><h4>${esc(an)}</h4><div class="pane" data-side="0">${sheet(circuit, left)}</div></div><div><h4>${esc(bn)}, now</h4><div class="pane" data-side="1">${sheet(b, right)}</div></div></div>
    <div class="key"><span><i style="background:${TINT.add}"></i>Added</span><span><i style="background:${TINT.chg}"></i>Changed</span><span><i style="background:${TINT.del}"></i>Removed</span></div><h4>What changed</h4>${lines.length ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p>Nothing: they are the same.</p>'}`,
  );
  let benches: Bench[] = [];
  const show3d = () => {
    const panes = [...dialog.querySelectorAll<HTMLElement>('.pane')];
    benches.forEach(x => x.dispose());
    benches = panes.map((el, i) => {
      el.innerHTML = '';
      const host = document.createElement('div');
      host.className = 'v3c';
      el.append(host);
      const bn = new Bench(host),
        c = i ? b : circuit,
        m = i ? right : left;
      bn.show(
        plan(c).map(
          item =>
            ({
              id: item.circ + '#' + item.piece,
              group: item.circ,
              key: item.key + (m.get(item.circ.replace(/^c:/, '')) ?? ''),
              origin: item.origin,
              color: m.get(item.circ) ? TINT[m.get(item.circ)!] : item.color,
              see: item.see,
              shine: item.shine,
              name: item.name,
              mesh: item.mesh,
            }) as Shape,
        ),
      );
      bn.fit();
      return bn;
    });
  };
  dialog.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
    if (!t) return;
    dialog.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === t));
    if (t.dataset.v === '3d') show3d();
    else {
      const ps = dialog.querySelectorAll<HTMLElement>('.pane');
      ps[0].innerHTML = sheet(circuit, left);
      ps[1].innerHTML = sheet(b, right);
    }
  });
  dialog.addEventListener('close', () => benches.forEach(x => x.dispose()));
}
