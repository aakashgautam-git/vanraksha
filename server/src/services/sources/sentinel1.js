import { cached, coordKey, TtlCache, UpstreamError } from '../../utils/http.js';
import { analyzeRadarChange } from '../analysis/radarChange.js';
import { bboxAround, cropUrl, DAY_MS, fetchNpy, isoDate, stacSearch } from './planetary.js';

/**
 * Sentinel-1 radar (C-band, radiometrically terrain-corrected) for one tile.
 * Radar sees through cloud and at night, so it covers the monsoon months when
 * Sentinel-2 sees nothing. Compares the newest pass with up to three earlier
 * passes from the SAME orbit (same viewing angle; across orbits the geometry
 * differs, which would look like change).
 */
export const S1_COLLECTION = 'sentinel-1-rtc';
const SIZE_PX = 64; // 20 m pixels: averages native pixels, which also damps speckle
const LOOKBACK_DAYS = 75;
const MAX_REFERENCES = 3;
const MIN_REFERENCE_GAP_DAYS = 9;

const cache = new TtlCache({ ttlMs: 6 * 3600 * 1000, maxEntries: 200 });

async function searchScenes(lat, lng, now) {
  const features = await stacSearch({
    collections: [S1_COLLECTION],
    intersects: { type: 'Point', coordinates: [lng, lat] },
    datetime: `${new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS).toISOString()}/${now.toISOString()}`,
    limit: 40,
    sortby: [{ field: 'datetime', direction: 'desc' }],
    fields: {
      include: ['id', 'properties.datetime', 'properties.sat:orbit_state', 'properties.sat:relative_orbit'],
      exclude: ['assets', 'links', 'geometry'],
    },
  });
  return features.map((f) => ({
    id: f.id,
    datetime: f.properties?.datetime,
    orbitState: f.properties?.['sat:orbit_state'] ?? null,
    relativeOrbit: f.properties?.['sat:relative_orbit'] ?? null,
  }));
}

/** Newest pass plus earlier passes of the same orbit at least 9 days older (one per day). */
export function pickRadarScenes(scenes, maxReferences = MAX_REFERENCES) {
  const sorted = [...scenes].sort((a, b) => Date.parse(b.datetime) - Date.parse(a.datetime));
  const latest = sorted[0];
  if (!latest) return null;
  const seenDays = new Set();
  const references = sorted
    .filter((s) => s.relativeOrbit === latest.relativeOrbit && s.orbitState === latest.orbitState)
    .filter((s) => Date.parse(latest.datetime) - Date.parse(s.datetime) >= MIN_REFERENCE_GAP_DAYS * DAY_MS)
    .filter((s) => {
      const day = isoDate(s.datetime);
      if (seenDays.has(day)) return false;
      seenDays.add(day);
      return true;
    })
    .slice(0, maxReferences);
  return references.length ? { latest, references } : null;
}

/** (bands, h, w) float32 with VH, VV and a mask → linear VH plus validity. */
export function toBackscatter({ shape, data }) {
  const [bands, height, width] = shape;
  if (shape.length !== 3 || bands < 2) throw new UpstreamError(`Unexpected radar array shape ${shape.join('×')}`);
  const n = width * height;
  const vh = data.slice(0, n);
  const vv = data.subarray(n, 2 * n);
  const mask = bands >= 3 ? data.subarray(2 * n, 3 * n) : null;
  const valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) valid[i] = vh[i] > 0 && vv[i] > 0 && (!mask || mask[i] > 0) ? 1 : 0;
  return { width, height, vh, valid };
}

async function fetchBackscatter(scene, bbox) {
  const url = cropUrl({
    collection: S1_COLLECTION,
    item: scene.id,
    bbox,
    size: SIZE_PX,
    format: 'npy',
    params: [
      ['assets', 'vh'],
      ['assets', 'vv'],
    ],
  });
  return toBackscatter(await fetchNpy(url));
}

const describe = (scene) => ({
  sceneId: scene.id,
  date: isoDate(scene.datetime),
  orbit: `${scene.orbitState ?? '?'} ${scene.relativeOrbit ?? ''}`.trim(),
});

export async function getSentinel1(lat, lng, { tileKm, now = new Date() }) {
  return cached(cache, coordKey(lat, lng), async () => {
    const pick = pickRadarScenes(await searchScenes(lat, lng, now));
    if (!pick) return { latest: null, references: [], change: null, note: 'Not enough radar passes in the last 75 days' };

    const bbox = bboxAround(lat, lng, tileKm);
    const [latest, ...references] = await Promise.all([pick.latest, ...pick.references].map((s) => fetchBackscatter(s, bbox)));
    const { labels, ...numbers } = analyzeRadarChange(latest, references, { tileKm });
    return {
      latest: describe(pick.latest),
      references: pick.references.map(describe),
      change: { ...numbers, changeMap: Buffer.from(labels).toString('base64') },
      note: null,
    };
  });
}

export const _sentinel1Cache = cache;
