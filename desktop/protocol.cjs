'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.webp':'image/webp', '.mp3':'audio/mpeg', '.ogg':'audio/ogg', '.glb':'model/gltf-binary' };
function handler(directory) {
  const root = path.resolve(directory);
  return async request => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'baseball' || request.method !== 'GET') return new Response('Forbidden', { status:403 });
      const decoded = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(root, decoded), relative = path.relative(root, file);
      if (relative.startsWith('..') || path.isAbsolute(relative)) return new Response('Forbidden', {status:403});
      const content = await fs.readFile(file);
      return new Response(content, { headers:{'content-type':TYPES[path.extname(file)] || 'application/octet-stream'} });
    } catch (e) { return new Response('Resource unavailable', { status:e.code === 'ENOENT' ? 404 : 400 }); }
  };
}
module.exports = { handler };
