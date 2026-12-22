import {
  isValidDateOnly,
  normalizeDateOnly,
  validateScheduleSegments,
} from '../../../packages/shared/event-schedule.mjs';
import {
  decodeHtml,
  extractMeta,
  extractTagAttribute,
  selectElements,
  selectorTextValues,
  selectorsFor,
  stripTags,
} from './html.mjs';
import { isEventJsonLdType, jsonLdMatchesPage } from './json-ld.mjs';

const ENGLISH_MONTHS = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

const ENGLISH_MONTH_PATTERN = Object.keys(ENGLISH_MONTHS).join('|');

function normalizeHumanDateText(value) {
  return (
    decodeHtml(String(value ?? ''))
      .normalize('NFKC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      // JSON-LD ISO timestamps keep their local date: "2024-01-15T00:00:00+08:00" -> "2024-01-15"
      .replace(/(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g, '$1')
      // "2026 年 7 月 28 日" -> "2026年7月28日"
      .replace(/(\d)\s+(?=[年月日])/gu, '$1')
      .replace(/([年月])\s+(?=\d)/gu, '$1')
      .replace(/令和(元|\d+)年/gu, (_, year) => `${2018 + (year === '元' ? 1 : Number(year))}年`)
      // Katakana long-vowel mark used as a range dash: "5月19日(火)ー6月12日(金)"
      .replace(/(?<=[\d)）日])\s*ー\s*(?=\d)/gu, '-')
      .replace(/[‐‑‒–—―−－〜～~─]/g, '-')
      .replace(
        /\s*[（(](?:(?:月|火|水|木|金|土|日)(?:曜日)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\.?[）)]/giu,
        ' ',
      )
      .replace(
        /\s*\[(?:(?:月|火|水|木|金|土|日)(?:曜日)?|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\.?\]/giu,
        ' ',
      )
      .replace(
        /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\.?,?\s*/giu,
        '',
      )
      // Japanese end day without 日: "2月10日(火)-14(土)"
      .replace(/(\d日\s*-\s*)(\d{1,2})(?=\s|$)/gu, '$1$2日')
      .replace(/(\d{1,2})(?:st|nd|rd|th)\b/giu, '$1')
      .replace(/(\d)\s*\.\s*(?=\d)/g, '$1.')
      .replace(/\b(jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\./giu, '$1 ')
      .replace(/\s+to\s+/giu, ' - ')
      .replace(/\s+/g, ' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/,\s*-/g, ' -')
      .trim()
  );
}

function isValidDateParts(year, month, day) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return (
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day)
  );
}

function buildParsedDateRange(startYear, startMonth, startDay, endYear, endMonth, endDay) {
  const sy = Number(startYear);
  const sm = Number(startMonth);
  const sd = Number(startDay);
  let ey = Number(endYear ?? startYear);
  const em = Number(endMonth ?? startMonth);
  const ed = Number(endDay ?? startDay);

  if (endYear == null && em * 100 + ed < sm * 100 + sd) ey += 1;
  if (!isValidDateParts(sy, sm, sd) || !isValidDateParts(ey, em, ed)) return null;

  const startDate = toDateOnly(sy, sm, sd);
  const endDate = toDateOnly(ey, em, ed);
  if (endDate < startDate) return null;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T00:00:00+09:00`,
    calendarEndsAt: `${endDate}T23:59:00+09:00`,
  };
}

function parseBilingualDateRange(dateText) {
  const text = normalizeHumanDateText(dateText);
  let match = text.match(
    /(\d{4})年(\d{1,2})月(\d{1,2})日[^\d]{0,30}?-\s*(?:(\d{4})年)?\s*(\d{1,2})月(\d{1,2})日/u,
  );
  if (match)
    return buildParsedDateRange(match[1], match[2], match[3], match[4], match[5], match[6]);

  match = text.match(/(\d{4})年(\d{1,2})月(\d{1,2})日[^\d]{0,30}?-\s*(\d{1,2})日/u);
  if (match) return buildParsedDateRange(match[1], match[2], match[3], null, match[2], match[4]);

  match = text.match(
    /(\d{4})[./-](\d{1,2})[./-](\d{1,2})[^\d]{0,20}?-\s*(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})/u,
  );
  if (match)
    return buildParsedDateRange(match[1], match[2], match[3], match[4], match[5], match[6]);

  match = text.match(
    new RegExp(
      `(${ENGLISH_MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\s*-\\s*(${ENGLISH_MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?`,
      'iu',
    ),
  );
  if (match && (match[3] || match[6])) {
    const startYear = match[3] ?? match[6];
    const endYear =
      match[6] ??
      (ENGLISH_MONTHS[match[4].toLowerCase()] < ENGLISH_MONTHS[match[1].toLowerCase()]
        ? Number(startYear) + 1
        : startYear);
    return buildParsedDateRange(
      startYear,
      ENGLISH_MONTHS[match[1].toLowerCase()],
      match[2],
      endYear,
      ENGLISH_MONTHS[match[4].toLowerCase()],
      match[5],
    );
  }

  match = text.match(
    new RegExp(
      `(\\d{1,2})\\s+(${ENGLISH_MONTH_PATTERN})\\.?(?:,?\\s+(\\d{4}))?\\s*-\\s*(\\d{1,2})\\s+(${ENGLISH_MONTH_PATTERN})\\.?(?:,?\\s+(\\d{4}))?`,
      'iu',
    ),
  );
  if (match && (match[3] || match[6])) {
    const startYear = match[3] ?? match[6];
    const endYear =
      match[6] ??
      (ENGLISH_MONTHS[match[5].toLowerCase()] < ENGLISH_MONTHS[match[2].toLowerCase()]
        ? Number(startYear) + 1
        : startYear);
    return buildParsedDateRange(
      startYear,
      ENGLISH_MONTHS[match[2].toLowerCase()],
      match[1],
      endYear,
      ENGLISH_MONTHS[match[5].toLowerCase()],
      match[4],
    );
  }

  match = text.match(
    new RegExp(
      `(${ENGLISH_MONTH_PATTERN})\\.?\\s+(\\d{1,2})\\s*-\\s*(\\d{1,2}),?\\s+(\\d{4})`,
      'iu',
    ),
  );
  if (match) {
    const month = ENGLISH_MONTHS[match[1].toLowerCase()];
    return buildParsedDateRange(match[4], month, match[2], match[4], month, match[3]);
  }

  match = text.match(
    new RegExp(
      `(\\d{1,2})\\s*-\\s*(\\d{1,2})\\s+(${ENGLISH_MONTH_PATTERN})\\.?[,]?\\s+(\\d{4})`,
      'iu',
    ),
  );
  if (match) {
    const month = ENGLISH_MONTHS[match[3].toLowerCase()];
    return buildParsedDateRange(match[4], month, match[1], match[4], month, match[2]);
  }

  match = text.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/u);
  if (match) return buildParsedDateRange(match[1], match[2], match[3]);

  match = text.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/u);
  if (match) return buildParsedDateRange(match[1], match[2], match[3]);

  match = text.match(
    new RegExp(`(${ENGLISH_MONTH_PATTERN})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'iu'),
  );
  if (match)
    return buildParsedDateRange(match[3], ENGLISH_MONTHS[match[1].toLowerCase()], match[2]);

  match = text.match(
    new RegExp(`(\\d{1,2})\\s+(${ENGLISH_MONTH_PATTERN})\\.?[,]?\\s+(\\d{4})`, 'iu'),
  );
  if (match)
    return buildParsedDateRange(match[3], ENGLISH_MONTHS[match[2].toLowerCase()], match[1]);

  return null;
}

function parseJapaneseDateRange(dateText) {
  dateText = normalizeHumanDateText(dateText);
  const pattern = /(\d{4})年(\d{1,2})月(\d{1,2})日.*?-\s*(?:(\d{4})年)?\s*(\d{1,2})月(\d{1,2})日/u;
  const match = dateText.match(pattern);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, sy, sm, sd, maybeEndYear, em, ed] = match;
  const ey = maybeEndYear ?? sy;
  const startDate = `${sy}-${sm.padStart(2, '0')}-${sd.padStart(2, '0')}`;
  const endDate = `${ey}-${em.padStart(2, '0')}-${ed.padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T00:00:00+09:00`,
    calendarEndsAt: `${endDate}T23:59:00+09:00`,
  };
}

function parseJapaneseSingleDate(dateText) {
  dateText = normalizeHumanDateText(dateText);
  const match = dateText.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/u);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, year, month, day] = match;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

  return {
    startDate: date,
    endDate: date,
    calendarStartsAt: `${date}T00:00:00+09:00`,
    calendarEndsAt: `${date}T23:59:00+09:00`,
  };
}

function parseKyoceraDateRange(dateText) {
  const normalized = decodeHtml(dateText)
    .replace(/\s+/g, '')
    .replace(/[‐‑‒–—―〜～]/g, '-');
  const japaneseRange = normalized.match(
    /(\d{4})年(\d{1,2})月(\d{1,2})日-(\d{4})年(\d{1,2})月(\d{1,2})日/u,
  );
  const slashRange = normalized.match(
    /(\d{4})\/(\d{1,2})\/(\d{1,2})-(\d{4})\/(\d{1,2})\/(\d{1,2})/,
  );
  const match = japaneseRange ?? slashRange;

  if (!match) {
    return parseSlashDateRange(dateText);
  }

  const [, sy, sm, sd, ey, em, ed] = match;
  const startDate = `${sy}-${sm.padStart(2, '0')}-${sd.padStart(2, '0')}`;
  const endDate = `${ey}-${em.padStart(2, '0')}-${ed.padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:00:00+09:00`,
    calendarEndsAt: `${endDate}T18:00:00+09:00`,
  };
}

function parseSlashDateRange(dateText) {
  const pattern = /(\d{4})\/(\d{1,2})\/(\d{1,2})\s*[-–—]\s*(\d{4})\/(\d{1,2})\/(\d{1,2})/;
  const match = dateText.match(pattern);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, sy, sm, sd, ey, em, ed] = match;
  const startDate = `${sy}-${sm.padStart(2, '0')}-${sd.padStart(2, '0')}`;
  const endDate = `${ey}-${em.padStart(2, '0')}-${ed.padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:00:00+09:00`,
    calendarEndsAt: `${endDate}T18:00:00+09:00`,
  };
}

function parseSlashSingleDate(dateText) {
  const match = dateText.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, year, month, day] = match;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

  return {
    startDate: date,
    endDate: date,
    calendarStartsAt: `${date}T10:00:00+09:00`,
    calendarEndsAt: `${date}T18:00:00+09:00`,
  };
}

function parseMomakDateRange(dateText) {
  const pattern =
    /(\d{4})\.(\d{2})\.(\d{2})\s*[a-z]{3}\.\s*-\s*(?:(\d{4})\.)?(\d{2})\.(\d{2})\s*[a-z]{3}\./i;
  const match = dateText.match(pattern);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, sy, sm, sd, explicitEy, em, ed] = match;
  const parsed = buildParsedDateRange(sy, sm, sd, explicitEy, em, ed);

  if (!parsed) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  return {
    ...parsed,
    calendarStartsAt: `${parsed.startDate}T10:00:00+09:00`,
    calendarEndsAt: `${parsed.endDate}T18:00:00+09:00`,
  };
}

function parseDottedDateRange(dateText) {
  const pattern =
    /(\d{4})\.(\d{1,2})\.(\d{1,2})(?:.*?[～〜\-－–—]\s*(?:(\d{4})\.)?(\d{1,2})\.(\d{1,2}))?/u;
  const match = dateText.match(pattern);

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, sy, sm, sd, explicitEy, em, ed] = match;
  const startDate = `${sy}-${sm.padStart(2, '0')}-${sd.padStart(2, '0')}`;
  const endDate =
    em && ed ? `${explicitEy ?? sy}-${em.padStart(2, '0')}-${ed.padStart(2, '0')}` : startDate;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:00:00+09:00`,
    calendarEndsAt: `${endDate}T18:00:00+09:00`,
  };
}

// Month-only dotted ranges ("2025. 11 - 2027. 4", normalized to "2025.11 - 2027.4") span
// the first day of the start month to the last day of the end month. The lookarounds
// keep dotted day dates ("2025.11.3") out.
const DOTTED_MONTH_RANGE_PATTERN =
  /(?<![\d.])(\d{4})\.(\d{1,2})(?![\d.])\s*[～〜\-－–—]\s*(\d{4})\.(\d{1,2})(?![\d.])/u;

function parseDottedMonthRange(dateText) {
  const match = dateText.match(DOTTED_MONTH_RANGE_PATTERN);
  if (!match) return emptyParsedDateRange();

  const [, sy, sm, ey, em] = match;
  if (Number(sm) < 1 || Number(sm) > 12 || Number(em) < 1 || Number(em) > 12) {
    return emptyParsedDateRange();
  }
  const lastDay = new Date(Date.UTC(Number(ey), Number(em), 0)).getUTCDate();

  return {
    ...emptyParsedDateRange(),
    startDate: `${sy}-${sm.padStart(2, '0')}-01`,
    endDate: `${ey}-${em.padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

// Day-first numeric dates with a trailing year (Hong Kong/European style):
// "10/10/2026 - 31/10/2026", "18.07-25.10.2026", "5-25/7/2025", "7/3 - 10/5, 2026".
// Year-first forms are handled by the slash/dotted parsers that run earlier. A
// first component over 12 confirms day-first; a second one over 12 means the
// text is month-first (US style); ambiguous dates are read day-first.
const DAY_FIRST_NUMERIC_RANGE_PATTERNS = [
  /(?<![\d./])(\d{1,2})[./](\d{1,2})[./](\d{4})\s*-\s*(\d{1,2})[./](\d{1,2})[./](\d{4})(?![\d./])/,
  /(?<![\d./])(\d{1,2})[./](\d{1,2})()\s*-\s*(\d{1,2})[./](\d{1,2})(?:[./]|,\s*)(\d{4})(?![\d./])/,
  /(?<![\d./-])(\d{1,2})()()\s*-\s*(\d{1,2})[./](\d{1,2})[./](\d{4})(?![\d./])/,
];

const DAY_FIRST_NUMERIC_SINGLE_PATTERN = /(?<![\d./])(\d{1,2})[./](\d{1,2})[./](\d{4})(?![\d./])/;

function isMonthFirstNumeric(firstValues, secondValues) {
  if (firstValues.some((value) => Number(value) > 12)) return false;
  return secondValues.some((value) => Number(value) > 12);
}

function emptyParsedDateRange() {
  return { startDate: null, endDate: null, calendarStartsAt: null, calendarEndsAt: null };
}

function parseDayFirstNumericDateRange(dateText) {
  for (const pattern of DAY_FIRST_NUMERIC_RANGE_PATTERNS) {
    const match = dateText.match(pattern);
    if (!match) continue;

    const [, sa, sbOrEmpty, sy, ea, eb, ey] = match;
    // "5-25/7/2025" shares the end month.
    const sb = sbOrEmpty || eb;
    const monthFirst = isMonthFirstNumeric([sa, ea], [sb, eb]);
    const [sd, sm, ed, em] = monthFirst ? [sb, sa, eb, ea] : [sa, sb, ea, eb];
    // Ranges without a start year ("18.07-25.10.2026") may cross New Year.
    const startYear = sy || String(Number(ey) - (Number(sm) > Number(em) ? 1 : 0));
    const parsed = buildParsedDateRange(startYear, sm, sd, ey, em, ed);
    if (parsed) return parsed;
  }

  return emptyParsedDateRange();
}

function parseDayFirstNumericSingleDate(dateText) {
  const match = dateText.match(DAY_FIRST_NUMERIC_SINGLE_PATTERN);
  if (!match) return emptyParsedDateRange();

  const [, a, b, year] = match;
  const [day, month] = isMonthFirstNumeric([a], [b]) ? [b, a] : [a, b];
  return buildParsedDateRange(year, month, day, year, month, day) ?? emptyParsedDateRange();
}

function parseEnglishMonthDateRange(dateText) {
  const months = {
    january: '01',
    jan: '01',
    february: '02',
    feb: '02',
    march: '03',
    mar: '03',
    april: '04',
    apr: '04',
    may: '05',
    june: '06',
    jun: '06',
    july: '07',
    jul: '07',
    august: '08',
    aug: '08',
    september: '09',
    sep: '09',
    sept: '09',
    october: '10',
    oct: '10',
    november: '11',
    nov: '11',
    december: '12',
    dec: '12',
  };

  const cleaned = decodeHtml(dateText)
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const match = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})\s*[–-]\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/,
  );

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, startMonthName, startDay, endMonthName, endDay, year] = match;
  const startMonth = months[startMonthName.toLowerCase()];
  const endMonth = months[endMonthName.toLowerCase()];

  if (!startMonth || !endMonth) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const startDate = `${year}-${startMonth}-${String(startDay).padStart(2, '0')}`;
  const endDate = `${year}-${endMonth}-${String(endDay).padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T09:00:00+09:00`,
    calendarEndsAt: `${endDate}T17:30:00+09:00`,
  };
}

function parseEnglishMonthDateRangeWithOptionalStartYear(dateText) {
  const months = {
    january: '01',
    jan: '01',
    february: '02',
    feb: '02',
    march: '03',
    mar: '03',
    april: '04',
    apr: '04',
    may: '05',
    june: '06',
    jun: '06',
    july: '07',
    jul: '07',
    august: '08',
    aug: '08',
    september: '09',
    sep: '09',
    sept: '09',
    october: '10',
    oct: '10',
    november: '11',
    nov: '11',
    december: '12',
    dec: '12',
  };

  const cleaned = dateText
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const match = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:\s*,\s*(\d{4}))?\s*[–-]\s*([A-Za-z]+)\s+(\d{1,2})\s*,\s*(\d{4})/,
  );

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, startMonthName, startDay, maybeStartYear, endMonthName, endDay, endYear] = match;
  const startMonth = months[startMonthName.toLowerCase()];
  const endMonth = months[endMonthName.toLowerCase()];
  const startYear = maybeStartYear ?? endYear;

  if (!startMonth || !endMonth) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const startDate = `${startYear}-${startMonth}-${String(startDay).padStart(2, '0')}`;
  const endDate = `${endYear}-${endMonth}-${String(endDay).padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T11:00:00+09:00`,
    calendarEndsAt: `${endDate}T19:00:00+09:00`,
  };
}

function parseEnglishMonthDateRangeWithWeekdays(dateText) {
  const cleaned = dateText
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return parseEnglishMonthDateRange(cleaned);
}

function parseEnglishDayMonthYearRange(dateText) {
  const months = {
    january: '01',
    february: '02',
    march: '03',
    april: '04',
    may: '05',
    june: '06',
    july: '07',
    august: '08',
    september: '09',
    october: '10',
    november: '11',
    december: '12',
  };

  const cleaned = dateText
    .replace(/\([^)]*\)/g, '')
    .replace(
      /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\.?,?\s+/gi,
      '',
    )
    .replace(/&#8211;|–|—/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  const match = cleaned.match(
    /(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?\s*-\s*(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/,
  );

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, startDay, startMonthName, maybeStartYear, endDay, endMonthName, endYear] = match;
  const startMonth = months[startMonthName.toLowerCase()];
  const endMonth = months[endMonthName.toLowerCase()];
  const startYear = maybeStartYear ?? endYear;

  if (!startMonth || !endMonth) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const startDate = `${startYear}-${startMonth}-${String(startDay).padStart(2, '0')}`;
  const endDate = `${endYear}-${endMonth}-${String(endDay).padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:30:00+09:00`,
    calendarEndsAt: `${endDate}T18:00:00+09:00`,
  };
}

function parseEnglishSingleDate(dateText) {
  const months = {
    january: '01',
    jan: '01',
    february: '02',
    feb: '02',
    march: '03',
    mar: '03',
    april: '04',
    apr: '04',
    may: '05',
    june: '06',
    jun: '06',
    july: '07',
    jul: '07',
    august: '08',
    aug: '08',
    september: '09',
    sep: '09',
    sept: '09',
    october: '10',
    oct: '10',
    november: '11',
    nov: '11',
    december: '12',
    dec: '12',
  };

  const cleaned = decodeHtml(dateText)
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const monthDayYear = cleaned.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  if (monthDayYear) {
    const [, monthName, day, year] = monthDayYear;
    const month = months[monthName.toLowerCase()];

    if (!month) {
      return {
        startDate: null,
        endDate: null,
        calendarStartsAt: null,
        calendarEndsAt: null,
      };
    }

    const date = `${year}-${month}-${String(day).padStart(2, '0')}`;
    return {
      startDate: date,
      endDate: date,
      calendarStartsAt: `${date}T10:00:00+09:00`,
      calendarEndsAt: `${date}T18:00:00+09:00`,
    };
  }

  const dayMonthYear = cleaned.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (dayMonthYear) {
    const [, day, monthName, year] = dayMonthYear;
    const month = months[monthName.toLowerCase()];

    if (!month) {
      return {
        startDate: null,
        endDate: null,
        calendarStartsAt: null,
        calendarEndsAt: null,
      };
    }

    const date = `${year}-${month}-${String(day).padStart(2, '0')}`;
    return {
      startDate: date,
      endDate: date,
      calendarStartsAt: `${date}T10:00:00+09:00`,
      calendarEndsAt: `${date}T18:00:00+09:00`,
    };
  }

  return {
    startDate: null,
    endDate: null,
    calendarStartsAt: null,
    calendarEndsAt: null,
  };
}

function toDateInTimeZone(value, timeZone = 'Asia/Tokyo') {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(value);
}

function toJapanDate(value) {
  return toDateInTimeZone(value);
}

function shiftDateOnlyByYears(dateOnly, deltaYears) {
  const normalized = normalizeDateOnly(dateOnly);
  if (!normalized) return null;

  const utcDate = new Date(`${normalized}T00:00:00Z`);
  if (Number.isNaN(utcDate.getTime())) return null;

  utcDate.setUTCFullYear(utcDate.getUTCFullYear() + deltaYears);
  return utcDate.toISOString().slice(0, 10);
}

function getLatestEventDateOnly(event) {
  const candidates = [
    normalizeDateOnly(event?.end_date ?? event?.calendar_ends_at),
    normalizeDateOnly(event?.start_date ?? event?.calendar_starts_at),
    ...(Array.isArray(event?.occurrence_dates)
      ? event.occurrence_dates.map((value) => normalizeDateOnly(value))
      : []),
  ].filter(Boolean);

  if (!candidates.length) return null;
  return [...candidates].sort().at(-1) ?? null;
}

function hasVerifiedOpenEndedSchedule(event) {
  const schedule = validateScheduleSegments(event);
  return schedule.valid && schedule.schedule_type === 'open_ended';
}

function hasVerifiedEventDate(event) {
  if (normalizeDateOnly(event?.start_date ?? event?.calendar_starts_at)) return true;
  return (
    Array.isArray(event?.occurrence_dates) &&
    event.occurrence_dates.some((value) => normalizeDateOnly(value))
  );
}

function hasInvalidEventDate(event) {
  const dateFields = [
    event?.start_date,
    event?.end_date,
    ...(event?.occurrence_dates ?? []),
    ...(event?.schedule_segments ?? []).flatMap((segment) =>
      segment?.is_all_day ? [segment.start_date, segment.end_date] : [],
    ),
  ];
  if (dateFields.some((value) => value != null && !isValidDateOnly(value))) return true;

  return !validateScheduleSegments(event).valid;
}

function normalizeEventDatePrecision(event) {
  return event?.is_all_day === false
    ? event
    : {
        ...event,
        calendar_starts_at: null,
        calendar_ends_at: null,
      };
}

function dateExtractionOrigin(detailHtml, source, event, usedGenericExtractor) {
  const configuredDate = selectorTextValues(detailHtml, selectorsFor(source, 'date'))[0];
  if (
    configuredDate &&
    normalizeHumanDateText(configuredDate) === normalizeHumanDateText(event?.date_text)
  ) {
    return 'configured_selector';
  }

  const eventStart = normalizeDateOnly(event?.start_date ?? event?.calendar_starts_at);
  if (
    eventStart &&
    extractJsonLdDateText(detailHtml, event?.source_url).some(
      (value) => parseGenericDateRange(value).startDate === eventStart,
    )
  ) {
    return 'json_ld';
  }

  if (
    eventStart &&
    selectElements(detailHtml, 'time').some((element) => {
      const value = extractTagAttribute(element, 'datetime') ?? stripTags(element);
      return parseGenericDateRange(value).startDate === eventStart;
    })
  ) {
    return 'time_element';
  }

  if (!usedGenericExtractor) return 'source_specific_extractor';

  const matchesStart = (value) =>
    eventStart && parseGenericDateRange(value ?? '').startDate === eventStart;
  const semanticDateElements = selectElements(
    detailHtml,
    '[class*=date], [id*=date], [class*=period], [id*=period], [class*=schedule], [id*=schedule]',
  );
  if (semanticDateElements.some((element) => matchesStart(stripTags(element)))) {
    return 'semantic_element';
  }
  if (
    ['og:description', 'description', 'og:title'].some((name) =>
      matchesStart(extractMeta(detailHtml, name)),
    )
  ) {
    return 'metadata';
  }
  if (selectorTextValues(detailHtml, ['main', 'article']).some(matchesStart)) {
    return 'article_content';
  }

  return 'page_fallback';
}

function recordDateExtraction(diagnostics, detailHtml, source, event, usedGenericExtractor) {
  if (!diagnostics || diagnostics.date_extractions.length >= 20) return;

  const parsed = parseGenericDateRange(event?.date_text ?? '');
  const startDate = normalizeDateOnly(event?.start_date ?? event?.calendar_starts_at);
  diagnostics.date_extractions.push({
    url: event?.source_url ?? null,
    raw: String(event?.date_text ?? '').slice(0, 300),
    normalized: normalizeHumanDateText(event?.date_text).slice(0, 300),
    origin:
      event?._date_origin ?? dateExtractionOrigin(detailHtml, source, event, usedGenericExtractor),
    parser: event?._date_parser ?? parsed.parserId ?? (startDate ? 'source_specific' : null),
    inferred_year: Boolean(
      startDate && !String(event?.date_text ?? '').includes(startDate.slice(0, 4)),
    ),
    start_date: startDate,
    end_date: normalizeDateOnly(event?.end_date ?? event?.calendar_ends_at),
  });
}

function getLatestEventYearHint(event, detailUrl) {
  const haystacks = [
    typeof event?.date_text === 'string' ? event.date_text : '',
    typeof detailUrl === 'string' ? detailUrl : '',
  ];

  const years = haystacks
    .flatMap((value) =>
      [...decodeHtml(value).matchAll(/(?:^|[^\d])(20\d{2})(?!\d)/g)].map((match) =>
        Number(match[1]),
      ),
    )
    .filter((value) => Number.isFinite(value));

  if (!years.length) return null;
  return Math.max(...years);
}

function extractYearFromUrl(url) {
  const match = url.match(/\/(20\d{2})\//);
  return match ? match[1] : null;
}

function toDateOnly(year, month, day) {
  return `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseSibasiDateRange(text, detailUrl) {
  const inferredYear = extractYearFromUrl(detailUrl);

  const explicitRange = text.match(
    /(?:日時|日程|会期)[：:\s]*((\d{4})年(\d{1,2})月(\d{1,2})日[^。\n]{0,40}?[〜～\-－]\s*(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日)/u,
  );
  if (explicitRange) {
    const [, matchedText, startYear, startMonth, startDay, endYear, endMonth, endDay] =
      explicitRange;
    return {
      dateText: matchedText.trim(),
      startDate: toDateOnly(startYear, startMonth, startDay),
      endDate: toDateOnly(endYear ?? startYear, endMonth, endDay),
    };
  }

  const shortRange = text.match(
    /(?:日時|日程|会期|を)\s*[：:\s]*?(\d{1,2})\/(\d{1,2})\s*[〜～\-－]\s*(?:(\d{1,2})\/)?(\d{1,2})/u,
  );
  if (shortRange && inferredYear) {
    const [, startMonth, startDay, maybeEndMonth, endDay] = shortRange;
    const endMonth = maybeEndMonth ?? startMonth;
    return {
      dateText: shortRange[0].replace(/^(?:日時|日程|会期|を)\s*[：:\s]*/u, '').trim(),
      startDate: toDateOnly(inferredYear, startMonth, startDay),
      endDate: toDateOnly(inferredYear, endMonth, endDay),
    };
  }

  const explicitSingle = text.match(/(?:日時|日程|会期)[：:\s]*((\d{4})年(\d{1,2})月(\d{1,2})日)/u);
  if (explicitSingle) {
    const [, matchedText, year, month, day] = explicitSingle;
    return {
      dateText: matchedText.trim(),
      startDate: toDateOnly(year, month, day),
      endDate: toDateOnly(year, month, day),
    };
  }

  const shortSingle = text.match(/(?:日時|日程|会期)[：:\s]*((\d{1,2})月(\d{1,2})日)/u);
  if (shortSingle && inferredYear) {
    const [, matchedText, month, day] = shortSingle;
    return {
      dateText: matchedText.trim(),
      startDate: toDateOnly(inferredYear, month, day),
      endDate: toDateOnly(inferredYear, month, day),
    };
  }

  return {
    dateText: 'See source page',
    startDate: null,
    endDate: null,
  };
}

function parseGenericDateRange(dateText) {
  const normalized = normalizeHumanDateText(dateText);
  const parsers = [
    parseBilingualDateRange,
    parseJapaneseDateRange,
    parseSlashDateRange,
    parseDottedDateRange,
    parseEnglishMonthDateRangeWithOptionalStartYear,
    parseEnglishMonthDateRangeWithWeekdays,
    parseEnglishMonthDateRange,
    parseEnglishDayMonthYearRange,
    parseDayFirstNumericDateRange,
    parseDottedMonthRange,
    parseJapaneseSingleDate,
    parseSlashSingleDate,
    parseEnglishSingleDate,
    parseDayFirstNumericSingleDate,
  ];

  for (const parser of parsers) {
    const parsed = parser(normalized);
    const [startYear, startMonth, startDay] = parsed?.startDate?.split('-') ?? [];
    const [endYear, endMonth, endDay] = parsed?.endDate?.split('-') ?? [];
    if (
      parsed?.startDate &&
      parsed?.endDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.endDate) &&
      isValidDateParts(startYear, startMonth, startDay) &&
      isValidDateParts(endYear, endMonth, endDay) &&
      parsed.endDate >= parsed.startDate
    ) {
      return { ...parsed, parserId: parser.name };
    }
  }

  return {
    startDate: null,
    endDate: null,
    calendarStartsAt: null,
    calendarEndsAt: null,
    parserId: null,
  };
}

function extractFirstDateText(text) {
  const normalizedText = normalizeHumanDateText(text);
  const patterns = [
    new RegExp(
      `(?:${ENGLISH_MONTH_PATTERN})\\.?\\s+\\d{1,2}(?:,?\\s*\\d{4})?\\s*-\\s*(?:${ENGLISH_MONTH_PATTERN})\\.?\\s+\\d{1,2}(?:,?\\s*\\d{4})?`,
      'iu',
    ),
    new RegExp(
      `\\d{1,2}\\s+(?:${ENGLISH_MONTH_PATTERN})\\.?(?:,?\\s*\\d{4})?\\s*-\\s*\\d{1,2}\\s+(?:${ENGLISH_MONTH_PATTERN})\\.?(?:,?\\s*\\d{4})?`,
      'iu',
    ),
    /\d{4}年\d{1,2}月\d{1,2}日[\s\S]{0,40}?-[\s\S]{0,40}?(?:\d{4}年)?\d{1,2}月\d{1,2}日/u,
    /\d{4}[./-]\d{1,2}[./-]\d{1,2}[\s\S]{0,30}?-[\s\S]{0,30}?(?:\d{4}[./-])?\d{1,2}[./-]\d{1,2}/u,
    /(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+\d{1,2},\s*\d{4}/iu,
    /\d{1,2}\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}/iu,
    /\d{4}年\d{1,2}月\d{1,2}日/u,
    /\d{4}[./-]\d{1,2}[./-]\d{1,2}/u,
    DOTTED_MONTH_RANGE_PATTERN,
  ];

  for (const pattern of patterns) {
    const match = normalizedText.match(pattern);
    if (match) return match[0].replace(/\s+/g, ' ').trim();
  }

  return 'See source page';
}

function extractJsonLdDateCandidates(detailHtml, detailUrl = null) {
  const values = [];
  const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;

    if (
      isEventJsonLdType(value) &&
      jsonLdMatchesPage(value, detailUrl) &&
      typeof value.startDate === 'string'
    ) {
      values.push({
        raw:
          typeof value.endDate === 'string'
            ? `${value.startDate} - ${value.endDate}`
            : value.startDate,
        name: typeof value.name === 'string' ? value.name : null,
      });
    }
    Object.values(value).forEach(visit);
  };

  for (const match of detailHtml.matchAll(
    /<script\b[^>]*type=(['"])application\/ld\+json\1[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      visit(JSON.parse(match[2]));
    } catch {
      // Invalid third-party JSON-LD. Continue with visible page content.
    }
  }

  return values;
}

function extractJsonLdDateText(detailHtml, detailUrl = null) {
  return extractJsonLdDateCandidates(detailHtml, detailUrl).map((candidate) => candidate.raw);
}

function isPublicationDateContext(value) {
  return /pubdate|publish(?:ed)?|posted|updated|datepublished|datemodified|投稿日|公開日|更新日/iu.test(
    String(value ?? ''),
  );
}

function stripDateSearchScripts(value) {
  return String(value ?? '').replace(
    /<(?:script|style|template|noscript)\b[^>]*>[\s\S]*?<\/(?:script|style|template|noscript)>/giu,
    ' ',
  );
}

function scoreDateCandidate({ raw, parsed, baseScore }) {
  let score = baseScore;
  if (parsed.startDate !== parsed.endDate) score += 8;
  if (/20\d{2}/.test(raw)) score += 4;
  if (/(?:date|dates|period|schedule|duration|会期|開催期間)/iu.test(raw)) score += 6;
  if (/(?:closed|closure|holiday|休館|休業)/iu.test(raw)) score -= 180;
  return score;
}

// "From Now – 28 February 2027", "Until 5 Dec 2026", "～2027年2月28日まで": only the end
// is printed. The start is the crawl date while the event is still running, otherwise
// unknown (null), since the page never states when it began.
function isOpenStartDateText(raw, text) {
  const normalizedRaw = normalizeHumanDateText(raw).replace(/\s+/g, ' ');
  const index = normalizedRaw.indexOf(text);
  if (index < 0) return false;

  const before = normalizedRaw.slice(Math.max(0, index - 24), index);
  const after = normalizedRaw.slice(index + text.length, index + text.length + 12);
  if (/\d/.test(before)) return false;

  return (
    /(?:\b(?:from\s+)?now|\buntil|\btill|\bthrough|\bthru|現在|開催中)\s*[-:：]?\s*$/iu.test(
      before,
    ) || /^\s*(?:[(（][^)）]{0,8}[)）])?\s*まで/u.test(after)
  );
}

function resolveOpenStartDates(raw, text, parsed, today) {
  if (!parsed.startDate || parsed.startDate !== parsed.endDate) return parsed;
  if (!isOpenStartDateText(raw, text)) return parsed;

  const startDate = today && today <= parsed.endDate ? today : null;
  return { ...parsed, startDate, calendarStartsAt: null, openStart: true };
}

function buildDateCandidate(input, order, today = null) {
  const raw = String(input.raw ?? '').trim();
  if (!raw) return null;

  const text = extractFirstDateText(raw);
  if (text === 'See source page') return null;

  const parsed = resolveOpenStartDates(raw, text, parseGenericDateRange(text), today);
  if (!parsed.startDate) return null;

  return {
    raw,
    text,
    origin: input.origin,
    parserId: parsed.parserId,
    score: scoreDateCandidate({ raw, parsed, baseScore: input.baseScore }),
    order,
    parsed,
  };
}

function extractBestDateCandidate(detailHtml, detailUrl = null, { today = null } = {}) {
  const inputs = [];
  const push = (raw, origin, baseScore) => {
    if (raw) inputs.push({ raw, origin, baseScore });
  };

  for (const candidate of extractJsonLdDateCandidates(detailHtml, detailUrl)) {
    push(candidate.raw, 'json_ld', 700);
  }

  for (const element of selectElements(detailHtml, 'time')) {
    if (isPublicationDateContext(element)) continue;
    const hasEventDateContext =
      /event|exhibition|schedule|period|duration|start|end|会期|開催/iu.test(element);
    push(
      extractTagAttribute(element, 'datetime') ?? stripTags(element),
      'time_element',
      hasEventDateContext ? 600 : 350,
    );
  }

  for (const element of selectElements(
    detailHtml,
    '[class*=date], [id*=date], [class*=period], [id*=period], [class*=schedule], [id*=schedule]',
  )) {
    if (isPublicationDateContext(element)) continue;
    push(stripTags(element), 'semantic_element', 500);
  }

  for (const selector of ['main', 'article']) {
    for (const element of selectElements(detailHtml, selector)) {
      push(stripTags(stripDateSearchScripts(element)), 'article_content', 400);
    }
  }

  for (const name of ['og:description', 'description', 'og:title']) {
    push(stripTags(extractMeta(detailHtml, name) ?? ''), 'metadata', 300);
  }

  push(stripTags(stripDateSearchScripts(detailHtml)), 'page_fallback', 100);

  return (
    inputs
      .map((input, order) => buildDateCandidate(input, order, today))
      .filter(Boolean)
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.order - right.order ||
          left.text.localeCompare(right.text),
      )[0] ?? null
  );
}

function extractBestDateText(detailHtml, detailUrl = null) {
  return extractBestDateCandidate(detailHtml, detailUrl)?.text ?? 'See source page';
}

export {
  ENGLISH_MONTHS,
  ENGLISH_MONTH_PATTERN,
  normalizeHumanDateText,
  isValidDateParts,
  buildParsedDateRange,
  parseBilingualDateRange,
  parseJapaneseDateRange,
  parseJapaneseSingleDate,
  parseKyoceraDateRange,
  parseSlashDateRange,
  parseSlashSingleDate,
  parseMomakDateRange,
  parseDottedDateRange,
  DOTTED_MONTH_RANGE_PATTERN,
  parseDottedMonthRange,
  DAY_FIRST_NUMERIC_RANGE_PATTERNS,
  DAY_FIRST_NUMERIC_SINGLE_PATTERN,
  isMonthFirstNumeric,
  emptyParsedDateRange,
  parseDayFirstNumericDateRange,
  parseDayFirstNumericSingleDate,
  parseEnglishMonthDateRange,
  parseEnglishMonthDateRangeWithOptionalStartYear,
  parseEnglishMonthDateRangeWithWeekdays,
  parseEnglishDayMonthYearRange,
  parseEnglishSingleDate,
  toDateInTimeZone,
  toJapanDate,
  shiftDateOnlyByYears,
  getLatestEventDateOnly,
  hasVerifiedOpenEndedSchedule,
  hasVerifiedEventDate,
  hasInvalidEventDate,
  normalizeEventDatePrecision,
  dateExtractionOrigin,
  recordDateExtraction,
  getLatestEventYearHint,
  extractYearFromUrl,
  toDateOnly,
  parseSibasiDateRange,
  parseGenericDateRange,
  extractFirstDateText,
  extractJsonLdDateCandidates,
  extractJsonLdDateText,
  isPublicationDateContext,
  stripDateSearchScripts,
  scoreDateCandidate,
  isOpenStartDateText,
  resolveOpenStartDates,
  buildDateCandidate,
  extractBestDateCandidate,
  extractBestDateText,
};
