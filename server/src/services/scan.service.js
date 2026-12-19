import { env } from '../config/env.js';
import { Incident } from '../models/Incident.js';
import { Scan } from '../models/Scan.js';
import { Watch } from '../models/Watch.js';
import { AppError } from '../utils/AppError.js';
import { fromPoint, toPoint } from '../utils/geo.js';
import { locateInWatchArea } from './incident.service.js';
import { scoreSite } from './risk.service.js';
import { firesEnabled, getFiresNear } from './sources/fires.js';
import { getNearbyIndustry } from './sources/osm.js';
import { getPlace } from './sources/place.js';
import { getSentinel1 } from './sources/sentinel1.js';
import { getSentinel2 } from './sources/sentinel2.js';
import { getTerrain } from './sources/terrain.js';
import { OPEN_STATUSES } from './workflow.service.js';

export const TILE_KM = 1.28;
const INCIDENT_RADIUS_M = 2000;
const INCIDENT_WINDOW_DAYS = 90;
const DUPLICATE_RADIUS_M = 200;
const EARTH_RADIUS_M = 6_378_100;
/** Upper bound for any one external source, so a slow API can't stall a scan. */
export const SOURCE_DEADLINE_MS = 15_000;
/** Satellite imagery needs several crops per window, so it gets longer. */
export const SATELLITE_DEADLINE_MS = 40_000;

const withDeadline = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`No answer within ${ms / 1000} s`)), ms).unref?.()),
  ]);

/** Bounding box of the square tile centred on the point. */
export function tileBounds(lat, lng, sizeKm = TILE_KM) {
  const half = (sizeKm * 1000) / 2;
  const dLat = half / 111_320;
  const dLng = half / (111_320 * Math.cos((lat * Math.PI) / 180));
  const r = (n) => Math.round(n * 1e6) / 1e6;
  return { west: r(lng - dLng), south: r(lat - dLat), east: r(lng + dLng), north: r(lat + dLat) };
}

/** Runs one provider and records how it went, so one failing API never fails a scan. */
async function runSource(loader, disabledReason, deadlineMs = SOURCE_DEADLINE_MS) {
  if (!env.externalSources) return { status: 'disabled', reason: 'External data sources are turned off' };
  try {
    const data = await withDeadline(loader(), deadlineMs);
    if (data === null) return { status: 'disabled', reason: disabledReason };
    return { status: 'ok', data };
  } catch (err) {
    return { status: 'unavailable', error: err.message };
  }
}

async function incidentContext(lat, lng) {
  const since = new Date(Date.now() - INCIDENT_WINDOW_DAYS * 24 * 3600 * 1000);
  const incidents = await Incident.find({
    createdAt: { $gte: since },
    location: { $geoWithin: { $centerSphere: [[lng, lat], INCIDENT_RADIUS_M / EARTH_RADIUS_M] } },
  })
    .select('title category status createdAt')
    .sort({ createdAt: -1 })
    .lean();

  return {
    total: incidents.length,
    open: incidents.filter((i) => OPEN_STATUSES.includes(i.status)).length,
    confirmed: incidents.filter((i) => i.status === 'resolved').length,
    recent: incidents.slice(0, 5).map((i) => ({ id: i._id, title: i.title, category: i.category, status: i.status })),
  };
}

export async function runScan(watch, { trigger, user = null }) {
  const startedAt = Date.now();
  const { lat, lng } = fromPoint(watch.location);

  // Internal and external lookups run in parallel; external ones can't throw.
  const [area, incidents, place, terrain, industry, fires, sentinel2, sentinel1] = await Promise.all([
    locateInWatchArea(lat, lng),
    incidentContext(lat, lng),
    runSource(() => getPlace(lat, lng)),
    runSource(() => getTerrain(lat, lng)),
    runSource(() => getNearbyIndustry(lat, lng)),
    runSource(
      () => (firesEnabled() ? getFiresNear(lat, lng) : Promise.resolve(null)),
      'Add a free NASA FIRMS key (FIRMS_MAP_KEY) to include live fires',
    ),
    runSource(() => getSentinel2(lat, lng, { tileKm: TILE_KM }), undefined, SATELLITE_DEADLINE_MS),
    runSource(() => getSentinel1(lat, lng, { tileKm: TILE_KM }), undefined, SATELLITE_DEADLINE_MS),
  ]);

  const protectedArea = area ? { name: area.name, protectionLevel: area.protectionLevel, type: area.type } : null;
  const ok = (source) => (source.status === 'ok' ? source.data : null);
  const risk = scoreSite({
    protectedArea,
    incidents,
    industry: ok(industry),
    fires: ok(fires),
    terrain: ok(terrain),
    sentinel2: ok(sentinel2),
    sentinel1: ok(sentinel1),
  });

  const scan = await Scan.create({
    watch: watch._id,
    trigger,
    triggeredBy: user?._id ?? null,
    tile: tileBounds(lat, lng),
    riskScore: risk.score,
    severity: risk.severity,
    headline: risk.headline,
    factors: risk.factors,
    context: { protectedArea, incidents },
    sources: { place, terrain, industry, fires, sentinel2, sentinel1 },
    durationMs: Date.now() - startedAt,
  });

  watch.scanCount += 1;
  watch.lastScannedAt = scan.createdAt;
  watch.latest = {
    scan: scan._id,
    riskScore: risk.score,
    severity: risk.severity,
    headline: risk.headline,
    place: ok(place)?.label ?? watch.latest?.place ?? null,
    protectedArea: protectedArea ? { name: protectedArea.name, protectionLevel: protectedArea.protectionLevel } : undefined,
  };
  await watch.save();
  return scan;
}

export async function createWatch({ lat, lng, name, autopilot = true }, user) {
  const existing = await Watch.findOne({
    location: { $geoWithin: { $centerSphere: [[lng, lat], DUPLICATE_RADIUS_M / EARTH_RADIUS_M] } },
  }).lean();
  if (existing) {
    throw AppError.conflict('This spot is already on the watchlist', { watchId: existing._id });
  }

  const watch = await Watch.create({ name, autopilot, location: toPoint(lat, lng), createdBy: user._id });
  const scan = await runScan(watch, { trigger: 'create', user });
  return { watch, scan };
}

export async function rescan(id, user) {
  const watch = await Watch.findById(id);
  if (!watch) throw AppError.notFound('Watched area not found');
  const scan = await runScan(watch, { trigger: 'manual', user });
  return { watch, scan };
}

export async function listWatches({ limit = 100 } = {}) {
  return Watch.find()
    .sort({ 'latest.riskScore': -1, lastScannedAt: -1 })
    .limit(limit)
    .populate('createdBy', 'name role')
    .lean();
}

export async function getWatch(id) {
  const watch = await Watch.findById(id).populate('createdBy', 'name role').lean();
  if (!watch) throw AppError.notFound('Watched area not found');
  const scans = await Scan.find({ watch: watch._id }).sort({ createdAt: -1 }).limit(10).lean();
  return { watch, scans };
}

/** Owners and rangers can rename, toggle autopilot or delete. */
async function loadEditable(id, user) {
  const watch = await Watch.findById(id);
  if (!watch) throw AppError.notFound('Watched area not found');
  if (user.role !== 'ranger' && !watch.createdBy.equals(user._id)) {
    throw AppError.forbidden('Only the person who added this area, or a ranger, can change it');
  }
  return watch;
}

export async function updateWatch(id, changes, user) {
  const watch = await loadEditable(id, user);
  Object.assign(watch, changes);
  await watch.save();
  return watch;
}

export async function deleteWatch(id, user) {
  const watch = await loadEditable(id, user);
  await Promise.all([watch.deleteOne(), Scan.deleteMany({ watch: watch._id })]);
}
