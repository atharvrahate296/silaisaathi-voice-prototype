import type { ListenOptions, ListeningSession } from './speechService';

/** Records a complete container; timeslice blobs are not independent audio files. */
export function startAudioRecording(options: ListenOptions): ListeningSession {
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let stopped = false, cancelled = false, ended = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  const release = () => { clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };
  const finish = () => { if (ended) return; ended = true; release(); if (!cancelled) options.onEnd?.(); };
  const fail = (message: string) => { if (!cancelled) options.onError(message); finish(); };
  const stop = (() => { stopped = true; clearTimeout(timer); if (recorder?.state === 'recording') recorder.stop(); }) as ListeningSession;
  stop.cancel = () => { cancelled = true; controller.abort(); stop(); release(); };
  void (async () => {
    try {
      options.onStatus?.('Connecting to hosted Whisper…');
      const config = await fetch('/api/speech-config', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
      if (!config.ok || !(await config.json()).enabled) { fail('Hosted Whisper is not enabled. Add the Groq API key in settings or select Browser mode.'); return; }
      if (stopped || cancelled) { finish(); return; }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (stopped || cancelled) { finish(); return; }
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
      const chunks: Blob[] = []; let size = 0;
      recorder.ondataavailable = event => { if (event.data.size) { chunks.push(event.data); size += event.data.size; } if (size > 3.5 * 1024 * 1024) stop(); };
      recorder.onerror = () => { if (cancelled) return; stop.cancel(); options.onError('Audio recording failed. Please retry.'); options.onEnd?.(); };
      recorder.onstop = () => {
        release(); if (cancelled) return;
        options.onProcessing?.();
        void (async () => {
          try {
            const audio = new Blob(chunks, { type: recorder?.mimeType || mimeType || 'audio/webm' });
            if (!audio.size) { fail('No audio recorded. Please try again.'); return; }
            const form = new FormData();
            const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
            form.set('file', audio, `speech.${ext}`); form.set('language', options.lang || 'auto');
            const response = await fetch('/api/transcribe', { method: 'POST', body: form, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55_000)]) });
            const result = await response.json(); if (cancelled) return;
            if (!response.ok) { fail(result.error || 'Transcription failed. Please retry.'); return; }
            if (typeof result.text !== 'string' || !result.text.trim()) { fail('No speech detected. Please try again.'); return; }
            options.onInterim?.(result.text, result.text); options.onFinal(result.text); finish();
          } catch { fail('Transcription could not connect or timed out. Please try again.'); }
        })();
      };
      recorder.start(1000); options.onListening?.();
      options.onStatus?.('Recording — speak naturally, then tap stop. Your audio will be transcribed by Groq Whisper.');
      timer = setTimeout(stop, Math.min(options.maxSessionMs ?? 120_000, 120_000));
    } catch (error) {
      fail(error instanceof DOMException && error.name === 'NotAllowedError' ? 'Microphone permission denied. Allow the microphone and try again.' : 'Could not start hosted voice. Check your connection and microphone, or choose Browser mode.');
    }
  })();
  return stop;
}
