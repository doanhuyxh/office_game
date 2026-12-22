import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export function makeBuildId(commit = process.env.VITE_APP_COMMIT): string {
  const sha = commit && commit !== 'unknown' ? commit.slice(0, 12) : 'local';
  return `${sha}-${Date.now().toString(36)}`;
}

export function buildVersion(buildId: string): Plugin {
  let outDir = 'dist';
  return {
    name: 'officehub-build-version',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    async closeBundle() {
      const file = join(outDir, 'sw.js');
      const src = await readFile(file, 'utf8');
      const out = src.replace(/const VERSION = '([^']*)';/, (_, v: string) => `const VERSION = '${v}-${buildId}';`);
      if (out === src) throw new Error('build-version: không tìm thấy `const VERSION = \'…\';` trong sw.js');
      await writeFile(file, out);
    },
  };
}
