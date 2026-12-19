import { severityFor } from './priority.service.js';

/**
 * Rule-based risk score (0–100) for a watched 1.28 km tile, built from the
 * signals a scan collects. Like incident priority, every point carries a
 * readable reason. Missing sources (unavailable / disabled) add nothing:
 * they lower confidence, never the score.
 */
export const RISK_POINTS = Object.freeze({
  strictArea: 30,
  moderateArea: 15,
  openIncidentEach: 8,
  openIncidentMax: 24,
  confirmedIncidentEach: 6,
  confirmedIncidentMax: 18,
  mineWithin1km: 20,
  mineWithin3km: 12,
  industrialWithin3km: 8,
  fireWithin5km: 20,
  fireWithin25km: 8,
  steepSlope: 6,
});

export const STEEP_SLOPE_DEG = 15;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * @param {object} signals
 * @param {{name: string, protectionLevel: string}|null} [signals.protectedArea]
 * @param {{open: number, confirmed: number}} [signals.incidents]
 * @param {{mines: number, nearestMineM: number|null, industrial: number}|null} [signals.industry]
 * @param {{within5km: number, within25km: number}|null} [signals.fires]
 * @param {{slopeDeg: number}|null} [signals.terrain]
 */
export function scoreSite({ protectedArea = null, incidents = null, industry = null, fires = null, terrain = null }) {
  const P = RISK_POINTS;
  const factors = [];
  const add = (label, points, kind) => {
    if (points > 0) factors.push({ label, points, kind });
  };

  if (protectedArea) {
    add(
      `Inside ${protectedArea.name} (${protectedArea.protectionLevel} protection)`,
      protectedArea.protectionLevel === 'strict' ? P.strictArea : P.moderateArea,
      'protected',
    );
  }

  if (incidents) {
    add(
      `${plural(incidents.open, 'open citizen report')} within 2 km (90 days)`,
      Math.min(incidents.open * P.openIncidentEach, P.openIncidentMax),
      'reports',
    );
    add(
      `${plural(incidents.confirmed, 'ranger-confirmed incident')} within 2 km (90 days)`,
      Math.min(incidents.confirmed * P.confirmedIncidentEach, P.confirmedIncidentMax),
      'reports',
    );
  }

  if (industry) {
    if (industry.mines > 0 && industry.nearestMineM !== null && industry.nearestMineM <= 1000) {
      add(`Mapped mine / quarry ${industry.nearestMineM} m away`, P.mineWithin1km, 'mining');
    } else if (industry.mines > 0) {
      add(`${plural(industry.mines, 'mapped mine / quarry')} within 3 km`, P.mineWithin3km, 'mining');
    }
    if (industry.industrial > 0) add(`Industrial land within 3 km`, P.industrialWithin3km, 'industry');
  }

  if (fires) {
    if (fires.within5km > 0) add(`${plural(fires.within5km, 'active fire')} within 5 km (last 24 h)`, P.fireWithin5km, 'fire');
    else if (fires.within25km > 0) add(`${plural(fires.within25km, 'active fire')} within 25 km (last 24 h)`, P.fireWithin25km, 'fire');
  }

  if (terrain && terrain.slopeDeg >= STEEP_SLOPE_DEG) {
    add(`Steep terrain (${terrain.slopeDeg}°): clearing here raises landslide risk`, P.steepSlope, 'terrain');
  }

  factors.sort((a, b) => b.points - a.points);
  const score = Math.min(100, factors.reduce((sum, f) => sum + f.points, 0));
  return {
    score,
    severity: severityFor(score),
    factors,
    headline: factors[0]?.label ?? 'No risk signals found in this tile',
  };
}
