import { cached, coordKey, fetchWithTimeout, haversineM, TtlCache } from '../../utils/http.js';

/**
 * Mapped mines, quarries and industrial land near a point, from OpenStreetMap
 * via the Overpass API. Public Overpass servers are often busy, so mirrors are
 * tried in turn and the whole source degrades to "unavailable" if all fail.
 */
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
export const OSM_RADIUS_M = 3000;
const cache = new TtlCache({ ttlMs: 24 * 3600 * 1000 });

function buildQuery(lat, lng) {
  const around = `(around:${OSM_RADIUS_M},${lat},${lng})`;
  return `[out:json][timeout:15];(
    nwr${around}["landuse"="quarry"];
    nwr${around}["industrial"="mine"];
    nwr${around}["man_made"="mineshaft"];
    nwr${around}["landuse"="industrial"];
  );out center 40;`;
}

export async function getNearbyIndustry(lat, lng) {
  return cached(cache, coordKey(lat, lng), async () => {
    let lastError;
    for (const endpoint of ENDPOINTS) {
      try {
        const res = await fetchWithTimeout(endpoint, {
          method: 'POST',
          timeoutMs: 5_000,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: buildQuery(lat, lng) }),
        });
        const text = await res.text();
        if (!text.trimStart().startsWith('{')) throw new Error('Overpass returned a non-JSON (busy) page');
        return parseOverpass(JSON.parse(text), lat, lng);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  });
}

const classify = (tags = {}) => {
  if (tags.landuse === 'quarry' || tags.industrial === 'mine' || tags.man_made === 'mineshaft') return 'mine';
  if (tags.landuse === 'industrial') return 'industrial';
  return null;
};

export function parseOverpass(body, lat, lng) {
  const features = (body?.elements ?? [])
    .map((el) => {
      const type = classify(el.tags);
      const pLat = el.lat ?? el.center?.lat;
      const pLng = el.lon ?? el.center?.lon;
      if (!type || !Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
      return {
        type,
        name: el.tags?.name || (type === 'mine' ? 'Unnamed mine / quarry' : 'Industrial area'),
        distanceM: Math.round(haversineM(lat, lng, pLat, pLng)),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distanceM - b.distanceM);

  const mines = features.filter((f) => f.type === 'mine');
  const industrial = features.filter((f) => f.type === 'industrial');
  return {
    mines: mines.length,
    industrial: industrial.length,
    nearestMineM: mines[0]?.distanceM ?? null,
    nearestIndustrialM: industrial[0]?.distanceM ?? null,
    features: features.slice(0, 8),
  };
}

export const _osmCache = cache;
