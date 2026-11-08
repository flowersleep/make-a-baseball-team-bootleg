import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** Lazy decoding inside the offline single-file build; no file:// fetch or network chunks. */
export function localeBundles(root: string): Plugin {
  return {
    name: 'offline-locale-bundles',
    enforce: 'pre',
    resolveId(id) { return /^virtual:locale\/(en|ja|es)$/.test(id) ? '\0' + id : null; },
    load(id) {
      const match = /^\0virtual:locale\/(en|ja|es)$/.exec(id);
      if (!match) return null;
      const file = path.resolve(root, 'src/i18n/locales', match[1]! + '.json');
      this.addWatchFile(file);
      const canonicalFile = path.resolve(root, 'src/i18n/locales/ko.json');
      this.addWatchFile(canonicalFile);
      const keys = Object.keys(JSON.parse(readFileSync(canonicalFile, 'utf8')));
      const catalog = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
      // Canonical keys are already in the offline app; do not embed them again in every locale.
      const packed = gzipSync(JSON.stringify(keys.map(key => catalog[key] ?? null)), { level: 9 }).toString('base64');
      const source = path.resolve(root, 'src/i18n/ko-types.ts').replaceAll('\\', '/');
      return `import { koSource } from ${JSON.stringify(source)};
      export default async function decode() {
        const bytes = Uint8Array.from(atob(${JSON.stringify(packed)}), c => c.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const values = JSON.parse(await new Response(stream).text());
        return Object.fromEntries(Object.keys(koSource).flatMap((key, index) =>
          typeof values[index] === 'string' ? [[key, values[index]]] : []));
      }`;
    },
  };
}
