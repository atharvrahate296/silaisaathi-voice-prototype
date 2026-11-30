import { describe, expect, it } from 'vitest';
import { detectLanguage, uiLanguageFor } from './languageDetect';

describe('uiLanguageFor — screen text follows the spoken language', () => {
  it('keeps English speech on the English UI', () => {
    expect(uiLanguageFor('en')).toBe('en');
  });

  it('maps Hindi speech to the Hindi UI', () => {
    expect(uiLanguageFor('hi')).toBe('hi');
  });

  it('maps Hinglish (romanized Hindi) to the Hindi UI', () => {
    expect(uiLanguageFor('hinglish')).toBe('hi');
  });

  it('maps Marathi speech to the Marathi UI', () => {
    expect(uiLanguageFor('mr')).toBe('mr');
  });

  it('agrees with detectLanguage for sample utterances', () => {
    expect(uiLanguageFor(detectLanguage('New blouse order for Meena'))).toBe('en');
    expect(uiLanguageFor(detectLanguage('मीना का ब्लाउज शुक्रवार तक चाहिए'))).toBe('hi');
    expect(uiLanguageFor(detectLanguage('Meena ka blouse chahiye'))).toBe('hi');
    expect(uiLanguageFor(detectLanguage('मीनाचा ब्लाउज शुक्रवारपर्यंत पाहिजे'))).toBe('mr');
  });
});
