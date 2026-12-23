import type { LocaleHandoff } from './localeHandoff.ts';

// Coming back to a page (the site's own "back" links, or the browser's back button) puts the
// reader where they left it: landing dismissed, map, filters and the card at the top of the view
// (Dries 2026-12-23). Each page's place is saved per tab (sessionStorage) when the reader leaves
// it, keyed by path, and restored only on a return, never on a fresh visit or a reload.
export const RETURN_PLACES_KEY = 'kyo-return-places';
export const RETURN_PENDING_KEY = 'kyo-return-pending';
// set by the boot script on a full page load that is a return (see returnPlaceBootScript)
export const RETURN_PLACE_GLOBAL = '__kyoReturnPlace';
export const RETURN_PLACE_ATTRIBUTE = 'data-return-place';

export type ReturnPlace = LocaleHandoff & { path: string; at: number };

const maxPlaces = 8;
const maxPlaceAgeMs = 12 * 60 * 60 * 1000;
// a back-link click is followed straight away by its navigation
const pendingMaxAgeMs = 60_000;
const clientPendingMaxAgeMs = 15_000;
const popstateMaxAgeMs = 3_000;

export const normalizePath = (path: string) => (path.endsWith('/') ? path : `${path}/`);

const readPlaces = (): Record<string, ReturnPlace> => {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(RETURN_PLACES_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, ReturnPlace>) : {};
  } catch {
    return {};
  }
};

export function saveReturnPlace(place: LocaleHandoff) {
  try {
    const path = normalizePath(window.location.pathname);
    const places = { ...readPlaces(), [path]: { ...place, path, at: Date.now() } };
    const kept = Object.values(places)
      .sort((a, b) => b.at - a.at)
      .slice(0, maxPlaces);
    window.sessionStorage.setItem(
      RETURN_PLACES_KEY,
      JSON.stringify(Object.fromEntries(kept.map((entry) => [entry.path, entry]))),
    );
  } catch {
    // storage unavailable (private mode): returns start fresh
  }
}

// The place saved most recently, for back links that don't know where the reader came from
// (/about/, /privacy/). Null when this tab hasn't been on a page with a saved place.
export function latestReturnPlace(): ReturnPlace | null {
  const fresh = Object.values(readPlaces()).filter(
    (place) => Date.now() - place.at < maxPlaceAgeMs,
  );
  return fresh.sort((a, b) => b.at - a.at)[0] ?? null;
}

// Called by a back link just before it navigates.
export function markReturning() {
  try {
    window.sessionStorage.setItem(RETURN_PENDING_KEY, String(Date.now()));
  } catch {
    // storage unavailable
  }
}

let lastPopstateAt = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    lastPopstateAt = Date.now();
  });
}

// Client navigations: the saved place for `path`, if this navigation is a return (a back-link
// click or a browser back/forward just now). Consumes the back-link mark.
export function takeReturnPlace(path: string): ReturnPlace | null {
  try {
    const now = Date.now();
    const pendingAt = Number(window.sessionStorage.getItem(RETURN_PENDING_KEY) ?? 0);
    const returning =
      now - pendingAt < clientPendingMaxAgeMs || now - lastPopstateAt < popstateMaxAgeMs;
    if (!returning) return null;
    window.sessionStorage.removeItem(RETURN_PENDING_KEY);
    lastPopstateAt = 0;
    const place = readPlaces()[normalizePath(path)];
    return place && now - place.at < maxPlaceAgeMs ? place : null;
  } catch {
    return null;
  }
}

// Full page loads (from /about/, or a browser back that missed the back-forward cache): the
// boot script below found the place before hydration. The page hydrates as served, then each part
// applies the place after mount; clearBootReturnPlace ends it.
export function bootReturnPlace(): ReturnPlace | null {
  if (typeof window === 'undefined') return null;
  const place = (window as unknown as Record<string, unknown>)[RETURN_PLACE_GLOBAL];
  return place && typeof place === 'object' ? (place as ReturnPlace) : null;
}

export function clearBootReturnPlace() {
  delete (window as unknown as Record<string, unknown>)[RETURN_PLACE_GLOBAL];
  document.documentElement.removeAttribute(RETURN_PLACE_ATTRIBUTE);
}

// Inline script in the page HTML, before the landing: on a return, exposes the saved place and
// marks <html> so CSS keeps the landing hidden from the first paint (styles/globals.sass).
export const returnPlaceBootScript = (): string => {
  const places = JSON.stringify(RETURN_PLACES_KEY);
  const pending = JSON.stringify(RETURN_PENDING_KEY);
  const global = JSON.stringify(RETURN_PLACE_GLOBAL);
  const attribute = JSON.stringify(RETURN_PLACE_ATTRIBUTE);
  return `(function(){try{var s=sessionStorage,n=Date.now(),p=location.pathname;if(p.slice(-1)!=="/")p+="/";var e=JSON.parse(s.getItem(${places})||"{}")[p];if(!e||n-e.at>${maxPlaceAgeMs})return;var v=performance.getEntriesByType("navigation")[0],b=v&&v.type==="back_forward",k=n-Number(s.getItem(${pending})||0)<${pendingMaxAgeMs};if(!b&&!k)return;s.removeItem(${pending});window[${global}]=e;if(e.landingHidden)document.documentElement.setAttribute(${attribute},"")}catch(x){}})();`;
};
