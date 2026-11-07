// Actual packaged Electron + isolated native save files. No game-state or IPC mocks.
import { _electron as electron } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, statSync, unlinkSync, rmdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { dirname, resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../../desktop/save-files.cjs');
const executablePath = resolve(process.env.PORT_EXE || join(root, '../desktop-steam-build/BaseballTeam.exe'));
const expectedElectron = process.env.PORT_ELECTRON_VERSION || '44.9.3';
const evidenceRoot = resolve(process.env.PORT_EVIDENCE || join(root, '../audits/native-save-slots'));
const evidence = join(evidenceRoot, 'run-' + Date.now());
const profile = join(evidence, 'saves');
mkdirSync(profile, { recursive: true });
const store = createSaveFiles(profile);
await store.write('auto', gunzipSync(readFileSync(join(root, 'tests/fixtures/save-2.0.41.json.gz'))).toString('utf8'));
const checks = [], errors = [], external = [];
const sha = (value) => createHash('sha256').update(value).digest('hex');
const stateHash = (save) => sha(JSON.stringify(save.snapshot.state));
const read = async (slot) => JSON.parse(await store.read(slot));
const check = (ok, label, detail) => { checks.push({ label, passed: !!ok, ...(detail === undefined ? {} : { detail }) }); if (!ok) throw new Error(label); };
let app, page, blocker, corrupted;
let fileChoosers = 0;
const assertTestPath = (path) => {
  const result = resolve(path);
  if (!result.startsWith(resolve(evidence) + sep)) throw new Error('Test mutation escaped the isolated run: ' + result);
  return result;
};
const savePath = (slot) => assertTestPath(join(profile, slot + '.mbtsave'));
const fingerprint = () => Object.fromEntries(['desktop/main.cjs', 'desktop/preload.cjs', 'desktop/save-files.cjs', 'renderer/index.html'].map((name) => [name, sha(readFileSync(join(dirname(executablePath), 'resources/app', name)))]));
const originalBuild = fingerprint();
const dialog = () => page.locator('.save-slots-dialog');
const row = (slot) => dialog().locator(`[data-save-slot="${slot}"]`);
const footer = () => page.locator('.save-actions');

async function launch() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath, args: ['--port-test', '--port-profile=' + profile], env, timeout: 60000 });
  page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].showInactive());
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('request', (request) => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  page.on('filechooser', () => { fileChoosers++; });
  await page.waitForFunction(() => document.querySelector('nav.tabs') && !document.querySelector('fieldset.controls')?.disabled, null, { timeout: 120000 });
  await page.addLocatorHandler(page.getByRole('alertdialog'), async (alert) => {
    const all = alert.getByRole('button', { name: '모두 확인', exact: true });
    const one = alert.getByRole('button', { name: '확인', exact: true });
    if (await all.count()) await all.click();
    else if (await one.count()) await one.click();
  }, { noWaitAfter: true });
}
async function open(mode) {
  await footer().getByRole('button', { name: mode === 'save' ? '저장' : '불러오기', exact: true }).click();
  await dialog().waitFor();
  await dialog().getByRole('button', { name: '목록 새로고침', exact: true }).waitFor({ state: 'visible' });
  await page.waitForFunction(() => ![...document.querySelectorAll('.save-slots-dialog button')].find((button) => button.textContent === '목록 새로고침')?.disabled, null, { timeout: 120000 });
}
async function saveNew(name) {
  await open('save');
  await dialog().getByLabel('저장 이름', { exact: true }).fill(name);
  await dialog().getByRole('button', { name: '새로 저장', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  for (const item of await store.list()) if (item.slot.startsWith('manual-') && (await read(item.slot)).slotMeta?.name === name) return item.slot;
  throw new Error('Created save was not found in the actual native folder.');
}
async function advance() {
  const before = await page.locator('.status').textContent();
  await page.getByRole('button', { name: '1주', exact: true }).click();
  await page.waitForFunction((previous) => !document.querySelector('fieldset.controls')?.disabled && document.querySelector('.status')?.textContent !== previous, before, { timeout: 120000 });
  await page.waitForTimeout(650); // native renderer's documented 300 ms autosave debounce
  await page.evaluate(() => window.baseballDesktop.save.read('auto'));
  return await page.locator('.status').textContent();
}
async function closeNormally() {
  const closing = app.waitForEvent('close', { timeout: 120000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closing; app = null;
}
function restoreBlocker() {
  if (!blocker) return;
  for (const path of Object.values(blocker)) assertTestPath(path);
  if (existsSync(blocker.marker)) unlinkSync(blocker.marker);
  if (existsSync(blocker.target) && statSync(blocker.target).isDirectory()) rmdirSync(blocker.target);
  if (existsSync(blocker.original) && !existsSync(blocker.target)) renameSync(blocker.original, blocker.target);
  blocker = null;
}
function restoreCorrupt() {
  if (!corrupted) return;
  assertTestPath(corrupted.target); assertTestPath(corrupted.original);
  if (existsSync(corrupted.target)) unlinkSync(corrupted.target);
  if (existsSync(corrupted.original)) renameSync(corrupted.original, corrupted.target);
  corrupted = null;
}

try {
  await launch();
  const versions = await app.evaluate(() => process.versions);
  check(versions.electron === expectedElectron, 'actual packaged Electron ' + expectedElectron + ' runs the slot UI');
  check(await footer().locator('input[type=file]').count() === 0, 'native primary save/load actions contain no file picker');
  await open('save');
  check(await dialog().getByLabel('저장 이름', { exact: true }).inputValue() !== '', 'new slot suggests current team and season');
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const doc = await cdp.send('DOM.getDocument');
  const title = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#save-slots-title' });
  const platformFonts = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: title.nodeId });
  check(platformFonts.fonts.length && platformFonts.fonts.every((font) => /IBM Plex|Do Hyeon|Noto Sans JP|Pretendard/.test(font.familyName)), 'save dialog actual Korean glyphs render with bundled game fonts only', platformFonts.fonts);
  const typography = await page.evaluate(() => ({ body: getComputedStyle(document.body).fontFamily, dialog: getComputedStyle(document.querySelector('.save-slots-dialog')).fontFamily, input: getComputedStyle(document.querySelector('#save-slot-name')).fontFamily }));
  check(typography.body === typography.dialog && typography.body === typography.input, 'slot dialog and input inherit the existing game typography', typography);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(i < 6 ? 'Tab' : 'Shift+Tab');
    check(await page.evaluate(() => document.querySelector('.save-slots-dialog').contains(document.activeElement)), 'keyboard focus stays inside slot dialog, step ' + i);
  }
  await page.keyboard.press('Escape');
  await dialog().waitFor({ state: 'hidden' });
  check(await footer().getByRole('button', { name: '저장', exact: true }).evaluate((button) => button === document.activeElement), 'Escape closes dialog and returns keyboard focus to save button');

  const first = await saveNew('첫 시즌 기록 / 홈 경기');
  const firstState = await read(first);
  check(firstState.slotMeta?.name === '첫 시즌 기록 / 홈 경기', 'named slot persists its display name in native file, independent of filesystem-invalid name characters');
  check(stateHash(firstState) === stateHash(await read('auto')), 'manual save contains the current complete league snapshot');
  const originalBytes = sha(readFileSync(savePath(first)));
  const advancedStatus = await advance();
  await open('save');
  await row(first).getByRole('button', { name: '덮어쓰기', exact: true }).click();
  await dialog().getByRole('button', { name: '취소', exact: true }).click();
  check(sha(readFileSync(savePath(first))) === originalBytes, 'cancelled overwrite keeps original native save bytes');
  await row(first).getByRole('button', { name: '덮어쓰기', exact: true }).click();
  await dialog().getByRole('button', { name: '덮어쓰기 확인', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  check(sha(readFileSync(savePath(first))) !== originalBytes && stateHash(await read(first)) === stateHash(await read('auto')), 'confirmed overwrite stores advanced state in the same slot');
  const loadedTargetState = await read(first);
  const second = await saveNew('원정 출발 전');
  check(first !== second, 'creating another named save keeps the first slot independent');
  await advance();
  await open('load');
  await page.waitForTimeout(650);
  const beforeLoad = await read('auto');
  check((await row(first).textContent()).includes('저장 시각') && (await row(first).textContent()).includes('년'), 'load list displays slot name, season and save timestamp');
  await page.screenshot({ path: join(evidence, 'save-list-desktop.png') });
  await row(first).getByRole('button', { name: '불러오기', exact: true }).click();
  await dialog().getByRole('button', { name: '불러오기 확인', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  check(stateHash(await read('auto-before-restore')) === stateHash(beforeLoad), 'loading preserves the complete previous active state in recoverable backup');
  check(stateHash(await read('auto')) === stateHash(loadedTargetState), 'loaded slot becomes durable autosave before it appears in the game');
  check(await page.locator('.status').textContent() === advancedStatus, 'game UI resumes the selected saved point');

  // Force rotation deadlines without waiting five minutes. The target must be read before the current autosave rotates it.
  const clockBase = Date.now();
  await page.clock.setSystemTime(new Date(clockBase + 6 * 60_000));
  await saveNew('백업 순환 기준');
  await advance();
  await open('load');
  const rotationTarget = await read('auto-1');
  check(stateHash(rotationTarget) !== stateHash(await read('auto')), 'rotation test has distinct current and selected backup snapshots');
  await page.clock.setSystemTime(new Date(clockBase + 12 * 60_000));
  await row('auto-1').getByRole('button', { name: '불러오기', exact: true }).click();
  await dialog().getByRole('button', { name: '불러오기 확인', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  check(stateHash(await read('auto')) === stateHash(rotationTarget), 'loading a backup after the rotation deadline restores the selected snapshot, not its replacement');

  // A failed autosave must not poison subsequent manual-save attempts after the folder is repaired.
  await open('save');
  const autoTarget = savePath('auto'), autoOriginal = assertTestPath(autoTarget + '.held'), autoMarker = assertTestPath(join(autoTarget, 'test-blocker.txt'));
  renameSync(autoTarget, autoOriginal); mkdirSync(autoTarget); writeFileSync(autoMarker, 'Run-owned autosave blocker.');
  blocker = { target: autoTarget, original: autoOriginal, marker: autoMarker };
  await dialog().getByLabel('저장 이름', { exact: true }).fill('저장 경로 복구 확인');
  await dialog().getByRole('button', { name: '새로 저장', exact: true }).click();
  await dialog().getByRole('alert').waitFor({ timeout: 120000 });
  check(await dialog().isVisible(), 'actual autosave failure remains visible in the save dialog');
  restoreBlocker();
  await dialog().getByRole('button', { name: '새로 저장', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  let recoverySlot = null;
  for (const item of await store.list()) if (item.slot.startsWith('manual-') && (await read(item.slot)).slotMeta?.name === '저장 경로 복구 확인') recoverySlot = item.slot;
  check(!!recoverySlot && !!(await read('auto')).snapshot.state, 'manual save retries a fresh autosave successfully after real disk obstruction is repaired');

  // Real disk failure on one known manual save, after its valid catalog row was selected.
  await open('save');
  const target = savePath(first), original = assertTestPath(target + '.held'), marker = assertTestPath(join(target, 'test-blocker.txt'));
  const beforeFailureBytes = sha(readFileSync(target));
  renameSync(target, original); mkdirSync(target); writeFileSync(marker, 'Run-owned write blocker.');
  blocker = { target, original, marker };
  await row(first).getByRole('button', { name: '덮어쓰기', exact: true }).click();
  await dialog().getByRole('button', { name: '덮어쓰기 확인', exact: true }).click();
  await dialog().getByRole('alert').waitFor({ timeout: 120000 });
  check(await dialog().isVisible() && sha(readFileSync(original)) === beforeFailureBytes, 'failed native write keeps slot dialog open and preserves previous save bytes');
  check(await dialog().getByRole('button', { name: '닫기', exact: true }).isEnabled(), 'save failure unlocks retry and close controls');
  const failureAlert = dialog().getByRole('alert');
  check((await failureAlert.locator(':scope > p').textContent()).includes('접근 권한') && !(await failureAlert.locator(':scope > p').textContent()).includes('Error invoking'), 'native write failure gives a readable Korean instruction');
  check(!(await failureAlert.locator('pre').isVisible()), 'native IPC and local path details stay collapsed by default');
  await failureAlert.locator('summary').click();
  check((await failureAlert.locator('pre').textContent()).includes('EPERM') && (await failureAlert.locator('pre').evaluate((element) => getComputedStyle(element).fontFamily)).includes('IBM Plex Sans KR'), 'expanded diagnostics preserve the actual native error using the game text font');
  await failureAlert.locator('summary').click();
  await page.screenshot({ path: join(evidence, 'save-write-failure.png') });
  restoreBlocker();
  await row(first).getByRole('button', { name: '덮어쓰기', exact: true }).click();
  await dialog().getByRole('button', { name: '덮어쓰기 확인', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  check(!!(await read(first)).snapshot.state, 'retry succeeds after the real write obstruction is removed');

  // A selected file changes on disk between listing and loading: validation must precede replacement.
  await open('load');
  const beforeCorrupt = stateHash(await read('auto'));
  const corruptTarget = savePath(second), corruptOriginal = assertTestPath(corruptTarget + '.held');
  renameSync(corruptTarget, corruptOriginal); writeFileSync(corruptTarget, 'invalid native envelope');
  corrupted = { target: corruptTarget, original: corruptOriginal };
  await row(second).getByRole('button', { name: '불러오기', exact: true }).click();
  await dialog().getByRole('button', { name: '불러오기 확인', exact: true }).click();
  await dialog().getByRole('alert').waitFor({ timeout: 120000 });
  check(stateHash(await read('auto')) === beforeCorrupt && await dialog().isVisible(), 'corrupt selected native file is rejected without changing current progress');
  await dialog().getByRole('button', { name: '목록 새로고침', exact: true }).click();
  await row(second).locator('.save-slot-problem').waitFor({ timeout: 120000 });
  check(await row(second).getByRole('button', { name: '불러오기', exact: true }).isDisabled(), 'corrupt catalog entry is visible with explanation and cannot load');
  await page.screenshot({ path: join(evidence, 'save-corrupt-row.png') });
  restoreCorrupt();
  await dialog().getByRole('button', { name: '목록 새로고침', exact: true }).click();
  await page.waitForFunction((slot) => { const button = document.querySelector(`[data-save-slot="${slot}"] button`); return button && !button.disabled; }, second, { timeout: 120000 });

  await page.setViewportSize({ width: 320, height: 740 });
  const dimensions = await dialog().evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth, viewport: innerWidth, left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right }));
  check(dimensions.scroll <= dimensions.client && dimensions.left >= 0 && dimensions.right <= dimensions.viewport, 'slot UI remains inside a 320 px renderer viewport', dimensions);
  await page.screenshot({ path: join(evidence, 'save-list-320px.png') });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator('nav.tabs').getByRole('button', { name: '설정', exact: true }).click();
  check(await page.locator('#settings-save').locator('input[type=file]').count() === 0, 'native settings uses the same slot UI without file selection');
  await page.locator('#settings-save').getByRole('button', { name: '불러오기', exact: true }).click();
  await dialog().waitFor();
  await dialog().getByRole('button', { name: '닫기', exact: true }).click();
  await dialog().waitFor({ state: 'hidden' });
  await page.removeLocatorHandler(page.getByRole('alertdialog'));
  await page.locator('#settings-game').getByRole('button', { name: '새 게임', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '저장하고 새 게임', exact: true }).click();
  await dialog().getByLabel('저장 이름', { exact: true }).fill('새 구단 창단 전');
  await dialog().getByRole('button', { name: '새로 저장', exact: true }).click();
  await page.locator('nav.tabs').waitFor({ state: 'hidden', timeout: 120000 });
  check(await page.locator('.masthead').getByRole('button', { name: '불러오기', exact: true }).count() === 1, 'save-before-new-game finishes the native save then shows new-game screen with slot loader');
  check(await page.locator('.masthead input[type=file]').count() === 0, 'new-game screen has no JSON file picker in the native game');
  await page.locator('.masthead').getByRole('button', { name: '불러오기', exact: true }).click();
  await row(first).getByRole('button', { name: '불러오기', exact: true }).click();
  await dialog().getByRole('button', { name: '불러오기 확인', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 120000 });
  const restartStatus = await page.locator('.status').textContent();
  await closeNormally();
  await launch();
  check(await page.locator('.status').textContent() === restartStatus, 'normal close and process restart retain the selected saved game');
  await open('load');
  check(await row(first).count() === 1 && await row(second).count() === 1 && (await dialog().textContent()).includes('새 구단 창단 전'), 'all named slots persist across a real process restart');
  await page.screenshot({ path: join(evidence, 'save-slots-restarted.png') });
  check(fileChoosers === 0, 'entire native save/load workflow opened zero operating-system file pickers');
  check(errors.length === 0, 'no renderer exceptions during save/load scenarios', errors);
  check(external.length === 0, 'save/load UI made no external network requests', external);
  check(JSON.stringify(fingerprint()) === JSON.stringify(originalBuild), 'test did not modify the packaged game files');
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: true, versions, checks, errors, external, fileChoosers, platformFonts, typography, originalBuild, profile }, null, 2));
  console.log(JSON.stringify({ passed: true, checks: checks.length, evidence }));
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {});
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: false, checks, errors, external, fileChoosers, error: String(error.stack || error), profile }, null, 2));
  throw error;
} finally {
  restoreBlocker(); restoreCorrupt();
  if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
}
