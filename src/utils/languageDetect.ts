import type { UiLanguage } from '../types/order';

export type DetectedLanguage = 'hi' | 'en' | 'hinglish' | 'mr';

const DEVANAGARI_CHAR = /[\u0900-\u097F]/;
const LATIN_CHAR = /[A-Za-z]/;

/**
 * Strong Hindi markers (romanized). Weight 2 each.
 * Kept to words that essentially never appear as standalone English words.
 */
const STRONG_MARKERS = new Set([
  'chahiye',
  'chaahiye',
  'chahie',
  'chahie',
  'kaun',
  'kya',
  'kab',
  'kitna',
  'kitni',
  'kaise',
  'kaisa',
  'nahi',
  'nahin',
  'karo',
  'karunga',
  'raha',
  'rahi',
  'rahe',
  'mujhe',
  'mera',
  'meri',
  'bataiye',
  'batao',
  'bolo',
  'kijiye',
  'dijiye',
  'lijiye',
  'naap',
  'naapna',
  'silai',
  'hoga',
  'hogi',
  'hua',
  'hui',
  'hai',
  'hain',
  'hoti',
  'hota',
  'keemat',
  'kimat',
  'dam',
  'daam',
  'rupaye',
  'rupees',
  'paisa',
  'paise',
  'wala',
  'wali',
  'chahiye',
]);

/** Milder Hindi-in-Latin markers. Weight 1 each. */
const WEAK_MARKERS = new Set([
  'ka',
  'ki',
  'ke',
  'tak',
  'mein',
  'ji',
  'haan',
  'bhai',
  'kal',
  'aaj',
  'parso',
  'abhi',
  'bhi',
  'toh',
  'aur',
  'yaar',
  'accha',
  'achha',
  'theek',
  'thik',
  'karo',
  'karna',
  'dena',
  'lena',
  'diya',
  'liya',
  'wahan',
  'yahan',
]);

/**
 * Detects whether a transcript is Hindi (Devanagari), English, or Hinglish
 * (romanized Hindi / mixed script). Used to pick the speech-recognition
 * language and to bias parsing decisions.
 */
export function detectLanguage(text: string): DetectedLanguage {
  if (/(पाहिजे|आगाऊ|एकूण|उद्या|साठी|करा|मंगळवार|गुरूवार|पर्यंत|रुपये)/u.test(text)) return 'mr';
  const devCount = (text.match(new RegExp(DEVANAGARI_CHAR.source, 'g')) ?? []).length;
  const latinCount = (text.match(new RegExp(LATIN_CHAR.source, 'g')) ?? []).length;

  if (devCount > 0) {
    const ratio = devCount / (devCount + latinCount || 1);
    return ratio >= 0.5 ? 'hi' : 'hinglish';
  }

  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let score = 0;
  for (const word of words) {
    if (STRONG_MARKERS.has(word)) score += 2;
    else if (WEAK_MARKERS.has(word)) score += 1;
  }
  return score >= 2 ? 'hinglish' : 'en';
}

/**
 * Maps a detected speech language to the UI language that should render the
 * screen, so the text always follows what the user is actually speaking.
 * Hinglish is romanized Hindi, so it maps to the Hindi UI.
 */
export function uiLanguageFor(detected: DetectedLanguage): UiLanguage {
  if (detected === 'en') return 'en';
  if (detected === 'mr') return 'mr';
  return 'hi';
}
