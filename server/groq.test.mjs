import { test, expect, vi, afterEach } from 'vitest';
import { extract, transcribe, schema, validateUnderstanding } from './groq.mjs';
import { handleApi } from './handlers.mjs';
const emptyFields = () => Object.fromEntries(Object.keys(schema.properties.fields.properties).map(key => [key, null]));
const result = (language = 'mr', fields = {}) => ({ language, intent: 'create_order', fields: { ...emptyFields(), ...fields }, dateAmbiguous: false, clarification: null });
afterEach(() => vi.unstubAllGlobals());
test('Whisper sends Hindi/Hinglish, Marathi and auto hints to transcription, never translation', async () => {
  for (const [lang, hint] of [['hinglish', 'hi'], ['hi-IN', 'hi'], ['mr-IN', 'mr'], ['en-IN', 'en'], ['auto', null]]) {
    const form = new FormData(); form.set('file', new Blob(['audio'], { type: 'audio/webm;codecs=opus' }), 'speech.webm'); form.set('language', lang);
    const fetchImpl = vi.fn(async (url, options) => {
      expect(url).toBe('https://api.groq.com/openai/v1/audio/transcriptions'); expect(options.headers.Authorization).toBe('Bearer server-secret');
      expect(options.body.get('language')).toBe(hint); expect(options.body.get('model')).toBe('whisper-large-v3');
      return Response.json({ text: 'ब्लाऊज 500 advance' });
    });
    expect(await transcribe(form, { apiKey: 'server-secret', fetchImpl })).toEqual({ text: 'ब्लाऊज 500 advance' });
  }
});
test.each([
  ['hi', 'सुषमा के लिए कुर्ती चाहिए, कुल ढाई हजार, पाँच सौ जमा', { customerName: 'सुषमा', garmentType: 'Kurti', totalAmount: 2500, advancePaid: 500 }],
  ['hinglish', 'Sushma ka kurta next Monday, total dhai hazaar advance five hundred', { customerName: 'Sushma', garmentType: 'Kurta', totalAmount: 2500, advancePaid: 500 }],
  ['mr', 'वैशालीसाठी ब्लाऊज, एकूण अडीच हजार, पाचशे आगाऊ', { customerName: 'वैशाली', garmentType: 'Blouse', totalAmount: 2500, advancePaid: 500 }],
])('validates %s structured extraction and sends draft/slot/date context', async (language, transcript, expected) => {
  const data = result(language, expected);
  const fetchImpl = async (url, options) => {
    expect(url).toContain('/chat/completions'); const body = JSON.parse(options.body);
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.messages[0].content).toContain('2026-11-30'); expect(body.messages[0].content).toContain('negation');
    expect(JSON.parse(body.messages[1].content)).toMatchObject({ transcript, requestedSlot: 'customerName', currentDraft: { garmentType: 'Blouse' } });
    return Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
  };
  const output = await extract({ transcript, mode: 'capture', requestedSlot: 'customerName', draft: { garmentType: 'Blouse', id: 'never-send' } }, { apiKey: 'secret', fetchImpl, now: new Date('2026-11-30T12:00:00Z') });
  expect(output.fields).toEqual(expected);
});
test('rejects invented schema fields, invalid dates and negative payments', () => {
  expect(() => validateUnderstanding(result('mr', { deliveryDate: '2026-02-30' }))).toThrow(/date/);
  expect(() => validateUnderstanding(result('mr', { advancePaid: -500 }))).toThrow(/payment/);
  expect(() => validateUnderstanding({ ...result(), fields: {} })).toThrow();
  expect(validateUnderstanding(result('mr', { id: 'injected', balance: 100 })).fields).toEqual({});
});
test('server errors never expose upstream content or key', async () => {
  for (const status of [401, 429, 500]) {
    const req = new Request('https://silai.example/api/understand', { method: 'POST', body: JSON.stringify({ transcript: 'मीना', mode: 'capture' }) });
    const response = await handleApi(req, { GROQ_API_KEY: 'server-secret' }, async () => Response.json({ error: 'server-secret' }, { status }));
    expect(response.status).toBe(status === 429 ? 429 : 502); expect(await response.text()).not.toContain('server-secret');
  }
});
test('config is secret-free; missing keys, wrong origins and huge uploads do not call the provider', async () => {
  const config = await handleApi(new Request('https://silai.example/api/speech-config'), { GROQ_API_KEY: 'secret' }); expect(await config.json()).toEqual({ enabled: true });
  const fetchImpl = vi.fn();
  const missing = await handleApi(new Request('https://silai.example/api/transcribe', { method: 'POST' }), {}, fetchImpl); expect(missing.status).toBe(503);
  const wrong = await handleApi(new Request('https://silai.example/api/transcribe', { method: 'POST', headers: { Origin: 'https://other.example' } }), { GROQ_API_KEY: 'secret' }, fetchImpl); expect(wrong.status).toBe(403);
  const huge = await handleApi(new Request('https://silai.example/api/transcribe', { method: 'POST', body: new Uint8Array(4 * 1024 * 1024 + 1) }), { GROQ_API_KEY: 'secret' }, fetchImpl); expect(huge.status).toBe(413); expect(fetchImpl).not.toHaveBeenCalled();
});
