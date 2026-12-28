// The hosted page can't serve .bin files, so its copy of the kits is JSON holding the same bytes as text.
// node tools/library/web.mjs   (after vite build; writes dist-web)
import fs from 'fs';
fs.rmSync('dist-web', { recursive: true, force: true });
fs.cpSync('dist', 'dist-web', { recursive: true });
const f = 'dist-web/library/index.json',
  ix = JSON.parse(fs.readFileSync(f));
for (const k of ix)
  if (k.parts.length) {
    const b = `dist-web/library/${k.id}.bin`;
    fs.writeFileSync(
      `dist-web/library/${k.id}.json`,
      JSON.stringify({ id: k.id, gzip: fs.readFileSync(b).toString('base64') }),
    );
    fs.unlinkSync(b);
    k.json = 1;
  }
fs.writeFileSync(f, JSON.stringify(ix));
