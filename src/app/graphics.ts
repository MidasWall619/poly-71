// How hard the 3D views work. "Full" draws with smoothed edges, at full sharpness on high-density screens, with soft
// shadows. "Light" skips all three, which roughly quarters the drawing work, for machines with weak or no graphics
// hardware. "Auto" (the default) picks Light when the graphics are done in software or the machine is small.
//
// The person can choose with the command `graphics light`, `graphics full` or `graphics auto`.

export type Quality = 'full' | 'light';
/** What the person can choose: a quality, or auto to let the app decide. */
export type Choice = Quality | 'auto';
const KEY = 'kk.graphics';

/** What the person chose; 'auto' if nothing. */
export function choice(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'full' || v === 'light' ? v : 'auto';
  } catch {
    return 'auto';
  }
}
/** Saves the person's choice. Call viewport.applyGraphics() afterwards to use it. */
export function choose(c: Choice) {
  try {
    if (c === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, c);
  } catch {
    /* storage off: the choice lasts until the app closes */
  }
  decided = undefined;
}

let decided: { q: Quality; why: string } | undefined;
/** The quality in effect, and why. */
export function quality(): { q: Quality; why: string } {
  if (decided) return decided;
  const c = choice();
  if (c !== 'auto') return (decided = { q: c, why: 'your choice' });
  const weak = weakMachine();
  return (decided = weak ? { q: 'light', why: weak } : { q: 'full', why: 'this machine handles it' });
}

/** A reason this machine needs the light setting, or '' if it doesn't. */
function weakMachine(): string {
  const cores = navigator.hardwareConcurrency || 4,
    memory = (navigator as any).deviceMemory as number | undefined;
  if (cores <= 2) return 'only two processor cores';
  if (memory !== undefined && memory <= 2) return 'two gigabytes of memory or less';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return 'no graphics hardware in use';
  } catch {
    return 'graphics could not be checked';
  }
  return '';
}

/** Settings for a three.js renderer. Smoothing can only be set when a view is made, so a change shows on next start. */
export function rendererSettings() {
  const light = quality().q === 'light';
  return {
    antialias: !light,
    pixelRatio: light ? 1 : Math.min(2, devicePixelRatio || 1),
    shadows: !light,
  };
}
