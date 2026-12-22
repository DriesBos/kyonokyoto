// Raw page HTML is debug evidence for replays and selector review, not site content. It is kept as
// gzip files on the crawler's own disk (on the VPS: apps/crawler/.cache/raw-pages/), one file per
// source, page kind and URL, so a newer fetch replaces the older one. Supabase's raw_pages rows
// only hold ids, URLs, hashes and metadata. Writing is on only when env.RAW_SNAPSHOT_DIR is set,
// which the crawl entry point does (main.mjs); readers and pruning use the default directory.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { appRoot } from './paths.mjs';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

const SNAPSHOT_SUFFIX = '.json.gz';
const TEMP_SUFFIX = '.tmp';
const DAY_MS = 24 * 60 * 60 * 1000;

export const defaultRawSnapshotDir = resolve(appRoot, '.cache', 'raw-pages');
export const RAW_SNAPSHOT_MAX_AGE_DAYS = 14;
// far above normal use (one compressed page per URL); only a safety net for the VPS disk
export const RAW_SNAPSHOT_MAX_BYTES = 1_000_000_000;

export const rawSnapshotDir = (env = {}) => env.RAW_SNAPSHOT_DIR || defaultRawSnapshotDir;

const safeSegment = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, '_');

const snapshotName = (pageKind, url) =>
  `${safeSegment(pageKind)}-${createHash('sha256').update(String(url)).digest('hex').slice(0, 32)}${SNAPSHOT_SUFFIX}`;

// snapshot: { raw_page_id, source_id, url, canonical_url, page_kind, content_hash, fetched_at,
// metadata, html }. Returns false when snapshots are off.
export async function writeRawSnapshot(env, snapshot) {
  if (!env?.RAW_SNAPSHOT_DIR) return false;
  const sourceDir = resolve(env.RAW_SNAPSHOT_DIR, safeSegment(snapshot.source_id));
  const path = resolve(sourceDir, snapshotName(snapshot.page_kind, snapshot.url));
  const tempPath = `${path}.${process.pid}${TEMP_SUFFIX}`;
  await mkdir(sourceDir, { recursive: true });
  await writeFile(tempPath, await gzipAsync(JSON.stringify(snapshot)));
  await rename(tempPath, path);
  return true;
}

async function listDir(path) {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return [];
    throw error;
  }
}

// One source's snapshots, newest first.
export async function readRawSnapshots(env, sourceId, { pageKind = null, limit = Infinity } = {}) {
  const sourceDir = resolve(rawSnapshotDir(env), safeSegment(sourceId));
  const prefix = pageKind ? `${safeSegment(pageKind)}-` : '';
  const files = [];
  for (const entry of await listDir(sourceDir)) {
    if (!entry.isFile() || !entry.name.endsWith(SNAPSHOT_SUFFIX)) continue;
    if (!entry.name.startsWith(prefix)) continue;
    const path = resolve(sourceDir, entry.name);
    files.push({ path, mtimeMs: (await stat(path)).mtimeMs });
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const snapshots = [];
  for (const file of files.slice(0, limit)) {
    try {
      snapshots.push(JSON.parse((await gunzipAsync(await readFile(file.path))).toString('utf8')));
    } catch {
      // unreadable file: skip it, pruning removes it when it ages out
    }
  }
  return snapshots;
}

// Deletes snapshots older than maxAgeDays, then the oldest ones while the folder is over maxBytes.
export async function pruneRawSnapshots(
  env,
  {
    maxAgeDays = RAW_SNAPSHOT_MAX_AGE_DAYS,
    maxBytes = RAW_SNAPSHOT_MAX_BYTES,
    now = Date.now(),
  } = {},
) {
  const root = rawSnapshotDir(env);
  const files = [];
  const sourceDirs = [];
  for (const sourceEntry of await listDir(root)) {
    if (!sourceEntry.isDirectory()) continue;
    const sourceDir = resolve(root, sourceEntry.name);
    sourceDirs.push(sourceDir);
    for (const entry of await listDir(sourceDir)) {
      if (!entry.isFile()) continue;
      if (!entry.name.endsWith(SNAPSHOT_SUFFIX) && !entry.name.endsWith(TEMP_SUFFIX)) continue;
      const path = resolve(sourceDir, entry.name);
      const info = await stat(path);
      files.push({ path, mtimeMs: info.mtimeMs, bytes: info.size });
    }
  }
  files.sort((a, b) => a.mtimeMs - b.mtimeMs);

  const cutoff = now - maxAgeDays * DAY_MS;
  let bytes = files.reduce((sum, file) => sum + file.bytes, 0);
  let kept = files.length;
  let deleted = 0;
  for (const file of files) {
    if (file.mtimeMs >= cutoff && bytes <= maxBytes) break;
    await unlink(file.path);
    bytes -= file.bytes;
    kept -= 1;
    deleted += 1;
  }
  if (deleted) {
    // drop source folders that are now empty; rmdir refuses the others
    for (const sourceDir of sourceDirs) await rmdir(sourceDir).catch(() => {});
  }
  return { snapshot_files: kept, snapshot_bytes: bytes, snapshots_deleted: deleted };
}
