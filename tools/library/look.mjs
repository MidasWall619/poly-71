import http from 'http';
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright-core';
const root = process.cwd(),
  M = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.wasm': 'application/wasm' };
const s = http
  .createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(root) || !fs.existsSync(f)) {
      r.writeHead(404);
      return r.end();
    }
    r.writeHead(200, { 'content-type': M[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  })
  .listen(5199, '127.0.0.1');
const b = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
export const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', e.message));
p.on('console', m => m.type() === 'error' && console.log(m.text()));
await p.goto('http://127.0.0.1:5199/tools/library/shoot.html');
await p.waitForFunction('window.ready');
export const save = (f, d) => fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
export const done = async () => {
  await b.close();
  s.close();
};
