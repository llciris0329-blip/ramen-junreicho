// Web 版を手元で開くための小さなサーバー（npm run serve → http://localhost:8642/ ）。src/ をそのまま配る。
// 位置情報（navigator.geolocation）は localhost なら使える。
import http from 'http';
import fs from 'fs';
import path from 'path';
import { ROOT } from '../lib/paths.mjs';

const dir = path.join(ROOT, process.argv[2] || 'src');
const port = Number(process.env.PORT) || 8642;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(dir, url.endsWith('/') ? url + 'index.html' : url);
  if (!file.startsWith(dir) || path.basename(file).startsWith('._') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}/ （${path.relative(ROOT, dir)}/ を配っています）`));
