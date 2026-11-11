/* Upgrade a recorded save in the packaged app, then save/load through its visible slot UI.
   Test data lives only in NATIVE_OUTPUT; the original fixture and user saves are untouched. */
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { decodeJSONParts } from '../../desktop/json-parts.mjs';
const { createSaveFiles } = createRequire(import.meta.url)('../../desktop/save-files.cjs');
const output = resolve(process.env.NATIVE_OUTPUT), fixture = resolve(process.env.NATIVE_SAVE);
const profile = join(output, 'saves'); mkdirSync(profile, { recursive: true });
const disk = createSaveFiles(profile), checks = [], errors = [], env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const report = () => writeFileSync(join(output, 'report.json'), JSON.stringify({ fixture, checks, errors }, null, 2));
function unpack(bytes) {
  if (bytes.subarray(0, 9).toString() === 'MBT-SAVE/') {
    const body = bytes.subarray(76);
    assert.equal(createHash('sha256').update(body).digest('hex'), bytes.subarray(11, 75).toString());
    if (bytes[9] === 51) {
      let offset = 9 + parseInt(body.subarray(0, 8).toString(), 16); const parts = [];
      while (offset < body.length) { const size = body.readUInt32BE(offset); offset += 4; parts.push(gunzipSync(body.subarray(offset, offset + size)).toString()); offset += size; }
      return decodeJSONParts({ version: 1, parts });
    }
    return JSON.parse(gunzipSync(body.subarray(bytes[9] === 50 ? 9 + parseInt(body.subarray(0, 8).toString(), 16) : 0)).toString());
  }
  return JSON.parse((bytes[0] === 31 ? gunzipSync(bytes) : bytes).toString());
}
const locale = process.env.NATIVE_LOCALE ?? 'ko';
const messages = JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${locale}.json`, import.meta.url), 'utf8'));
const korean = JSON.parse(readFileSync(new URL('../../src/i18n/locales/ko.json', import.meta.url), 'utf8'));
const label = text => messages[Object.keys(korean).find(key => korean[key] === text)] ?? text;
const sim = process.env.NATIVE_SIM ?? '2.0.84';
const raw = unpack(readFileSync(fixture)), sourceHash = hash(raw);
if (!process.env.NATIVE_RESUME) await disk.write('auto', JSON.stringify(raw));
let app, page;
async function read(slot) { const bundle = await disk.readParts(slot); return typeof bundle === 'string' ? JSON.parse(bundle) : decodeJSONParts(bundle); }
async function launch() {
  app = await electron.launch({ executablePath: resolve(process.env.PORT_EXE), args: ['--port-test', '--port-profile=' + profile], env, timeout: 60_000 });
  page = await app.firstWindow();
  page.on('pageerror', e => { errors.push(String(e)); report(); });
  page.on('dialog', d => d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'), async d => { await d.getByRole('button').last().click(); });
  await page.locator('nav.tabs').waitFor({ timeout: 300_000 });
  await page.waitForFunction(() => !document.querySelector('fieldset.controls')?.disabled && !document.querySelector('[aria-busy=true]'), null, { timeout: 300_000 });
}
async function close() { const done = app.waitForEvent('close', { timeout: 180_000 }); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await done; app = null; }
try {
  await launch();
  if (!process.env.NATIVE_RESUME) {
  await page.evaluate(locale => { localStorage.setItem('kbo.display.locale', locale); localStorage.setItem('kbo-expansion-display', JSON.stringify({ ui: 'new' })); }, locale);
  await page.reload(); await page.locator('nav.tabs').waitFor({ timeout: 300_000 });
  assert.equal(await page.locator('.sidebar-foot input[type=file]').count(), 0);
  await page.locator('.sidebar-foot').getByRole('button', { name: label('저장'), exact: true }).click();
  const dialog = page.locator('.save-slots-dialog');
  await dialog.getByLabel(label('저장 이름'), { exact: true }).fill('2.0.84 upgrade');
  await dialog.getByRole('button', { name: label('새로 저장'), exact: true }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 180_000 });
  }
  const entries = await disk.list(); let slot, saved;
  for (const row of entries) if (row.slot.startsWith('manual-')) { const value = await read(row.slot); if (value.slotMeta?.name === '2.0.84 upgrade') { slot = row.slot; saved = value; break; } }
  assert.ok(saved); assert.equal(saved.sim, sim); assert.equal(saved.snapshot.state.sim, sim);
  const stateHash = hash(saved.snapshot.state);
  assert.equal(hash((await read('auto')).snapshot.state), stateHash);
  const comparable = structuredClone(saved.snapshot.state);
  comparable.sim = raw.snapshot.state.sim;
  if (raw.snapshot.state.league) comparable.leagueVersion = raw.snapshot.state.leagueVersion;
  if (comparable.user && !raw.snapshot.state.user?.campus) delete comparable.user.campus;
  // The visible alert handler acknowledges existing alerts. This is a real UI
  // action, not a migration change; compare every other field without masking it.
  const priorAlerts = raw.snapshot.state.alerts ?? [], currentAlerts = comparable.alerts ?? [];
  assert.equal(currentAlerts.length, priorAlerts.length);
  let acknowledgedAlerts = 0;
  for (let i = 0; i < currentAlerts.length; i++) {
    const before = priorAlerts[i], after = currentAlerts[i];
    assert.equal(after.id, before.id);
    if (after.seen !== before.seen) { assert.equal(after.seen, true); acknowledgedAlerts++; }
    if (before.seen === undefined) delete after.seen; else after.seen = before.seen;
  }
  assert.equal(hash(comparable), hash(raw.snapshot.state));
  if (raw.snapshot.state.league) assert.equal(saved.snapshot.state.leagueVersion, raw.snapshot.state.league + (sim.endsWith('-club.1') ? '-2026-v6' : '-2026-v5'));
  await page.locator('.sidebar-foot').getByRole('button', { name: label('저장'), exact: true }).click();
  await page.locator('.save-slots-dialog').waitFor();
  await page.screenshot({path:join(output,'save-slots.png')});
  await page.locator('.save-slots-dialog').getByRole('button', {name: label('닫기'),exact:true}).click();
  checks.push({ kind: 'upgrade-and-named-save', slot, stateHash, sourceHash, acknowledgedAlerts, sim: saved.sim, profile: saved.snapshot.state.leagueVersion }); report();
  await close(); await launch();
  assert.equal(hash((await read('auto')).snapshot.state), stateHash);
  await page.locator('.sidebar-foot').getByRole('button', { name: label('불러오기'), exact: true }).click();
  await page.locator(`[data-save-slot="${slot}"]`).getByRole('button', { name: label('불러오기'), exact: true }).click();
  await page.locator('.save-slots-dialog').getByRole('button', { name: label('불러오기 확인'), exact: true }).click();
  await page.locator('.save-slots-dialog').waitFor({ state: 'hidden', timeout: 180_000 });
  assert.equal(hash((await read('auto')).snapshot.state), stateHash);
  const png = await app.evaluate(async ({ BrowserWindow }) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })).toPNG().toString('base64'));
  writeFileSync(join(output, 'reopened.png'), Buffer.from(png, 'base64'));
  await close();
  assert.equal(hash((await read('auto')).snapshot.state), stateHash);
  assert.equal(hash(unpack(readFileSync(fixture))), sourceHash); assert.deepEqual(errors, []);
  checks.push({ kind: 'reopen-and-named-load', stateHash, sourceUnchanged: true }); report();
  console.log(JSON.stringify({ passed: true, checks: checks.length, stateHash }));
} catch (error) { errors.push(String(error)); report(); if(page){writeFileSync(join(output,'failure.txt'),await page.locator('body').innerText().catch(()=>''));await page.screenshot({path:join(output,'failure.png')}).catch(()=>{});} throw error; }
finally { if (app) await app.close(); }
