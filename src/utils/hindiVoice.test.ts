import { describe, expect, it } from 'vitest';
import { resolveDateFromText } from './dateResolver';
import { detectLanguage } from './languageDetect';
import { parseReviewVoiceCommand, parseVoiceUtterance } from './voiceParser';

const FIXED_NOW = new Date(2026, 11, 1); // Tuesday, 1 December 2026

describe('language detection (English / Hindi / Hinglish)', () => {
  it('detects plain English', () => {
    expect(detectLanguage('boat neck, sleeve 10 inches, total 1,500')).toBe('en');
    expect(detectLanguage('New blouse order for Meena, delivery Friday')).toBe('en');
  });

  it('detects Devanagari Hindi', () => {
    expect(detectLanguage('मीना का ब्लाउज शुक्रवार तक चाहिए, 500 एडवांस')).toBe('hi');
  });

  it('detects romanized Hinglish without confusing it for English', () => {
    expect(detectLanguage('Meena ka blouse Friday tak chahiye, paanch sau advance')).toBe(
      'hinglish'
    );
    expect(detectLanguage('kurti ka naap lo, kal tak dena')).toBe('hinglish');
  });
});

describe('Hindi dates', () => {
  it('resolves "5 दिसंबर" as an explicit calendar date', () => {
    const res = resolveDateFromText('5 दिसंबर को देना है', FIXED_NOW);
    expect(res?.isoDate).toBe('2026-12-05');
    expect(res?.isAmbiguousRelative).toBe(false);
  });

  it('resolves "5 disambar" (romanized) as an explicit calendar date', () => {
    const res = resolveDateFromText('delivery 5 disambar', FIXED_NOW);
    expect(res?.isoDate).toBe('2026-12-05');
    expect(res?.isAmbiguousRelative).toBe(false);
  });

  it('resolves "परसों" as the day after tomorrow without confirmation', () => {
    const res = resolveDateFromText('परसों देना है', FIXED_NOW);
    expect(res?.isoDate).toBe('2026-12-03');
    expect(res?.isAmbiguousRelative).toBe(false);
  });
});

describe('generic tailor terms in Hindi', () => {
  it('understands Hindi garment names', () => {
    expect(
      parseVoiceUtterance('मीना का दुपट्टा चाहिए', { now: FIXED_NOW }).extracted.garmentType
    ).toBe('Dupatta');
    expect(
      parseVoiceUtterance('चूड़ीदार सलवार सिलना है', { now: FIXED_NOW }).extracted.garmentType
    ).toBe('Salwar Suit');
    expect(
      parseVoiceUtterance('पैजामा सिलना है', { now: FIXED_NOW }).extracted.garmentType
    ).toBe('Payjama');
  });

  it('reads measurements even when "का नाप" sits between part and number', () => {
    const result = parseVoiceUtterance('आस्तीन का नाप 10 इंच, कमर का नाप 30', {
      isSlotFill: true,
      now: FIXED_NOW,
    });
    expect(result.extracted.measurements).toBe('Sleeve 10 inches, Waist 30 inches');
  });

  it('reads the same measurement phrasing in Hinglish', () => {
    const result = parseVoiceUtterance('aasteen ka naap 10 inch', {
      isSlotFill: true,
      now: FIXED_NOW,
    });
    expect(result.extracted.measurements).toBe('Sleeve 10 inches');
  });

  it('recognises Hindi design notes', () => {
    const result = parseVoiceUtterance('कढ़ाई वाला ब्लाउज, ज़िप लगाना है', {
      isSlotFill: true,
      now: FIXED_NOW,
    });
    expect(result.extracted.designNotes).toContain('Embroidery');
    expect(result.extracted.designNotes).toContain('Zip closure');
    expect(result.extracted.garmentType).toBe('Blouse');
  });
});

describe('Hindi money phrases', () => {
  it('reads ढाई सौ as an advance of 250', () => {
    const result = parseVoiceUtterance('मीना का ब्लाउज, ढाई सौ एडवांस लिया', {
      now: FIXED_NOW,
    });
    expect(result.extracted.advancePaid).toBe(250);
  });

  it('reads दो हज़ार as a total of 2000', () => {
    const result = parseVoiceUtterance('कुल दो हज़ार', { isSlotFill: true, now: FIXED_NOW });
    expect(result.extracted.totalAmount).toBe(2000);
  });

  it('updates the total from Hindi on the review screen', () => {
    expect(parseReviewVoiceCommand('total डेढ़ हज़ार करो', FIXED_NOW).updates.totalAmount).toBe(
      1500
    );
  });
});
