// Vite builds the web app, its workers and the desktop app's pages.
import { defineConfig } from 'vite';
import { createHash } from 'crypto';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/** A hash of everything that decides how parts are built. Saved meshes from an older build are never reused. */
function kernelBuildId(): string {
  const h = createHash('sha256');
  const walk = (dir: string) => {
    for (const f of readdirSync(dir).sort()) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(p).update(readFileSync(p));
    }
  };
  walk('src/kernel');
  walk('src/shared');
  h.update(readFileSync('package-lock.json'));
  return h.digest('hex').slice(0, 16);
}

export default defineConfig({
  base: './',
  define: { KERNEL_BUILD: JSON.stringify(kernelBuildId()) },
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['replicad-opencascadejs'] },
});
