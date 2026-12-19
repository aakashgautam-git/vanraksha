import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Scan } from '../../src/models/Scan.js';
import { Watch } from '../../src/models/Watch.js';
import { runAutopilotTick } from '../../src/services/autopilot.service.js';
import { _firesCache } from '../../src/services/sources/fires.js';
import { _osmCache } from '../../src/services/sources/osm.js';
import { _placeCache } from '../../src/services/sources/place.js';
import { _terrainCache } from '../../src/services/sources/terrain.js';
import { useTestDb } from '../db.js';
import { api, createArea, createUser, fileIncident, validIncident } from '../helpers.js';

useTestDb();

/** Fake versions of the public APIs, keyed by host. Tests never touch the network. */
function stubPublicApis({ overpass = 'ok' } = {}) {
  const fetchMock = vi.fn(async (url) => {
    const href = String(url);
    const json = (body) => new Response(JSON.stringify(body), { status: 200 });
    if (href.includes('open-meteo')) return json({ elevation: [700, 820, 700, 700, 700] }); // ~21.8° slope
    if (href.includes('nominatim')) return json({ address: { county: 'Chamarajanagar', state: 'Karnataka' } });
    if (href.includes('overpass')) {
      if (overpass === 'busy') return new Response('<html>busy</html>', { status: 200 });
      return json({ elements: [{ type: 'node', lat: 11.665, lon: 76.63, tags: { landuse: 'quarry', name: 'Hill quarry' } }] });
    }
    throw new Error(`Unexpected URL in test: ${href}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const clearSourceCaches = () => [_terrainCache, _placeCache, _osmCache, _firesCache].forEach((c) => c.clear());

describe('watchlist & scans', () => {
  let ranger;
  let citizen;

  beforeEach(async () => {
    clearSourceCaches();
    [ranger, citizen] = await Promise.all([createUser('ranger'), createUser()]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('adds an area and scans it with internal + public data', async () => {
    stubPublicApis();
    await createArea({ name: 'Bandipur', lat: 11.66, lng: 76.63, radiusKm: 10, protectionLevel: 'strict' });
    await fileIncident(citizen.auth, validIncident({ lat: 11.661, lng: 76.631 }));

    const res = await api()
      .post('/api/watches')
      .set(citizen.auth)
      .send({ lat: 11.66, lng: 76.63, name: 'Moolehole block' });

    expect(res.status).toBe(201);
    const { watch, scan } = res.body.data;
    expect(watch).toMatchObject({ name: 'Moolehole block', autopilot: true, scanCount: 1 });
    expect(watch.latest).toMatchObject({ place: 'Chamarajanagar, Karnataka', severity: 'high', riskScore: 64 });

    expect(scan.factors.map((f) => f.kind)).toEqual(['protected', 'mining', 'reports', 'terrain']);
    expect(scan.riskScore).toBe(30 + 20 + 8 + 6);
    expect(scan.context.incidents).toMatchObject({ total: 1, open: 1, confirmed: 0 });
    expect(scan.sources.terrain).toEqual({ status: 'ok', data: { elevationM: 700, slopeDeg: 21.8 } });
    expect(scan.sources.fires.status).toBe('disabled'); // no FIRMS key in tests
    expect(scan.tile.north).toBeGreaterThan(scan.tile.south);
  });

  it('still scans when a public API is down, marking it unavailable', async () => {
    stubPublicApis({ overpass: 'busy' });
    const res = await api().post('/api/watches').set(ranger.auth).send({ lat: 20, lng: 78 });
    expect(res.status).toBe(201);
    expect(res.body.data.scan.sources.industry).toMatchObject({ status: 'unavailable' });
    expect(res.body.data.scan.factors.map((f) => f.kind)).toEqual(['terrain']);
  });

  it('refuses a duplicate spot within 200 m', async () => {
    stubPublicApis();
    await api().post('/api/watches').set(ranger.auth).send({ lat: 20, lng: 78 }).expect(201);
    const res = await api().post('/api/watches').set(ranger.auth).send({ lat: 20.001, lng: 78 });
    expect(res.status).toBe(409);
    expect(res.body.error.details.watchId).toEqual(expect.any(String));
  });

  it('validates input', async () => {
    const res = await api().post('/api/watches').set(ranger.auth).send({ lat: 200, lng: 'x', autopilot: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['lat', 'lng', 'autopilot']));
  });

  it('lists by risk, shows history, rescans, and enforces who may edit', async () => {
    stubPublicApis();
    await createArea({ name: 'Core', lat: 11.66, lng: 76.63 });
    const low = (await api().post('/api/watches').set(citizen.auth).send({ lat: 25, lng: 80 })).body.data.watch;
    const high = (await api().post('/api/watches').set(citizen.auth).send({ lat: 11.66, lng: 76.63 })).body.data.watch;

    const list = await api().get('/api/watches').set(ranger.auth);
    expect(list.body.data.map((w) => w._id)).toEqual([high._id, low._id]);

    await api().post(`/api/watches/${high._id}/scan`).set(ranger.auth).expect(200);
    const detail = await api().get(`/api/watches/${high._id}`).set(citizen.auth);
    expect(detail.body.data.scans.map((s) => s.trigger)).toEqual(['manual', 'create']);
    expect(detail.body.data.watch.scanCount).toBe(2);

    const other = await createUser();
    expect((await api().patch(`/api/watches/${high._id}`).set(other.auth).send({ autopilot: false })).status).toBe(403);
    const toggled = await api().patch(`/api/watches/${high._id}`).set(citizen.auth).send({ autopilot: false });
    expect(toggled.body.data.autopilot).toBe(false);

    await api().delete(`/api/watches/${high._id}`).set(ranger.auth).expect(204);
    expect(await Scan.countDocuments({ watch: high._id })).toBe(0);
  });

  it('autopilot rescans only stale areas with autopilot on', async () => {
    stubPublicApis();
    const mk = async (lat, autopilot, hoursAgo) => {
      const { watch } = (await api().post('/api/watches').set(ranger.auth).send({ lat, lng: 78, autopilot })).body.data;
      await Watch.updateOne({ _id: watch._id }, { lastScannedAt: new Date(Date.now() - hoursAgo * 3600e3) });
      return watch._id;
    };
    const stale = await mk(20, true, 30);
    await mk(21, true, 2); // fresh
    await mk(22, false, 30); // autopilot off

    expect(await runAutopilotTick()).toBe(1);
    const scans = await Scan.find({ trigger: 'autopilot' }).lean();
    expect(scans.map((s) => String(s.watch))).toEqual([String(stale)]);
  });

  it('public highlight exposes only the top area and totals', async () => {
    stubPublicApis();
    const empty = await api().get('/api/public/highlight');
    expect(empty.body.data).toEqual({ area: null, totals: { watches: 0, scans: 0, openIncidents: 0, medianScanMs: null } });

    await api().post('/api/watches').set(ranger.auth).send({ lat: 20, lng: 78, name: 'Test tile' });
    const res = await api().get('/api/public/highlight');
    expect(res.status).toBe(200);
    expect(res.body.data.area).toMatchObject({ name: 'Test tile', lat: 20, lng: 78, place: 'Chamarajanagar, Karnataka' });
    expect(res.body.data.area.createdBy).toBeUndefined();
  });

  it('reports fires as disabled without a FIRMS key, and requires sign-in', async () => {
    expect((await api().get('/api/fires')).status).toBe(401);
    const res = await api().get('/api/fires').set(citizen.auth);
    expect(res.body.data).toMatchObject({ enabled: false, status: 'disabled', hotspots: [] });
  });
});
