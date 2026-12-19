import { describe, expect, it } from 'vitest';
import { Incident } from '../../src/models/Incident.js';
import { median } from '../../src/services/stats.service.js';
import { useTestDb } from '../db.js';
import { api, createArea, createUser, fileIncident, validIncident } from '../helpers.js';

useTestDb();

const HOUR = 3_600_000;

describe('median', () => {
  it('handles empty, odd and even lists', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('GET /api/stats/overview', () => {
  it('is for rangers only', async () => {
    const { auth } = await createUser();
    expect((await api().get('/api/stats/overview').set(auth)).status).toBe(403);
  });

  it('summarises open work, response time, confirmation rate and areas', async () => {
    const [citizen, ranger] = await Promise.all([createUser(), createUser('ranger')]);
    await createArea({ name: 'Bandipur', lat: 11.66, lng: 76.63 });
    const move = (id, status, note) =>
      api().patch(`/api/incidents/${id}/status`).set(ranger.auth).send({ status, note }).expect(200);

    const ids = [];
    for (const overrides of [{}, { category: 'fire' }, { lat: 20, lng: 78 }, { lat: 21, lng: 79 }]) {
      ids.push((await fileIncident(citizen.auth, validIncident(overrides))).body.data._id);
    }
    // ids[0] stays reported; ids[1] dispatched; ids[2] resolved; ids[3] rejected.
    await move(ids[1], 'under_review');
    await move(ids[1], 'dispatched');
    await move(ids[2], 'under_review');
    await move(ids[2], 'dispatched');
    await move(ids[2], 'resolved', 'Confirmed on site');
    await move(ids[3], 'rejected', 'False alarm');

    // Make response times deterministic: 2 h, 4 h and 6 h after filing.
    for (const [i, hours] of [[1, 2], [2, 4], [3, 6]]) {
      const doc = await Incident.findById(ids[i]);
      await Incident.collection.updateOne(
        { _id: doc._id },
        { $set: { firstResponseAt: new Date(doc.createdAt.getTime() + hours * HOUR) } },
      );
    }

    const res = await api().get('/api/stats/overview').set(ranger.auth);
    expect(res.status).toBe(200);
    const { kpis, byStatus, daily, topAreas, mapPoints, byCategory } = res.body.data;

    expect(kpis).toEqual({
      open: 2,
      criticalOpen: 2, // both Bandipur incidents score ≥ 75
      reportedLast7d: 4,
      resolvedLast30d: 1,
      medianResponseHours: 4,
      confirmationRate: 50,
    });
    expect(byStatus).toEqual({ reported: 1, dispatched: 1, resolved: 1, rejected: 1 });
    expect(byCategory).toEqual(
      expect.arrayContaining([{ category: 'illegal_logging', count: 3 }, { category: 'fire', count: 1 }]),
    );
    expect(daily).toHaveLength(14);
    expect(daily.at(-1).count).toBe(4);
    expect(topAreas).toEqual([{ name: 'Bandipur', count: 2, open: 2 }]);
    expect(mapPoints).toHaveLength(2);
    expect(mapPoints[0]).toMatchObject({ lat: 11.66, lng: 76.63 });
  });

  it('returns empty-state values when there is no data', async () => {
    const { auth } = await createUser('ranger');
    const { kpis, mapPoints } = (await api().get('/api/stats/overview').set(auth)).body.data;
    expect(kpis).toMatchObject({ open: 0, medianResponseHours: null, confirmationRate: null });
    expect(mapPoints).toEqual([]);
  });
});
