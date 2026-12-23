import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const app = new URL('../src/app/', import.meta.url);

test('production footer keeps V1 content without the ruled background', async () => {
  const [footer, styles, page, blocksStyles] = await Promise.all([
    readFile(new URL('SiteFooter.tsx', app), 'utf8'),
    readFile(new URL('SiteFooter.module.sass', app), 'utf8'),
    readFile(new URL('CityEventsPage.tsx', app), 'utf8'),
    readFile(new URL('blocks/page.module.sass', app), 'utf8'),
  ]);

  assert.match(footer, /uiText\[locale\]\.siteBy/);
  assert.match(footer, /uiText\[locale\]\.enjoyCulture\(cityLabel\)/);
  assert.match(footer, /aria-label=\{uiText\[locale\]\.scrollTop\}/);
  assert.match(footer, /M11\.5024 50\.02/);
  assert.match(styles, /border-top: var\(--footer-stroke\) solid var\(--stroke\)/);
  assert.match(styles, /flex: 0 0 50%/);
  assert.match(styles, /background: none/);
  assert.doesNotMatch(styles, /repeating-linear-gradient/);
  assert.match(page, /<SiteFooter\s+className=\{styles\.blocksFooter\}/);
  // Dries 2026-12-21: content end to page bottom is 50vh, footer included
  assert.match(styles, /flex: 0 0 50vh[\s\S]*height: 50vh/);
  assert.doesNotMatch(blocksStyles, /padding-top: 10vmin/);
  assert.match(footer, /className\?: string/);
  assert.match(footer, /compact\?: boolean/);
  // Dries 2026-12-23: links on three rows (about / instagram, newsletter / donation, feedback,
  // privacy); credit from 50%, then the slogan
  assert.match(
    footer,
    /styles\.row[\s\S]*about[\s\S]*styles\.row[\s\S]*instagram[\s\S]*newsletter[\s\S]*styles\.row[\s\S]*donation[\s\S]*feedback[\s\S]*privacy/,
  );
  assert.match(footer, /siteBy[\s\S]*enjoyCulture\(cityLabel\)\}\./);
  assert.match(styles, /\&\[data-compact\][\s\S]*height: auto[\s\S]*position: static/);
});
