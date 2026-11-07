/* A pure rendering harness for the test-only 32-club profile. Generate its JSON with
   COMPETITION_VIEW_REPORT=<path> vitest run tests/league-profile-competition-view.test.ts.
   This does not expose a test league in the production app. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [fixturePath, outputPath] = process.argv.slice(2);
if (!fixturePath || !outputPath) throw new Error('Usage: node tests/browser/competition.mjs <fixture.json> <fresh-output-folder>');
const fixture = JSON.parse(readFileSync(resolve(fixturePath), 'utf8'));
const output = resolve(outputPath);
mkdirSync(output, { recursive: true });
await build({ configFile: false, root: join(root, 'tests/browser/competition'), publicDir: join(root, 'public'),
  define: { __STEAM_DISTRIBUTION__: 'false' }, base: './', plugins: [preact(), viteSingleFile()],
  build: { outDir: join(output, 'build'), emptyOutDir: false, target: 'es2022', assetsInlineLimit: Number.MAX_SAFE_INTEGER } });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
const failures = [], cases = [];
try {
  for (const locale of ['ko', 'en', 'ja']) for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'light' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(join(output, 'build/index.html')).href);
    await page.evaluate(([data, language]) => window.renderCompetition(data, language), [fixture, locale]);
    await page.locator('.bracket-card').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const audit = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tables: document.querySelectorAll('table.standings').length,
      cards: document.querySelectorAll('.bracket-card').length,
      cutlines: document.querySelectorAll('tr.cutline').length,
      fontFaces: [...document.fonts].map((face) => ({ family: face.family, status: face.status })),
      fonts: [...new Set([...document.querySelectorAll('h3,h4,button,td')].map((element) => getComputedStyle(element).fontFamily))],
      clipped: [...document.querySelectorAll('.bracket-card,.bracket-team,h3,h4')].filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.textContent),
      text: document.body.innerText,
    }));
    const key = `${locale}-${width}`;
    await page.screenshot({ path: join(output, `${key}.png`), fullPage: true });
    await page.screenshot({ path: join(output, `${key}-overview.png`), fullPage: false });
    if (!audit.fontFaces.some((face) => face.family === (locale === 'ja' ? 'Noto Sans JP' : 'IBM Plex Sans KR') && face.status === 'loaded') || audit.overflow > 0 || audit.clipped.length || errors.length || audit.tables !== 10 || audit.cards !== 12 || audit.cutlines !== 10) failures.push({ key, audit, errors });
    cases.push({ key, ...audit, errors });
    await page.close();
  }
} finally { await browser.close(); }
writeFileSync(join(output, 'report.json'), JSON.stringify({ cases, failures }, null, 2));
console.log(JSON.stringify({ cases: cases.length, failures: failures.length, output }));
if (failures.length) process.exitCode = 1;
