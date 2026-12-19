import { describe, expect, it } from 'vitest';
import { pickRadarScenes, toBackscatter } from '../../src/services/sources/sentinel1.js';
import { buildWindows, toBandStack } from '../../src/services/sources/sentinel2.js';

describe('Sentinel-2 helpers', () => {
  it('builds the latest, -30, -60 and year-ago windows', () => {
    const now = new Date('2026-12-19T00:00:00Z');
    const w = buildWindows(now);
    expect(w.map((x) => x.label)).toEqual(['T0', 'T-30', 'T-60', 'T-365']);
    expect(w[0].end).toEqual(now);
    expect(w[1].end).toEqual(w[0].start);
    expect(w[3].start.toISOString().slice(0, 10)).toBe('2025-11-19');
  });

  it('decodes DN to reflectance and masks cloud, shadow and no-data pixels', () => {
    // 2 × 2 tile, 8 bands: B02 B03 B04 B08 B11 B12 SCL mask
    const px = 4;
    const bands = [
      [1200, 1200, 1200, 1200],
      [1300, 1300, 1300, 1300],
      [1250, 1250, 1250, 0], // red 0 = no data
      [4500, 4500, 4500, 4500],
      [2500, 2500, 2500, 2500],
      [1700, 1700, 1700, 1700],
      [4, 9, 3, 4], // vegetation, cloud, shadow, vegetation
      [255, 255, 255, 255],
    ];
    const s = toBandStack({ shape: [8, 2, 2], data: Float32Array.from(bands.flat()) }, 1000);
    expect(s.b08[0]).toBeCloseTo(0.35);
    expect(s.b02[0]).toBeCloseTo(0.02);
    expect([...s.valid]).toEqual([1, 0, 0, 0]);
    expect(s.cloudFraction).toBe(0.75);
    expect(s.width * s.height).toBe(px);
  });

  it('applies no offset to pre-2022 processing baselines', () => {
    const data = Float32Array.from([...Array(6).fill(500), 4, 255]);
    expect(toBandStack({ shape: [8, 1, 1], data }, 0).b02[0]).toBeCloseTo(0.05);
  });
});

describe('Sentinel-1 helpers', () => {
  const scene = (day, orbit = 165, state = 'descending') => ({
    id: `S1_${day}_${orbit}`,
    datetime: `2026-${day}T00:40:00Z`,
    relativeOrbit: orbit,
    orbitState: state,
  });

  it('compares the newest pass only with older passes of the same orbit', () => {
    const pick = pickRadarScenes([
      scene('12-08'),
      scene('12-05', 92, 'ascending'), // other orbit: different viewing geometry
      scene('12-02'), // only 6 days earlier: too close to show change
      scene('11-14'),
      scene('11-02'),
      scene('10-21'),
      scene('10-09'),
    ]);
    expect(pick.latest.id).toBe('S1_12-08_165');
    expect(pick.references.map((s) => s.id)).toEqual(['S1_11-14_165', 'S1_11-02_165', 'S1_10-21_165']);
  });

  it('returns null without a usable reference pass', () => {
    expect(pickRadarScenes([])).toBeNull();
    expect(pickRadarScenes([scene('12-08'), scene('12-05', 92, 'ascending')])).toBeNull();
  });

  it('marks pixels without both polarisations as invalid', () => {
    const r = toBackscatter({ shape: [3, 1, 3], data: Float32Array.from([0.05, 0, 0.04, 0.2, 0.2, 0, 1, 1, 1]) });
    expect([...r.valid]).toEqual([1, 0, 0]);
    expect(r.vh[0]).toBeCloseTo(0.05);
  });
});
