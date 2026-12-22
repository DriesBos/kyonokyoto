import { createHash } from 'node:crypto';
import { buildScheduleSegmentRows } from './schedule-segments.mjs';
import { canonicalizeEventUrl } from '../../../packages/shared/event-dedupe.mjs';
import { getEnvNumber } from './cli-env.mjs';
import { writeRawSnapshot } from './raw-snapshots.mjs';

const maxRawHtmlBytes = 1_000_000;

function sanitizePostgresText(value) {
  return typeof value === 'string' ? value.replace(/\u0000/g, '') : value;
}

function stripInlineImageData(value) {
  if (typeof value !== 'string') return value;

  return value
    .replace(
      /(["'])data:image\/[a-z0-9.+-]+(?:;[a-z0-9!#$&^_.+-]+=[^;,]*)*;base64,[a-z0-9+/=_\s-]+(?=\1)/giu,
      '$1data:,',
    )
    .replace(
      /(url\(\s*)data:image\/[a-z0-9.+-]+(?:;[a-z0-9!#$&^_.+-]+=[^;,]*)*;base64,[a-z0-9+/=_\s-]+(?=\s*\))/giu,
      '$1data:,',
    )
    .replace(
      /data:image\/[a-z0-9.+-]+(?:;[a-z0-9!#$&^_.+-]+=[^;,]*)*;base64,[a-z0-9+/=_-]+/giu,
      'data:,',
    );
}

function sanitizePostgresJson(value) {
  if (typeof value === 'string') return sanitizePostgresText(value);
  if (Array.isArray(value)) return value.map(sanitizePostgresJson);
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, currentValue]) => [key, sanitizePostgresJson(currentValue)]),
  );
}

async function supabaseRequest({ env, path, method = 'GET', body = null }) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'return=representation,resolution=merge-duplicates',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(getEnvNumber(env, 'CRAWLER_API_TIMEOUT_MS', 30000)),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Supabase request failed (${response.status}) for ${path}: ${errorText}`);
  }

  return response.status === 204 ? null : response.json();
}

async function getSourceBySlug(env, slug) {
  const rows = await supabaseRequest({
    env,
    path: `sources?slug=eq.${encodeURIComponent(slug)}&select=*`,
  });

  if (!rows?.length) {
    throw new Error(`Could not find source with slug "${slug}" in public.sources`);
  }

  return rows[0];
}

async function createCrawlRun(env, sourceId, triggerType) {
  const rows = await supabaseRequest({
    env,
    path: 'crawl_runs',
    method: 'POST',
    body: [
      {
        source_id: sourceId,
        status: 'running',
        trigger_type: triggerType,
        started_at: new Date().toISOString(),
      },
    ],
  });

  return rows[0];
}

async function recoverStaleCrawlRuns(env, sourceId, request = supabaseRequest, now = new Date()) {
  const finishedAt = now.toISOString();
  const staleBefore = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();
  const rows = await request({
    env,
    path: `crawl_runs?source_id=eq.${encodeURIComponent(
      sourceId,
    )}&status=eq.running&started_at=lt.${encodeURIComponent(staleBefore)}`,
    method: 'PATCH',
    body: {
      status: 'failed',
      finished_at: finishedAt,
      error_message: 'Recovered stale crawl run before starting a new source crawl.',
    },
  });

  return rows?.length ?? 0;
}

async function updateCrawlRun(env, crawlRunId, patch) {
  const rows = await supabaseRequest({
    env,
    path: `crawl_runs?id=eq.${crawlRunId}`,
    method: 'PATCH',
    body: patch,
  });

  return rows?.[0] ?? null;
}

// Stores the page's row (ids, URL, hash, metadata) in Supabase and its HTML as a local snapshot file
// (raw-snapshots.mjs). The HTML itself no longer goes to the database.
async function upsertRawPage(
  env,
  sourceId,
  crawlRunId,
  pageKind,
  fetched,
  request = supabaseRequest,
  writeSnapshot = writeRawSnapshot,
) {
  const storedHtml = stripInlineImageData(sanitizePostgresText(fetched.html));
  const storedHtmlBytes = Buffer.byteLength(storedHtml, 'utf8');
  const omitSnapshot = storedHtmlBytes > maxRawHtmlBytes;
  const contentHash = createHash('sha256').update(storedHtml).digest('hex');
  const fetchedAt = new Date().toISOString();
  const rows = await request({
    env,
    path: 'raw_pages?on_conflict=source_id,url,content_hash',
    method: 'POST',
    body: [
      {
        source_id: sourceId,
        crawl_run_id: crawlRunId,
        url: sanitizePostgresText(fetched.url),
        canonical_url: sanitizePostgresText(fetched.response.url),
        page_kind: pageKind,
        http_status: fetched.response.status,
        content_type: sanitizePostgresText(fetched.contentType),
        title: sanitizePostgresText(fetched.title),
        raw_html: null,
        extracted_text: null,
        metadata: sanitizePostgresJson({
          ...(fetched.metadata ?? {}),
          final_url: fetched.response.url,
          raw_html_bytes: storedHtmlBytes,
          ...(omitSnapshot ? { raw_html_omitted: true } : {}),
        }),
        content_hash: contentHash,
        fetched_at: fetchedAt,
      },
    ],
  });

  if (!omitSnapshot) {
    try {
      await writeSnapshot(env, {
        raw_page_id: rows[0]?.id ?? null,
        source_id: sourceId,
        url: fetched.url,
        canonical_url: fetched.response.url,
        page_kind: pageKind,
        content_hash: contentHash,
        fetched_at: fetchedAt,
        metadata: fetched.metadata ?? {},
        html: storedHtml,
      });
    } catch (error) {
      // debug evidence only: a full or read-only disk must not fail the crawl
      console.warn(
        `Raw snapshot not saved for ${fetched.url}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  return rows[0];
}

async function upsertEvent(env, sourceId, rawPageId, eventData, dedupeKey, fetchImpl = fetch) {
  buildScheduleSegmentRows('__preflight__', eventData);

  if (eventData.event_kind === 'festival' && !eventData.festival_slug) {
    throw new Error('Festival edition requires festival_slug');
  }
  if (eventData.event_kind === 'festival_program' && !eventData.festival_id) {
    throw new Error('Festival program requires festival_id');
  }

  const persistedEventData = Object.fromEntries(
    Object.entries(eventData).filter(
      ([key]) => !key.startsWith('_') && key !== 'schedule_segments',
    ),
  );
  const eventPayload = {
    ...persistedEventData,
    source_id: sourceId,
    raw_page_id: rawPageId,
    dedupe_key: dedupeKey,
    status: 'draft',
    extraction_confidence: persistedEventData.extraction_confidence ?? 0.6,
    last_seen_at: new Date().toISOString(),
  };

  const response = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/events?on_conflict=dedupe_key`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'return=representation,resolution=merge-duplicates',
    },
    body: JSON.stringify([eventPayload]),
    signal: AbortSignal.timeout(getEnvNumber(env, 'CRAWLER_API_TIMEOUT_MS', 30000)),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Supabase request failed (${response.status}) for events?on_conflict=dedupe_key: ${errorText}`,
    );
  }

  const rows = await response.json();
  return rows[0];
}

function assertFestivalSlug(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('Festival slug must contain lowercase letters, numbers, and hyphens');
  }
}

async function upsertFestivalEdition(env, sourceId, rawPageId, eventData, fetchImpl = fetch) {
  assertFestivalSlug(eventData.festival_slug);
  if (!eventData.city) throw new Error('Festival edition requires city');

  return upsertEvent(
    env,
    sourceId,
    rawPageId,
    { ...eventData, event_kind: 'festival', festival_id: null },
    `festival:${eventData.city}:${eventData.festival_slug}`,
    fetchImpl,
  );
}

function buildFestivalProgramDedupeKey(festival, eventData) {
  if (!festival?.id || festival.event_kind !== 'festival') {
    throw new Error('Festival program requires a saved festival edition');
  }

  const externalId =
    typeof eventData.external_id === 'string' ? eventData.external_id.normalize('NFKC').trim() : '';
  const programUrl = canonicalizeEventUrl(eventData.source_url);
  const festivalUrl = canonicalizeEventUrl(festival.source_url);
  const title = typeof eventData.title === 'string' ? eventData.title.normalize('NFKC').trim() : '';
  const identity = externalId
    ? `id:${externalId}`
    : programUrl && programUrl !== festivalUrl
      ? `url:${programUrl}`
      : title
        ? `title:${title}`
        : null;

  if (!identity) {
    throw new Error('Festival program requires external_id, own URL, or title for identity');
  }
  return `festival-program:${festival.id}:${identity}`;
}

async function upsertFestivalProgram(
  env,
  sourceId,
  rawPageId,
  festival,
  eventData,
  fetchImpl = fetch,
) {
  const dedupeKey = buildFestivalProgramDedupeKey(festival, eventData);
  return upsertEvent(
    env,
    sourceId,
    rawPageId,
    {
      ...eventData,
      city: festival.city,
      event_kind: 'festival_program',
      festival_id: festival.id,
      festival_slug: null,
      institution_name: eventData.institution_name ?? null,
      date_text: eventData.date_text ?? null,
      source_url: eventData.source_url ?? null,
    },
    dedupeKey,
    fetchImpl,
  );
}

async function assertScheduleSegmentStorage(env, request = supabaseRequest) {
  await request({
    env,
    path: 'event_schedule_segments?select=id&limit=0',
  });
}

async function publishEvent(env, eventId, request = supabaseRequest) {
  const rows = await request({
    env,
    path: `events?id=eq.${encodeURIComponent(eventId)}`,
    method: 'PATCH',
    body: { status: 'published' },
  });

  return rows?.[0] ?? null;
}

async function archiveStaleEvents(env, sourceId, activeDedupeKeys, request = supabaseRequest) {
  const rows = [];
  let offset = 0;

  while (true) {
    const page =
      (await request({
        env,
        path: `events?source_id=eq.${encodeURIComponent(
          sourceId,
        )}&status=eq.published&select=id,dedupe_key&order=id.asc&limit=1000&offset=${offset}`,
      })) ?? [];
    if (!page.length) break;

    rows.push(...page);
    offset += page.length;
  }

  const staleIds = rows.filter((row) => !activeDedupeKeys.has(row.dedupe_key)).map((row) => row.id);

  let archivedCount = 0;

  for (let index = 0; index < staleIds.length; index += 100) {
    const staleIdBatch = staleIds.slice(index, index + 100);
    const archivedRows = await request({
      env,
      path: `events?id=in.(${staleIdBatch.join(',')})`,
      method: 'PATCH',
      body: {
        status: 'archived',
      },
    });

    archivedCount += archivedRows?.length ?? 0;
  }

  return archivedCount;
}

async function existingEventDedupeKeys(env, sourceId, request = supabaseRequest) {
  const rows = await request({
    env,
    path: `events?source_id=eq.${encodeURIComponent(sourceId)}&select=dedupe_key&limit=10000`,
  });
  return new Set((rows ?? []).map((row) => row.dedupe_key).filter(Boolean));
}

function crawlEventMutationCounts(savedEvents, existingDedupeKeys, archivedEvents = 0) {
  const dedupeKeys = new Set(savedEvents.map((event) => event.dedupeKey).filter(Boolean));
  const created = [...dedupeKeys].filter((key) => !existingDedupeKeys.has(key)).length;
  const upserted = dedupeKeys.size - created;
  return { created, updated: upserted + archivedEvents };
}

export {
  maxRawHtmlBytes,
  sanitizePostgresText,
  stripInlineImageData,
  sanitizePostgresJson,
  supabaseRequest,
  getSourceBySlug,
  createCrawlRun,
  recoverStaleCrawlRuns,
  updateCrawlRun,
  upsertRawPage,
  upsertEvent,
  assertFestivalSlug,
  upsertFestivalEdition,
  buildFestivalProgramDedupeKey,
  upsertFestivalProgram,
  assertScheduleSegmentStorage,
  publishEvent,
  archiveStaleEvents,
  existingEventDedupeKeys,
  crawlEventMutationCounts,
};
