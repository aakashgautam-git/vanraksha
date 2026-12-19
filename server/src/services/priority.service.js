import { CATEGORY_LABELS } from '../utils/constants.js';

/**
 * Rule-based triage score (0–100). Every point is attached to a readable
 * reason so rangers can see *why* an incident ranks where it does.
 */
export const CATEGORY_POINTS = Object.freeze({
  fire: 35,
  illegal_logging: 30,
  mining: 30,
  poaching: 30,
  encroachment: 20,
  dumping: 10,
  other: 10,
});

export const PROTECTION_POINTS = Object.freeze({ strict: 40, moderate: 20 });

export const CORROBORATION_POINTS_EACH = 5;
export const CORROBORATION_MAX_REPORTS = 3;

export const SEVERITY_THRESHOLDS = Object.freeze([
  { min: 75, severity: 'critical' },
  { min: 50, severity: 'high' },
  { min: 25, severity: 'medium' },
  { min: 0, severity: 'low' },
]);

export function severityFor(score) {
  return SEVERITY_THRESHOLDS.find(({ min }) => score >= min).severity;
}

function areaPoints(hectares) {
  if (hectares >= 5) return 20;
  if (hectares >= 1) return 10;
  if (hectares >= 0.1) return 5;
  return 0;
}

/**
 * @param {object} input
 * @param {string} input.category        one of CATEGORIES
 * @param {number} [input.estimatedAreaHa]
 * @param {{name: string, protectionLevel: 'strict'|'moderate'}|null} [input.watchArea]
 * @param {number} [input.nearbyReports] other recent reports close by
 * @returns {{score: number, severity: string, factors: {label: string, points: number}[]}}
 */
export function scoreIncident({ category, estimatedAreaHa = 0, watchArea = null, nearbyReports = 0 }) {
  const factors = [];
  const add = (label, points) => {
    if (points > 0) factors.push({ label, points });
  };

  add(`Category: ${CATEGORY_LABELS[category] ?? 'Other'}`, CATEGORY_POINTS[category] ?? CATEGORY_POINTS.other);

  if (watchArea) {
    add(
      `Inside ${watchArea.name} (${watchArea.protectionLevel} protection)`,
      PROTECTION_POINTS[watchArea.protectionLevel] ?? 0,
    );
  }

  add(`Estimated affected area: ${estimatedAreaHa} ha`, areaPoints(estimatedAreaHa));

  const corroborating = Math.min(Math.max(nearbyReports, 0), CORROBORATION_MAX_REPORTS);
  add(
    `${corroborating} other report${corroborating === 1 ? '' : 's'} within 1 km in the last 7 days`,
    corroborating * CORROBORATION_POINTS_EACH,
  );

  const score = Math.min(
    100,
    factors.reduce((sum, factor) => sum + factor.points, 0),
  );
  return { score, severity: severityFor(score), factors };
}
