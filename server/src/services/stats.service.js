import { Incident } from '../models/Incident.js';
import { OPEN_STATUSES } from './workflow.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 14;
const MAP_POINT_LIMIT = 300;

export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** UTC calendar days, oldest first, so the chart has a bar for every day (zeros included). */
function lastNDays(n, now) {
  return Array.from({ length: n }, (_, i) =>
    new Date(now - (n - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
}

const toCountMap = (rows) => Object.fromEntries(rows.map((row) => [row._id, row.count]));

/** Everything the ranger dashboard needs, computed in a single $facet aggregation. */
export async function getOverview(now = Date.now()) {
  const trendStart = new Date(now - (TREND_DAYS - 1) * DAY_MS);
  trendStart.setUTCHours(0, 0, 0, 0);
  const last7 = new Date(now - 7 * DAY_MS);
  const last30 = new Date(now - 30 * DAY_MS);
  const last90 = new Date(now - 90 * DAY_MS);

  const [facets] = await Incident.aggregate([
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        openBySeverity: [
          { $match: { status: { $in: OPEN_STATUSES } } },
          { $group: { _id: '$severity', count: { $sum: 1 } } },
        ],
        byCategory: [{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        daily: [
          { $match: { createdAt: { $gte: trendStart } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              count: { $sum: 1 },
            },
          },
        ],
        topAreas: [
          { $match: { 'watchArea.name': { $exists: true, $ne: null } } },
          {
            $group: {
              _id: '$watchArea.name',
              count: { $sum: 1 },
              open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ],
        reportedLast7d: [{ $match: { createdAt: { $gte: last7 } } }, { $count: 'n' }],
        closedLast30d: [
          { $match: { resolvedAt: { $gte: last30 }, status: { $in: ['resolved', 'rejected'] } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ],
        responseTimes: [
          { $match: { firstResponseAt: { $ne: null }, createdAt: { $gte: last90 } } },
          { $project: { _id: 0, ms: { $subtract: ['$firstResponseAt', '$createdAt'] } } },
        ],
        mapPoints: [
          { $match: { status: { $in: OPEN_STATUSES } } },
          { $sort: { priorityScore: -1 } },
          { $limit: MAP_POINT_LIMIT },
          { $project: { title: 1, category: 1, severity: 1, status: 1, location: 1, priorityScore: 1 } },
        ],
      },
    },
  ]);

  const byStatus = toCountMap(facets.byStatus);
  const openBySeverity = toCountMap(facets.openBySeverity);
  const closed = toCountMap(facets.closedLast30d);
  const dailyCounts = toCountMap(facets.daily);
  const responseHours = median(facets.responseTimes.map((r) => r.ms / 3_600_000));
  const closedTotal = (closed.resolved ?? 0) + (closed.rejected ?? 0);

  return {
    kpis: {
      open: OPEN_STATUSES.reduce((sum, s) => sum + (byStatus[s] ?? 0), 0),
      criticalOpen: openBySeverity.critical ?? 0,
      reportedLast7d: facets.reportedLast7d[0]?.n ?? 0,
      resolvedLast30d: closed.resolved ?? 0,
      medianResponseHours: responseHours === null ? null : Math.round(responseHours * 10) / 10,
      // Share of closed reports that turned out to be real (precision of citizen reports).
      confirmationRate: closedTotal ? Math.round(((closed.resolved ?? 0) / closedTotal) * 100) : null,
    },
    byStatus,
    openBySeverity,
    byCategory: facets.byCategory.map(({ _id, count }) => ({ category: _id, count })),
    daily: lastNDays(TREND_DAYS, now).map((date) => ({ date, count: dailyCounts[date] ?? 0 })),
    topAreas: facets.topAreas.map(({ _id, count, open }) => ({ name: _id, count, open })),
    mapPoints: facets.mapPoints.map(({ _id, location, ...rest }) => ({
      _id,
      ...rest,
      lat: location.coordinates[1],
      lng: location.coordinates[0],
    })),
  };
}
