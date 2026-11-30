import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Mic, MicOff } from 'lucide-react';
import { DraftOrder, OrderStatus, UiLanguage } from '../types/order';
import { computeBalance, parseReviewVoiceCommand } from '../utils/voiceParser';
import { VoiceSettings, useVoiceSettings } from './VoiceSettings';
import type { ListeningSession } from '../utils/speechService';
import { understandOrder, toReviewCommand } from '../utils/orderUnderstanding';
import { startListening } from '../utils/speechService';

interface OrderReviewCardProps {
  draft: DraftOrder;
  isNew: boolean;
  language: UiLanguage;
  onSave: (finalOrder: DraftOrder) => void;
  onCancel: () => void;
}

export function OrderReviewCard({
  draft,
  isNew,
  language,
  onSave,
  onCancel,
}: OrderReviewCardProps) {
  const isHindi = language === 'hi';
  const isMarathi = language === 'mr';
  const voiceSettings = useVoiceSettings();
  const [voiceStatus, setVoiceStatus] = useState('');
  const understandingRef = useRef<AbortController | null>(null);
  const understandingActiveRef = useRef(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const commandRef = useRef<(text: string) => void>(() => {});
  const [customerName, setCustomerName] = useState(draft.customerName);
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [garmentType, setGarmentType] = useState(draft.garmentType);
  const [designNotes, setDesignNotes] = useState(draft.designNotes);
  const [measurements, setMeasurements] = useState(draft.measurements);
  const [deliveryDate, setDeliveryDate] = useState(draft.deliveryDate);
  const [fittingDate, setFittingDate] = useState(draft.fittingDate ?? '');
  const [totalStr, setTotalStr] = useState(
    draft.totalAmount !== null ? String(draft.totalAmount) : ''
  );
  const [advanceStr, setAdvanceStr] = useState(String(draft.advancePaid ?? 0));
  const [status, setStatus] = useState<OrderStatus>(draft.status);

  // Hands-free voice review state
  const [isListening, setIsListening] = useState(false);
  const [voiceCommandInput, setVoiceCommandInput] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const stopListeningRef = useRef<ListeningSession | null>(null);

  useEffect(() => {
    return () => {
      stopListeningRef.current?.cancel();
      understandingRef.current?.abort();
    };
  }, []);

  const parsedTotal = totalStr.trim() === '' ? null : Number(totalStr);
  const parsedAdvance = advanceStr.trim() === '' ? 0 : Number(advanceStr);
  const balance = computeBalance(parsedTotal, parsedAdvance);

  const missingFields: string[] = [];
  if (!customerName.trim()) missingFields.push('customerName');
  if (!garmentType.trim()) missingFields.push('garmentType');
  if (!deliveryDate) missingFields.push('deliveryDate');
  if (parsedTotal === null) missingFields.push('totalAmount');

  const buildFinalOrder = (overrides?: Partial<DraftOrder>): DraftOrder => {
    const nextCustomer = overrides?.customerName ?? customerName;
    const nextGarment = overrides?.garmentType ?? garmentType;
    const nextDesign = overrides?.designNotes ?? designNotes;
    const nextMeas = overrides?.measurements ?? measurements;
    const nextDelivery = overrides?.deliveryDate ?? deliveryDate;
    const nextTotal =
      overrides?.totalAmount !== undefined ? overrides.totalAmount : parsedTotal;
    const nextAdvance =
      overrides?.advancePaid !== undefined
        ? overrides.advancePaid
        : Number.isFinite(parsedAdvance)
          ? parsedAdvance
          : 0;
    const nextStatusBase = overrides?.status ?? status;

    const currentMissing: string[] = [];
    if (!nextCustomer.trim()) currentMissing.push('customerName');
    if (!nextGarment.trim()) currentMissing.push('garmentType');
    if (!nextDelivery) currentMissing.push('deliveryDate');
    if (nextTotal === null) currentMissing.push('totalAmount');

    const finalStatus: OrderStatus =
      currentMissing.length > 0 && nextStatusBase === 'Confirmed'
        ? 'Needs details'
        : nextStatusBase;

    return {
      id: draft.id,
      customerName: nextCustomer.trim() || 'Unnamed customer',
      phone: phone.trim() || undefined,
      garmentType: nextGarment.trim() || 'Custom garment',
      designNotes: nextDesign.trim(),
      measurements: nextMeas.trim(),
      deliveryDate: nextDelivery,
      fittingDate: fittingDate || undefined,
      totalAmount: nextTotal,
      advancePaid: nextAdvance,
      balance: computeBalance(nextTotal, nextAdvance),
      status: finalStatus,
      missingFields: currentMissing,
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(buildFinalOrder());
  };

  const handleReviewVoiceCommand = async (transcript: string) => {
    if (understandingActiveRef.current) return;
    understandingActiveRef.current = true;
    setIsProcessing(true);
    const controller = new AbortController(); understandingRef.current = controller;
    let cmd;
    try {
      const understood = await understandOrder(transcript, { mode: 'review', draft: buildFinalOrder(), signal: controller.signal });
      if (controller.signal.aborted) return;
      cmd = toReviewCommand(understood, transcript);
      setVoiceStatus(`Understood: ${{ en: 'English', hi: 'हिंदी', hinglish: 'Hinglish', mr: 'मराठी' }[understood.language]}`);
    } catch {
      if (controller.signal.aborted) return;
      cmd = parseReviewVoiceCommand(transcript);
      // API failures must not convert an uncertain transcript into an automatic save.
      if (cmd.action === 'confirm_save') cmd = { ...cmd, action: 'unknown' as const, summary: 'Please tap Confirm & Save Order.' };
      setVoiceStatus('Hosted understanding unavailable. Used basic parsing; review all changes.');
    } finally { understandingActiveRef.current = false; if (!controller.signal.aborted) setIsProcessing(false); }
    if (cmd.action === 'confirm_save') {
      setVoiceFeedback(
        isMarathi
          ? 'ऑर्डर सेव्ह केला जात आहे...'
          : isHindi
            ? 'ऑर्डर सेव किया जा रहा है...'
            : cmd.summary
      );
      onSave(buildFinalOrder());
      return;
    }

    if (cmd.action === 'update_fields') {
      const u = cmd.updates;
      if (u.phone !== undefined) setPhone(u.phone);
      if (u.fittingDate !== undefined) setFittingDate(u.fittingDate);
      if (u.customerName !== undefined) setCustomerName(u.customerName);
      if (u.garmentType !== undefined) setGarmentType(u.garmentType);
      if (u.designNotes !== undefined) setDesignNotes(u.designNotes);
      if (u.measurements !== undefined) setMeasurements(u.measurements);
      if (u.deliveryDate !== undefined) setDeliveryDate(u.deliveryDate);
      if (u.totalAmount !== undefined && u.totalAmount !== null) {
        setTotalStr(String(u.totalAmount));
      }
      if (u.advancePaid !== undefined) setAdvanceStr(String(u.advancePaid));
      if (u.status !== undefined) setStatus(u.status);

      setVoiceFeedback(
        `${cmd.summary} ${
          isMarathi
            ? '"सेव्ह करा" म्हणून सांगा.'
            : isHindi
              ? 'सेव करने के लिए "सेव करो" बोलें।'
              : 'Say "save order" to confirm.'
        }`
      );
      return;
    }

    setVoiceFeedback(cmd.summary);
  };

  useEffect(() => { commandRef.current = handleReviewVoiceCommand; });

  const toggleReviewMic = () => {
    if (isProcessing) return;
    if (isListening) {
      setIsProcessing(true);
      if (stopListeningRef.current) stopListeningRef.current();
      setIsListening(false);
      return;
    }

    setIsListening(true);
    setVoiceFeedback(
      isMarathi
        ? 'ऐकत आहोत... बदल बोला किंवा "सेव्ह करा" म्हणा'
        : isHindi
          ? 'सुन रहे हैं... बदलाव बोलें या "सेव करो" कहें'
          : 'Listening... say a change or "save order"'
    );

    stopListeningRef.current = startListening({
      lang: voiceSettings.voiceLanguage,
      engine: voiceSettings.engine,
      continuous: false,
      onStatus: setVoiceStatus,
      onProcessing: () => { setIsListening(false); setIsProcessing(true); setVoiceFeedback('Transcribing…'); },
      onInterim: (interim) => setVoiceFeedback(`“${interim}”`),
      onFinal: (finalText) => {
        commandRef.current(finalText);
      },
      onError: (reason) => {
        setIsListening(false);
        setVoiceStatus('');
        setVoiceFeedback(reason);
      },
      onEnd: () => { setIsListening(false); if (!understandingActiveRef.current) setIsProcessing(false); stopListeningRef.current = null; },
    });
  };

  return (
    <div className="main-content screen-enter">
      <div className="sheet-top">
        <button type="button" className="icon-text-btn" onClick={onCancel}>
          <ArrowLeft size={16} />
          <span>{isMarathi ? 'परत' : isHindi ? 'वापस' : 'Back'}</span>
        </button>
        <span className="mic-state-pill needs_confirmation">
          {isNew
            ? isMarathi
              ? 'पुष्टी करा'
              : isHindi
                ? 'पुष्टि करें'
                : 'Needs confirmation'
            : isMarathi
              ? 'बदला'
              : isHindi
                ? 'बदलें'
                : 'Edit order'}
        </span>
      </div>

      <h2 className="section-title">
        {isNew
          ? isMarathi
            ? 'ऑर्डर तपासा आणि बोलून पुष्टी करा'
            : isHindi
              ? 'ऑर्डर जांचें और बोलकर पुष्टि करें'
              : 'Review & confirm by voice'
          : `${customerName} — ${garmentType}`}
      </h2>

      {/* Hands-Free Voice Review & Edit Bar */}
      <section className="hero-card" style={{ padding: '14px', gap: '10px' }} aria-label="Voice review">
        {voiceStatus && <div role="status" className="voice-status">{voiceStatus}</div>}
        <VoiceSettings {...voiceSettings} disabled={isListening || isProcessing} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            className={`mic-circle-btn ${isListening ? 'active' : ''}`}
            style={{ width: '50px', height: '50px', flexShrink: 0 }}
            onClick={toggleReviewMic}
            disabled={isProcessing}
            aria-label={isListening ? 'Stop voice review' : 'Speak change or confirm'}
          >
            {isListening ? <MicOff size={22} /> : <Mic size={22} />}
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {isMarathi
                ? 'बोलून बदला किंवा सेव्ह करा'
                : isHindi
                  ? 'बोलकर बदलें या सेव करें'
                  : 'Hands-free edit or confirm'}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {isMarathi
                ? 'बोला: "total 1800 karo", "design V-neck", किंवा "सेव्ह करा"'
                : isHindi
                  ? 'बोलें: "total 1800 karo", "design V-neck", या "सेव करो"'
                  : 'Say: "change total to 1800", "V-neck", or "save order"'}
            </div>
          </div>
          {isListening && (
            <div className="voice-wave" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>

        {voiceFeedback && (
          <div
            role="status"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '8px 10px',
              fontSize: '0.82rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            {voiceFeedback}
          </div>
        )}

        <form
          className="text-fallback-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!voiceCommandInput.trim()) return;
            const txt = voiceCommandInput.trim();
            setVoiceCommandInput('');
            handleReviewVoiceCommand(txt);
          }}
        >
          <input
            type="text"
            className="text-input"
            style={{ minHeight: '38px', fontSize: '0.84rem' }}
            value={voiceCommandInput}
            onChange={(e) => setVoiceCommandInput(e.target.value)}
            placeholder={
              isMarathi
                ? 'किंवा लिहा: total 1800 / सेव्ह करा'
                : isHindi
                  ? 'या लिखें: total 1800 / सेव करो'
                  : 'Or say/type: change total to 1800 / save order'
            }
            aria-label="Natural language review command"
          />
          <button type="submit" disabled={isProcessing} className="send-btn" style={{ minHeight: '38px' }}>
            {isMarathi ? 'लागू करा' : isHindi ? 'लागू करें' : 'Apply'}
          </button>
        </form>

        <div className="chips-grid" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="sim-chip"
            onClick={() => handleReviewVoiceCommand('change total to 1800')}
          >
            "change total to 1800"
          </button>
          <button
            type="button"
            className="sim-chip"
            onClick={() => handleReviewVoiceCommand('design V-neck')}
          >
            "design V-neck"
          </button>
          <button
            type="button"
            className="sim-chip"
            onClick={() => handleReviewVoiceCommand(isMarathi ? 'सेव्ह करा' : isHindi ? 'सेव करो' : 'save order')}
          >
            {isMarathi ? '"सेव्ह करा"' : isHindi ? '"सेव करो"' : '"save order"'}
          </button>
        </div>
      </section>

      {missingFields.length > 0 && (
        <div className="recovery-card" role="alert">
          <p className="recovery-title">
            {isMarathi
              ? `अपुरी माहिती (${missingFields.join(', ')}) — "तपशील अपुरे" म्हणून सेव होईल.`
              : isHindi
                ? `अधूरी जानकारी (${missingFields.join(', ')}) — "Needs details" के रूप में सेव होगा।`
                : `Missing: ${missingFields.join(', ')} — will save as "Needs details" unless filled.`}
          </p>
        </div>
      )}

      <form className="review-form" onSubmit={handleSubmit}>
        <fieldset className="review-fields" disabled={isProcessing || isListening}>
        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="customerName">{isMarathi ? 'ग्राहक *' : isHindi ? 'ग्राहक *' : 'Customer *'}</label>
            <input
              id="customerName"
              className="text-input"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Meena"
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="garmentType">{isMarathi ? 'कपडा *' : isHindi ? 'कपड़ा *' : 'Garment *'}</label>
            <input
              id="garmentType"
              className="text-input"
              value={garmentType}
              onChange={(e) => setGarmentType(e.target.value)}
              placeholder="e.g. Blouse"
              required
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="designNotes">{isMarathi ? 'डिझाइन / शैली' : isHindi ? 'डिज़ाइन / स्टाइल' : 'Design / Style Notes'}</label>
          <input
            id="designNotes"
            className="text-input"
            value={designNotes}
            onChange={(e) => setDesignNotes(e.target.value)}
            placeholder="e.g. Boat neck"
          />
        </div>

        <div className="form-field">
          <label htmlFor="measurements">{isMarathi ? 'नाप (पर्यायी)' : isHindi ? 'नाप (वैकल्पिक)' : 'Measurements (optional)'}</label>
          <input
            id="measurements"
            className="text-input"
            value={measurements}
            onChange={(e) => setMeasurements(e.target.value)}
            placeholder="e.g. Sleeve 10 inches"
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="deliveryDate">{isMarathi ? 'डिलिव्हरी तारीख' : isHindi ? 'डिलीवरी तारीख' : 'Delivery Date'}</label>
            <input
              id="deliveryDate"
              type="date"
              className="text-input"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="fittingDate">{isMarathi ? 'फिटिंग तारीख (पर्यायी)' : isHindi ? 'फिटिंग तारीख' : 'Fitting Date (optional)'}</label>
            <input
              id="fittingDate"
              type="date"
              className="text-input"
              value={fittingDate}
              onChange={(e) => setFittingDate(e.target.value)}
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="totalAmount">{isMarathi ? 'एकूण रक्कम (₹)' : isHindi ? 'कुल राशि (₹)' : 'Total Amount (₹)'}</label>
            <input
              id="totalAmount"
              type="number"
              min="0"
              className="text-input"
              value={totalStr}
              onChange={(e) => setTotalStr(e.target.value)}
              placeholder="e.g. 1500"
            />
          </div>
          <div className="form-field">
            <label htmlFor="advancePaid">{isMarathi ? 'आधी भरलेले (₹)' : isHindi ? 'एडवांस (₹)' : 'Advance Paid (₹)'}</label>
            <input
              id="advancePaid"
              type="number"
              min="0"
              className="text-input"
              value={advanceStr}
              onChange={(e) => setAdvanceStr(e.target.value)}
              placeholder="e.g. 500"
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="phone">{isMarathi ? 'फोन (पर्यायी)' : isHindi ? 'फ़ोन (वैकल्पिक)' : 'Phone (optional)'}</label>
            <input
              id="phone"
              type="tel"
              className="text-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98XXXXXXXX"
            />
          </div>
          <div className="form-field">
            <label htmlFor="status">{isMarathi ? 'स्थिती' : isHindi ? 'स्थिति' : 'Status'}</label>
            <select
              id="status"
              className="text-input"
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
            >
              <option value="Confirmed">Confirmed</option>
              <option value="Needs details">Needs details</option>
              <option value="In progress">In progress</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
        </div>

        <div className="balance-summary">
          <span>{isMarathi ? 'शिल्लक रक्कम' : isHindi ? 'बकाया राशि (Balance)' : 'Balance remaining'}</span>
          <span>
            {balance === null
              ? isMarathi
                ? 'एकूण रक्कम नोंदवलेली नाही'
                : isHindi
                  ? 'कुल राशि दर्ज नहीं'
                  : 'Total not set'
              : `₹${balance.toLocaleString('en-IN')}`}
          </span>
        </div>

        <button type="submit" disabled={isProcessing || isListening} className="primary-save-btn">
          <CheckCircle2 size={20} />
          <span>{isMarathi ? 'ऑर्डर सेव्ह करा' : isHindi ? 'ऑर्डर सेव करें' : 'Confirm & Save Order'}</span>
        </button>
        </fieldset>
      </form>
    </div>
  );
}
