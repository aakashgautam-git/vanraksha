import { describe, expect, it } from 'vitest';
import { parseFirmsCsv } from '../../src/services/sources/fires.js';
import { parseOverpass } from '../../src/services/sources/osm.js';
import { parsePlace } from '../../src/services/sources/place.js';
import { parseTerrain } from '../../src/services/sources/terrain.js';
import { haversineM, TtlCache } from '../../src/utils/http.js';

describe('parseTerrain (Open-Meteo)', () => {
  it('derives slope from the steepest neighbour 300 m away', () => {
    // 300 m rise over 300 m run = 45°
    expect(parseTerrain({ elevation: [500, 800, 510, 490, 505] })).toEqual({ elevationM: 500, slopeDeg: 45 });
    expect(parseTerrain({ elevation: [100, 100, 100, 100, 100] }).slopeDeg).toBe(0);
  });

  it('rejects malformed responses', () => {
    expect(() => parseTerrain({ elevation: [1, 2] })).toThrow();
    expect(() => parseTerrain({ error: true, reason: 'bad' })).toThrow();
  });
});

describe('parsePlace (Nominatim)', () => {
  it('prefers district + state', () => {
    const body = { display_name: 'x', address: { county: 'Ballari', state: 'Karnataka', country: 'India' } };
    expect(parsePlace(body)).toEqual({ label: 'Ballari, Karnataka', district: 'Ballari', state: 'Karnataka', country: 'India' });
  });

  it('copes with open ocean (no address)', () => {
    expect(parsePlace({ error: 'Unable to geocode' }).label).toBeNull();
  });
});

describe('parseOverpass (OpenStreetMap)', () => {
  it('classifies, measures and sorts mapped features', () => {
    const body = {
      elements: [
        { type: 'way', center: { lat: 15.11, lon: 76.52 }, tags: { landuse: 'industrial', name: 'Steel plant' } },
        { type: 'node', lat: 15.101, lon: 76.52, tags: { landuse: 'quarry' } },
        { type: 'node', lat: 15.2, lon: 76.6, tags: { amenity: 'cafe' } }, // ignored
        { type: 'way', tags: { industrial: 'mine' } }, // no coordinates: ignored
      ],
    };
    const result = parseOverpass(body, 15.1, 76.52);
    expect(result).toMatchObject({ mines: 1, industrial: 1, nearestMineM: 111 });
    expect(result.nearestIndustrialM).toBeGreaterThan(1000);
    expect(result.features[0]).toEqual({ type: 'mine', name: 'Unnamed mine / quarry', distanceM: 111 });
  });
});

describe('parseFirmsCsv (NASA FIRMS)', () => {
  it('parses hotspots', () => {
    const csv = [
      'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight',
      '22.85,82.76,330.1,0.4,0.4,2026-12-18,812,N,VIIRS,n,2.0NRT,290.2,5.6,D',
    ].join('\n');
    expect(parseFirmsCsv(csv)).toEqual([
      { lat: 22.85, lng: 82.76, frpMW: 5.6, confidence: 'n', daynight: 'D', acquiredAt: '2026-12-18T08:12:00Z' },
    ]);
  });

  it('throws on the plain-text error FIRMS returns for a bad key', () => {
    expect(() => parseFirmsCsv('Invalid MAP_KEY.')).toThrow('Invalid MAP_KEY');
  });
});

describe('http utils', () => {
  it('haversine distance is right for one degree of latitude', () => {
    expect(haversineM(0, 0, 1, 0) / 1000).toBeCloseTo(111.2, 0);
  });

  it('TtlCache expires entries and evicts the oldest when full', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
    cache.map.get('c').expires = Date.now() - 1;
    expect(cache.get('c')).toBeUndefined();
  });
});
