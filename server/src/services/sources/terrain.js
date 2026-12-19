import { cached, coordKey, fetchWithTimeout, TtlCache } from '../../utils/http.js';

/**
 * Elevation and slope from the Open-Meteo Elevation API (Copernicus DEM 90 m,
 * free, no key). Samples the centre plus four points 300 m away and takes the
 * steepest gradient as the tile's slope.
 */
const cache = new TtlCache({ ttlMs: 7 * 24 * 3600 * 1000 });
const SAMPLE_OFFSET_M = 300;

export async function getTerrain(lat, lng) {
  return cached(cache, coordKey(lat, lng), async () => {
    const dLat = SAMPLE_OFFSET_M / 111_320;
    const dLng = SAMPLE_OFFSET_M / (111_320 * Math.cos((lat * Math.PI) / 180));
    const points = [
      [lat, lng],
      [lat + dLat, lng],
      [lat - dLat, lng],
      [lat, lng + dLng],
      [lat, lng - dLng],
    ];
    const url =
      'https://api.open-meteo.com/v1/elevation' +
      `?latitude=${points.map((p) => p[0].toFixed(5)).join(',')}` +
      `&longitude=${points.map((p) => p[1].toFixed(5)).join(',')}`;

    const body = await (await fetchWithTimeout(url)).json();
    return parseTerrain(body);
  });
}

/** Exported for unit tests. */
export function parseTerrain(body) {
  const elevations = body?.elevation;
  if (!Array.isArray(elevations) || elevations.length !== 5 || elevations.some((e) => !Number.isFinite(e))) {
    throw new Error('Unexpected elevation response');
  }
  const [centre, ...around] = elevations;
  const maxRise = Math.max(...around.map((e) => Math.abs(e - centre)));
  const slopeDeg = (Math.atan(maxRise / SAMPLE_OFFSET_M) * 180) / Math.PI;
  return { elevationM: Math.round(centre), slopeDeg: Math.round(slopeDeg * 10) / 10 };
}

export const _terrainCache = cache;
