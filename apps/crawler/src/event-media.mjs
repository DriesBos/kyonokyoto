import { lookup as lookupHost } from 'node:dns/promises';
import { LANDING_MEDIA_BUCKET, attachLandingMedia } from './landing-media.mjs';
import { checkLandingImages, hasImageTags, imageCheckAttempts } from './landing-image-check.mjs';
import { dedupeImageUrls } from '../../../packages/shared/event-media.mjs';
import { MEDIUM_CHECK_PREFIX, mediumsFromCategories } from './event-medium-check.mjs';
import { getEnvNumber } from './cli-env.mjs';
import { supabaseRequest } from './db.mjs';
import { fetchImageDimensions, readResponsePrefix, waitForDomainDelay } from './fetch.mjs';
import {
  MAX_IMAGES_PER_EVENT,
  MAX_IMAGE_DIMENSION_PROBES_PER_EVENT,
  getImageCandidateDimensions,
  isLowResolutionEventMedia,
  isSmallImageCandidate,
  isUnsafeImageUrl,
  parseImageDimensionsFromUrl,
} from './images.mjs';
import { assertRobotsAllowed, fetchRemote } from './net-safety.mjs';
import { normalizeUrl } from './urls.mjs';

function hasExtractedImage(eventData) {
  return (
    Boolean(eventData?.primary_image_url) ||
    (Array.isArray(eventData?.image_urls) && eventData.image_urls.some(Boolean))
  );
}

function hasUsableImageCandidate(eventData) {
  const baseUrl = eventData?.source_url;
  return getEventImageCandidates(eventData).some((imageUrl) => {
    const normalizedUrl = normalizeUrl(imageUrl, baseUrl);
    return (
      normalizedUrl && !isUnsafeImageUrl(normalizedUrl) && !isSmallImageCandidate({}, normalizedUrl)
    );
  });
}

function getEventImageCandidates(eventData) {
  return [
    ...new Set(
      [
        eventData?.primary_image_url,
        ...(Array.isArray(eventData?.image_urls) ? eventData.image_urls : []),
      ].filter(Boolean),
    ),
  ];
}

function withNormalizedEventImages(eventData, imageUrls, imageMetadata = []) {
  const normalizedImageUrls = imageUrls.slice(0, MAX_IMAGES_PER_EVENT);
  const normalizedImageUrlSet = new Set(normalizedImageUrls);

  return {
    ...eventData,
    primary_image_url: normalizedImageUrls[0] ?? null,
    image_urls: normalizedImageUrls,
    image_metadata: imageMetadata
      .filter((image) => normalizedImageUrlSet.has(image.url))
      .slice(0, MAX_IMAGES_PER_EVENT),
  };
}

function shouldMeasureSourceImages(source) {
  return source?.measure_image_dimensions === true || source?.landing_slider === true;
}

function shouldProbeFinalImage(imageUrl, source) {
  if (shouldMeasureSourceImages(source)) return true;
  if (Object.values(parseImageDimensionsFromUrl(imageUrl)).some(Boolean)) return false;

  return /(?:thumb|thumbnail|small|preview|banner|strip|wixstatic|cloudinary|imagekit|cdn-cgi\/image)/i.test(
    imageUrl,
  );
}

const MAX_LANDING_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024;

// Downloads a landing image's original once, to make its small landing files (landing-media.mjs).
async function downloadLandingSourceImage(imageUrl, userAgent, env, diagnostics = null) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    getEnvNumber(env, 'CRAWLER_IMAGE_PROBE_TIMEOUT_MS', 10000),
  );

  try {
    await assertRobotsAllowed(imageUrl, userAgent, env, diagnostics);
    await waitForDomainDelay(imageUrl, env);
    const response = await fetchRemote(
      imageUrl,
      {
        headers: {
          'user-agent': userAgent,
          accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        signal: controller.signal,
      },
      lookupHost,
      fetch,
      async (redirectUrl) => {
        await assertRobotsAllowed(redirectUrl, userAgent, env, diagnostics);
        await waitForDomainDelay(redirectUrl, env);
      },
    );
    if (!response.ok) return null;

    const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim() ?? '';
    if (!/^image\//i.test(contentType)) return null;

    const bytes = await readResponsePrefix(response, MAX_LANDING_SOURCE_IMAGE_BYTES + 1);
    if (!bytes.length || bytes.length > MAX_LANDING_SOURCE_IMAGE_BYTES) return null;

    return { bytes, contentType };
  } finally {
    clearTimeout(timeout);
  }
}

const CHECK_IMAGE_MAX_EDGE = 1024;

// The crawler's own small JPEG copy of an image, for the image check when the model cannot fetch
// the image itself (landing-image-check.mjs). Null when the image cannot be downloaded.
async function inlineCheckImage(
  imageUrl,
  userAgent,
  env,
  diagnostics = null,
  { downloadFn = downloadLandingSourceImage, sharpImpl } = {},
) {
  const downloaded = await downloadFn(imageUrl, userAgent, env, diagnostics);
  if (!downloaded) return null;
  const sharp = sharpImpl ?? (await import('sharp')).default;
  const jpeg = await sharp(downloaded.bytes)
    .rotate()
    .resize({
      width: CHECK_IMAGE_MAX_EDGE,
      height: CHECK_IMAGE_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 70 })
    .toBuffer();
  return { media_type: 'image/jpeg', data: jpeg.toString('base64') };
}

async function uploadEventMedia(env, objectPath, { bytes, contentType }) {
  const response = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${LANDING_MEDIA_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': contentType,
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'true',
      },
      body: bytes,
      signal: AbortSignal.timeout(getEnvNumber(env, 'CRAWLER_API_TIMEOUT_MS', 30000)),
    },
  );

  if (!response.ok) {
    throw new Error(`Supabase storage upload failed (${response.status}) for ${objectPath}`);
  }
}

async function normalizeEventImagesForSource(
  eventData,
  source,
  {
    env = {},
    userAgent = 'kyo-no-kyoto-bot/0.1',
    diagnostics = null,
    fetchImageDimensionsFn = fetchImageDimensions,
    checkLandingImagesFn = checkLandingImages,
    attachLandingMediaFn = attachLandingMedia,
  } = {},
) {
  const baseUrl = eventData?.source_url ?? source?.base_url;
  const imageUrls = getEventImageCandidates(eventData)
    .map((imageUrl) => normalizeUrl(imageUrl, baseUrl))
    .filter(Boolean)
    .filter((imageUrl) => !isUnsafeImageUrl(imageUrl))
    .filter((imageUrl) => !isSmallImageCandidate({}, imageUrl));
  const acceptedImageUrls = [];
  const acceptedImageMetadata = [];
  let probeCount = 0;

  for (const imageUrl of dedupeImageUrls(imageUrls)) {
    if (acceptedImageUrls.length >= MAX_IMAGES_PER_EVENT) break;
    let dimensions = getImageCandidateDimensions({}, imageUrl);
    if (isLowResolutionEventMedia(dimensions)) continue;

    if (
      !shouldProbeFinalImage(imageUrl, source) ||
      probeCount >= MAX_IMAGE_DIMENSION_PROBES_PER_EVENT
    ) {
      acceptedImageUrls.push(imageUrl);
      acceptedImageMetadata.push({ url: imageUrl, ...dimensions });
      continue;
    }

    try {
      probeCount += 1;
      if (diagnostics) diagnostics.image_dimension_probe_count += 1;
      dimensions =
        (await fetchImageDimensionsFn(imageUrl, userAgent, env, diagnostics)) ?? dimensions;

      if (
        dimensions &&
        (isSmallImageCandidate(dimensions, imageUrl) || isLowResolutionEventMedia(dimensions))
      ) {
        if (diagnostics) diagnostics.image_dimension_probe_rejected_count += 1;
        continue;
      }

      acceptedImageUrls.push(imageUrl);
      acceptedImageMetadata.push({ url: imageUrl, ...dimensions });
    } catch {
      if (diagnostics) diagnostics.image_dimension_probe_failed_count += 1;
      acceptedImageUrls.push(imageUrl);
      acceptedImageMetadata.push({ url: imageUrl, ...dimensions });
    }
  }

  const checked = await checkLandingImagesFn(
    withNormalizedEventImages(eventData, acceptedImageUrls, acceptedImageMetadata),
    source,
    {
      env,
      lookupVerdictFn: (imageUrl) => storedLandingVerdict(env, imageUrl),
      inlineImageFn: (imageUrl) => inlineCheckImage(imageUrl, userAgent, env, diagnostics),
      log: (message) => console.log(message),
    },
  );
  return attachLandingMediaFn(checked, source, {
    env,
    lookupFn: (imageUrl) => storedImageMetadata(env, imageUrl),
    downloadFn: (imageUrl) => downloadLandingSourceImage(imageUrl, userAgent, env, diagnostics),
    uploadFn: uploadEventMedia,
    log: (message) => console.log(message),
  });
}

// The stored image_metadata entry for this image URL from an earlier crawl, if any.
async function storedImageMetadata(env, imageUrl) {
  const rows = await supabaseRequest({
    env,
    path: `events?select=image_metadata&image_metadata=cs.${encodeURIComponent(
      JSON.stringify([{ url: imageUrl }]),
    )}&limit=5`,
  });
  for (const row of rows ?? []) {
    const image = (row.image_metadata ?? []).find(
      (item) => item?.url === imageUrl && item.landing_desktop && item.landing_mobile,
    );
    if (image) return image;
  }
  return null;
}

// An earlier crawl's medium check for the same source, title and description (event-medium-check.mjs).
async function storedEventMediums(env, key) {
  const marker = `${MEDIUM_CHECK_PREFIX}${key}`;
  const rows = await supabaseRequest({
    env,
    path: `events?select=categories&categories=cs.${encodeURIComponent(`{"${marker}"}`)}&limit=1`,
  });
  return rows?.[0] ? mediumsFromCategories(rows[0].categories ?? []) : null;
}

// Earlier crawls' image check tags for this image URL, so each image is only sent once. An image
// whose check kept failing comes back untagged with its attempt count (image_check_attempts).
async function storedLandingVerdict(env, imageUrl) {
  const rows = await supabaseRequest({
    env,
    path: `events?select=image_metadata&image_metadata=cs.${encodeURIComponent(
      JSON.stringify([{ url: imageUrl }]),
    )}&limit=5`,
  });
  let failed = null;
  for (const row of rows ?? []) {
    const image = (row.image_metadata ?? []).find((item) => item?.url === imageUrl);
    if (hasImageTags(image)) return image;
    if (imageCheckAttempts(image) > imageCheckAttempts(failed)) failed = image;
  }
  return failed;
}

export {
  hasExtractedImage,
  hasUsableImageCandidate,
  getEventImageCandidates,
  withNormalizedEventImages,
  shouldMeasureSourceImages,
  shouldProbeFinalImage,
  MAX_LANDING_SOURCE_IMAGE_BYTES,
  downloadLandingSourceImage,
  inlineCheckImage,
  uploadEventMedia,
  normalizeEventImagesForSource,
  storedImageMetadata,
  storedEventMediums,
  storedLandingVerdict,
};
