import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { loadEnv } from 'vite';
import { localeBundles } from './scripts/locale-bundles';
import { steamDistribution } from './scripts/steam-distribution';

// The game ships as one self-contained index.html that runs from file:// with no network.
export default defineConfig(({ mode }) => {
  // The explicit Steam build must remain safe in a clean source checkout.
  const steam = mode === 'steam' || loadEnv(mode, process.cwd(), 'VITE_').VITE_DISTRIBUTION === 'steam';
  return {
  base: './',
  define: { __STEAM_DISTRIBUTION__: JSON.stringify(steam) },
  plugins: [localeBundles(process.cwd()), ...(steam ? [steamDistribution(process.cwd())] : []), preact(), viteSingleFile()],
  build: { target: 'es2022', outDir: 'dist', assetsInlineLimit: Number.MAX_SAFE_INTEGER },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 120_000,
    // 2.0.29: LEAGUE_CACHE=1 keeps built leagues on disk between runs (tests/setup/league-cache.ts).
    setupFiles: ['tests/setup/league-cache.ts'],
  },
  };
});
