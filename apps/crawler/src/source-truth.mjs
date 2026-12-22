import { flattenTaxonomy } from '../../../data/categories.mjs';
import { decodeHtml } from './html.mjs';

function toFiniteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeLocationMatchText(value) {
  return decodeHtml(String(value ?? ''))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getEventLocationMatchText(eventData) {
  return [
    eventData?.venue_name,
    eventData?.address_text,
    eventData?.directions_query,
    eventData?.source_url,
    eventData?.institution_name,
    eventData?.title,
  ]
    .map(normalizeLocationMatchText)
    .filter(Boolean)
    .join(' ');
}

function findVenueLocation(eventData, source) {
  const eventText = getEventLocationMatchText(eventData);
  if (!eventText) return null;

  for (const location of source?.venue_locations ?? []) {
    if (!location || typeof location !== 'object') continue;

    const lat = toFiniteNumber(location.lat);
    const lng = toFiniteNumber(location.lng);
    if (lat === null || lng === null) continue;

    const matchers = Array.isArray(location.match)
      ? location.match
      : [location.match ?? location.name];
    const hasMatch = matchers
      .map(normalizeLocationMatchText)
      .filter(Boolean)
      .some((matcher) => eventText.includes(matcher));

    if (hasMatch) {
      return {
        ...location,
        lat,
        lng,
        name:
          typeof location.name === 'string' && location.name.trim() ? location.name.trim() : null,
        address_text:
          typeof location.address_text === 'string' && location.address_text.trim()
            ? location.address_text.trim()
            : null,
        directions_query:
          typeof location.directions_query === 'string' && location.directions_query.trim()
            ? location.directions_query.trim()
            : null,
      };
    }
  }

  return null;
}

const explicitVenueCityPatterns = new Map([
  ['tokyo', /(?:\bTokyo\b|東京(?:都|市)?)/iu],
  ['kyoto', /(?:\bKyoto\b|京都(?:府|市)?)/iu],
  ['osaka', /(?:\bOsaka\b|大阪(?:府|市)?)/iu],
  ['hong-kong', /(?:\bHong Kong\b|香港)/iu],
  ['nagoya', /(?:\bNagoya\b|名古屋市?)/iu],
  ['kobe', /(?:\bKobe\b|神戸市?)/iu],
  ['yokohama', /(?:\bYokohama\b|横浜市?)/iu],
  ['nara', /(?:\bNara\b|奈良市?)/iu],
]);

function hasExplicitVenueCityMismatch(eventData, source) {
  const sourceCity = String(source?.city ?? '')
    .trim()
    .toLowerCase();
  if (!explicitVenueCityPatterns.has(sourceCity)) return false;

  const configuredLocationText = [
    source?.address_text,
    source?.directions_query,
    ...(source?.venue_locations ?? []).flatMap((location) => [
      location?.name,
      location?.address_text,
      location?.directions_query,
    ]),
  ]
    .filter((value) => typeof value === 'string' && value.trim())
    .join('\n');
  const allowedCities = new Set([
    sourceCity,
    ...[...explicitVenueCityPatterns]
      .filter(([, pattern]) => pattern.test(configuredLocationText))
      .map(([city]) => city),
  ]);

  const scrapedLocationText = [
    eventData?.venue_name,
    eventData?.address_text,
    eventData?.directions_query,
  ]
    .filter((value) => typeof value === 'string' && value.trim())
    .join('\n');
  const detectedCities = new Set(
    [...explicitVenueCityPatterns]
      .filter(([, pattern]) => pattern.test(scrapedLocationText))
      .map(([city]) => city),
  );

  return detectedCities.size > 0 && ![...detectedCities].some((city) => allowedCities.has(city));
}

function getSourceTruthSkipReason(eventData) {
  if (eventData?._temple_relevant === false) return 'outside temples and gardens scope';
  if (eventData?._temple_warnings) {
    if (!eventData.venue_name || !eventData.address_text) return 'missing verified event location';
    if (eventData._location_prefecture !== 'Kyoto') return 'unverified Kyoto Prefecture location';
  }
  return eventData?._source_truth_warnings?.includes('venue_city_mismatch')
    ? 'venue_city_mismatch'
    : null;
}

function normalizeEventSourceTruth(eventData, source) {
  if (source?.source_kind === 'aggregator') {
    const hasCoordinates =
      eventData.lat != null &&
      eventData.lng != null &&
      Number.isFinite(Number(eventData.lat)) &&
      Number.isFinite(Number(eventData.lng));
    return {
      ...eventData,
      institution_name: eventData.venue_name?.trim?.() || null,
      venue_name: eventData.venue_name?.trim?.() || null,
      address_text: eventData.address_text?.trim?.() || null,
      directions_query: eventData.directions_query?.trim?.() || null,
      categories: [...new Set([...(eventData.categories ?? []), 'collection:temples-gardens'])],
      lat: hasCoordinates ? Number(eventData.lat) : null,
      lng: hasCoordinates ? Number(eventData.lng) : null,
    };
  }
  const sourceTruthWarnings = new Set(eventData?._source_truth_warnings ?? []);
  if (hasExplicitVenueCityMismatch(eventData, source)) {
    sourceTruthWarnings.add('venue_city_mismatch');
  }
  const venueLocation = findVenueLocation(eventData, source);
  const sourceLat = toFiniteNumber(source?.lat);
  const sourceLng = toFiniteNumber(source?.lng);
  const lat = venueLocation?.lat ?? sourceLat;
  const lng = venueLocation?.lng ?? sourceLng;
  const sourceAddress =
    typeof source?.address_text === 'string' && source.address_text.trim()
      ? source.address_text.trim()
      : null;
  if (source?.crawl_strategy === 'festival-program') {
    const sourceName = typeof source?.name === 'string' ? source.name.trim() : '';
    const eventInstitution =
      typeof eventData?.institution_name === 'string' &&
      eventData.institution_name.trim() !== sourceName
        ? eventData.institution_name.trim()
        : null;
    const eventVenue =
      typeof eventData?.venue_name === 'string' && eventData.venue_name.trim() !== sourceName
        ? eventData.venue_name.trim()
        : null;

    return {
      ...eventData,
      institution_name: eventInstitution,
      venue_name: eventVenue,
      address_text: eventData?.address_text?.trim?.() || null,
      directions_query: eventData?.directions_query?.trim?.() || null,
      categories: flattenTaxonomy(source?.taxonomy),
      lat: toFiniteNumber(eventData?.lat),
      lng: toFiniteNumber(eventData?.lng),
      ...(sourceTruthWarnings.size ? { _source_truth_warnings: [...sourceTruthWarnings] } : {}),
    };
  }
  const venueName = venueLocation?.name ?? source?.name;
  const addressText = venueLocation?.address_text ?? sourceAddress ?? source?.name;
  const directionsQuery =
    venueLocation?.directions_query ?? source?.directions_query ?? addressText ?? source?.name;

  return {
    ...eventData,
    institution_name: source?.name ?? eventData.institution_name,
    venue_name: venueName ?? eventData.venue_name ?? null,
    address_text: addressText ?? eventData.address_text ?? null,
    directions_query: directionsQuery ?? eventData.directions_query ?? null,
    categories: flattenTaxonomy(source?.taxonomy),
    lat: lat ?? null,
    lng: lng ?? null,
    ...(sourceTruthWarnings.size ? { _source_truth_warnings: [...sourceTruthWarnings] } : {}),
  };
}

function assignEventCoordinates(eventData, source) {
  return normalizeEventSourceTruth(eventData, source);
}

export {
  toFiniteNumber,
  normalizeLocationMatchText,
  getEventLocationMatchText,
  findVenueLocation,
  explicitVenueCityPatterns,
  hasExplicitVenueCityMismatch,
  getSourceTruthSkipReason,
  normalizeEventSourceTruth,
  assignEventCoordinates,
};
