/* NPB/MLB shared-shell smoke. Run after VITE_LEAGUES=npb npm run build.
   All game mutations use visible controls: founding (or UI import of NPB_BROWSER_RESUME),
   founding-year season/postseason/winter, then the user's first first-team game, export and reload.
   Native named-slot save/restart remains a separate packaged-EXE check. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { decodeJSONParts } from '../../desktop/json-parts.mjs';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const league = process.env.BROWSER_LEAGUE === 'mlb' ? 'mlb' : 'npb';
const ko = JSON.parse(readFileSync(join(root, 'src/i18n/locales/ko.json'), 'utf8'));
const output = resolve(process.env.PROFILE_BROWSER_OUTPUT ?? process.env.NPB_BROWSER_OUTPUT ?? join(root, 'tests/browser/screenshots', league));
const resumeFile = process.env.PROFILE_BROWSER_RESUME ?? process.env.NPB_BROWSER_RESUME;
const resume = resumeFile ? resolve(resumeFile) : null;
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, colorScheme: 'light' });
await context.addInitScript(() => {
  localStorage.setItem('kbo-expansion-display', JSON.stringify({ ui: 'legacy' }));
  localStorage.setItem('kbo.display.locale', 'ko');
});
const page = await context.newPage();
const errors = [], decisions = [], notices = [], progress = [], checkpoints = [];
let lastState = null;
page.on('pageerror', (error) => { errors.push(error.message); console.error('pageerror:', error.message); });
page.on('dialog', async (dialog) => { notices.push(dialog.message()); await dialog.accept(); });
const report = (more = {}) => writeFileSync(join(output, 'report.json'), JSON.stringify({ resume, errors, decisions, notices, progress, checkpoints, ...more }, null, 2));
const idle = () => page.waitForFunction(() => !document.querySelector('fieldset.controls')?.disabled && !document.querySelector('[aria-busy="true"]'), null, { timeout: 300_000 });
const status = () => page.locator('.status').first().textContent();
const namedButton = (key) => page.getByRole('button', { name: ko[key] ?? key, exact: true });
async function acted() { await page.waitForTimeout(100); await idle(); }
await page.addLocatorHandler(page.getByRole('alertdialog'), async (dialog) => {
  if (await dialog.getAttribute('aria-labelledby') === 'new-game-title') return;
  const all = dialog.getByRole('button', { name: '모두 확인', exact: true });
  const one = dialog.getByRole('button', { name: '확인', exact: true });
  if (await all.count()) await all.click(); else if (await one.count()) await one.click();
});
function unpack(path) {
  const bytes = readFileSync(path);
  if (['MBT-SAVE/1\n', 'MBT-SAVE/2\n'].includes(bytes.subarray(0, 11).toString())) {
    const body = bytes.subarray(76);
    if (createHash('sha256').update(body).digest('hex') !== bytes.subarray(11, 75).toString()) throw new Error('Export checksum mismatch');
    const offset = bytes[9] === 50 ? 9 + Number.parseInt(body.subarray(0, 8).toString(), 16) : 0;
    return JSON.parse(gunzipSync(body.subarray(offset)).toString('utf8'));
  }
  if (bytes.subarray(0, 11).toString() === 'MBT-SAVE/3\n') {
    const body = bytes.subarray(76);
    if (createHash('sha256').update(body).digest('hex') !== bytes.subarray(11, 75).toString()) throw new Error('Export checksum mismatch');
    let offset = 9 + Number.parseInt(body.subarray(0, 8).toString(), 16);
    const parts = [];
    while (offset < body.length) {
      const size = body.readUInt32BE(offset); offset += 4;
      parts.push(gunzipSync(body.subarray(offset, offset + size)).toString('utf8')); offset += size;
    }
    return decodeJSONParts({ version: 1, parts });
  }
  return JSON.parse((bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes).toString('utf8'));
}
async function captureSave(label) {
  await idle();
  const exportButton = namedButton('ui.app.app.2ba578d5').first();
  if (!await exportButton.count()) throw new Error('No export control on this screen');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), exportButton.click()]);
  const path = join(output, `${label}-${download.suggestedFilename()}`); await download.saveAs(path);
  const save = unpack(path), state = save.snapshot?.state;
  if (state?.league !== league || !state.user || state.teams.length !== (league === 'mlb' ? 32 : 14)) throw new Error('Save does not contain the founded NPB league');
  lastState = state;
  checkpoints.push({ label, path, year: state.year, phase: state.phase, date: state.profileCalendar?.date, pending: state.pending?.kind ?? null, firstTeamYear: state.user.firstTeamYear });
  report(); return { save, state, path };
}
function userGames(state) {
  const id = state.user.teamId;
  const mine = (games) => (games ?? []).filter((game) => game.home === id || game.away === id);
  return { regular: mine(state.scores), exhibition: mine(state.exhibition?.scores) };
}
async function decideAll() {
  for (let i = 0; i < 250; i++) {
    await idle();
    const title = page.locator('#decision-title');
    if (!await title.count()) {
      const waiting = page.locator('nav.tabs .tab-waiting');
      if (await waiting.count()) { await waiting.click(); continue; }
      return;
    }
    const label = await title.textContent(); decisions.push(label); console.log(`decision ${decisions.length}: ${label}`); report();
    const direct = namedButton('ui.decision.decision.ef320e15');
    if (await direct.count()) await direct.click();
    else if (await page.locator('.fa-table').count()) {
      await namedButton('ui.faMarket.faMarket.64dce6c7').click();
      const close = namedButton('ui.faMarket.faMarket.2906c0dd');
      if (await close.isDisabled()) throw new Error(`Invalid FA recommendation: ${label}: ${await page.locator('.notice.inline').allTextContents()}`);
      await close.click();
    } else {
      const recommend = namedButton('ui.decision.decision.abd43abb'), camp = namedButton('ui.decision.decision.3d05078a');
      if (!await recommend.count() && !await camp.count()) throw new Error(`No recommendation control for ${label}`);
      await (await recommend.count() ? recommend : camp).click();
      const submit = namedButton('ui.decision.decision.55536106');
      if (await submit.isDisabled()) throw new Error(`Invalid recommendation: ${label}: ${await page.locator('.decision .notice.inline').allTextContents()}`);
      await submit.click();
    }
    await acted();
    if (errors.length) throw new Error(errors.at(-1));
    if (decisions.length % 20 === 0) await captureSave(`decision-${decisions.length}`);
  }
  throw new Error('Decision guard exceeded');
}
async function foundThroughUi() {
  await page.locator(`[data-league-select="${league}"]`).click();
  await page.locator('#ng-identity').waitFor();
  await page.locator('[aria-labelledby="ng-identity"] input').nth(0).fill('Test Club');
  await page.locator('[aria-labelledby="ng-identity"] input').nth(1).fill('TEST');
  await page.locator('[aria-labelledby="ng-parent"] input').fill('TestOwner');
  await page.locator('[aria-labelledby="ng-mode"] .mode-grid').nth(0).locator('button').nth(1).click();
  await page.locator('[aria-labelledby="ng-mode"] .mode-grid').nth(1).locator('button').nth(1).click();
  await page.locator('details.advanced > summary').click();
  await page.locator('.seed-field input').fill(`${league}-stage11-browser`);
  await page.screenshot({ path: join(output, 'founding.png'), fullPage: true });
  await page.locator('[aria-labelledby="ng-summary"] button.primary').click();
}
async function toFirstTeamSeason(targetYear) {
  let previous = '', unchanged = 0;
  for (let i = 0; i < 250; i++) {
    await decideAll(); await idle();
    const current = await status(), year = Number(current?.match(/\b(\d{4})\b/)?.[1]);
    if (year >= targetYear && (current.includes('시범경기') || current.includes('정규시즌'))) return;
    const choices = ['ui.app.app.controls.0f1609e9', 'ui.app.app.controls.8d2f8637', 'ui.app.app.controls.0af8f4bd', 'ui.app.text.a63e57e6', 'ui.app.app.controls.1e9ed42f'];
    let chosen = null;
    for (const key of choices) if (await namedButton(key).count()) { chosen = key; break; }
    if (!chosen) throw new Error(`No season-progress control at ${current}`);
    const signature = `${current}|${chosen}|${decisions.length}`;
    unchanged = signature === previous ? unchanged + 1 : 0; previous = signature;
    if (unchanged > 2) throw new Error(`Progress repeated without a date/decision change: ${signature}`);
    progress.push({ before: current, control: ko[chosen] }); console.log(`progress: ${current} -> ${ko[chosen]}`); report();
    await namedButton(chosen).click(); await acted();
    if (errors.length) throw new Error(errors.at(-1));
    if (chosen === 'ui.app.app.controls.0f1609e9' || chosen === 'ui.app.app.controls.8d2f8637') await captureSave(`year-${year}-step-${i}`);
  }
  throw new Error('First-team season was not reached');
}
try {
  await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  if (resume) {
    const saved = unpack(resume);
    if (saved.snapshot?.state?.league !== league) throw new Error(`Resume save must be a ${league} game`);
    await page.locator('input[type="file"]').first().setInputFiles(resume);
  } else await foundThroughUi();
  await page.waitForFunction(() => document.querySelector('nav.tabs') || document.querySelector('.notice:not(.inline)'), null, { timeout: 300_000 });
  if (!await page.locator('nav.tabs').count()) throw new Error(await page.locator('.notice').first().innerText());
  await acted();
  await decideAll();
  const initial = await captureSave('loaded');
  await page.screenshot({ path: join(output, 'founded.png'), fullPage: false });
  await toFirstTeamSeason(initial.state.user.firstTeamYear);
  let finished = await captureSave('first-team-opening');
  for (let day = 0; day < 100; day++) {
    const games = userGames(finished.state);
    if (finished.state.year >= finished.state.user.firstTeamYear && games.regular.length + games.exhibition.length > 0) break;
    await decideAll();
    const nextDay = namedButton('하루');
    if (!await nextDay.count()) throw new Error(`First-team daily controls missing: ${await status()}`);
    await nextDay.click(); await acted(); await decideAll();
    // The shared MLB calendar also advances January/February administration.
    // Export weekly while checking every visible daily action for errors.
    if (day % 7 === 6 || league === 'npb') finished = await captureSave(`first-team-day-${day + 1}`);
  }
  const games = userGames(finished.state);
  if (finished.state.year < finished.state.user.firstTeamYear || games.regular.length + games.exhibition.length === 0) throw new Error('The user club has not played a first-team game');
  await namedButton('순위').click(); await page.screenshot({ path: join(output, 'first-game.png'), fullPage: false });
  const before = await status();
  await page.reload(); await page.locator('nav.tabs').waitFor({ timeout: 120_000 }); await idle();
  const after = await status(); if (before !== after) throw new Error(`Reload changed status: ${before} -> ${after}`);
  const reloaded = await captureSave('reloaded');
  if (JSON.stringify(finished.state) !== JSON.stringify(reloaded.state)) throw new Error('Autosave reload changed the serialized league state');
  await page.screenshot({ path: join(output, 'reloaded.png'), fullPage: false });
  if (errors.length) throw new Error(errors.join('\n'));
  report({ completed: true, savePath: finished.path, reloadedPath: reloaded.path, teams: finished.state.teams.length, firstTeamYear: finished.state.user.firstTeamYear,
    year: finished.state.year, userTeam: finished.state.user.teamId, userGames: games, before, after, stateEqualAfterReload: true });
  console.log(JSON.stringify({ completed: true, decisions: decisions.length, savePath: finished.path, userGames: games }));
} catch (error) {
  console.error(`${league} smoke failed:`, String(error));
  report({ completed: false, failure: String(error), text: await page.locator('body').innerText().catch(() => '') });
  await page.screenshot({ path: join(output, 'failure.png'), fullPage: true }).catch(() => {});
  await captureSave('failure-checkpoint').catch(() => {});
  report({ completed: false, failure: String(error), lastStateYear: lastState?.year, firstTeamYear: lastState?.user?.firstTeamYear, text: await page.locator('body').innerText().catch(() => '') });
  throw error;
} finally { await browser.close(); }
