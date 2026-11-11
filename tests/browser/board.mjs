import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const output = resolve(process.argv[2]); mkdirSync(output, { recursive: true });
await build({ configFile: false, root: join(root, 'tests/browser/board'), publicDir: join(root, 'public'),
  define: { __STEAM_DISTRIBUTION__: 'false', 'import.meta.env.VITEST': 'true' }, base: './', plugins: [preact(), viteSingleFile()],
  build: { outDir: join(output, 'build'), emptyOutDir: false, target: 'es2022', assetsInlineLimit: Number.MAX_SAFE_INTEGER } });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
const cases = [], failures = [];
try {
  for (const league of ['npb', 'mlb']) for (const mode of ['vote', 'settings', ...(league === 'mlb' ? ['draft-cb-a', 'draft-cb-b', 'draft-ppi'] : [])]) for (const locale of ['ko', 'en', 'ja']) for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } }), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(join(output, 'build/index.html')).href);
    await page.evaluate(args => window.renderBoard(...args), [league, locale, mode]);
    await page.locator(mode === 'vote' ? '.board-motion' : mode === 'settings' ? '.rule-editor' : '.decision').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (mode === 'vote') {
      await page.getByRole('radio').last().click();
      if (await page.getByRole('radio').last().getAttribute('aria-checked') !== 'true') errors.push('Vote button did not update');
    } else if (mode === 'settings') {
      const select = page.locator('.rule-grid select').first();
      const value = await select.locator('option').last().getAttribute('value');
      await select.selectOption(value);
      if (await select.inputValue() !== value) errors.push('Manual rule did not update');
    }
    const audit = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hangul: document.body.innerText.match(/[가-힣]+/g) ?? [],
      placeholders: document.body.innerText.match(/\{[A-Za-z_]\w*\}/g) ?? [],
      fonts: [...new Set([...document.querySelectorAll('h3,p,button,select')].map(e => getComputedStyle(e).fontFamily))],
      fontFaces: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family),
      clipped: [...document.querySelectorAll('.board-motion,h3,p,fieldset')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent) }));
    const key = `${league}-${mode}-${locale}-${width}`;
    await page.screenshot({ path: join(output, `${key}.png`), fullPage: true });
    if (audit.overflow > 0 || audit.clipped.length || audit.placeholders.length || errors.length || locale !== 'ko' && audit.hangul.length || !audit.fontFaces.includes(locale === 'ja' ? 'Pretendard JP' : 'Pretendard')) failures.push({ key, audit, errors });
    cases.push({ key, audit, errors }); await page.close();
  }
} finally { await browser.close(); }
writeFileSync(join(output, 'report.json'), JSON.stringify({ cases, failures }, null, 2));
console.log(JSON.stringify({ cases: cases.length, failures: failures.length, output }));
if (failures.length) process.exitCode = 1;
