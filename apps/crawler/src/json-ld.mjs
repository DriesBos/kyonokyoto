import { canonicalizeUrlWithoutHash } from './urls.mjs';

function isEventJsonLdType(value) {
  const types = Array.isArray(value?.['@type']) ? value['@type'] : [value?.['@type']];
  return types.some((type) => typeof type === 'string' && /(?:event$|exhibition)/i.test(type));
}

function jsonLdPageIdentifiers(value) {
  return [value?.url, value?.['@id'], value?.mainEntity, value?.mainEntityOfPage]
    .flatMap((candidate) => (Array.isArray(candidate) ? candidate : [candidate]))
    .map((candidate) =>
      typeof candidate === 'string'
        ? candidate
        : typeof candidate?.['@id'] === 'string'
          ? candidate['@id']
          : null,
    )
    .filter(Boolean);
}

function jsonLdPageMatchScore(value, detailUrl) {
  const identifiers = jsonLdPageIdentifiers(value);
  if (!detailUrl || !identifiers.length) return 1;
  return jsonLdMatchesPage(value, detailUrl) ? 2 : 0;
}

function jsonLdMatchesPage(value, detailUrl) {
  if (!detailUrl) return true;

  const identifiers = jsonLdPageIdentifiers(value);
  if (!identifiers.length) return true;

  const expected = canonicalizeUrlWithoutHash(detailUrl);
  return identifiers.some((identifier) => {
    try {
      return canonicalizeUrlWithoutHash(new URL(identifier, detailUrl).toString()) === expected;
    } catch {
      return false;
    }
  });
}

export { isEventJsonLdType, jsonLdPageIdentifiers, jsonLdPageMatchScore, jsonLdMatchesPage };
