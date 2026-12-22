function getSourceRenderMode(source, fallbackRenderMode) {
  const hintMode = source?.crawl_hints?.render_mode;
  if (['auto', 'always', 'never'].includes(hintMode)) return hintMode;
  if (source?.crawl_hints?.requires_render === true) return 'always';
  return fallbackRenderMode;
}

function getSourceDetailLimit(source, fallbackLimit, hardLimit = 50) {
  const configuredLimit = Number(source?.crawl_hints?.max_detail_pages);
  const requestedLimit =
    Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : fallbackLimit;

  return Math.min(requestedLimit, hardLimit);
}

function getSourceInlineProgramLimit(source, fallbackLimit, hardLimit = 200) {
  const configuredLimit = Number(source?.crawl_hints?.max_inline_programs);
  const requestedLimit =
    Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : fallbackLimit;

  return Math.min(requestedLimit, hardLimit);
}

function sourceSkipsUrl(source, url) {
  const patterns = source?.crawl_hints?.skip_patterns;
  if (!Array.isArray(patterns) || !patterns.length) return false;

  return patterns.some((pattern) => {
    if (typeof pattern !== 'string' || !pattern.trim()) return false;
    const trimmedPattern = pattern.trim();

    try {
      const parsedUrl = new URL(url);
      return parsedUrl.href.includes(trimmedPattern) || parsedUrl.pathname.includes(trimmedPattern);
    } catch {
      return String(url ?? '').includes(trimmedPattern);
    }
  });
}

function getSourceTitleExclusionReason(source, title) {
  const patterns = source?.crawl_hints?.exclude_title_patterns;
  if (!Array.isArray(patterns) || !patterns.length) return null;

  const normalizedTitle = String(title ?? '').trim();
  if (!normalizedTitle) return null;

  const matchedPattern = patterns.find((pattern) => {
    if (typeof pattern !== 'string' || !pattern.trim()) return false;

    try {
      return new RegExp(pattern.trim(), 'iu').test(normalizedTitle);
    } catch {
      return false;
    }
  });

  return matchedPattern ? `excluded title pattern: ${matchedPattern.trim()}` : null;
}

export {
  getSourceRenderMode,
  getSourceDetailLimit,
  getSourceInlineProgramLimit,
  sourceSkipsUrl,
  getSourceTitleExclusionReason,
};
