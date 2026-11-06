// Render the existing official Tossface baseball glyph; no generated illustration or extra icon font.
import { _electron as electron } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
const executablePath = resolve(process.argv[2]);
const scratch = resolve(process.argv[3]);
const output = resolve('public/assets/app');
mkdirSync(scratch, { recursive: true }); mkdirSync(output, { recursive: true });
writeFileSync(join(scratch, 'main.cjs'), `const {app,BrowserWindow}=require('electron');app.whenReady().then(()=>{new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true}}).loadURL('about:blank');});`);
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ executablePath, args: [join(scratch, 'main.cjs')], env });
try {
  const page = await app.firstWindow();
  const font = readFileSync('public/assets/fonts/tossface/TossFaceFontMac-09.woff2');
  const images = await page.evaluate(async (data) => {
    const face = new FontFace('Tossface', `url(data:font/woff2;base64,${data})`);
    await face.load(); document.fonts.add(face);
    return [16, 32, 48, 64, 128, 256].map((size) => {
      const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
      const context = canvas.getContext('2d');
      context.font = `${size * 0.78}px Tossface`; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText('\u26be', size / 2, size * 0.57);
      return { size, png: canvas.toDataURL('image/png').split(',')[1] };
    });
  }, font.toString('base64'));
  const buffers = images.map((entry) => Buffer.from(entry.png, 'base64'));
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((entry, i) => {
    const at = 6 + i * 16; header[at] = entry.size % 256; header[at + 1] = entry.size % 256;
    header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(buffers[i].length, at + 8); header.writeUInt32LE(offset, at + 12); offset += buffers[i].length;
  });
  writeFileSync(join(output, 'baseball.ico'), Buffer.concat([header, ...buffers]));
  writeFileSync(join(output, 'baseball.png'), buffers.at(-1));
  writeFileSync(join(output, 'provenance.json'), JSON.stringify({ source: 'Official unmodified Tossface U+26BE glyph', font: 'TossFaceFontMac-09.woff2', fontSha256: createHash('sha256').update(font).digest('hex'), license: '../fonts/tossface/LICENSE.txt', renderSizes: images.map((i) => i.size) }, null, 2));
  console.log(JSON.stringify({ output, sizes: images.map((i) => i.size) }));
} finally { await app.close(); }
