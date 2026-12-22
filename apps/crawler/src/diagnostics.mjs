import { getEnvNumber } from './cli-env.mjs';
import {
  emptyDetailUrlsMeanNoCurrentEventSources,
  missingDateCanMeanNoCurrentEventSources,
} from './crawl-source.mjs';
import { hasValidEventTitle } from './text-quality.mjs';

function createCrawlDiagnostics(env = {}) {
  return {
    fetched_static_count: 0,
    fetched_crawl4ai_count: 0,
    retry_count: 0,
    bot_challenge_count: 0,
    js_shell_count: 0,
    empty_or_suspicious_count: 0,
    missing_image_count: 0,
    skipped_past_count: 0,
    skipped_old_count: 0,
    skipped_missing_date_count: 0,
    skipped_invalid_date_count: 0,
    skipped_missing_description_count: 0,
    skipped_invalid_title_count: 0,
    skipped_other_count: 0,
    crawl4ai_render_count: 0,
    crawl4ai_render_limit: getEnvNumber(env, 'CRAWL4AI_MAX_RENDERS_PER_SOURCE', 5),
    crawl4ai_render_skipped_count: 0,
    detail_limit_hit_count: 0,
    detail_page_cache_hit_count: 0,
    image_dimension_probe_count: 0,
    image_dimension_probe_rejected_count: 0,
    image_dimension_probe_failed_count: 0,
    robots_checked_count: 0,
    robots_blocked_count: 0,
    unhealthy_fetch_count: 0,
    date_extractions: [],
    title_extractions: [],
    title_render_retry_count: 0,
    description_extractions: [],
    description_recovered_count: 0,
    description_rejected_count: 0,
    description_missing_count: 0,
  };
}

function recordFetchedPage(diagnostics, fetched) {
  if (!diagnostics || !fetched?.metadata) return;

  if (fetched.metadata.fetched_via === 'crawl4ai') {
    diagnostics.fetched_crawl4ai_count += 1;
  } else if (fetched.metadata.fetched_via === 'fetch') {
    diagnostics.fetched_static_count += 1;
  }

  const classification = fetched.metadata.fetch_classification;
  if (classification === 'bot_challenge') diagnostics.bot_challenge_count += 1;
  if (classification === 'js_shell') diagnostics.js_shell_count += 1;
  if (classification === 'empty_or_suspicious') diagnostics.empty_or_suspicious_count += 1;
  if (
    classification &&
    !['ok', 'js_shell', 'empty_or_suspicious', 'bot_challenge'].includes(classification)
  ) {
    diagnostics.unhealthy_fetch_count += 1;
  }

  const attempts = Number(fetched.metadata.fetch_attempts ?? 1);
  if (Number.isFinite(attempts) && attempts > 1) {
    diagnostics.retry_count += attempts - 1;
  }

  const fallbackClassification = fetched.metadata.fallback_from?.fetch_classification;
  if (fallbackClassification === 'bot_challenge') diagnostics.bot_challenge_count += 1;
  if (fallbackClassification === 'js_shell') diagnostics.js_shell_count += 1;
  if (fallbackClassification === 'empty_or_suspicious') diagnostics.empty_or_suspicious_count += 1;
}

function recordSkippedEvent(diagnostics, reason) {
  if (!diagnostics) return;

  if (reason === 'missing image') {
    diagnostics.missing_image_count += 1;
  } else if (reason === 'past event') {
    diagnostics.skipped_past_count += 1;
  } else if (/older than/.test(reason ?? '')) {
    diagnostics.skipped_old_count += 1;
  } else if (reason === 'missing verifiable event date') {
    diagnostics.skipped_missing_date_count += 1;
  } else if (/^invalid event date/.test(reason ?? '')) {
    diagnostics.skipped_invalid_date_count += 1;
  } else if (reason === 'missing valid description') {
    diagnostics.skipped_missing_description_count += 1;
  } else if (/^invalid event title/.test(reason ?? '')) {
    diagnostics.skipped_invalid_title_count += 1;
  } else {
    diagnostics.skipped_other_count += 1;
  }
}

function recordTitleExtraction(diagnostics, event) {
  if (!diagnostics || diagnostics.title_extractions.length >= 20) return;

  diagnostics.title_extractions.push({
    url: event?.source_url ?? null,
    title: event?.title ?? null,
    origin: event?._title_origin ?? 'unknown',
    valid: hasValidEventTitle(event),
    warnings: event?._title_warnings ?? [],
    candidates: event?._title_candidates ?? [],
  });
}

function recordDescriptionExtraction(diagnostics, event) {
  if (!diagnostics) return;

  if (event?._description_recovered) diagnostics.description_recovered_count += 1;
  if (!event?._description_valid && event?._description_rejections?.length) {
    diagnostics.description_rejected_count += 1;
  }
  if (!event?.description) diagnostics.description_missing_count += 1;
  if (diagnostics.description_extractions.length >= 20) return;

  diagnostics.description_extractions.push({
    url: event?.source_url ?? null,
    origin: event?._description_origin ?? 'unknown',
    valid: event?._description_valid !== false && Boolean(event?.description),
    recovered: Boolean(event?._description_recovered),
    rejections: event?._description_rejections ?? [],
  });
}

function pushSkippedEvent(skippedEvents, diagnostics, skippedEvent) {
  skippedEvents.push(skippedEvent);
  recordSkippedEvent(diagnostics, skippedEvent.reason);
}

function classifySourceOutcome({
  detailUrls = [],
  savedEvents = [],
  skippedEvents = [],
  diagnostics = {},
  usedGenericExtractor = false,
  sourceSlug = null,
}) {
  const hasFetchHealthIssue =
    diagnostics.bot_challenge_count > 0 ||
    diagnostics.js_shell_count > 0 ||
    diagnostics.empty_or_suspicious_count > 0 ||
    diagnostics.crawl4ai_render_skipped_count > 0 ||
    diagnostics.detail_limit_hit_count > 0 ||
    diagnostics.robots_blocked_count > 0 ||
    diagnostics.unhealthy_fetch_count > 0;

  if (!detailUrls.length) {
    if (hasFetchHealthIssue) return 'source_blocked';
    return emptyDetailUrlsMeanNoCurrentEventSources.has(sourceSlug)
      ? 'source_no_current_events'
      : 'source_empty';
  }

  if (
    diagnostics.skipped_invalid_title_count > 0 ||
    diagnostics.skipped_missing_description_count > 0 ||
    diagnostics.description_rejected_count > 0 ||
    diagnostics.description_missing_count > 0 ||
    (savedEvents.length > 0 &&
      (diagnostics.missing_image_count > 0 || diagnostics.skipped_missing_date_count > 0))
  ) {
    return 'source_needs_review';
  }

  if (savedEvents.length > 0 && hasFetchHealthIssue) return 'source_degraded';
  if (savedEvents.length > 0) return 'source_ok';
  if (hasFetchHealthIssue) return 'source_blocked';
  if (
    skippedEvents.length &&
    skippedEvents.every((event) => /past event|older than/.test(event.reason ?? ''))
  ) {
    return 'source_no_current_events';
  }
  if (
    missingDateCanMeanNoCurrentEventSources.has(sourceSlug) &&
    skippedEvents.length &&
    skippedEvents.every((event) =>
      /past event|older than|missing verifiable event date/.test(event.reason ?? ''),
    )
  ) {
    return 'source_no_current_events';
  }
  if (
    diagnostics.missing_image_count > 0 ||
    diagnostics.skipped_missing_date_count > 0 ||
    diagnostics.skipped_missing_description_count > 0
  ) {
    return 'source_needs_review';
  }
  return 'source_empty';
}

function crawlRunStatusForOutcome(sourceOutcome) {
  return ['source_ok', 'source_no_current_events'].includes(sourceOutcome)
    ? 'success'
    : sourceOutcome === 'source_failed'
      ? 'failed'
      : 'partial_success';
}

function shouldArchiveStaleEvents({
  sourceOutcome,
  diagnostics = {},
  skippedEvents = [],
  discoveryComplete = true,
}) {
  if (!discoveryComplete || !['source_ok', 'source_no_current_events'].includes(sourceOutcome)) {
    return false;
  }

  if (
    diagnostics.bot_challenge_count > 0 ||
    diagnostics.js_shell_count > 0 ||
    diagnostics.empty_or_suspicious_count > 0 ||
    diagnostics.crawl4ai_render_skipped_count > 0 ||
    diagnostics.detail_limit_hit_count > 0 ||
    diagnostics.robots_blocked_count > 0 ||
    diagnostics.unhealthy_fetch_count > 0
  ) {
    return false;
  }

  return skippedEvents.every((event) => /past event|older than/.test(event.reason ?? ''));
}

export {
  createCrawlDiagnostics,
  recordFetchedPage,
  recordSkippedEvent,
  recordTitleExtraction,
  recordDescriptionExtraction,
  pushSkippedEvent,
  classifySourceOutcome,
  crawlRunStatusForOutcome,
  shouldArchiveStaleEvents,
};
