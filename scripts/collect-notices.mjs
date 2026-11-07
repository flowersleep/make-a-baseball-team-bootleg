/** Collect the installed production dependency closure, preserving every license/notice text.
 * The closure deliberately includes packages that the bundler may tree-shake away.
 * No network access, inferred license text, or dev dependencies are used.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const posix = (value) => value.split(path.sep).join('/');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const noticeName = /^(?:licen[cs]e|copying|notice|copyright)(?:[._-]|$)/i;
const licenseName = /^(?:licen[cs]e|copying)(?:[._-]|$)/i;
const sort = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const sortedEntries = (value) => JSON.stringify(Object.entries(value ?? {}).sort(([a], [b]) => sort(a, b)));

function assertWithin(root, file) {
  const rel = path.relative(root, file);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Path escapes the project: ${file}`);
  }
}

/** Only the project's explicit node_modules directory may redirect the dependency tree.
 * Keep logical paths for lockfile/provenance lookup; nested package links must not widen this root. */
function dependencyTree(root) {
  const logical = path.join(root, 'node_modules');
  return { logical, physical: fs.existsSync(logical) ? fs.realpathSync(logical) : logical };
}

function resolveInstalled(root, tree, from, name) {
  if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) throw new Error(`Invalid package name: ${name}`);
  let current = from;
  while (true) {
    assertWithin(root, current);
    const manifest = path.join(current, 'node_modules', name, 'package.json');
    if (fs.existsSync(manifest)) {
      const directory = path.dirname(manifest);
      assertWithin(tree.logical, directory);
      const physical = fs.realpathSync(directory);
      assertWithin(tree.physical, physical);
      const expected = path.resolve(tree.physical, path.relative(tree.logical, directory));
      if (path.relative(expected, physical) !== '') throw new Error(`Unexpected dependency symlink: ${directory}`);
      if (fs.lstatSync(manifest).isSymbolicLink()) throw new Error(`Unexpected symlink in package: ${manifest}`);
      return directory;
    }
    if (current === root) return null;
    current = path.dirname(current);
  }
}

function noticeFiles(directory) {
  const files = [];
  function visit(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const file = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink in package: ${file}`);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && noticeName.test(entry.name)) files.push(file);
    }
  }
  visit(directory);
  return files.sort(sort);
}

function readNotice(root, file, extra = {}, physicalRoot = root) {
  assertWithin(root, file);
  assertWithin(physicalRoot, fs.realpathSync(file));
  const bytes = fs.readFileSync(file);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!text.trim()) throw new Error(`Empty notice: ${posix(path.relative(root, file))}`);
  return {
    text,
    record: {
      path: posix(path.relative(root, file)),
      bytes: bytes.length,
      sha256: sha256(bytes),
      copyrightLines: text.split(/\r?\n/).filter((line) => /copyright|©/i.test(line)),
      ...extra,
    },
  };
}

export function collectNotices(projectRoot = sourceRoot) {
  const root = fs.realpathSync(projectRoot);
  const tree = dependencyTree(root);
  const manifestFile = path.join(root, 'package.json');
  const lockFile = path.join(root, 'package-lock.json');
  const manifest = readJson(manifestFile);
  const lock = readJson(lockFile);
  if (!lock.packages?.['']) throw new Error('A package-lock.json with package entries is required');
  for (const field of ['dependencies', 'optionalDependencies']) {
    if (sortedEntries(manifest[field]) !== sortedEntries(lock.packages[''][field])) {
      throw new Error(`package-lock.json root ${field} is out of date`);
    }
  }
  const supplementFile = path.join(root, 'scripts/notices/supplements.json');
  const supplements = fs.existsSync(supplementFile) ? readJson(supplementFile) : {};
  const visited = new Map();
  const optionalNotInstalled = [];

  function traverse(pkg, directory, rootPackage = false) {
    const required = { ...(pkg.dependencies ?? {}) };
    const optional = { ...(pkg.optionalDependencies ?? {}) };
    if (!rootPackage) {
      for (const [name, spec] of Object.entries(pkg.peerDependencies ?? {})) {
        if (name in required || name in optional) continue;
        if (pkg.peerDependenciesMeta?.[name]?.optional) optional[name] = spec;
        else required[name] = spec;
      }
    }
    for (const name of Object.keys(optional)) delete required[name];
    for (const name of Object.keys({ ...required, ...optional }).sort(sort)) {
      const installed = resolveInstalled(root, tree, directory, name);
      if (!installed) {
        if (name in optional) {
          optionalNotInstalled.push({ parent: rootPackage ? '(root)' : `${pkg.name}@${pkg.version}`, name });
          continue;
        }
        throw new Error(`Missing required production dependency ${name} (from ${pkg.name})`);
      }
      if (visited.has(installed)) continue;
      const child = readJson(path.join(installed, 'package.json'));
      if (child.name !== name || !child.version) throw new Error(`Invalid installed manifest: ${installed}`);
      const location = posix(path.relative(root, installed));
      const locked = lock.packages[location];
      if (!locked || locked.version !== child.version) throw new Error(`Installed version differs from lockfile: ${location}`);
      if (typeof child.license !== 'string' || !child.license.trim()) throw new Error(`Missing declared license: ${name}@${child.version}`);
      const notices = noticeFiles(installed).map((file) => readNotice(root, file, { origin: 'installed-package' }, tree.physical));
      const rootLicense = notices.some(({ record }) => path.dirname(path.resolve(root, record.path)) === installed && licenseName.test(path.basename(record.path)));
      if (!rootLicense) {
        const id = `${child.name}@${child.version}`;
        const supplement = supplements[id];
        if (!supplement) throw new Error(`Missing package license text: ${id}. No verified supplement is configured.`);
        if (supplement.license !== child.license || !supplement.integrity || supplement.integrity !== locked.integrity) {
          throw new Error(`Supplement does not match installed release: ${id}`);
        }
        const supplemental = readNotice(root, path.resolve(root, supplement.path), {
          origin: 'verified-upstream-supplement',
          sourceUrl: supplement.sourceUrl,
          registryUrl: supplement.registryUrl,
          gitHead: supplement.gitHead,
          retrievedOn: supplement.retrievedOn,
          reason: supplement.reason,
        });
        if (supplemental.record.sha256 !== supplement.sha256) throw new Error(`Supplement hash mismatch: ${id}`);
        notices.push(supplemental);
      }
      if (!notices.length) throw new Error(`Missing notices: ${name}@${child.version}`);
      const record = {
        name: child.name,
        version: child.version,
        license: child.license,
        direct: name in (manifest.dependencies ?? {}) || name in (manifest.optionalDependencies ?? {}),
        manifest: `${location}/package.json`,
        manifestSha256: sha256(fs.readFileSync(path.join(installed, 'package.json'))),
        repository: typeof child.repository === 'string' ? child.repository : child.repository?.url ?? null,
        resolved: locked.resolved ?? null,
        integrity: locked.integrity ?? null,
        notices: notices.map(({ record: notice }) => notice),
      };
      visited.set(installed, { record, notices });
      traverse(child, installed);
    }
  }
  traverse(manifest, root, true);
  const packages = [...visited.values()].sort((a, b) => sort(`${a.record.name}@${a.record.version}:${a.record.manifest}`, `${b.record.name}@${b.record.version}:${b.record.manifest}`));
  const lines = [
    'Third-party JavaScript notices / JavaScript 오픈소스 고지',
    '',
    'This file preserves the license and copyright notices of the installed production dependency closure.',
    'It conservatively includes packages that may be omitted from the final bundle by tree-shaking.',
    'Development-only tools are excluded. Original notice text follows each file heading without rewriting.',
    '',
    'Additional notices provided separately in the desktop distribution:',
    '- IBM Plex Sans KR, IBM Plex Sans and IBM Plex Mono: resources/app/renderer/assets/fonts/ibm-plex-sans-kr/LICENSE.txt, ibm-plex-sans/LICENSE.txt, ibm-plex-mono/LICENSE.txt',
    '- Do Hyeon: resources/app/renderer/assets/fonts/do-hyeon/OFL.txt',
    '- Noto Sans JP: resources/app/renderer/assets/fonts/noto-sans-jp/OFL.txt',
    '- Pretendard and Pretendard JP: resources/app/renderer/assets/fonts/pretendard/LICENSE.txt',
    '- Tossface: resources/app/renderer/assets/fonts/tossface/LICENSE.txt and COPYRIGHT-GUIDE.txt',
    '- Font attribution: resources/app/renderer/assets/fonts/ATTRIBUTION.txt',
    '- Electron: LICENSE.electron.txt in the game folder',
    '- Chromium and bundled runtime components: LICENSES.chromium.html in the game folder',
    '',
    'Font files are distributed unmodified. Their licenses and attribution remain separate from the game license.',
    'Package versions, original file hashes and any verified upstream supplements are recorded in',
    'THIRD-PARTY-NOTICES.provenance.json beside this file.',
  ];
  for (const { record, notices } of packages) {
    lines.push('', '='.repeat(78), `${record.name}@${record.version}`, `Declared license: ${record.license}`, `Installed manifest: ${record.manifest}`);
    for (const { record: notice, text } of notices) {
      lines.push('', `--- ${notice.path} ---`, ...(notice.sourceUrl ? [`Source: ${notice.sourceUrl}`] : []), '', text);
    }
  }
  const noticeText = `${lines.join('\n')}\n`;
  const provenance = {
    schemaVersion: 1,
    generatedBy: 'node scripts/collect-notices.mjs',
    scope: 'Installed production dependency closure, including installed peer/optional dependencies; not an exact tree-shaken bundle graph. Dev dependencies excluded.',
    packageManifestSha256: sha256(fs.readFileSync(manifestFile)),
    packageLockSha256: sha256(fs.readFileSync(lockFile)),
    packageCount: packages.length,
    noticeFileCount: packages.reduce((count, pkg) => count + pkg.notices.length, 0),
    noticesSha256: sha256(noticeText),
    optionalNotInstalled,
    packages: packages.map(({ record }) => record),
  };
  return { noticeText, provenanceText: `${JSON.stringify(provenance, null, 2)}\n`, provenance };
}

function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--check')) throw new Error('Usage: node scripts/collect-notices.mjs [--check]');
  const result = collectNotices();
  const files = [
    [path.join(sourceRoot, 'public/legal/THIRD-PARTY-NOTICES.txt'), result.noticeText],
    [path.join(sourceRoot, 'public/legal/THIRD-PARTY-NOTICES.provenance.json'), result.provenanceText],
  ];
  if (args.includes('--check')) {
    for (const [file, text] of files) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) throw new Error(`Stale or missing generated notice: ${path.relative(sourceRoot, file)}`);
    }
  } else {
    // Collect and validate every required input before changing generated output.
    fs.mkdirSync(path.dirname(files[0][0]), { recursive: true });
    for (const [file, text] of files) fs.writeFileSync(file, text, 'utf8');
  }
  console.log(JSON.stringify({ status: args.includes('--check') ? 'verified' : 'generated', packages: result.provenance.packageCount, noticeFiles: result.provenance.noticeFileCount, sha256: result.provenance.noticesSha256 }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`Notice collection failed: ${error.message}`); process.exitCode = 1; }
}
