import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

const { returnPlaceBootScript, RETURN_PLACES_KEY, RETURN_PENDING_KEY, RETURN_PLACE_GLOBAL } =
  await import('../src/lib/returnPlace.ts');

// Runs the boot script against a fake page: a path, a navigation type, sessionStorage contents.
const boot = ({ path = '/kyoto/en/', navType = 'navigate', storage = {} }) => {
  const store = new Map(Object.entries(storage));
  const attributes = new Set();
  const window = {};
  const context = {
    window,
    location: { pathname: path },
    performance: { getEntriesByType: () => [{ type: navType }] },
    sessionStorage: {
      getItem: (key) => store.get(key) ?? null,
      removeItem: (key) => store.delete(key),
    },
    document: { documentElement: { setAttribute: (name) => attributes.add(name) } },
    Date,
    JSON,
    Number,
  };
  vm.runInNewContext(returnPlaceBootScript(), context);
  return { place: window[RETURN_PLACE_GLOBAL], attributes, store };
};

const place = (overrides = {}) => ({
  path: '/kyoto/en/',
  locale: 'en',
  landingHidden: true,
  mapOpen: false,
  categories: [],
  timing: '',
  anchorId: 'event-1',
  anchorTop: 120,
  scrollTop: 900,
  at: Date.now(),
  ...overrides,
});
const places = (...entries) => JSON.stringify(Object.fromEntries(entries.map((e) => [e.path, e])));

test('a fresh visit or a reload plays the landing', () => {
  const storage = { [RETURN_PLACES_KEY]: places(place()) };
  assert.equal(boot({ storage }).place, undefined);
  assert.equal(boot({ storage, navType: 'reload' }).place, undefined);
});

test('the browser back button restores the saved place', () => {
  const { place: found, attributes } = boot({
    navType: 'back_forward',
    storage: { [RETURN_PLACES_KEY]: places(place()) },
  });
  assert.equal(found.anchorId, 'event-1');
  assert.ok(attributes.has('data-return-place'));
});

test('a back-link click restores the place and is used up', () => {
  const { place: found, store } = boot({
    path: '/kyoto/en',
    storage: { [RETURN_PLACES_KEY]: places(place()), [RETURN_PENDING_KEY]: String(Date.now()) },
  });
  assert.equal(found.scrollTop, 900);
  assert.equal(store.has(RETURN_PENDING_KEY), false);
});

test('only the place saved for this page, and only while it is recent', () => {
  const pending = { [RETURN_PENDING_KEY]: String(Date.now()) };
  const other = { [RETURN_PLACES_KEY]: places(place({ path: '/kyoto/ja/' })), ...pending };
  assert.equal(boot({ storage: other }).place, undefined);
  const stale = {
    [RETURN_PLACES_KEY]: places(place({ at: Date.now() - 13 * 3600_000 })),
    ...pending,
  };
  assert.equal(boot({ storage: stale }).place, undefined);
});

test('a place left with the landing still up keeps the landing', () => {
  const { place: found, attributes } = boot({
    navType: 'back_forward',
    storage: { [RETURN_PLACES_KEY]: places(place({ landingHidden: false })) },
  });
  assert.ok(found);
  assert.equal(attributes.size, 0);
});
