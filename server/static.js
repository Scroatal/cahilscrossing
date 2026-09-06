import { readdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, extname } from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};

// Freeze an allowlist of built files. Requests cannot resolve into the project,
// source files, dotfiles or symlinks, even with encoded traversal paths.
export async function createStaticHandler(root) {
  const files = new Map();
  async function walk(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const path = join(directory, entry.name), url = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await walk(path, url);
      else if (entry.isFile() && types[extname(entry.name)]) {
        const info = await stat(path);
        files.set(url, { path, size: info.size, type: types[extname(entry.name)], etag: `W/"${info.size}-${Math.trunc(info.mtimeMs)}"` });
      }
    }
  }
  await walk(root);
  if (!files.has('/index.html')) throw new Error('Built game missing. Run npm run build first.');
  return (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return;
    }
    let url;
    try { url = decodeURIComponent((req.url || '/').split('?')[0]); }
    catch { res.writeHead(400); res.end(); return; }
    const file = files.get(url === '/' ? '/index.html' : url);
    if (!file) { res.writeHead(404); res.end('Not found'); return; }
    res.setHeader('Cache-Control', 'public, no-cache');
    res.setHeader('ETag', file.etag);
    if (req.headers['if-none-match'] === file.etag) { res.writeHead(304); res.end(); return; }
    res.writeHead(200, { 'Content-Type': file.type, 'Content-Length': file.size });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(file.path);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };
}
