/**
 * Stand-alone production server for SilaiSaathi.
 *
 * `vite dev` serves /api through a dev-only middleware and Vercel serves it
 * through serverless functions, but any other deployment (Docker, `npm run
 * preview`, a plain VPS) had *no* API at all: /api/transcribe answered with
 * the SPA shell, `response.json()` threw, and hosted Whisper looked broken.
 *
 * This server closes that gap: it serves the built SPA from `dist/` and routes
 * /api/* through the exact same handler Vercel uses.
 */
import { createServer } from 'node:http';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleApi } from './handlers.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';
const ONE_HOUR = 'public, max-age=3600';

/** Reads a `.env` file without overriding variables the container already set. */
export function loadDotEnv(file = '.env', target = process.env) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return target; // Zero-key start: the app runs fine without a .env file.
  }
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match || line.trimStart().startsWith('#')) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (target[match[1]] === undefined) target[match[1]] = value;
  }
  return target;
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

/** Rebuilds the Web `Request` the shared API handler expects. */
function toWebRequest(req) {
  const first = (name) => (req.headers[name] || '').split(',')[0].trim();
  const host = first('x-forwarded-host') || first('host') || 'localhost';
  const proto = first('x-forwarded-proto') || 'http';
  const init = { method: req.method, headers: req.headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = req;
    init.duplex = 'half';
  }
  return new Request(`${proto}://${host}${req.url}`, init);
}

async function sendWebResponse(res, response) {
  const headers = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  res.writeHead(response.status, headers);
  if (response.status === 204 || response.status === 304) {
    res.end();
    return;
  }
  res.end(Buffer.from(await response.arrayBuffer()));
}

function sendFile(res, filePath, info, cacheControl) {
  res.writeHead(200, {
    'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': cacheControl,
  });
  if (res.req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(filePath)
    .on('error', () => res.destroy())
    .pipe(res);
}

async function statOrNull(filePath) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

function safeDecode(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null; // Malformed percent-escaping — treat as an invalid path.
  }
}

async function serveStatic(req, res, pathname, root) {
  const decoded = safeDecode(pathname);
  if (decoded === null) return sendJson(res, 400, { error: 'Invalid request path.' });
  const target = resolve(root, decoded.replace(/^\/+/, ''));
  // Path-traversal guard: never serve anything outside the build directory.
  const inside = target === root || target.startsWith(root + sep);
  const info = inside ? await statOrNull(target) : null;

  if (info?.isFile()) {
    const cache = pathname.startsWith('/assets/') ? IMMUTABLE : NO_CACHE;
    return sendFile(res, target, info, cache);
  }
  // A missing asset must 404; only document-ish requests fall back to the SPA.
  if (inside && extname(target) && target !== resolve(root, 'index.html')) {
    return sendJson(res, 404, { error: 'Not found.' });
  }

  const shell = resolve(root, 'index.html');
  const shellInfo = await statOrNull(shell);
  if (!shellInfo) {
    return sendJson(res, 404, { error: 'App build not found. Run `npm run build` first.' });
  }
  return sendFile(res, shell, shellInfo, NO_CACHE);
}

export async function handleRequest(req, res, { root, env }) {
  let pathname;
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    return sendJson(res, 400, { error: 'Invalid request path.' });
  }

  // /api is always JSON — never the SPA shell, so the client can tell a
  // missing backend apart from a real error.
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return sendWebResponse(res, await handleApi(toWebRequest(req), env));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  return serveStatic(req, res, pathname, root);
}

export function createAppServer({ root = resolve('dist'), env = process.env } = {}) {
  return createServer((req, res) => {
    void handleRequest(req, res, { root, env }).catch((error) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      console.error('[silaisaathi] request failed:', error);
      sendJson(res, 500, { error: 'The server could not process this request. Please retry.' });
    });
  });
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntry) {
  loadDotEnv();
  const port = Number(process.env.PORT) || 3000;
  createAppServer().listen(port, '0.0.0.0', () => {
    console.log(`SilaiSaathi is running on http://0.0.0.0:${port}`);
    console.log(
      process.env.GROQ_API_KEY
        ? 'Hosted Groq voice: enabled.'
        : 'Hosted Groq voice: GROQ_API_KEY is not set — the app still runs and shows a "key not set" message.'
    );
  });
}
