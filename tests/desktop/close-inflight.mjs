// Real supplied Electron, real source fixture and real UI actions. No game-state or IPC mocks.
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
const executablePath = resolve(process.env.PORT_EXE || join(root, '../desktop-build/BaseballTeam.exe'));
const evidenceRoot = resolve(process.env.PORT_EVIDENCE || join(root, '../audits/native-close-inflight'));
const evidence = join(evidenceRoot, 'run-' + Date.now());
const fixturePath = join(root, 'tests/fixtures/save-2.0.41.json.gz');
const fixture = gunzipSync(readFileSync(fixturePath)).toString('utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
const stateHash = save => sha(JSON.stringify(save.snapshot.state));
const stateSummary = save => ({ year: save.snapshot.state.year, phase: save.snapshot.state.phase, next: save.snapshot.state.next, scores: save.snapshot.state.scores.length, seed: save.seed, stateSha256: stateHash(save) });
const buildFingerprint = () => Object.fromEntries(['desktop/main.cjs', 'desktop/preload.cjs', 'desktop/save-files.cjs', 'renderer/index.html'].map(name => [name, sha(readFileSync(join(dirname(executablePath), 'resources/app', name)))]));
mkdirSync(evidence, { recursive: true });
const checks = [], errors = [], scenarios = {};
const check = (ok, label, detail) => { checks.push({ label, passed: !!ok, ...(detail === undefined ? {} : { detail }) }); if (!ok) throw new Error(label); };
const originalBuild = buildFingerprint();
let app, page, currentScenario, block;

function assertTestPath(path) {
  const resolved = resolve(path);
  if (!resolved.startsWith(resolve(evidence) + sep)) throw new Error('Refusing filesystem mutation outside this isolated test run: ' + resolved);
  return resolved;
}
async function makeProfile(name) {
  const profile = assertTestPath(join(evidence, name));
  mkdirSync(profile, { recursive: true });
  await createSaveFiles(profile).write('auto', fixture);
  return profile;
}
async function launch(profile, scenario) {
  currentScenario = scenario;
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath, args: ['--port-test', '--port-profile=' + profile], env, timeout: 60000 });
  page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].showInactive());
  page.on('pageerror', error => errors.push({ scenario, error: String(error) }));
  page.on('dialog', dialog => dialog.accept());
  await page.waitForFunction(() => document.querySelector('nav.tabs') && !document.querySelector('fieldset.controls')?.disabled, null, { timeout: 120000 });
  await page.addLocatorHandler(page.getByRole('alertdialog'), async dialog => {
    const all = dialog.getByRole('button', { name: '모두 확인', exact: true });
    const one = dialog.getByRole('button', { name: '확인', exact: true });
    await ((await all.count()) ? all : (await one.count()) ? one : dialog.getByRole('button').first()).click();
  }, { noWaitAfter: true });
  check(await page.evaluate(() => !!window.baseballDesktop?.save), scenario + ': real native preload bridge is available');
  return await page.locator('.status').textContent();
}
async function advanceNormally() {
  const before = await page.locator('.status').textContent();
  await page.getByRole('button', { name: '한 달', exact: true }).click();
  // Do not acknowledge new simulation alerts during later locator operations: that changes saved UI state.
  await page.removeLocatorHandler(page.getByRole('alertdialog'));
  await page.waitForFunction(previous => !document.querySelector('fieldset.controls')?.disabled && document.querySelector('.status')?.textContent !== previous, before, { timeout: 120000 });
  return { before, after: await page.locator('.status').textContent() };
}
async function closeNormally() {
  const closing = app.waitForEvent('close', { timeout: 120000 });
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await closing;
  app = null;
}
function restoreBlockingDirectory() {
  if (!block) return;
  assertTestPath(block.auto); assertTestPath(block.original); assertTestPath(block.marker);
  // Never recursively remove a directory: only our known marker and the now-empty blocker.
  if (existsSync(block.marker)) unlinkSync(block.marker);
  if (existsSync(block.auto) && statSync(block.auto).isDirectory()) rmdirSync(block.auto);
  if (existsSync(block.original) && !existsSync(block.auto)) renameSync(block.original, block.auto);
  block = null;
}
function firstDifferences(a, b, path = '$', result = []) {
  if (result.length >= 12 || Object.is(a, b)) return result;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') { result.push({ path, expected: a, actual: b }); return result; }
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    firstDifferences(a[key], b[key], path + '.' + key, result);
    if (result.length >= 12) break;
  }
  return result;
}

try {
  // Establish the exact expected outcome from the same real action in a separate process/profile.
  const baselineProfile = await makeProfile('baseline');
  await launch(baselineProfile, 'baseline');
  const versions = await app.evaluate(() => process.versions);
  check(versions.electron === (process.env.PORT_ELECTRON_VERSION || '33.4.11'), 'expected Electron executes the tests');
  const baselineStatus = await advanceNormally();
  check(baselineStatus.before !== baselineStatus.after, 'baseline: real monthly worker action advances the source game');
  await closeNormally();
  const expected = JSON.parse(await createSaveFiles(baselineProfile).read('auto'));
  scenarios.baseline = { profile: baselineProfile, ...baselineStatus, saved: stateSummary(expected) };
  console.log('baseline monthly action and durable close completed');

  // Issue a native close while the real monthly simulation is demonstrably in flight.
  const inflightProfile = await makeProfile('close-during-worker');
  await launch(inflightProfile, 'inflight');
  await page.getByRole('button', { name: '한 달', exact: true }).click();
  await page.removeLocatorHandler(page.getByRole('alertdialog'));
  await page.waitForFunction(() => !!document.querySelector('fieldset.controls')?.disabled && !!document.querySelector('.status')?.textContent?.includes('진행 중'), null, { timeout: 15000 });
  const closed = app.waitForEvent('close', { timeout: 120000 });
  const started = Date.now();
  const atClose = await app.evaluate(async ({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const state = await window.webContents.executeJavaScript(`({disabled:!!document.querySelector('fieldset.controls')?.disabled,status:document.querySelector('.status')?.textContent})`);
    window.close();
    return { ...state, windowRetainedImmediately: !window.isDestroyed() };
  });
  check(atClose.disabled && atClose.status?.includes('진행 중'), 'inflight: native close was requested while actual monthly worker was running', atClose);
  check(atClose.windowRetainedImmediately, 'inflight: close handler retained the window while work/save completion was pending');
  await closed; app = null;
  const closeElapsedMs = Date.now() - started;
  const actual = JSON.parse(await createSaveFiles(inflightProfile).read('auto'));
  const differences = firstDifferences(expected.snapshot.state, actual.snapshot.state);
  check(stateHash(actual) === stateHash(expected), 'inflight: saved full snapshot equals completed reference action, not the pre-action state', differences);
  const reopened = await launch(inflightProfile, 'inflight-restart');
  check(reopened === baselineStatus.after, 'inflight: process restart restores the completed action status');
  await page.screenshot({ path: join(evidence, 'inflight-restarted.png') });
  scenarios.inflight = { profile: inflightProfile, atClose, closeElapsedMs, saved: stateSummary(actual), restartedStatus: reopened };
  await closeNormally();
  console.log('close-during-worker snapshot and restart verified');

  // Use a filesystem error at ONLY this isolated profile's real autosave target.
  const failureProfile = await makeProfile('save-write-failure');
  await launch(failureProfile, 'write-failure');
  // Trigger the same initial alert handling without changing any game decision.
  await page.getByRole('button', { name: '한 달', exact: true }).hover();
  await page.removeLocatorHandler(page.getByRole('alertdialog'));
  await page.waitForTimeout(650); // longer than the renderer's documented 300 ms autosave debounce
  await page.evaluate(() => window.baseballDesktop.save.read('auto')); // wait for native writer queue
  const auto = assertTestPath(join(failureProfile, 'auto.mbtsave'));
  const original = assertTestPath(join(failureProfile, 'auto.before-write-failure.mbtsave'));
  const marker = assertTestPath(join(auto, 'test-blocker.txt'));
  const originalSha = sha(readFileSync(auto));
  renameSync(auto, original);
  mkdirSync(auto);
  writeFileSync(marker, 'Controlled native autosave write-failure test. Only this run-owned path may be removed.\n');
  block = { auto, original, marker };
  const failedStatus = await advanceNormally();
  await page.locator('.notice').filter({ hasText: '자동 저장하지 못했습니다' }).waitFor({ timeout: 30000 });
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  const closeFailure = page.locator('.notice').filter({ hasText: '저장하지 못해 종료를 중단했습니다' });
  await closeFailure.waitFor({ timeout: 30000 });
  const failureNotice = await closeFailure.textContent();
  const stillOpen = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1 && !BrowserWindow.getAllWindows()[0].isDestroyed());
  check(stillOpen && !page.isClosed(), 'write-failure: actual failed disk write keeps native window and unsaved session open');
  check(failureNotice.includes('저장 폴더를 확인한 뒤 다시 종료'), 'write-failure: player receives actionable save-folder/retry guidance');
  check(await page.evaluate(() => !document.querySelector('fieldset.controls')?.disabled), 'write-failure: game controls unlock after close is cancelled');
  check(sha(readFileSync(original)) === originalSha, 'write-failure: preserved prior native save bytes remain intact');
  await page.screenshot({ path: join(evidence, 'write-failure-kept-open.png') });
  const diagnostics = readFileSync(join(failureProfile, 'desktop-diagnostics.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  check(diagnostics.some(row => row.kind === 'close-save'), 'write-failure: native diagnostics records the failed close-save receipt');
  restoreBlockingDirectory();
  await closeNormally();
  const recovered = JSON.parse(await createSaveFiles(failureProfile).read('auto'));
  check(stateHash(recovered) === stateHash(expected), 'write-failure: after fixing only test filesystem obstacle, retry saves the exact pending monthly result', firstDifferences(expected.snapshot.state, recovered.snapshot.state));
  const recoveredStatus = await launch(failureProfile, 'write-failure-restart');
  check(recoveredStatus === failedStatus.after, 'write-failure: restart restores latest session following successful retry');
  await closeNormally();
  scenarios.writeFailure = { profile: failureProfile, ...failedStatus, notice: failureNotice, preservedOriginalSha256: originalSha, saved: stateSummary(recovered), diagnostics };
  check(errors.length === 0, 'no renderer exceptions in close or recovery scenarios', errors);
  check(JSON.stringify(originalBuild) === JSON.stringify(buildFingerprint()), 'tested native application files remained unchanged during the run');
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: true, versions, executablePath, fixtureSha256: sha(readFileSync(fixturePath)), buildFingerprint: originalBuild, checks, scenarios, errors }, null, 2));
  console.log(JSON.stringify({ passed: true, checks: checks.length, evidence }));
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {});
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: false, scenario: currentScenario, executablePath, buildFingerprint: originalBuild, checks, scenarios, errors, error: String(error.stack || error) }, null, 2));
  console.error(JSON.stringify({ passed: false, scenario: currentScenario, evidence, error: String(error.message || error) }));
  process.exitCode = 1;
} finally {
  restoreBlockingDirectory();
  if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
}
