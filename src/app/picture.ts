// Getting pictures in: shrink to a sensible size, keep the right way up, and hand back pixels.
const MAX = 1100;
const cache = new Map<string, HTMLCanvasElement>();
async function bitmap(b: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(b, { imageOrientation: 'from-image' });
  } catch {
    /* older Safari, SVG */
  }
  const u = URL.createObjectURL(b);
  try {
    const i = new Image();
    i.src = u;
    await i.decode();
    if (!i.width) {
      i.width = 900;
      i.height = 900;
    }
    return i;
  } catch {
    throw new Error("That isn't a picture this app can open. Try a JPEG or PNG.");
  } finally {
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
}
const paint = (i: CanvasImageSource & { width: number; height: number }) => {
  const k = Math.min(1, MAX / Math.max(i.width, i.height)),
    canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(i.width * k));
  canvas.height = Math.max(1, Math.round(i.height * k));
  const x = canvas.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(i, 0, 0, canvas.width, canvas.height);
  return canvas;
};
/** Any picture file to a compact copy that can be saved with the design. */
export async function repaint(b: Blob): Promise<string> {
  const canvas = paint(await bitmap(b)),
    s = canvas.toDataURL('image/jpeg', 0.9);
  cache.set(s, canvas);
  return s;
}
/** A picture loaded, turned the right way up and shrunk to a sensible size, as a canvas. Cached by source. */
export async function picture(src: string): Promise<HTMLCanvasElement> {
  const canvas = cache.get(src);
  if (canvas) return canvas;
  const i = new Image();
  i.src = src;
  await i.decode();
  const c = paint(i);
  cache.set(src, c);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return c;
}
/** A canvas's pixels. */
export const pixels = (canvas: HTMLCanvasElement) =>
  canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height);
/** Asks the person to pick a picture file. */
export const ask = (): Promise<File | null> =>
  new Promise(r => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => r(input.files?.[0] ?? null);
    input.oncancel = () => r(null);
    input.click();
  });
/** True if a file name or type is a picture the app can read. */
export const isPicture = (n: string, type = '') =>
  type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|svg)$/i.test(n);
