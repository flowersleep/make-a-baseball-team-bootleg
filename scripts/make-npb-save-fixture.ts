/* Explicit stage-4 fixture capture. Preserve the v1 artifact when adding migrations; write a new version.
   npx tsx scripts/make-npb-save-fixture.ts <new-output-file.json.gz>
   Refuses to overwrite an existing fixture. This is not a full gameplay simulation. */
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { buildNpbProfileFixture } from '../tests/fixtures/npb-profile-fixture';
import { serializeSave } from '../src/save/format';

const output = process.argv[2];
if (!output) throw new Error('Pass a new fixture output path');
const text = serializeSave(buildNpbProfileFixture());
const packed = gzipSync(text, { level: 9 });
writeFileSync(output, packed, { flag: 'wx' });
console.log(JSON.stringify({ output, bytes: packed.length, jsonBytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') }));
