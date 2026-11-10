// node:http host for the app (local dev, Docker, Cloud Run, a Raspberry Pi...).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

async function readBody(req) {
  // some hosts (Vercel) pre-parse the body for us
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') return req.body;
    return JSON.stringify(req.body);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Wrap the fetch-style app as a classic (req, res) handler. */
export function toNodeHandler(app, { serveStatic = true } = {}) {
  return async (req, res) => {
    try {
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const url = new URL(req.url, `${proto}://${req.headers.host || 'localhost'}`);
      // hosts that rewrite everything to one function pass the original path along
      const rewritten = url.searchParams.get('__path');
      if (rewritten) {
        url.pathname = rewritten.startsWith('/') ? rewritten : `/${rewritten}`;
        url.searchParams.delete('__path');
      }

      if (serveStatic && (req.method === 'GET' || req.method === 'HEAD') && (url.pathname === '/admin' || url.pathname.startsWith('/admin/'))) {
        if (url.pathname === '/admin') {
          res.writeHead(302, { Location: '/admin/' }).end();
          return;
        }
        const rel = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
        const file = path.join(PUBLIC_DIR, path.normalize(rel));
        if (file.startsWith(PUBLIC_DIR + path.sep)) {
          try {
            const data = await fs.readFile(file);
            res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
            return;
          } catch {
            /* fall through to the app's 404 */
          }
        }
      }

      const hasBody = !['GET', 'HEAD'].includes(req.method);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const request = new Request(url, { method: req.method, headers, body: hasBody ? await readBody(req) : undefined });
      const response = await app.handle(request);
      const out = {};
      response.headers.forEach((v, k) => (out[k] = v));
      res.writeHead(response.status, out);
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      res.writeHead(err.status || 500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: String(err.message || err) }));
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = Number(process.env.PORT) || 8787;
  http.createServer(toNodeHandler(app)).listen(port, () => {
    console.log(`Dawn Patrol listening on http://localhost:${port}`);
    console.log(`  admin  http://localhost:${port}/admin/`);
    console.log(`  frame  http://localhost:${port}/kindle.png`);
    if (!process.env.ADMIN_PASSWORD) console.log('  (ADMIN_PASSWORD is not set: the admin page is open, which is fine on your own machine)');
  });
}
