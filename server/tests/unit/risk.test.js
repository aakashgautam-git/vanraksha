import { describe, expect, it } from 'vitest';
import { scoreSite } from '../../src/services/risk.service.js';
import { tileBounds } from '../../src/services/scan.service.js';

describe('scoreSite', () => {
  it('returns zero and a clear headline with no signals', () => {
    expect(scoreSite({})).toEqual({
      score: 0,
      severity: 'low',
      factors: [],
      headline: 'No risk signals found in this tile',
    });
  });

  it('combines every signal, strongest reason first', () => {
    const result = scoreSite({
      protectedArea: { name: 'Bandipur Tiger Reserve', protectionLevel: 'strict' },
      incidents: { open: 1, confirmed: 1 },
      industry: { mines: 2, nearestMineM: 640, industrial: 1 },
      fires: { within5km: 1, within25km: 3 },
      terrain: { slopeDeg: 21.5 },
    });
    expect(result.factors.map((f) => [f.kind, f.points])).toEqual([
      ['protected', 30],
      ['mining', 20],
      ['fire', 20],
      ['reports', 8],
      ['industry', 8],
      ['reports', 6],
      ['terrain', 6],
    ]);
    expect(result.score).toBe(98);
    expect(result.severity).toBe('critical');
    expect(result.headline).toBe('Inside Bandipur Tiger Reserve (strict protection)');
  });

  it('caps report points and the total', () => {
    const many = scoreSite({ incidents: { open: 10, confirmed: 10 } });
    expect(many.score).toBe(24 + 18);
    const maxed = scoreSite({
      protectedArea: { name: 'X', protectionLevel: 'strict' },
      incidents: { open: 9, confirmed: 9 },
      industry: { mines: 1, nearestMineM: 10, industrial: 1 },
      fires: { within5km: 2, within25km: 2 },
      terrain: { slopeDeg: 40 },
    });
    expect(maxed.score).toBe(100);
  });

  it('scores distant mines and fires lower than close ones', () => {
    const far = scoreSite({ industry: { mines: 1, nearestMineM: 2500, industrial: 0 }, fires: { within5km: 0, within25km: 4 } });
    expect(far.factors.map((f) => f.points)).toEqual([12, 8]);
    expect(far.factors[0].label).toBe('1 mapped mine / quarry within 3 km');
  });

  it('treats missing (unavailable) sources as adding nothing', () => {
    const result = scoreSite({ protectedArea: { name: 'Y', protectionLevel: 'moderate' }, industry: null, fires: null, terrain: null });
    expect(result.score).toBe(15);
  });

  it('only counts slopes of 15° or more', () => {
    expect(scoreSite({ terrain: { slopeDeg: 14.9 } }).score).toBe(0);
    expect(scoreSite({ terrain: { slopeDeg: 15 } }).score).toBe(6);
  });
});

describe('scoreSite: satellite evidence', () => {
  const change = (overrides = {}) => ({
    before: '2025-11-25',
    after: '2026-12-10',
    lossHa: 48.68,
    dominant: 'bare_soil',
    classes: { vegetation_loss: 17.76, bare_soil: 23.68, built_up: 0, burned: 7.24 },
    unreliable: false,
    ...overrides,
  });

  it('scores measured Sentinel-2 loss, a burn scar, fresh loss and radar loss', () => {
    const result = scoreSite({
      sentinel2: { change: change(), recent: { lossHa: 27.3, before: '2026-10-03', after: '2026-12-10', unreliable: false } },
      sentinel1: { change: { lossHa: 6.56, significant: true }, references: [{ date: '2026-12-03' }] },
    });
    expect(result.factors.map((f) => [f.kind, f.points])).toEqual([
      ['satellite', 35],
      ['radar', 20],
      ['satellite', 15],
      ['fire', 10],
    ]);
    expect(result.headline).toBe('Sentinel-2: 48.68 ha of vegetation lost since Nov 2025, mostly bare soil');
    expect(result.factors[2].label).toBe('Fresh loss: 27.3 ha cleared between 2026-10-03 and 2026-12-10');
    expect(result.score).toBe(80);
  });

  it.each([
    [0.1, 0],
    [0.25, 12],
    [1, 25],
    [5, 35],
  ])('%s ha of year-on-year loss adds %s points', (lossHa, points) => {
    const result = scoreSite({ sentinel2: { change: change({ lossHa, classes: {} }), recent: null } });
    expect(result.score).toBe(points);
  });

  it('ignores an unreliable image pair and insignificant radar speckle', () => {
    const result = scoreSite({
      sentinel2: { change: change({ unreliable: true }), recent: { lossHa: 3, unreliable: true } },
      sentinel1: { change: { lossHa: 0.5, significant: false }, references: [] },
    });
    expect(result.score).toBe(0);
  });
});

describe('tileBounds', () => {
  it('builds a 1.28 km square around the point', () => {
    const b = tileBounds(12, 76);
    const heightKm = (b.north - b.south) * 111.32;
    const widthKm = (b.east - b.west) * 111.32 * Math.cos((12 * Math.PI) / 180);
    expect(heightKm).toBeCloseTo(1.28, 2);
    expect(widthKm).toBeCloseTo(1.28, 2);
  });
});
