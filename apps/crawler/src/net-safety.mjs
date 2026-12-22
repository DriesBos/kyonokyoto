import { isIP } from 'node:net';
import { lookup as lookupHost } from 'node:dns/promises';
import { envFlag, getEnvNumber } from './cli-env.mjs';
import { buildStaticFetchHeaders, waitForDomainDelay } from './fetch.mjs';

const robotsPolicyCache = new Map();

function isPublicIpAddress(address) {
  const normalized = address.toLowerCase().split('%')[0];

  if (isIP(normalized) === 4) {
    const [a, b, c] = normalized.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }

  if (isIP(normalized) === 6) {
    const mappedIpv4 = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (mappedIpv4) return isPublicIpAddress(mappedIpv4);

    return !(
      normalized.startsWith('::') ||
      /^f[cd]/.test(normalized) ||
      /^fe[89ab]/.test(normalized) ||
      normalized.startsWith('ff') ||
      normalized.startsWith('2001:db8:')
    );
  }

  return false;
}

async function assertSafeRemoteUrl(value, lookup = lookupHost) {
  const url = new URL(value);
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`Blocked non-HTTP crawler URL: ${url.protocol}`);
  }
  if (url.username || url.password) throw new Error('Blocked crawler URL with credentials');
  if (
    !hostname.includes('.') ||
    hostname === 'localhost' ||
    /\.(?:localhost|local|internal|home\.arpa)$/.test(hostname)
  ) {
    throw new Error(`Blocked private crawler hostname: ${hostname}`);
  }

  // ponytail: DNS is checked immediately before fetch; pin resolved addresses if sources become user-controlled.
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new Error(`Blocked non-public crawler address for ${hostname}`);
  }

  return url;
}

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

async function fetchRemote(
  value,
  options = {},
  lookup = lookupHost,
  fetchImpl = fetch,
  onRedirect = null,
) {
  let url = await assertSafeRemoteUrl(value, lookup);

  for (let redirects = 0; redirects <= 5; redirects += 1) {
    const response = await fetchImpl(url, { ...options, redirect: 'manual' });
    const location = response.headers.get('location');
    if (!redirectStatuses.has(response.status) || !location) return response;
    if (redirects === 5) throw new Error(`Too many redirects for ${value}`);

    await response.body?.cancel().catch(() => {});
    url = await assertSafeRemoteUrl(new URL(location, url), lookup);
    await onRedirect?.(url);
  }

  throw new Error(`Too many redirects for ${value}`);
}

function robotsPatternMatches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const source = pattern
    .replace(/\$$/, '')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('*', '.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
}

function isUrlAllowedByRobotsText(robotsText, userAgent, value) {
  const groups = [];
  let agents = [];
  let rules = [];

  const flush = () => {
    if (agents.length) groups.push({ agents, rules });
    agents = [];
    rules = [];
  };

  for (const rawLine of String(robotsText ?? '').split(/\r?\n/)) {
    if (!rawLine.trim()) {
      flush();
      continue;
    }
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const separatorIndex = line.indexOf(':');
    if (separatorIndex === -1) continue;
    const field = line.slice(0, separatorIndex).trim().toLowerCase();
    const entry = line.slice(separatorIndex + 1).trim();

    if (field === 'user-agent') {
      if (rules.length) flush();
      agents.push(entry.toLowerCase());
    } else if ((field === 'allow' || field === 'disallow') && agents.length) {
      if (entry || field === 'allow') rules.push({ type: field, pattern: entry });
    }
  }
  flush();

  const normalizedAgent = String(userAgent ?? '').toLowerCase();
  const matchingGroups = groups
    .map((group) => ({
      ...group,
      specificity: Math.max(
        ...group.agents.map((agent) =>
          agent === '*' ? 0 : normalizedAgent.includes(agent) ? agent.length : -1,
        ),
      ),
    }))
    .filter((group) => group.specificity >= 0);
  if (!matchingGroups.length) return true;

  const bestSpecificity = Math.max(...matchingGroups.map((group) => group.specificity));
  const path = `${new URL(value).pathname}${new URL(value).search}`;
  const matchingRules = matchingGroups
    .filter((group) => group.specificity === bestSpecificity)
    .flatMap((group) => group.rules)
    .filter((rule) => rule.pattern && robotsPatternMatches(rule.pattern, path))
    .sort((a, b) => b.pattern.length - a.pattern.length || (a.type === 'allow' ? -1 : 1));

  return matchingRules[0]?.type !== 'disallow';
}

const ROBOTS_BLOCK_MESSAGE = 'robots.txt disallows crawler URL:';

const isRobotsBlockError = (error) =>
  error instanceof Error && error.message.startsWith(ROBOTS_BLOCK_MESSAGE);

async function assertRobotsAllowed(url, userAgent, env, diagnostics = null) {
  // Off by default since 2026-11-05 (Dries): set CRAWLER_RESPECT_ROBOTS_TXT=true to check it again.
  if (!envFlag(env, 'CRAWLER_RESPECT_ROBOTS_TXT', false)) return;

  const target = new URL(url);
  const cacheKey = `${target.origin}\n${String(userAgent).toLowerCase()}`;
  let robotsText = robotsPolicyCache.get(cacheKey);

  if (robotsText === undefined) {
    const robotsUrl = new URL('/robots.txt', target).toString();
    try {
      await waitForDomainDelay(robotsUrl, env);
      const response = await fetchRemote(
        robotsUrl,
        {
          headers: buildStaticFetchHeaders(userAgent),
          signal: AbortSignal.timeout(getEnvNumber(env, 'CRAWLER_ROBOTS_TIMEOUT_MS', 10000)),
        },
        lookupHost,
        fetch,
        async (redirectUrl) => {
          await waitForDomainDelay(redirectUrl, env);
        },
      );
      robotsText = response.ok
        ? (await response.text()).slice(0, 512 * 1024)
        : response.status >= 400 && response.status < 500
          ? ''
          : 'User-agent: *\nDisallow: /';
    } catch {
      // RFC 9309 requires complete disallow while robots.txt is unreachable.
      robotsText = 'User-agent: *\nDisallow: /';
    }
    robotsPolicyCache.set(cacheKey, robotsText);
    if (diagnostics) diagnostics.robots_checked_count += 1;
  }

  if (!isUrlAllowedByRobotsText(robotsText, userAgent, url)) {
    if (diagnostics) diagnostics.robots_blocked_count += 1;
    throw new Error(`${ROBOTS_BLOCK_MESSAGE} ${url}`);
  }
}

export {
  robotsPolicyCache,
  isPublicIpAddress,
  assertSafeRemoteUrl,
  redirectStatuses,
  fetchRemote,
  robotsPatternMatches,
  isUrlAllowedByRobotsText,
  ROBOTS_BLOCK_MESSAGE,
  isRobotsBlockError,
  assertRobotsAllowed,
};
