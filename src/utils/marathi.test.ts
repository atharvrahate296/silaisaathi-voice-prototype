import { describe, expect, it } from 'vitest';
import { parseVoiceUtterance, parseReviewVoiceCommand } from './voiceParser';
import { detectLanguage } from './languageDetect';

describe('Marathi voice orders', () => {
  const now = new Date(2026, 10, 30);
  it('extracts an unfamiliar customer, garment, payments and tomorrow', () => {
    const result = parseVoiceUtterance('वैशालीचा ब्लाऊज उद्या पाहिजे, एकूण १५००, आगाऊ ५००', { now });
    expect(result.extracted).toMatchObject({ customerName: 'वैशाली', garmentType: 'Blouse', deliveryDate: '2026-12-01', totalAmount: 1500, advancePaid: 500 });
    expect(result.recoveryType).toBe('ambiguous_date');
  });
  it('parses Marathi payment words and measurements', () => {
    expect(parseReviewVoiceCommand('एकूण दीड हजार, आगाऊ पाचशे, बाही १० इंच, कंबर ३०', now).updates).toMatchObject({ totalAmount: 1500, advancePaid: 500, measurements: 'Sleeve 10 inches, Waist 30 inches' });
  });
  it('understands save and due tomorrow', () => {
    expect(parseReviewVoiceCommand('ऑर्डर सेव्ह करा।').action).toBe('confirm_save');
    expect(parseVoiceUtterance('उद्या काय द्यायचे आहे?', { now }).intent).toBe('query_due_tomorrow');
  });
  it('does not identify Marathi as Hindi', () => {
    expect(detectLanguage('मीनाचा ब्लाउज पाहिजे, आगाऊ ५००')).toBe('mr');
    expect(detectLanguage('मीना का ब्लाउज चाहिए')).toBe('hi');
    expect(detectLanguage('Meena ka blouse chahiye')).toBe('hinglish');
  });
});
