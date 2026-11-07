// Actual Electron preferences and old source save. No renderer/IPC/game-state mocks.
import { _electron as electron } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../../desktop/save-files.cjs');
const executablePath = resolve(process.env.PORT_EXE || join(root, '../desktop-steam-build/BaseballTeam.exe'));
const evidence = resolve(process.env.PORT_EVIDENCE || join(root, '../audits/native-fictional-names'), 'run-' + Date.now());
const profile = join(evidence, 'saves');
mkdirSync(profile, { recursive: true });
const store = createSaveFiles(profile);
await store.write('auto', gunzipSync(readFileSync(join(root, 'tests/fixtures/save-2.0.41.json.gz'))).toString('utf8'));
const catalog = JSON.parse(readFileSync(join(root, 'src/presentation/fictional-catalog.json'), 'utf8'));
const checks = [], errors = [], external = [];
const sha = value => createHash('sha256').update(value).digest('hex');
const readState = async () => JSON.parse(await store.read('auto')).snapshot.state;
const check = (ok, label, detail) => { checks.push({ label, passed: !!ok, ...(detail === undefined ? {} : { detail }) }); if (!ok) throw new Error(label); };
const buildHash = sha(readFileSync(join(dirname(executablePath), 'resources/app/renderer/index.html')));
let app, page;
async function launch(profileDir = profile, expectLeague = true) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath, args: ['--port-test', '--port-profile=' + profileDir], env, timeout: 60000 });
  page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].showInactive());
  page.on('pageerror', error => errors.push(String(error)));
  page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  await page.waitForFunction(expectGame => expectGame ? document.querySelector('nav.tabs') && !document.querySelector('fieldset.controls')?.disabled : document.querySelector('main.new-game'), expectLeague, { timeout: 120000 });
  await page.addLocatorHandler(page.getByRole('alertdialog'), async dialog => {
    const all = dialog.getByRole('button', { name: '모두 확인', exact: true });
    const one = dialog.getByRole('button', { name: '확인', exact: true });
    if (await all.count()) await all.click(); else if (await one.count()) await one.click();
  }, { noWaitAfter: true });
}
async function closeNormally() {
  const closed = app.waitForEvent('close', { timeout: 120000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed; app = null;
}
async function settings() {
  await page.locator('nav.tabs').getByRole('button', { name: '설정', exact: true }).click();
  await page.locator('.settings-jump').getByRole('button', { name: '구단 이름', exact: true }).click();
  await page.locator('.fictional-names').waitFor();
  for (const label of ['리그', '국제대회', '국내 구단', '북미 구단', '일본 구단', '대만 구단', '호주 구단']) {
    const summary = page.locator('.fictional-names summary').filter({ hasText: new RegExp('^' + label + '$') });
    if (!(await summary.locator('..').getAttribute('open'))) await summary.click();
  }
}
const input = id => page.locator(`[data-fictional-label="${id}"]`);
try {
  await launch();
  const versions = await app.evaluate(() => process.versions);
  check(versions.electron === (process.env.PORT_ELECTRON_VERSION || '44.9.3'), 'current packaged Electron runtime launched', versions.electron);
  await page.locator('nav.tabs').getByRole('button', { name: '순위', exact: true }).click();
  check((await page.locator('main').textContent()).includes('레전즈'), 'old real-name save renders the supplied fictional domestic alias');
  await closeNormally(); // Establish the source migration baseline through the real application.
  const baseline = await readState(), beforeHash = sha(JSON.stringify(baseline));
  await launch();
  await settings();
  check(await page.locator('[data-fictional-label]').count() === catalog.length && catalog.length === 99, 'all 99 labels are editable in the real settings UI');
  for (const [group, count] of [['domestic', 40], ['mlb', 20], ['npb', 12], ['cpbl', 6], ['abl', 6], ['league', 6], ['tournament', 9]]) {
    const entries = catalog.filter(row => row.group === group);
    check(entries.length === count, group + ' catalog has the expected entries');
    for (const row of entries) check(await input(row.id).inputValue() === row.defaults.ko, 'native default label: ' + row.id);
  }
  check(await page.getByRole('button', { name: '실제 이름 넣기', exact: true }).count() === 0, 'Steam UI has no real-name restoration action');
  await input('club:kiwoom:name').fill('검증 구단');
  await input('club:kiwoom:short').fill('검증');
  await input('overseas:mlb:0').fill('검증 원정팀');
  await input('league:kbo').fill('검증 리그');
  await input('tournament:wbc').fill('검증 국제대회');
  await page.locator('.fictional-names').getByRole('button', { name: '표시 명칭 저장', exact: true }).click();
  await page.locator('.fictional-names [role=status]').filter({ hasText: '표시 명칭을 저장했습니다' }).waitFor();
  await page.screenshot({ path: join(evidence, 'fictional-settings.png'), fullPage: true });
  await page.locator('nav.tabs').getByRole('button', { name: '순위', exact: true }).click();
  check((await page.locator('main').textContent()).includes('검증'), 'changed domestic alias redraws the actual standings');
  check(!(await page.locator('main').textContent()).includes('키움'), 'old canonical team name is absent from standings after editing');
  await page.screenshot({ path: join(evidence, 'fictional-standings.png') });
  await closeNormally();
  const after = await readState();
  check(sha(JSON.stringify(after)) === beforeHash, 'display edits preserve every serialized league state byte after source migration');
  check(JSON.stringify(after.teams.map(team => team.id)) === JSON.stringify(baseline.teams.map(team => team.id)), 'all team IDs remain identical');
  check(JSON.stringify(after.players) === JSON.stringify(baseline.players), 'all player identities and player records remain identical');
  await launch();
  await settings();
  for (const [id, expected] of [['club:kiwoom:name', '검증 구단'], ['club:kiwoom:short', '검증'], ['overseas:mlb:0', '검증 원정팀'], ['league:kbo', '검증 리그'], ['tournament:wbc', '검증 국제대회']])
    check(await input(id).inputValue() === expected, 'display preference persists through actual process restart: ' + id);
  await closeNormally();
  const scenarioProfile = join(evidence, 'scenario-saves');
  mkdirSync(scenarioProfile, { recursive: true });
  await launch(scenarioProfile, false);
  for (const [scenario, club, company] of [['돌격대의 귀환', 'ssg', '오션즈'], ['돌아온 탕아', 'kiwoom', '레전즈증권 (명명권)']]) {
    await page.locator('.scenario-grid').getByRole('radio', { name: new RegExp(scenario) }).click();
    check(await page.getByLabel('구단명', { exact: true }).inputValue() === catalog.find(row => row.id === `club:${club}:name`).defaults.ko, scenario + ' preset name input shows the fictional label');
    check(await page.getByLabel('약칭', { exact: true }).inputValue() === catalog.find(row => row.id === `club:${club}:short`).defaults.ko, scenario + ' preset abbreviation input shows the fictional label');
    check((await page.locator('main.new-game input').evaluateAll(inputs => inputs.map(node => node.value))).includes(company), scenario + ' preset company input shows the fictional label');
  }
  await page.getByRole('button', { name: '창단 신청', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('nav.tabs') && !document.querySelector('fieldset.controls')?.disabled, null, { timeout: 120000 });
  await settings(); // Acknowledge the founding alert through the same real UI before the immutable baseline.
  await closeNormally();
  const scenarioStore = createSaveFiles(scenarioProfile);
  const scenarioState = JSON.parse(await scenarioStore.read('auto')).snapshot.state;
  const scenarioTeam = scenarioState.teams.find(team => team.id === scenarioState.user.teamId);
  check(scenarioTeam.name === '현대 유니콘스' && scenarioTeam.short === '현대', 'founding keeps canonical scenario data and the original simulation identity');
  const scenarioBeforeHash = sha(JSON.stringify(scenarioState));
  await launch(scenarioProfile);
  await settings();
  const clubInputValues = await page.locator('.club-names input').evaluateAll(inputs => inputs.map(node => node.value));
  check(clubInputValues.includes('서울 레전즈') && clubInputValues.includes('레전즈'), 'historic expansion club settings inputs show fictional names');
  check(!clubInputValues.some(value => /현대|쌍방울/.test(value)), 'historic original labels do not leak into club settings input values');
  await page.locator('.save-actions').getByRole('button', { name: '저장', exact: true }).click();
  check((await page.locator('#save-slot-name').inputValue()).startsWith('서울 레전즈 '), 'new save name defaults to the fictional display name');
  await page.screenshot({ path: join(evidence, 'fictional-scenario-save.png') });
  await closeNormally();
  check(sha(JSON.stringify(JSON.parse(await scenarioStore.read('auto')).snapshot.state)) === scenarioBeforeHash, 'historic scenario display and save dialog preserve serialized simulation state');
  check(errors.length === 0, 'no renderer exceptions', errors);
  check(external.length === 0, 'label editing made no external requests', external);
  check(sha(readFileSync(join(dirname(executablePath), 'resources/app/renderer/index.html'))) === buildHash, 'test leaves the packaged game unchanged');
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: true, versions, checks, errors, external, beforeHash, buildHash, profile }, null, 2));
  console.log(JSON.stringify({ passed: true, checks: checks.length, evidence }));
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {});
  writeFileSync(join(evidence, 'receipt.json'), JSON.stringify({ passed: false, checks, errors, external, error: String(error.stack || error), profile }, null, 2));
  throw error;
} finally {
  if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
}
