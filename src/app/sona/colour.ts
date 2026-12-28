// Colour sums shared by the critter, the fursona studio and the theme. Colours are #rrggbb strings.

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  hex = (v: number[]) =>
    '#' +
    v
      .map(x =>
        Math.round(Math.max(0, Math.min(255, x)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');

/** Blends two hex colours: t = 0 gives a, t = 1 gives b. */
export const mix = (a: string, b: string, t: number) => {
  const A = rgb(a),
    B = rgb(b);
  return hex(A.map((v, i) => v + (B[i] - v) * t));
};

/** Relative luminance, 0 (black) to 1 (white), as WCAG works it out. */
export const lum = (h: string) => {
  const [r, g, b] = rgb(h).map(v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const vsWhite = (h: string) => 1.05 / (lum(h) + 0.05);

/** Darken just enough that white words stay readable on it. */
export const firm = (h: string, want = 4.6) => {
  let t = 0;
  while (vsWhite(mix(h, '#1a0014', t)) < want && t < 1) t += 0.04;
  return mix(h, '#1a0014', t);
};

/** The ink line drawn round a shape of this colour: the colour, much darker. Near-black colours get a lighter line. */
export const ink = (h: string) => (lum(h) < 0.02 ? mix(h, '#ffffff', 0.22) : mix(h, '#1a0c16', 0.62));

/** A shade for the side of a shape of this colour. */
export const shade = (h: string, t = 0.16) => (lum(h) < 0.02 ? mix(h, '#ffffff', 0.08) : mix(h, '#1a0c16', t));

/** A highlight for a shape of this colour. */
export const light = (h: string, t = 0.35) => mix(h, '#ffffff', t);

/** Hue (0 to 360), saturation and lightness (0 to 1) to hex. */
export const hsl = (h: number, s: number, l: number) => {
  const k = (n: number) => (n + h / 30) % 12,
    a = s * Math.min(l, 1 - l),
    f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
};
