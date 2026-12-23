// Local server: static files plus the one API route. node scripts/dev.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/start.js';

const root = fileURLToPath(new URL('..', import.meta.url)), port = +process.argv[2] || 4173;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (path === '/api/start') {
    let body = ''; for await (const c of req) body += c;
    try { req.body = JSON.parse(body || '{}'); } catch { req.body = {}; }
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (j) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(j)); };
    return handler(req, res);
  }
  const file = path === '/' ? '/index.html' : path;
  if (!types[extname(file)] || file.includes('/.')) { res.statusCode = 404; return res.end('Not found'); }
  try { const b = await readFile(join(root, file)); res.setHeader('content-type', types[extname(file)]); res.setHeader('cache-control', 'no-store'); res.end(b); } catch { res.statusCode = 404; res.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
