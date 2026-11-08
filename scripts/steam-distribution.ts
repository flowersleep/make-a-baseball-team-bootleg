import path from 'node:path';
import type { Plugin } from 'vite';

/** Resolve external-story entry points to inert modules before dependency traversal. */
export function steamDistribution(root: string): Plugin {
  const normalize = (file: string) => file.replaceAll('\\', '/');
  const entries = new Map([
    ['src/story/settings', 'src/story/disabled/settings.ts'],
    ['src/story/writer', 'src/story/disabled/writer.ts'],
    ['src/ui/StorySettings', 'src/story/disabled/StorySettings.tsx'],
    ['src/match/FieldStage', 'src/match/FieldStage.steam.tsx'],
    ['src/match/renderer', 'src/match/renderer.steam.ts'],
  ].map(([from, to]) => [normalize(path.resolve(root, from!)), path.resolve(root, to!)]));
  const forbidden = [
    '/src/story/providers/', '/node_modules/@anthropic-ai/sdk/',
    '/src/story/writer.ts', '/src/story/settings.ts', '/src/ui/StorySettings.tsx',
  ];
  return {
    name: 'steam-distribution',
    enforce: 'pre',
    transformIndexHtml(html) {
      return html
        .replace(/<title>[^<]*<\/title>/i, '<title>야구 신생팀 시뮬레이터</title>')
        .replace(/(<meta\s+name="apple-mobile-web-app-title"\s+content=")[^"]*(")/i, '$1야구 신생팀 시뮬레이터$2')
        .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/i, '$1가상의 프로야구 리그에서 신생 구단을 운영하는 야구 시뮬레이션 게임$2');
    },
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return null;
      return entries.get(normalize(path.resolve(path.dirname(importer), source)).replace(/\.tsx?$/, '')) ?? null;
    },
    generateBundle() {
      const modules = [...this.getModuleIds()].map(normalize);
      const vendor = modules.filter(id => id.includes('/src/match/vendor/'));
      if (vendor.length) this.error(`Steam build contains the D7 local-only renderer: ${vendor.join(', ')}`);
      const rejected = modules.filter((id) => forbidden.some((marker) => id.includes(marker)));
      if (rejected.length) this.error(`Steam build contains excluded generative-story modules: ${rejected.join(', ')}`);
      this.emitFile({
        type: 'asset',
        fileName: 'distribution-manifest.json',
        source: JSON.stringify({ distribution: 'steam', generativeStory: false, kaspenaRenderer: false, vendorRendererModules: vendor.length, externalStoryProviderModules: rejected.length, simulation: 'Original rule-based simulation and offline news templates retained' }, null, 2),
      });
    },
  };
}
