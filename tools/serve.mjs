// Shows the game on this computer: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(fileURLToPath(new URL('..', import.meta.url))), port = +process.argv[2] || 3000;
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
createServer(async (q, a) => {
  try {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!f.startsWith(root) || f.slice(root.length).split(sep).some((p) => p.startsWith('.'))) throw Error('outside');
    const b = await readFile(f);
    a.writeHead(200, { 'content-type': kinds[extname(f)] || 'text/plain', 'cache-control': 'no-store' }); a.end(b);
  } catch { a.writeHead(404); a.end(); }
}).listen(port, 'localhost', () => console.log(`The game is at http://localhost:${port}`));
