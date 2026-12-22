import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import {
  isCrawlEnabled,
  loadSourcesConfig,
  normalizeCity,
} from '../../../data/sources/source-config.mjs';
import {
  crawlBatchExitCode,
  normalizeCrawlTriggerType,
} from '../../../scripts/crawl-cycle-utils.mjs';
import { applyEnvToProcess, getArg, getNumberArg } from './cli-env.mjs';
import { crawlSource } from './crawl-source.mjs';
import { assertScheduleSegmentStorage } from './db.mjs';
import { envPath } from './paths.mjs';
import { defaultRawSnapshotDir } from './raw-snapshots.mjs';
import { closeCrawl4AiRenderer, getCrawl4AiRenderMode } from './render.mjs';

async function main() {
  const envContents = await readFile(envPath, 'utf8');
  const fileEnv = parseEnv(envContents);
  applyEnvToProcess(fileEnv);
  const env = { ...fileEnv, ...process.env };
  // a real crawl keeps each page's HTML as a local debug snapshot (raw-snapshots.mjs)
  env.RAW_SNAPSHOT_DIR ||= defaultRawSnapshotDir;
  const city = normalizeCity(getArg('city', 'kyoto'));
  if (!city) {
    throw new Error(`Unsupported source city "${getArg('city')}"`);
  }
  const sourceSlug = getArg('source', 'kyoto-art-center');
  const userAgent = env.CRAWLER_USER_AGENT ?? 'kyo-no-kyoto-bot/0.1';
  const genericDetailLimit = getNumberArg('generic-limit', 8);
  const triggerType = normalizeCrawlTriggerType(getArg('trigger', 'manual'));
  const renderMode = getCrawl4AiRenderMode(env);
  const configuredSources = await loadSourcesConfig({ city });
  const sourceOverrides = Object.fromEntries(
    configuredSources.map((source) => [source.slug, source]),
  );

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in apps/crawler/.env');
  }

  await assertScheduleSegmentStorage(env);

  const sourceSlugs =
    sourceSlug === 'all'
      ? configuredSources.filter(isCrawlEnabled).map((source) => source.slug)
      : [sourceSlug];

  const results = [];

  try {
    for (const slug of sourceSlugs) {
      const result = await crawlSource({
        env,
        sourceSlug: slug,
        userAgent,
        sourceOverrides,
        genericDetailLimit,
        renderMode,
        triggerType,
      });
      results.push(result);
      console.log(JSON.stringify(result, null, 2));

      if (result.status === 'failed' && sourceSlug !== 'all') {
        throw new Error(result.error);
      }
      if (result.status !== 'success' && sourceSlug !== 'all') process.exitCode = 2;
    }
  } finally {
    closeCrawl4AiRenderer();
  }

  if (sourceSlug === 'all') {
    const healthy = results.filter((result) => result.status === 'success');
    const degraded = results.filter((result) => result.status === 'partial_success');
    const failed = results.filter((result) => result.status === 'failed');
    const unhealthy = [...degraded, ...failed];
    console.log(
      JSON.stringify(
        {
          status: failed.length ? 'failed' : degraded.length ? 'partial_success' : 'success',
          city,
          sources_total: results.length,
          sources_succeeded: healthy.length,
          sources_degraded: degraded.length,
          sources_failed: failed.length,
          unhealthy_sources: unhealthy.map((result) => ({
            source: result.source,
            outcome: result.sourceOutcome,
            error: result.error,
          })),
          failed_sources: failed.map((result) => ({
            source: result.source,
            error: result.error,
          })),
        },
        null,
        2,
      ),
    );
    const exitCode = crawlBatchExitCode(results);
    if (exitCode) process.exitCode = exitCode;
  }
}

export { main };
