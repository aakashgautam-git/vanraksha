import { cached, coordKey, TtlCache, UpstreamError } from '../../utils/http.js';
import { analyzeLandChange, dominantLoss } from '../analysis/landChange.js';
import { bboxAround, cropUrl, DAY_MS, fetchNpy, isoDate, stacSearch } from './planetary.js';

/**
 * Sentinel-2 L2A (10 m optical, a pass every ~5 days) for one tile.
 *
 * For each window (latest 30 days, the two 30-day windows before it, and the
 * same season a year ago) it finds the scene whose crop of THIS tile is least
 * cloudy, using the per-pixel Scene Classification Layer, not the scene-wide
 * cloud figure (a scene that is 70% cloud can still show this 1.3 km tile clearly).
 * The latest image is then compared with the year-ago one (and with ~2 months
 * ago, for fresh loss) by the spectral rules in analysis/landChange.js.
 */
export const S2_COLLECTION = 'sentinel-2-l2a';
const SIZE_PX = 64; // 1.28 km / 64 = 20 m analysis pixels (0.04 ha)
const MAX_CANDIDATES = 6;
const CHECK_BATCH = 3;
const GOOD_ENOUGH_CLOUD = 0.02;
/** A crop with more cloud/shadow than this is shown but not used for change analysis. */
export const MAX_CLOUD_FRACTION = 0.2;
/** SCL classes where the ground can't be seen: no data, defective, shadow, cloud, cirrus. */
const INVALID_SCL = new Set([0, 1, 3, 8, 9, 10]);
const BAND_ASSETS = ['B02', 'B03', 'B04', 'B08', 'B11', 'B12', 'SCL'];

const cache = new TtlCache({ ttlMs: 6 * 3600 * 1000, maxEntries: 200 });

export function buildWindows(now = new Date()) {
  const at = (daysAgo) => new Date(now.getTime() - daysAgo * DAY_MS);
  return [
    { label: 'T0', title: 'Latest', start: at(30), end: now },
    { label: 'T-30', title: '1 month earlier', start: at(60), end: at(30) },
    { label: 'T-60', title: '2 months earlier', start: at(90), end: at(60) },
    { label: 'T-365', title: 'A year ago', start: at(395), end: at(335) },
  ];
}

async function searchScenes(lat, lng, window) {
  const features = await stacSearch({
    collections: [S2_COLLECTION],
    intersects: { type: 'Point', coordinates: [lng, lat] },
    datetime: `${window.start.toISOString()}/${window.end.toISOString()}`,
    limit: MAX_CANDIDATES,
    sortby: [{ field: 'eo:cloud_cover', direction: 'asc' }],
    fields: {
      include: ['id', 'properties.datetime', 'properties.eo:cloud_cover', 'properties.s2:processing_baseline'],
      exclude: ['assets', 'links', 'geometry'],
    },
  });
  return features.map((f) => ({
    id: f.id,
    datetime: f.properties?.datetime,
    // Processing baseline 04.00+ (2022 onwards) stores DN = reflectance × 10000 + 1000.
    offset: Number.parseFloat(f.properties?.['s2:processing_baseline'] ?? '5') >= 4 ? 1000 : 0,
  }));
}

/** Turns a (8, h, w) uint16 array (6 bands, SCL, mask) into reflectance bands plus a validity mask. */
export function toBandStack({ shape, data }, offset = 1000) {
  const [bands, height, width] = shape;
  if (bands < BAND_ASSETS.length) throw new UpstreamError(`Expected ${BAND_ASSETS.length} bands, got ${bands}`);
  const n = width * height;
  const band = (k) => data.subarray(k * n, (k + 1) * n);
  const reflectance = (k) => {
    const src = band(k);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.max(0, (src[i] - offset) / 10_000);
    return out;
  };
  const scl = band(6);
  const mask = bands > BAND_ASSETS.length ? band(BAND_ASSETS.length) : null;
  const red = band(2);
  const valid = new Uint8Array(n);
  let hidden = 0;
  for (let i = 0; i < n; i++) {
    valid[i] = (!mask || mask[i] > 0) && red[i] > 0 && !INVALID_SCL.has(scl[i]) ? 1 : 0;
    if (!valid[i]) hidden++;
  }
  return {
    width,
    height,
    b02: reflectance(0),
    b03: reflectance(1),
    b04: reflectance(2),
    b08: reflectance(3),
    b11: reflectance(4),
    b12: reflectance(5),
    valid,
    cloudFraction: hidden / n,
  };
}

async function fetchStack(scene, bbox) {
  const url = cropUrl({
    collection: S2_COLLECTION,
    item: scene.id,
    bbox,
    size: SIZE_PX,
    format: 'npy',
    params: [...BAND_ASSETS.map((a) => ['assets', a]), ['resampling', 'nearest']],
  });
  return toBandStack(await fetchNpy(url), scene.offset);
}

async function clearestInWindow(lat, lng, bbox, window) {
  const base = { label: window.label, title: window.title, windowStart: isoDate(window.start), windowEnd: isoDate(window.end) };
  const candidates = await searchScenes(lat, lng, window);
  if (!candidates.length) return { ...base, status: 'no_data', reason: 'No Sentinel-2 pass in this window' };

  let best = null;
  for (let i = 0; i < candidates.length; i += CHECK_BATCH) {
    const batch = candidates.slice(i, i + CHECK_BATCH);
    const loaded = await Promise.all(
      batch.map((scene) =>
        fetchStack(scene, bbox)
          .then((stack) => ({ scene, stack }))
          .catch(() => null),
      ),
    );
    for (const hit of loaded) if (hit && (!best || hit.stack.cloudFraction < best.stack.cloudFraction)) best = hit;
    if (best && best.stack.cloudFraction <= GOOD_ENOUGH_CLOUD) break;
  }
  if (!best) return { ...base, status: 'no_data', reason: 'The imagery service did not return any scene' };

  const cloudPct = Math.round(best.stack.cloudFraction * 100);
  const usable = best.stack.cloudFraction <= MAX_CLOUD_FRACTION;
  return {
    ...base,
    status: usable ? 'ok' : 'cloudy',
    date: isoDate(best.scene.datetime),
    sceneId: best.scene.id,
    cloudPct,
    ...(usable ? {} : { reason: `Clearest pass is ${cloudPct}% cloud over this tile` }),
    stack: best.stack,
  };
}

/** What gets stored with a scan: numbers plus the change map (base64 of 1 byte per pixel). */
function summarize(result, beforeFrame, afterFrame) {
  const { labels, ...numbers } = result;
  return {
    ...numbers,
    before: beforeFrame.date,
    after: afterFrame.date,
    dominant: dominantLoss(result.classes),
    changeMap: Buffer.from(labels).toString('base64'),
  };
}

export async function getSentinel2(lat, lng, { tileKm, now = new Date() }) {
  return cached(cache, coordKey(lat, lng), async () => {
    const bbox = bboxAround(lat, lng, tileKm);
    const frames = await Promise.all(buildWindows(now).map((w) => clearestInWindow(lat, lng, bbox, w)));
    const [latest, month, twoMonths, yearAgo] = frames;
    const ok = (f) => f.status === 'ok';

    const change = ok(latest) && ok(yearAgo)
      ? summarize(analyzeLandChange(yearAgo.stack, latest.stack, { tileKm }), yearAgo, latest)
      : null;
    // Fresh loss: against the oldest clear pass of the last ~3 months, with speckle removed.
    const recentBase = [twoMonths, month].find(ok);
    const recent = ok(latest) && recentBase
      ? summarize(analyzeLandChange(recentBase.stack, latest.stack, { tileKm, minNeighbours: 2 }), recentBase, latest)
      : null;

    return {
      frames: frames.map(({ stack: _stack, ...frame }) => frame),
      change,
      recent,
      note: change
        ? null
        : ok(latest)
          ? 'No clear image from a year ago to compare with'
          : 'No clear recent image of this tile (cloud cover)',
    };
  });
}

export const _sentinel2Cache = cache;
