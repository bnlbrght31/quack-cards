import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Every file under a folder, as paths relative to it (forward slashes). */
function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full, root);
    return [relative(root, full).split('\\').join('/')];
  });
}

/**
 * Writes sw.js at build time with the exact list of files to keep offline (the built app plus
 * everything in public/) and a version that changes whenever any of them change.
 */
function serviceWorker(): Plugin {
  return {
    name: 'qk-service-worker',
    apply: 'build',
    enforce: 'post', // after Vite's own HTML step, so index.html is in the bundle
    generateBundle(_options, bundle) {
      const publicFiles = listFiles('public').filter((f) => !f.startsWith('.'));
      const built = Object.keys(bundle);
      const names = new Set([...built, ...publicFiles, 'index.html']);
      const files = ['./', ...[...names].sort().map((f) => `./${f}`)];

      const hash = createHash('sha256');
      for (const name of built.sort()) {
        const item = bundle[name];
        hash.update(name);
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source));
      }
      for (const f of publicFiles.sort()) hash.update(f).update(readFileSync(join('public', f)));
      const template = readFileSync('src/pwa/sw-template.js', 'utf8');
      hash.update(template); // a change to the worker itself is a new version too
      const version = hash.digest('hex').slice(0, 12);

      const source = template
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative base so the build works from a GitHub Pages sub-path.
  base: './',
  plugins: [serviceWorker()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
