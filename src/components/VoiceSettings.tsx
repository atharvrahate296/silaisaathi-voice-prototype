import { useState } from 'react';

export type VoiceLanguage = 'auto' | 'en-IN' | 'hi-IN' | 'hinglish' | 'mr-IN';
export function useVoiceSettings() {
  const [voiceLanguage, setLanguage] = useState<VoiceLanguage>(() => {
    try {
      const saved = localStorage.getItem('silaisaathi-voice-language');
      if (['auto', 'en-IN', 'hi-IN', 'hinglish', 'mr-IN'].includes(saved || '')) return saved as VoiceLanguage;
    } catch { /* Storage can be disabled. */ }
    return 'hinglish';
  });
  const [engine, setEngine] = useState<'api' | 'browser'>('api');
  const setVoiceLanguage = (value: VoiceLanguage) => {
    setLanguage(value);
    try { localStorage.setItem('silaisaathi-voice-language', value); } catch { /* Optional preference. */ }
  };
  return { voiceLanguage, setVoiceLanguage, engine, setEngine };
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
      <select className="text-input" value={engine} onChange={e => setEngine(e.target.value as 'api' | 'browser')} disabled={disabled}>
        <option value="api">Whisper · hosted open-source model</option>
        <option value="browser">Browser recognition</option>
      </select>
    </label>
    <small>Whisper: speak, then tap stop. Audio and order text are sent to Groq for transcription and understanding. No model download. Auto detects the spoken language; Hinglish uses Hindi with English words. Browser mode uses your browser’s speech service.</small>
  </div>;
}
