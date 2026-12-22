import { createHash } from 'node:crypto';
import { localesForCity } from '../../../data/sources/source-config.mjs';
import { getEnvNumber } from './cli-env.mjs';
import { supabaseRequest } from './db.mjs';
import { recordFetchedPage } from './diagnostics.mjs';
import { fetchHtml } from './fetch.mjs';
import { extractGenericEvent } from './generic-extractor.mjs';
import { selectorsFor } from './html.mjs';
import {
  extractLocaleUrlsFromHtml,
  getSourceLocale,
  inferAlternateLocaleUrlFromConfig,
  isUsableNativeLocaleUrl,
  nativeLocaleEventMatchesCanonical,
  normalizeLocaleCode,
  shouldMachineTranslateMissingLocales,
  withSourceLocaleConfig,
} from './locales.mjs';
import { normalizeEventSourceTruth } from './source-truth.mjs';
import { assessEventTitle, hasValidEventTitle, resolveEventDescription } from './text-quality.mjs';
import { canonicalizeComparableUrl } from './urls.mjs';

let googleTranslationClientPromise = null;

let missingGoogleTranslateConfigWarningShown = false;

const localizedEventFields = ['title', 'description'];

function normalizeTranslationSourceField(value) {
  if (value == null) return null;

  return String(value).normalize('NFC').replace(/\r\n?/g, '\n').trim();
}

function buildTranslationSourceContentHash(eventData) {
  const canonicalSourceContent = localizedEventFields.map((field) => [
    field,
    normalizeTranslationSourceField(eventData?.[field]),
  ]);

  return createHash('sha256').update(JSON.stringify(canonicalSourceContent)).digest('hex');
}

function assertTranslationSourceContentHash(sourceContentHash) {
  if (!/^[0-9a-f]{64}$/.test(sourceContentHash ?? '')) {
    throw new Error('Translation source content hash must be a lowercase SHA-256 hex digest');
  }
}

function buildEventTranslationPayload(eventId, locale, eventData, sourceContentHash) {
  assertTranslationSourceContentHash(sourceContentHash);

  return {
    event_id: eventId,
    locale,
    title: eventData.title,
    description: eventData.description ?? null,
    source_content_hash: sourceContentHash,
  };
}

async function upsertEventTranslation(env, eventId, locale, eventData, sourceContentHash) {
  const normalizedLocale = normalizeLocaleCode(locale);
  if (!normalizedLocale) return null;

  const rows = await supabaseRequest({
    env,
    path: 'event_translations?on_conflict=event_id,locale',
    method: 'POST',
    body: [buildEventTranslationPayload(eventId, normalizedLocale, eventData, sourceContentHash)],
  });

  return rows?.[0] ?? null;
}

async function reconcileUnavailableTargetTranslation(
  env,
  eventId,
  locale,
  sourceContentHash,
  request = supabaseRequest,
) {
  const normalizedLocale = normalizeLocaleCode(locale);
  if (!normalizedLocale) throw new Error(`Unsupported translation locale: ${locale}`);
  assertTranslationSourceContentHash(sourceContentHash);

  const filterPath = `event_translations?event_id=eq.${encodeURIComponent(
    eventId,
  )}&locale=eq.${encodeURIComponent(normalizedLocale)}`;
  const rows = await request({
    env,
    path: `${filterPath}&select=source_content_hash&limit=1`,
  });
  const existing = rows?.[0] ?? null;

  if (!existing) return 'missing';
  if (existing.source_content_hash === sourceContentHash) return 'preserved';

  await request({
    env,
    path: filterPath,
    method: 'DELETE',
  });
  return 'deleted';
}

function getGoogleTranslateProjectId(env) {
  return env.GOOGLE_TRANSLATE_PROJECT_ID ?? env.GOOGLE_CLOUD_PROJECT ?? env.GCLOUD_PROJECT ?? null;
}

async function getGoogleTranslationClient() {
  if (!googleTranslationClientPromise) {
    googleTranslationClientPromise = import('@google-cloud/translate').then((module) => {
      const TranslationServiceClient =
        module.TranslationServiceClient ??
        module.v3?.TranslationServiceClient ??
        module.default?.TranslationServiceClient ??
        module.default?.v3?.TranslationServiceClient;

      if (!TranslationServiceClient) {
        throw new Error('Could not find TranslationServiceClient in @google-cloud/translate');
      }

      return new TranslationServiceClient();
    });
  }

  return googleTranslationClientPromise;
}

async function translateTextFields(env, fields, sourceLocale, targetLocale) {
  const projectId = getGoogleTranslateProjectId(env);
  if (!projectId) {
    if (!missingGoogleTranslateConfigWarningShown) {
      console.warn(
        'Machine translation disabled: set GOOGLE_TRANSLATE_PROJECT_ID or GOOGLE_CLOUD_PROJECT plus Google credentials.',
      );
      missingGoogleTranslateConfigWarningShown = true;
    }
    return null;
  }

  const entries = Object.entries(fields).filter(([, value]) => {
    return typeof value === 'string' && value.trim();
  });

  if (!entries.length) return {};

  const location = env.GOOGLE_TRANSLATE_LOCATION ?? 'global';
  const client = env.__translationClient ?? (await getGoogleTranslationClient());
  const [response] = await client.translateText(
    {
      parent: `projects/${projectId}/locations/${location}`,
      contents: entries.map(([, value]) => value),
      mimeType: 'text/plain',
      sourceLanguageCode: sourceLocale,
      targetLanguageCode: targetLocale,
    },
    { timeout: getEnvNumber(env, 'CRAWLER_API_TIMEOUT_MS', 30000) },
  );
  const translations = response?.translations ?? [];

  return Object.fromEntries(
    entries.map(([field], index) => [field, translations[index]?.translatedText ?? fields[field]]),
  );
}

async function buildMachineTranslatedEvent(env, eventData, sourceLocale, targetLocale) {
  const fields = Object.fromEntries(
    localizedEventFields.map((field) => [field, eventData[field] ?? null]),
  );
  const translatedFields = await translateTextFields(env, fields, sourceLocale, targetLocale);

  if (!translatedFields) return null;

  return {
    ...eventData,
    ...translatedFields,
    source_url: eventData.source_url,
    title: translatedFields.title ?? eventData.title,
    description: translatedFields.description ?? eventData.description,
  };
}

// For sites whose locale pages share no links or ids, a context loader can map the target
// locale's detail URLs by schedule (`${start_date}|${end_date}`).
function nativeLocaleUrlFromContext(sourceContext, targetLocale, canonicalEvent) {
  const urlsBySchedule = sourceContext?.nativeLocaleUrlsBySchedule?.[targetLocale];
  if (!urlsBySchedule || !canonicalEvent?.start_date) return null;
  return urlsBySchedule.get(`${canonicalEvent.start_date}|${canonicalEvent.end_date}`) ?? null;
}

async function fetchNativeLocaleEvent({
  env,
  source,
  sourceLocale,
  targetLocale,
  canonicalEvent,
  detailPage,
  detailUrl,
  eventExtractor,
  sourceContext,
  userAgent,
  renderMode,
  crawlContext,
  diagnostics,
}) {
  const discoveredLocaleUrls = extractLocaleUrlsFromHtml(detailPage.html, detailUrl);
  const alternateUrl =
    nativeLocaleUrlFromContext(sourceContext, targetLocale, canonicalEvent) ??
    discoveredLocaleUrls[targetLocale] ??
    inferAlternateLocaleUrlFromConfig(detailUrl, source, sourceLocale, targetLocale);

  const nativeSource = withSourceLocaleConfig(source, targetLocale);

  if (!isUsableNativeLocaleUrl(detailUrl, alternateUrl, nativeSource)) {
    return null;
  }

  try {
    const nativePage = await fetchHtml(alternateUrl, userAgent, env, {
      renderMode,
      context: {
        ...crawlContext,
        locale: targetLocale,
        waitForImages: crawlContext.waitForImages === true,
        targetElements: selectorsFor(nativeSource, 'description'),
      },
    });
    recordFetchedPage(diagnostics, nativePage);

    const finalUrl = nativePage.response?.url ?? nativePage.url;
    if (canonicalizeComparableUrl(finalUrl) !== canonicalizeComparableUrl(alternateUrl)) {
      throw new Error(`alternate URL redirected to ${finalUrl}`);
    }

    const nativeEvent = resolveEventDescription(
      assessEventTitle(
        normalizeEventSourceTruth(
          eventExtractor(nativePage.html, nativeSource, alternateUrl, sourceContext),
          nativeSource,
        ),
        nativeSource,
        eventExtractor === extractGenericEvent ? 'generic_fallback' : 'source_specific_extractor',
      ),
      nativeSource,
      nativePage,
    );

    if (
      nativeEvent.source_url &&
      canonicalizeComparableUrl(nativeEvent.source_url) !== canonicalizeComparableUrl(alternateUrl)
    ) {
      throw new Error(`alternate page extracted source URL ${nativeEvent.source_url}`);
    }

    if (!hasValidEventTitle(nativeEvent)) {
      throw new Error(`alternate page title invalid: ${nativeEvent._title_warnings.join(', ')}`);
    }

    if (!nativeLocaleEventMatchesCanonical(canonicalEvent, nativeEvent)) {
      throw new Error('alternate page dates did not match canonical event');
    }

    return {
      locale: targetLocale,
      event: nativeEvent,
      page: nativePage,
      url: alternateUrl,
    };
  } catch (error) {
    console.warn(
      `Native ${targetLocale} translation skipped for ${detailUrl}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return null;
  }
}

async function prepareTempleTranslations(
  env,
  source,
  savedEvent,
  eventData,
  nativeTranslations = {},
) {
  const sourceLocale = getSourceLocale(source);
  const hash = buildTranslationSourceContentHash(eventData);
  const translations = [buildEventTranslationPayload(savedEvent.id, sourceLocale, eventData, hash)];
  const existing = await supabaseRequest({
    env,
    path: `event_translations?event_id=eq.${encodeURIComponent(savedEvent.id)}&source_content_hash=eq.${hash}&select=locale,title,description,source_content_hash`,
  });
  for (const locale of localesForCity(source.city)) {
    if (locale === sourceLocale) continue;
    const previous = (existing ?? []).find((row) => row.locale === locale);
    if (nativeTranslations[locale]) {
      translations.push(
        buildEventTranslationPayload(savedEvent.id, locale, nativeTranslations[locale], hash),
      );
    } else if (previous) {
      translations.push(previous);
    } else if (shouldMachineTranslateMissingLocales(source)) {
      try {
        const translated = await buildMachineTranslatedEvent(env, eventData, sourceLocale, locale);
        if (translated)
          translations.push(buildEventTranslationPayload(savedEvent.id, locale, translated, hash));
      } catch (error) {
        console.warn(
          `Temple ${locale} translation unavailable for ${savedEvent.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  return translations;
}

async function upsertEventTranslations(
  env,
  source,
  savedEvent,
  eventData,
  nativeTranslations = {},
) {
  const sourceLocale = getSourceLocale(source);
  const sourceContentHash = buildTranslationSourceContentHash(eventData);
  const savedTranslations = [sourceLocale];

  await upsertEventTranslation(env, savedEvent.id, sourceLocale, eventData, sourceContentHash);

  for (const targetLocale of localesForCity(source.city)) {
    if (targetLocale === sourceLocale) continue;

    const nativeTranslation = nativeTranslations[targetLocale];
    if (nativeTranslation) {
      try {
        await upsertEventTranslation(
          env,
          savedEvent.id,
          targetLocale,
          nativeTranslation,
          sourceContentHash,
        );
        savedTranslations.push(targetLocale);
        continue;
      } catch (error) {
        console.warn(
          `Native ${targetLocale} translation upsert failed for ${savedEvent.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    } else if (shouldMachineTranslateMissingLocales(source)) {
      // Skip the Google Translate call when the stored translation already
      // matches the current source content; stale translations are deleted
      // here so a fresh one is written below.
      const existingState = await reconcileUnavailableTargetTranslation(
        env,
        savedEvent.id,
        targetLocale,
        sourceContentHash,
      );
      if (existingState === 'preserved') {
        savedTranslations.push(targetLocale);
        continue;
      }

      try {
        const translatedEvent = await buildMachineTranslatedEvent(
          env,
          eventData,
          sourceLocale,
          targetLocale,
        );

        if (translatedEvent) {
          await upsertEventTranslation(
            env,
            savedEvent.id,
            targetLocale,
            translatedEvent,
            sourceContentHash,
          );
          savedTranslations.push(targetLocale);
          continue;
        }
      } catch (error) {
        console.warn(
          `Machine translation skipped for ${savedEvent.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    const reconciliation = await reconcileUnavailableTargetTranslation(
      env,
      savedEvent.id,
      targetLocale,
      sourceContentHash,
    );
    if (reconciliation === 'preserved') {
      savedTranslations.push(targetLocale);
    }
  }

  return savedTranslations;
}

export {
  googleTranslationClientPromise,
  missingGoogleTranslateConfigWarningShown,
  localizedEventFields,
  normalizeTranslationSourceField,
  buildTranslationSourceContentHash,
  assertTranslationSourceContentHash,
  buildEventTranslationPayload,
  upsertEventTranslation,
  reconcileUnavailableTargetTranslation,
  getGoogleTranslateProjectId,
  getGoogleTranslationClient,
  translateTextFields,
  buildMachineTranslatedEvent,
  nativeLocaleUrlFromContext,
  fetchNativeLocaleEvent,
  prepareTempleTranslations,
  upsertEventTranslations,
};
