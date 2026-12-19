import { describe, expect, it } from 'vitest';
import { scoreIncident, severityFor } from '../../src/services/priority.service.js';

describe('severityFor', () => {
  it.each([
    [0, 'low'],
    [24, 'low'],
    [25, 'medium'],
    [49, 'medium'],
    [50, 'high'],
    [74, 'high'],
    [75, 'critical'],
    [100, 'critical'],
  ])('score %i is %s', (score, severity) => {
    expect(severityFor(score)).toBe(severity);
  });
});

describe('scoreIncident', () => {
  it('scores only the category when nothing else is known', () => {
    const result = scoreIncident({ category: 'dumping' });
    expect(result).toEqual({
      score: 10,
      severity: 'low',
      factors: [{ label: 'Category: Waste dumping', points: 10 }],
    });
  });

  it('adds protection, area and corroboration points with readable reasons', () => {
    const result = scoreIncident({
      category: 'illegal_logging',
      estimatedAreaHa: 2,
      watchArea: { name: 'Bandipur Tiger Reserve', protectionLevel: 'strict' },
      nearbyReports: 1,
    });
    expect(result.factors.map((f) => f.points)).toEqual([30, 40, 10, 5]);
    expect(result.factors[1].label).toBe('Inside Bandipur Tiger Reserve (strict protection)');
    expect(result.score).toBe(85);
    expect(result.severity).toBe('critical');
  });

  it('gives moderate protection half the points of strict', () => {
    const area = (protectionLevel) => ({ name: 'X', protectionLevel });
    const strict = scoreIncident({ category: 'other', watchArea: area('strict') }).score;
    const moderate = scoreIncident({ category: 'other', watchArea: area('moderate') }).score;
    expect(strict - moderate).toBe(20);
  });

  it.each([
    [0.05, 0],
    [0.1, 5],
    [1, 10],
    [5, 20],
  ])('area of %d ha adds %i points', (estimatedAreaHa, points) => {
    const base = scoreIncident({ category: 'other' }).score;
    expect(scoreIncident({ category: 'other', estimatedAreaHa }).score - base).toBe(points);
  });

  it('caps corroboration at three reports and the total at 100', () => {
    const result = scoreIncident({
      category: 'fire',
      estimatedAreaHa: 50,
      watchArea: { name: 'X', protectionLevel: 'strict' },
      nearbyReports: 10,
    });
    expect(result.factors.at(-1).points).toBe(15);
    expect(result.score).toBe(100);
  });

  it('falls back to "other" points for an unknown category', () => {
    expect(scoreIncident({ category: 'unknown' }).score).toBe(10);
  });
});
