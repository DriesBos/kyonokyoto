import { parseTagAttributes } from './images.mjs';

function decodeHtml(value) {
  return String(value)
    .replace(
      /&(nbsp|amp|quot|apos|lt|gt|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip);?/gi,
      (match, entity) => {
        const entities = {
          nbsp: ' ',
          amp: '&',
          quot: '"',
          apos: "'",
          lt: '<',
          gt: '>',
          ndash: '–',
          mdash: '—',
          lsquo: "'",
          rsquo: "'",
          ldquo: '"',
          rdquo: '"',
          hellip: '…',
        };
        return entities[entity.toLowerCase()] ?? match;
      },
    )
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#8211;', '–')
    .replaceAll('&#8217;', "'")
    .replaceAll('&#038;', '&')
    .replaceAll('&#8212;', '—')
    .replaceAll('&#8220;', '"')
    .replaceAll('&#8221;', '"')
    .replaceAll('&#8230;', '…')
    .replaceAll('&#039;', "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _;
    })
    .replace(/&#(\d+);/g, (_, decimal) => {
      const codePoint = Number.parseInt(decimal, 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _;
    });
}

function stripTags(value) {
  const decoded = decodeHtml(value);

  return decodeHtml(
    decoded
      .replace(/<!--[\s\S]*?-->/g, ' ')
      // Ruby readings (煌<rt>きら</rt>) are pronunciation hints, not text.
      .replace(/<(rt|rp)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/?ruby\b[^>]*>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim(),
  );
}

function extractMeta(html, property) {
  const expected = String(property ?? '').toLowerCase();

  for (const match of String(html ?? '').matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = parseTagAttributes(match[0]);
    const key = String(attributes.property ?? attributes.name ?? '').toLowerCase();
    if (key === expected) return attributes.content ?? null;
  }

  return null;
}

function extractTagAttribute(tag, attributeName) {
  const pattern = new RegExp(`${attributeName}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(pattern);
  return match?.[2] ?? match?.[3] ?? match?.[4] ?? null;
}

function selectorsFor(source, key) {
  const selector = source?.selectors?.[key];
  if (Array.isArray(selector)) return selector.filter(Boolean);
  return typeof selector === 'string' && selector.trim() ? [selector.trim()] : [];
}

function parseSimpleSelector(selector) {
  const trimmed = String(selector ?? '').trim();
  const attributePattern =
    /\[\s*([a-z0-9_:-]+)\s*(?:(\*|\^|\$)?=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]/gi;
  const attributes = [...trimmed.matchAll(attributePattern)].map((match) => {
    const hasValue = match[3] !== undefined || match[4] !== undefined || match[5] !== undefined;

    return {
      name: match[1],
      operator: match[2] ? `${match[2]}=` : hasValue ? '=' : null,
      value: match[3] ?? match[4] ?? match[5] ?? null,
    };
  });
  const selectorWithoutAttributes = trimmed.replace(attributePattern, '');
  const tag = selectorWithoutAttributes.match(/^[a-z][a-z0-9-]*/i)?.[0]?.toLowerCase() ?? null;
  const id = selectorWithoutAttributes.match(/#([a-z0-9_-]+)/i)?.[1] ?? null;
  const classes = [...selectorWithoutAttributes.matchAll(/\.([a-z0-9_-]+)/gi)].map(
    (match) => match[1],
  );

  if (!tag && !id && !classes.length && !attributes.length) return null;

  return { tag, id, classes, attributes };
}

function tagMatchesSimpleSelector(tagName, attrs, selector) {
  const parsed = parseSimpleSelector(selector);
  if (!parsed) return false;
  if (parsed.tag && tagName.toLowerCase() !== parsed.tag) return false;

  if (parsed.id) {
    const id = extractTagAttribute(attrs, 'id');
    if (id !== parsed.id) return false;
  }

  if (parsed.classes.length) {
    const className = extractTagAttribute(attrs, 'class') ?? '';
    const classes = new Set(className.split(/\s+/).filter(Boolean));
    if (!parsed.classes.every((item) => classes.has(item))) return false;
  }

  for (const attribute of parsed.attributes) {
    const value = extractTagAttribute(attrs, attribute.name);
    if (value === null) return false;
    if (!attribute.operator) continue;
    if (attribute.operator === '=' && value !== attribute.value) return false;
    if (attribute.operator === '*=' && !value.includes(attribute.value)) return false;
    if (attribute.operator === '^=' && !value.startsWith(attribute.value)) return false;
    if (attribute.operator === '$=' && !value.endsWith(attribute.value)) return false;
  }

  return true;
}

// Returns the end index of the close tag that balances an already-open
// element, counting nested elements of the same tag, or -1 when unclosed.
function findMatchingCloseTag(html, tagName) {
  const tagPattern = new RegExp(`<(/?)${tagName}(?=[\\s>/])[^>]*>`, 'gi');
  let depth = 1;

  for (const match of html.matchAll(tagPattern)) {
    if (match[1]) depth -= 1;
    else if (!match[0].endsWith('/>')) depth += 1;
    if (depth === 0) return match.index + match[0].length;
  }

  return -1;
}

function selectSimpleElements(html, selector) {
  const parsed = parseSimpleSelector(selector);
  if (!parsed) return [];

  const elements = [];
  const openTagPattern = /<([a-z][a-z0-9:-]*)\b([^>]*)>/gi;

  for (const match of html.matchAll(openTagPattern)) {
    const [openTag, tagName, attrs] = match;
    if (!tagMatchesSimpleSelector(tagName, attrs, selector)) continue;

    const lowerTagName = tagName.toLowerCase();
    if (
      [
        'area',
        'base',
        'br',
        'col',
        'embed',
        'hr',
        'img',
        'input',
        'link',
        'meta',
        'source',
        'track',
        'wbr',
      ].includes(lowerTagName)
    ) {
      elements.push(openTag);
      continue;
    }

    const rest = html.slice(match.index + openTag.length);
    const closeEnd = findMatchingCloseTag(rest, lowerTagName);
    elements.push(closeEnd === -1 ? openTag : openTag + rest.slice(0, closeEnd));
  }

  return elements;
}

function selectElements(html, selector) {
  const selectorGroups = String(selector ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const results = [];

  for (const selectorGroup of selectorGroups) {
    const parts = selectorGroup.split(/\s+/).filter(Boolean);
    let fragments = [html];

    for (const part of parts) {
      fragments = fragments.flatMap((fragment) => selectSimpleElements(fragment, part));
      if (!fragments.length) break;
    }

    results.push(...fragments);
  }

  return results;
}

function selectorTextValues(html, selectors) {
  return selectors
    .flatMap((selector) => selectElements(html, selector))
    .map(stripTags)
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function selectorAttributeValues(html, selectors, attributeNames) {
  return selectors.flatMap((selector) =>
    selectElements(html, selector)
      .flatMap((element) => {
        const values = attributeNames
          .map((attributeName) => extractTagAttribute(element, attributeName))
          .filter(Boolean);

        if (values.length) return values;

        return [...element.matchAll(/<img\b[^>]*>/gi)].flatMap((match) =>
          attributeNames
            .map((attributeName) => extractTagAttribute(match[0], attributeName))
            .filter(Boolean),
        );
      })
      .filter(Boolean),
  );
}

function extractSectionValue(html, dtText) {
  const escaped = dtText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<dt>${escaped}</dt>\\s*<dd>([\\s\\S]*?)</dd>`, 'i');
  const match = html.match(pattern)?.[1];
  return match ? stripTags(match) : null;
}

function extractClassBlock(html, className, tagName = '[a-z0-9]+') {
  const pattern = new RegExp(
    `<${tagName}[^>]*class="[^"]*${className}[^"]*"[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
    'i',
  );

  return html.match(pattern)?.[1] ?? null;
}

function extractDefinitionValue(html, term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<dt>${escaped}</dt>\\s*<dd>([\\s\\S]*?)</dd>`, 'i');

  return html.match(pattern)?.[1] ?? null;
}

export {
  decodeHtml,
  stripTags,
  extractMeta,
  extractTagAttribute,
  selectorsFor,
  parseSimpleSelector,
  tagMatchesSimpleSelector,
  findMatchingCloseTag,
  selectSimpleElements,
  selectElements,
  selectorTextValues,
  selectorAttributeValues,
  extractSectionValue,
  extractClassBlock,
  extractDefinitionValue,
};
