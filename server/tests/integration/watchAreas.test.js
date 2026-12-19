import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../db.js';
import { api, createArea, createUser } from '../helpers.js';

useTestDb();

const newArea = (overrides = {}) => ({
  name: 'Nagarhole National Park',
  type: 'national_park',
  protectionLevel: 'strict',
  state: 'Karnataka',
  lat: 12.04,
  lng: 76.13,
  radiusKm: 18,
  ...overrides,
});

describe('watch areas', () => {
  let ranger;
  let citizen;
  beforeEach(async () => {
    [ranger, citizen] = await Promise.all([createUser('ranger'), createUser()]);
  });

  it('lets rangers create, update and delete areas', async () => {
    const created = await api().post('/api/watch-areas').set(ranger.auth).send(newArea());
    expect(created.status).toBe(201);
    expect(created.body.data.center.coordinates).toEqual([76.13, 12.04]);

    const id = created.body.data._id;
    const updated = await api().patch(`/api/watch-areas/${id}`).set(ranger.auth).send({ radiusKm: 25, lat: 12.1, lng: 76.2 });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ radiusKm: 25, center: { coordinates: [76.2, 12.1] } });

    await api().delete(`/api/watch-areas/${id}`).set(ranger.auth).expect(204);
    await api().delete(`/api/watch-areas/${id}`).set(ranger.auth).expect(404);
  });

  it('lets citizens read areas but not change them', async () => {
    await createArea();
    expect((await api().get('/api/watch-areas').set(citizen.auth)).body.data).toHaveLength(1);
    expect((await api().post('/api/watch-areas').set(citizen.auth).send(newArea())).status).toBe(403);
  });

  it('validates input', async () => {
    const res = await api()
      .post('/api/watch-areas')
      .set(ranger.auth)
      .send(newArea({ radiusKm: 500, protectionLevel: 'none', lat: 'abc' }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['radiusKm', 'protectionLevel', 'lat']));

    const area = await createArea();
    const halfMove = await api().patch(`/api/watch-areas/${area._id}`).set(ranger.auth).send({ lat: 10 });
    expect(halfMove.status).toBe(400);
    const empty = await api().patch(`/api/watch-areas/${area._id}`).set(ranger.auth).send({});
    expect(empty.status).toBe(400);
  });

  it('rejects a duplicate name with 409', async () => {
    await api().post('/api/watch-areas').set(ranger.auth).send(newArea()).expect(201);
    const res = await api().post('/api/watch-areas').set(ranger.auth).send(newArea());
    expect(res.status).toBe(409);
  });

  describe('GET /check', () => {
    it('finds the area containing a point, or null outside all areas', async () => {
      await createArea({ name: 'Inner', lat: 11.66, lng: 76.63, radiusKm: 10 });

      const inside = await api().get('/api/watch-areas/check?lat=11.7&lng=76.6').set(citizen.auth);
      expect(inside.body.data).toMatchObject({ name: 'Inner', protectionLevel: 'strict' });
      expect(inside.body.data.distanceKm).toBeCloseTo(5.5, 0);

      const outside = await api().get('/api/watch-areas/check?lat=11.9&lng=76.63').set(citizen.auth); // ~27 km north
      expect(outside.body.data).toBeNull();
    });

    it('prefers strict protection when areas overlap', async () => {
      await createArea({ name: 'Buffer', protectionLevel: 'moderate', lat: 11.66, lng: 76.63, radiusKm: 30 });
      await createArea({ name: 'Core', protectionLevel: 'strict', lat: 11.75, lng: 76.63, radiusKm: 15 });

      const res = await api().get('/api/watch-areas/check?lat=11.68&lng=76.63').set(citizen.auth);
      expect(res.body.data.name).toBe('Core');
    });

    it('validates coordinates', async () => {
      const res = await api().get('/api/watch-areas/check?lat=95&lng=').set(citizen.auth);
      expect(res.status).toBe(400);
    });
  });
});
