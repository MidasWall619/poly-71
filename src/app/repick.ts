// Pick again: choosing afresh the edges or faces a change is made on, when an earlier edit has moved them or made
// them hard to find. The part is shown as it was just before that change (the history rolled back to there), the
// person clicks the edges or faces, and Use these puts them on the change and rolls forward again.
import { docStore } from './store';
import { toast } from './tools';
import { rollTo } from './timeline';
import { mapNode } from '../shared/history';
import type { Step } from '../shared/types';

const NAME: Record<string, string> = { round: 'round', bevel: 'bevel', push: 'push or pull', hollow: 'hollow' };
let bar: HTMLElement | null = null;
let job: { id: string; seq?: number; index: number; what: 'edge' | 'face' } | null = null;

export const repicking = () => job;

/** Starts picking again for step `index` of part `id`. */
export function repick(id: string, index: number) {
  const node = docStore.node(id),
    st = node?.steps[index] as Step & { refs?: unknown; seq?: number };
  if (!node || !st || !('refs' in st)) return;
  const what: 'edge' | 'face' = st.type === 'round' || st.type === 'bevel' ? 'edge' : 'face';
  job = { id, seq: st.seq, index, what };
  // the part as it was just before this change
  if (st.seq !== undefined) rollTo(st.seq - 1e-6);
  docStore.select([id]);
  docStore.sub = null;
  bar?.remove();
  bar = document.createElement('div');
  bar.className = 'repick';
  bar.innerHTML = `<span>Click the ${what}s to ${NAME[st.type]} (Shift-click for more). The part is shown as it was just before this change.</span><button class="tb hot" data-k="use">Use these</button><button class="tb" data-k="cancel">Cancel</button>`;
  document.body.append(bar);
  bar.querySelector<HTMLElement>('[data-k=use]')!.onclick = use;
  bar.querySelector<HTMLElement>('[data-k=cancel]')!.onclick = () => finish();
  docStore.ping();
}

function finish() {
  bar?.remove();
  bar = null;
  const wasRolled = job?.seq !== undefined;
  job = null;
  if (wasRolled) rollTo(Infinity);
  docStore.ping();
}

function use() {
  if (!job) return;
  const sub = docStore.sub,
    built = docStore.built.get(job.id);
  if (!sub || sub.id !== job.id || sub.kind !== job.what || !sub.ids.length || !built)
    return toast(`Click one or more ${job.what}s on the part first.`);
  const refs = sub.ids.map(i => (job!.what === 'edge' ? built.edges[i] : built.faces[i])?.ref).filter(Boolean);
  const { id, seq, index } = job;
  finish();
  // put them on the change, found by its feature number (its place in the list can shift while rolled back)
  const doc = docStore.doc;
  docStore.set(
    mapNode(doc, id, n => ({
      ...n,
      steps: n.steps.map((s, i) =>
        (seq !== undefined ? (s as any).seq === seq : i === index) ? ({ ...s, refs } as Step) : s,
      ),
    })),
  );
  toast(`The change now uses the ${refs.length} ${refs.length === 1 ? sub.kind : sub.kind + 's'} you picked.`);
}
