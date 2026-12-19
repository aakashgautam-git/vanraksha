import { describe, expect, it } from 'vitest';
import { formatLatLng, parseCoordinates, tileAreaHa, tileImagery } from './imagery.js';

describe('parseCoordinates', () => {
  it('accepts "lat, lng", "lat lng" and negative values', () => {
    expect(parseCoordinates('12.50, 75.80')).toEqual({ lat: 12.5, lng: 75.8 });
    expect(parseCoordinates('  12.5 75.8 ')).toEqual({ lat: 12.5, lng: 75.8 });
    expect(parseCoordinates('-33.9,151.2')).toEqual({ lat: -33.9, lng: 151.2 });
  });

  it('rejects out-of-range or malformed input', () => {
    expect(parseCoordinates('200, 75')).toBeNull();
    expect(parseCoordinates('12, 181')).toBeNull();
    expect(parseCoordinates('12.5')).toBeNull();
    expect(parseCoordinates('abc, def')).toBeNull();
    expect(parseCoordinates('')).toBeNull();
  });
});

describe('tileImagery', () => {
  it('builds an Esri export URL whose bbox is centred on the point', () => {
    const { url } = tileImagery(12, 76, { width: 800 });
    const params = new URL(url).searchParams;
    expect(params.get('size')).toBe('800,600');
    const [w, s, e, n] = params.get('bbox').split(',').map(Number);
    expect((w + e) / 2).toBeCloseTo(76, 5);
    expect((s + n) / 2).toBeCloseTo(12, 5);
  });

  it('places a centred box that is square in pixels on the 4:3 image', () => {
    const { box } = tileImagery(12, 76, { width: 800 });
    expect(box.left + box.width / 2).toBeCloseTo(50);
    expect(box.top + box.height / 2).toBeCloseTo(50);
    expect((box.width / 100) * 800).toBeCloseTo((box.height / 100) * 600);
  });
});

describe('helpers', () => {
  it('reports the tile area and formats coordinates', () => {
    expect(tileAreaHa()).toBe(164);
    expect(formatLatLng(12.5, 75.8)).toBe('12.5000, 75.8000');
  });
});
