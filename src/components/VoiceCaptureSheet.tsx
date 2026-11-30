import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  SkipForward,
} from 'lucide-react';
import {
  DraftOrder,
  MicState,
  TailoringOrder,
  UiLanguage,
  VoiceParseResult,
} from '../types/order';
import { computeBalance, parseVoiceUtterance } from '../utils/voiceParser';
import { VoiceSettings, useVoiceSettings } from './VoiceSettings';
import type { ListeningSession } from '../utils/speechService';
import { understandOrder, toCaptureResult } from '../utils/orderUnderstanding';
import { detectLanguage, uiLanguageFor } from '../utils/languageDetect';
import { isSpeechRecognitionSupported, startListening } from '../utils/speechService';

interface VoiceCaptureSheetProps {
  existingOrders: TailoringOrder[];
  language: UiLanguage;
  onDraftReady: (draft: DraftOrder) => void;
  onQueryDueTomorrow: () => void;
  onOpenExistingOrder: (order: TailoringOrder) => void;
  onCancel: () => void;
  onAutoSwitchLanguage?: (lang: UiLanguage) => void;
}

const DEMO_CHIPS: Array<{ label: string; text: string }> = [
  {
    label: 'Meena order (EN)',
    text: 'New blouse order for Meena, delivery Friday, 500 advance',
  },
  {
    label: 'Meena order (Hinglish)',
    text: 'Meena ka blouse Friday tak chahiye, paanch sau advance',
  },
  {
    label: 'Meena order (हिंदी)',
    text: 'मीना का ब्लाउज शुक्रवार तक चाहिए, 500 एडवांस',
  },
  {
    label: 'Meena order (मराठी)',
    text: 'मीनाचा ब्लाउज शुक्रवारपर्यंत पाहिजे, एकूण 1500, आगाऊ 500',
  },
  {
    label: 'Design + ₹1,500',
    text: 'boat neck, sleeve 10 inches, total 1,500',
  },
  {
    label: 'Simulate: Noisy speech',
    text: '[noise]',
  },
  {
    label: 'Simulate: Meena vs Mina',
    text: 'New blouse order for Mina, delivery Friday, 500 advance',
  },
  {
    label: 'Ask: What is due tomorrow?',
    text: 'What is due tomorrow?',
  },
];

function createEmptyDraft(): DraftOrder {
  return {
    customerName: '',
    garmentType: '',
    designNotes: '',
    measurements: '',
    deliveryDate: '',
    fittingDate: '',
    totalAmount: null,
    advancePaid: 0,
    balance: null,
    status: 'Confirmed',
    missingFields: [],
  };
}

export function VoiceCaptureSheet({
  existingOrders,
  language,
  onDraftReady,
  onQueryDueTomorrow,
  onOpenExistingOrder,
  onCancel,
  onAutoSwitchLanguage,
}: VoiceCaptureSheetProps) {
  const isHindi = language === 'hi';
  const isMarathi = language === 'mr';
  const voiceSettings = useVoiceSettings();
  const [voiceStatus, setVoiceStatus] = useState('');
  const understandingRef = useRef<AbortController | null>(null);
  const understandingActiveRef = useRef(false);
  const mountedRef = useRef(true);
  const [micState, setMicState] = useState<MicState>('idle');
  const [transcript, setTranscript] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [draft, setDraft] = useState<DraftOrder>(createEmptyDraft);
  const [recovery, setRecovery] = useState<VoiceParseResult | null>(null);
  const [skippedFields, setSkippedFields] = useState<string[]>([]);
  const [showSimulator, setShowSimulator] = useState(true);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [langSwitchBanner, setLangSwitchBanner] = useState<string | null>(null);
  const [voiceAvailability, setVoiceAvailability] = useState<'checking' | 'ready' | 'no-key' | 'no-api' | 'browser'>('checking');

  const stopListeningRef = useRef<ListeningSession | null>(null);
  /** True while the microphone session is running (may outlive `micState`). */
  const sessionActiveRef = useRef(false);
  /** Always points at the latest utterance handler so long sessions never parse with a stale draft. */
  const utteranceRef = useRef<(text: string, fromVoice?: boolean) => void>(() => {});
  const speechSupported = isSpeechRecognitionSupported();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopListeningRef.current?.cancel();
      understandingRef.current?.abort();
    };
  }, []);

  // Report hosted-voice readiness up front so a reviewer who opens the app with
  // no keys immediately sees "GROQ_API_KEY not set" instead of discovering it
  // only after tapping the microphone.
  useEffect(() => {
    if (voiceSettings.engine === 'browser') {
      setVoiceAvailability('browser');
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const response = await fetch('/api/speech-config', { signal: AbortSignal.timeout(5000) });
        const payload: { enabled?: unknown } | null = await response.json().catch(() => null);
        if (!alive) return;
        setVoiceAvailability(payload === null ? 'no-api' : payload.enabled === true ? 'ready' : 'no-key');
      } catch {
        if (alive) setVoiceAvailability('no-api');
      }
    })();
    return () => {
      alive = false;
    };
  }, [voiceSettings.engine]);

  const getNextMissingPrompt = (
    current: DraftOrder,
    skipped: string[]
  ): { field: string; question: string } | null => {
    if (!current.customerName && !skipped.includes('customerName')) {
      return {
        field: 'customerName',
        question: isMarathi
          ? 'ग्राहकाचं नाम काय आहे? (उदा.: मीना)'
          : isHindi
            ? 'ग्राहक का नाम क्या है? (जैसे: मीना)'
            : 'Who is the customer? (e.g., Meena)',
      };
    }
    if (!current.garmentType && !skipped.includes('garmentType')) {
      return {
        field: 'garmentType',
        question: isMarathi
          ? 'कोणता कपडा सिलवायचा आहे? (उदा.: ब्लाउज, कुर्ता)'
          : isHindi
            ? 'कौन सा कपड़ा सिलना है? (जैसे: ब्लाउज, कुर्ता)'
            : 'Which garment is this order for? (e.g., Blouse, Kurta)',
      };
    }
    if (!current.deliveryDate && !skipped.includes('deliveryDate')) {
      return {
        field: 'deliveryDate',
        question: isMarathi
          ? 'डिलिव्हरी कधी द्यायची? (उदा.: शुक्रवार किंवा 5 डिसेंबर)'
          : isHindi
            ? 'डिलीवरी कब देनी है? (जैसे: शुक्रवार या 5 दिसंबर)'
            : 'When is the delivery date? (e.g., Friday or 5 December)',
      };
    }
    if (
      (!current.designNotes || current.totalAmount === null) &&
      !skipped.includes('detailsAndTotal')
    ) {
      return {
        field: 'detailsAndTotal',
        question: isMarathi
          ? 'डिझाइन, नाप किंवा एकूण रक्कम सांगा (उदा.: "बोट नेक, बाहेरची उंची 10 इंच, एकूण 1500")'
          : isHindi
            ? 'डिज़ाइन, नाप या कुल राशि बताएं (जैसे: "बोट नेक, आस्तीन 10 इंच, कुल 1500")'
            : 'Any design notes, measurements, or total amount? (e.g., "boat neck, sleeve 10 inches, total 1,500")',
      };
    }
    return null;
  };

  const mergeAndAdvance = (
    parsed: VoiceParseResult,
    baseDraft: DraftOrder,
    currentSkipped: string[]
  ) => {
    if (parsed.intent === 'query_due_tomorrow') {
      onQueryDueTomorrow();
      return;
    }

    const merged: DraftOrder = {
      ...baseDraft,
      customerName: parsed.extracted.customerName ?? baseDraft.customerName,
      garmentType: parsed.extracted.garmentType ?? baseDraft.garmentType,
      phone: parsed.extracted.phone ?? baseDraft.phone,
      fittingDate: parsed.extracted.fittingDate ?? baseDraft.fittingDate,
      status: parsed.extracted.status ?? baseDraft.status,
      designNotes: parsed.extracted.designNotes ?? baseDraft.designNotes,
      measurements: parsed.extracted.measurements ?? baseDraft.measurements,
      deliveryDate: parsed.extracted.deliveryDate ?? baseDraft.deliveryDate,
      totalAmount:
        parsed.extracted.totalAmount !== undefined
          ? parsed.extracted.totalAmount
          : baseDraft.totalAmount,
      advancePaid:
        parsed.extracted.advancePaid !== undefined
          ? parsed.extracted.advancePaid
          : baseDraft.advancePaid,
    };
    merged.balance = computeBalance(merged.totalAmount, merged.advancePaid);

    setDraft(merged);

    if (parsed.recoveryType !== 'none') {
      setRecovery(parsed);
      setMicState('needs_confirmation');
      return;
    }

    setRecovery(null);
    const nextPrompt = getNextMissingPrompt(merged, currentSkipped);
    if (!nextPrompt) {
      setMicState('needs_confirmation');
      onDraftReady(merged);
    } else {
      // Stay in listening mode if the microphone session is still alive so the
      // tailor can answer the next prompt hands-free.
      setMicState(sessionActiveRef.current ? 'listening' : 'idle');
    }
  };

  const handleUtterance = async (text: string, fromVoice = false) => {
    if (understandingActiveRef.current) return;
    understandingActiveRef.current = true;
    const controller = new AbortController();
    understandingRef.current = controller;
    setSpeechError(null);
    setVoiceStatus('Understanding the order…');
    setMicState('processing');
    // Voice sessions stream the full heard text into the transcript box already;
    // typed input and demo chips show exactly what was submitted.
    if (!fromVoice) setTranscript(text);

    // Auto-detect the spoken language and switch the whole screen to it, so the
    // text always matches what the user is speaking. Hinglish (romanized Hindi)
    // maps to the Hindi UI; Marathi gets the Marathi UI.
    const detectedLang = detectLanguage(text);
    const targetUi = uiLanguageFor(detectedLang);
    if (targetUi !== language && onAutoSwitchLanguage) {
      onAutoSwitchLanguage(targetUi);
      setLangSwitchBanner(
        targetUi === 'mr'
          ? 'मराठी भाषण ओळखले — मराठी मोडमध्ये बदलत आहोत'
          : detectedLang === 'hinglish'
            ? 'हिंग्लिश ओळखली — हिंदी मोडमध्ये बदलत आहोत'
            : targetUi === 'hi'
              ? 'हिंदी भाषण पहचाना गया — हिंदी मोड में बदल रहे हैं'
              : 'English speech detected — switching to English mode'
      );
      window.setTimeout(() => setLangSwitchBanner(null), 3500);
    }

    const isSlotFill = Boolean(draft.customerName || draft.garmentType);
    let parsed: VoiceParseResult;
    try {
      const understood = await understandOrder(text, { mode: 'capture', draft, requestedSlot: getNextMissingPrompt(draft, skippedFields)?.field, signal: controller.signal });
      if (controller.signal.aborted || !mountedRef.current) return;
      parsed = toCaptureResult(understood, text, existingOrders, isSlotFill);
      setVoiceStatus(`Understood: ${ { en: 'English', hi: 'हिंदी', hinglish: 'Hinglish', mr: 'मराठी' }[understood.language] }`);
    } catch (error) {
      if (controller.signal.aborted || !mountedRef.current) return;
      parsed = parseVoiceUtterance(text, { existingOrders, isSlotFill });
      const reason = error instanceof Error && error.message ? error.message : 'Hosted understanding unavailable.';
      setSpeechError(`${reason} Used basic parsing; check all details or retry.`);
    } finally { understandingActiveRef.current = false; }
    mergeAndAdvance(parsed, draft, skippedFields);

  };

  // Keep the utterance handler fresh so a running mic session never parses
  // against a stale draft / skipped-fields snapshot.
  useEffect(() => {
    utteranceRef.current = handleUtterance;
  });

  const toggleMic = () => {
    if (sessionActiveRef.current) {
      sessionActiveRef.current = false;
      setMicState('processing');
      if (stopListeningRef.current) stopListeningRef.current();
      return;
    }
    if (micState === 'processing') return;

    setSpeechError(null);
    sessionActiveRef.current = true;
    setMicState('listening');
    stopListeningRef.current = startListening({
      lang: voiceSettings.voiceLanguage,
      engine: voiceSettings.engine,
      continuous: false,
      onStatus: setVoiceStatus,
      onProcessing: () => { sessionActiveRef.current = false; setVoiceStatus('Transcribing your recording…'); setMicState('processing'); },
      onInterim: (_latestChunk, fullSoFar) => setTranscript(fullSoFar),
      onFinal: (finalText) => { if (mountedRef.current) utteranceRef.current(finalText, true); },
      onError: (reason) => {
        sessionActiveRef.current = false;
        stopListeningRef.current = null;
        setVoiceStatus('');
        setSpeechError(reason);
        setMicState('idle');
      },
      onEnd: () => {
        sessionActiveRef.current = false;
        stopListeningRef.current = null;
        setMicState((prev) => (!understandingActiveRef.current && (prev === 'listening' || prev === 'processing') ? 'idle' : prev));
      },
    });
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim()) return;
    const text = typedInput.trim();
    setTypedInput('');
    handleUtterance(text);
  };

  const handleSkipPrompt = (field: string) => {
    const nextSkipped = [...skippedFields, field];
    setSkippedFields(nextSkipped);

    const updated: DraftOrder = {
      ...draft,
      status: 'Needs details',
      missingFields: [...new Set([...draft.missingFields, field])],
    };
    setDraft(updated);

    const nextPrompt = getNextMissingPrompt(updated, nextSkipped);
    if (!nextPrompt) {
      onDraftReady(updated);
    }
  };

  const resolveRecovery = (updates: Partial<DraftOrder>) => {
    const updated: DraftOrder = {
      ...draft,
      ...updates,
    };
    updated.balance = computeBalance(updated.totalAmount, updated.advancePaid);
    setDraft(updated);

    // If duplicate matches were also attached after an ambiguous date, surface them next
    if (recovery?.recoveryType === 'ambiguous_date' && recovery.duplicateMatches?.length) {
      const dup = recovery.duplicateMatches;
      setRecovery({
        ...recovery,
        recoveryType: 'duplicate_name',
        recoveryMessage: `Which ${updated.customerName}: a new ${updated.garmentType.toLowerCase() || 'order'} or the existing ${dup[0].garmentType.toLowerCase()} order?`,
      });
      return;
    }

    setRecovery(null);
    const nextPrompt = getNextMissingPrompt(updated, skippedFields);
    if (!nextPrompt) {
      onDraftReady(updated);
    } else {
      setMicState(sessionActiveRef.current ? 'listening' : 'idle');
    }
  };

  const isRecording = sessionActiveRef.current;
  const nextPrompt = !recovery ? getNextMissingPrompt(draft, skippedFields) : null;

  return (
    <div className="main-content sheet-container screen-enter">
      <div className="sheet-top">
        <button type="button" className="icon-text-btn" onClick={onCancel}>
          <ArrowLeft size={16} />
          <span>{isMarathi ? 'रद्द करा' : isHindi ? 'रद्द करें' : 'Cancel'}</span>
        </button>
        <span className={`mic-state-pill ${micState}`}>
          {micState.replace('_', ' ')}
        </span>
      </div>

      {/* Language auto-switch banner */}
      {langSwitchBanner && (
        <div
          role="status"
          style={{
            background: 'var(--accent-bg, #e8f4fd)',
            border: '1px solid var(--accent-border, #90caf9)',
            borderRadius: '8px',
            padding: '8px 12px',
            fontSize: '0.80rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            textAlign: 'center',
          }}
        >
          🌐 {langSwitchBanner}
        </div>
      )}

      <VoiceSettings {...voiceSettings} disabled={isRecording || micState === 'processing'} />
      {voiceAvailability !== 'ready' && (
        <div className="voice-availability" role="status" data-state={voiceAvailability}>
          {voiceAvailability === 'checking' && 'Checking hosted voice…'}
          {voiceAvailability === 'no-key' &&
            'GROQ_API_KEY not set — hosted Whisper is off. Add it to .env (see .env.example) and restart, or switch Recognition to Browser mode and use the demo chips below.'}
          {voiceAvailability === 'no-api' &&
            'Voice API not reachable at /api — start the app with `npm start` or `docker compose up --build`, or switch Recognition to Browser mode.'}
          {voiceAvailability === 'browser' &&
            'Browser recognition selected — no API key needed. Works best in Chrome / Edge / Android Chrome.'}
        </div>
      )}
      {/* Listening Box */}
      <div className="listening-box">
        <button
          type="button"
          className={`mic-circle-btn ${isRecording ? 'active' : ''}`}
          onClick={toggleMic}
          disabled={micState === 'processing'}
          aria-label={isRecording ? 'Stop listening' : 'Start listening'}
        >
          {isRecording ? <MicOff size={28} /> : <Mic size={28} />}
        </button>

        <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>
          {micState === 'processing' ? 'Finishing speech recognition…' : isRecording
            ? 'Listening... speak naturally'
            : nextPrompt
              ? nextPrompt.question
              : 'Tap microphone or use a demo phrase below'}
        </div>

        {isRecording && (
          <div className="voice-wave" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        )}

        <div className="transcript-box" aria-live="polite">
          {transcript ? (
            <span>“{transcript}”</span>
          ) : (
            <span className="transcript-placeholder">
              Live transcript will appear here...
            </span>
          )}
        </div>

        {voiceStatus && <div role="status" className="voice-status">{voiceStatus}</div>}
        {!speechSupported && (
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Browser speech recognition unavailable here — type below or tap a Demo Chip.
          </div>
        )}
        {speechError && (
          <div style={{ fontSize: '0.78rem', color: 'var(--danger-text)' }}>{speechError}</div>
        )}
      </div>

      {/* Safe Recovery Card */}
      {recovery && (
        <div className="recovery-card" role="alert">
          <p className="recovery-title">
            <AlertTriangle size={16} />
            <span>{recovery.recoveryMessage}</span>
          </p>

          {recovery.recoveryType === 'ambiguous_date' && recovery.ambiguousDateISO && (
            <div className="recovery-actions">
              <button
                type="button"
                className="choice-btn primary"
                onClick={() => resolveRecovery({ deliveryDate: recovery.ambiguousDateISO })}
              >
                Yes, {recovery.ambiguousDateLabel}
              </button>
              <button
                type="button"
                className="choice-btn"
                onClick={() => {
                  setRecovery(null);
                  onDraftReady(draft);
                }}
              >
                Pick date manually
              </button>
            </div>
          )}

          {recovery.recoveryType === 'low_confidence_name' && recovery.nameCandidates && (
            <div className="recovery-actions">
              {recovery.nameCandidates.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  className="choice-btn primary"
                  onClick={() => resolveRecovery({ customerName: candidate })}
                >
                  {candidate}
                </button>
              ))}
              <button
                type="button"
                className="choice-btn"
                onClick={() => setRecovery(null)}
              >
                Type name instead
              </button>
            </div>
          )}

          {recovery.recoveryType === 'duplicate_name' && recovery.duplicateMatches && (
            <div className="recovery-actions">
              <button
                type="button"
                className="choice-btn primary"
                onClick={() => resolveRecovery({})}
              >
                New {draft.garmentType || 'order'} for {draft.customerName}
              </button>
              {recovery.duplicateMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  className="choice-btn"
                  onClick={() => onOpenExistingOrder(match)}
                >
                  Open existing: {match.garmentType}
                </button>
              ))}
            </div>
          )}

          {recovery.recoveryType === 'noise' && (
            <div className="recovery-actions">
              <button
                type="button"
                className="choice-btn primary"
                onClick={() => {
                  setRecovery(null);
                  // The mic may still be live after a noise recovery — only
                  // start a fresh session when it is not already listening.
                  if (!sessionActiveRef.current) toggleMic();
                }}
              >
                Repeat by voice
              </button>
              <button
                type="button"
                className="choice-btn"
                onClick={() => setRecovery(null)}
              >
                Type below
              </button>
            </div>
          )}
        </div>
      )}

      {/* Partial Capture Preview + Skip Option */}
      {(draft.customerName || draft.garmentType || draft.deliveryDate || draft.advancePaid > 0) && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            background: 'var(--bg-surface)',
            fontSize: '0.82rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            Captured so far:
          </div>
          <div>
            {[
              draft.customerName && `Customer: ${draft.customerName}`,
              draft.garmentType && `Garment: ${draft.garmentType}`,
              draft.designNotes && `Design: ${draft.designNotes}`,
              draft.measurements && `Measurements: ${draft.measurements}`,
              draft.deliveryDate && `Delivery: ${draft.deliveryDate}`,
              draft.totalAmount !== null && `Total: ₹${draft.totalAmount}`,
              draft.advancePaid > 0 && `Advance: ₹${draft.advancePaid}`,
            ]
              .filter(Boolean)
              .join(' • ')}
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
            {nextPrompt && !recovery && (
              <button
                type="button"
                className="icon-text-btn"
                disabled={micState === 'processing'}
                onClick={() => handleSkipPrompt(nextPrompt.field)}
              >
                <SkipForward size={14} />
                <span>Skip (Needs details)</span>
              </button>
            )}
            <button
              type="button"
              className="icon-text-btn"
              disabled={micState === 'processing'}
              onClick={() => onDraftReady(draft)}
            >
              <span>Review & Edit Now</span>
            </button>
          </div>
        </div>
      )}

      {/* Text Fallback Input */}
      <form className="text-fallback-form" onSubmit={handleTextSubmit}>
        <input
          type="text"
          className="text-input"
          value={typedInput}
          onChange={(e) => setTypedInput(e.target.value)}
          placeholder="Type fallback (e.g. boat neck, total 1500)"
          aria-label="Type order details"
        />
        <button type="submit" className="send-btn" disabled={micState === 'processing'}>
          Send
        </button>
      </form>

      {/* Demo Simulator Drawer */}
      <div className="simulator-box">
        <button
          type="button"
          className="simulator-toggle"
          onClick={() => setShowSimulator((s) => !s)}
          aria-expanded={showSimulator}
        >
          <span>Demo Utterance Simulator (for mic-free testing)</span>
          {showSimulator ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showSimulator && (
          <div className="chips-grid">
            {DEMO_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="sim-chip"
                disabled={micState === 'processing'}
                onClick={() => handleUtterance(chip.text)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
