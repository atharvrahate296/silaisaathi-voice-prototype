import { transcribe, extract, ServiceError, MAX_UPLOAD } from './groq.mjs';
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
let active = 0, requests = 0, windowStart = Date.now();

/**
 * Origins this deployment may legitimately run on.
 *
 * Comparing only against `new URL(request.url).origin` breaks behind every
 * reverse proxy / container host: TLS is terminated upstream, so `request.url`
 * says `http://localhost:3000` while the browser sends
 * `Origin: https://example.com`. Every recording was then rejected with 403
 * and hosted transcription looked broken.
 */
function allowedOrigins(request, env) {
  const url = new URL(request.url);
  const origins = new Set([url.origin]);
  const header = (name) => (request.headers.get(name) || '').split(',')[0].trim();
  const host = header('x-forwarded-host') || header('host');
  const proto = header('x-forwarded-proto') || url.protocol.replace(/:$/, '');
  // Host-derived candidates are accepted on either scheme so a proxy that
  // forgets `x-forwarded-proto` still matches the browser's https origin.
  if (host) {
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
    if (proto === 'http' || proto === 'https') origins.add(`${proto}://${host}`);
  }
  if (env.APP_ORIGIN) origins.add(env.APP_ORIGIN);
  return origins;
}

export async function handleApi(request, env = process.env, fetchImpl = fetch) {
  const path = new URL(request.url).pathname;
  if (path === '/api/health' && request.method === 'GET') return json({ ok: true, voice: Boolean(env.GROQ_API_KEY) });
  if (path === '/api/speech-config' && request.method === 'GET') return json({ enabled: Boolean(env.GROQ_API_KEY) });
  if (!['/api/transcribe', '/api/understand'].includes(path)) return json({ error: 'Not found.' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins(request, env).has(origin)) return json({ error: 'Recording origin is not allowed.' }, 403);
  if (!env.GROQ_API_KEY) return json({ error: 'Hosted voice is not enabled. Add GROQ_API_KEY in deployment settings or choose Browser mode.' }, 503);
  if (Date.now() - windowStart > 60_000) { requests = 0; windowStart = Date.now(); }
  if (active >= 3 || requests >= 30) return json({ error: 'Too many requests. Please try again shortly.' }, 429);
  active++; requests++;
  try {
    const max = path === '/api/transcribe' ? MAX_UPLOAD : 32_000;
    const reader = request.body?.getReader(); if (!reader) throw new ServiceError('No request body.', 400);
    const chunks = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) { await reader.cancel(); throw new ServiceError('Recording or text is too large. Please shorten it.', 413); } chunks.push(value); }
    const bodyRequest = new Request(request.url, { method: 'POST', headers: request.headers, body: new Blob(chunks) });
    const options = { apiKey: env.GROQ_API_KEY, fetchImpl, signal: request.signal };
    if (path === '/api/transcribe') {
      if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) throw new ServiceError('An audio form upload is required.', 400);
      return json(await transcribe(await bodyRequest.formData(), { ...options, model: env.GROQ_TRANSCRIPTION_MODEL || 'whisper-large-v3' }));
    }
    return json(await extract(await bodyRequest.json(), { ...options, model: env.GROQ_EXTRACTION_MODEL || 'openai/gpt-oss-120b' }));
  } catch (error) { return json({ error: error instanceof ServiceError ? error.message : 'The language service could not process this request. Please retry.' }, error instanceof ServiceError ? error.status : 502); }
  finally { active--; }
}
