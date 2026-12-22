import { extractFirstDateText, parseGenericDateRange } from './dates.mjs';
import {
  decodeHtml,
  extractMeta,
  selectElements,
  selectorTextValues,
  selectorsFor,
  stripTags,
} from './html.mjs';
import { isEventJsonLdType, jsonLdPageMatchScore } from './json-ld.mjs';

function cleanTitleCandidate(value, source) {
  let title = stripTags(String(value ?? ''))
    .replace(/\s*[|｜\-–—]\s*KYOTOGRAPHIE 京都国際写真祭$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (const sourceName of [source?.name, ...Object.values(source?.names ?? {})].filter(Boolean)) {
    const escapedSourceName = String(sourceName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`\\s*[|｜\\-–—]\\s*${escapedSourceName}$`, 'i'), '').trim();
  }

  return title;
}

function extractJsonLdEventTitles(detailHtml, detailUrl = null) {
  const titles = [];
  let index = 0;
  const visit = (value, matchesParentMainEntity = false) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item, matchesParentMainEntity));
    if (!value || typeof value !== 'object') return;

    if (isEventJsonLdType(value)) {
      const ownScore = jsonLdPageMatchScore(value, detailUrl);
      if (typeof value.name === 'string' && ownScore > 0) {
        titles.push({
          value: value.name,
          score: Math.max(ownScore, matchesParentMainEntity ? 2 : 0),
          index,
        });
        index += 1;
      }
      return;
    }

    const nodeMatchesPage = jsonLdPageMatchScore(value, detailUrl) === 2;
    if (value.mainEntity) visit(value.mainEntity, matchesParentMainEntity || nodeMatchesPage);
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'mainEntity') visit(child, false);
    }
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

  return titles
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((candidate) => candidate.value);
}

function titleQualityWarnings(value, source) {
  const title = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) return ['missing'];

  const warnings = [];
  const normalizedTitle = title.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const unprefixedTitle = normalizedTitle.replace(/^(?:category|tag)\s*:\s*/iu, '').trim();
  if (/^(?:category|tag)\s*:/iu.test(normalizedTitle)) warnings.push('taxonomy_label');
  if (
    /^(?:(?:current|upcoming|past|future|special)\s+)?(?:exhibitions?|events?)$|^(?:event|exhibition)\s+(?:information|schedule)$|^news(?:\s*(?:&|and)\s*topics)?$|^mail\s+news$|^(?:information|schedule|program|archive|blog|current|upcoming|past|coming soon|top\s*\/\s*coming soon(?:\s*-\s*top)?)$|^(?:展覧会(?:情報|スケジュール)?|展示(?:情報)?|イベント(?:情報)?|開催中(?:の展覧会)?|開催予定(?:の展覧会)?|今後の開催予定|これからの展覧会|これまでの展覧会|次回の展示|みどころ)$/iu.test(
      unprefixedTitle,
    )
  ) {
    warnings.push('generic_label');
  }

  const normalizedTitleKey = normalizedTitle.toLocaleLowerCase();
  const sourceNames = [source?.name, ...Object.values(source?.names ?? {})]
    .filter((name) => typeof name === 'string' && name.trim())
    .map((name) => name.normalize('NFKC').toLocaleLowerCase());
  if (sourceNames.includes(normalizedTitleKey)) warnings.push('matches_source_name');

  const parsedDate = parseGenericDateRange(extractFirstDateText(title));
  const nonDateText = title
    .normalize('NFKC')
    .replace(
      /(?:current|upcoming|past|special|exhibitions?|events?|event information|schedule|program|archive|展覧会(?:情報)?|展示(?:情報)?|イベント(?:情報)?|開催中|開催予定)/giu,
      '',
    )
    .replace(
      /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/giu,
      '',
    )
    .replace(/(?:京都|大阪|東京|kyoto|osaka|tokyo|ginza|roppongi|shinjuku|shibuya)/giu, '')
    .replace(/[0-9年月日時分日月火水木金土曜祝〜~～–—.,/\\:\-|｜\s()[\]（）]+/gu, '');
  if (parsedDate.startDate && !nonDateText) warnings.push('date_or_location_only');
  if (/^(?:京都|大阪|東京|kyoto|osaka|tokyo|ginza|roppongi|shinjuku|shibuya)$/iu.test(title)) {
    warnings.push('location_only');
  }

  return [...new Set(warnings)];
}

function extractGenericTitleInfo(detailHtml, source, detailUrl = null) {
  const candidates = [
    ...selectorTextValues(detailHtml, selectorsFor(source, 'title')).map((value) => ({
      value,
      origin: 'configured_selector',
    })),
    ...selectorTextValues(detailHtml, [
      '[itemtype*="Event"] [itemprop="name"]',
      '[typeof*="Event"] [property="name"]',
    ]).map((value) => ({
      value,
      origin: 'structured_dom',
    })),
    ...selectorTextValues(detailHtml, ['article h1', 'article h2', 'article h3', 'main h1']).map(
      (value) => ({
        value,
        origin: 'scoped_heading',
      }),
    ),
    ...extractJsonLdEventTitles(detailHtml, detailUrl).map((value) => ({
      value,
      origin: 'json_ld',
    })),
    ...selectorTextValues(detailHtml, ['main h2', 'main h3']).map((value) => ({
      value,
      origin: 'scoped_heading',
    })),
    ...selectorTextValues(detailHtml, ['h1']).map((value) => ({
      value,
      origin: 'page_heading',
    })),
    { value: decodeHtml(extractMeta(detailHtml, 'og:title') ?? ''), origin: 'og_title' },
    {
      value: stripTags(detailHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
      origin: 'document_title',
    },
  ]
    .map((candidate) => ({
      ...candidate,
      title: cleanTitleCandidate(candidate.value, source),
    }))
    .filter((candidate, index, all) => {
      if (!candidate.title) return false;
      return all.findIndex((item) => item.title === candidate.title) === index;
    })
    .map((candidate) => ({
      ...candidate,
      warnings: titleQualityWarnings(candidate.title, source),
    }));

  const selected = candidates.find((candidate) => !candidate.warnings.length) ?? candidates[0];
  const title = selected?.title || source.name;

  return {
    title,
    origin: selected?.origin ?? 'source_fallback',
    warnings: selected?.warnings ?? titleQualityWarnings(title, source),
    candidates: candidates.slice(0, 8).map(({ title: candidateTitle, origin, warnings }) => ({
      title: candidateTitle,
      origin,
      warnings,
    })),
  };
}

function assessEventTitle(eventData, source, fallbackOrigin = 'source_specific_extractor') {
  const title = String(eventData?.title ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const warnings = titleQualityWarnings(title, source);

  return {
    ...eventData,
    title,
    _title_origin: eventData?._title_origin ?? fallbackOrigin,
    _title_warnings: warnings,
    _title_valid: warnings.length === 0,
  };
}

function hasValidEventTitle(eventData) {
  return eventData?._title_valid !== false && titleQualityWarnings(eventData?.title).length === 0;
}

function normalizeDescriptionComparison(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, '');
}

function cleanDescriptionCandidate(value) {
  return decodeHtml(String(value ?? ''))
    .replace(/\r/g, '')
    .replace(/\n\s*\n/g, '\uE000')
    .replace(/\s+/g, ' ')
    .replaceAll('\uE000', '\n\n')
    .trim()
    .slice(0, 1200);
}

function descriptionQualityWarnings(value, eventData = {}, source = {}) {
  const description = cleanDescriptionCandidate(value);
  if (!description) return ['missing'];

  const warnings = [];
  const normalized = normalizeDescriptionComparison(description);
  if (normalized.length < 6) warnings.push('too_short');
  if (/(?:copyright|all rights reserved|privacy policy|cookie policy)/iu.test(description)) {
    warnings.push('site_boilerplate');
  }
  if (
    description.length <= 200 &&
    /(?:掲載作品|\d+(?:\.\d+)?\s*(?:cm|mm)?\s*[×x]\s*\d+(?:\.\d+)?)/iu.test(description)
  ) {
    warnings.push('image_caption');
  }
  const structuredValues = [
    eventData.title,
    eventData.date_text,
    eventData.venue_name,
    eventData.institution_name,
    eventData.address_text,
    source.name,
    ...Object.values(source.names ?? {}),
  ]
    .map(normalizeDescriptionComparison)
    .filter((item) => item.length >= 3)
    .sort((a, b) => b.length - a.length);

  if (structuredValues.includes(normalized)) warnings.push('matches_structured_field');
  if (
    /^(?:current|upcoming|past|future|coming soon|exhibitions?|events?|schedule|program|archive|hours?(?:\s*&\s*admissions?)?|admissions?|access|location|展覧会(?:情報)?|展示(?:情報)?|イベント(?:情報)?|開催中|開催予定|会期|会場|開館時間)$/iu.test(
      description,
    )
  ) {
    warnings.push('generic_label');
  }

  const structuredLabels =
    description.match(
      /(?:会期|開催期間|日時|時間|場所|会場|休廊|休館|入場|備考|助成金|exhibition|venue|dates?|period|hours?|location|admission|schedule)\s*[|｜:：]?/giu,
    ) ?? [];
  if (
    description.length <= 500 &&
    structuredLabels.length >= 2 &&
    !/[。.!?！？]/u.test(description)
  ) {
    warnings.push('structured_fields_only');
  }

  let remainder = normalized;
  for (const structuredValue of structuredValues) {
    remainder = remainder.replaceAll(structuredValue, '');
  }
  remainder = remainder.replace(
    /(?:会期|開催期間|日時|時間|場所|会場|休廊|休館|入場無料?|備考|助成金|exhibition|venue|dates?|period|hours?|location|open|closed|admission|schedule)/giu,
    '',
  );
  if (
    description.length <= 500 &&
    remainder.length <= Math.max(4, Math.floor(normalized.length * 0.08)) &&
    structuredValues.some((item) => normalized.includes(item))
  ) {
    warnings.push('structured_fields_only');
  }

  const dateText = extractFirstDateText(description);
  if (dateText !== 'See source page') {
    const dateRemainder = description
      .replace(dateText, '')
      .replace(
        /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/giu,
        '',
      )
      .replace(/(?:会期|開催期間|日時|時間|休廊|休館|年月日|曜日?)/gu, '')
      .replace(/[\d\s\p{P}\p{S}年月日時分日月火水木金土曜祝]/gu, '');
    if (normalizeDescriptionComparison(dateRemainder).length < 6) warnings.push('date_only');
  }

  if (/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\d{1,2}:\d{2}/iu.test(description)) {
    const hoursRemainder = description
      .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/giu, '')
      .replace(/\d{1,2}:\d{2}/gu, '')
      .replace(
        /(?:hours?|open|closed|last entry|fridays?|saturdays?|sundays?|weekdays?|時間|開館|閉館|入館|最終)/giu,
        '',
      )
      .replace(/[\d\s\p{P}\p{S}年月日時分日月火水木金土曜祝]/gu, '');
    if (normalizeDescriptionComparison(hoursRemainder).length < 10) warnings.push('hours_only');
  }

  if (
    description.length <= 300 &&
    /(?:official (?:web)?site|公式(?:ウェブ)?サイト|(?:サイト|ページ)です[。.]?$)/iu.test(
      description,
    )
  ) {
    warnings.push('site_boilerplate');
  }

  return [...new Set(warnings)];
}

function extractJsonLdEventDescriptions(detailHtml) {
  const descriptions = [];
  const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;

    const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
    if (
      types.some((type) => typeof type === 'string' && /(?:Event|Exhibition)$/i.test(type)) &&
      typeof value.description === 'string'
    ) {
      descriptions.push(value.description);
    }
    Object.values(value).forEach(visit);
  };

  for (const match of String(detailHtml ?? '').matchAll(
    /<script\b[^>]*type=(['"])application\/ld\+json\1[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      visit(JSON.parse(match[2]));
    } catch {
      // Invalid third-party JSON-LD. Continue with visible page content.
    }
  }

  return descriptions;
}

function descriptionMatchesTitle(value, eventData, source) {
  const description = String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase();
  const ignoredTerms = new Set([
    'art',
    'event',
    'exhibition',
    'gallery',
    'museum',
    'special',
    'title',
    '展覧会',
    '展示',
    ...String(source?.name ?? '')
      .normalize('NFKC')
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}]+/u),
  ]);
  const terms = String(eventData?.title ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3 && !/^\d+$/u.test(term) && !ignoredTerms.has(term));

  return terms.some((term) => description.includes(term));
}

function looksLikeDescriptionProse(value) {
  return (
    /\b(?:is|are|was|were|will|presents?|features?|explores?|brings?|gathers?|introduces?|showcases?|examines?|includes?|focuses?|traces?|continues?)\b/iu.test(
      value,
    ) || /(?:です|ます|ました|します|されます|紹介します|開催します|展示します|展覧会)/u.test(value)
  );
}

function extractBodyDescription(html, eventData, source) {
  if (!html) return null;

  const scopedHtml = selectElements(html, 'main, article');
  const fragments = scopedHtml.length ? scopedHtml : [html];
  const paragraphs = fragments
    .flatMap((fragment) => [...fragment.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)])
    .map((match) => cleanDescriptionCandidate(stripTags(match[1])))
    .filter((value) => normalizeDescriptionComparison(value).length >= 20)
    .filter((value, index, all) => all.indexOf(value) === index)
    .filter((value) => descriptionQualityWarnings(value, eventData, source).length === 0)
    .filter(
      (value) =>
        descriptionMatchesTitle(value, eventData, source) || looksLikeDescriptionProse(value),
    )
    .map((value, index) => ({
      value,
      index,
      score:
        Math.min(normalizeDescriptionComparison(value).length, 200) +
        (descriptionMatchesTitle(value, eventData, source) ? 300 : 0) +
        (/[。.!?！？]/u.test(value) ? 50 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .sort((a, b) => a.index - b.index)
    .map((paragraph) => paragraph.value);

  return paragraphs.slice(0, 2).join('\n\n') || null;
}

function resolveEventDescription(eventData, source, page = {}) {
  const html = page.html ?? '';
  const configuredDescription = selectorTextValues(html, selectorsFor(source, 'description'))
    .slice(0, 2)
    .join('\n\n');
  const existingOrigin = eventData?._description_origin ?? 'source_specific_extractor';
  const existingCandidate = { value: eventData?.description, origin: existingOrigin };
  const candidates = [
    { value: configuredDescription, origin: 'configured_selector' },
    ...(existingOrigin === 'source_specific_extractor' ? [existingCandidate] : []),
    { value: extractBodyDescription(page.fitHtml, eventData, source), origin: 'crawl4ai_fit' },
    {
      value: extractBodyDescription(page.cleanedHtml, eventData, source),
      origin: 'crawl4ai_cleaned',
    },
    { value: extractBodyDescription(html, eventData, source), origin: 'page_body' },
    ...extractJsonLdEventDescriptions(html).map((value) => ({ value, origin: 'json_ld' })),
    { value: extractMeta(html, 'og:description'), origin: 'og_description' },
    { value: extractMeta(html, 'description'), origin: 'meta_description' },
    ...(existingOrigin === 'source_specific_extractor' ? [] : [existingCandidate]),
  ]
    .map((candidate) => ({
      ...candidate,
      value: cleanDescriptionCandidate(candidate.value),
    }))
    .filter((candidate, index, all) => {
      if (!candidate.value) return false;
      const normalized = normalizeDescriptionComparison(candidate.value);
      return (
        all.findIndex(
          (item) => item.value && normalizeDescriptionComparison(item.value) === normalized,
        ) === index
      );
    })
    .map((candidate) => ({
      ...candidate,
      warnings: descriptionQualityWarnings(candidate.value, eventData, source),
    }));
  const selected = candidates.find((candidate) => candidate.warnings.length === 0);
  const rejected = candidates.filter((candidate) => candidate.warnings.length > 0);
  const initialWarnings = descriptionQualityWarnings(eventData?.description, eventData, source);

  return {
    ...eventData,
    description: selected?.value ?? null,
    _description_origin: selected?.origin ?? 'missing',
    _description_warnings: selected ? [] : initialWarnings,
    _description_valid: Boolean(selected),
    _description_recovered:
      Boolean(selected) && Boolean(eventData?.description) && initialWarnings.length > 0,
    _description_rejections: rejected.slice(0, 5).map((candidate) => ({
      origin: candidate.origin,
      warnings: candidate.warnings,
    })),
  };
}

function hasValidEventDescription(eventData) {
  return (
    eventData?._description_valid !== false && Boolean(String(eventData?.description ?? '').trim())
  );
}

function withSourceSpecificDescriptionOrigin(eventData) {
  if (!eventData?.description) return eventData;

  return {
    ...eventData,
    _description_origin: 'source_specific_extractor',
  };
}

function extractGenericDescription(detailHtml) {
  const metaDescription =
    extractMeta(detailHtml, 'og:description') ?? extractMeta(detailHtml, 'description');

  if (metaDescription) return stripTags(metaDescription).slice(0, 1200);

  const paragraphs = [...detailHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]))
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter((value) => value.length > 40);

  return paragraphs.slice(0, 2).join('\n\n').slice(0, 1200);
}

export {
  cleanTitleCandidate,
  extractJsonLdEventTitles,
  titleQualityWarnings,
  extractGenericTitleInfo,
  assessEventTitle,
  hasValidEventTitle,
  normalizeDescriptionComparison,
  cleanDescriptionCandidate,
  descriptionQualityWarnings,
  extractJsonLdEventDescriptions,
  descriptionMatchesTitle,
  looksLikeDescriptionProse,
  extractBodyDescription,
  resolveEventDescription,
  hasValidEventDescription,
  withSourceSpecificDescriptionOrigin,
  extractGenericDescription,
};
