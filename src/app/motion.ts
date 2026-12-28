// The motion study strip: keys for joint values over time, played back on the assembly (see ../shared/motion.ts).
// Open it from a joint's bar or by typing "motion". While it is open the parts show the study's moment; the design
// itself is never changed by playing or scrubbing, and closing the strip (or starting to edit) puts it back.
import { docStore, fmt, unitFactor, uid } from './store';
import { viewport } from './view';
import { toast } from './tools';
import { icon } from './icons';
import * as platform from './platform';
import { MOTION } from '../shared/joints';
import { dropKey, newMotion, poseAt, setKey, valueAt, type Motion } from '../shared/motion';
import type { Doc } from '../shared/types';

export const motionUi = {
  on: false,
  id: '' as string,
  t: 0,
  playing: false,
  recording: false,
  /** The picked key: which track (by index) and when. */
  key: null as { i: number; t: number } | null,
};
let el: HTMLElement | null = null,
  prev: Doc | null = null,
  raf = 0,
  posed: Doc | null = null;

const studies = () => docStore.committed.motions ?? [];
const study = () => studies().find(m => m.id === motionUi.id) ?? null;
const jointsWithMoves = () => (docStore.committed.joints ?? []).filter(j => MOTION[j.type].dof.length && !j.off);

/** Opens the strip on the first study (making one if there is none yet). */
export function openMotion() {
  if (!jointsWithMoves().length)
    return toast(
      'A motion study moves joints. Join two parts with a hinge, slider or other moving joint first.',
      'bad',
    );
  if (docStore.op) docStore.endOp(true);
  docStore.select([]);
  if (!studies().length) {
    const m = newMotion(uid(), 'Motion 1', jointsWithMoves());
    docStore.set({ ...docStore.committed, motions: [m] });
  }
  motionUi.on = true;
  motionUi.id = studies()[0].id;
  motionUi.t = 0;
  motionUi.key = null;
  prev = null;
  show(0);
  draw();
}
/** Closes the strip; the parts go back to where the design has them. */
export function closeMotion() {
  if (!motionUi.on) return;
  stop();
  motionUi.on = false;
  if (posed && docStore.doc === posed) docStore.revert();
  posed = prev = null;
  draw();
}
/** True while a study is showing: anything that edits the design should close it first. */
export const motionShowing = () => motionUi.on;

/** Shows the study's moment t on the parts. */
function show(t: number) {
  const m = study();
  if (!m) return;
  motionUi.t = Math.min(m.len, Math.max(0, t));
  posed = poseAt(docStore.committed, m, motionUi.t, prev);
  prev = posed;
  docStore.live(posed);
  posed = docStore.doc; // the store may stop parts in a contact set, so what is shown is what it kept
}
/** Saves a changed study with the design (an undo step), then shows the same moment again. */
function saveStudy(m: Motion) {
  const shown = motionUi.t;
  docStore.set({ ...docStore.committed, motions: studies().map(x => (x.id === m.id ? m : x)) });
  prev = null;
  show(shown);
  draw();
}

function play() {
  const m = study();
  if (!m) return;
  if (motionUi.playing) return stop();
  motionUi.playing = true;
  let from = motionUi.t >= m.len - 1e-6 ? 0 : motionUi.t,
    t0 = performance.now();
  const frame = (now: number) => {
    if (!motionUi.playing) return;
    let t = from + (now - t0) / 1000;
    if (t >= m.len) {
      if (m.loop && !motionUi.recording) {
        from = 0;
        t0 = now;
        t = 0;
        prev = null;
      } else {
        show(m.len);
        stop();
        draw();
        return;
      }
    }
    show(t);
    draw();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  draw();
}
function stop() {
  motionUi.playing = false;
  cancelAnimationFrame(raf);
}

/** Records the study once through, from the start, as a video of the view (WebM), and saves it. */
async function video() {
  const m = study();
  if (!m || motionUi.recording) return;
  const canvas = viewport.el as HTMLCanvasElement;
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream)
    return toast("This system can't record video from the view.", 'bad');
  stop();
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t =>
    MediaRecorder.isTypeSupported(t),
  );
  if (!type) return toast("This system can't record video from the view.", 'bad');
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 6e6 }),
    parts: Blob[] = [];
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise<void>(ok => (rec.onstop = () => ok()));
  motionUi.recording = true;
  draw();
  prev = null;
  show(0);
  viewport.draw();
  rec.start();
  motionUi.t = 0;
  play();
  await new Promise<void>(ok => {
    const wait = () => (motionUi.playing ? setTimeout(wait, 50) : ok());
    wait();
  });
  rec.stop();
  await done;
  motionUi.recording = false;
  draw();
  const buf = await new Blob(parts, { type }).arrayBuffer();
  const w = await platform.saveFile(`${docStore.doc.name} - ${m.name}.webm`, buf);
  if (w) toast(`Video of ${m.name} saved.`);
}

// ---------- the strip ----------
const unitOf = (turn: boolean) => (turn ? '°' : docStore.doc.units);
const show2 = (v: number, turn: boolean) => (turn ? String(+v.toFixed(2)) : fmt(v));
function draw() {
  if (!el) {
    el = document.createElement('div');
    el.id = 'motion';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Motion study');
    document.getElementById('stage')!.append(el);
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
  }
  el.hidden = !motionUi.on;
  if (!motionUi.on) return;
  const m = study();
  if (!m) return;
  const joints = docStore.committed.joints ?? [],
    jname = (id: string) => joints.find(j => j.id === id)?.name ?? '?',
    free = jointsWithMoves().flatMap(j =>
      MOTION[j.type].dof
        .map((d, dof) => ({ j, d, dof }))
        .filter(x => !m.tracks.some(tr => tr.joint === x.j.id && tr.dof === x.dof)),
    );
  const html =
    `<div class="row"><b>${icon('film')}Motion</b>` +
    `<select data-m="pick" aria-label="Study">${studies()
      .map(s => `<option value="${s.id}"${s.id === m.id ? ' selected' : ''}>${s.name}</option>`)
      .join('')}<option value="+">New study</option></select>` +
    `<button data-m="play" class="go" title="Play (from here)">${motionUi.playing ? 'Pause' : 'Play'}</button>` +
    `<button data-m="loop" class="${m.loop ? 'on' : ''}" title="Go round again at the end">Loop</button>` +
    `<span class="time">${motionUi.t.toFixed(2)} s</span>` +
    `<label>Length <input type="text" data-m="len" inputmode="decimal" value="${+m.len.toFixed(3)}" aria-label="Length in seconds"> s</label>` +
    `<button data-m="video" title="Save the study as a video"${motionUi.recording ? ' disabled' : ''}>${motionUi.recording ? 'Recording…' : 'Video'}</button>` +
    `<button data-m="close" class="x" title="Close the study" aria-label="Close">${icon('x')}</button></div>` +
    // the time slider sits over the key lanes, so a moment on it lines up with the keys below
    `<div class="tr"><span class="nm">Time</span><span></span><input type="range" data-m="scrub" aria-label="Time" min="0" max="${m.len}" step="0.01" value="${motionUi.t}"></div>` +
    `<div class="tracks">${m.tracks
      .map((tr, i) => {
        const j = joints.find(x => x.id === tr.joint),
          d = j && MOTION[j.type].dof[tr.dof];
        if (!d) return '';
        const v = valueAt(tr, motionUi.t);
        return (
          `<div class="tr"><span class="nm">${jname(tr.joint)}${MOTION[j!.type].dof.length > 1 ? ` · ${d.name}` : ''}</span>` +
          `<label><input type="text" data-m="val" data-i="${i}" inputmode="decimal" value="${show2(v, d.turn)}" aria-label="${jname(tr.joint)} at ${motionUi.t.toFixed(2)} s"> ${unitOf(d.turn)}</label>` +
          `<div class="lane" data-i="${i}">${tr.keys
            .map(
              k =>
                `<i data-m="key" data-i="${i}" data-t="${k.t}" class="${motionUi.key?.i === i && Math.abs(motionUi.key.t - k.t) < 1e-6 ? 'on' : ''}" style="left:${(100 * k.t) / m.len}%" title="${show2(k.v, d.turn)} ${unitOf(d.turn)} at ${k.t} s"></i>`,
            )
            .join('')}<span class="now" style="left:${(100 * motionUi.t) / m.len}%"></span></div></div>`
        );
      })
      .join('')}</div>` +
    `<div class="row"><button data-m="keyall" title="Key every joint at this moment, where the design has it">Key all here</button>` +
    `<button data-m="dropkey"${motionUi.key ? '' : ' disabled'} title="Remove the picked key">Delete key</button>` +
    (free.length
      ? `<select data-m="add" aria-label="Add a joint"><option value="">Add a joint…</option>${free
          .map(
            x =>
              `<option value="${x.j.id}:${x.dof}">${x.j.name}${MOTION[x.j.type].dof.length > 1 ? ` · ${x.d.name}` : ''}</option>`,
          )
          .join('')}</select>`
      : '') +
    `<span class="hint">Pick a moment, then type a joint's value there to key it.</span></div>`;
  if (el.dataset.h === html) return;
  const f = document.activeElement as HTMLInputElement | null;
  if (
    f &&
    el.contains(f) &&
    (f.dataset.m === 'scrub' || f.dataset.m === 'val' || f.dataset.m === 'len') &&
    (motionUi.playing || f.dataset.m === 'scrub')
  ) {
    // don't rebuild under a dragging finger: move the time marks only
    el.querySelector('.time')!.textContent = `${motionUi.t.toFixed(2)} s`;
    el.querySelectorAll<HTMLElement>('.now').forEach(n => (n.style.left = `${(100 * motionUi.t) / m.len}%`));
    if (f.dataset.m !== 'scrub') (el.querySelector('[data-m=scrub]') as HTMLInputElement).value = String(motionUi.t);
    // each joint's value at this moment (except one being typed in)
    el.querySelectorAll<HTMLInputElement>('input[data-m=val]').forEach(b => {
      if (b === f) return;
      const tr = m.tracks[+b.dataset.i!],
        j = joints.find(x => x.id === tr?.joint);
      if (tr && j) b.value = show2(valueAt(tr, motionUi.t), MOTION[j.type].dof[tr.dof].turn);
    });
    return;
  }
  el.dataset.h = html;
  el.innerHTML = html;
}
function onClick(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
  if (!b) return;
  const k = b.dataset.m!,
    m = study();
  if (!m) return;
  if (k === 'play') play();
  else if (k === 'close') closeMotion();
  else if (k === 'loop') saveStudy({ ...m, loop: !m.loop });
  else if (k === 'video') void video();
  else if (k === 'key') {
    stop();
    motionUi.key = { i: +b.dataset.i!, t: +b.dataset.t! };
    show(motionUi.key.t);
    draw();
  } else if (k === 'dropkey' && motionUi.key) {
    const tr = m.tracks[motionUi.key.i];
    if (tr.keys.length < 2)
      return toast('Each joint keeps at least one key. Delete the track by keying it where it starts.', 'bad');
    const t = motionUi.key.t;
    motionUi.key = null;
    saveStudy(dropKey(m, tr.joint, tr.dof, t));
  } else if (k === 'keyall') {
    stop();
    let n = m;
    for (const j of jointsWithMoves())
      MOTION[j.type].dof.forEach((_, dof) => (n = setKey(n, j.id, dof, motionUi.t, j.v[dof] ?? 0)));
    saveStudy(n);
  }
}
function onInput(e: Event) {
  const t = e.target as HTMLInputElement;
  if (t.dataset.m === 'scrub') {
    stop();
    show(+t.value);
    draw();
  }
}
function onChange(e: Event) {
  const t = e.target as HTMLInputElement & HTMLSelectElement,
    m = study();
  if (!m) return;
  const num = (s: string) => {
    const v = parseFloat(s.replace(',', '.'));
    if (!Number.isFinite(v)) throw new Error('Type a number.');
    return v;
  };
  try {
    if (t.dataset.m === 'pick') {
      stop();
      if (t.value === '+') {
        const n = newMotion(uid(), `Motion ${studies().length + 1}`, jointsWithMoves());
        docStore.set({ ...docStore.committed, motions: [...studies(), n] });
        motionUi.id = n.id;
      } else motionUi.id = t.value;
      motionUi.key = null;
      prev = null;
      show(0);
      draw();
    } else if (t.dataset.m === 'len') {
      const len = num(t.value);
      if (!(len > 0.05)) throw new Error('A study has to last longer than that.');
      // keys keep their share of the time, so the motion is the same, faster or slower
      const k = len / m.len;
      saveStudy({
        ...m,
        len,
        tracks: m.tracks.map(tr => ({ ...tr, keys: tr.keys.map(x => ({ ...x, t: +(x.t * k).toFixed(4) })) })),
      });
    } else if (t.dataset.m === 'val') {
      const tr = m.tracks[+t.dataset.i!],
        j = (docStore.committed.joints ?? []).find(x => x.id === tr.joint)!,
        turn = MOTION[j.type].dof[tr.dof].turn,
        v = num(t.value) * (turn ? 1 : unitFactor());
      motionUi.key = { i: +t.dataset.i!, t: +motionUi.t.toFixed(4) };
      saveStudy(setKey(m, tr.joint, tr.dof, motionUi.t, v));
    } else if (t.dataset.m === 'add' && t.value) {
      const [id, dof] = t.value.split(':'),
        j = (docStore.committed.joints ?? []).find(x => x.id === id)!;
      saveStudy(setKey(m, id, +dof, 0, j.v[+dof] ?? 0));
    }
  } catch (x: any) {
    toast(x.message, 'bad');
    draw();
  }
}
// the study's strip follows changes (a joint renamed or deleted, undo)
docStore.on(() => {
  if (motionUi.on && !study()) closeMotion();
  else draw();
});
