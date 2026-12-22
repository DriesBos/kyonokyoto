import 'server-only';

import { dedupeEvents } from '../../../../packages/shared/event-dedupe.mjs';
import { filterEventMediaByMinimumHeight } from '../../../../packages/shared/event-media.mjs';
import {
  activeOrNextScheduleSegment,
  classifyEventTiming,
  eventDisplayGroup,
  eventEndDateOnly,
  eventScheduleSegments,
  isEventWithinDisplayWindow,
  nextRelevantScheduleStartDateOnly,
} from '../../../../packages/shared/event-schedule.mjs';
import {
  assertTaxonomy,
  CATEGORY_DIMENSIONS,
  CATEGORY_REGISTRY,
  FILTER_PLACES,
  FILTER_SUBS,
  FILTER_TYPES,
  filterTagsFor,
  filterToken,
  flattenTaxonomy,
  parseCategoryToken,
} from '../../../../data/categories.mjs';
import hongKongPermanentPayload from '../../../../data/permanent/hong-kong-permanent.json';
import kyotoPermanentPayload from '../../../../data/permanent/kyoto-permanent.json';
import osakaPermanentPayload from '../../../../data/permanent/osaka-permanent.json';
import tokyoPermanentPayload from '../../../../data/permanent/tokyo-permanent.json';
import hongKongSourcesPayload from '../../../../data/sources/hong-kong-sources.json';
import kyotoSourcesPayload from '../../../../data/sources/kyoto-sources.json';
import osakaSourcesPayload from '../../../../data/sources/osaka-sources.json';
import tokyoSourcesPayload from '../../../../data/sources/tokyo-sources.json';
import templeVenueNamesPayload from '../../../../data/temple-venue-names.json';
import venueDescriptionsPayload from '../../../../data/venue-descriptions.json';
import { type AppleCalendarEvent } from './appleCalendar';
import {
  calendarDetailsFor,
  calendarLocationFor,
  googleCalendarUrl,
  mapsUrl,
  safeHttpUrl,
} from './calendar';
import {
  cityConfigFor,
  cityConfigs,
  dateOnlyInTimeZone,
  normalizeCity,
  type AppCity,
} from './cities';
import { CITY_DATA_REVALIDATE_SECONDS, cityCacheTag } from './cdnCache';
import { withEventMediums } from './eventMediums';
import { supabaseEnv } from './env';
import { formatEventDateRange, formatEventScheduleDate } from './eventDates';
import { uiText, type AppLocale } from './i18n';
import {
  type ImageBusyness,
  type ImageConfidence,
  type ImageRating,
  type ImageSubject,
  imageRatingFor,
  isLeftOut,
  rankImages,
} from './imageRanking';
import { sourceSlugForEvent } from './sourceMatching';
import { fetchSourceProfiles, mergeSourceProfiles } from './sourceProfiles';
import { normalizeYouTubeEmbeds, type YouTubeEmbed } from './youtubeEmbed';

type Translation = {
  locale: AppLocale;
  title: string;
  description: string | null;
  venue_name?: string | null;
  date_text?: string | null;
};

type ScheduleSegment = {
  ordinal: number;
  is_all_day: boolean;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  timezone: string;
};

type SourceRelation = { slug: string | null } | { slug: string | null }[] | null;

type EventRow = {
  id: string;
  dedupe_key?: string | null;
  external_id?: string | null;
  event_kind?: 'event' | 'festival' | 'festival_program' | null;
  festival_id?: string | null;
  festival_slug?: string | null;
  source_id: string | null;
  title: string;
  description: string | null;
  categories: string[] | null;
  institution_name: string;
  venue_name: string | null;
  address_text: string | null;
  directions_query: string | null;
  lat: number | null;
  lng: number | null;
  date_text: string;
  is_all_day: boolean | null;
  start_date: string | null;
  end_date: string | null;
  calendar_starts_at: string | null;
  calendar_ends_at: string | null;
  schedule_type: string;
  occurrence_dates: string[] | null;
  primary_image_url: string | null;
  image_urls: string[] | null;
  image_metadata:
    | {
        url: string;
        width: number | null;
        height: number | null;
        landing_ok?: boolean;
        image_subject?: ImageSubject | null;
        image_busyness?: ImageBusyness | null;
        image_score?: number | null;
        image_confidence?: ImageConfidence | null;
        // the two landing files of a landing_slider event's landing image (crawler landing-media)
        landing_desktop?: string;
        landing_mobile?: string;
      }[]
    | null;
  source_url: string;
  sources: SourceRelation;
  updated_at: string | null;
  schedule_segments: ScheduleSegment[] | null;
  event_translations: Translation[] | null;
};

type Taxonomy = {
  venue_category?: string[];
  display_category?: string[];
  event_category?: string[];
  collection?: string[];
};

type SourceConfig = {
  slug: string;
  name: string;
  source_kind?: 'venue' | 'aggregator';
  names?: Partial<Record<AppLocale, string>>;
  taxonomy?: Taxonomy;
  landing_slider?: boolean;
  // the venue's Instagram handle, used in Instagram post captions (lib/socialPosts.ts)
  instagram?: string;
  map_visibility?: boolean;
  is_active?: boolean;
  beta?: boolean;
  base_url?: string;
  start_urls?: string[];
  allowed_domains?: string[];
  event_page_patterns?: string[];
  address_text?: string;
  directions_query?: string;
  lat?: number;
  lng?: number;
  image_urls?: string[];
  primary_image_url?: string | null;
  venue_locations?: {
    name?: string;
    // Optional per-locale display names (map labels); name is used when absent.
    names?: Partial<Record<AppLocale, string>>;
    match?: string[];
    address_text?: string;
    directions_query?: string;
    lat?: number;
    lng?: number;
  }[];
  festival?: {
    image_urls?: string[];
    primary_image_url?: string | null;
  };
};

// YYYY-MM-DD plus whole days (UTC arithmetic, so no time zone shifts).
const addDaysDateOnly = (dateOnly: string, days: number) => {
  const date = new Date(`${dateOnly}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export type CityEvent = {
  id: string;
  group: 'ongoing' | 'upcoming' | 'permanent';
  sourceSlug: string | null;
  // Beta sources only reach dev builds, where their cards render dimmed.
  beta: boolean;
  landingEligible: boolean;
  // the venue's Instagram handle from the source config, for Instagram captions
  venueInstagram?: string | null;
  mapVisible: boolean;
  categories: string[];
  // Visitor filter tokens (data/categories.mjs filterTagsFor): type:, sub:, place:.
  filterTags?: string[];
  // Ongoing and closing within the next 7 days (the "ending soon!" filter).
  endsSoon?: boolean;
  // Upcoming and starting within the next 7 days (the "Opening soon" pill). Never overlaps endsSoon.
  startsSoon?: boolean;
  date: string;
  institution: string;
  venue: string | null;
  // Name on the venue's map marker label (localized; see sourceTruth).
  mapLabel?: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  imageWidth: number | null;
  imageHeight: number | null;
  // Ranked best first (lib/imageRanking.ts). landingOk: the crawler's image check verdict (no
  // flyers or overlaid text), subject/busyness/score its tags; null = unchecked.
  images: {
    url: string;
    width: number | null;
    height: number | null;
    landingOk?: boolean | null;
    subject?: ImageSubject | null;
    busyness?: ImageBusyness | null;
    score?: number | null;
    confidence?: ImageConfidence | null;
    rating?: ImageRating;
    landingDesktop?: string | null;
    landingMobile?: string | null;
  }[];
  sourceUrl: string | null;
  mapsUrl: string;
  googleCalendarUrl: string | null;
  appleCalendar: AppleCalendarEvent | null;
  mediaEmbeds: YouTubeEmbed[];
  addressText: string | null;
  directionsQuery: string | null;
  calendarStartsAt: string | null;
  calendarEndsAt: string | null;
  isAllDay: boolean | null;
  lat: number | null;
  lng: number | null;
  eventKind?: 'event' | 'festival' | 'festival_program';
  festival?: { title: string; slug: string; year: string | null } | null;
  // Set when the card's institution has its own venue page (lib/venueRoutes.ts).
  venueSlug?: string | null;
};

export type FestivalDetail = {
  festival: {
    id: string;
    name: string;
    year: string | null;
    title: string;
    description: string | null;
    date: string;
    // ISO dates for structured data.
    startDate: string | null;
    endDate: string | null;
    venue: string | null;
    addressText: string | null;
    sourceUrl: string | null;
    slug: string;
    images: { url: string; width: number | null; height: number | null }[];
    googleCalendarUrl: string | null;
    appleCalendar: AppleCalendarEvent | null;
  };
};

export type CategoryOption = {
  slug: string;
  label: string;
  dimension: keyof Taxonomy;
};

export type MapSource = {
  id: string;
  sourceSlug: string;
  name: string;
  lat: number;
  lng: number;
};

const EVENT_SELECT = [
  'id',
  'dedupe_key',
  'external_id',
  'source_id',
  'event_kind',
  'festival_id',
  'festival_slug',
  'is_all_day',
  'title',
  'description',
  'categories',
  'institution_name',
  'venue_name',
  'address_text',
  'directions_query',
  'lat',
  'lng',
  'date_text',
  'start_date',
  'end_date',
  'calendar_starts_at',
  'calendar_ends_at',
  'schedule_type',
  'occurrence_dates',
  'primary_image_url',
  'image_urls',
  'image_metadata',
  'source_url',
  'sources(slug)',
  'updated_at',
  'schedule_segments:event_schedule_segments(ordinal,is_all_day,start_date,end_date,starts_at,ends_at,timezone)',
  'event_translations(locale,title,description,venue_name,date_text)',
].join(',');

const sourcesByCity = {
  kyoto: kyotoSourcesPayload.sources,
  osaka: osakaSourcesPayload.sources,
  tokyo: tokyoSourcesPayload.sources,
  'hong-kong': hongKongSourcesPayload.sources,
} as unknown as Record<AppCity, SourceConfig[]>;

const permanentByCity = {
  kyoto: kyotoPermanentPayload.items,
  osaka: osakaPermanentPayload.items,
  tokyo: tokyoPermanentPayload.items,
  'hong-kong': hongKongPermanentPayload.items,
} as unknown as Record<AppCity, PermanentItem[]>;

const normalizedText = (value: unknown) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const localized = (
  values: Partial<Record<AppLocale, string>> | undefined,
  locale: AppLocale,
  fallback: string,
) => values?.[locale] || values?.en || values?.ja || fallback;
// Curated English names for Japanese aggregator venues (temples, shrines, palaces).
const templeVenueNames = templeVenueNamesPayload as Record<string, string>;
// Written venue introductions, keyed by source slug (data/venue-descriptions.json).
const venueDescriptions = venueDescriptionsPayload as Record<
  string,
  Partial<Record<AppLocale, string>>
>;
// Lookup ignores width and spacing differences (full-width spaces, "大徳寺 総見院" vs "大徳寺総見院").
const venueNameKey = (name: string) => name.normalize('NFKC').replace(/\s+/g, '');
const templeVenueNamesByKey = new Map(
  Object.entries(templeVenueNames).map(([ja, en]) => [venueNameKey(ja), en]),
);
function localizedVenueName(name: string, locale: AppLocale): string;
function localizedVenueName(name: string | null | undefined, locale: AppLocale): string | null;
function localizedVenueName(name: string | null | undefined, locale: AppLocale) {
  if (!name || locale !== 'en') return name ?? null;
  return templeVenueNames[name.trim()] ?? templeVenueNamesByKey.get(venueNameKey(name)) ?? name;
}
// Older crawls stored temple/shrine venue tags; both now display as historic site.
const legacyCategoryAliases: Record<string, string> = {
  'venue_category:temple': 'venue_category:historic-site',
  'venue_category:shrine': 'venue_category:historic-site',
};
// Category tokens carry their dimension (venue_category:fair vs event_category:fair), matching
// data/categories.mjs and apps/web, so filters never mix up dimensions that share a word.
const taxonomyCategories = (taxonomy: Taxonomy | undefined, owner: string): string[] =>
  taxonomy ? flattenTaxonomy(assertTaxonomy(taxonomy, owner)) : [];

const coordinatePair = (lat: unknown, lng: unknown) => {
  if (
    lat === null ||
    lat === undefined ||
    lat === '' ||
    lng === null ||
    lng === undefined ||
    lng === ''
  )
    return null;
  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  return Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180 &&
    (parsedLat !== 0 || parsedLng !== 0)
    ? { lat: parsedLat, lng: parsedLng }
    : null;
};

// Festival programmes take place at venues of their own, often one of our sources: label the pin
// with that source's name (in the page's language) instead of the scraped, often Japanese, one.
// Matches a source name inside the event's venue text first, then a pin within ~40 m.
const NEAR_DEGREES = 0.0004;
const knownVenueName = (
  event: Pick<EventRow, 'venue_name' | 'institution_name' | 'address_text' | 'lat' | 'lng'>,
  sources: SourceConfig[],
  locale: AppLocale,
) => {
  const venueSources = sources.filter(
    (source) => source.source_kind !== 'aggregator' && !source.festival,
  );
  const eventText = [event.venue_name, event.institution_name, event.address_text]
    .map(normalizedText)
    .filter(Boolean)
    .join(' ');
  const byName = eventText
    ? venueSources.find((source) =>
        [source.name, ...Object.values(source.names ?? {})]
          .map(normalizedText)
          .some((name) => name.length >= 3 && eventText.includes(name)),
      )
    : undefined;
  const pin = coordinatePair(event.lat, event.lng);
  const byPin =
    byName ??
    (pin
      ? venueSources.find((source) => {
          const place = coordinatePair(source.lat, source.lng);
          return (
            place &&
            Math.abs(place.lat - pin.lat) < NEAR_DEGREES &&
            Math.abs(place.lng - pin.lng) < NEAR_DEGREES
          );
        })
      : undefined);
  return byPin
    ? localized(byPin.names, locale, byPin.name)
    : localizedVenueName(event.venue_name, locale);
};

const showBeta = () =>
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_BETA_QA === '1';

// Supabase source profiles (synced each crawl) over the source JSON bundled at build.
const activeSourcesFor = async (city: AppCity) =>
  mergeSourceProfiles(sourcesByCity[city], await fetchSourceProfiles(city)).filter(
    (source) => source.is_active !== false,
  );

const sourceTruth = (
  event: Pick<
    EventRow,
    | 'sources'
    | 'source_id'
    | 'source_url'
    | 'event_kind'
    | 'institution_name'
    | 'venue_name'
    | 'address_text'
    | 'directions_query'
    | 'lat'
    | 'lng'
    | 'title'
    | 'categories'
  >,
  sources: SourceConfig[],
  locale: AppLocale,
  preferredSourceSlug?: string | null,
) => {
  const slug =
    preferredSourceSlug && sources.some((source) => source.slug === preferredSourceSlug)
      ? preferredSourceSlug
      : sourceSlugForEvent(event, sources);
  const source = slug ? sources.find((candidate) => candidate.slug === slug) : undefined;
  if (source?.source_kind === 'aggregator') {
    const eventCategories = [
      ...new Set(
        (event.categories ?? [])
          .map((category) => legacyCategoryAliases[category] ?? category)
          .filter((category) => typeof category === 'string' && parseCategoryToken(category)),
      ),
    ];
    return {
      slug,
      source,
      institution: localizedVenueName(event.institution_name, locale),
      venue: localizedVenueName(event.venue_name, locale),
      mapLabel:
        localizedVenueName(event.venue_name, locale) ??
        localizedVenueName(event.institution_name, locale),
      addressText: event.address_text,
      directionsQuery: event.directions_query ?? event.address_text,
      categories: eventCategories.length
        ? eventCategories
        : taxonomyCategories(source.taxonomy, source.slug),
      lat: coordinatePair(event.lat, event.lng)?.lat ?? null,
      lng: coordinatePair(event.lat, event.lng)?.lng ?? null,
    };
  }
  const eventText = [
    event.venue_name,
    event.address_text,
    event.directions_query,
    event.source_url,
    event.institution_name,
    event.title,
  ]
    .map(normalizedText)
    .filter(Boolean)
    .join(' ');
  const eventCoordinates = coordinatePair(event.lat, event.lng);
  const venue =
    source?.venue_locations?.find((location) =>
      (location.match ?? [location.name ?? ''])
        .map(normalizedText)
        .filter(Boolean)
        .some((match) => eventText.includes(match)),
    ) ??
    source?.venue_locations?.find((location) => {
      const pair = coordinatePair(location.lat, location.lng);
      return (
        eventCoordinates &&
        pair &&
        eventCoordinates.lat === pair.lat &&
        eventCoordinates.lng === pair.lng
      );
    });
  const pair = coordinatePair(
    event.event_kind === 'festival_program' ? event.lat : (venue?.lat ?? source?.lat ?? event.lat),
    event.event_kind === 'festival_program' ? event.lng : (venue?.lng ?? source?.lng ?? event.lng),
  );
  const addressText =
    (event.event_kind === 'festival_program'
      ? (event.address_text ?? venue?.address_text ?? source?.address_text)
      : (venue?.address_text ?? source?.address_text ?? event.address_text)) ?? null;
  return {
    slug,
    source,
    institution: source ? localized(source.names, locale, source.name) : event.institution_name,
    venue: venue?.name ?? event.venue_name,
    // The marker sits on the source's (or its configured venue's) location, so it is named after
    // that place in the page's language, never the scraped venue_name (often Japanese on EN).
    mapLabel:
      event.event_kind === 'festival_program'
        ? knownVenueName(event, sources, locale)
        : venue
          ? localized(venue.names, locale, venue.name ?? '') || null
          : source
            ? localized(source.names, locale, source.name)
            : null,
    addressText,
    directionsQuery:
      (event.event_kind === 'festival_program'
        ? (event.directions_query ??
          venue?.directions_query ??
          source?.directions_query ??
          addressText)
        : (venue?.directions_query ??
          source?.directions_query ??
          event.directions_query ??
          addressText)) ?? null,
    categories: source
      ? withEventMediums(taxonomyCategories(source.taxonomy, source.slug), event.categories)
      : [...new Set((event.categories ?? []).map(normalizedText).filter(Boolean))],
    lat: pair?.lat ?? null,
    lng: pair?.lng ?? null,
  };
};

// keepLeftOut: /dev/images/ also lists images rated -2 so they can be re-rated.
const imageRecords = (
  event: Pick<EventRow, 'image_urls' | 'primary_image_url' | 'image_metadata'>,
  limit = 3,
  { keepLeftOut = false } = {},
) => {
  const urls = [...new Set((event.image_urls ?? []).filter(Boolean))].slice(0, limit);
  const display = urls.length ? urls : event.primary_image_url ? [event.primary_image_url] : [];
  const records = rankImages(
    display.map((url) => {
      const metadata = event.image_metadata?.find((image) => image.url === url) ?? null;
      return {
        url,
        width: metadata?.width ?? null,
        height: metadata?.height ?? null,
        landingOk: typeof metadata?.landing_ok === 'boolean' ? metadata.landing_ok : null,
        subject: metadata?.image_subject ?? null,
        busyness: metadata?.image_busyness ?? null,
        score: typeof metadata?.image_score === 'number' ? metadata.image_score : null,
        confidence: metadata?.image_confidence ?? null,
        rating: imageRatingFor(url),
        landingDesktop: metadata?.landing_desktop ?? null,
        landingMobile: metadata?.landing_mobile ?? null,
      };
    }),
  );
  if (keepLeftOut) return records;
  // -2 images never show, except that an event whose images are all -2 keeps its best one so the
  // card still has an image (the landing skips it: blocksLanding drops rating -2).
  const kept = records.filter((image) => !isLeftOut(image));
  return kept.length ? kept : records.slice(0, 1);
};

const withConfiguredMedia = (event: EventRow, sources: SourceConfig[]): EventRow => {
  const slug = sourceSlugForEvent(event, sources);
  const source = sources.find((candidate) => candidate.slug === slug);
  const sourceImageUrls = [...(source?.image_urls ?? []), source?.primary_image_url].filter(
    (url, index, urls): url is string => Boolean(url) && urls.indexOf(url) === index,
  );
  if (sourceImageUrls.length) {
    return {
      ...event,
      primary_image_url: sourceImageUrls[0],
      image_urls: sourceImageUrls,
      image_metadata: null,
    };
  }
  const festivalImageUrls = [
    ...(source?.festival?.image_urls ?? []),
    source?.festival?.primary_image_url,
  ].filter((url, index, urls): url is string => Boolean(url) && urls.indexOf(url) === index);
  return event.event_kind === 'festival' && festivalImageUrls.length
    ? {
        ...event,
        primary_image_url: festivalImageUrls[0],
        image_urls: festivalImageUrls,
        image_metadata: null,
      }
    : event;
};

type CalendarInput = {
  title: string;
  description: string | null;
  institution: string;
  venue: string | null;
  addressText: string | null;
  directionsQuery: string | null;
  calendarStartsAt: string | null;
  calendarEndsAt: string | null;
  isAllDay: boolean | null;
  schedule_segments?: unknown[] | null;
};

const calendarFor = (event: CalendarInput) =>
  event.calendarStartsAt && event.calendarEndsAt && event.isAllDay !== null
    ? {
        title: event.title,
        details: calendarDetailsFor(event),
        location: calendarLocationFor(event),
        start: event.calendarStartsAt,
        end: event.calendarEndsAt,
        isAllDay: event.isAllDay,
      }
    : null;

const translationFor = (event: EventRow, locale: AppLocale) =>
  event.event_translations?.find((translation) => translation.locale === locale) ??
  event.event_translations?.find((translation) => translation.locale === 'en') ??
  event.event_translations?.find((translation) => translation.locale === 'ja') ??
  null;

export async function fetchCityEvents({
  city,
  locale,
  keepLeftOutImages = false,
}: {
  city: AppCity;
  locale: AppLocale;
  keepLeftOutImages?: boolean;
}): Promise<CityEvent[]> {
  const { url, key } = supabaseEnv();
  if (!url || !key) throw new Error('Missing Supabase public environment variables');

  const today = dateOnlyInTimeZone(new Date(), cityConfigFor(city)?.timeZone ?? 'Asia/Tokyo');
  const endpoint = new URL('/rest/v1/events', url);
  endpoint.search = new URLSearchParams({
    select: EVENT_SELECT,
    status: 'eq.published',
    city: `eq.${city}`,
    // end_date is the schedule envelope, so rows that ended before today can never display.
    or: `(end_date.is.null,end_date.gte.${today})`,
  }).toString();
  // events and source profiles in parallel (cold renders and revalidations wait for both)
  const [response, sources] = await Promise.all([
    fetch(endpoint, {
      headers: { apikey: key },
      next: { revalidate: CITY_DATA_REVALIDATE_SECONDS, tags: [cityCacheTag(city)] },
    }),
    activeSourcesFor(city),
  ]);
  if (!response.ok) throw new Error(`Supabase events request failed: ${response.status}`);

  const visibleSource = (slug: string | null) => {
    const source = sources.find((candidate) => candidate.slug === slug);
    return Boolean(source && (showBeta() || !source.beta));
  };

  const rows = (await response.json()) as EventRow[];
  const events = dedupeEvents(
    rows.filter(
      (event) =>
        event.event_kind !== 'festival_program' &&
        visibleSource(sourceSlugForEvent(event, sources)),
    ),
  )
    .map((event) => withConfiguredMedia(event, sources))
    .map((event) => filterEventMediaByMinimumHeight(event) as EventRow)
    .filter(
      (event) =>
        ['ongoing', 'upcoming'].includes(classifyEventTiming(event, today)) &&
        isEventWithinDisplayWindow(event, today),
    )
    .sort((left, right) =>
      (nextRelevantScheduleStartDateOnly(left, today) ?? '9999-12-31').localeCompare(
        nextRelevantScheduleStartDateOnly(right, today) ?? '9999-12-31',
      ),
    )
    .map((event): CityEvent => {
      const translation = translationFor(event, locale);
      const title = translation?.title || event.title;
      const description = translation?.description ?? event.description;
      const truth = sourceTruth({ ...event, title }, sources, locale);
      const images = imageRecords(event, 3, { keepLeftOut: keepLeftOutImages });
      const segments = eventScheduleSegments(event);
      const selected = activeOrNextScheduleSegment(event, today);
      const hasCanonical = Array.isArray(event.schedule_segments) && segments.length > 0;
      const calendarStartsAt = hasCanonical
        ? selected?.is_all_day
          ? selected.start_date
          : selected?.starts_at
        : (event.calendar_starts_at ?? event.start_date);
      const calendarEndsAt = hasCanonical
        ? selected?.is_all_day
          ? selected.end_date
          : selected?.ends_at
        : (event.calendar_ends_at ?? event.end_date ?? event.start_date);
      const isAllDay = selected?.is_all_day ?? event.is_all_day;
      const enriched = {
        ...event,
        calendar_starts_at: calendarStartsAt,
        calendar_ends_at: calendarEndsAt,
        is_all_day: isAllDay,
      };
      const timing = classifyEventTiming(enriched, today);
      const group = eventDisplayGroup({ ...enriched, timing }, today);
      const endDate = eventEndDateOnly(event);
      const translatedDate = translation?.date_text || event.date_text;
      const date = formatEventScheduleDate(event, today, translatedDate, locale);
      const venue = translation?.venue_name ?? truth.venue;
      const calendarInput: CalendarInput = {
        title,
        description,
        institution: truth.institution,
        venue,
        addressText: truth.addressText,
        directionsQuery: truth.directionsQuery,
        calendarStartsAt: calendarStartsAt ?? null,
        calendarEndsAt: calendarEndsAt ?? null,
        isAllDay: isAllDay ?? null,
        schedule_segments: event.schedule_segments,
      };
      const appleCalendar = calendarFor(calendarInput);
      return {
        id: event.id,
        group,
        sourceSlug: truth.slug,
        beta: Boolean(truth.source?.beta),
        landingEligible: Boolean(truth.source?.landing_slider),
        venueInstagram: truth.source?.instagram ?? null,
        mapVisible: event.event_kind !== 'festival' && truth.source?.map_visibility !== false,
        categories: truth.categories,
        filterTags: filterTagsFor(truth.categories, {
          venueNames: [event.venue_name, event.institution_name, venue, truth.institution],
        }),
        endsSoon: group === 'ongoing' && Boolean(endDate) && endDate <= addDaysDateOnly(today, 6),
        // Date-only in the city's time zone, so ISR (5 min) can only lag the flip by one revalidation.
        startsSoon:
          group === 'upcoming' &&
          (nextRelevantScheduleStartDateOnly(enriched, today) ?? '9999-12-31') <=
            addDaysDateOnly(today, 7),
        date,
        institution: truth.institution,
        venue,
        // Festival programmes pin each event at its own venue; everything else at the source's.
        mapLabel:
          (event.event_kind === 'festival_program'
            ? truth.mapLabel !== event.venue_name
              ? truth.mapLabel
              : venue
            : truth.mapLabel) ??
          venue ??
          truth.institution,
        title,
        description,
        imageUrl: images[0]?.url ?? null,
        imageUrls: images.map((image) => image.url),
        imageWidth: images[0]?.width ?? null,
        imageHeight: images[0]?.height ?? null,
        images,
        sourceUrl: safeHttpUrl(event.source_url),
        mapsUrl: event.event_kind === 'festival' ? '' : mapsUrl(calendarInput),
        googleCalendarUrl: appleCalendar ? googleCalendarUrl(calendarInput, today) : null,
        appleCalendar,
        mediaEmbeds: [],
        addressText: truth.addressText,
        directionsQuery: truth.directionsQuery,
        calendarStartsAt: calendarStartsAt ?? null,
        calendarEndsAt: calendarEndsAt ?? null,
        isAllDay: isAllDay ?? null,
        lat: truth.lat,
        lng: truth.lng,
        eventKind: event.event_kind === 'festival' ? 'festival' : 'event',
        festival:
          event.event_kind === 'festival' && event.festival_slug
            ? festivalLinkFor(event, sources, locale)
            : null,
        venueSlug: event.event_kind === 'festival' ? null : venueSlugFor(sources, truth.slug),
      };
    });

  const permanent = permanentEventsFor({ city, locale, sources });
  return [
    ...events.filter((event) => event.group === 'ongoing'),
    ...events.filter((event) => event.group === 'upcoming'),
    ...events.filter((event) => event.group === 'permanent'),
    ...permanent,
  ];
}

const festivalLinkFor = (festival: EventRow, sources: SourceConfig[], locale: AppLocale) => {
  const translated = translationFor(festival, locale);
  const source = sources.find(
    (candidate) => candidate.slug === sourceSlugForEvent(festival, sources),
  );
  const year =
    festival.external_id?.match(/20\d{2}/)?.[0] ??
    festival.start_date?.slice(0, 4) ??
    festival.calendar_starts_at?.slice(0, 4) ??
    null;
  return {
    title: (source?.names?.[locale] || source?.name || translated?.title || festival.title).replace(
      /\s+20\d{2}\s*$/,
      '',
    ),
    slug: festival.festival_slug ?? '',
    year,
  };
};

export async function fetchFestivalDetail({
  city,
  locale,
  slug,
}: {
  city: AppCity;
  locale: AppLocale;
  slug: string;
}): Promise<FestivalDetail | null> {
  const { url, key } = supabaseEnv();
  if (!url || !key) throw new Error('Missing Supabase public environment variables');

  const endpoint = new URL('/rest/v1/events', url);
  endpoint.search = new URLSearchParams({
    select: EVENT_SELECT,
    status: 'eq.published',
    city: `eq.${city}`,
    festival_slug: `eq.${slug}`,
    event_kind: 'eq.festival',
    limit: '1',
  }).toString();
  const [response, sources] = await Promise.all([
    fetch(endpoint, {
      headers: { apikey: key },
      next: { revalidate: CITY_DATA_REVALIDATE_SECONDS, tags: [cityCacheTag(city)] },
    }),
    activeSourcesFor(city),
  ]);
  if (!response.ok) throw new Error(`Supabase festival request failed: ${response.status}`);
  const [festival] = (await response.json()) as EventRow[];
  if (!festival) return null;

  const sourceSlug = sourceSlugForEvent(festival, sources);
  const source = sources.find((candidate) => candidate.slug === sourceSlug);
  if (!source || (!showBeta() && source.beta)) return null;

  const festivalWithMedia = withConfiguredMedia(festival, sources);
  const localized = translationFor(festivalWithMedia, locale);
  const title = localized?.title || festival.title;
  const description = localized?.description ?? festival.description;
  const images = imageRecords(filterEventMediaByMinimumHeight(festivalWithMedia) as EventRow, 5);
  const year =
    festival.external_id?.match(/20\d{2}/)?.[0] ??
    festival.start_date?.slice(0, 4) ??
    festival.calendar_starts_at?.slice(0, 4) ??
    null;
  const festivalName = (source?.names?.[locale] || source?.name || title).replace(
    /\s+20\d{2}\s*$/,
    '',
  );
  const calendarInput: CalendarInput = {
    title,
    description,
    institution: festivalName,
    venue: localized?.venue_name ?? festival.venue_name,
    addressText: festival.address_text,
    directionsQuery: festival.directions_query,
    calendarStartsAt: festival.is_all_day
      ? (festival.start_date ?? festival.calendar_starts_at)
      : (festival.calendar_starts_at ?? festival.start_date),
    calendarEndsAt: festival.is_all_day
      ? (festival.end_date ?? festival.calendar_ends_at ?? festival.start_date)
      : (festival.calendar_ends_at ?? festival.end_date ?? festival.start_date),
    isAllDay: festival.is_all_day,
    schedule_segments: festival.schedule_segments,
  };
  const appleCalendar = calendarFor(calendarInput);
  const parentDate = formatEventDateRange(
    festival.start_date,
    festival.end_date,
    localized?.date_text || festival.date_text,
    locale,
  );
  return {
    festival: {
      id: festival.id,
      name: festivalName,
      year,
      title,
      description,
      date: parentDate,
      startDate: festival.start_date,
      endDate: festival.end_date,
      venue: calendarInput.venue,
      addressText: festival.address_text,
      sourceUrl: safeHttpUrl(festival.source_url),
      slug: festival.festival_slug ?? slug,
      images,
      googleCalendarUrl: appleCalendar ? googleCalendarUrl(calendarInput) : null,
      appleCalendar,
    },
  };
}

type PermanentItem = {
  slug: string;
  cadence?: 'permanent' | 'occasional';
  name?: string;
  names?: Partial<Record<AppLocale, string>>;
  base_url?: string;
  taxonomy?: Taxonomy;
  address_text?: string;
  directions_query?: string;
  lat?: number;
  lng?: number;
  is_active?: boolean;
  beta?: boolean;
  urls?: Partial<Record<AppLocale, string>>;
  description?: Partial<Record<AppLocale, string>> | string | null;
  image_urls?: string[];
  primary_image_url?: string | null;
  media_embeds?: unknown;
};

// A venue page exists for every visible source that is one venue (aggregators list many venues).
const venueSourceFor = (sources: SourceConfig[], slug: string | null | undefined) => {
  const source = slug ? sources.find((candidate) => candidate.slug === slug) : undefined;
  return source && source.source_kind !== 'aggregator' && (showBeta() || !source.beta)
    ? source
    : undefined;
};
const venueSlugFor = (sources: SourceConfig[], slug: string | null | undefined) =>
  venueSourceFor(sources, slug)?.slug ?? null;

const permanentEventsFor = ({
  city,
  locale,
  sources,
}: {
  city: AppCity;
  locale: AppLocale;
  sources: SourceConfig[];
}): CityEvent[] =>
  permanentByCity[city]
    .filter((item) => item.is_active !== false && (showBeta() || !item.beta))
    .flatMap((item) => {
      const source = sources.find((candidate) => candidate.slug === item.slug);
      const institution = localized(
        source?.names ?? item.names,
        locale,
        source?.name ?? item.name ?? '',
      );
      const sourceUrl = safeHttpUrl(
        item.urls?.[locale] ??
          item.urls?.en ??
          item.urls?.ja ??
          item.base_url ??
          source?.base_url ??
          null,
      );
      if (!institution || !sourceUrl) return [];
      const imageUrls =
        item.image_urls?.filter(Boolean).slice(0, 3) ??
        (item.primary_image_url ? [item.primary_image_url] : []);
      const images = imageUrls.map((url) => ({ url, width: null, height: null }));
      const addressText = source?.address_text ?? item.address_text ?? null;
      const directionsQuery = source?.directions_query ?? item.directions_query ?? null;
      const pair = coordinatePair(source?.lat ?? item.lat, source?.lng ?? item.lng);
      const description =
        typeof item.description === 'string'
          ? item.description
          : (item.description?.[locale] ?? item.description?.en ?? item.description?.ja ?? null);
      return [
        {
          id: `${item.cadence ?? 'permanent'}:${item.slug}`,
          group: 'permanent' as const,
          sourceSlug: item.slug,
          beta: Boolean(item.beta || source?.beta),
          landingEligible: false,
          mapVisible: source?.map_visibility !== false,
          categories: taxonomyCategories(item.taxonomy ?? source?.taxonomy, item.slug),
          filterTags: filterTagsFor(
            taxonomyCategories(item.taxonomy ?? source?.taxonomy, item.slug),
            { venueNames: [institution] },
          ),
          date: locale === 'ja' ? 'あわせて' : 'also visit',
          institution,
          venue: null,
          title: institution,
          description,
          imageUrl: images[0]?.url ?? null,
          imageUrls,
          imageWidth: null,
          imageHeight: null,
          images,
          sourceUrl,
          mapsUrl: mapsUrl({ institution, venue: null, addressText, directionsQuery }),
          googleCalendarUrl: null,
          appleCalendar: null,
          mediaEmbeds: normalizeYouTubeEmbeds(item.media_embeds),
          addressText,
          directionsQuery,
          calendarStartsAt: null,
          calendarEndsAt: null,
          isAllDay: null,
          lat: pair?.lat ?? null,
          lng: pair?.lng ?? null,
          venueSlug: venueSlugFor(sources, item.slug),
        },
      ];
    });

const localizedCategoryLabels: Record<string, (locale: AppLocale) => string> = {
  'temples-gardens': (locale) => uiText[locale].templesGardens,
  'historic-site': (locale) => uiText[locale].historicSite,
  garden: (locale) => uiText[locale].garden,
};

const categoryLabel = (value: string, locale: AppLocale) =>
  localizedCategoryLabels[value]
    ? localizedCategoryLabels[value](locale)
    : value
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map((word) => word[0]?.toUpperCase() + word.slice(1))
        .join(' ');

const registryIndex = (dimension: keyof Taxonomy, category: string) =>
  (CATEGORY_REGISTRY[dimension] as readonly string[]).indexOf(category);

// Published festivals from visible sources, for the sitemap (same rule as fetchFestivalDetail).
export async function fetchFestivalSlugs(): Promise<{ city: AppCity; slug: string }[]> {
  const { url, key } = supabaseEnv();
  if (!url || !key) throw new Error('Missing Supabase public environment variables');

  const endpoint = new URL('/rest/v1/events', url);
  endpoint.search = new URLSearchParams({
    select: 'city,festival_slug,source_id,source_url,sources(slug)',
    status: 'eq.published',
    event_kind: 'eq.festival',
    festival_slug: 'not.is.null',
  }).toString();
  const response = await fetch(endpoint, {
    headers: { apikey: key },
    next: { revalidate: 3600, tags: cityConfigs.map(({ slug }) => cityCacheTag(slug)) },
  });
  if (!response.ok) throw new Error(`Supabase festival list request failed: ${response.status}`);
  const rows = (await response.json()) as (Pick<
    EventRow,
    'source_id' | 'source_url' | 'sources'
  > & {
    city: string;
    festival_slug: string;
  })[];

  const sourcesByCityNow = Object.fromEntries(
    await Promise.all(
      cityConfigs.map(async ({ slug }) => [slug, await activeSourcesFor(slug)] as const),
    ),
  ) as Record<AppCity, SourceConfig[]>;
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const city = normalizeCity(row.city);
    if (!city || city !== row.city) return [];
    const sources = sourcesByCityNow[city];
    const source = sources.find(({ slug }) => slug === sourceSlugForEvent(row, sources));
    const key = `${city}/${row.festival_slug}`;
    if (!source || (!showBeta() && source.beta) || seen.has(key)) return [];
    seen.add(key);
    return [{ city, slug: row.festival_slug }];
  });
}

// Venue pages list a venue's own taxonomy tags.
export function categoriesForEvents(
  events: CityEvent[],
  locale: AppLocale = 'en',
): CategoryOption[] {
  const options = new Map<string, CategoryOption & { category: string }>();
  events
    .flatMap((event) => event.categories)
    .forEach((token) => {
      const parsed = parseCategoryToken(token);
      // The temples-gardens collection stays an internal marker; venue tags cover it in filters.
      if (!parsed || parsed.dimension === 'collection' || options.has(token)) return;
      options.set(token, {
        slug: token,
        label: categoryLabel(parsed.category, locale),
        dimension: parsed.dimension as keyof Taxonomy,
        category: parsed.category,
      });
    });
  return [...options.values()]
    .sort(
      (left, right) =>
        CATEGORY_DIMENSIONS.indexOf(left.dimension) -
          CATEGORY_DIMENSIONS.indexOf(right.dimension) ||
        registryIndex(left.dimension, left.category) -
          registryIndex(right.dimension, right.category),
    )
    .map(({ category: _category, ...option }) => option);
}

export type FilterTiming = 'ending' | 'ongoing' | 'upcoming' | 'permanent';
export type FilterOptions = {
  timings: FilterTiming[];
  types: string[];
  // Types every event on the page has: their button is hidden (it would filter nothing), but
  // their sub-picks always show.
  openTypes: string[];
  subs: Record<string, string[]>;
  places: string[];
};

const timingMatches = (event: CityEvent, timing: FilterTiming) =>
  timing === 'ending' ? Boolean(event.endsSoon) : event.group === timing;

// Header filter options for the events on this page. An option only shows when it would change
// what is visible: some events in its scope have it, but not all of them.
export function filterOptionsForEvents(events: CityEvent[]): FilterOptions {
  const useful = <T extends string>(
    scope: CityEvent[],
    values: readonly T[],
    has: (event: CityEvent, value: T) => boolean,
  ) =>
    values.filter((value) => {
      const count = scope.filter((event) => has(event, value)).length;
      return count > 0 && count < scope.length;
    });
  const tags = new Map(events.map((event) => [event, new Set(event.filterTags ?? [])]));
  const hasTag = (event: CityEvent, tag: string) => Boolean(tags.get(event)?.has(tag));
  const presentTypes = FILTER_TYPES.filter((type) =>
    events.some((event) => hasTag(event, filterToken.type(type))),
  );
  const types = useful(events, presentTypes, (event, type) =>
    hasTag(event, filterToken.type(type)),
  );
  const openTypes = presentTypes.filter((type) => !types.includes(type));
  const subs = Object.fromEntries(
    Object.entries(FILTER_SUBS)
      .map(([type, values]) => {
        const scope = events.filter((event) => hasTag(event, filterToken.type(type)));
        return [
          type,
          useful(scope, values, (event, sub) => hasTag(event, filterToken.sub(type, sub))),
        ];
      })
      .filter(([, values]) => values.length > 0),
  );
  return {
    timings: useful(events, ['ending', 'ongoing', 'upcoming', 'permanent'] as const, timingMatches),
    types,
    openTypes,
    subs,
    places: useful(events, FILTER_PLACES, (event, place) =>
      hasTag(event, filterToken.place(place)),
    ),
  };
}

export function mapSourcesForEvents(events: CityEvent[]): MapSource[] {
  const locations = new Map<string, MapSource>();
  events.forEach((event) => {
    if (!event.mapVisible || event.lat === null || event.lng === null) return;
    const id = `${event.lat.toFixed(6)},${event.lng.toFixed(6)}`;
    const current = locations.get(id);
    locations.set(id, {
      id,
      sourceSlug: current?.sourceSlug ?? event.sourceSlug ?? event.id,
      name: current?.name ?? event.mapLabel ?? event.venue ?? event.institution,
      lat: event.lat,
      lng: event.lng,
    });
  });
  return [...locations.values()];
}

export const mapLocationIdForEvent = (event: Pick<CityEvent, 'lat' | 'lng'>) =>
  event.lat === null || event.lng === null
    ? null
    : `${event.lat.toFixed(6)},${event.lng.toFixed(6)}`;

export type VenueDetail = {
  slug: string;
  name: string;
  categories: CategoryOption[];
  addressText: string | null;
  mapsUrl: string;
  website: string | null;
  description: string | null;
  lat: number | null;
  lng: number | null;
  image: { url: string; width: number | null; height: number | null } | null;
  events: CityEvent[];
};

// Venue info comes from the source config; events reuse the cached city fetch (same URL and tag
// as the city page), so a venue page adds no extra Supabase reads.
export async function fetchVenueDetail({
  city,
  locale,
  slug,
}: {
  city: AppCity;
  locale: AppLocale;
  slug: string;
}): Promise<VenueDetail | null> {
  const [sources, cityEvents] = await Promise.all([
    activeSourcesFor(city),
    fetchCityEvents({ city, locale }),
  ]);
  const source = venueSourceFor(sources, slug);
  if (!source) return null;
  const events = cityEvents.filter((event) => event.venueSlug === source.slug);
  const permanent = permanentByCity[city].find(
    (item) => item.slug === source.slug && item.is_active !== false,
  );
  const name = localized(source.names, locale, source.name);
  const addressText = source.address_text ?? permanent?.address_text ?? null;
  const directionsQuery = source.directions_query ?? permanent?.directions_query ?? null;
  const pair = coordinatePair(source.lat ?? permanent?.lat, source.lng ?? permanent?.lng);
  const written = venueDescriptions[source.slug];
  const description =
    written?.[locale] ??
    written?.en ??
    (typeof permanent?.description === 'string'
      ? permanent.description
      : (permanent?.description?.[locale] ??
        permanent?.description?.en ??
        permanent?.description?.ja ??
        null));
  const image =
    events.flatMap((event) => event.images).find((candidate) => candidate.url) ??
    (source.primary_image_url
      ? { url: source.primary_image_url, width: null, height: null }
      : null);
  return {
    slug: source.slug,
    name,
    categories: categoriesForEvents(
      [{ categories: taxonomyCategories(source.taxonomy, source.slug) } as CityEvent],
      locale,
    ),
    addressText,
    mapsUrl: mapsUrl({ institution: name, venue: null, addressText, directionsQuery }),
    website: safeHttpUrl(source.base_url ?? permanent?.base_url ?? null),
    description,
    lat: pair?.lat ?? null,
    lng: pair?.lng ?? null,
    image: image ? { url: image.url, width: image.width, height: image.height } : null,
    events,
  };
}

// Venue pages for the sitemap: the source configs (cached source profiles, no events request).
export async function venueSlugs(): Promise<{ city: AppCity; slug: string }[]> {
  const perCity = await Promise.all(
    cityConfigs.map(async ({ slug: city }) =>
      (await activeSourcesFor(city))
        .filter((source) => venueSourceFor([source], source.slug))
        .map((source) => ({ city, slug: source.slug })),
    ),
  );
  return perCity.flat();
}
