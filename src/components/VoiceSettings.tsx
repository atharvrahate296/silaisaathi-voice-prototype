import { useEffect, useState } from 'react';

export type VoiceLanguage = 'auto' | 'en-IN' | 'hi-IN' | 'hinglish' | 'mr-IN';
export type SpeechEngine = 'api' | 'browser';
/** Whether the hosted (Groq) speech model is usable in this deployment. */
export type HostedVoiceState = 'checking' | 'ready' | 'no-key' | 'no-api';

const VOICE_LANGUAGE_KEY = 'silaisaathi-voice-language';
const SPEECH_ENGINE_KEY = 'silaisaathi-speech-engine';

export function useVoiceSettings() {
  const [voiceLanguage, setLanguage] = useState<VoiceLanguage>(() => {
    try {
      const saved = localStorage.getItem(VOICE_LANGUAGE_KEY);
      if (['auto', 'en-IN', 'hi-IN', 'hinglish', 'mr-IN'].includes(saved || '')) return saved as VoiceLanguage;
    } catch { /* Storage can be disabled. */ }
    return 'hinglish';
  });
  // Hosted Whisper stays the default. Persisting the engine keeps the capture
  // sheet, the review sheet and the home-screen status line in agreement about
  // which model is actually transcribing — they used to be three independent
  // `useState('api')` values that could silently disagree.
  const [engine, setEngineState] = useState<SpeechEngine>(() => {
    try { return localStorage.getItem(SPEECH_ENGINE_KEY) === 'browser' ? 'browser' : 'api'; } catch { return 'api'; }
  });
  const setVoiceLanguage = (value: VoiceLanguage) => {
    setLanguage(value);
    try { localStorage.setItem(VOICE_LANGUAGE_KEY, value); } catch { /* Optional preference. */ }
  };
  const setEngine = (value: SpeechEngine) => {
    setEngineState(value);
    try { localStorage.setItem(SPEECH_ENGINE_KEY, value); } catch { /* Optional preference. */ }
  };
  return { voiceLanguage, setVoiceLanguage, engine, setEngine };
}

let hostedVoice: HostedVoiceState = 'checking';
let hostedVoiceRequest: Promise<void> | null = null;
const hostedVoiceListeners = new Set<(state: HostedVoiceState) => void>();

async function loadHostedVoice(): Promise<void> {
  try {
    const response = await fetch('/api/speech-config', { signal: AbortSignal.timeout(5000) });
    // A static host answers /api with the SPA shell (200 + HTML).
    const payload: { enabled?: unknown } | null = await response.json().catch(() => null);
    hostedVoice = payload === null ? 'no-api' : payload.enabled === true ? 'ready' : 'no-key';
  } catch {
    hostedVoice = 'no-api';
  }
  hostedVoiceListeners.forEach((listener) => listener(hostedVoice));
}

/**
 * One cached answer to "can this deployment use the cloud speech model?".
 * Shared by the home-screen status line and the voice sheet so they can never
 * report different things about the same deployment.
 */
export function useHostedVoice(): HostedVoiceState {
  const [state, setState] = useState<HostedVoiceState>(hostedVoice);
  useEffect(() => {
    hostedVoiceListeners.add(setState);
    if (hostedVoice === 'checking') {
      if (!hostedVoiceRequest) {
        hostedVoiceRequest = loadHostedVoice().finally(() => {
          hostedVoiceRequest = null;
        });
      }
    } else {
      setState(hostedVoice);
    }
    return () => {
      hostedVoiceListeners.delete(setState);
    };
  }, []);
  return state;
}

export function VoiceSettings({ voiceLanguage, setVoiceLanguage, engine, setEngine, disabled }: ReturnType<typeof useVoiceSettings> & { disabled: boolean }) {
  return <div className="voice-settings">
    <label>Voice language
      <select className="text-input" value={voiceLanguage} onChange={e => setVoiceLanguage(e.target.value as VoiceLanguage)} disabled={disabled}>
        <option value="auto">Auto · Hindi / English / Marathi</option>
        <option value="hi-IN">हिंदी · Hindi</option>
        <option value="hinglish">Hinglish · Hindi + English</option>
        <option value="mr-IN">मराठी · Marathi</option>
        <option value="en-IN">English (India)</option>
      </select>
    </label>
    <label>Recognition
      <select className="text-input" value={engine} onChange={e => setEngine(e.target.value as SpeechEngine)} disabled={disabled}>
        <option value="api">Whisper · hosted open-source model</option>
        <option value="browser">Browser recognition (on-device)</option>
      </select>
    </label>
    <small>
      {engine === 'browser'
        ? 'On-device browser recognition is active — no cloud model is involved and Hinglish/Marathi accuracy is limited. Switch back to Whisper for accurate transcription.'
        : 'Whisper: speak, then tap stop. Audio and order text are sent to Groq for transcription and understanding. No model download. Auto detects the spoken language; Hinglish uses Hindi with English words. Browser mode uses your browser’s speech service.'}
    </small>
  </div>;
}
