import { Incident } from '../models/Incident.js';
import { Scan } from '../models/Scan.js';
import { Watch } from '../models/Watch.js';
import { firesEnabled, getIndiaHotspots } from '../services/sources/fires.js';
import * as scans from '../services/scan.service.js';
import { OPEN_STATUSES } from '../services/workflow.service.js';
import { median } from '../services/stats.service.js';
import { fromPoint } from '../utils/geo.js';

export async function list(_req, res) {
  res.json({ data: await scans.listWatches() });
}

export async function getOne(req, res) {
  res.json({ data: await scans.getWatch(req.validated.params.id) });
}

export async function create(req, res) {
  const result = await scans.createWatch(req.validated.body, req.user);
  res.status(201).json({ data: result });
}

export async function rescan(req, res) {
  res.json({ data: await scans.rescan(req.validated.params.id, req.user) });
}

export async function update(req, res) {
  res.json({ data: await scans.updateWatch(req.validated.params.id, req.validated.body, req.user) });
}

export async function remove(req, res) {
  await scans.deleteWatch(req.validated.params.id, req.user);
  res.status(204).end();
}

/** GET /api/fires: strongest active-fire hotspots in India over the last 24 h. */
export async function fires(_req, res) {
  if (!firesEnabled()) {
    return res.json({ data: { enabled: false, status: 'disabled', total: 0, hotspots: [] } });
  }
  try {
    const hotspots = await getIndiaHotspots();
    const strongest = [...hotspots].sort((a, b) => b.frpMW - a.frpMW).slice(0, 25);
    return res.json({ data: { enabled: true, status: 'ok', total: hotspots.length, hotspots: strongest } });
  } catch (err) {
    return res.json({ data: { enabled: true, status: 'unavailable', error: err.message, total: 0, hotspots: [] } });
  }
}

/**
 * GET /api/public/highlight: what the landing page shows. Public, so it only
 * exposes the top watched area's assessment and aggregate counts, never
 * reports, reporters or photos.
 */
export async function highlight(_req, res) {
  const [top, watches, scanCount, openIncidents, recentScans] = await Promise.all([
    Watch.findOne({ 'latest.riskScore': { $exists: true } }).sort({ 'latest.riskScore': -1, lastScannedAt: -1 }).lean(),
    Watch.countDocuments(),
    Scan.estimatedDocumentCount(),
    Incident.countDocuments({ status: { $in: OPEN_STATUSES } }),
    Scan.find().sort({ createdAt: -1 }).limit(50).select('durationMs').lean(),
  ]);
  const medianScanMs = median(recentScans.map((s) => s.durationMs).filter(Number.isFinite));

  let area = null;
  if (top) {
    const scan = await Scan.findById(top.latest.scan).select('factors tile createdAt sources.sentinel2').lean();
    const s2 = scan?.sources?.sentinel2?.status === 'ok' ? scan.sources.sentinel2.data : null;
    const frame = s2?.frames?.find((f) => f.status === 'ok') ?? null;
    area = {
      name: top.name ?? null,
      ...fromPoint(top.location),
      place: top.latest.place ?? null,
      riskScore: top.latest.riskScore,
      severity: top.latest.severity,
      headline: top.latest.headline,
      protectedArea: top.latest.protectedArea?.name ?? null,
      factors: scan?.factors?.slice(0, 4) ?? [],
      tile: scan?.tile ?? scans.tileBounds(fromPoint(top.location).lat, fromPoint(top.location).lng),
      scannedAt: top.lastScannedAt,
      // Clearest recent Sentinel-2 pass and the year-on-year change map, for the live card.
      sentinel2: frame
        ? {
            sceneId: frame.sceneId,
            date: frame.date,
            cloudPct: frame.cloudPct,
            change: s2.change && !s2.change.unreliable && frame.label === 'T0'
              ? { changeMap: s2.change.changeMap, width: s2.change.width, height: s2.change.height, lossHa: s2.change.lossHa, before: s2.change.before }
              : null,
          }
        : null,
    };
  }
  res.json({ data: { area, totals: { watches, scans: scanCount, openIncidents, medianScanMs } } });
}
