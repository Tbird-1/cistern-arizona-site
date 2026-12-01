// Local stand-in for Vercel: serves .vercel/output/static and applies the
// redirect, header and 404 rules from .vercel/output/config.json, with gzip.
// The gate scripts test against this so redirects (e.g. /index -> /index/)
// behave as they will on the preview deploy.
// Usage: node scripts/serve.mjs [port]   (default 4321). Build first.
import { createServer } from 'node:http';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = new URL('../.vercel/output/', import.meta.url).pathname;
const STATIC = join(ROOT, 'static');
const { routes } = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};
const COMPRESS = new Set(['.html', '.css', '.js', '.json', '.svg', '.xml', '.txt']);

function fileFor(pathname) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const p = join(STATIC, safe);
  if (!p.startsWith(STATIC)) return null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  const idx = join(p, 'index.html');
  if (existsSync(idx)) return idx;
  return null;
}

function send(req, res, status, file, extraHeaders) {
  const ext = extname(file);
  let body = readFileSync(file);
  const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', ...extraHeaders };
  if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    body = gzipSync(body);
    headers['content-encoding'] = 'gzip';
  }
  headers['content-length'] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const extra = {};
  for (const r of routes) {
    if (r.handle === 'filesystem') {
      const file = fileFor(url.pathname);
      if (file) return send(req, res, 200, file, extra);
      continue;
    }
    if (!r.src) continue;
    const m = url.pathname.match(new RegExp(r.src));
    if (!m) continue;
    if (r.status && r.headers?.Location) {
      const loc = r.headers.Location.replace(/\$(\d+)/g, (_, n) => m[+n] ?? '') + url.search;
      res.writeHead(r.status, { location: loc });
      return res.end();
    }
    if (r.headers) Object.assign(extra, r.headers);
    if (r.dest) {
      const file = fileFor(r.dest);
      if (file) return send(req, res, r.status || 200, file, extra);
      res.writeHead(r.status || 404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    if (r.continue) continue;
    if (Object.keys(r).length === 1) continue; // bare { src } passthrough (.well-known)
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

const port = Number(process.argv[2] || process.env.PORT || 4321);
server.listen(port, '127.0.0.1', () => console.log(`serving .vercel/output on http://127.0.0.1:${port}`));
