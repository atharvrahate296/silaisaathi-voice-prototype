import { afterEach, describe, expect, it, vi } from 'vitest';
import { startListening } from './speechService';

class FakeRecognition {
  static current: FakeRecognition;
  lang = '';
  interimResults = false;
  maxAlternatives = 1;
  continuous = false;
  onresult?: (event: unknown) => void;
  onerror?: (event: { error: string }) => void;
  onend?: () => void;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn();
  constructor() { FakeRecognition.current = this; }
}
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('browser recognition lifecycle', () => {
  it('selects Marathi, deduplicates final results and preserves the last partial on stop', async () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const onFinal = vi.fn(); const onError = vi.fn();
    const stop = startListening({ engine: 'browser', lang: 'mr-IN', onFinal, onError });
    await settle();
    const recognition = FakeRecognition.current;
    expect(recognition.lang).toBe('mr-IN');
    const results = [{ isFinal: true, 0: { transcript: 'एकूण 1500' } }, { isFinal: false, 0: { transcript: 'आगाऊ 500' } }];
    recognition.onresult?.({ results }); recognition.onresult?.({ results });
    stop();
    expect(onFinal).toHaveBeenCalledExactlyOnceWith('एकूण 1500 आगाऊ 500');
    expect(onError).not.toHaveBeenCalled();
    stop.cancel();
  });
  it('cancel aborts the microphone without submitting text', async () => {
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const onFinal = vi.fn();
    const stop = startListening({ engine: 'browser', onFinal, onError: vi.fn() });
    await settle(); stop.cancel();
    expect(FakeRecognition.current.abort).toHaveBeenCalledOnce();
    expect(onFinal).not.toHaveBeenCalled();
  });
  it('ends a quiet session at its hard deadline', async () => {
    vi.useFakeTimers(); vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    const onEnd = vi.fn();
    const stop = startListening({ engine: 'browser', maxSessionMs: 500, onFinal: vi.fn(), onError: vi.fn(), onEnd });
    await settle(); vi.advanceTimersByTime(500);
    expect(FakeRecognition.current.stop).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce(); stop.cancel();
  });
});
