import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { upsertRawPage } from '../src/db.mjs';
import { pruneRawSnapshots, readRawSnapshots, writeRawSnapshot } from '../src/raw-snapshots.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

const snapshot = (url, extra = {}) => ({
  raw_page_id: `row-${url}`,
  source_id: 'source-1',
  url,
  canonical_url: url,
  page_kind: 'detail',
  content_hash: 'hash',
  fetched_at: '2026-12-22T00:00:00.000Z',
  metadata: { fetched_via: 'static' },
  html: `<h1>${url}</h1>`,
  ...extra,
});

const fileName = (kind, url) =>
  `${kind}-${createHash('sha256').update(url).digest('hex').slice(0, 32)}.json.gz`;

async function withDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'kyo-raw-snapshots-'));
  const setAge = async (kind, url, days, now = Date.now()) => {
    const time = new Date(now - days * DAY_MS);
    await utimes(join(dir, 'source-1', fileName(kind, url)), time, time);
  };
  try {
    await run({ RAW_SNAPSHOT_DIR: dir }, dir, setAge);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('raw snapshots are off unless the crawl sets a directory', async () => {
  assert.equal(await writeRawSnapshot({}, snapshot('https://example.test/a')), false);
});

test('raw snapshots keep one file per source, kind and URL, newest first', async () => {
  await withDir(async (env, dir, setAge) => {
    const a = 'https://example.test/a';
    const b = 'https://example.test/b';
    await writeRawSnapshot(env, snapshot(a, { html: 'old' }));
    await writeRawSnapshot(env, snapshot(a, { html: 'new' }));
    await writeRawSnapshot(env, snapshot(b));
    await writeRawSnapshot(env, snapshot(a, { page_kind: 'listing', html: 'listing' }));
    await setAge('detail', a, 1);

    assert.equal((await readdir(join(dir, 'source-1'))).length, 3);
    const details = await readRawSnapshots(env, 'source-1', { pageKind: 'detail' });
    assert.deepEqual(
      details.map((page) => [page.url, page.html]),
      [
        [b, `<h1>${b}</h1>`],
        [a, 'new'],
      ],
    );
    assert.equal(details[0].raw_page_id, `row-${b}`);
    const newest = await readRawSnapshots(env, 'source-1', { pageKind: 'detail', limit: 1 });
    assert.deepEqual(
      newest.map((page) => page.url),
      [b],
    );
    const listings = await readRawSnapshots(env, 'source-1', { pageKind: 'listing' });
    assert.deepEqual(
      listings.map((page) => page.html),
      ['listing'],
    );
    assert.deepEqual(await readRawSnapshots(env, 'missing-source'), []);
  });
});

test('raw snapshot pruning drops old files, then the oldest over the size cap', async () => {
  await withDir(async (env, dir, setAge) => {
    const now = Date.now();
    const [old, mid, fresh] = ['old', 'mid', 'new'].map((name) => `https://example.test/${name}`);
    for (const url of [old, mid, fresh]) await writeRawSnapshot(env, snapshot(url));
    await setAge('detail', old, 20, now);
    await setAge('detail', mid, 5, now);

    const aged = await pruneRawSnapshots(env, { now });
    assert.equal(aged.snapshots_deleted, 1);
    assert.equal(aged.snapshot_files, 2);
    assert.ok(aged.snapshot_bytes > 0);
    assert.deepEqual(
      (await readdir(join(dir, 'source-1'))).sort(),
      [fileName('detail', mid), fileName('detail', fresh)].sort(),
    );

    const capped = await pruneRawSnapshots(env, { now, maxBytes: aged.snapshot_bytes - 1 });
    assert.equal(capped.snapshots_deleted, 1);
    assert.deepEqual(await readdir(join(dir, 'source-1')), [fileName('detail', fresh)]);

    const emptied = await pruneRawSnapshots(env, { now, maxBytes: 0 });
    assert.deepEqual(emptied, { snapshot_files: 0, snapshot_bytes: 0, snapshots_deleted: 1 });
    assert.deepEqual(await readdir(dir), []);
    assert.deepEqual(await pruneRawSnapshots({ RAW_SNAPSHOT_DIR: join(dir, 'missing') }), {
      snapshot_files: 0,
      snapshot_bytes: 0,
      snapshots_deleted: 0,
    });
  });
});

test('a failed snapshot write never fails the page upsert', async () => {
  const row = await upsertRawPage(
    {},
    'source',
    'crawl',
    'detail',
    {
      url: 'https://example.test/event',
      response: { url: 'https://example.test/event', status: 200 },
      contentType: 'text/html',
      title: 'Event',
      html: '<h1>Event</h1>',
    },
    async () => [{ id: 'raw-1' }],
    async () => {
      throw new Error('disk full');
    },
  );
  assert.equal(row.id, 'raw-1');
});
