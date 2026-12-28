// Photos to 3D: the dialog. Pick the way (with the printed mat, or without), the photos and how fine, and the scan
// runs in its own worker (photoworker.ts). The result comes into the design as a mesh part and can be saved as STL.
import { docStore } from './store';
import { dialog } from './ui/topbar';
import { toast } from './tools';
import { icon } from './icons';
import { Files } from './actions';
import * as platform from './platform';
import { APP } from '../shared/name';
import { MATS, matSVG, type MatSpec } from '../shared/photo/mat';

const DETAIL = { draft: 110, fine: 180, finest: 280 } as const;
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
let worker: Worker | null = null;

/** Opens the Photos to 3D dialog. */
export function photoScan() {
  if (docStore.op) docStore.endOp(true);
  const st = {
    mode: 'mat' as 'mat' | 'free',
    paper: 'a4' as MatSpec['paper'],
    detail: 'fine' as keyof typeof DETAIL,
    files: [] as { name: string; data: ArrayBuffer; url: string }[],
    busy: false,
  };
  const d = dialog(
    'Photos to 3D',
    `<div class="pscan">
<div class="ways" role="radiogroup" aria-label="How the photos are taken"><button role="radio" data-w="mat"><b>With the photo mat</b><span>Print the mat and stand the object on it. Works on plain objects, true size.</span></button><button role="radio" data-w="free"><b>Without the mat</b><span>Just the object on a plain table. It needs pattern on it or under it (newspaper works), and you give its height.</span></button></div>
<p class="lead" data-for="mat">Print the photo mat, stand the object in the middle of its ring, and take photos all the way round. The mat tells ${APP} exactly where each photo was taken from, so the part comes out at its true size.</p>
<p class="lead" data-for="free" hidden>Stand the object on a plain table and walk round it. ${APP} works out where each photo was taken from by matching the object's own markings between photos, and the table under it. So it needs pattern, print or texture on the object, or on what it stands on: stand a plain one-colour object on newspaper or a cutting mat, or use the photo mat.</p>
<div class="matrow"><label>Paper <select data-k="paper"><option value="a4">A4</option><option value="letter">US Letter</option><option value="a3">A3 (bigger objects)</option></select></label><button class="tb" data-k="print">${icon('drop')}Save the mat to print</button><small>Print at 100%, not "fit to page". Its 100 mm line must measure 100 mm.</small></div>
<div class="freerow" hidden><label>How tall it really is <input type="text" data-k="height" inputmode="decimal" placeholder="mm"> mm</label><small>From the table to its top.</small></div>
<ul class="tips" data-for="mat"><li>A plain backdrop and table in a colour the object hasn't got.</li><li>20 to 40 photos from all the way round: some high, some low, a few almost level with the table.</li><li>The whole object in every photo, nothing else moving, the same camera throughout.</li></ul>
<ul class="tips" data-for="free" hidden><li>A plain backdrop and table in a colour the object hasn't got.</li><li>Three circles of photos: one low (just above the table), one halfway up, one looking down. About 24 photos a circle, a small step round between each, so each photo shares most of what it sees with the last: about 70 in all. Big gaps leave photos out.</li><li>A plain object needs something patterned under it, such as newspaper or a cutting mat. The pattern places the photos.</li><li>Don't move or turn the object between photos. The whole object in every photo, the same camera throughout.</li><li>It takes longer than with the mat: a few minutes for 50 photos.</li></ul>
<div class="pick"><button class="tb hot" data-k="add">${icon('camera')}Choose photos</button><input type="file" accept="image/*" multiple hidden><span class="count">No photos yet.</span><label>Detail <select data-k="detail"><option value="draft">Draft (quick)</option><option value="fine" selected>Fine</option><option value="finest">Finest (slow)</option></select></label></div>
<div class="thumbs"></div>
<div class="prog" hidden><div class="bar"><i></i></div><span class="what"></span></div>
<div class="result" hidden></div>
</div>`,
    `<button class="tb hot" data-k="go">Make the 3D part</button>`,
  );
  d.classList.add('scan');
  const $ = <T extends HTMLElement>(s: string) => d.querySelector(s) as T,
    input = $<HTMLInputElement>('input[type=file]');
  const draw = () => {
    d.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.classList.toggle('on', b.dataset.w === st.mode));
    d.querySelectorAll<HTMLElement>('[data-w]').forEach(b =>
      b.setAttribute('aria-checked', String(b.dataset.w === st.mode)),
    );
    d.querySelectorAll<HTMLElement>('[data-for]').forEach(e => (e.hidden = e.dataset.for !== st.mode));
    $('.matrow').hidden = st.mode !== 'mat';
    $('.freerow').hidden = st.mode !== 'free';
    $('.count').textContent = st.files.length
      ? `${st.files.length} photo${st.files.length > 1 ? 's' : ''}`
      : 'No photos yet.';
    $('.thumbs').innerHTML = st.files
      .map(
        (f, i) =>
          `<figure><img src="${f.url}" alt=""><button data-x="${i}" aria-label="Take out ${esc(f.name)}">${icon('x')}</button></figure>`,
      )
      .join('');
    ($('[data-k=go]') as HTMLButtonElement).disabled = st.busy || st.files.length < 4;
  };
  const take = async (list: FileList | File[]) => {
    for (const f of Array.from(list)) {
      if (!f.type.startsWith('image/')) continue;
      st.files.push({ name: f.name, data: await f.arrayBuffer(), url: URL.createObjectURL(f) });
    }
    draw();
  };
  input.onchange = () => input.files && void take(input.files);
  d.addEventListener('dragover', e => e.preventDefault());
  d.addEventListener('drop', e => {
    e.preventDefault();
    if (e.dataTransfer?.files.length) void take(e.dataTransfer.files);
  });
  d.addEventListener('change', e => {
    const t = e.target as HTMLSelectElement;
    if (t.dataset.k === 'paper') st.paper = t.value as MatSpec['paper'];
    if (t.dataset.k === 'detail') st.detail = t.value as keyof typeof DETAIL;
  });
  d.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w],[data-k],[data-x]');
    if (!b) return;
    if (b.dataset.w) st.mode = b.dataset.w as 'mat' | 'free';
    else if (b.dataset.x) {
      const [f] = st.files.splice(+b.dataset.x, 1);
      URL.revokeObjectURL(f.url);
    } else if (b.dataset.k === 'add') input.click();
    else if (b.dataset.k === 'print') {
      const w = await platform.saveFile(`FurForm photo mat ${st.paper.toUpperCase()}.svg`, matSVG(MATS[st.paper]));
      if (w) toast('Mat saved. Print it at 100% and check the 100 mm line with a ruler.');
    } else if (b.dataset.k === 'go') void go();
    draw();
  });
  d.addEventListener('close', () => {
    worker?.terminate();
    worker = null;
    st.files.forEach(f => URL.revokeObjectURL(f.url));
  });
  const go = async () => {
    const height = parseFloat(($<HTMLInputElement>('[data-k=height]').value || '').replace(',', '.'));
    if (st.mode === 'free' && !(height > 0)) return toast('Type how tall the object really is, in mm.', 'bad');
    st.busy = true;
    draw();
    $('.prog').hidden = false;
    $('.result').hidden = true;
    const bar = $<HTMLElement>('.bar i'),
      what = $<HTMLElement>('.what');
    worker?.terminate();
    worker = new Worker(new URL('./photoworker.ts', import.meta.url), { type: 'module' });
    const t0 = performance.now();
    worker.onmessage = async ({ data }) => {
      if (data.progress) {
        const [w, f] = data.progress;
        what.textContent = `${w}…`;
        bar.style.width = `${Math.round(f * 100)}%`;
        return;
      }
      worker?.terminate();
      worker = null;
      st.busy = false;
      $('.prog').hidden = true;
      draw();
      if (data.error) {
        toast(data.error, 'bad');
        return;
      }
      const { stl, report: r } = data.done,
        name = st.mode === 'mat' ? 'Photo scan' : 'Photo scan (freehand)',
        res = $('.result');
      res.hidden = false;
      res.innerHTML =
        `<p><b>${r.size.map((v: number) => v.toFixed(1)).join(' × ')} mm</b>, ${(r.volume / 1000).toFixed(1)} cm³, ${r.triangles.toLocaleString()} triangles, ${r.closed ? 'closed and ready to print' : 'with gaps'}.</p>` +
        `<p>${r.placed} of ${r.photos} photos placed${r.left.length ? ` (left out: ${r.left.join(', ')})` : ''}, to within ${r.rms.toFixed(2)} pixels. ${((performance.now() - t0) / 1000).toFixed(0)} s.</p>` +
        `<p class="note">Dips, cups and flat tops are carved by matching the pattern on them between photos. On a plain, one-colour surface there is nothing to match, so they can come out a little too full.</p>` +
        `<button class="tb" data-k="stl">Save STL</button>`;
      res
        .querySelector('[data-k=stl]')!
        .addEventListener(
          'click',
          () => void platform.saveFile(`${name}.stl`, stl.slice(0)).then(w => w && toast('STL saved.')),
        );
      await Files.take({ name: `${name}.stl`, data: stl.slice(0) });
    };
    worker.onerror = e => {
      st.busy = false;
      $('.prog').hidden = true;
      draw();
      toast(e.message || 'The scan stopped.', 'bad');
    };
    // copies, so the dialog keeps its photos for another try
    const files = st.files.map(f => f.data.slice(0));
    worker.postMessage(
      {
        files,
        o: {
          mode: st.mode,
          mat: MATS[st.paper],
          detail: DETAIL[st.detail],
          height: st.mode === 'free' ? height : undefined,
        },
        most: 2000,
      },
      files,
    );
  };
  draw();
}
