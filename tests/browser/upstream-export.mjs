/* 2.0.84 update: real UI downloads in three display languages. Run after a profile-enabled build.
   EXPORT_SAVE is a recorded save, EXPORT_OUTPUT is the evidence directory. */
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(process.env.EXPORT_OUTPUT), fixture = resolve(process.env.EXPORT_SAVE);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
const checks = [], errors = [], requests = [];
const report = () => writeFileSync(join(out, 'report.json'), JSON.stringify({ fixture, checks, errors, requests }, null, 2));
try {
  for (const locale of ['ko', 'en', 'ja']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
    await context.addInitScript(locale => {
      localStorage.setItem('kbo.display.locale', locale);
      localStorage.setItem('kbo-expansion-display', JSON.stringify({ ui: 'new' }));
    }, locale);
    const page = await context.newPage();
    page.on('pageerror', error => { errors.push(String(error)); report(); });
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    page.on('dialog', dialog => dialog.accept());
    await page.addLocatorHandler(page.getByRole('alertdialog'), async dialog => { await dialog.getByRole('button').last().click(); });
    await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
    await page.locator('input[type=file]').first().setInputFiles(fixture);
    await page.locator('nav.tabs').waitFor({ timeout: 180_000 });
    await page.waitForFunction(() => !document.querySelector('fieldset.controls')?.disabled, null, { timeout: 180_000 });
    await page.evaluate(() => document.fonts.ready);
    const messages = JSON.parse(readFileSync(join(root, `src/i18n/locales/${locale}.json`), 'utf8'));
    const nav = key => page.locator('nav.tabs').getByRole('button', { name: messages[key], exact: true }).click();
    async function download(button, kind) {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), button.click()]);
      assert.ok(file.suggestedFilename().endsWith('.xlsx'));
      const path = join(out, `${locale}-${kind}.xlsx`);
      await file.saveAs(path);
      assert.equal(await file.failure(), null);
      const bytes = readFileSync(path);
      assert.equal(bytes.readUInt32LE(0), 0x04034b50);
      const text = bytes.toString('utf8');
      assert.ok(text.includes(`name val="${locale === 'ja' ? 'Noto Sans JP' : 'IBM Plex Sans KR'}"`));
      assert.ok(!text.includes('Calibri'));
      checks.push({ locale, kind, bytes: bytes.length, path }); report();
    }
    async function layout(kind) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 960 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.equal(overflow, 0, `${locale} ${kind} ${width}`);
        await page.screenshot({ path: join(out, `${locale}-${kind}-${width}.png`) });
        checks.push({ locale, kind, width, overflow }); report();
      }
    }
    await nav('ui.app.tABS.label.8cc09c32');
    await page.locator('.club-head .segmented button').nth(1).click();
    await download(page.locator('.squad-export'), 'squad');
    await layout('squad');
    await page.locator('.squad-table .link').first().click();
    const panel = page.getByRole('dialog'); await panel.waitFor();
    await panel.getByRole('tab').last().click();
    const before = await panel.locator('[role=tab][aria-selected=true]').textContent();
    await download(panel.locator('.pp-export'), 'player');
    assert.equal(await panel.locator('[role=tab][aria-selected=true]').textContent(), before);
    await layout('player'); await page.keyboard.press('Escape');
    for (const [key, kind] of [['ui.app.text.097918dc', 'standings'], ['ui.app.text.0481a899', 'records']]) {
      await nav(key);
      const before = await page.locator('.leader-views button[aria-pressed=true]').allTextContents();
      await download(page.locator('.export-button').first(), kind);
      assert.deepEqual(await page.locator('.leader-views button[aria-pressed=true]').allTextContents(), before);
      await layout(kind);
    }
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(requests, []);
  report(); console.log(JSON.stringify({ passed: true, checks: checks.length, downloads: checks.filter(x => x.bytes).length }));
} finally { report(); await browser.close(); }
