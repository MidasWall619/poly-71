// Puts a fursona together: the backdrop, wings and tail, legs, torso, clothes, arms and head, each item
// in its layer. Also the head on its own (the corner critter and the cards), and the bridge from the
// simple critters older versions saved.
import type { Look, Slot, Worn } from './model';
import { ink } from './colour';
import { arm, body, coil, coilShadow, hand, legs, shadow, tail, torso, wings, type Body } from './body';
import { chin, hairBehind, head, type HeadExtras } from './head';
import { itemById, printDef, type Ctx, type Item } from './wardrobe';
import { sceneById } from './scenes';
import { mirror, n } from './geo';

let seq = 0;
/** A fresh prefix for one drawing's ids, so several drawings can share a page. */
export const fresh = () => `q${(++seq).toString(36)}`;

/** The head's scale on the body and where it sits. */
const HEAD_SCALE = 1.3;
const headAt = (l: Look) => `translate(${150 - 60 * HEAD_SCALE} ${n(57 - (chin(l) - 99) * HEAD_SCALE)}) scale(${HEAD_SCALE})`;

interface Dressed {
  item: Item;
  x: Ctx;
}
/** The worn items with what each draws with; prints become patterns in defs. */
function dress(l: Look, B: Body, k: string, name: string, wear: Partial<Record<Slot, Worn>>) {
  const defs: string[] = [],
    on: Partial<Record<Slot, Dressed>> = {};
  for (const [slot, w] of Object.entries(wear) as [Slot, Worn][]) {
    const item = w && itemById(w.id);
    if (!item) continue;
    const print = w.print || item.print || 'plain',
      pid = `${k}p${slot}`;
    if (print !== 'plain') defs.push(printDef(pid, print, w.c1, w.c2));
    on[slot] = { item, x: { B, l, k: `${k}${slot}`, f1: print === 'plain' ? w.c1 : `url(#${pid})`, c1: w.c1, c2: w.c2, line: ink(w.c1), name } };
  }
  return { defs: defs.join(''), on };
}

/** Head-frame clothing for the head drawing. */
function headExtras(on: Partial<Record<Slot, Dressed>>): HeadExtras {
  const hat = on.hat,
    face = on.face,
    jewel = on.jewel;
  return {
    hatBack: hat?.item.hatBack?.(hat.x),
    hatLow: hat?.item.hatLow?.(hat.x),
    hatHigh: hat?.item.hatHigh?.(hat.x),
    face: face?.item.face?.(face.x),
    jewel: jewel?.item.jewel ? (rx, ry) => jewel.item.jewel!(jewel.x, rx, ry) : undefined,
  };
}

export interface DollOpts {
  name?: string;
  /** Draw the backdrop. */
  scene?: boolean;
  /** Show only these slots' items (for the wardrobe's little pictures). */
  only?: Slot[];
  /** Leave the head off. */
  headless?: boolean;
  /** viewBox to crop to. */
  view?: string;
  /** Wear this instead, for trying an item on. */
  trying?: { slot: Slot; worn: Worn | null };
  k?: string;
}

/** The whole fursona as an SVG element. */
export function dollSVG(l: Look, o: DollOpts = {}): string {
  const k = o.k || fresh(),
    B = body(l.build),
    wear: Partial<Record<Slot, Worn>> = { ...l.wear };
  if (o.trying) {
    if (o.trying.worn) wear[o.trying.slot] = o.trying.worn;
    else delete wear[o.trying.slot];
  }
  if (o.only) for (const s of Object.keys(wear) as Slot[]) if (!o.only.includes(s)) delete wear[s];
  const { defs, on } = dress(l, B, k, o.name || '', wear),
    lay = (slot: Slot, f: keyof Item) => {
      const d = on[slot];
      const fn = d && (d.item[f] as ((x: Ctx) => string) | undefined);
      return fn ? fn(d!.x) : '';
    },
    legLay = (slot: Slot) => {
      const s = lay(slot, 'leg');
      return s ? s + mirror(s, B.cx) : '';
    },
    bottomOver = on.bottom?.item.over,
    snake = l.lower === 'coil',
    // on a serpent's coil there are no legs: legwear, shoes and trouser legs are left off
    bottom = (snake ? '' : legLay('bottom')) + lay('bottom', 'torso'),
    armWorn = (m: number) => ({
      upper: lay('top', 'upper') + lay('outer', 'upper'),
      fore: lay('top', 'fore') + lay('outer', 'fore'),
      hand: lay('hands', 'hand'),
      held: m > 0 ? lay('held', 'held') : '',
    }),
    hx = headExtras(on),
    scene = o.scene ? sceneById(l.bg).draw(k) : '';
  const parts = [
    `<defs>${defs}</defs>`,
    scene,
    snake ? coilShadow(B) : shadow(B),
    wings(B, l),
    lay('back', 'behind'),
    lay('top', 'behind') + lay('outer', 'behind'),
    o.headless ? '' : `<g transform="${headAt(l)}">${hairBehind(l, k)}</g>`,
    snake ? '' : tail(B, l, k),
    snake ? coil(B, l, k) : legs(B, l, k) + legLay('legs') + legLay('feet'),
    torso(B, l, k),
    bottomOver ? '' : bottom,
    lay('top', 'torso'),
    lay('outer', 'torso'),
    bottomOver ? bottom : '',
    lay('neck', 'torso'),
    lay('back', 'torso'),
    lay('badge', 'torso'),
    arm(B, l, -1, armWorn(-1)),
    arm(B, l, 1, armWorn(1)),
    o.headless ? '' : `<g transform="${headAt(l)}">${head(l, k, { ...hx, skipBack: true, still: true })}</g>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="doll" viewBox="${o.view || '0 0 300 460'}" aria-hidden="true">${parts.join('')}</svg>`;
}

/** The head on its own, as the corner critter and the cards show it, with paws in front if asked. */
export function headSVG(l: Look, paws = false, opts: { only?: Slot[]; trying?: { slot: Slot; worn: Worn | null }; k?: string; cls?: string; still?: boolean } = {}): string {
  const k = opts.k || fresh(),
    B = body(l.build),
    wear: Partial<Record<Slot, Worn>> = { ...l.wear };
  if (opts.trying) {
    if (opts.trying.worn) wear[opts.trying.slot] = opts.trying.worn;
    else delete wear[opts.trying.slot];
  }
  const keep: Slot[] = opts.only || ['hat', 'face', 'jewel'];
  for (const s of Object.keys(wear) as Slot[]) if (!keep.includes(s)) delete wear[s];
  const { defs, on } = dress(l, B, k, '', wear),
    bottom = Math.max(106, chin(l) + 6),
    hx = headExtras(on);
  let pawArt = '';
  if (paws) {
    const c = l.colors,
      fill = l.marks.includes('socks') ? c.fur3 : c.fur,
      pb = { ...B, Fa: 0, hr: 13 };
    pawArt = [24, 96]
      .map(x => `<g class="paw" transform="translate(${x} ${bottom - 14})">${hand(pb, l.hands, c, fill)}</g>`)
      .join('');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${opts.cls || 'crit'}" viewBox="0 -24 120 ${bottom + 24}" aria-hidden="true"><defs>${defs}</defs>${head(l, k, { ...hx, cutAt: bottom, still: opts.still })}${pawArt}</svg>`;
}
