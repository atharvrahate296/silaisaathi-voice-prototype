import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppServer, loadDotEnv } from './index.mjs';

let root;
let server;
let base;

const start = async (env) => {
  server = createAppServer({ root, env });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  return base;
};
const stop = async () => {
  // Keep-alive sockets would otherwise hold `close()` open between tests.
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
};

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'silaisaathi-'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>SilaiSaathi</title><div id="root"></div>');
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log("app")');
  writeFileSync(join(root, 'favicon.ico'), 'icon');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('production server (Docker / npm start)', () => {
  it('serves the app shell on the root route', async () => {
    await start({});
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('SilaiSaathi');
    await stop();
  });

  it('deep-links fall back to the SPA shell but unknown assets 404', async () => {
    await start({});
    expect((await fetch(`${base}/voice/meena`)).status).toBe(200);
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    await stop();
  });

  it('caches hashed bundles and revalidates the shell', async () => {
    await start({});
    expect((await fetch(`${base}/assets/app-abc123.js`)).headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${base}/`)).headers.get('cache-control')).toBe('no-cache');
    await stop();
  });

  it('never answers /api with HTML, so the client can tell a missing backend apart', async () => {
    await start({});
    for (const path of ['/api', '/api/nope', '/api/transcribe']) {
      const response = await fetch(`${base}${path}`);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(await response.json()).toHaveProperty('error');
    }
    await stop();
  });

  it('reports a missing build instead of crashing', async () => {
    const previous = root;
    root = join(tmpdir(), 'silaisaathi-does-not-exist');
    await start({});
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(404);
    expect((await response.json()).error).toMatch(/npm run build/);
    await stop();
    root = previous;
  });

  it('rejects path traversal outside the build directory', async () => {
    await start({});
    const response = await fetch(`${base}/..%2f..%2f..%2fetc%2fpasswd`);
    expect([200, 404]).toContain(response.status);
    expect(await response.text()).not.toContain('root:');
    await stop();
  });

  it('exposes a key-free health check', async () => {
    await start({});
    expect(await (await fetch(`${base}/api/health`)).json()).toEqual({ ok: true, voice: false });
    await stop();
  });
});

describe('origin guard behind reverse proxies', () => {
  // TLS terminates upstream: the browser says https://example.com while the
  // container still sees http://localhost:3000.
  const proxied = {
    Origin: 'https://example.com',
    'X-Forwarded-Proto': 'https',
    'X-Forwarded-Host': 'example.com',
    Host: 'localhost:3000',
  };

  it('accepts recordings from the real public origin', async () => {
    await start({});
    const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: proxied, body: new FormData() });
    // Missing key must win over the origin guard: 503, not 403.
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/GROQ_API_KEY/);
    await stop();
  });

  it('still blocks unrelated sites from borrowing the API key', async () => {
    await start({ GROQ_API_KEY: 'server-secret' });
    const response = await fetch(`${base}/api/transcribe`, {
      method: 'POST',
      headers: { ...proxied, Origin: 'https://evil.example.net' },
      body: new FormData(),
    });
    expect(response.status).toBe(403);
    await stop();
  });

  it('honours an explicitly pinned APP_ORIGIN', async () => {
    await start({ GROQ_API_KEY: 'server-secret', APP_ORIGIN: 'https://pinned.example.com' });
    const response = await fetch(`${base}/api/understand`, {
      method: 'POST',
      headers: { ...proxied, Origin: 'https://pinned.example.com', 'Content-Type': 'application/json' },
      // Empty transcript fails validation (400) before any provider call.
      body: JSON.stringify({ transcript: '', mode: 'capture' }),
    });
    expect(response.status).toBe(400);
    await stop();
  });
});

describe('.env loading', () => {
  it('reads key=value pairs without overriding the process environment', () => {
    const file = join(tmpdir(), `silaisaathi-${Date.now()}.env`);
    writeFileSync(file, '# comment\nGROQ_API_KEY="gsk_test"\nPORT=4000\nEMPTY=\n');
    const target = { PORT: 3000 };
    expect(loadDotEnv(file, target)).toEqual({ PORT: 3000, GROQ_API_KEY: 'gsk_test', EMPTY: '' });
    rmSync(file, { force: true });
  });

  it('starts with no .env file at all', () => {
    expect(loadDotEnv(join(tmpdir(), 'definitely-missing.env'), {})).toEqual({});
  });
});
