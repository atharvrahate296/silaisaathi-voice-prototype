import { DraftOrder, OrderStatus, TailoringOrder, VoiceParseResult } from '../types/order';
import { resolveDateFromText } from './dateResolver';

// ─── Devanagari digit normalisation ───────────────────────────────────────────
const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};
export function normalizeDevanagariDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
    .replace(/(?:^|(?<=[\s,]))(दीड हज़?ार|अडीच हज़?ार|दोन हज़?ार|तीन हज़?ार|पाचशे|पाचशे रुपये|एक हज़?ार|पंधराशे|दोनशे|तीनशे|चारशे|सहाशे|सातशे|आठशे|नऊशे)(?=[\s,।.]|$)/gu,
      value => {
        const prefix = value.match(/^\s*/)?.[0] ?? '';
        const numbers: Record<string, number> = { 'दीड हजार': 1500, 'अडीच हजार': 2500, 'दोन हजार': 2000, 'तीन हजार': 3000, 'पाचशे': 500, 'पाचशे रुपये': 500, 'एक हजार': 1000, 'पंधराशे': 1500, 'दोनशे': 200, 'तीनशे': 300, 'चारशे': 400, 'सहाशे': 600, 'सातशे': 700, 'आठशे': 800, 'नऊशे': 900 };
        // Look up with the nukta stripped so both "हज़ार" and "हजार" resolve.
        return prefix + (numbers[value.trim().replace(/़/g, '')] ?? value.trim());
      });
}

// ─── Garments (Hindi Devanagari + Hinglish + English) ────────────────────────
const GARMENT_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /lehenga[\s-]+blouse|लहंगा[\s-]+(?:ब्लाउज|ब्लाऊज)/i,          label: 'Lehenga Blouse' },
  { pattern: /blouse|ब्लाउज|ब्लाऊज/i,                                   label: 'Blouse' },
  { pattern: /salwar[\s-]+suit|salwar[\s-]+kameez|\bsalwar\b|सलवार[\s-]?सूट|सलवार/i, label: 'Salwar Suit' },
  { pattern: /anarkali|अनारकली/i,                                 label: 'Anarkali' },
  { pattern: /sharara|शरारा/i,                                    label: 'Sharara' },
  { pattern: /palazzo|पलाज़ो/i,                                   label: 'Palazzo' },
  { pattern: /churidar|चूड़ीदार/i,                                label: 'Churidar' },
  { pattern: /dupatta|दुपट्टा/i,                                  label: 'Dupatta' },
  { pattern: /ghagra|choli|घाघरा|चोली/i,                         label: 'Ghagra Choli' },
  { pattern: /frock|फ्रॉक/i,                                     label: 'Frock' },
  { pattern: /gown|गाउन/i,                                       label: 'Gown' },
  { pattern: /jacket|जैकेट/i,                                    label: 'Jacket' },
  { pattern: /waistcoat|vest|वेस्ट/i,                            label: 'Waistcoat' },
  { pattern: /kurta|कुर्ता/i,                                    label: 'Kurta' },
  { pattern: /kurti|कुर्ती/i,                                    label: 'Kurti' },
  { pattern: /lehenga|लहंगा/i,                                   label: 'Lehenga' },
  { pattern: /saree|sari|साड़ी|साडी/i,                                 label: 'Saree' },
  { pattern: /suit|सूट/i,                                        label: 'Suit' },
  { pattern: /trouser|pant|पैंट|पँट|पतलून/i,                         label: 'Pant' },
  { pattern: /shirt|कमीज़|कमीज|शर्ट/i,                                 label: 'Shirt' },
  { pattern: /choli|चोली/i,                                      label: 'Choli' },
  { pattern: /\bpayjama\b|\bpyjama\b|\bpajama\b|पैजामा|पायजामा/i, label: 'Payjama' },
  { pattern: /\bjeans\b|जीन्स/i,                                 label: 'Jeans' },
  { pattern: /\bskirt\b|स्कर्ट/i,                                label: 'Skirt' },
  { pattern: /\bsherwani\b|शेरवानी/i,                            label: 'Sherwani' },
  { pattern: /\bblazer\b|ब्लेज़र/i,                              label: 'Blazer' },
  { pattern: /\bpetticoat\b|पेटीकोट/i,                           label: 'Petticoat' },
];

// ─── Design / style vocabulary ─────────────────────────────────────────────────
const DESIGN_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /boat[\s-]+neck|बोट[\s-]+नेक/i,                      label: 'Boat neck' },
  { pattern: /v[\s-]+neck|वी[\s-]+नेक/i,                          label: 'V-neck' },
  { pattern: /u[\s-]+neck|यू[\s-]+नेक/i,                          label: 'U-neck' },
  { pattern: /square[\s-]+neck|स्क्वायर[\s-]+नेक/i,               label: 'Square neck' },
  { pattern: /high[\s-]+neck|हाई[\s-]+नेक/i,                      label: 'High neck' },
  { pattern: /halter[\s-]+neck|हाल्टर/i,                          label: 'Halter neck' },
  { pattern: /sweetheart[\s-]+neck/i,                             label: 'Sweetheart neck' },
  { pattern: /keyhole[\s-]+neck/i,                                label: 'Keyhole neck' },
  { pattern: /round[\s-]+neck|गोल[\s-]+गला|राउंड[\s-]+नेक/i,      label: 'Round neck' },
  { pattern: /collar[\s-]neck|collar|कॉलर/i,                      label: 'Collar neck' },
  { pattern: /peter[\s-]+pan|पीटर[\s-]+पैन/i,                    label: 'Peter Pan collar' },
  { pattern: /mandarin[\s-]+collar|मंडारिन/i,                     label: 'Mandarin collar' },
  { pattern: /back[\s-]+dori|dori|पीठ[\s-]+डोरी|डोरी/i,           label: 'Back dori' },
  { pattern: /piping|पाइपिंग|पाईपिंग/i,                           label: 'Piping' },
  { pattern: /border|बॉर्डर|किनारा/i,                             label: 'Border' },
  { pattern: /frills?|झालर/i,                                    label: 'Frills' },
  { pattern: /lace|लेस/i,                                        label: 'Lace' },
  { pattern: /embroidery|कढ़ाई|कशीदा/i,                           label: 'Embroidery' },
  { pattern: /sequence|sequin|सीक्वेंस|सितारे/i,                 label: 'Sequin work' },
  { pattern: /zari|ज़री|जरी/i,                                    label: 'Zari work' },
  { pattern: /mirror[\s-]+work|शीशे[\s-]+का[\s-]+काम/i,           label: 'Mirror work' },
  { pattern: /plain|सादा/i,                                      label: 'Plain' },
  { pattern: /padded|पैडेड/i,                                    label: 'Padded' },
  { pattern: /unpadded|बिना[\s-]+पैड/i,                          label: 'Unpadded' },
  { pattern: /sleeveless|बिना[\s-]+बाँह|बिना[\s-]+आस्तीन/i,      label: 'Sleeveless' },
  { pattern: /full[\s-]+sleeves?|पूरी[\s-]+आस्तीन/i,             label: 'Full sleeves' },
  { pattern: /half[\s-]+sleeves?|आधी[\s-]+आस्तीन|छोटी[\s-]+आस्तीन/i, label: 'Half sleeves' },
  { pattern: /three[\s-]+quarter|तीन[\s-]+चौथाई/i,               label: '3/4 sleeves' },
  { pattern: /flared|bell[\s-]+sleeve|घंटी[\s-]+बाँह/i,          label: 'Flared sleeves' },
  { pattern: /puffed?[\s-]+sleeve|फुल[\s-]+आस्तीन/i,             label: 'Puff sleeves' },
  { pattern: /front[\s-]+open|आगे[\s-]+से[\s-]+खुला/i,           label: 'Front open' },
  { pattern: /back[\s-]+open|पीछे[\s-]+से[\s-]+खुला/i,           label: 'Back open' },
  { pattern: /side[\s-]+slit|साइड[\s-]+स्लिट/i,                  label: 'Side slit' },
  { pattern: /front[\s-]+slit|आगे[\s-]+स्लिट/i,                  label: 'Front slit' },
  { pattern: /zip|zipper|ज़िप/i,                                  label: 'Zip closure' },
  { pattern: /button|बटन/i,                                      label: 'Buttons' },
  { pattern: /hook|हुक/i,                                        label: 'Hook closure' },
  { pattern: /lining|अस्तर|लाइनिंग/i,                            label: 'Lining' },
  { pattern: /unlined|बिना[\s-]+अस्तर/i,                         label: 'Unlined' },
  { pattern: /contrast[\s-]+piping/i,                            label: 'Contrast piping' },
  { pattern: /self[\s-]+fabric/i,                                 label: 'Self fabric' },
  { pattern: /flare|घेरा/i,                                      label: 'Flare' },
  { pattern: /straight[\s-]+cut|सीधी[\s-]+कट/i,                  label: 'Straight cut' },
  { pattern: /a[\s-]+line|ए[\s-]+लाइन/i,                         label: 'A-line' },
  { pattern: /fit[\s-]?and[\s-]?flare/i,                         label: 'Fit & flare' },
  { pattern: /pencil[\s-]+cut/i,                                  label: 'Pencil cut' },
];

// ─── Measurement terms ─────────────────────────────────────────────────────────
const MEAS_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(?:sleeve|sleeves?|baah|baahu|aasteen|आस्तीन|बाँह|बाहु|बाही)\s*(?:length)?\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i, label: 'Sleeve' },
  { pattern: /(?:length|lambai|lamba|लंबाई|लम्बाई|लांबी)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,             label: 'Length' },
  { pattern: /(?:bust|chest|seena|सीना|चेस्ट|छाती)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,            label: 'Bust' },
  { pattern: /(?:waist|kamar|कमर|कंबर)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                             label: 'Waist' },
  { pattern: /(?:hip|hips?|jangh|जाँघ|हिप)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                   label: 'Hip' },
  { pattern: /(?:shoulder|kandha|कंधा|खांदा)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                        label: 'Shoulder' },
  { pattern: /(?:neck|gala|gardan|गला|गर्दन|गळा)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                 label: 'Neck' },
  { pattern: /(?:back[\s-]+length|peeth[\s-]+lambai|पीठ[\s-]+लंबाई)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i, label: 'Back length' },
  { pattern: /(?:front[\s-]+length|aage[\s-]+lambai|आगे[\s-]+लंबाई)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i, label: 'Front length' },
  { pattern: /(?:armhole|armscye|बाँह[\s-]+छेद|आर्महोल)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,      label: 'Armhole' },
  { pattern: /(?:thigh|dono[\s-]+pair|जाँघ[\s-]+चौड़ाई)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,      label: 'Thigh' },
  { pattern: /(?:ankle|pair[\s-]+neeche|टखना)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                label: 'Ankle' },
  { pattern: /(?:knee|ghutna|घुटना)\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|cm)?/i,                          label: 'Knee' },
];

// ─── Hindi number words ────────────────────────────────────────────────────────
const HINDI_NUMBERS: Array<{ pattern: RegExp; value: number }> = [
  { pattern: /teen[\s-]*hazaar|तीन[\s-]*हज़?ार|3[\s-]*hazaar/i,       value: 3000 },
  { pattern: /dhyai[\s-]*hazaar|ढाई[\s-]*हज़?ार|2500/i,               value: 2500 },
  { pattern: /do[\s-]*hazaar|दो[\s-]*हज़?ार|2[\s-]*hazaar/i,          value: 2000 },
  { pattern: /dera[\s-]*hazaar|डेढ़[\s-]*हज़?ार/i,                    value: 1500 },
  { pattern: /pandrah[\s-]*sau|पंद्रह[\s-]*सौ|15[\s-]*sau/i,        value: 1500 },
  { pattern: /ek[\s-]*hazaar|एक[\s-]*हज़?ार|1[\s-]*hazaar|hazaar|हज़?ार/i, value: 1000 },
  { pattern: /nau[\s-]*sau|नौ[\s-]*सौ/i,                            value: 900 },
  { pattern: /aath[\s-]*sau|आठ[\s-]*सौ/i,                           value: 800 },
  { pattern: /saat[\s-]*sau|सात[\s-]*सौ/i,                          value: 700 },
  { pattern: /chhe[\s-]*sau|छह[\s-]*सौ/i,                           value: 600 },
  { pattern: /paanch[\s-]*sau|panch[\s-]*sau|पाँच[\s-]*सौ|पांच[\s-]*सौ/i, value: 500 },
  { pattern: /chaar[\s-]*sau|char[\s-]*sau|चार[\s-]*सौ/i,           value: 400 },
  { pattern: /teen[\s-]*sau|तीन[\s-]*सौ/i,                          value: 300 },
  { pattern: /dhyai[\s-]*sau|ढाई[\s-]*सौ/i,                        value: 250 },
  { pattern: /do[\s-]*sau|दो[\s-]*सौ/i,                             value: 200 },
  { pattern: /dedh[\s-]*sau|डेढ़[\s-]*सौ/i,                        value: 150 },
  { pattern: /ek[\s-]*sau|एक[\s-]*सौ/i,                             value: 100 },
];

// ─── Customer names (Devanagari → Latin) ──────────────────────────────────────
const HINDI_NAME_MAP: Record<string, string> = {
  मीना: 'Meena', मीनाक्षी: 'Meenakshi', कविता: 'Kavita', सुनीता: 'Sunita',
  अंजलि: 'Anjali', रोशनी: 'Roshni', सीता: 'Sita', गीता: 'Geeta',
  राधा: 'Radha', प्रिया: 'Priya', पूजा: 'Pooja', नेहा: 'Neha',
  रेखा: 'Rekha', लता: 'Lata', उषा: 'Usha', शांति: 'Shanti',
  रमा: 'Rama', आशा: 'Asha', रीता: 'Rita', सरोज: 'Saroj',
  विमला: 'Vimala', कमला: 'Kamla', शीला: 'Sheela', दुर्गा: 'Durga',
  शोभा: 'Shobha', मंजू: 'Manju', रानी: 'Rani', सविता: 'Savita',
  ममता: 'Mamta', सुमन: 'Suman', पूनम: 'Poonam', मोना: 'Mona',
  सोनू: 'Sonu', रिंकू: 'Rinku', पिंकी: 'Pinky', मीनू: 'Meenu',
};

// ─── Advance / payment keywords ───────────────────────────────────────────────
const ADVANCE_KW = /advance|एडवांस|अॅडव्हान्स|आगाऊ|जमा|bayana|बयाना|peshgi|पेशगी|deposit|token/i;
const TOTAL_KW   = /total|कुल|एकूण|bill|बिल|poora[\s-]*paisa|पूरा[\s-]*पैसा|charge|दाम|rate/i;
const BALANCE_KW = /balance|बकाया|baaki|बाकी|remaining/i;

// ─── Public utilities ──────────────────────────────────────────────────────────
export function computeBalance(totalAmount: number | null, advancePaid: number): number | null {
  if (totalAmount === null || Number.isNaN(totalAmount)) return null;
  return Math.max(0, totalAmount - (advancePaid || 0));
}

export function normalizeAmount(raw: string): number | null {
  const cleaned = normalizeDevanagariDigits(raw).replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ─── Money extraction ──────────────────────────────────────────────────────────
function extractMoney(rawText: string): { totalAmount?: number; advancePaid?: number } {
  const text = normalizeDevanagariDigits(rawText);
  const result: { totalAmount?: number; advancePaid?: number } = {};

  // 1. Hindi word-numbers: pick context from surrounding keywords
  for (const { pattern, value } of HINDI_NUMBERS) {
    const match = text.match(pattern);
    if (!match) continue;
    const idx = match.index ?? 0;
    const surrounding = text.slice(Math.max(0, idx - 20), idx + 30);
    if (ADVANCE_KW.test(surrounding) && result.advancePaid === undefined) {
      result.advancePaid = value;
    } else if ((TOTAL_KW.test(surrounding) || BALANCE_KW.test(surrounding)) && result.totalAmount === undefined) {
      result.totalAmount = value;
    } else if (result.advancePaid === undefined && result.totalAmount === undefined) {
      // Lone word-number without keyword context → treat as advance (tailors usually say advance first)
      result.advancePaid = value;
    }
  }

  // 2. Advance patterns with digits: "500 advance", "advance 500", "₹500 bayana", "500 jama"
  if (result.advancePaid === undefined) {
    const advMatch =
      text.match(/(?:₹|rs\.?\s*)?(\d(?:[\d,]{0,5}\d)?)\s*(?:advance|एडवांस|अॅडव्हान्स|आगाऊ|जमा|bayana|बयाना|peshgi|पेशगी|deposit|token)/i) ??
      text.match(/(?:advance|एडवांस|अॅडव्हान्स|आगाऊ|जमा|bayana|बयाना|peshgi|पेशगी|deposit|token)\s*(?:to\s*)?(?:is\s*)?(?:₹|rs\.?\s*)?(\d(?:[\d,]{0,5}\d)?)/i);
    if (advMatch) {
      const val = normalizeAmount(advMatch[1]);
      if (val !== null) result.advancePaid = val;
    }
  }

  // 3. Total patterns with digits: "total 1500", "कुल 1500", "bill 1500", "1500 total"
  if (result.totalAmount === undefined) {
    const totalMatch =
      text.match(/(?:total|कुल|एकूण|bill|बिल|charge|दाम|rate)\s*(?:is\s*|to\s*|karo\s*)?(?:₹|rs\.?\s*)?(\d(?:[\d,]{0,5}\d)?)/i) ??
      text.match(/(?:₹|rs\.?\s*)?(\d(?:[\d,]{0,5}\d)?)\s*(?:total|कुल|एकूण|ka[\s-]+bill)/i);
    if (totalMatch) {
      const val = normalizeAmount(totalMatch[1]);
      if (val !== null) result.totalAmount = val;
    }
  }

  // 4. Fallback: lone digit, treat as advance only if no advance found yet
  if (result.totalAmount === undefined && result.advancePaid === undefined) {
    const standalone = text.match(/^(?:₹|rs\.?\s*)?(\d(?:[\d,]{0,5}\d)?)$/i);
    if (standalone) {
      const val = normalizeAmount(standalone[1]);
      if (val !== null) result.advancePaid = val;
    }
  }

  return result;
}

// ─── Customer name extraction ──────────────────────────────────────────────────
function extractCustomerName(text: string): {
  name?: string;
  lowConfidence?: boolean;
  candidates?: string[];
} {
  // Demo safety trigger
  if (/\[low_confidence\]/i.test(text) || /\bmina\b/i.test(text)) {
    return { name: 'Mina', lowConfidence: true, candidates: ['Meena', 'Mina'] };
  }

  // Known Devanagari names (longest match first)
  const sortedHindiNames = Object.keys(HINDI_NAME_MAP).sort((a, b) => b.length - a.length);
  for (const hiName of sortedHindiNames) {
    if (text.includes(hiName)) return { name: HINDI_NAME_MAP[hiName] };
  }

  // Marathi attached possessive: "सविताचा ब्लाउज", "सवितासाठी ...".
  const mrName = text.match(/([\u0900-\u097F]+?)(?:च्या|चा|ची|चे|साठी)\s+(?:ब्लाउज|ब्लाऊज|कुर्ता|कुर्ती|साडी|शर्ट|पँट|ऑर्डर)/u);
  if (mrName) return { name: HINDI_NAME_MAP[mrName[1]] ?? mrName[1] };

  // Devanagari possessive: "[Name] का/की/के"
  const hiKaMatch = text.match(/([^\s,।]+)\s+(?:का|की|के)\s+/u);
  if (hiKaMatch && hiKaMatch[1] && /[\u0900-\u097F]/.test(hiKaMatch[1])) {
    return { name: hiKaMatch[1] };
  }

  // English/Hinglish: "for Meena", "customer Meena", "naam Meena"
  const forMatch = text.match(/\b(?:for|customer|naam|name|ko|ke\s+liye)\s+(?:to\s+)?([A-Z][a-z]+|[a-z]{3,})\b/i);
  if (forMatch) return { name: capitalize(forMatch[1]) };

  // Hinglish possessive: "Meena ka/ki/ke"
  const kaMatch = text.match(
    /\b([A-Za-z]{2,})\s+(?:ka|ki|ke)\s+(?:blouse|kurta|kurti|suit|salwar|lehenga|saree|saari|pant|shirt|choli|anarkali|ghagra|gown|frock)/i
  );
  if (kaMatch) return { name: capitalize(kaMatch[1]) };

  return {};
}

// ─── Garment extraction ────────────────────────────────────────────────────────
function extractGarment(text: string): string | undefined {
  for (const { pattern, label } of GARMENT_KEYWORDS) {
    if (pattern.test(text)) return label;
  }
  return undefined;
}

// ─── Design + measurement extraction ──────────────────────────────────────────
function extractDesignAndMeasurements(rawText: string): {
  designNotes?: string;
  measurements?: string;
} {
  const text = normalizeDevanagariDigits(rawText)
    // Drop possessive + "naap" fillers so "आस्तीन का नाप 10 इंच" reads like
    // "आस्तीन 10 इंच". The part word itself is never removed.
    .replace(/(?:का|की|के)\s*(?:नाप|माप|साइज़?|साइज)\s*/g, ' ')
    .replace(/\b(?:ka|ki|ke)\s+(?:naap|maap|size)\b\s*/gi, ' ');

  const designs: string[] = [];
  for (const { pattern, label } of DESIGN_PATTERNS) {
    if (pattern.test(text)) designs.push(label);
  }

  const measurements: string[] = [];
  for (const { pattern, label } of MEAS_PATTERNS) {
    const m = text.match(pattern);
    if (m) {
      const val = m[1];
      const unitRaw = m[0].match(/(in(?:ch(?:es)?)?|cm)/i)?.[1] ?? '';
      const unit = unitRaw.toLowerCase().startsWith('in') ? 'inches' : unitRaw || 'inches';
      measurements.push(`${label} ${val} ${unit}`);
    }
  }

  return {
    designNotes: designs.length > 0 ? designs.join(', ') : undefined,
    measurements: measurements.length > 0 ? measurements.join(', ') : undefined,
  };
}

function capitalize(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

// ─── Confirm-save command detection ───────────────────────────────────────────
export function isConfirmSaveCommand(transcript: string): boolean {
  const t = transcript.trim().replace(/[.!?।]+$/u, '').trim();
  if (/(?:\b(?:don't|do not|never|nahi|mat|nako)\b|मत|नहीं|नको|नका)/iu.test(t)) return false;
  if (/^(?:save|ऑर्डर)?\s*(?:save kara|save kar do|सेव्ह कर|जतन कर)$/iu.test(t)) return true;
  if (/^(?:ऑर्डर\s*)?(?:सेव्ह|सेव|जतन)\s*करा$/u.test(t)) return true;
  return (
    /^(save|save[\s-]+order|confirm|confirm[\s-]+order|yes[\s-]+save|ok[\s-]+save|haan[\s-]+save[\s-]+karo|theek[\s-]+hai[\s-]+save[\s-]+karo|save[\s-]+karo|haan[\s-]+theek[\s-]+hai|bilkul[\s-]+sahi)$/i.test(t) ||
    /(सेव\s*करो|ऑर्डर\s*सेव|हाँ\s*ठीक\s*है|ठीक\s*है\s*सेव|बिल्कुल\s*सही|हाँ\s*सेव)/i.test(t)
  );
}

// ─── Main parser ───────────────────────────────────────────────────────────────
export function parseVoiceUtterance(
  rawTranscript: string,
  options: {
    existingOrders?: TailoringOrder[];
    isSlotFill?: boolean;
    now?: Date;
  } = {}
): VoiceParseResult {
  const transcript = normalizeDevanagariDigits(rawTranscript.trim());
  const { existingOrders = [], isSlotFill = false, now = new Date() } = options;

  // Guard: empty / noise
  if (
    !transcript ||
    transcript.length < 2 ||
    /\[noise\]|\?\?\?|\binaudible\b|\bmumble\b/i.test(transcript)
  ) {
    return {
      intent: 'unknown',
      transcript: transcript || '(inaudible)',
      extracted: {},
      recoveryType: 'noise',
      recoveryMessage:
        'I could not hear that clearly. Please repeat the customer name or type it.',
    };
  }

  // Confirm save
  if (isConfirmSaveCommand(transcript)) {
    return { intent: 'confirm_save', transcript, extracted: {}, recoveryType: 'none' };
  }

  // Due-tomorrow query (English + Hindi)
  if (
    /\b(what[\s-]+is[\s-]+due[\s-]+tomorrow|due[\s-]+tomorrow|tomorrow['']?s[\s-]+orders?|kal[\s-]+kya[\s-]+dena|kal[\s-]+ki[\s-]+delivery)\b/i.test(transcript) ||
    /(कल\s*क्या\s*देना|कल\s*की\s*डिलीवरी|कल\s*तक\s*क्या|उद्या\s*(?:काय|कोणते|कोणती)|उद्याची\s*(?:डिलिव्हरी|ऑर्डर))/i.test(transcript)
  ) {
    return { intent: 'query_due_tomorrow', transcript, extracted: {}, recoveryType: 'none' };
  }

  // Extract fields
  const customer   = extractCustomerName(transcript);
  const garment    = extractGarment(transcript);
  const dateInfo   = resolveDateFromText(transcript, now);
  const money      = extractMoney(transcript);
  const { designNotes, measurements } = extractDesignAndMeasurements(transcript);

  const extracted: Partial<DraftOrder> = {};
  if (customer.name)                    extracted.customerName = customer.name;
  if (garment)                          extracted.garmentType  = garment;
  if (dateInfo)                         extracted.deliveryDate = dateInfo.isoDate;
  if (money.totalAmount  !== undefined) extracted.totalAmount  = money.totalAmount;
  if (money.advancePaid  !== undefined) extracted.advancePaid  = money.advancePaid;
  if (designNotes)                      extracted.designNotes  = designNotes;
  if (measurements)                     extracted.measurements = measurements;

  // Safe recovery: low-confidence name
  if (customer.lowConfidence && customer.candidates) {
    return {
      intent: isSlotFill ? 'slot_fill' : 'create_order',
      transcript, extracted,
      recoveryType: 'low_confidence_name',
      recoveryMessage: `Did you mean ${customer.candidates.join(' or ')}?`,
      nameCandidates: customer.candidates,
    };
  }

  // Safe recovery: duplicate customer + possibly ambiguous date
  if (customer.name && !isSlotFill) {
    const duplicates = existingOrders.filter(
      (o) => o.customerName.toLowerCase() === customer.name!.toLowerCase()
    );
    if (duplicates.length > 0 && dateInfo?.isAmbiguousRelative) {
      return {
        intent: 'create_order',
        transcript, extracted,
        recoveryType: 'ambiguous_date',
        recoveryMessage: `Do you mean ${dateInfo.readable}?`,
        ambiguousDateLabel: dateInfo.readable,
        ambiguousDateISO: dateInfo.isoDate,
        duplicateMatches: duplicates,
      };
    }
    if (duplicates.length > 0) {
      const existingDesc = duplicates.map((d) => d.garmentType.toLowerCase()).join(', ');
      return {
        intent: 'create_order',
        transcript, extracted,
        recoveryType: 'duplicate_name',
        recoveryMessage: `Which ${customer.name}: a new ${garment?.toLowerCase() ?? 'order'} or the existing ${existingDesc} order?`,
        duplicateMatches: duplicates,
      };
    }
  }

  // Safe recovery: ambiguous relative date
  if (dateInfo?.isAmbiguousRelative) {
    return {
      intent: isSlotFill ? 'slot_fill' : 'create_order',
      transcript, extracted,
      recoveryType: 'ambiguous_date',
      recoveryMessage: `Do you mean ${dateInfo.readable}?`,
      ambiguousDateLabel: dateInfo.readable,
      ambiguousDateISO: dateInfo.isoDate,
    };
  }

  return {
    intent: isSlotFill ? 'slot_fill' : 'create_order',
    transcript, extracted,
    recoveryType: 'none',
  };
}

// ─── Review-screen voice commands ─────────────────────────────────────────────
export interface ReviewVoiceCommandResult {
  action: 'confirm_save' | 'update_fields' | 'unknown';
  updates: Partial<DraftOrder>;
  summary: string;
}

export function parseReviewVoiceCommand(
  rawTranscript: string,
  now: Date = new Date()
): ReviewVoiceCommandResult {
  const transcript = normalizeDevanagariDigits(rawTranscript.trim());
  if (!transcript || transcript.length < 2) {
    return {
      action: 'unknown',
      updates: {},
      summary: 'Could not hear clearly. Say "save order" or "change total to 1800".',
    };
  }

  if (isConfirmSaveCommand(transcript)) {
    return { action: 'confirm_save', updates: {}, summary: 'Confirming and saving order...' };
  }

  const updates: Partial<DraftOrder> = {};
  const changedLabels: string[] = [];

  const money = extractMoney(transcript);
  if (money.totalAmount !== undefined) {
    updates.totalAmount = money.totalAmount;
    changedLabels.push(`total ₹${money.totalAmount}`);
  }
  if (money.advancePaid !== undefined) {
    updates.advancePaid = money.advancePaid;
    changedLabels.push(`advance ₹${money.advancePaid}`);
  }

  const dateInfo = resolveDateFromText(transcript, now);
  if (dateInfo) {
    updates.deliveryDate = dateInfo.isoDate;
    changedLabels.push(`delivery ${dateInfo.readable}`);
  }

  const { designNotes, measurements } = extractDesignAndMeasurements(transcript);
  if (designNotes) {
    updates.designNotes = designNotes;
    changedLabels.push(`design: ${designNotes}`);
  }
  if (measurements) {
    updates.measurements = measurements;
    changedLabels.push(`measurements: ${measurements}`);
  }

  const garment = extractGarment(transcript);
  if (garment) {
    updates.garmentType = garment;
    changedLabels.push(`garment: ${garment}`);
  }

  const customer = extractCustomerName(transcript);
  if (customer.name) {
    updates.customerName = customer.name;
    changedLabels.push(`customer: ${customer.name}`);
  }

  if (/\b(in[\s-]+progress|started|chal[\s-]+raha|शुरू)\b/i.test(transcript)) {
    updates.status = 'In progress' as OrderStatus;
    changedLabels.push('status: In progress');
  } else if (/\b(delivered|de[\s-]+diya|दे[\s-]+दिया|मिल[\s-]+गया)\b/i.test(transcript)) {
    updates.status = 'Delivered' as OrderStatus;
    changedLabels.push('status: Delivered');
  }

  if (changedLabels.length > 0) {
    return {
      action: 'update_fields',
      updates,
      summary: `Updated: ${changedLabels.join(', ')}. Say "save order" to confirm.`,
    };
  }

  return {
    action: 'unknown',
    updates: {},
    summary: 'Try: "change total to 1800", "V-neck", "delivery Friday", or "save order".',
  };
}
