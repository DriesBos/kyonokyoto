// CLI entry point for one crawl run. The crawler code lives in the modules below;
// this file re-exports the names scripts and tests import from run-once.mjs.
import { pathToFileURL } from 'node:url';
import { main } from './main.mjs';

export {
  getInvalidRequiredEventFields,
  shouldRetryDetailWithCrawl4Ai,
  discoverDetailUrls,
  extractEventForReview,
} from './crawl-source.mjs';
export {
  hasInvalidEventDate,
  hasVerifiedOpenEndedSchedule,
  hasVerifiedEventDate,
  normalizeEventDatePrecision,
  normalizeHumanDateText,
  parseGenericDateRange,
  parseKyoceraDateRange,
  extractBestDateCandidate,
  extractBestDateText,
} from './dates.mjs';
export {
  archiveStaleEvents,
  assertScheduleSegmentStorage,
  crawlEventMutationCounts,
  publishEvent,
  recoverStaleCrawlRuns,
  sanitizePostgresJson,
  sanitizePostgresText,
  stripInlineImageData,
  upsertRawPage,
  upsertEvent,
  upsertFestivalEdition,
  upsertFestivalProgram,
  buildFestivalProgramDedupeKey,
} from './db.mjs';
export {
  classifySourceOutcome,
  crawlRunStatusForOutcome,
  createCrawlDiagnostics,
  recordFetchedPage,
  recordSkippedEvent,
  shouldArchiveStaleEvents,
} from './diagnostics.mjs';
export {
  hasExtractedImage,
  hasUsableImageCandidate,
  normalizeEventImagesForSource,
} from './event-media.mjs';
export { extractChushinDetailUrls, extractChushinEvent } from './extractors/chushin.mjs';
export { extractFukudaListingUrlsBySchedule } from './extractors/fukuda.mjs';
export {
  extractHongKongPalaceMuseumDetailUrls,
  extractHongKongPalaceMuseumEvent,
} from './extractors/hong-kong-palace-museum.mjs';
export {
  detailUrlExtractors,
  eventExtractors,
  extractSourceSpecificDetailUrls,
  getSourceSpecificSkipReason,
  sourceContextLoaders,
  sourceSpecificSkipMatchers,
} from './extractors/index.mjs';
export { extractJpsHongKongDetailUrls } from './extractors/jps-hong-kong.mjs';
export { extractKarimokuCommonsEvent } from './extractors/karimoku-commons.mjs';
export {
  extractKiangMalingueEvent,
  extractKiangMalingueHongKongDetailUrls,
} from './extractors/kiang-malingue.mjs';
export { extractMplusDetailUrls, extractMplusEvent } from './extractors/mplus.mjs';
export { extractRakuMuseumEvent } from './extractors/raku-museum.mjs';
export { extractSenOkuEvent } from './extractors/sen-oku.mjs';
export { extractTenChanceryCurrentDetailUrls } from './extractors/ten-chancery.mjs';
export { extractVillepinCurrentDetailUrls } from './extractors/villepin.mjs';
export {
  persistFestivalEditionForCrawl,
  extractFestivalEditionMedia,
} from './festival-edition.mjs';
export {
  classifyFetchResult,
  getRetryDelayMs,
  decodeHtmlResponseBytes,
  fetchHtml,
} from './fetch.mjs';
export { extractGenericEvent } from './generic-extractor.mjs';
export { extractMeta, selectElements } from './html.mjs';
export { parseImageDimensionsFromBytes } from './images.mjs';
export {
  extractLocaleUrlsFromHtml,
  isUsableNativeLocaleUrl,
  nativeLocaleEventMatchesCanonical,
  getSourceLocale,
  sourceHasNativeLocale,
  shouldMachineTranslateMissingLocales,
  withSourceLocaleConfig,
} from './locales.mjs';
export {
  assertSafeRemoteUrl,
  fetchRemote,
  isPublicIpAddress,
  isRobotsBlockError,
  isUrlAllowedByRobotsText,
} from './net-safety.mjs';
export {
  buildRendererEnv,
  resolveRendererNavigationUrl,
  createJsonLinesRenderer,
  closeCrawl4AiRenderer,
  getCrawl4AiRenderMode,
} from './render.mjs';
export {
  getSourceDetailLimit,
  getSourceInlineProgramLimit,
  getSourceTitleExclusionReason,
  getSourceRenderMode,
} from './source-options.mjs';
export { assignEventCoordinates, getSourceTruthSkipReason } from './source-truth.mjs';
export {
  assessEventTitle,
  hasValidEventDescription,
  hasValidEventTitle,
  resolveEventDescription,
  withSourceSpecificDescriptionOrigin,
} from './text-quality.mjs';
export {
  buildTranslationSourceContentHash,
  buildEventTranslationPayload,
  buildMachineTranslatedEvent,
  reconcileUnavailableTargetTranslation,
  translateTextFields,
  upsertEventTranslation,
  upsertEventTranslations,
} from './translations.mjs';
export { detailPageCacheKey, extractGenericDetailUrls } from './urls.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
