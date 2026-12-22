import {
  MIN_EVENT_MEDIA_SOURCE_HEIGHT_PX,
  imageDedupeKey,
  isOriginalImageVariant,
  isSiteThemeAssetUrl,
  isTemplatePlaceholderUrl,
} from '../../../packages/shared/event-media.mjs';
import { extractMeta, selectElements, selectorsFor } from './html.mjs';
import { normalizeUrl } from './urls.mjs';

const MIN_CONTENT_IMAGE_HEIGHT_PX = 100;

const MIN_CONTENT_IMAGE_WIDTH_PX = 100;

const MAX_IMAGES_PER_EVENT = 5;

const MAX_IMAGE_DIMENSION_PROBES_PER_EVENT = 5;

const IMAGE_DIMENSION_PROBE_BYTES = 65536;

function escapeHtmlAttribute(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function parseTagAttributes(tagHtml) {
  const attributes = {};

  for (const match of tagHtml.matchAll(/([:@a-zA-Z0-9_-]+)\s*=\s*(["'])(.*?)\2/g)) {
    attributes[match[1].toLowerCase()] = match[3];
  }

  return attributes;
}

function parsePositiveInteger(value) {
  if (!value) return null;
  const match = String(value).match(/\d+/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseCssPixelDimension(style, propertyName) {
  if (!style) return null;

  const pattern = new RegExp(`(?:^|;)\\s*${propertyName}\\s*:\\s*(\\d+(?:\\.\\d+)?)px`, 'i');
  const parsed = Number(style.match(pattern)?.[1]);

  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
}

function getImageAttributeDimensions(attributes) {
  if (!attributes) return { width: null, height: null };

  return {
    width:
      parsePositiveInteger(attributes.width) ??
      parsePositiveInteger(attributes['data-width']) ??
      parsePositiveInteger(attributes['data-original-width']) ??
      parseCssPixelDimension(attributes.style, 'width'),
    height:
      parsePositiveInteger(attributes.height) ??
      parsePositiveInteger(attributes['data-height']) ??
      parsePositiveInteger(attributes['data-original-height']) ??
      parseCssPixelDimension(attributes.style, 'height'),
  };
}

// Follows the HTML srcset parsing rules: a comma only separates candidates when it trails a URL or
// follows its descriptors, so CDN URLs with commas (Wix, Cloudinary) stay intact.
function splitSrcsetCandidates(value) {
  const input = String(value);
  const candidates = [];
  let position = 0;

  while (position < input.length) {
    while (position < input.length && /[\s,]/.test(input[position])) position += 1;
    if (position >= input.length) break;

    let url = '';
    while (position < input.length && !/\s/.test(input[position])) {
      url += input[position];
      position += 1;
    }

    let descriptor = '';
    if (/,+$/.test(url)) {
      url = url.replace(/,+$/, '');
    } else {
      let inParens = false;
      while (position < input.length) {
        const character = input[position];
        if (character === '(') inParens = true;
        if (character === ')') inParens = false;
        if (character === ',' && !inParens) break;
        descriptor += character;
        position += 1;
      }
    }

    if (url) candidates.push({ url, descriptor: descriptor.trim() });
  }

  return candidates;
}

function parseLargestSrcsetCandidate(value) {
  if (!value) return null;

  return splitSrcsetCandidates(value)
    .map(({ url, descriptor }) => {
      const match = descriptor.match(/^(\d+(?:\.\d+)?)(w|x)$/i);
      const amount = Number(match?.[1] ?? 0);
      const unit = match?.[2]?.toLowerCase() ?? null;

      return {
        url,
        width: unit === 'w' && amount > 0 ? Math.round(amount) : null,
        rank: unit === 'w' ? amount : unit === 'x' ? amount * 100000 : 0,
      };
    })
    .sort((left, right) => right.rank - left.rank)
    .at(0);
}

function imageCandidateFromTag(tagHtml, source = 'img') {
  const attributes = parseTagAttributes(tagHtml);
  const dimensions = getImageAttributeDimensions(attributes);
  const srcset = parseLargestSrcsetCandidate(attributes['data-srcset'] ?? attributes.srcset);
  const width = Math.max(dimensions.width ?? 0, srcset?.width ?? 0) || null;

  return {
    url:
      attributes['data-src'] ??
      attributes['data-original'] ??
      attributes['data-lazy-src'] ??
      srcset?.url ??
      attributes.src ??
      null,
    width,
    height: dimensions.height,
    alt: attributes.alt ?? null,
    source: attributes['data-crawl4ai-media'] ? 'crawl4ai-media' : source,
  };
}

function parseImageDimensionsFromUrl(url) {
  let parsedUrl;

  try {
    parsedUrl = new URL(url, 'https://example.invalid');
  } catch {
    parsedUrl = null;
  }

  const widthQuery = parsedUrl?.searchParams.get('w') ?? parsedUrl?.searchParams.get('width');
  const heightQuery = parsedUrl?.searchParams.get('h') ?? parsedUrl?.searchParams.get('height');
  const width = parsePositiveInteger(widthQuery);
  const height = parsePositiveInteger(heightQuery);

  if (width || height) return { width, height };

  const pathname = parsedUrl?.pathname ?? url;
  const dimensionsInFilename = [
    ...pathname.matchAll(
      /(?:^|[^a-z0-9])(\d{2,5})x(\d{2,5})(?=[^/]*\.(?:avif|gif|jpe?g|png|svg|webp)$)/gi,
    ),
  ].at(-1);

  return {
    width: parsePositiveInteger(dimensionsInFilename?.[1]),
    height: parsePositiveInteger(dimensionsInFilename?.[2]),
  };
}

function getImageCandidateDimensions(candidate, url) {
  const urlDimensions = parseImageDimensionsFromUrl(url);

  return {
    width: parsePositiveInteger(candidate.width) ?? urlDimensions.width,
    height: parsePositiveInteger(candidate.height) ?? urlDimensions.height,
  };
}

function isSmallImageCandidate(candidate, url) {
  const { width, height } = getImageCandidateDimensions(candidate, url);

  return Boolean(
    (width && width < MIN_CONTENT_IMAGE_WIDTH_PX) ||
    (height && height < MIN_CONTENT_IMAGE_HEIGHT_PX),
  );
}

function isLowResolutionEventMedia(dimensions) {
  const height = parsePositiveInteger(dimensions?.height);
  return Boolean(height && height < MIN_EVENT_MEDIA_SOURCE_HEIGHT_PX);
}

function readUInt24LE(buffer, offset) {
  if (offset + 3 > buffer.length) return null;
  return buffer[offset] + (buffer[offset + 1] << 8) + (buffer[offset + 2] << 16);
}

function parseSvgDimension(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (!match) return null;

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
}

function parseSvgDimensions(buffer) {
  const text = buffer.toString('utf8', 0, Math.min(buffer.length, 4096));
  const svgTag = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!svgTag) return null;

  const attributes = parseTagAttributes(svgTag);
  const viewBox = attributes.viewbox
    ?.trim()
    .split(/[\s,]+/)
    .map((value) => Number(value));

  return {
    width:
      parseSvgDimension(attributes.width) ??
      (viewBox?.length === 4 && Number.isFinite(viewBox[2]) ? Math.round(viewBox[2]) : null),
    height:
      parseSvgDimension(attributes.height) ??
      (viewBox?.length === 4 && Number.isFinite(viewBox[3]) ? Math.round(viewBox[3]) : null),
  };
}

function parsePngDimensions(buffer) {
  if (buffer.length < 24 || buffer[0] !== 0x89 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    return null;
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function parseGifDimensions(buffer) {
  if (buffer.length < 10 || buffer.toString('ascii', 0, 3) !== 'GIF') {
    return null;
  }

  return {
    width: buffer.readUInt16LE(6),
    height: buffer.readUInt16LE(8),
  };
}

function parseJpegDimensions(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  const frameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);

  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    let marker = buffer[offset + 1];
    offset += 2;

    while (marker === 0xff && offset < buffer.length) {
      marker = buffer[offset];
      offset += 1;
    }

    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > buffer.length) break;

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) break;

    if (frameMarkers.has(marker) && offset + 7 <= buffer.length) {
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      };
    }

    offset += segmentLength;
  }

  return null;
}

function parseWebpDimensions(buffer) {
  if (
    buffer.length < 30 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataOffset = offset + 8;

    if (chunkType === 'VP8X' && dataOffset + 10 <= buffer.length) {
      return {
        width: (readUInt24LE(buffer, dataOffset + 4) ?? 0) + 1,
        height: (readUInt24LE(buffer, dataOffset + 7) ?? 0) + 1,
      };
    }

    if (chunkType === 'VP8 ' && dataOffset + 10 <= buffer.length) {
      return {
        width: buffer.readUInt16LE(dataOffset + 6) & 0x3fff,
        height: buffer.readUInt16LE(dataOffset + 8) & 0x3fff,
      };
    }

    if (chunkType === 'VP8L' && dataOffset + 5 <= buffer.length) {
      const b0 = buffer[dataOffset + 1];
      const b1 = buffer[dataOffset + 2];
      const b2 = buffer[dataOffset + 3];
      const b3 = buffer[dataOffset + 4];

      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }

    offset = dataOffset + chunkSize + (chunkSize % 2);
  }

  return null;
}

function parseImageDimensionsFromBytes(bytes, contentType = '') {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);

  return (
    parsePngDimensions(buffer) ??
    parseJpegDimensions(buffer) ??
    parseGifDimensions(buffer) ??
    parseWebpDimensions(buffer) ??
    (/svg/i.test(contentType) || buffer.toString('utf8', 0, 256).includes('<svg')
      ? parseSvgDimensions(buffer)
      : null)
  );
}

function looksLikeSocialOrUiImage(url) {
  const isWpThemeContentImage =
    /\/wp-content\/themes\/[^/]+\/(?:img\/exhibitions|assets\/img\/event)\//i.test(url);

  return (
    /data:image|spacer|sprite|logo|icon|favicon|avatar|loader|loading|blank|pixel|tracking|analytics/i.test(
      url,
    ) ||
    /%7b|%7d|\$\{/i.test(url) ||
    /\/css\/img\//i.test(url) ||
    /\/assets\/img\/(?:common|layout|icon)\//i.test(url) ||
    (!isWpThemeContentImage && /\/wp-content\/themes\//i.test(url)) ||
    isSiteThemeAssetUrl(url) ||
    /(?:^|[\/_.-])(facebook|instagram|twitter|social|sns|share|line|youtube|pinterest|linkedin)(?:[\/_.-]|$)/i.test(
      url,
    ) ||
    /(?:^|[\/_.-])x[_-]?banner(?:[\/_.-]|$)/i.test(url)
  );
}

function looksLikeLowQualityImage(url) {
  const value = String(url ?? '');

  return (
    /(?:^|[/?&_.=-])(lqip|placeholder|low[-_]?res|blur_\d+)(?:[/?&_.=-]|$)/i.test(value) ||
    /(?:^|[,_/])(?:w|h)_(?:[1-9]\d?)(?:[,_/]|$)/i.test(value) ||
    /(?:^|[,_/])q_(?:[1-9]|10)(?:[,_/]|$)/i.test(value)
  );
}

function isUnsafeImageUrl(url) {
  return (
    /^data:/i.test(url) ||
    isTemplatePlaceholderUrl(url) ||
    looksLikeSocialOrUiImage(url) ||
    looksLikeLowQualityImage(url)
  );
}

function scoreImageCandidate(candidate) {
  let score = 0;
  const url = candidate.url.toLowerCase();
  const width = candidate.width ?? 0;
  const height = candidate.height ?? 0;

  if (candidate.source === 'configured') score += 40;
  if (candidate.source === 'img') score += 20;
  if (candidate.source === 'crawl4ai-media') score += 10;
  if (candidate.source === 'og:image') score += 2;
  if (/wp-content\/uploads|\/uploads\/|\/media\/|\/images?\//i.test(url)) score += 15;
  if (/exhi|exhibition|event|program|museum|art|craft|gallery|film|schedule/i.test(url)) score += 8;
  if (width >= 256) score += 8;
  if (height >= 256) score += 8;
  if (width >= 512) score += 8;
  if (height >= 512) score += 8;
  if (width && height) score += Math.min(width * height, 1600000) / 100000;

  return score;
}

// Wix serves the original asset at /media/<id>; drop /v1/fill/... transforms (blur, size, encoding).
function canonicalWixImageUrl(url) {
  const match = url.match(/^https?:\/\/static\.wixstatic\.com\/media\/([^/?#]+)\/v1\//i);
  return match ? `https://static.wixstatic.com/media/${match[1]}` : url;
}

function finalizeImageUrls(candidates, baseUrl, { preserveOrder = false } = {}) {
  const accepted = [];

  for (const [index, candidate] of candidates.entries()) {
    const normalizedUrl = candidate?.url ? normalizeUrl(candidate.url, baseUrl) : null;
    const url = normalizedUrl ? canonicalWixImageUrl(normalizedUrl) : null;
    if (!url) continue;

    const { width, height } = getImageCandidateDimensions(candidate, url);

    if (
      isUnsafeImageUrl(url) ||
      isSmallImageCandidate(candidate, url) ||
      /^black background, no image$/i.test(candidate.alt ?? '')
    ) {
      continue;
    }

    accepted.push({
      url,
      width,
      height,
      source: candidate.source ?? 'img',
      index,
      score: scoreImageCandidate({
        url,
        width,
        height,
        source: candidate.source ?? 'img',
      }),
    });
  }

  const deduped = new Map();
  for (const candidate of accepted) {
    const key = imageDedupeKey(candidate.url);
    const existing = deduped.get(key);
    const candidateIsOriginal = isOriginalImageVariant(candidate.url);
    const existingIsOriginal = existing ? isOriginalImageVariant(existing.url) : false;
    if (
      !existing ||
      (candidateIsOriginal && !existingIsOriginal) ||
      (candidateIsOriginal === existingIsOriginal && candidate.score > existing.score)
    ) {
      deduped.set(key, {
        ...candidate,
        index: Math.min(candidate.index, existing?.index ?? Infinity),
      });
    }
  }

  const ranked = [...deduped.values()]
    .sort((left, right) =>
      preserveOrder
        ? left.index - right.index
        : right.score - left.score || left.index - right.index,
    )
    .map((candidate) => candidate.url)
    .slice(0, MAX_IMAGES_PER_EVENT);

  return ranked.length ? ranked : [];
}

function sourceShouldSkipOgImages(source) {
  return source?.skip_og_image === true;
}

function extractGenericImageUrls(detailHtml, detailUrl, options = {}) {
  const includeOgImage = options.includeOgImage !== false;
  const ogImage = extractMeta(detailHtml, 'og:image');
  const imageCandidates = [
    ...(includeOgImage && ogImage ? [{ url: ogImage, source: 'og:image' }] : []),
    ...[...detailHtml.matchAll(/<img\b[^>]*>/gi)].map((match) => imageCandidateFromTag(match[0])),
  ];

  return finalizeImageUrls(imageCandidates, detailUrl);
}

function extractConfiguredImageUrls(detailHtml, detailUrl, source) {
  const imageSelectors = selectorsFor(source, 'images');
  if (!imageSelectors.length) return [];

  const candidates = imageSelectors
    .flatMap((selector) => selectElements(detailHtml, selector))
    .flatMap((element) => [...element.matchAll(/<img\b[^>]*>/gi)])
    .map((match) => imageCandidateFromTag(match[0], 'configured'));

  return finalizeImageUrls(candidates, detailUrl, { preserveOrder: true });
}

export {
  MIN_CONTENT_IMAGE_HEIGHT_PX,
  MIN_CONTENT_IMAGE_WIDTH_PX,
  MAX_IMAGES_PER_EVENT,
  MAX_IMAGE_DIMENSION_PROBES_PER_EVENT,
  IMAGE_DIMENSION_PROBE_BYTES,
  escapeHtmlAttribute,
  parseTagAttributes,
  parsePositiveInteger,
  parseCssPixelDimension,
  getImageAttributeDimensions,
  splitSrcsetCandidates,
  parseLargestSrcsetCandidate,
  imageCandidateFromTag,
  parseImageDimensionsFromUrl,
  getImageCandidateDimensions,
  isSmallImageCandidate,
  isLowResolutionEventMedia,
  readUInt24LE,
  parseSvgDimension,
  parseSvgDimensions,
  parsePngDimensions,
  parseGifDimensions,
  parseJpegDimensions,
  parseWebpDimensions,
  parseImageDimensionsFromBytes,
  looksLikeSocialOrUiImage,
  looksLikeLowQualityImage,
  isUnsafeImageUrl,
  scoreImageCandidate,
  canonicalWixImageUrl,
  finalizeImageUrls,
  sourceShouldSkipOgImages,
  extractGenericImageUrls,
  extractConfiguredImageUrls,
};
