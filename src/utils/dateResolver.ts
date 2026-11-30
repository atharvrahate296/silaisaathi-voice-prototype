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
};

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

  // Explicit day + month (e.g., "5 Dec" or "5 December")
  const dayMonthMatch = lower.match(
    /\b(\d{1,2})\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/
  );
  if (dayMonthMatch) {
    const day = Number(dayMonthMatch[1]);
    const monthIdx = MONTHS[dayMonthMatch[2]];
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
