import { cached, coordKey, fetchWithTimeout, TtlCache } from '../../utils/http.js';

/**
 * Human-readable place (district, state) from OpenStreetMap Nominatim.
 * Usage policy: identify the app, max 1 request/second, cache results:
 * https://operations.osmfoundation.org/policies/nominatim/
 */
const cache = new TtlCache({ ttlMs: 30 * 24 * 3600 * 1000 });
let lastCallAt = 0;

async function politeDelay() {
  const wait = lastCallAt + 1100 - Date.now();
  lastCallAt = Date.now() + Math.max(wait, 0);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

export async function getPlace(lat, lng) {
  return cached(cache, coordKey(lat, lng, 2), async () => {
    await politeDelay();
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=10&accept-language=en`;
    const body = await (await fetchWithTimeout(url)).json();
    return parsePlace(body);
  });
}

export function parsePlace(body) {
  const address = body?.address;
  if (!address) return { label: null, district: null, state: null, country: null };
  const district = address.state_district || address.county || address.city || address.town || null;
  const state = address.state || null;
  return {
    label: [district, state].filter(Boolean).join(', ') || body.display_name || null,
    district,
    state,
    country: address.country || null,
  };
}

export const _placeCache = cache;
