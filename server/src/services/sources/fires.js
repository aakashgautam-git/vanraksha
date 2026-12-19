import { env } from '../../config/env.js';
import { cached, fetchWithTimeout, haversineM, TtlCache } from '../../utils/http.js';

/**
 * Active-fire hotspots from NASA FIRMS (VIIRS S-NPP, near real-time, last 24 h).
 * Needs a free MAP_KEY: https://firms.modaps.eosdis.nasa.gov/api/map_key/
 * Without one this source reports "disabled" rather than inventing data.
 *
 * One request covers all of India; every scan filters that cached list locally.
 */
export const INDIA_BBOX = { west: 68, south: 6, east: 98, north: 37 };
const cache = new TtlCache({ ttlMs: 15 * 60 * 1000 });

export const firesEnabled = () => Boolean(env.firmsMapKey);

export function getIndiaHotspots() {
  if (!firesEnabled()) return Promise.resolve(null);
  return cached(cache, 'india', async () => {
    const { west, south, east, north } = INDIA_BBOX;
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${env.firmsMapKey}/VIIRS_SNPP_NRT/${west},${south},${east},${north}/1`;
    const text = await (await fetchWithTimeout(url, { timeoutMs: 15_000 })).text();
    return parseFirmsCsv(text);
  });
}

/** Parses FIRMS CSV into hotspots; throws on the plain-text error FIRMS returns for a bad key. */
export function parseFirmsCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0]?.split(',') ?? [];
  if (!header.includes('latitude')) throw new Error(text.slice(0, 120) || 'Empty FIRMS response');

  const col = Object.fromEntries(header.map((name, i) => [name, i]));
  return lines
    .slice(1)
    .map((line) => {
      const cells = line.split(',');
      const time = (cells[col.acq_time] ?? '').padStart(4, '0');
      return {
        lat: Number(cells[col.latitude]),
        lng: Number(cells[col.longitude]),
        frpMW: Number(cells[col.frp]) || 0,
        confidence: cells[col.confidence] ?? '',
        daynight: cells[col.daynight] ?? '',
        acquiredAt: `${cells[col.acq_date]}T${time.slice(0, 2)}:${time.slice(2)}:00Z`,
      };
    })
    .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng));
}

/** Fires near a point, from the cached India-wide list. */
export async function getFiresNear(lat, lng) {
  const hotspots = await getIndiaHotspots();
  if (!hotspots) return null;
  const near = hotspots
    .map((h) => ({ ...h, distanceKm: Math.round(haversineM(lat, lng, h.lat, h.lng) / 100) / 10 }))
    .filter((h) => h.distanceKm <= 25)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  return {
    within5km: near.filter((h) => h.distanceKm <= 5).length,
    within25km: near.length,
    nearestKm: near[0]?.distanceKm ?? null,
  };
}

export const _firesCache = cache;
