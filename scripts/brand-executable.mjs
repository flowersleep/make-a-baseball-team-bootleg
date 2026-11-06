import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
const executable = resolve(process.argv[2]);
const { rcedit } = await import(pathToFileURL(resolve(process.argv[3])).href);
await rcedit(executable, {
  'version-string': { ProductName: '야구 신생팀 시뮬레이터', FileDescription: '야구 신생팀 시뮬레이터', InternalName: 'BaseballTeam', OriginalFilename: 'BaseballTeam.exe', CompanyName: '', LegalCopyright: 'Third-party notices are included with this application.' },
  'file-version': '0.2.0', 'product-version': '0.2.0',
  'requested-execution-level': 'asInvoker', icon: resolve('public/assets/app/baseball.ico'),
});
const receiptPath = join(dirname(executable), 'package-receipt.json');
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
receipt.executable_sha256 = createHash('sha256').update(readFileSync(executable)).digest('hex');
receipt.branding = { product: '야구 신생팀 시뮬레이터', finalStoreTitle: false, icon: 'Official Tossface baseball glyph', administratorRequired: false };
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
console.log(JSON.stringify({ executable, sha256: receipt.executable_sha256 }));
