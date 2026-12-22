import { extractGenericEvent } from '../generic-extractor.mjs';
import { decodeHtml, selectElements, stripTags } from '../html.mjs';
import { escapeHtmlAttribute } from '../images.mjs';
import { resolveEventDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

// MOMAT answers HTML requests with 403 but publishes exhibitions through the official
// WordPress REST API, so listing and detail "pages" are JSON from /wp-json/wp/v2/exhibition.
function extractMomatWpJsonDetailUrls(listingJson, listingUrl) {
  let entries;
  try {
    entries = JSON.parse(listingJson);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];

  const listing = new URL(listingUrl);
  return entries
    .map((entry) => Number(entry?.id))
    .filter((id) => Number.isInteger(id) && id > 0)
    .map((id) => {
      const url = new URL(`${listing.pathname.replace(/\/+$/, '')}/${id}`, listing);
      url.searchParams.set('_fields', 'id,link,title,content,yoast_head_json');
      return url.toString();
    });
}

function extractMomatWpJsonEvent(detailJson, source, detailUrl) {
  let entry;
  try {
    entry = JSON.parse(detailJson);
  } catch {
    return extractGenericEvent(detailJson, source, detailUrl);
  }

  const title = decodeHtml(stripTags(entry?.title?.rendered ?? '')).trim();
  const pageUrl = normalizeUrl(entry?.link ?? '', detailUrl);
  const ogImage = entry?.yoast_head_json?.og_image?.[0]?.url ?? '';
  // Figure captions carry per-work display periods, not the exhibition dates.
  const content = String(entry?.content?.rendered ?? '').replace(
    /<figcaption\b[\s\S]*?<\/figcaption>/gi,
    '',
  );
  const buildHtml = (body) =>
    [
      `<title>${escapeHtmlAttribute(title)}</title>`,
      ogImage ? `<meta property="og:image" content="${escapeHtmlAttribute(ogImage)}">` : '',
      `<main><h1>${escapeHtmlAttribute(title)}</h1>${body}</main>`,
    ].join('\n');
  const event = extractGenericEvent(buildHtml(content), source, pageUrl ?? detailUrl);
  // Prefer prose over the hours/admission table (dl.momat-dl); English entries often
  // have only the table, so its text remains the fallback description.
  const prose = selectElements(content, 'dl.momat-dl').reduce(
    (html, table) => html.replace(table, ''),
    content,
  );
  const proseEvent = resolveEventDescription(
    { ...event, description: null, _description_origin: 'generic_fallback' },
    source,
    { html: buildHtml(prose) },
  );

  return proseEvent.description ? proseEvent : event;
}

export { extractMomatWpJsonDetailUrls, extractMomatWpJsonEvent };
