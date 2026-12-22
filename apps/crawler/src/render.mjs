import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { lookup as lookupHost } from 'node:dns/promises';
import { envFlag, getArg, getEnvNumber } from './cli-env.mjs';
import { buildStaticFetchHeaders, waitForDomainDelay } from './fetch.mjs';
import {
  escapeHtmlAttribute,
  getImageCandidateDimensions,
  isSmallImageCandidate,
  isUnsafeImageUrl,
} from './images.mjs';
import { assertRobotsAllowed, assertSafeRemoteUrl, fetchRemote } from './net-safety.mjs';
import { crawl4AiFetchPath, localVenvPython } from './paths.mjs';
import { canonicalizeComparableUrl, sourceAllowsUrl } from './urls.mjs';

let crawl4AiDisabled = false;

let crawl4AiRenderer = null;

function getCrawl4AiRenderMode(env) {
  const value = getArg('render', env.CRAWL4AI_RENDER_MODE ?? 'auto').toLowerCase();
  return ['auto', 'always', 'never'].includes(value) ? value : 'auto';
}

const rendererEnvKeys = [
  'PATH',
  'HOME',
  'TMPDIR',
  'TMP',
  'TEMP',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TZ',
  'VIRTUAL_ENV',
  'PYTHONHOME',
  'PYTHONPATH',
  'PLAYWRIGHT_BROWSERS_PATH',
  'CRAWL4_AI_BASE_DIRECTORY',
  'XDG_CACHE_HOME',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
];

function buildRendererEnv(env = process.env) {
  return Object.fromEntries(
    rendererEnvKeys.filter((key) => env[key] !== undefined).map((key) => [key, env[key]]),
  );
}

// Talks to `crawl4ai-fetch.py --serve`: one JSON request line in, one JSON
// response line out. The child (and its browser) stays alive between renders
// and is restarted after a timeout, crash, or oversized response.
function createJsonLinesRenderer(command, args, options = {}) {
  const { maxOutputBytes = 20 * 1024 * 1024, ...spawnOptions } = options;
  let child = null;
  let pending = null;
  let queue = Promise.resolve();
  let nextId = 1;
  let stdoutBuffer = '';
  let stderrTail = '';

  const stop = (error) => {
    const current = child;
    child = null;
    current?.kill('SIGKILL');
    if (pending) {
      const request = pending;
      pending = null;
      clearTimeout(request.timer);
      request.reject(error);
    }
  };

  const handleLine = (line) => {
    if (!line.trim()) return;
    let payload;
    try {
      payload = JSON.parse(line);
    } catch (error) {
      stop(new Error(`Could not parse ${command} JSON output: ${error.message}`));
      return;
    }
    if (!pending || payload?.id !== pending.id) return;
    const request = pending;
    pending = null;
    clearTimeout(request.timer);
    request.resolve(payload);
  };

  const start = () => {
    const proc = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], ...spawnOptions });
    child = proc;
    stdoutBuffer = '';
    stderrTail = '';

    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      if (child !== proc) return;
      stdoutBuffer += chunk;
      let newlineIndex;
      while (child === proc && (newlineIndex = stdoutBuffer.indexOf('\n')) !== -1) {
        const line = stdoutBuffer.slice(0, newlineIndex);
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        handleLine(line);
      }
      if (child === proc && Buffer.byteLength(stdoutBuffer) > maxOutputBytes) {
        stop(new Error(`${command} output exceeded ${maxOutputBytes} bytes`));
      }
    });
    proc.stderr.on('data', (chunk) => {
      stderrTail = `${stderrTail}${chunk}`.slice(-4000);
    });
    proc.stdin.on('error', () => {});
    proc.on('error', (error) => {
      if (child === proc) stop(error);
    });
    proc.on('close', (code, signal) => {
      if (child !== proc) return;
      stop(new Error(stderrTail.trim() || `${command} exited with ${signal ?? `status ${code}`}`));
    });

    // An idle renderer must not keep the crawler process alive; pending
    // requests hold the event loop through their timeout timer instead.
    proc.unref();
    for (const stream of [proc.stdin, proc.stdout, proc.stderr]) stream.unref?.();
  };

  const send = (request, timeoutMs) =>
    new Promise((resolve, reject) => {
      if (!child) start();
      const id = nextId;
      nextId += 1;
      pending = {
        id,
        resolve,
        reject,
        timer: setTimeout(
          () => stop(new Error(`${command} timed out after ${timeoutMs}ms`)),
          timeoutMs,
        ),
      };
      child.stdin.write(`${JSON.stringify({ ...request, id })}\n`);
    });

  return {
    render(request, { timeoutMs = 60000 } = {}) {
      const result = queue.then(() => send(request, timeoutMs));
      queue = result.catch(() => {});
      return result;
    },
    close() {
      const current = child;
      child = null;
      current?.stdin.end();
    },
  };
}

function getCrawl4AiRenderer(env, userAgent) {
  // Same layout as the VPS deploy, so a local apps/crawler/.venv works without config.
  const pythonBinary =
    env.CRAWL4AI_PYTHON ?? (existsSync(localVenvPython) ? localVenvPython : 'python3');
  const key = `${pythonBinary}\0${userAgent}`;
  if (crawl4AiRenderer?.key === key) return crawl4AiRenderer.renderer;

  crawl4AiRenderer?.renderer.close();
  const renderer = createJsonLinesRenderer(
    pythonBinary,
    [
      crawl4AiFetchPath,
      '--serve',
      '--user-agent',
      userAgent,
      '--max-renders',
      String(getEnvNumber(env, 'CRAWL4AI_MAX_RENDERS_PER_BROWSER', 100)),
    ],
    {
      env: {
        ...buildRendererEnv(process.env),
        PYTHONUNBUFFERED: '1',
      },
      maxOutputBytes: getEnvNumber(env, 'CRAWL4AI_MAX_OUTPUT_BYTES', 20 * 1024 * 1024),
    },
  );
  crawl4AiRenderer = { key, renderer };
  return renderer;
}

function closeCrawl4AiRenderer() {
  crawl4AiRenderer?.renderer.close();
  crawl4AiRenderer = null;
}

function appendCrawl4AiMediaHtml(html, mediaImages) {
  const imageTags = (mediaImages ?? [])
    .map((image) => {
      const src = image?.src ?? image?.url ?? image?.href ?? null;
      if (!src) return null;

      const candidate = { width: image.width, height: image.height };
      if (isUnsafeImageUrl(src) || isSmallImageCandidate(candidate, src)) return null;

      const dimensions = getImageCandidateDimensions(candidate, src);
      const width = dimensions.width ? ` width="${escapeHtmlAttribute(dimensions.width)}"` : '';
      const height = dimensions.height ? ` height="${escapeHtmlAttribute(dimensions.height)}"` : '';
      return `<img src="${escapeHtmlAttribute(src)}"${width}${height} data-crawl4ai-media="true">`;
    })
    .filter(Boolean)
    .join('');

  if (!imageTags) return html;
  return `${html}\n<div data-crawl4ai-media-images="true" hidden>${imageTags}</div>`;
}

async function resolveRendererNavigationUrl(
  url,
  userAgent,
  env,
  context = null,
  {
    lookup = lookupHost,
    fetchImpl = fetch,
    assertRobotsAllowedFn = assertRobotsAllowed,
    waitForDomainDelayFn = waitForDomainDelay,
  } = {},
) {
  const allowedDomains = context?.allowedDomains ?? [];
  const assertAllowedDomain = (candidateUrl) => {
    if (
      allowedDomains.length &&
      !sourceAllowsUrl({ allowed_domains: allowedDomains }, candidateUrl)
    ) {
      throw new Error(`Blocked crawler URL outside allowed domains: ${candidateUrl}`);
    }
  };
  let finalUrl = (await assertSafeRemoteUrl(url, lookup)).toString();

  assertAllowedDomain(finalUrl);
  await assertRobotsAllowedFn(finalUrl, userAgent, env, context?.diagnostics);
  await waitForDomainDelayFn(finalUrl, env);

  const response = await fetchRemote(
    finalUrl,
    {
      headers: buildStaticFetchHeaders(userAgent, context?.locale),
      signal: AbortSignal.timeout(getEnvNumber(env, 'CRAWLER_FETCH_TIMEOUT_MS', 30000)),
    },
    lookup,
    fetchImpl,
    async (redirectUrl) => {
      const destinationUrl = redirectUrl.toString();
      assertAllowedDomain(destinationUrl);
      await assertRobotsAllowedFn(destinationUrl, userAgent, env, context?.diagnostics);
      await waitForDomainDelayFn(destinationUrl, env);
      finalUrl = destinationUrl;
    },
  );
  await response.body?.cancel().catch(() => {});

  // Browser starts at resolved URL. Extra delay accounts for second network request.
  await waitForDomainDelayFn(finalUrl, env);
  return finalUrl;
}

async function fetchHtmlWithCrawl4Ai(url, userAgent, env, context = null) {
  if (crawl4AiDisabled) return null;

  const diagnostics = context?.diagnostics;
  if (
    diagnostics &&
    diagnostics.crawl4ai_render_limit > 0 &&
    diagnostics.crawl4ai_render_count >= diagnostics.crawl4ai_render_limit
  ) {
    diagnostics.crawl4ai_render_skipped_count += 1;
    return null;
  }

  if (diagnostics) {
    diagnostics.crawl4ai_render_count += 1;
  }

  try {
    const rendererUrl = await resolveRendererNavigationUrl(url, userAgent, env, context);
    const renderer = env.__crawl4AiRenderer ?? getCrawl4AiRenderer(env, userAgent);
    const result = await renderer.render(
      {
        url: rendererUrl,
        timeout_ms: getEnvNumber(env, 'CRAWL4AI_PAGE_TIMEOUT_MS', 45000),
        scroll_delay: Number(env.CRAWL4AI_SCROLL_DELAY ?? 0.5),
        target_elements: context?.targetElements ?? [],
        wait_for: context?.waitFor ?? null,
        wait_for_images: context?.waitForImages ?? envFlag(env, 'CRAWL4AI_WAIT_FOR_IMAGES', true),
        scan_full_page: context?.scanFullPage ?? envFlag(env, 'CRAWL4AI_SCAN_FULL_PAGE', false),
        allowed_domains: context?.allowedDomains ?? [],
        check_robots_txt: envFlag(env, 'CRAWLER_RESPECT_ROBOTS_TXT', false),
      },
      {
        timeoutMs: getEnvNumber(
          env,
          'CRAWL4AI_COMMAND_TIMEOUT_MS',
          getEnvNumber(env, 'CRAWL4AI_PAGE_TIMEOUT_MS', 45000) + 30000,
        ),
      },
    );

    if (!result.success) {
      if (diagnostics) diagnostics.unhealthy_fetch_count += 1;
      const message = result.error_message ?? 'Crawl4AI render failed';
      if (/No module named|ModuleNotFoundError|ImportError|not found/i.test(message)) {
        crawl4AiDisabled = true;
        console.warn(`Crawl4AI render unavailable; continuing with static fetches. ${message}`);
      } else {
        console.warn(`Crawl4AI render failed for ${url}; continuing with static fetch. ${message}`);
      }
      return null;
    }

    const finalUrl = (await assertSafeRemoteUrl(result.url ?? rendererUrl)).toString();
    if (
      context?.allowedDomains?.length &&
      !sourceAllowsUrl({ allowed_domains: context.allowedDomains }, finalUrl)
    ) {
      throw new Error(`Blocked crawler redirect outside allowed domains: ${finalUrl}`);
    }
    if (canonicalizeComparableUrl(finalUrl) !== canonicalizeComparableUrl(rendererUrl)) {
      await assertRobotsAllowed(finalUrl, userAgent, env, diagnostics);
    }

    const html = appendCrawl4AiMediaHtml(result.html ?? '', result.media?.images ?? []);
    return {
      url,
      response: {
        url: result.url ?? rendererUrl,
        status: result.status_code ?? 200,
      },
      html,
      cleanedHtml: result.cleaned_html ?? '',
      fitHtml: result.fit_html ?? '',
      title:
        result.metadata?.title ??
        result.title ??
        html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ??
        null,
      contentType: 'text/html; charset=utf-8',
      metadata: {
        fetched_via: 'crawl4ai',
        crawl4ai_images_count: result.media?.images?.length ?? 0,
        crawl4ai_blocked_request_count: result.blocked_request_count ?? 0,
        crawl4ai_skipped_request_count: result.skipped_request_count ?? 0,
        crawl4ai_browser_render_index: result.browser_render_index ?? null,
        crawl4ai_version: result.crawl4ai_version ?? null,
        crawl4ai_duration_ms: result.duration_ms ?? null,
        crawl4ai_cleaned_html_length: result.cleaned_html?.length ?? 0,
        crawl4ai_fit_html_length: result.fit_html?.length ?? 0,
        redirected_status_code: result.redirected_status_code ?? null,
      },
    };
  } catch (error) {
    if (diagnostics) diagnostics.unhealthy_fetch_count += 1;
    const message = error instanceof Error ? error.message : String(error);
    if (/No module named|ModuleNotFoundError|ImportError|ENOENT|not found/i.test(message)) {
      crawl4AiDisabled = true;
    }
    console.warn(`Crawl4AI render unavailable; continuing with static fetches. ${message}`);
    return null;
  }
}

export {
  crawl4AiDisabled,
  crawl4AiRenderer,
  getCrawl4AiRenderMode,
  rendererEnvKeys,
  buildRendererEnv,
  createJsonLinesRenderer,
  getCrawl4AiRenderer,
  closeCrawl4AiRenderer,
  appendCrawl4AiMediaHtml,
  resolveRendererNavigationUrl,
  fetchHtmlWithCrawl4Ai,
};
