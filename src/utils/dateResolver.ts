const DEVANAGARI_WEEKDAYS: Array<[string, number]> = [
  ['रविवार', 0],
  ['इतवार', 0],
  ['सोमवार', 1],
  ['मंगलवार', 2],
  ['मंगळवार', 2],
  ['बुधवार', 3],
  ['गुरुवार', 4],
  ['गुरूवार', 4],
  ['वीरवार', 4],
  ['शुक्रवार', 5],
  ['शनिवार', 6],
];

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  ravivar: 0,
  itwar: 0,
  monday: 1,
  somvar: 1,
  tuesday: 2,
  mangalvar: 2,
  wednesday: 3,
  budhvar: 3,
  thursday: 4,
  guruvar: 4,
  friday: 5,
  shukrawar: 5,
  shukravaar: 5,
  saturday: 6,
  shanivar: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
  // Romanized Hindi month names ("5 disambar")
  janvari: 0,
  farvari: 1,
  farwari: 1,
  aprel: 3,
  agast: 7,
  sitambar: 8,
  sitambhar: 8,
  aktubar: 9,
  navambar: 10,
  navember: 10,
  disambar: 11,
  disember: 11,
};

/** Devanagari month names — \b does not work for Devanagari, so match directly. */
const HINDI_MONTHS: Record<string, number> = {
  जनवरी: 0,
  फ़रवरी: 1,
  फरवरी: 1,
  मार्च: 2,
  अप्रैल: 3,
  मई: 4,
  जून: 5,
  जुलाई: 6,
  अगस्त: 7,
  सितंबर: 8,
  सितम्बर: 8,
  अक्टूबर: 9,
  अक्तूबर: 9,
  नवंबर: 10,
  नवम्बर: 10,
  दिसंबर: 11,
  दिसम्बर: 11,
};

const LATIN_DAY_MONTH_RE = new RegExp(
  `\\b(\\d{1,2})\\s+(?:of\\s+)?(${Object.keys(MONTHS).join('|')})\\b`,
  'i'
);

const DEV_DAY_MONTH_RE = new RegExp(
  `(\\d{1,2})\\s+(${Object.keys(HINDI_MONTHS)
    .sort((a, b) => b.length - a.length)
    .join('|')})`
);

function findDayMonth(
  lower: string,
  original: string
): { day: number; monthIdx: number } | null {
  const latin = lower.match(LATIN_DAY_MONTH_RE);
  if (latin) {
    const monthIdx = MONTHS[latin[2].toLowerCase()];
    if (monthIdx !== undefined) return { day: Number(latin[1]), monthIdx };
  }
  const dev = original.match(DEV_DAY_MONTH_RE);
  if (dev) {
    const monthIdx = HINDI_MONTHS[dev[2]];
    if (monthIdx !== undefined) return { day: Number(dev[1]), monthIdx };
  }
  return null;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function getTomorrowISO(now: Date = new Date()): string {
  return toISODate(addDays(now, 1));
}

export function formatReadableDate(isoDate: string): string {
  if (!isoDate) return 'Not set';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return 'Needs date';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export interface DateResolution {
  isoDate: string;
  readable: string;
  isAmbiguousRelative: boolean;
}

/**
 * Resolves relative or explicit date phrases from English/Hindi/Hinglish speech.
 * Marks relative weekday names (e.g., "Friday") as ambiguous so the UI confirms
 * the exact calendar date with the tailor rather than guessing silently.
 */
export function resolveDateFromText(
  text: string,
  now: Date = new Date()
): DateResolution | null {
  const lower = text.toLowerCase();

  // Explicit ISO date (YYYY-MM-DD)
  const isoMatch = lower.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const iso = isoMatch[1];
    return {
      isoDate: iso,
      readable: formatReadableDate(iso),
      isAmbiguousRelative: false,
    };
  }

  // Explicit day + month: English, romanized Hindi, or Devanagari
  // (e.g. "5 Dec", "5 disambar", "5 दिसंबर")
  const dayMonth = findDayMonth(lower, text);
  if (dayMonth) {
    const { day, monthIdx } = dayMonth;
    let year = now.getFullYear();
    const candidate = new Date(year, monthIdx, day);
    if (candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      year += 1;
    }
    const iso = toISODate(new Date(year, monthIdx, day));
    return {
      isoDate: iso,
      readable: formatReadableDate(iso),
      isAmbiguousRelative: false,
    };
  }

  // "today" / "aaj"
  if (/\b(today|aaj)\b/.test(lower) || text.includes('आज')) {
    const iso = toISODate(now);
    return {
      isoDate: iso,
      readable: formatReadableDate(iso),
      isAmbiguousRelative: false,
    };
  }

  // "tomorrow" / "kal"
  if (/\b(tomorrow|kal)\b/.test(lower) || text.includes('कल') || text.includes('उद्या') || /\budya\b/.test(lower)) {
    const iso = getTomorrowISO(now);
    return {
      isoDate: iso,
      readable: formatReadableDate(iso),
      isAmbiguousRelative: true,
    };
  }

  // "parso" / "परसों" = day after tomorrow (explicit, no confirmation needed)
  if (/\bparso\b/.test(lower) || text.includes('परसों')) {
    const iso = toISODate(addDays(now, 2));
    return {
      isoDate: iso,
      readable: formatReadableDate(iso),
      isAmbiguousRelative: false,
    };
  }

  // Weekday names (Hindi Devanagari)
  for (const [hindiDay, targetDay] of DEVANAGARI_WEEKDAYS) {
    if (text.includes(hindiDay)) {
      const target = nextWeekday(now, targetDay);
      const iso = toISODate(target);
      return {
        isoDate: iso,
        readable: formatReadableDate(iso),
        isAmbiguousRelative: true,
      };
    }
  }

  for (const [word, targetDay] of Object.entries(WEEKDAYS)) {
    const regex = new RegExp(`\\b${word}\\b`, 'i');
    if (regex.test(lower)) {
      const target = nextWeekday(now, targetDay);
      const iso = toISODate(target);
      return {
        isoDate: iso,
        readable: formatReadableDate(iso),
        isAmbiguousRelative: true,
      };
    }
  }

  return null;
}

function nextWeekday(now: Date, targetDay: number): Date {
  const currentDay = now.getDay();
  let diff = (targetDay - currentDay + 7) % 7;
  if (diff === 0) diff = 7; // Next occurrence, not today
  return addDays(now, diff);
}
