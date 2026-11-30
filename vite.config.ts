import { loadEnv } from 'vite';
import { handleApi } from './server/handlers.mjs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react(), {
    name: 'local-language-api',
    configureServer(server) {
      const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
      server.middlewares.use('/api', async (req, res) => {
        try {
          const request = new Request(`http://${req.headers.host}/api${req.url}`, {
            method: req.method, headers: req.headers as HeadersInit,
            ...(req.method !== 'GET' && req.method !== 'HEAD' ? { body: req, duplex: 'half' } : {}),
          } as RequestInit);
          const response = await handleApi(request, env);
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(await response.text());
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request.' })); }
      });
    },
  }],
  build: {
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'node',
    globals: true,
  },
}));
