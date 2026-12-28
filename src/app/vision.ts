// Spectrum vision: see the circuit by what it gives off, anywhere from mains hum to gamma rays, with an equaliser to
// pick out the wavelengths you want, the way you'd isolate a band of a mix.
import { BANDS, NB, DECADES, binF, seen, sToB, sToE, type EmReport } from '../shared/emspec';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** One band of spectrum vision's equaliser: centre frequency, width, gain. */
export interface Band {
  f: number;
  w: number;
  g: number;
}
interface State {
  mode: 'isolate' | 'eq';
  bands: Band[];
  sel: number;
  r: number;
  range: number;
  preset: string;
}
const lg = Math.log10;
/** Photons per second per square metre through the equaliser: below one an hour, no detector would ever see it. */
const photons = (S: ArrayLike<number>, G: Float64Array) => {
    let n = 0;
    for (let i = 0; i < NB; i++) n += (S[i] * G[i]) / (6.62607e-34 * binF(i));
    return n;
  },
  SEEN = 1 / 3600;
/** Ready-made spectrum vision settings (everything, what your eye sees, and so on). */
export const PRESETS: Record<string, { name: string; mode: 'isolate' | 'eq'; bands: Band[] }> = {
  all: { name: 'Everything', mode: 'eq', bands: [] },
  eye: { name: 'Your eyes (light)', mode: 'isolate', bands: [{ f: 5.5e14, w: 0.3, g: 0 }] },
  thermal: { name: 'Thermal camera, 8–14 µm', mode: 'isolate', bands: [{ f: 2.8e13, w: 0.24, g: 0 }] },
  night: { name: 'Night vision, near infrared', mode: 'isolate', bands: [{ f: 3.5e14, w: 0.14, g: 0 }] },
  uv: { name: 'Black light, UV-A', mode: 'isolate', bands: [{ f: 8.5e14, w: 0.1, g: 0 }] },
  hum: { name: 'Mains hum and its harmonics', mode: 'isolate', bands: [{ f: 200, w: 1.1, g: 0 }] },
  audio: { name: 'Audio-frequency fields', mode: 'isolate', bands: [{ f: 630, w: 3, g: 0 }] },
  am: { name: 'AM radio band', mode: 'isolate', bands: [{ f: 9.5e5, w: 0.5, g: 0 }] },
  sw: { name: 'Shortwave', mode: 'isolate', bands: [{ f: 9.5e6, w: 1, g: 0 }] },
  wifi: { name: 'Microwave, Wi-Fi', mode: 'isolate', bands: [{ f: 2.45e9, w: 0.2, g: 0 }] },
  xray: { name: 'X-rays', mode: 'isolate', bands: [{ f: 1e18, w: 2.6, g: 0 }] },
  gamma: { name: 'Gamma rays', mode: 'isolate', bands: [{ f: 1e20, w: 1.4, g: 0 }] },
};
let visionNow: State = {
  mode: 'isolate',
  bands: PRESETS.eye.bands.map(b => ({ ...b })),
  sel: 0,
  r: 0.3,
  range: 6,
  preset: 'eye',
};
try {
  const s = JSON.parse(localStorage.getItem('kk.vision') ?? 'null');
  if (s?.bands) visionNow = { ...visionNow, ...s };
} catch {
  /* storage off */
}
const save = () => {
  try {
    localStorage.setItem('kk.vision', JSON.stringify(visionNow));
  } catch {
    /* storage off */
  }
};

/** The equaliser as a power gain for bin i. */
export function gainOf(s: State = visionNow) {
  const g = new Float64Array(NB);
  for (let i = 0; i < NB; i++) {
    const x = lg(binF(i));
    if (s.mode === 'isolate') {
      let best = 0;
      for (const b of s.bands) {
        const z = Math.abs(x - lg(b.f)) / (b.w / 2);
        best = Math.max(best, Math.pow(10, b.g / 10) * Math.exp(-Math.pow(z, 6) * 0.6931));
      }
      g[i] = best;
    } else {
      let db = 0;
      for (const b of s.bands) db += b.g * Math.exp(-0.5 * Math.pow((x - lg(b.f)) / (b.w / 2.355), 2));
      g[i] = Math.pow(10, db / 10);
    }
  }
  return g;
}
const hsl = (h: number, l = 0.55) => {
  const a = 0.9 * Math.min(l, 1 - l),
    f = (n: number) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
};
/** What each part looks like through the equaliser: a colour (true colour where it's light, false colour by frequency elsewhere) and a brightness. */
export function tints(rep: EmReport | null) {
  const out = new Map<string, { hex: string; k: number; v: number }>();
  if (!rep) return out;
  const G = gainOf();
  let lo = NB,
    hi = 0,
    gm = 0;
  for (let i = 0; i < NB; i++) gm = Math.max(gm, G[i]);
  for (let i = 0; i < NB; i++)
    if (G[i] > gm * 0.01) {
      lo = Math.min(lo, i);
      hi = Math.max(hi, i);
    }
  // heat and light are seen by how bright a surface is (power per area); fields by how strong the source is
  const tot: { s: EmReport['srcs'][number]; I: number; B: number; vis: number; xc: number }[] = rep.srcs.map(s => {
      let I = 0,
        vis = 0,
        xc = 0,
        opt = 0;
      for (let i = 0; i < NB; i++) {
        const w = s.S[i] * G[i];
        I += w;
        xc += w * i;
        if (binF(i) > 3.85e14 && binF(i) < 7.9e14) vis += w;
        if (binF(i) > 1e12) opt += w;
      }
      const fo = I > 0 ? opt / I : 0,
        B = I / Math.pow(Math.max(s.area ?? 1e-4, 1e-5) / 1e-3, fo);
      return { s, I, B, vis, xc: I > 0 ? xc / I : 0 };
    }),
    narrow = hi - lo < (0.6 * NB) / DECADES;
  // light: what the eye sees, by colour and lux; narrow bands: auto-ranged like a camera; wide views: on a log scale
  const light = binF(lo) >= 3.2e14 && binF(hi) <= 9.5e14;
  if (light)
    for (const t of tot) {
      const sv = seen(t.s.S, i => G[i]);
      t.B = sv.lux / Math.max(t.s.area ?? 1e-4, 1e-5);
    }
  const pos = tot.filter(t => t.B > 0),
    bmax = Math.max(...pos.map(t => t.B), 1e-300),
    bmin = Math.min(...pos.map(t => t.B), bmax);
  for (const t of tot) {
    if (!(t.I > 0) || !(t.B > 0) || photons(t.s.S, G) < SEEN) continue;
    const v =
      narrow && !light
        ? 0.14 + 0.86 * (bmax > bmin ? (t.B - bmin) / (bmax - bmin) : 1)
        : 1 + (lg(t.B) - lg(bmax)) / visionNow.range;
    if (v <= 0.02) continue;
    const hex = light
      ? seen(t.s.S, i => G[i]).hex
      : narrow
        ? iron(v)
        : hsl(hi > lo ? (270 * (t.xc - lo)) / (hi - lo) : 0);
    out.set(t.s.id, { hex, k: 0.04 + 1.25 * Math.pow(v, 1.8), v });
  }
  return out;
}
/** The thermal-camera palette: black, violet, red, orange, yellow, white. */
const iron = (v: number) => {
  const st2: [number, number, number, number][] = [
    [0, 0, 0, 0],
    [0.3, 70, 0, 120],
    [0.55, 200, 20, 60],
    [0.75, 245, 120, 0],
    [0.9, 255, 220, 40],
    [1, 255, 255, 230],
  ];
  let i = 0;
  while (i < st2.length - 2 && v > st2[i + 1][0]) i++;
  const [a, r0, g0, b0] = st2[i],
    [b, r1, g1, b1] = st2[i + 1],
    t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return (
    '#' +
    [r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t]
      .map(x => Math.round(x).toString(16).padStart(2, '0'))
      .join('')
  );
};
const fmtF = (f: number) =>
  f >= 1e18
    ? `${+(f / 1e18).toPrecision(3)} EHz`
    : f >= 1e15
      ? `${+(f / 1e15).toPrecision(3)} PHz`
      : f >= 1e12
        ? `${+(f / 1e12).toPrecision(3)} THz`
        : f >= 1e9
          ? `${+(f / 1e9).toPrecision(3)} GHz`
          : f >= 1e6
            ? `${+(f / 1e6).toPrecision(3)} MHz`
            : f >= 1e3
              ? `${+(f / 1e3).toPrecision(3)} kHz`
              : `${+f.toPrecision(3)} Hz`;
const fmtL = (f: number) => {
  const l = 2.99792458e8 / f;
  return l >= 1e3
    ? `${+(l / 1e3).toPrecision(3)} km`
    : l >= 1
      ? `${+l.toPrecision(3)} m`
      : l >= 1e-3
        ? `${+(l * 1e3).toPrecision(3)} mm`
        : l >= 1e-6
          ? `${+(l * 1e6).toPrecision(3)} µm`
          : l >= 1e-9
            ? `${+(l * 1e9).toPrecision(3)} nm`
            : `${+(l * 1e12).toPrecision(3)} pm`;
};
const fmtS = (S: number) => {
  if (!(S > 0)) return 'nothing';
  const e = Math.floor(lg(S));
  return S >= 0.01 && S < 1e4
    ? `${+S.toPrecision(3)} W/m²`
    : `${+(S / Math.pow(10, e)).toFixed(2)}×10${String(e)
        .replace(/-/, '⁻')
        .replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d])} W/m²`;
};

/** Shows the spectrum vision controls in host. */
export function visionPanel(host: HTMLElement, onChange: () => void, onDistance: (r: number) => void) {
  const el = document.createElement('div');
  el.className = 'vision';
  host.append(el);
  el.innerHTML = `<div class="vhd"><b>Spectrum vision</b><label>See as <select data-vp>${Object.entries(PRESETS)
    .map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`)
    .join(
      '',
    )}<option value="custom">Your own bands</option></select></label><div class="seg" role="radiogroup" aria-label="Equaliser mode"><button data-vm="isolate" role="radio">Isolate</button><button data-vm="eq" role="radio">Equalise</button></div><label>From <select data-vr><option value="0.1">10 cm</option><option value="0.3">30 cm</option><option value="1">1 m</option><option value="3">3 m</option></select></label><label>Range <input type="range" min="2" max="14" step="1" data-vrange></label><span class="vsel"></span></div>
    <div class="vbody"><svg class="vplot" viewBox="0 0 1000 200" role="img" aria-label="Spectrum and equaliser"></svg><ol class="vlist"></ol></div><p class="vnote"></p>`;
  const svg = el.querySelector<SVGSVGElement>('svg')!,
    list = el.querySelector<HTMLElement>('.vlist')!;
  let rep: EmReport | null = null;
  const L = 10,
    R = 990,
    T = 24,
    B = 168,
    X = (f: number) => L + (lg(f) / DECADES) * (R - L),
    Fx = (x: number) => Math.pow(10, ((x - L) / (R - L)) * DECADES),
    dbY = (g: number) => (T + B) / 2 - ((g / 30) * (B - T)) / 2,
    gY = (g: number) => Math.max(T, Math.min(B, dbY(g)));
  const sync = () => {
    el.querySelector<HTMLSelectElement>('[data-vp]')!.value = visionNow.preset;
    el.querySelectorAll<HTMLButtonElement>('[data-vm]').forEach(button => {
      button.classList.toggle('on', button.dataset.vm === visionNow.mode);
      button.setAttribute('aria-checked', String(button.dataset.vm === visionNow.mode));
    });
    el.querySelector<HTMLSelectElement>('[data-vr]')!.value = String(visionNow.r);
    el.querySelector<HTMLInputElement>('[data-vrange]')!.value = String(visionNow.range);
  };
  const draw = () => {
    const G = gainOf(),
      tot = new Float64Array(NB);
    if (rep) for (const s of rep.srcs) for (let i = 0; i < NB; i++) tot[i] += s.S[i];
    let mx = 0;
    for (let i = 0; i < NB; i++) mx = Math.max(mx, tot[i]);
    const top = mx > 0 ? lg(mx) : 0,
      bot = top - 26;
    const yS = (v: number) => (v > 0 ? B - Math.max(0, Math.min(1, (lg(v) - bot) / (top - bot))) * (B - T) : B);
    let g = `<rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" class="vbg"/>`;
    // the visible rainbow, and the bands by name
    const v0 = X(3.85e14),
      v1 = X(7.9e14);
    g += `<defs><linearGradient id="rb" x1="0" x2="1"><stop offset="0" stop-color="#e00"/><stop offset=".25" stop-color="#f90"/><stop offset=".45" stop-color="#ee0"/><stop offset=".6" stop-color="#2c2"/><stop offset=".8" stop-color="#22e"/><stop offset="1" stop-color="#90d"/></linearGradient></defs><rect x="${v0}" y="${B}" width="${v1 - v0}" height="6" fill="url(#rb)"/>`;
    BANDS.forEach(([n, a, b], i) => {
      const x0 = X(Math.max(a, 1)),
        x1 = X(b);
      g += `<line x1="${x0}" x2="${x0}" y1="${T}" y2="${B}" class="vgrid"/><text x="${(x0 + x1) / 2}" y="${i % 2 ? T - 12 : T - 3}" class="vband">${n}</text>`;
    });
    for (let d = 0; d <= DECADES; d += 3)
      g += `<text x="${X(Math.pow(10, d))}" y="${B + 18}" class="vtick">${fmtF(Math.pow(10, d))}</text><text x="${X(Math.pow(10, d))}" y="${B + 30}" class="vtick dim">${fmtL(Math.pow(10, d))}</text>`;
    // the spectrum: everything (faint), and what gets through the equaliser
    const path = (w: (i: number) => number) => {
      let d = `M${L},${B}`;
      for (let i = 0; i < NB; i++) d += `L${(L + ((i + 0.5) / NB) * (R - L)).toFixed(1)},${yS(w(i)).toFixed(1)}`;
      return d + `L${R},${B}Z`;
    };
    g += `<path d="${path(i => tot[i])}" class="vall"/><path d="${path(i => tot[i] * G[i])}" class="vpass"/>`;
    // the equaliser curve and its handles
    let cd = '';
    for (let i = 0; i < NB; i += 2) {
      const gg = G[i] > 0 ? 10 * lg(G[i]) : -60;
      cd += `${i ? 'L' : 'M'}${(L + ((i + 0.5) / NB) * (R - L)).toFixed(1)},${(visionNow.mode === 'isolate' ? (G[i] > 0.5 ? T + 4 : B - 2) : gY(Math.max(-30, gg))).toFixed(1)}`;
    }
    g += `<path d="${cd}" class="veq"/>`;
    visionNow.bands.forEach((b, i) => {
      const x = X(b.f),
        y = visionNow.mode === 'isolate' ? T + 4 : gY(b.g),
        w = ((R - L) * b.w) / DECADES;
      g += `<rect x="${x - w / 2}" y="${T}" width="${w}" height="${B - T}" class="vwin${i === visionNow.sel ? ' on' : ''}"/><circle cx="${x}" cy="${y}" r="${i === visionNow.sel ? 7 : 5.5}" class="vnode${i === visionNow.sel ? ' on' : ''}" data-b="${i}"/>`;
    });
    svg.innerHTML = g;
    // the brightest sources through the equaliser
    const rows = rep
      ? rep.srcs
          .map(s => {
            let I = 0;
            for (let i = 0; i < NB; i++) I += s.S[i] * G[i];
            return { s, I };
          })
          .filter(x => x.I > 0 && photons(x.s.S, G) >= SEEN)
          .sort((a, b) => b.I - a.I)
          .slice(0, 8)
      : [];
    const pass = (() => {
        let lo = NB,
          hi = 0;
        for (let i = 0; i < NB; i++)
          if (G[i] > 0.01) {
            lo = Math.min(lo, i);
            hi = Math.max(hi, i);
          }
        return [lo, hi];
      })(),
      light = binF(pass[0]) > 3e14 && binF(pass[1]) < 8.5e14,
      low = binF(pass[1]) < 3e7;
    list.innerHTML = rows.length
      ? rows
          .map(({ s, I }) => {
            const extra = light
              ? `${+seen(s.S, i => G[i]).lux.toPrecision(2)} lx`
              : low
                ? `${+(sToB(I) * 1e9).toPrecision(2)} nT · ${+sToE(I).toPrecision(2)} V/m`
                : s.tempC !== undefined && binF(pass[0]) > 1e12 && binF(pass[1]) < 4e14
                  ? `${Math.round(s.tempC)} °C surface`
                  : '';
            return `<li><b>${esc(s.name)}</b><span>${fmtS(I)}${extra ? ` · ${extra}` : ''}</span><i>${esc(s.why.slice(0, 3).join(', '))}</i></li>`;
          })
          .join('')
      : '<li class="none">Nothing in this band: less than one photon an hour would reach a square metre here. Electrons need thousands of volts to make X-rays, and the glass stops what little an ordinary tube makes; nothing here is radioactive.</li>';
    const b = visionNow.bands[visionNow.sel];
    el.querySelector<HTMLElement>('.vsel')!.innerHTML = b
      ? `${fmtF(b.f)} · ${fmtL(b.f)} · ${b.w.toFixed(2)} decades wide${visionNow.mode === 'eq' ? ` · ${b.g > 0 ? '+' : ''}${b.g.toFixed(0)} dB` : ''} <button class="tb" data-vdel>Remove</button>`
      : '<span class="dim">Double-click the spectrum to add a band</span>';
    el.querySelector<HTMLElement>('.vnote')!.textContent = rep
      ? `At ${visionNow.r >= 1 ? visionNow.r + ' m' : visionNow.r * 100 + ' cm'}: power density through the equaliser, as a detector there would see it. Near fields are given as the equivalent plane-wave power density. ${rep.notes.join(' ')}`
      : 'Working out what each part gives off…';
  };
  const changed = () => {
    visionNow.preset = 'custom';
    save();
    sync();
    draw();
    onChange();
  };
  el.querySelector<HTMLSelectElement>('[data-vp]')!.onchange = e => {
    const k = (e.target as HTMLSelectElement).value,
      p = PRESETS[k];
    if (!p) return;
    visionNow = { ...visionNow, mode: p.mode, bands: p.bands.map(b => ({ ...b })), sel: 0, preset: k };
    save();
    sync();
    draw();
    onChange();
  };
  el.querySelectorAll<HTMLButtonElement>('[data-vm]').forEach(
    button =>
      (button.onclick = () => {
        visionNow.mode = button.dataset.vm as State['mode'];
        changed();
      }),
  );
  el.querySelector<HTMLSelectElement>('[data-vr]')!.onchange = e => {
    visionNow.r = +(e.target as HTMLSelectElement).value;
    save();
    onDistance(visionNow.r);
  };
  el.querySelector<HTMLInputElement>('[data-vrange]')!.oninput = e => {
    visionNow.range = +(e.target as HTMLInputElement).value;
    save();
    onChange();
  };
  el.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-vdel]')) {
      visionNow.bands.splice(visionNow.sel, 1);
      visionNow.sel = Math.max(0, visionNow.sel - 1);
      changed();
    }
  });
  // drag a band along the spectrum, up and down for its gain; the wheel makes it wider or narrower
  const at = (e: PointerEvent | MouseEvent | WheelEvent) => {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 200];
  };
  let drag: number | null = null;
  svg.onpointerdown = e => {
    const n = (e.target as Element).closest('[data-b]') as SVGElement | null;
    if (n) {
      drag = visionNow.sel = +n.dataset.b!;
      svg.setPointerCapture(e.pointerId);
      draw();
    } else {
      const [x] = at(e);
      let best = -1,
        bd = 1e9;
      visionNow.bands.forEach((b, i) => {
        const d = Math.abs(X(b.f) - x);
        if (d < ((R - L) * b.w) / DECADES / 2 && d < bd) {
          bd = d;
          best = i;
        }
      });
      if (best >= 0) {
        visionNow.sel = best;
        draw();
      }
    }
  };
  svg.onpointermove = e => {
    if (drag === null) return;
    const [x, y] = at(e),
      b = visionNow.bands[drag];
    b.f = Math.max(1, Math.min(1e21, Fx(Math.max(L, Math.min(R, x)))));
    if (visionNow.mode === 'eq')
      b.g = Math.round(Math.max(-30, Math.min(30, (((T + B) / 2 - y) / ((B - T) / 2)) * 30)));
    changed();
  };
  svg.onpointerup = () => {
    drag = null;
  };
  svg.ondblclick = e => {
    if ((e.target as Element).closest('[data-b]')) {
      visionNow.bands.splice(+((e.target as Element).closest('[data-b]') as SVGElement).dataset.b!, 1);
      visionNow.sel = 0;
      changed();
      return;
    }
    const [x, y] = at(e);
    visionNow.bands.push({
      f: Fx(Math.max(L, Math.min(R, x))),
      w: 0.5,
      g: visionNow.mode === 'eq' ? Math.round((((T + B) / 2 - y) / ((B - T) / 2)) * 30) : 0,
    });
    visionNow.sel = visionNow.bands.length - 1;
    changed();
  };
  svg.onwheel = e => {
    const b = visionNow.bands[visionNow.sel];
    if (!b) return;
    e.preventDefault();
    b.w = Math.max(0.05, Math.min(8, b.w * (e.deltaY > 0 ? 1.15 : 0.87)));
    changed();
  };
  sync();
  draw();
  return {
    el,
    get r() {
      return visionNow.r;
    },
    setReport(r: EmReport | null) {
      rep = r;
      draw();
    },
    close() {
      el.remove();
    },
  };
}
/** Spectrum vision's current settings. */
export const visionState = () => visionNow;
