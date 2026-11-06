import { afterEach, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { collectNotices } from '../scripts/collect-notices.mjs';

const temporary: string[] = [];
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
function put(file: string, text: string) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
function json(file: string, value: unknown) { put(file, JSON.stringify(value)); }
function link(target: string, at: string) { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir'); }
function sandbox() {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'baseball-notices-'));
  temporary.push(base); return base;
}
afterEach(() => {
  const tempRoot = fs.realpathSync(os.tmpdir());
  for (const base of temporary.splice(0)) {
    const relative = path.relative(tempRoot, fs.realpathSync(base));
    if (path.isAbsolute(relative) || relative.includes(path.sep) || !relative.startsWith('baseball-notices-')) throw new Error('Unexpected test cleanup path');
    fs.rmSync(base, { recursive: true, force: true });
  }
});

type Package = { name: string; version: string; license?: string; dependencies?: Record<string, string>; peerDependencies?: Record<string, string>; optionalDependencies?: Record<string, string> };
function packageAt(root: string, location: string, pkg: Package, license = `${pkg.name} license\nCopyright Fixture\n`) {
  json(path.join(root, location, 'package.json'), pkg);
  if (license) put(path.join(root, location, 'LICENSE'), license);
}
function project(root: string, dependencies: Record<string, string>, packages: Record<string, { version: string; integrity?: string }>) {
  const manifest = { name: 'fixture', version: '1.0.0', dependencies, devDependencies: { 'dev-only': '1.0.0' } };
  json(path.join(root, 'package.json'), manifest);
  json(path.join(root, 'package-lock.json'), { lockfileVersion: 3, packages: { '': manifest, ...packages } });
}
function single(linked = false, license = 'MIT fixture\nCopyright Fixture\n') {
  const base = sandbox(), root = path.join(base, 'project'), modules = path.join(base, 'installed', 'node_modules');
  project(root, { example: '1.0.0' }, { 'node_modules/example': { version: '1.0.0', integrity: 'sha512-fixture' } });
  if (linked) { fs.mkdirSync(modules, { recursive: true }); link(modules, path.join(root, 'node_modules')); }
  packageAt(root, 'node_modules/example', { name: 'example', version: '1.0.0', license: 'MIT' }, license);
  return { base, root, modules: linked ? modules : path.join(root, 'node_modules') };
}

it('collects nested, scoped and hoisted dependencies through the explicit root junction with identical logical provenance', () => {
  const base = sandbox(), plain = path.join(base, 'plain'), linked = path.join(base, 'linked');
  const packages = {
    'node_modules/@scope/parent': { version: '1.0.0' },
    'node_modules/@scope/parent/node_modules/nested': { version: '1.0.0' },
    'node_modules/nested': { version: '2.0.0' },
    'node_modules/hoisted': { version: '3.0.0' },
    'node_modules/peer': { version: '4.0.0' },
  };
  for (const root of [plain, linked]) project(root, { '@scope/parent': '1.0.0', nested: '2.0.0' }, packages);
  packageAt(plain, 'node_modules/@scope/parent', { name: '@scope/parent', version: '1.0.0', license: 'MIT', dependencies: { nested: '1.0.0', hoisted: '3.0.0' }, peerDependencies: { peer: '4.0.0' }, optionalDependencies: { absent: '1.0.0' } });
  packageAt(plain, 'node_modules/@scope/parent/node_modules/nested', { name: 'nested', version: '1.0.0', license: 'MIT' });
  packageAt(plain, 'node_modules/nested', { name: 'nested', version: '2.0.0', license: 'MIT' });
  packageAt(plain, 'node_modules/hoisted', { name: 'hoisted', version: '3.0.0', license: 'MIT' });
  packageAt(plain, 'node_modules/peer', { name: 'peer', version: '4.0.0', license: 'MIT' });
  link(path.join(plain, 'node_modules'), path.join(linked, 'node_modules'));
  const expected = collectNotices(plain), actual = collectNotices(linked);
  expect(actual.noticeText).toBe(expected.noticeText); expect(actual.provenanceText).toBe(expected.provenanceText);
  expect(actual.provenance.packageCount).toBe(5);
  expect(actual.provenance.packages.map((p) => p.manifest)).toContain('node_modules/@scope/parent/node_modules/nested/package.json');
  expect(actual.provenance.optionalNotInstalled).toEqual([{ parent: '@scope/parent@1.0.0', name: 'absent' }]);
  expect(actual.provenanceText).not.toContain(base.replaceAll('\\', '/'));
});

it.each([false, true])('rejects package links outside the allowed dependency tree (root linked: %s)', (linked) => {
  const { base, root, modules } = single(linked);
  const outside = path.join(base, 'outside');
  packageAt(outside, 'escape', { name: 'escape', version: '1.0.0', license: 'MIT' });
  project(root, { escape: '1.0.0' }, { 'node_modules/escape': { version: '1.0.0' } });
  link(path.join(outside, 'escape'), path.join(modules, 'escape'));
  expect(() => collectNotices(root)).toThrow(/Path escapes/);
});

it('does not permit a nested node_modules junction to widen the approved root', () => {
  const { base, root, modules } = single(true), outside = path.join(base, 'outside');
  packageAt(root, 'node_modules/example', { name: 'example', version: '1.0.0', license: 'MIT', dependencies: { child: '1.0.0' } });
  packageAt(outside, 'child', { name: 'child', version: '1.0.0', license: 'MIT' });
  project(root, { example: '1.0.0' }, { 'node_modules/example': { version: '1.0.0' }, 'node_modules/example/node_modules/child': { version: '1.0.0' } });
  link(outside, path.join(modules, 'example', 'node_modules'));
  expect(() => collectNotices(root)).toThrow(/Path escapes/);
});

it('does not search the installation host ancestors for a missing dependency', () => {
  const { base, root } = single(true);
  packageAt(root, 'node_modules/example', { name: 'example', version: '1.0.0', license: 'MIT', dependencies: { ancestor: '1.0.0' } });
  packageAt(base, 'node_modules/ancestor', { name: 'ancestor', version: '1.0.0', license: 'MIT' });
  expect(() => collectNotices(root)).toThrow(/Missing required production dependency ancestor/);
});

it('rejects additional package aliases even when they point inside the approved tree', () => {
  const { root, modules } = single(true);
  packageAt(root, 'node_modules/actual', { name: 'alias', version: '1.0.0', license: 'MIT' });
  project(root, { alias: '1.0.0' }, { 'node_modules/alias': { version: '1.0.0' } });
  link(path.join(modules, 'actual'), path.join(modules, 'alias'));
  expect(() => collectNotices(root)).toThrow(/Unexpected dependency symlink/);
});

it('rejects linked notice directories and still validates lockfile versions and actual license text', () => {
  const { base, root, modules } = single(true), outside = path.join(base, 'outside');
  put(path.join(outside, 'LICENSE'), 'Outside notice'); link(outside, path.join(modules, 'example', 'docs'));
  expect(() => collectNotices(root)).toThrow(/Unexpected symlink in package/);
  const version = single(true);
  packageAt(version.root, 'node_modules/example', { name: 'example', version: '2.0.0', license: 'MIT' });
  expect(() => collectNotices(version.root)).toThrow(/Installed version differs from lockfile: node_modules\/example/);
  const empty = single(true); put(path.join(empty.modules, 'example', 'LICENSE'), ' \n');
  expect(() => collectNotices(empty.root)).toThrow(/Empty notice/);
  const missing = single(true, ''); expect(() => collectNotices(missing.root)).toThrow(/Missing package license text/);
});

it('keeps verified supplements project-local and enforces release integrity and notice hashes', () => {
  const { root } = single(true, ''), text = 'Verified license\nCopyright Fixture\n';
  const file = 'scripts/notices/example-LICENSE.txt'; put(path.join(root, file), text);
  const supplement = { license: 'MIT', integrity: 'sha512-fixture', path: file, sha256: hash(text), sourceUrl: 'https://example.test/LICENSE' };
  const config = path.join(root, 'scripts/notices/supplements.json');
  json(config, { 'example@1.0.0': supplement });
  expect(collectNotices(root).provenance.packages[0]!.notices[0]!.path).toBe(file);
  json(config, { 'example@1.0.0': { ...supplement, sha256: 'wrong' } });
  expect(() => collectNotices(root)).toThrow(/Supplement hash mismatch/);
  json(config, { 'example@1.0.0': { ...supplement, integrity: 'sha512-other' } });
  expect(() => collectNotices(root)).toThrow(/Supplement does not match/);
  json(config, { 'example@1.0.0': { ...supplement, path: '../outside-LICENSE.txt' } });
  expect(() => collectNotices(root)).toThrow(/Path escapes/);
});

it('does not hide stale root dependency declarations behind a shared installation', () => {
  const { root } = single(true);
  json(path.join(root, 'package.json'), { name: 'fixture', dependencies: { example: '2.0.0' } });
  expect(() => collectNotices(root)).toThrow(/root dependencies is out of date/);
});
