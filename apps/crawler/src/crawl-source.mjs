import {
  applySourceOverride,
  localesForCity,
  timeZoneForCity,
} from '../../../data/sources/source-config.mjs';
import {
  buildEventDedupeKey,
  canonicalizeEventUrl,
} from '../../../packages/shared/event-dedupe.mjs';
import { buildCrawlQaReport } from './crawl-qa.mjs';
import { createTemplePlaceEnricher, isKyotoTempleSource } from './temple-place-loader.mjs';
import { classifyEventTiming } from '../../../packages/shared/event-schedule.mjs';
import { checkEventMediums } from './event-medium-check.mjs';
import {
  finalizeTempleEvent,
  finishTempleSourceScan,
  persistTempleEvent,
} from './temple-persistence.mjs';
import { upsertEventScheduleSegments } from './schedule-segments.mjs';
import { getEnvNumber } from './cli-env.mjs';
import {
  getLatestEventDateOnly,
  getLatestEventYearHint,
  hasInvalidEventDate,
  hasVerifiedEventDate,
  hasVerifiedOpenEndedSchedule,
  normalizeEventDatePrecision,
  recordDateExtraction,
  shiftDateOnlyByYears,
  toDateInTimeZone,
} from './dates.mjs';
import {
  archiveStaleEvents,
  buildFestivalProgramDedupeKey,
  crawlEventMutationCounts,
  createCrawlRun,
  existingEventDedupeKeys,
  getSourceBySlug,
  publishEvent,
  recoverStaleCrawlRuns,
  supabaseRequest,
  updateCrawlRun,
  upsertEvent,
  upsertFestivalProgram,
  upsertRawPage,
} from './db.mjs';
import {
  classifySourceOutcome,
  crawlRunStatusForOutcome,
  createCrawlDiagnostics,
  pushSkippedEvent,
  recordDescriptionExtraction,
  recordFetchedPage,
  recordTitleExtraction,
  shouldArchiveStaleEvents,
} from './diagnostics.mjs';
import {
  hasExtractedImage,
  hasUsableImageCandidate,
  normalizeEventImagesForSource,
  storedEventMediums,
} from './event-media.mjs';
import { festivalProgramIndex } from './extractors/festival-program.mjs';
import {
  detailUrlExtractors,
  eventExtractors,
  extractSourceSpecificDetailUrls,
  getSourceSpecificSkipReason,
  sourceContextLoaders,
  templeSourceAdapters,
} from './extractors/index.mjs';
import { extractSibasiDetailUrls } from './extractors/sibasi.mjs';
import { persistFestivalEditionForCrawl } from './festival-edition.mjs';
import { fetchHtml } from './fetch.mjs';
import { extractGenericEvent } from './generic-extractor.mjs';
import { selectorsFor } from './html.mjs';
import { getSourceLocale, sourceHasNativeLocale, withSourceLocaleConfig } from './locales.mjs';
import { isRobotsBlockError } from './net-safety.mjs';
import { fetchHtmlWithCrawl4Ai } from './render.mjs';
import {
  getSourceDetailLimit,
  getSourceInlineProgramLimit,
  getSourceRenderMode,
  getSourceTitleExclusionReason,
  sourceSkipsUrl,
} from './source-options.mjs';
import { getSourceTruthSkipReason, normalizeEventSourceTruth } from './source-truth.mjs';
import {
  assessEventTitle,
  hasValidEventDescription,
  hasValidEventTitle,
  resolveEventDescription,
  withSourceSpecificDescriptionOrigin,
} from './text-quality.mjs';
import {
  fetchNativeLocaleEvent,
  prepareTempleTranslations,
  upsertEventTranslations,
} from './translations.mjs';
import {
  canonicalizeComparableUrl,
  detailPageCacheKey,
  extractGenericDetailUrls,
  sourceAllowsUrl,
} from './urls.mjs';

const missingDateCanMeanNoCurrentEventSources = new Set(['sibasi']);

const emptyDetailUrlsMeanNoCurrentEventSources = new Set([
  'curation-fair-kyoto',
  'curation-fair-tokyo',
  'kyoto-art-center',
]);

function getInvalidRequiredEventFields(eventData) {
  const invalidFields = [];

  if (!hasValidEventTitle(eventData)) invalidFields.push('title');
  if (!hasVerifiedEventDate(eventData)) invalidFields.push('date');
  if (!hasValidEventDescription(eventData)) invalidFields.push('description');
  if (!hasUsableImageCandidate(eventData)) invalidFields.push('image');

  return invalidFields;
}

function shouldRetryDetailWithCrawl4Ai(eventData, renderMode, fetchedVia) {
  // Rendering cannot resolve an explicitly ambiguous schedule or a publisher's omitted year.
  if (
    eventData?._temple_warnings?.some((warning) =>
      [
        'restricted-opening-days-require-review',
        'schedule-exceptions-require-review',
        'missing-explicit-event-year',
      ].includes(warning),
    )
  )
    return false;
  return (
    renderMode === 'auto' &&
    fetchedVia !== 'crawl4ai' &&
    getInvalidRequiredEventFields(eventData).length > 0
  );
}

function discoverDetailUrls(crawlSourceConfig, listingPages, discoveryLimit) {
  const detailUrlExtractor = detailUrlExtractors[crawlSourceConfig.slug];
  const detailUrls =
    crawlSourceConfig.crawl_strategy === 'festival-edition'
      ? []
      : crawlSourceConfig.crawl_hints?.listing_is_detail
        ? listingPages.map((listingPage) => listingPage.url)
        : crawlSourceConfig.slug === 'sibasi'
          ? extractSibasiDetailUrls(listingPages, discoveryLimit)
          : detailUrlExtractor
            ? extractSourceSpecificDetailUrls(detailUrlExtractor, listingPages, crawlSourceConfig)
            : listingPages.flatMap((listingPage) =>
                extractGenericDetailUrls(
                  listingPage.html,
                  listingPage.url,
                  crawlSourceConfig,
                  discoveryLimit,
                ),
              );

  return [...new Set(detailUrls)].filter(
    (detailUrl) =>
      sourceAllowsUrl(crawlSourceConfig, detailUrl) &&
      !sourceSkipsUrl(crawlSourceConfig, detailUrl),
  );
}

// Mirrors the per-page extraction in crawlSource, without festival handling or
// render retries, so selector tooling scores a saved page the way a crawl would.
function extractEventForReview(page, crawlSourceConfig, sourceContext = {}) {
  const eventExtractor = eventExtractors[crawlSourceConfig.slug] ?? extractGenericEvent;
  const isGeneric = eventExtractor === extractGenericEvent;
  const normalizedEvent = normalizeEventSourceTruth(
    eventExtractor(page.html, crawlSourceConfig, page.url, sourceContext),
    crawlSourceConfig,
  );
  let event = assessEventTitle(
    isGeneric ? normalizedEvent : withSourceSpecificDescriptionOrigin(normalizedEvent),
    crawlSourceConfig,
    isGeneric ? 'generic_fallback' : 'source_specific_extractor',
  );
  event = resolveEventDescription(event, crawlSourceConfig, page);
  event = normalizeEventDatePrecision(event);

  return {
    event,
    extractor: isGeneric ? 'generic' : 'source_specific',
    invalidFields: getInvalidRequiredEventFields(event),
  };
}

async function crawlSource({
  env,
  sourceSlug,
  userAgent,
  sourceOverrides,
  genericDetailLimit,
  renderMode,
  triggerType,
}) {
  let source = null;
  let crawlRun = null;
  const diagnostics = createCrawlDiagnostics(env);

  try {
    source = applySourceOverride(
      await getSourceBySlug(env, sourceSlug),
      sourceOverrides[sourceSlug],
    );
    // crawl_hints.robots_permission: the venue agreed to be listed, so its robots.txt is not
    // checked (this source only; every other source still respects robots.txt)
    if (source?.crawl_hints?.robots_permission) {
      env = { ...env, CRAWLER_RESPECT_ROBOTS_TXT: 'false' };
    }
    const sourceLocale = getSourceLocale(source);
    const crawlSourceConfig = withSourceLocaleConfig(source, sourceLocale);
    const sourceRenderMode = getSourceRenderMode(crawlSourceConfig, renderMode);
    const detailUrlExtractor = detailUrlExtractors[source.slug];
    const hardDetailLimit = getEnvNumber(
      env,
      'CRAWLER_MAX_DETAIL_PAGES_PER_SOURCE',
      crawlSourceConfig.source_kind === 'aggregator' ? 200 : 50,
    );
    const fallbackDetailLimit =
      !detailUrlExtractor || source.slug === 'sibasi' ? genericDetailLimit : hardDetailLimit;
    const sourceDetailLimit = getSourceDetailLimit(
      crawlSourceConfig,
      fallbackDetailLimit,
      hardDetailLimit,
    );
    try {
      const recoveredRuns = await recoverStaleCrawlRuns(env, source.id);
      if (recoveredRuns > 0) {
        console.warn(
          `Recovered ${recoveredRuns} stale crawl run${recoveredRuns === 1 ? '' : 's'} for ${source.slug}.`,
        );
      }
    } catch (error) {
      console.warn(
        `Could not recover stale crawl runs for ${source.slug}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    crawlRun = await createCrawlRun(env, source.id, triggerType);
    const crawlContext = {
      diagnostics,
      locale: sourceLocale,
      allowedDomains: crawlSourceConfig.allowed_domains ?? [],
      waitFor: crawlSourceConfig.crawl_hints?.wait_for ?? null,
      waitForImages: crawlSourceConfig.crawl_hints?.wait_for_images,
      scanFullPage: crawlSourceConfig.crawl_hints?.scan_full_page,
    };
    const listingUrls = [...new Set(crawlSourceConfig.start_urls?.filter(Boolean) ?? [])];
    if (!listingUrls.length) {
      throw new Error(`Source "${source.slug}" does not have a start URL`);
    }

    let pagesFetched = 0;
    const listingPages = [];
    let listingDiscoveryComplete = true;
    const listingQueue = [...listingUrls];
    const queuedListings = new Set(listingQueue.map(canonicalizeEventUrl));
    const maxListingPages =
      crawlSourceConfig.source_kind === 'aggregator'
        ? Math.min(40, crawlSourceConfig.crawl_hints?.max_listing_pages ?? 12)
        : listingQueue.length;

    for (let listingIndex = 0; listingIndex < listingQueue.length; listingIndex += 1) {
      if (listingIndex >= maxListingPages) {
        listingDiscoveryComplete = false;
        diagnostics.listing_limit_hit_count = (diagnostics.listing_limit_hit_count ?? 0) + 1;
        break;
      }
      const listingUrl = listingQueue[listingIndex];
      const listingPage = await fetchHtml(listingUrl, userAgent, env, {
        renderMode: sourceRenderMode,
        context: crawlContext,
      });
      pagesFetched += 1;
      recordFetchedPage(diagnostics, listingPage);
      const listingRawPage = await upsertRawPage(
        env,
        source.id,
        crawlRun.id,
        'listing',
        listingPage,
      );
      listingPages.push({ ...listingPage, rawPageId: listingRawPage.id });
      if (crawlSourceConfig.source_kind === 'aggregator') {
        for (const nextUrl of templeSourceAdapters.listingPaginationUrls(
          listingPage.html,
          listingPage.url,
          crawlSourceConfig,
        )) {
          const key = canonicalizeEventUrl(nextUrl);
          if (!sourceAllowsUrl(crawlSourceConfig, nextUrl) || queuedListings.has(key)) continue;
          queuedListings.add(key);
          listingQueue.push(nextUrl);
        }
      }
    }

    const discoveryLimit = sourceDetailLimit + 1;
    let festivalHomePage = null;
    if (
      crawlSourceConfig.crawl_strategy === 'festival-edition' &&
      crawlSourceConfig.festival?.source_url &&
      !listingPages.some(
        (page) =>
          canonicalizeComparableUrl(page.url) ===
          canonicalizeComparableUrl(crawlSourceConfig.festival.source_url),
      )
    ) {
      try {
        festivalHomePage = await fetchHtml(crawlSourceConfig.festival.source_url, userAgent, env, {
          renderMode: sourceRenderMode,
          context: crawlContext,
        });
        pagesFetched += 1;
        recordFetchedPage(diagnostics, festivalHomePage);
      } catch (error) {
        console.warn(
          `Could not fetch festival home page for ${source.slug}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    let detailUrls = discoverDetailUrls(crawlSourceConfig, listingPages, discoveryLimit);
    const inlineProgramLimit = getSourceInlineProgramLimit(
      crawlSourceConfig,
      sourceDetailLimit,
      getEnvNumber(env, 'CRAWLER_MAX_INLINE_PROGRAMS_PER_SOURCE', 200),
    );
    const detailLimit = detailUrls.every((detailUrl) => festivalProgramIndex(detailUrl) !== null)
      ? inlineProgramLimit
      : sourceDetailLimit;
    const detailDiscoveryComplete = listingDiscoveryComplete && detailUrls.length <= detailLimit;

    if (!detailDiscoveryComplete) {
      diagnostics.detail_limit_hit_count += 1;
      detailUrls = detailUrls.slice(0, detailLimit);
    }

    const savedEvents = [];
    const skippedEvents = [];
    const activeDedupeKeys = new Set();
    const activeSourceEventKeys = new Set();
    const existingDedupeKeys = await existingEventDedupeKeys(env, source.id);
    const persistedEdition = await persistFestivalEditionForCrawl({
      env,
      source: crawlSourceConfig,
      sourceId: source.id,
      rawPageId: listingPages[0].rawPageId,
      listingPages,
      festivalHomePage,
      diagnostics,
      userAgent,
    });
    const savedFestival = persistedEdition?.festival ?? null;
    const festivalEditionData = persistedEdition?.editionData ?? null;
    if (persistedEdition) {
      activeDedupeKeys.add(persistedEdition.savedEvent.dedupeKey);
      savedEvents.push(persistedEdition.savedEvent);
    }

    if (!detailUrls.length) {
      const sourceOutcome =
        persistedEdition && source.crawl_strategy === 'festival-edition'
          ? classifySourceOutcome({
              detailUrls: [persistedEdition.editionData.source_url],
              savedEvents,
              diagnostics,
              sourceSlug: source.slug,
            })
          : classifySourceOutcome({
              detailUrls,
              diagnostics,
              sourceSlug: source.slug,
            });
      const runStatus = crawlRunStatusForOutcome(sourceOutcome);
      const archivedEvents =
        source.source_kind !== 'aggregator' &&
        shouldArchiveStaleEvents({
          sourceOutcome,
          diagnostics,
          discoveryComplete: detailDiscoveryComplete,
        })
          ? await archiveStaleEvents(env, source.id, activeDedupeKeys)
          : 0;
      const mutationCounts = crawlEventMutationCounts(
        savedEvents,
        existingDedupeKeys,
        archivedEvents,
      );
      const qaReport = buildCrawlQaReport({
        source,
        sourceOutcome,
        detailUrls,
        savedEvents,
        diagnostics,
      });
      await updateCrawlRun(env, crawlRun.id, {
        status: runStatus,
        finished_at: new Date().toISOString(),
        pages_queued: listingPages.length,
        pages_fetched: pagesFetched,
        pages_parsed: savedEvents.length,
        events_created: mutationCounts.created,
        events_updated: mutationCounts.updated,
        logs: [
          {
            level: 'warn',
            message:
              source.crawl_strategy === 'festival-edition'
                ? `Saved festival edition for source "${source.slug}" without programme child rows.`
                : `No detail URLs were extracted for source "${source.slug}".`,
          },
          {
            level: 'info',
            message: `Source outcome: ${sourceOutcome}`,
          },
          {
            level: 'info',
            message: 'Crawl diagnostics',
            diagnostics,
          },
          {
            level: 'info',
            message: 'Crawl QA report',
            qa: qaReport,
          },
        ],
      });

      return {
        crawlRunId: crawlRun.id,
        source: source.slug,
        status: runStatus,
        sourceOutcome,
        usedGenericExtractor: !detailUrlExtractor,
        renderMode: sourceRenderMode,
        diagnostics,
        qa: qaReport,
        detailUrls,
        events: savedEvents,
        archivedEvents,
      };
    }

    let sourceContext = { listingPages };
    const loadSourceContext = sourceContextLoaders[source.slug];
    if (loadSourceContext) {
      const loaded = await loadSourceContext({
        userAgent,
        env,
        crawlContext,
        diagnostics,
        source,
        crawlRun,
      });
      sourceContext = { ...sourceContext, ...(loaded?.sourceContext ?? {}) };
      pagesFetched += loaded?.pagesFetched ?? 0;
    }

    const eventExtractor = eventExtractors[source.slug] ?? extractGenericEvent;
    const today = toDateInTimeZone(new Date(), source.timezone ?? timeZoneForCity(source.city));
    const oneYearAgo = shiftDateOnlyByYears(today, -1);
    const previousYear = Number(today.slice(0, 4)) - 1;

    const detailCrawlContext = {
      ...crawlContext,
      targetElements: selectorsFor(crawlSourceConfig, 'description'),
    };
    const detailPageCache = new Map(
      crawlSourceConfig.source_kind === 'aggregator'
        ? listingPages.map((page) => [detailPageCacheKey(page.url), page])
        : [],
    );

    const enrichTemplePlace = isKyotoTempleSource(crawlSourceConfig)
      ? createTemplePlaceEnricher({
          fetchPage: async (url) => {
            const page = await fetchHtml(url, userAgent, env, {
              renderMode: 'never',
              context: {
                ...crawlContext,
                allowedDomains: ['ja.kyoto.travel', 'www.kyoto-kankou.or.jp'],
              },
            });
            pagesFetched += 1;
            recordFetchedPage(diagnostics, page);
            await upsertRawPage(env, source.id, crawlRun.id, 'detail', page);
            return page;
          },
          onMiss: (url, error) =>
            console.warn(`Temple place enrichment unavailable (${url}): ${error.message}`),
        })
      : async (event) => event;

    for (const detailUrl of detailUrls) {
      const cacheKey = detailPageCacheKey(detailUrl);
      const cachedDetailPage = detailPageCache.get(cacheKey);
      let detailPage;

      if (cachedDetailPage) {
        diagnostics.detail_page_cache_hit_count += 1;
        detailPage = { ...cachedDetailPage, url: detailUrl };
      } else {
        detailPage = await fetchHtml(detailUrl, userAgent, env, {
          renderMode: sourceRenderMode,
          context: detailCrawlContext,
        });
        detailPageCache.set(cacheKey, detailPage);
        pagesFetched += 1;
        recordFetchedPage(diagnostics, detailPage);
      }
      const extractedFromPage = eventExtractor(
        detailPage.html,
        crawlSourceConfig,
        detailUrl,
        sourceContext,
      );
      const initialNormalizedEvent = normalizeEventSourceTruth(
        savedFestival
          ? { ...extractedFromPage, event_kind: 'festival_program' }
          : extractedFromPage,
        crawlSourceConfig,
      );
      let extractedEvent = assessEventTitle(
        eventExtractor === extractGenericEvent
          ? initialNormalizedEvent
          : withSourceSpecificDescriptionOrigin(initialNormalizedEvent),
        crawlSourceConfig,
        eventExtractor === extractGenericEvent ? 'generic_fallback' : 'source_specific_extractor',
      );
      extractedEvent = resolveEventDescription(extractedEvent, crawlSourceConfig, detailPage);
      extractedEvent = normalizeEventDatePrecision(extractedEvent);
      extractedEvent = await enrichTemplePlace(extractedEvent);

      if (
        shouldRetryDetailWithCrawl4Ai(
          extractedEvent,
          sourceRenderMode,
          detailPage.metadata?.fetched_via,
        )
      ) {
        if (!hasValidEventTitle(extractedEvent)) diagnostics.title_render_retry_count += 1;
        const renderedDetailPage = await fetchHtmlWithCrawl4Ai(
          detailUrl,
          userAgent,
          env,
          detailCrawlContext,
        );
        if (renderedDetailPage) {
          pagesFetched += 1;
          recordFetchedPage(diagnostics, renderedDetailPage);
          const renderedExtractedFromPage = eventExtractor(
            renderedDetailPage.html,
            crawlSourceConfig,
            detailUrl,
            sourceContext,
          );
          const renderedNormalizedEvent = normalizeEventSourceTruth(
            savedFestival
              ? { ...renderedExtractedFromPage, event_kind: 'festival_program' }
              : renderedExtractedFromPage,
            crawlSourceConfig,
          );
          const renderedEvent = assessEventTitle(
            eventExtractor === extractGenericEvent
              ? renderedNormalizedEvent
              : withSourceSpecificDescriptionOrigin(renderedNormalizedEvent),
            crawlSourceConfig,
            eventExtractor === extractGenericEvent
              ? 'generic_fallback'
              : 'source_specific_extractor',
          );
          detailPage = renderedDetailPage;
          detailPageCache.set(cacheKey, renderedDetailPage);
          extractedEvent = normalizeEventDatePrecision(
            resolveEventDescription(renderedEvent, crawlSourceConfig, renderedDetailPage),
          );
        }
      }

      extractedEvent = await enrichTemplePlace(extractedEvent);

      const inlineListing =
        crawlSourceConfig.source_kind === 'aggregator'
          ? listingPages.find((page) => detailPageCacheKey(page.url) === cacheKey)
          : null;
      const detailRawPage = inlineListing
        ? { id: inlineListing.rawPageId }
        : await upsertRawPage(env, source.id, crawlRun.id, 'detail', detailPage);

      const usedGenericExtractor = !eventExtractors[source.slug];
      recordDateExtraction(
        diagnostics,
        detailPage.html,
        crawlSourceConfig,
        extractedEvent,
        usedGenericExtractor,
      );
      recordTitleExtraction(diagnostics, extractedEvent);
      recordDescriptionExtraction(diagnostics, extractedEvent);
      const isFestivalProgram = Boolean(savedFestival);

      const titleExclusionReason =
        getSourceTitleExclusionReason(crawlSourceConfig, extractedEvent._raw_title) ??
        getSourceTitleExclusionReason(crawlSourceConfig, extractedEvent.title);
      if (titleExclusionReason) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: titleExclusionReason,
        });
        continue;
      }

      if (!hasValidEventTitle(extractedEvent)) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: `invalid event title: ${extractedEvent._title_warnings.join(', ')}`,
        });
        continue;
      }

      if (!hasVerifiedEventDate(extractedEvent) && !isFestivalProgram) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: 'missing verifiable event date',
        });
        continue;
      }

      if (hasInvalidEventDate(extractedEvent)) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: 'invalid event date',
        });
        continue;
      }

      if (
        !hasValidEventDescription(extractedEvent) &&
        !(isFestivalProgram && hasValidEventDescription(festivalEditionData))
      ) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: 'missing valid description',
        });
        continue;
      }

      if (source.slug === 'sibasi') {
        if (classifyEventTiming(extractedEvent, today) === 'past') {
          pushSkippedEvent(skippedEvents, diagnostics, {
            detailUrl,
            title: extractedEvent.title,
            reason: 'past event',
          });
          continue;
        }
      }

      const sourceSpecificSkipReason = getSourceSpecificSkipReason(source, extractedEvent);

      if (sourceSpecificSkipReason) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: sourceSpecificSkipReason,
        });
        continue;
      }

      const latestEventDate = getLatestEventDateOnly(extractedEvent);
      const hasOpenEndedSchedule = hasVerifiedOpenEndedSchedule(extractedEvent);
      if (!hasOpenEndedSchedule && latestEventDate && oneYearAgo && latestEventDate < oneYearAgo) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: `older than one year (${latestEventDate})`,
        });
        continue;
      }

      if (!latestEventDate && !hasOpenEndedSchedule) {
        const latestEventYearHint = getLatestEventYearHint(extractedEvent, detailUrl);

        if (latestEventYearHint && latestEventYearHint < previousYear) {
          pushSkippedEvent(skippedEvents, diagnostics, {
            detailUrl,
            title: extractedEvent.title,
            reason: `older than previous year (${latestEventYearHint})`,
          });
          continue;
        }
      }

      extractedEvent = await normalizeEventImagesForSource(extractedEvent, crawlSourceConfig, {
        env,
        userAgent,
        diagnostics,
      });

      if (isKyotoTempleSource(crawlSourceConfig) && !hasExtractedImage(extractedEvent)) {
        extractedEvent = await enrichTemplePlace(extractedEvent);
        extractedEvent = await normalizeEventImagesForSource(extractedEvent, crawlSourceConfig, {
          env,
          userAgent,
          diagnostics,
        });
      }

      if (!hasExtractedImage(extractedEvent) && !isFestivalProgram) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: 'missing image',
        });
        continue;
      }

      const sourceTruthSkipReason = getSourceTruthSkipReason(extractedEvent);
      if (sourceTruthSkipReason) {
        pushSkippedEvent(skippedEvents, diagnostics, {
          detailUrl,
          title: extractedEvent.title,
          reason: sourceTruthSkipReason,
        });
        continue;
      }

      extractedEvent = await checkEventMediums(extractedEvent, crawlSourceConfig, {
        env,
        lookupFn: (key) => storedEventMediums(env, key),
        log: (message) => console.log(message),
      });

      const nativeTranslations = {};
      for (const targetLocale of localesForCity(source.city)) {
        if (targetLocale === sourceLocale) continue;
        if (!sourceHasNativeLocale(source, targetLocale)) continue;

        const nativeTranslation = await fetchNativeLocaleEvent({
          env,
          source,
          sourceLocale,
          targetLocale,
          canonicalEvent: extractedEvent,
          detailPage,
          detailUrl,
          eventExtractor,
          sourceContext,
          userAgent,
          renderMode: sourceRenderMode,
          crawlContext,
          diagnostics,
        });

        if (!nativeTranslation) continue;

        pagesFetched += 1;
        await upsertRawPage(env, source.id, crawlRun.id, 'detail', nativeTranslation.page);
        nativeTranslations[targetLocale] = nativeTranslation.event;
      }

      let dedupeKey = savedFestival
        ? buildFestivalProgramDedupeKey(savedFestival, extractedEvent)
        : buildEventDedupeKey(extractedEvent);
      const templeResult =
        crawlSourceConfig.source_kind === 'aggregator'
          ? await persistTempleEvent({
              env,
              source: crawlSourceConfig,
              rawPageId: detailRawPage.id,
              event: extractedEvent,
              request: supabaseRequest,
            })
          : null;
      const savedEvent = templeResult
        ? templeResult.event
        : savedFestival
          ? await upsertFestivalProgram(
              env,
              source.id,
              detailRawPage.id,
              savedFestival,
              extractedEvent,
            )
          : await upsertEvent(env, source.id, detailRawPage.id, extractedEvent, dedupeKey);
      if (templeResult) {
        dedupeKey = savedEvent.dedupe_key;
        activeSourceEventKeys.add(templeResult.identity.sourceEventKey);
      }
      activeDedupeKeys.add(dedupeKey);
      if (!templeResult)
        await upsertEventScheduleSegments({
          env,
          eventId: savedEvent.id,
          event: extractedEvent,
          request: supabaseRequest,
        });
      const updateCanonical = !templeResult || templeResult.canonical_updated;
      let savedTranslations = [];
      if (templeResult) {
        if (updateCanonical && !['hidden', 'archived'].includes(savedEvent.status)) {
          const translations = await prepareTempleTranslations(
            env,
            crawlSourceConfig,
            savedEvent,
            extractedEvent,
            nativeTranslations,
          );
          const published = await finalizeTempleEvent({
            env,
            sourceId: source.id,
            event: savedEvent,
            translations,
            request: supabaseRequest,
          });
          if (published) savedTranslations = translations.map((row) => row.locale);
        }
      } else {
        savedTranslations = await upsertEventTranslations(
          env,
          crawlSourceConfig,
          savedEvent,
          extractedEvent,
          nativeTranslations,
        );
        await publishEvent(env, savedEvent.id);
      }

      savedEvents.push({
        detailUrl,
        eventId: savedEvent.id,
        dedupeKey,
        title: savedEvent.title,
        titleOrigin: extractedEvent._title_origin,
        titleWarnings: extractedEvent._title_warnings,
        translations: savedTranslations,
        ...(templeResult
          ? {
              sourceEventKey: templeResult.identity.sourceEventKey,
              duplicateCandidates: templeResult.duplicate_candidates,
              canonicalUpdated: templeResult.canonical_updated,
            }
          : {}),
      });
    }

    const usedGenericExtractor = !eventExtractors[source.slug];
    const sourceOutcome = classifySourceOutcome({
      detailUrls,
      savedEvents,
      skippedEvents,
      diagnostics,
      usedGenericExtractor,
      sourceSlug: source.slug,
    });
    const runStatus = crawlRunStatusForOutcome(sourceOutcome);
    const archivedEvents =
      source.source_kind !== 'aggregator' &&
      shouldArchiveStaleEvents({
        sourceOutcome,
        diagnostics,
        skippedEvents,
        discoveryComplete: detailDiscoveryComplete,
      })
        ? await archiveStaleEvents(env, source.id, activeDedupeKeys)
        : 0;
    if (
      source.source_kind === 'aggregator' &&
      sourceOutcome === 'source_ok' &&
      detailDiscoveryComplete &&
      skippedEvents.length === 0
    ) {
      await finishTempleSourceScan({
        env,
        sourceId: source.id,
        seenKeys: activeSourceEventKeys,
        request: supabaseRequest,
      });
    }
    const qaReport = buildCrawlQaReport({
      source,
      sourceOutcome,
      detailUrls,
      savedEvents,
      skippedEvents,
      diagnostics,
    });
    const mutationCounts = crawlEventMutationCounts(
      savedEvents,
      existingDedupeKeys,
      archivedEvents,
    );

    await updateCrawlRun(env, crawlRun.id, {
      status: runStatus,
      finished_at: new Date().toISOString(),
      pages_queued: detailUrls.length + listingPages.length,
      pages_fetched: pagesFetched,
      pages_parsed: savedEvents.length,
      events_created: mutationCounts.created,
      events_updated: mutationCounts.updated,
      logs: [
        {
          level: 'info',
          message: `Crawl4AI render mode: ${sourceRenderMode}`,
        },
        {
          level: 'info',
          message: `Source outcome: ${sourceOutcome}`,
        },
        {
          level: 'info',
          message: 'Crawl diagnostics',
          diagnostics,
        },
        {
          level: 'info',
          message: 'Crawl QA report',
          qa: qaReport,
        },
        ...(usedGenericExtractor
          ? [
              {
                level: 'warn',
                message:
                  'Used generic fallback extraction; review output and add a source-specific extractor when needed.',
              },
            ]
          : []),
        ...savedEvents.map((savedEvent) => ({
          level: 'info',
          message: `Stored event ${savedEvent.eventId} from ${savedEvent.detailUrl}`,
        })),
        ...skippedEvents.map((skippedEvent) => ({
          level: 'info',
          message: `Skipped ${skippedEvent.reason ?? 'event'} from ${skippedEvent.detailUrl}${skippedEvent.title ? ` (${skippedEvent.title})` : ''}`,
        })),
        ...(archivedEvents > 0
          ? [
              {
                level: 'info',
                message: `Archived ${archivedEvents} stale event${archivedEvents === 1 ? '' : 's'} not seen in this crawl.`,
              },
            ]
          : []),
      ],
    });

    return {
      crawlRunId: crawlRun.id,
      source: source.slug,
      status: runStatus,
      sourceOutcome,
      usedGenericExtractor,
      renderMode: sourceRenderMode,
      diagnostics,
      qa: qaReport,
      detailUrls,
      events: savedEvents,
      archivedEvents,
    };
  } catch (error) {
    // A robots.txt block is the site's choice, not a crawler fault: the source counts as blocked
    // (degraded), so one such site doesn't mark the whole city's crawl cycle as failed.
    const blockedByRobots = isRobotsBlockError(error);
    const failedStatus = blockedByRobots ? 'partial_success' : 'failed';
    const failedOutcome = blockedByRobots ? 'source_blocked' : 'source_failed';
    if (crawlRun?.id) {
      try {
        await updateCrawlRun(env, crawlRun.id, {
          status: failedStatus,
          finished_at: new Date().toISOString(),
          error_message: error instanceof Error ? error.message : String(error),
          logs: [
            {
              level: blockedByRobots ? 'warn' : 'error',
              message: `Source outcome: ${failedOutcome}`,
            },
            {
              level: 'info',
              message: 'Crawl diagnostics',
              diagnostics,
            },
          ],
        });
      } catch (updateError) {
        console.warn(
          `Could not mark failed crawl run ${crawlRun.id}: ${
            updateError instanceof Error ? updateError.message : String(updateError)
          }`,
        );
      }
    }

    return {
      crawlRunId: crawlRun?.id ?? null,
      source: source?.slug ?? sourceSlug,
      status: failedStatus,
      sourceOutcome: failedOutcome,
      diagnostics,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export {
  missingDateCanMeanNoCurrentEventSources,
  emptyDetailUrlsMeanNoCurrentEventSources,
  getInvalidRequiredEventFields,
  shouldRetryDetailWithCrawl4Ai,
  discoverDetailUrls,
  extractEventForReview,
  crawlSource,
};
