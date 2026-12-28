// 3Dconnexion SpaceMouse (and other six-axis controllers that speak the same USB HID reports), read with WebHID in
// Chrome, Edge and the desktop app. Push, pull, tilt and twist the cap to fly the view round the design, or switch
// to moving the picked part. No driver of FurForm's own: the reports are read straight from the device.
//
// The reports (3Dconnexion's USB HID layout, as libspnav and spacenavd read it): report 1 carries the three pushes
// (x right, y towards you... see AXES), each a signed 16-bit number, and on newer models all six axes at once;
// report 2 carries the three turns; report 3 carries the buttons as bits.
import * as THREE from 'three';
import { viewport } from './view';
import { docStore, boundsAll, tidy3, turn, onPlate } from './store';
import { toast } from './tools';
import type { V3 } from '../shared/types';

/** The makers' USB vendor numbers: 3Dconnexion's own, and Logitech's from the years it owned 3Dconnexion. */
export const VENDORS = [0x256f, 0x046d];
/** USB HID's "multi-axis controller" (generic desktop page, usage 8): what a SpaceMouse says it is. */
const FILTERS = VENDORS.map(vendorId => ({ vendorId, usagePage: 1, usage: 8 }));

/** The six motions, in the order the device sends them. */
export const AXES = [
  'Slide sideways',
  'Push and pull',
  'Lift and press',
  'Tilt forward',
  'Roll sideways',
  'Twist',
] as const;

export interface SmSettings {
  /** View flies the camera round the design; part moves the picked parts. */
  mode: 'view' | 'part';
  /** How fast, 0.2 to 3. */
  speed: number;
  /** Only the strongest motion counts, so a push doesn't drift into a tilt. */
  dominant: boolean;
  /** Each axis turned the other way, if it feels backwards. */
  invert: boolean[];
  /** Roll the cap sideways to spin as well (the view keeps the plate level, so roll has nothing of its own to do). */
  rollSpins: boolean;
}
const DEFAULTS: SmSettings = {
  mode: 'view',
  speed: 1,
  dominant: false,
  invert: [false, false, false, false, false, false],
  rollSpins: false,
};
const KEY = 'kk.spacemouse';
export function settings(): SmSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}
export function save(s: SmSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

/** Raw device readings, scaled to about -1..1 (the caps read up to about ±350). */
const axes = [0, 0, 0, 0, 0, 0];
let buttons = 0,
  device: any = null,
  last = 0,
  looping = false,
  moved = false,
  idle: any = null,
  start: typeof docStore.doc | null = null;
const listeners = new Set<() => void>();
export const state = {
  get axes() {
    return axes;
  },
  get buttons() {
    return buttons;
  },
  get name(): string {
    return device?.productName || '';
  },
  get connected() {
    return !!device;
  },
  /** WebHID is there (Chrome, Edge and the desktop app; not Safari, Firefox or the phone apps). */
  get available() {
    return typeof navigator !== 'undefined' && 'hid' in navigator;
  },
};
export const onChange = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const tell = () => listeners.forEach(f => f());

/** Reads one input report. Exported so the tests can feed it made-up ones. */
export function report(id: number, d: DataView) {
  const n = (o: number) => (o + 2 <= d.byteLength ? Math.max(-1, Math.min(1, d.getInt16(o, true) / 350)) : 0);
  if (id === 1) {
    axes[0] = n(0);
    axes[1] = n(2);
    axes[2] = n(4);
    if (d.byteLength >= 12) {
      // newer models send all six in one report
      axes[3] = n(6);
      axes[4] = n(8);
      axes[5] = n(10);
    }
  } else if (id === 2) {
    axes[3] = n(0);
    axes[4] = n(2);
    axes[5] = n(4);
  } else if (id === 3) {
    let b = 0;
    for (let i = 0; i < Math.min(4, d.byteLength); i++) b |= d.getUint8(i) << (8 * i);
    const pressed = b & ~buttons;
    buttons = b;
    if (pressed & 1) press(0);
    if (pressed & 2) press(1);
  }
  tell();
  go();
}
/** Left button: fit the view to the picked parts (or everything). Right button: switch between view and part. */
function press(i: number) {
  if (i === 0) viewport.fit();
  else {
    const s = settings();
    s.mode = s.mode === 'view' ? 'part' : 'view';
    save(s);
    toast(s.mode === 'view' ? 'SpaceMouse moves the view.' : 'SpaceMouse moves the picked part.');
    tell();
  }
}

const go = () => {
  if (looping) return;
  looping = true;
  last = performance.now();
  requestAnimationFrame(frame);
};
/** One step of motion: what the cap is doing now, for as long as the frame took. */
function frame(t: number) {
  const dt = Math.min(0.25, Math.max(0, (t - last) / 1000)); // the same speed on slow screens; no leap after a pause
  last = t;
  const s = settings(),
    v = axes.map((a, i) => {
      const x = Math.abs(a) < 0.06 ? 0 : a * (s.invert[i] ? -1 : 1);
      return x * Math.abs(x) * s.speed; // gentle near the middle, quick at full push
    });
  if (s.dominant) {
    const k = v.reduce((b, x, i) => (Math.abs(x) > Math.abs(v[b]) ? i : b), 0);
    v.forEach((_, i) => i !== k && (v[i] = 0));
  }
  if (s.rollSpins) v[5] += v[4];
  if (v.some(x => x)) {
    if (s.mode === 'part' && docStore.picked.length) movePart(v, dt);
    else moveView(v, dt);
    requestAnimationFrame(frame);
  } else {
    looping = false;
    if (moved) settle();
  }
}

/**
 * The view, as 3Dconnexion's "object mode": the design goes the way the cap is pushed. Slide and lift pan, push and
 * pull zoom, tilt swings the view over the top, twist spins it round the plate's up. The plate stays level.
 */
export function moveView(v: number[], dt: number) {
  const cam = viewport.cam,
    o = viewport.orbit,
    t = o.target,
    off = cam.position.clone().sub(t),
    dist = off.length(),
    R = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0),
    U = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
  // pan: the design follows the cap, so the camera goes the other way
  const pan = R.multiplyScalar(-v[0] * dist * 0.9 * dt).add(U.multiplyScalar(v[2] * dist * 0.9 * dt));
  t.add(pan);
  // spin about the plate's up, through the turning point
  off.applyAxisAngle(new THREE.Vector3(0, 0, 1), -v[5] * 2.1 * dt);
  // tilt over the top, never past straight down or straight up
  const right = new THREE.Vector3(0, 0, 1).cross(off).normalize(),
    tilted = off.clone().applyAxisAngle(right, v[3] * 1.6 * dt),
    up = tilted.clone().normalize().z;
  if (Math.abs(up) < 0.995) off.copy(tilted);
  // zoom: pushing the cap away sends the design away
  off.multiplyScalar(Math.exp(v[1] * 1.4 * dt));
  const len = Math.min(o.maxDistance, Math.max(o.minDistance, off.length()));
  off.setLength(len);
  cam.position.copy(t).add(off);
  o.update();
  viewport.draw();
}

/**
 * The picked parts: slide and push move them across the plate as you see it, lift raises them, twist turns them
 * round the plate's up. One undo step when the cap is let go.
 */
export function movePart(v: number[], dt: number) {
  if (!moved) {
    moved = true;
    start = docStore.doc;
  }
  const l = docStore.picked.filter(n => !n.locked);
  if (!l.length) return;
  const b = boundsAll(l),
    size = Math.max(20, b.getSize(new THREE.Vector3()).length()),
    cam = viewport.cam,
    fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 2).negate().setZ(0).normalize(),
    right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0).setZ(0).normalize(),
    k = size * 0.8 * dt,
    d = right
      .multiplyScalar(v[0] * k)
      .add(fwd.multiplyScalar(-v[1] * k))
      .add(new THREE.Vector3(0, 0, -v[2] * k)),
    spin = (-v[5] * 90 * dt) as number;
  const ids = new Set(l.map(n => n.id));
  docStore.live({
    ...docStore.doc,
    nodes: docStore.doc.nodes.map(n => {
      if (!ids.has(n.id)) return n;
      let m = { ...n, pos: tidy3([n.pos[0] + d.x, n.pos[1] + d.y, n.pos[2] + d.z]) as V3 };
      if (spin) m = onPlate(m, { ...m, ...turn(m, [0, 0, 1], spin, false) });
      return m;
    }),
  });
  viewport.draw();
  clearTimeout(idle);
}
/** The cap let go after moving parts: keep the change as one step. */
function settle() {
  moved = false;
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (start && start !== docStore.doc) docStore.commit();
    start = null;
  }, 250);
}

async function use(d: any) {
  if (device === d) return;
  try {
    if (!d.opened) await d.open();
  } catch (e: any) {
    toast(
      `${d.productName || 'The SpaceMouse'} is busy: another program has it open. On a Mac, quit 3Dconnexion's 3DxWare (or turn off its control of FurForm), then connect again.`,
      'bad',
    );
    return;
  }
  device = d;
  d.addEventListener('inputreport', (e: any) => report(e.reportId, e.data));
  tell();
}
/** Picks up a SpaceMouse this browser has been allowed to use before, and any plugged in later. */
export async function init() {
  if (!state.available) return;
  const hid = (navigator as any).hid;
  hid.addEventListener('connect', (e: any) => VENDORS.includes(e.device.vendorId) && use(e.device));
  hid.addEventListener('disconnect', (e: any) => {
    if (e.device === device) {
      device = null;
      axes.fill(0);
      tell();
    }
  });
  try {
    const l = (await hid.getDevices()).filter((d: any) => VENDORS.includes(d.vendorId));
    if (l.length) await use(l[0]);
  } catch {}
}
/** Asks to use a SpaceMouse (the browser shows its list; this has to come from a click). */
export async function connect() {
  if (!state.available) {
    toast("This browser can't read a SpaceMouse. Use Chrome or Edge, or the FurForm desktop app.", 'bad');
    return;
  }
  try {
    const l = await (navigator as any).hid.requestDevice({ filters: FILTERS });
    if (!l.length) return;
    await use(l[0]);
    if (device) toast(`${device.productName || 'SpaceMouse'} connected.`);
  } catch (e: any) {
    toast("Couldn't connect the SpaceMouse: " + (e?.message || e), 'bad');
  }
}
