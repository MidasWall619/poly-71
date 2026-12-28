// The fursona studio: a dress-up doll maker in the spirit of the early 2000s ones (KiSS sets, Dollz, the
// Flash doll makers, Gaia's avatar shop). Pick a species, change any part, paint it from a palette, dress
// it, and pose it in front of a backdrop. As in those makers: every tab has its own colour palette, items
// can be dragged onto the doll, pointing at an item tries it on, and the dice mix everything up.
import type { Colors, Look, Mark, Print, Slot, Worn } from './model';
import { COLOR_NAMES, copyLook } from './model';
import { GROUPS, SPECIES, speciesById } from './species';
import { ITEMS, PRINTS, SLOTS, itemById } from './wardrobe';
import { SCENES } from './scenes';
import { dollSVG, headSVG } from './doll';
import { hsl, light } from './colour';
import { CRITTERS, lookOf, sona, summary, wear, noise, sound, type Sona } from '../critters';
import { dialog } from '../ui/topbar';
import { icon } from '../icons';
import { toast } from '../tools';
import * as platform from '../platform';

const esc = (s: any) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// ---------- saved fursonas ----------
const SAVED = 'furform.sonas';
/** The fursonas saved in the studio. */
export function saved(): Sona[] {
  try {
    const l = JSON.parse(localStorage.getItem(SAVED) || '[]');
    return Array.isArray(l) ? l.filter(s => s?.look && s?.name !== undefined) : [];
  } catch {
    return [];
  }
}
function keepSaved(l: Sona[]) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(l));
  } catch {
    toast("Couldn't save: this browser isn't keeping anything.", 'bad');
  }
}

// ---------- choices ----------
type Opt = { v: string; name: string };
const o = (pairs: [string, string][]): Opt[] => pairs.map(([v, name]) => ({ v, name }));
const HEADS = o([
  ['round', 'Round'],
  ['wide', 'Wide'],
  ['long', 'Long'],
  ['wedge', 'Wedge'],
  ['helmet', 'Helmet'],
]);
const MUZZLES = o([
  ['cat', 'Cat'],
  ['dog', 'Canine'],
  ['bear', 'Bear'],
  ['horse', 'Horse'],
  ['deer', 'Deer'],
  ['bunny', 'Bunny'],
  ['rodent', 'Rodent'],
  ['beak', 'Beak'],
  ['reptile', 'Reptile'],
  ['hognose', 'Upturned snout'],
  ['shark', 'Shark'],
  ['visor', 'Visor'],
  ['pointed', 'Pointed'],
]);
const EARS = o([
  ['point', 'Pointy'],
  ['round', 'Round'],
  ['cat', 'Cat'],
  ['tuft', 'Tufted'],
  ['fennec', 'Huge'],
  ['long', 'Long'],
  ['lop', 'Lop'],
  ['floppy', 'Floppy'],
  ['horse', 'Horse'],
  ['deer', 'Deer'],
  ['mouse', 'Mouse'],
  ['bat', 'Bat'],
  ['fin', 'Fins'],
  ['feather', 'Feather tufts'],
  ['panel', 'Panels'],
  ['swept', 'Swept back'],
  ['hood', 'Cobra hood'],
  ['none', 'None'],
]);
const HORNS = o([
  ['none', 'None'],
  ['unicorn', 'Unicorn'],
  ['dragon', 'Dragon'],
  ['ram', 'Ram'],
  ['goat', 'Goat'],
  ['bull', 'Bull'],
  ['antlers', 'Antlers'],
  ['nubs', 'Nubs'],
]);
const EYES = o([
  ['round', 'Round'],
  ['gem', 'Gem'],
  ['slit', 'Slit pupils'],
  ['sleepy', 'Sleepy'],
  ['almond', 'Almond'],
  ['dot', 'Beady'],
  ['anime', 'Sparkly'],
]);
const MOUTHS = o([
  ['smile', 'Smile'],
  ['cat', ':3'],
  ['open', 'Happy'],
  ['grin', 'Toothy grin'],
  ['blep', 'Blep'],
  ['smug', 'Smug'],
  ['flat', 'Plain'],
  ['hiss', 'Forked tongue'],
]);
const BUILDS = o([
  ['slim', 'Slim'],
  ['average', 'Average'],
  ['chunky', 'Chunky'],
]);
const DIGITS = o([
  ['paws', 'Paws'],
  ['claws', 'Claws'],
  ['hooves', 'Hooves'],
  ['talons', 'Talons'],
]);
const TAILS = o([
  ['fox', 'Fox'],
  ['wolf', 'Wolf'],
  ['curl', 'Curled'],
  ['cat', 'Cat'],
  ['lion', 'Lion'],
  ['ringed', 'Ringed'],
  ['skunk', 'Skunk'],
  ['squirrel', 'Squirrel'],
  ['bunny', 'Puff'],
  ['deer', 'Deer'],
  ['horse', 'Horse'],
  ['dragon', 'Dragon'],
  ['lizard', 'Lizard'],
  ['kangaroo', 'Kangaroo'],
  ['otter', 'Otter'],
  ['mouse', 'Mouse'],
  ['shark', 'Shark'],
  ['snake', 'Snake'],
  ['bird', 'Feathers'],
  ['none', 'None'],
]);
const LOWERS = o([
  ['legs', 'Legs'],
  ['coil', 'Serpent coil'],
]);
const WINGS = o([
  ['none', 'None'],
  ['feather', 'Feathered'],
  ['bat', 'Bat'],
]);
const HAIRS = o([
  ['none', 'None'],
  ['tuft', 'Tuft'],
  ['messy', 'Messy'],
  ['spiky', 'Spiky'],
  ['swoop', 'Side swoop'],
  ['long', 'Long'],
  ['ponytail', 'Ponytail'],
  ['pigtails', 'Pigtails'],
  ['mohawk', 'Mohawk'],
  ['curly', 'Curly'],
  ['bun', 'Bun'],
  ['mane', 'Lion mane'],
  ['forelock', 'Flowing mane'],
]);
const MARKS: { v: Mark; name: string; face?: boolean }[] = [
  { v: 'belly', name: 'Tummy' },
  { v: 'tips', name: 'Ear tips', face: true },
  { v: 'darkears', name: 'Dark ears', face: true },
  { v: 'socks', name: 'Socks' },
  { v: 'tailtip', name: 'Tail tip' },
  { v: 'spots', name: 'Spots' },
  { v: 'rosettes', name: 'Rosettes' },
  { v: 'stripes', name: 'Stripes' },
  { v: 'rings', name: 'Tail rings' },
  { v: 'mask', name: 'Bandit mask', face: true },
  { v: 'patches', name: 'Eye patches', face: true },
  { v: 'blaze', name: 'Blaze', face: true },
  { v: 'tear', name: 'Tear lines', face: true },
  { v: 'skunk', name: 'Skunk stripe', face: true },
  { v: 'points', name: 'Points', face: true },
  { v: 'calico', name: 'Patches' },
  { v: 'scales', name: 'Scales' },
  { v: 'blotches', name: 'Blotches' },
  { v: 'saddles', name: 'Saddles' },
];
const POSES = o([
  ['stand', 'Stand'],
  ['wave', 'Wave'],
  ['hips', 'Hands on hips'],
  ['cheer', 'Cheer'],
]);

/** The palette: bright 2000s colours, fur colours, and greys. */
const PALETTE = [
  '#e5483d', '#f08a24', '#f2c12e', '#9bd23a', '#3aa356', '#1f9e93', '#2bb7c4', '#3d6fe0', '#7a55c7', '#d95fa8', '#ff8fc8', '#ff6fb5',
  '#7ad3ff', '#b9f2e6', '#fff36a', '#ffd27a', '#c8a2ff', '#ffb3dd',
  '#2a1d1a', '#5a3420', '#8a5a32', '#b9813f', '#d9a05b', '#e8c27a', '#f4e6d0', '#fff6ea',
  '#c8541f', '#e8742a', '#a9a3ad', '#7d8693', '#4a515c', '#1e1a24', '#ffffff', '#f2f2f2', '#c9c4cf', '#26222b',
];

// ---------- tabs ----------
type Tab = 'species' | 'head' | 'face' | 'body' | 'marks' | 'hair' | 'clothes' | 'extras' | 'scene' | 'saved';
const TABS: { t: Tab; name: string; ic: string }[] = [
  { t: 'species', name: 'Species', ic: 'paw' },
  { t: 'head', name: 'Head', ic: 'fluff' },
  { t: 'face', name: 'Face', ic: 'eye' },
  { t: 'body', name: 'Body', ic: 'solid' },
  { t: 'marks', name: 'Markings', ic: 'wand' },
  { t: 'hair', name: 'Hair', ic: 'needle' },
  { t: 'clothes', name: 'Clothes', ic: 'tie' },
  { t: 'extras', name: 'Accessories', ic: 'badge' },
  { t: 'scene', name: 'Scene', ic: 'picture' },
  { t: 'saved', name: 'My critters', ic: 'shelf' },
];
const CLOTHES: Slot[] = ['top', 'outer', 'bottom', 'legs', 'feet'];
const EXTRAS: Slot[] = ['hat', 'face', 'jewel', 'neck', 'hands', 'back', 'held', 'badge'];
/** Which colours each tab's palette paints. */
const PAINTS: Record<Tab, (keyof Colors)[]> = {
  species: ['fur', 'belly', 'fur2', 'eye'],
  head: ['fur', 'belly', 'inner', 'nose', 'horn'],
  face: ['eye', 'eye2', 'inner', 'nose'],
  body: ['fur', 'belly', 'horn', 'wing'],
  marks: ['fur2', 'fur3', 'belly'],
  hair: ['hair', 'hair2'],
  clothes: [],
  extras: [],
  scene: [],
  saved: [],
};
/** Where each slot's items are shown in their little pictures (the doll's frame). */
const VIEW: Partial<Record<Slot, string>> = {
  top: '62 150 176 176',
  outer: '56 146 188 188',
  neck: '96 166 108 96',
  badge: '96 166 108 96',
  back: '30 100 240 260',
  bottom: '66 236 168 168',
  legs: '92 330 116 92',
  feet: '92 360 116 64',
  hands: '160 262 66 66',
  held: '150 196 110 150',
};

// ---------- the studio ----------
export function openStudio(after: { figure: () => void; badge: () => void }) {
  const me = sona();
  let look: Look = copyLook(lookOf(me)),
    name = me.name,
    kind = me.kind,
    pronouns = me.pronouns || '',
    id = me.id,
    tab: Tab = 'species',
    slotTab: Slot = 'top',
    paint: keyof Colors | 'c1' | 'c2' = 'fur',
    trying: Look | null = null,
    tryWorn: { slot: Slot; worn: Worn | null } | null = null;
  const back: string[] = [],
    fwd: string[] = [],
    recent: string[] = [];
  const d = dialog(
    'Fursona studio',
    `<div class="studio-grid">
      <section class="stage-wrap">
        <div class="stage" aria-label="Your fursona. Drag clothes here to put them on."></div>
        <div class="plate">
          <input type="text" class="nm" aria-label="Name" maxlength="18" spellcheck="false" placeholder="Name">
          <input type="text" class="kd" aria-label="Species" maxlength="28" spellcheck="false" placeholder="Species">
          <input type="text" class="pr" aria-label="Pronouns" maxlength="20" spellcheck="false" placeholder="Pronouns">
        </div>
        <div class="poses seg">${POSES.map(p => `<button data-pose="${p.v}">${p.name}</button>`).join('')}</div>
      </section>
      <section class="workbench">
        <nav class="tabs" role="tablist" aria-label="What to change">${TABS.map(t => `<button role="tab" data-tab="${t.t}">${icon(t.ic)}<span>${t.name}</span></button>`).join('')}</nav>
        <div class="pane" role="tabpanel"></div>
        <div class="paint"></div>
      </section>
    </div>
    <footer class="studio-go">
      <button class="tb" data-do="keep">${icon('shelf')}Save to my critters</button>
      <button class="tb" data-do="fig">${icon('paw')}Add as 3D figure</button>
      <button class="tb" data-do="badge">${icon('badge')}Make a con badge</button>
      <label class="snd"><input type="checkbox" data-snd ${sound() ? 'checked' : ''}> Little noises</label>
      <button class="tb hot" data-do="done">${icon('ok')}Done</button>
    </footer>`,
    `<button class="ib" data-do="undo" aria-label="Undo" title="Undo">${icon('undo')}</button><button class="ib" data-do="redo" aria-label="Redo" title="Redo">${icon('redo')}</button><button class="tb" data-do="dice" title="Mix everything up">🎲 Surprise me</button><button class="tb" data-do="png" title="Save a picture of your fursona">${icon('picture')}Save picture</button>`,
  );
  d.classList.add('studio');
  const $ = <E extends HTMLElement>(q: string) => d.querySelector(q) as E,
    stage = $('.stage'),
    pane = $('.pane'),
    paintBar = $('.paint'),
    nm = $<HTMLInputElement>('.nm'),
    kd = $<HTMLInputElement>('.kd'),
    pr = $<HTMLInputElement>('.pr');
  nm.value = name;
  kd.value = kind;
  pr.value = pronouns;

  // ---------- keeping track ----------
  const critter = (): Sona => ({ id, name, kind, pronouns: pronouns || undefined, ...summary(look), look: copyLook(look) });
  const draw = () => {
    const l = trying || look,
      t = tryWorn && !trying ? tryWorn : undefined;
    stage.innerHTML = dollSVG(l, { scene: true, name, trying: t }).replace('<svg ', '<svg preserveAspectRatio="xMidYMid slice" ');
  };
  const commit = (next: Look, sound2: 'pop' | 'mrrp' | null = 'pop') => {
    back.push(JSON.stringify(look));
    if (back.length > 80) back.shift();
    fwd.length = 0;
    look = next;
    id = 'mine';
    trying = null;
    tryWorn = null;
    wear(critter());
    if (sound2) noise(sound2);
    render();
  };
  const change = (f: (l: Look) => void) => {
    const next = copyLook(look);
    f(next);
    commit(next);
  };

  // ---------- option grids ----------
  /** Every clickable option knows the look it makes, so pointing at it can show it before it's picked. */
  const make = new Map<string, (l: Look) => Look>();
  let seq = 0;
  const option = (f: (l: Look) => Look, on: boolean, pic: string, label: string, extra = '') => {
    const k = `o${seq++}`;
    make.set(k, f);
    return `<button class="opt${on ? ' on' : ''}" data-o="${k}" draggable="true" aria-pressed="${on}" title="${esc(label)}"${extra}><i>${pic}</i><span>${esc(label)}</span></button>`;
  };
  const with_ = (f: (l: Look) => void) => (l: Look) => {
    const n = copyLook(l);
    f(n);
    return n;
  };
  const headPic = (l: Look) => headSVG(l, false, { still: true, cls: 'th' });
  const dollPic = (l: Look, view: string, only?: Slot[]) => dollSVG(l, { view, only: only || [], k: undefined });
  const grid = (title: string, opts: Opt[], key: keyof Look, pic: (l: Look) => string) =>
    `<h3>${title}</h3><div class="opts">${opts
      .map(op => {
        const f = with_(l => ((l as any)[key] = op.v));
        // looks saved before a choice existed don't have it: they have its first option
        return option(f, ((look as any)[key] ?? opts[0].v) === op.v, pic(f(look)), op.name, ` data-pick="${String(key)}:${op.v}"`);
      })
      .join('')}</div>`;
  const toggles = (list: [keyof Look, string][]) =>
    `<div class="toggles">${list.map(([k, label]) => `<label class="tog"><input type="checkbox" data-flag="${String(k)}" ${(look as any)[k] ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>`;
  const dice = (what: string) => `<button class="tb dice" data-dice="${tab}">🎲 Mix up ${what}</button>`;

  const panes: Record<Tab, () => string> = {
    species: () =>
      `<p class="lead">Start from a species, then change any part: every hybrid is a few clicks away.</p>` +
      GROUPS.map(
        g =>
          `<h3>${g}</h3><div class="opts big">${SPECIES.filter(s => s.group === g)
            .map(s => {
              const f = (l: Look) => ({ ...copyLook(s.look), wear: l.wear, pose: l.pose, bg: l.bg });
              return option(f, look.species === s.id, headPic(s.look), s.name, ` data-species="${s.id}"`);
            })
            .join('')}</div>`,
      ).join(''),
    head: () =>
      dice('the head') +
      grid('Head shape', HEADS, 'head', headPic) +
      grid('Muzzle', MUZZLES, 'muzzle', headPic) +
      grid('Ears', EARS, 'ears', headPic) +
      grid('Horns and antlers', HORNS, 'horns', headPic) +
      toggles([
        ['cheeks', 'Cheek fluff'],
        ['whiskers', 'Whiskers'],
        ['spines', 'Spines'],
        ['gills', 'Gills'],
      ]),
    face: () =>
      dice('the face') +
      grid('Eyes', EYES, 'eyes', headPic) +
      toggles([
        ['odd', 'Odd eyes (each its own colour)'],
        ['darkSclera', 'Dark eye whites'],
        ['lashes', 'Lashes'],
      ]) +
      grid('Mouth', MOUTHS, 'mouth', headPic) +
      toggles([
        ['blush', 'Blush'],
        ['freckles', 'Freckles'],
      ]),
    body: () =>
      dice('the body') +
      grid('Build', BUILDS, 'build', l => dollPic(l, '40 150 220 280')) +
      grid('Lower body', LOWERS, 'lower', l => dollPic({ ...l, wings: 'none' }, '20 230 260 230')) +
      grid('Hands', DIGITS, 'hands', l => dollPic(l, '166 268 54 54')) +
      grid('Feet', DIGITS, 'feet', l => dollPic(l, '138 376 62 50')) +
      (look.lower === 'coil' ? '<p class="note">A serpent coil is its own tail, so the tail below shows with legs only.</p>' : '') +
      grid('Tail', TAILS, 'tail', l => dollPic({ ...l, wings: 'none' }, '126 150 170 170')) +
      grid('Wings', WINGS, 'wings', l => dollPic(l, '0 60 300 280')) +
      toggles([['chest', 'Chest fluff']]),
    marks: () =>
      `<p class="lead">Wear as many as you like. Markings use the Markings colour; tips and socks use their own.</p>` +
      dice('the markings') +
      `<div class="opts">${MARKS.map(m => {
        const f = with_(l => {
          l.marks = l.marks.includes(m.v) ? l.marks.filter(x => x !== m.v) : [...l.marks, m.v];
        });
        const show = with_(l => {
          if (!l.marks.includes(m.v)) l.marks = [...l.marks, m.v];
          l.wear = {};
        });
        return option(f, look.marks.includes(m.v), m.face ? headPic(show(look)) : dollPic(show(look), m.v === 'tailtip' || m.v === 'rings' ? '126 150 170 170' : '64 160 172 270'), m.name, ` data-pick="mark:${m.v}"`);
      }).join('')}</div>`,
    hair: () => dice('the hair') + grid('Hair and manes', HAIRS, 'hair', headPic),
    clothes: () => wardrobe(CLOTHES),
    extras: () => wardrobe(EXTRAS),
    scene: () =>
      `<h3>Backdrop</h3><div class="opts big">${SCENES.map(s => option(with_(l => (l.bg = s.id)), look.bg === s.id, `<svg viewBox="0 0 300 460" class="th">${s.draw(`sc${s.id}`)}</svg>`, s.name)).join('')}</div>` +
      grid('Pose', POSES, 'pose', l => dollPic({ ...l, bg: 'clear' }, '0 0 300 460')),
    saved: () => {
      const mine = saved();
      return (
        `<div class="row-go"><button class="tb hot" data-do="keep">${icon('shelf')}Save this one</button></div>` +
        `<h3>Saved</h3>${mine.length ? `<div class="opts big">${mine.map((s, i) => `<div class="saved-card"><button class="opt" data-load="${i}" title="Wear ${esc(s.name)}"><i>${headPic(s.look!)}</i><span>${esc(s.name || 'Friend')}</span></button><button class="ib del" data-del="${i}" aria-label="Delete ${esc(s.name)}" title="Delete">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="note">Nothing saved yet. Press <b>Save this one</b> to keep the fursona you\'re making here; you can keep as many as you like.</p>'}` +
        `<h3>Ready-made</h3><div class="opts big">${CRITTERS.map((s, i) => `<button class="opt" data-preset="${i}" data-id="${s.id}" title="Wear ${esc(s.name)}"><i>${headPic(lookOf(s))}</i><span>${esc(s.name)}</span></button>`).join('')}</div>`
      );
    },
  };

  function wardrobe(slots: Slot[]) {
    if (!slots.includes(slotTab)) slotTab = slots[0];
    const s = slotTab,
      worn = look.wear[s],
      items = ITEMS.filter(i => i.slot === s),
      headish = s === 'hat' || s === 'face' || s === 'jewel',
      legsOnly = s === 'legs' || s === 'feet',
      pic = (w: Worn | null) =>
        headish
          ? headSVG({ ...look, wear: w ? { [s]: w } : {} }, false, { still: true, cls: 'th', only: [s] })
          : dollSVG({ ...look, pose: 'stand', lower: legsOnly ? 'legs' : look.lower, wear: w ? { [s]: w } : {} }, { view: VIEW[s], only: [s], name }),
      none = option(with_(l => delete l.wear[s]), !worn, pic(null), 'Nothing');
    const list = items
      .map(it => {
        const w: Worn = worn?.id === it.id ? worn : { id: it.id, c1: it.c1, c2: it.c2, print: it.print };
        return option(with_(l => (l.wear[s] = { ...w })), worn?.id === it.id, pic(w), it.name, ` data-item="${it.id}"`);
      })
      .join('');
    const item = worn && itemById(worn.id);
    const prints =
      item?.prints
        ? `<h3>Print</h3><div class="seg prints">${PRINTS.map(p => `<button data-print="${p.print}" class="${(worn!.print || 'plain') === p.print ? 'on' : ''}">${p.name}</button>`).join('')}</div>`
        : '';
    return (
      `<div class="seg slots">${slots.map(x => `<button data-slot="${x}" class="${x === s ? 'on' : ''}">${SLOTS.find(y => y.slot === x)!.name}${look.wear[x] ? ' •' : ''}</button>`).join('')}</div>` +
      `<p class="lead">Point at something to try it on, press it to wear it, or drag it onto your fursona.</p>` +
      (look.lower === 'coil' && (legsOnly || s === 'bottom')
        ? `<p class="note">${legsOnly ? 'These' : 'Trouser legs'} don't show on a serpent coil. They stay on, and show again with legs.</p>`
        : '') +
      dice('the outfit') +
      `<div class="opts">${none}${list}</div>` +
      prints
    );
  }

  // ---------- the palette ----------
  function paintTargets(): { k: string; name: string; get: () => string; set: (c: string) => void }[] {
    if (tab === 'clothes' || tab === 'extras') {
      const w = look.wear[slotTab];
      if (!w) return [];
      return [
        { k: 'c1', name: 'Main colour', get: () => w.c1, set: c => change(l => (l.wear[slotTab]!.c1 = c)) },
        { k: 'c2', name: 'Second colour', get: () => w.c2, set: c => change(l => (l.wear[slotTab]!.c2 = c)) },
      ];
    }
    return PAINTS[tab]
      .filter(k => k !== 'eye2' || look.odd)
      .filter(k => k !== 'wing' || look.wings !== 'none')
      .map(k => ({
        k,
        name: COLOR_NAMES[k],
        get: () => look.colors[k],
        set: (c: string) =>
          change(l => {
            l.colors[k] = c;
            if (k === 'eye' && !l.odd) l.colors.eye2 = c;
            if (k === 'hair') l.colors.hair2 = light(c, 0.3);
            if (k === 'fur' && l.wings === 'none') l.colors.wing = c;
          }),
      }));
  }
  function drawPaint() {
    const t = paintTargets();
    if (!t.length) {
      paintBar.innerHTML = tab === 'clothes' || tab === 'extras' ? '<p class="note">Put something on to paint it.</p>' : '';
      paintBar.hidden = !(tab === 'clothes' || tab === 'extras');
      return;
    }
    paintBar.hidden = false;
    if (!t.some(x => x.k === paint)) paint = t[0].k as any;
    const cur = t.find(x => x.k === paint)!;
    paintBar.innerHTML =
      `<div class="targets" role="radiogroup" aria-label="What to paint">${t.map(x => `<button role="radio" aria-checked="${x.k === paint}" data-paint="${x.k}" class="${x.k === paint ? 'on' : ''}"><b style="background:${x.get()}"></b>${x.name}</button>`).join('')}</div>` +
      `<div class="swatches">${[...recent, ...PALETTE.filter(c => !recent.includes(c))].slice(0, 42).map(c => `<button data-swatch="${c}" style="background:${c}" aria-label="${c}" class="${c.toLowerCase() === cur.get().toLowerCase() ? 'on' : ''}"></button>`).join('')}<label class="custom" title="Any colour"><input type="color" value="${cur.get()}" data-custom><span>+</span></label></div>`;
  }
  const setColor = (c: string) => {
    const t = paintTargets().find(x => x.k === paint);
    if (!t) return;
    const was = recent.indexOf(c);
    if (was >= 0) recent.splice(was, 1);
    recent.unshift(c);
    if (recent.length > 6) recent.pop();
    t.set(c);
  };

  // ---------- drawing it all ----------
  function render() {
    draw();
    make.clear();
    seq = 0;
    d.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => {
      b.classList.toggle('on', b.dataset.tab === tab);
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    d.querySelectorAll<HTMLElement>('[data-pose]').forEach(b => b.classList.toggle('on', b.dataset.pose === look.pose));
    const top = pane.scrollTop;
    pane.innerHTML = panes[tab]();
    pane.scrollTop = top;
    drawPaint();
    $<HTMLButtonElement>('[data-do=undo]').disabled = !back.length;
    $<HTMLButtonElement>('[data-do=redo]').disabled = !fwd.length;
  }

  // ---------- dice ----------
  const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
  const chance = (p: number) => Math.random() < p;
  function rollColors(l: Look) {
    if (chance(0.5)) return; // keep the species' own colours half the time
    const h = Math.random() * 360,
      h2 = (h + 150 + Math.random() * 60) % 360,
      c = l.colors;
    c.fur = hsl(h, 0.45 + Math.random() * 0.4, 0.45 + Math.random() * 0.2);
    c.fur2 = hsl(h, 0.5, 0.22 + Math.random() * 0.15);
    c.fur3 = chance(0.5) ? c.fur2 : hsl(h2, 0.6, 0.55);
    c.belly = hsl(h, 0.4, 0.9);
    c.inner = hsl(h2, 0.7, 0.72);
    c.eye = c.eye2 = hsl(h2, 0.75, 0.5);
    c.hair = hsl(h2, 0.65, 0.5);
    c.hair2 = hsl((h2 + 40) % 360, 0.7, 0.7);
    c.wing = chance(0.5) ? c.fur : c.fur2;
  }
  const outfitColor = () => pick(PALETTE.slice(0, 18).concat(['#26222b', '#f4f1ec', '#4a6fa5', '#3f5f8f']));
  function rollOutfit(l: Look, slots: Slot[]) {
    for (const s of slots) {
      const must = s === 'top' || s === 'bottom' || s === 'feet';
      if (!must && !chance(s === 'outer' ? 0.35 : 0.3)) {
        delete l.wear[s];
        continue;
      }
      const it = pick(ITEMS.filter(i => i.slot === s && !(s === 'bottom' && l.wear.top?.id === 'dress')));
      if (!it) continue;
      l.wear[s] = { id: it.id, c1: chance(0.6) ? it.c1 : outfitColor(), c2: chance(0.6) ? it.c2 : outfitColor(), print: it.prints && chance(0.3) ? pick(PRINTS).print : it.print };
    }
    if (l.wear.top?.id === 'dress') delete l.wear.bottom;
  }
  function roll(what: Tab | 'all') {
    change(l => {
      if (what === 'all' || what === 'species') {
        const total = SPECIES.reduce((a, s) => a + s.weight, 0);
        let r = Math.random() * total,
          s = SPECIES[0];
        for (const x of SPECIES) if ((r -= x.weight) <= 0) {
          s = x;
          break;
        }
        Object.assign(l, copyLook(s.look), { wear: l.wear, pose: l.pose, bg: l.bg });
        rollColors(l);
        l.eyes = chance(0.3) ? pick(EYES).v as any : l.eyes;
        l.hair = chance(0.4) ? (pick(HAIRS).v as any) : l.hair;
        if (chance(0.4)) l.marks = [...new Set([...l.marks, pick(MARKS).v])];
      }
      if (what === 'head') {
        l.ears = pick(EARS).v as any;
        if (chance(0.3)) l.horns = pick(HORNS).v as any;
        l.cheeks = chance(0.6);
      }
      if (what === 'face') {
        l.eyes = pick(EYES).v as any;
        l.mouth = pick(MOUTHS).v as any;
        l.lashes = chance(0.3);
        l.blush = chance(0.6);
        l.freckles = chance(0.2);
      }
      if (what === 'body') {
        l.build = pick(BUILDS).v as any;
        l.tail = pick(TAILS).v as any;
        l.lower = chance(0.1) ? 'coil' : 'legs';
        if (chance(0.25)) l.wings = pick(WINGS).v as any;
      }
      if (what === 'marks') {
        const n = 1 + Math.floor(Math.random() * 3);
        l.marks = (['belly'] as Mark[]).concat(...Array.from({ length: n }, () => pick(MARKS).v)).filter((m, i, a) => a.indexOf(m) === i);
        l.colors.fur2 = hsl(Math.random() * 360, 0.5, 0.3);
      }
      if (what === 'hair') {
        l.hair = pick(HAIRS).v as any;
        l.colors.hair = hsl(Math.random() * 360, 0.7, 0.55);
        l.colors.hair2 = light(l.colors.hair, 0.35);
      }
      if (what === 'all' || what === 'clothes' || what === 'extras')
        rollOutfit(l, what === 'clothes' ? CLOTHES : what === 'extras' ? EXTRAS : [...CLOTHES, ...EXTRAS]);
      if (what === 'all') {
        l.pose = pick(POSES).v as any;
        l.bg = pick(SCENES.filter(s => s.id !== 'clear')).id;
        if (!chance(0.3)) l.build = 'average';
      }
    });
    if (what === 'all' || what === 'species') {
      const s = speciesById(look.species);
      if (s) {
        kind = s.name.replace(/ \(.*\)$/, '');
        kd.value = kind;
        wear(critter());
      }
    }
    noise('mrrp');
  }

  // ---------- picture ----------
  async function picture() {
    const svg = dollSVG(look, { scene: true, name }),
      img = new Image(),
      url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      await new Promise<void>((ok, bad) => {
        img.onload = () => ok();
        img.onerror = () => bad(new Error('The picture could not be drawn.'));
        img.src = url;
      });
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 1380;
      c.getContext('2d')!.drawImage(img, 0, 0, 900, 1380);
      const blob: Blob = await new Promise((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('The picture could not be made.'))), 'image/png'));
      const w = await platform.saveFile(`${(name || 'My fursona').replace(/[^\p{L}\p{N} ._-]/gu, '')}.png`, await blob.arrayBuffer());
      if (w) toast('Picture saved.');
    } catch (e: any) {
      toast(e.message, 'bad');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ---------- events ----------
  d.addEventListener('click', e => {
    const t = e.target as HTMLElement,
      q = (s: string) => t.closest<HTMLElement>(s);
    let b: HTMLElement | null;
    if ((b = q('[data-tab]'))) {
      tab = b.dataset.tab as Tab;
      pane.scrollTop = 0;
      render();
    } else if ((b = q('[data-o]'))) {
      const f = make.get(b.dataset.o!);
      if (f) {
        const sp = b.dataset.species;
        commit(f(look));
        if (sp) {
          kind = speciesById(sp)!.name.replace(/ \(.*\)$/, '');
          kd.value = kind;
          wear(critter());
        }
      }
    } else if ((b = q('[data-pose]'))) change(l => (l.pose = b!.dataset.pose as any));
    else if ((b = q('[data-slot]'))) {
      slotTab = b.dataset.slot as Slot;
      render();
    } else if ((b = q('[data-print]'))) change(l => (l.wear[slotTab]!.print = b!.dataset.print as Print));
    else if ((b = q('[data-paint]'))) {
      paint = b.dataset.paint as any;
      drawPaint();
    } else if ((b = q('[data-swatch]'))) setColor(b.dataset.swatch!);
    else if ((b = q('[data-dice]'))) roll(b.dataset.dice as Tab);
    else if ((b = q('[data-load]'))) {
      const s = saved()[+b.dataset.load!];
      if (s) load(s);
    } else if ((b = q('[data-preset]'))) load(CRITTERS[+b.dataset.preset!]);
    else if ((b = q('[data-del]'))) {
      // two presses: the first asks, the second deletes
      const l = saved(),
        s = l[+b.dataset.del!];
      if (s && b.dataset.sure) {
        l.splice(+b.dataset.del!, 1);
        keepSaved(l);
        toast(`${s.name || 'That fursona'} is deleted.`);
        render();
      } else if (s) {
        b.dataset.sure = '1';
        b.classList.add('sure');
        b.title = `Press again to delete ${s.name || 'this fursona'}`;
        toast(`Press the bin again to delete ${s.name || 'this fursona'}.`);
      }
    } else if ((b = q('[data-do]'))) {
      const what = b.dataset.do;
      if (what === 'undo' && back.length) {
        fwd.push(JSON.stringify(look));
        look = JSON.parse(back.pop()!);
        wear(critter());
        render();
      } else if (what === 'redo' && fwd.length) {
        back.push(JSON.stringify(look));
        look = JSON.parse(fwd.pop()!);
        wear(critter());
        render();
      } else if (what === 'dice') roll('all');
      else if (what === 'png') void picture();
      else if (what === 'keep') {
        const l = saved(),
          c = { ...critter(), id: `s${Date.now().toString(36)}` },
          at = l.findIndex(s => s.name === c.name && s.name);
        if (at >= 0) l[at] = c;
        else l.unshift(c);
        keepSaved(l);
        toast(`${c.name || 'Your fursona'} is saved in My critters.`);
        if (tab === 'saved') render();
      } else if (what === 'fig' || what === 'badge') {
        d.close();
        what === 'fig' ? after.figure() : after.badge();
      } else if (what === 'done') d.close();
    }
  });
  function load(s: Sona) {
    back.push(JSON.stringify(look));
    fwd.length = 0;
    look = copyLook(lookOf(s));
    name = s.name;
    kind = s.kind;
    pronouns = s.pronouns || '';
    id = s.id;
    nm.value = name;
    kd.value = kind;
    pr.value = pronouns;
    wear(critter());
    noise('pop');
    render();
  }
  d.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.flag) change(l => ((l as any)[t.dataset.flag!] = t.checked));
    else if (t.dataset.custom !== undefined) setColor(t.value);
    else if (t.dataset.snd !== undefined) {
      sound(t.checked);
      noise('mrrp');
    }
  });
  d.addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t === nm || t === kd || t === pr) {
      name = nm.value;
      kind = kd.value;
      pronouns = pr.value;
      wear(critter());
      draw();
    }
  });
  // trying things on: pointing at an option shows it on the doll
  d.addEventListener('pointerover', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-o]');
    if (!b || e.pointerType === 'touch') return;
    const f = make.get(b.dataset.o!);
    if (f) {
      trying = f(look);
      draw();
    }
  });
  d.addEventListener('pointerout', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-o]');
    if (!b || (e.relatedTarget as HTMLElement | null)?.closest?.('[data-o]') === b) return;
    if (trying) {
      trying = null;
      draw();
    }
  });
  // dragging things onto the doll, as with the old paper doll sets
  d.addEventListener('dragstart', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-o]');
    if (b && e.dataTransfer) {
      e.dataTransfer.setData('text/x-furform-option', b.dataset.o!);
      e.dataTransfer.effectAllowed = 'copy';
    }
  });
  stage.addEventListener('dragover', e => {
    if (e.dataTransfer?.types.includes('text/x-furform-option')) {
      e.preventDefault();
      stage.classList.add('drop');
    }
  });
  stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
  stage.addEventListener('drop', e => {
    e.preventDefault();
    stage.classList.remove('drop');
    const f = make.get(e.dataTransfer?.getData('text/x-furform-option') || '');
    if (f) commit(f(look));
  });
  d.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      (d.querySelector(`[data-do=${e.shiftKey ? 'redo' : 'undo'}]`) as HTMLButtonElement)?.click();
    }
  });
  render();
}
