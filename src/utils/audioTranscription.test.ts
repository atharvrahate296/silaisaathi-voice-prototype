import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAudioRecording } from './audioTranscription';
class Recorder {
  static current: Recorder;
  static isTypeSupported = () => true;
  state = 'inactive'; mimeType = 'audio/webm;codecs=opus';
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  constructor() { Recorder.current = this; }
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['recording'], { type: this.mimeType }) }); this.onstop?.(); }
}
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
afterEach(() => vi.unstubAllGlobals());
describe('hosted audio lifecycle', () => {
  it('does not open the microphone if hosted speech is not configured', async () => {
    const getUserMedia = vi.fn(); const onError = vi.fn(); const onEnd = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } }); vi.stubGlobal('fetch', async () => Response.json({ enabled: false }));
    startAudioRecording({ onFinal: vi.fn(), onError, onEnd }); await settle();
    expect(getUserMedia).not.toHaveBeenCalled(); expect(onError).toHaveBeenCalledOnce(); expect(onEnd).toHaveBeenCalledOnce();
  });
  it('captures one complete recording with noise suppression and releases the microphone before transcription', async () => {
    const release = vi.fn(); const onFinal = vi.fn(); const onEnd = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: release }] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } }); vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
      if (url === '/api/speech-config') return Response.json({ enabled: true });
      expect(release).toHaveBeenCalled(); expect((options?.body as FormData).get('language')).toBe('mr-IN');
      return Response.json({ text: 'एकूण 1500, आगाऊ 500' });
    });
    const stop = startAudioRecording({ lang: 'mr-IN', onFinal, onError: vi.fn(), onEnd }); await settle(); stop(); await settle();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    expect(onFinal).toHaveBeenCalledExactlyOnceWith('एकूण 1500, आगाऊ 500'); expect(onEnd).toHaveBeenCalledOnce();
  });
  it('cancels an in-flight transcription without parsing or saving late results', async () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) } }); vi.stubGlobal('MediaRecorder', Recorder);
    let respond!: (response: Response) => void;
    vi.stubGlobal('fetch', (url: string) => url === '/api/speech-config' ? Promise.resolve(Response.json({ enabled: true })) : new Promise(resolve => { respond = resolve; }));
    const onFinal = vi.fn(); const onEnd = vi.fn();
    const stop = startAudioRecording({ onFinal, onEnd, onError: vi.fn() }); await settle(); stop(); stop.cancel(); respond(Response.json({ text: 'save order' })); await settle();
    expect(onFinal).not.toHaveBeenCalled(); expect(onEnd).not.toHaveBeenCalled();
  });
});
