// Draws the app icons: "FF" painted like the "Form" of the wordmark (the unwrapped spectrum Easter egg,
// tilted 33 degrees, without the crack), with a cream-gold edge, on a night-purple tile.
// First make the egg strip:  EGG_REF=<egg picture> EGG_ICON=1 EGG_K=40 EGG_CRACK=0 python3 tools/egg-bands.py
// then:                      node tools/icons/make.mjs
// Writes the Mac, Windows, Linux, iPhone and Android icons and the web page's icon.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  at = (...p) => join(root, ...p);
if (!existsSync(at('scratch/egg-strip.png'))) throw new Error('Make the egg strip first: see the top of this file.');
const strip = JSON.parse(readFileSync(at('scratch/egg-strip.json'), 'utf8')),
  png = 'data:image/png;base64,' + readFileSync(at('scratch/egg-strip.png')).toString('base64'),
  font = 'data:font/woff2;base64,' + readFileSync(at('node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2')).toString('base64');

/** The tile and the letters. box: the tile's x, y, size and corner radius; bg false leaves only the letters. */
function icon({ box: [x, y, w, r], bg = true, shadow = false, letters = 0.62 }) {
  const size = w * letters,
    cx = x + w / 2,
    base = y + w / 2 + size * 0.35, // the letters' baseline: caps (0.7 of the size) centred on the tile
    capH = size * 0.7,
    mid = base - capH / 2,
    s = (capH / 16) * 0.78, // the egg's scale: as across the wordmark's 16 px capitals
    K = strip.K,
    T = strip.T,
    text = `<text x="${cx}" y="${base}" text-anchor="middle" font-family="F" font-weight="700" font-size="${size}" letter-spacing="${-size * 0.035}">FF</text>`,
    tiles = [-2, -1, 0, 1].map(n => `<use href="#strip" x="${n * T}"/>`).join(''),
    stars = [
      [0.16, 0.2, 0.035],
      [0.84, 0.16, 0.025],
      [0.86, 0.8, 0.03],
      [0.13, 0.84, 0.022],
      [0.74, 0.3, 0.014],
    ]
      .map(([a, b, k]) => {
        const sx = x + a * w,
          sy = y + b * w,
          q = k * w;
        return `<path d="M${sx} ${sy - q}Q${sx} ${sy} ${sx + q} ${sy}Q${sx} ${sy} ${sx} ${sy + q}Q${sx} ${sy} ${sx - q} ${sy}Q${sx} ${sy} ${sx} ${sy - q}Z" fill="#fff6d6" opacity=".8"/>`;
      })
      .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <style>@font-face{font-family:F;src:url(${font}) format('woff2');font-weight:300 700}</style>
    <radialGradient id="night" cx="50%" cy="32%" r="75%"><stop offset="0" stop-color="#3a2c5e"/><stop offset=".6" stop-color="#21183a"/><stop offset="1" stop-color="#120d20"/></radialGradient>
    <radialGradient id="gloss" cx="34%" cy="30%" r="42%"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <clipPath id="tile"><rect x="${x}" y="${y}" width="${w}" height="${w}" rx="${r}"/></clipPath>
    <clipPath id="ff">${text}</clipPath>
    <image id="strip" href="${png}" x="0" y="${-strip.H / (2 * K)}" width="${strip.W / K}" height="${strip.H / K}" preserveAspectRatio="none"/>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${w * 0.018}"/></filter>
    <filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${w * 0.03}"/></filter>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${w * 0.04}"/></filter>
  </defs>
  ${shadow ? `<rect x="${x}" y="${y + w * 0.02}" width="${w}" height="${w}" rx="${r}" fill="#000" opacity=".35" filter="url(#drop)"/>` : ''}
  ${bg ? `<g clip-path="url(#tile)"><rect x="${x}" y="${y}" width="${w}" height="${w}" fill="url(#night)"/>${stars}<g opacity=".5" filter="url(#glow)" fill="#78dcff">${text}</g></g>` : ''}
  <g fill="#0b0714" opacity=".55" filter="url(#soft)" transform="translate(0 ${w * 0.018})">${text}</g>
  <g fill="none" stroke="#2a1d1a" stroke-width="${size * 0.07}" stroke-linejoin="round">${text}</g>
  <g fill="none" stroke="#e6d296" stroke-width="${size * 0.045}" stroke-linejoin="round">${text}</g>
  <g clip-path="url(#ff)"><g transform="translate(${cx} ${mid}) rotate(-33) scale(${s})">${tiles}</g><rect x="${x}" y="${y}" width="${w}" height="${w}" fill="url(#gloss)"/></g>
</svg>`;
}

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }),
  p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
async function shoot(svg, path, transparent = true) {
  await p.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  await p.screenshot({ path, omitBackground: transparent });
}
// Mac, Windows and Linux: a rounded tile with room round it, as macOS icons have
await shoot(icon({ box: [100, 100, 824, 185], shadow: true }), at('build/icon.png'));
await shoot(icon({ box: [100, 100, 824, 185], shadow: true }), at('build/icon1024.png'));
// iPhone and iPad: the whole square (iOS rounds it), no see-through
await shoot(icon({ box: [0, 0, 1024, 0], letters: 0.6 }), at('build/ios-icon.png'), false);
// Android: the letters alone for the adaptive icon's front, and the full tile for older phones
await shoot(icon({ box: [0, 0, 1024, 0], bg: false, letters: 0.44 }), at('scratch/android-front.png'));
await shoot(icon({ box: [0, 0, 1024, 0], letters: 0.6 }), at('scratch/android-square.png'), false);
await shoot(icon({ box: [0, 0, 1024, 512], letters: 0.56 }), at('scratch/android-round.png'));
await b.close();

// sizes and formats, with Pillow
execFileSync(
  'python3',
  [
    '-c',
    `
from PIL import Image
import os, shutil
r = ${JSON.stringify(root)}
j = lambda *p: os.path.join(r, *p)
mac = Image.open(j('build/icon.png')).convert('RGBA')
mac.save(j('build/icon.icns'), sizes=[(16,16),(32,32),(64,64),(128,128),(256,256),(512,512),(1024,1024)])
ios = Image.open(j('build/ios-icon.png')).convert('RGB')
ios.save(j('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'))
front = Image.open(j('scratch/android-front.png')).convert('RGBA')
square = Image.open(j('scratch/android-square.png')).convert('RGBA')
roundi = Image.open(j('scratch/android-round.png')).convert('RGBA')
for d, n in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    res = j('android/app/src/main/res/mipmap-' + d)
    square.resize((n, n), Image.LANCZOS).save(os.path.join(res, 'ic_launcher.png'))
    roundi.resize((n, n), Image.LANCZOS).save(os.path.join(res, 'ic_launcher_round.png'))
    front.resize((n * 9 // 4, n * 9 // 4), Image.LANCZOS).save(os.path.join(res, 'ic_launcher_foreground.png'))
mac.resize((256, 256), Image.LANCZOS).save(j('public/icon.png'))
`,
  ],
  { stdio: 'inherit' },
);
writeFileSync(
  at('android/app/src/main/res/values/ic_launcher_background.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#21183A</color>\n</resources>\n',
);
console.log('icons made');
