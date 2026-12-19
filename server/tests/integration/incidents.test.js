import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { Incident } from '../../src/models/Incident.js';
import { useTestDb } from '../db.js';
import { api, createArea, createUser, fileIncident, tinyPng, validIncident } from '../helpers.js';

useTestDb();

const uploadedFiles = () => (fs.existsSync(env.uploadDir) ? fs.readdirSync(env.uploadDir) : []);

describe('POST /api/incidents', () => {
  let citizen;
  beforeEach(async () => {
    citizen = await createUser('citizen');
  });

  it('files a report with a photo, scored against the protected area it falls in', async () => {
    await createArea({ name: 'Bandipur', lat: 11.66, lng: 76.63, radiusKm: 10, protectionLevel: 'strict' });

    const res = await fileIncident(citizen.auth, validIncident(), tinyPng);

    expect(res.status).toBe(201);
    const incident = res.body.data;
    expect(incident).toMatchObject({
      status: 'reported',
      category: 'illegal_logging',
      location: { type: 'Point', coordinates: [76.63, 11.66] },
      watchArea: { name: 'Bandipur', protectionLevel: 'strict' },
      priorityScore: 75, // logging 30 + strict 40 + 0.5 ha 5
      severity: 'critical',
    });
    expect(incident.priorityFactors).toHaveLength(3);
    expect(incident.timeline).toEqual([expect.objectContaining({ type: 'created', status: 'reported' })]);
    expect(incident.photoUrl).toMatch(/^\/uploads\/[\w-]+\.png$/);
    expect(fs.existsSync(path.join(env.uploadDir, path.basename(incident.photoUrl)))).toBe(true);

    const served = await api().get(incident.photoUrl);
    expect(served.status).toBe(200);
  });

  it('scores lower outside every watch area', async () => {
    const res = await fileIncident(citizen.auth, validIncident({ lat: 20, lng: 78 }));
    expect(res.body.data.watchArea?.name).toBeUndefined();
    expect(res.body.data.priorityScore).toBe(35);
    expect(res.body.data.severity).toBe('medium');
  });

  it('boosts reports corroborated by a recent report within 1 km', async () => {
    const first = await fileIncident(citizen.auth, validIncident({ lat: 20, lng: 78 }));
    const second = await fileIncident(citizen.auth, validIncident({ lat: 20.005, lng: 78 })); // ~550 m away
    const farAway = await fileIncident(citizen.auth, validIncident({ lat: 20.05, lng: 78 })); // ~5.5 km away
    expect(second.body.data.priorityScore - first.body.data.priorityScore).toBe(5);
    expect(farAway.body.data.priorityScore).toBe(first.body.data.priorityScore + 0);
  });

  it('validates fields, and deletes the uploaded photo when validation fails', async () => {
    const before = uploadedFiles().length;
    const res = await fileIncident(
      citizen.auth,
      validIncident({ title: 'Hi', category: 'aliens', lat: 123, lng: '', description: 'short' }),
      tinyPng,
    );

    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['title', 'category', 'lat', 'lng', 'description']));
    expect(uploadedFiles().length).toBe(before);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('refuses files that are not images', async () => {
    const res = await fileIncident(citizen.auth, validIncident(), {
      name: 'notes.txt',
      type: 'text/plain',
      buffer: Buffer.from('hello'),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/JPEG, PNG or WebP/);
  });

  it('requires sign-in', async () => {
    const res = await fileIncident({}, validIncident());
    expect(res.status).toBe(401);
  });
});

describe('reading incidents', () => {
  let alice;
  let bob;
  let ranger;
  let aliceIncident;

  beforeEach(async () => {
    [alice, bob, ranger] = await Promise.all([createUser(), createUser(), createUser('ranger')]);
    aliceIncident = (await fileIncident(alice.auth, validIncident({ title: 'Mining pit near the river', category: 'mining' }))).body.data;
    await fileIncident(bob.auth, validIncident({ title: 'Small fire by the trail', category: 'fire' }));
  });

  it('shows citizens only their own reports', async () => {
    const res = await api().get('/api/incidents').set(alice.auth);
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((i) => i.title)).toEqual(['Mining pit near the river']);
  });

  it('shows rangers every report, highest priority first', async () => {
    const res = await api().get('/api/incidents').set(ranger.auth);
    expect(res.body.data).toMatchObject({ total: 2, page: 1, totalPages: 1 });
    const scores = res.body.data.items.map((i) => i.priorityScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(res.body.data.items[0].reporter.name).toEqual(expect.any(String));
  });

  it('filters by category, search text and status, and paginates', async () => {
    const byCategory = await api().get('/api/incidents?category=fire').set(ranger.auth);
    expect(byCategory.body.data.items.map((i) => i.category)).toEqual(['fire']);

    const bySearch = await api().get('/api/incidents?q=RIVER').set(ranger.auth);
    expect(bySearch.body.data.total).toBe(1);

    const regexChars = await api().get('/api/incidents?q=(.*').set(ranger.auth);
    expect(regexChars.status).toBe(200);
    expect(regexChars.body.data.total).toBe(0);

    const byStatus = await api().get('/api/incidents?status=resolved,rejected').set(ranger.auth);
    expect(byStatus.body.data.total).toBe(0);

    const page2 = await api().get('/api/incidents?limit=1&page=2').set(ranger.auth);
    expect(page2.body.data).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(page2.body.data.items).toHaveLength(1);
  });

  it('rejects unknown filter values', async () => {
    const res = await api().get('/api/incidents?severity=extreme&limit=500').set(ranger.auth);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['severity.0', 'limit']));
  });

  it("returns 404 (not 403) for someone else's report", async () => {
    const res = await api().get(`/api/incidents/${aliceIncident._id}`).set(bob.auth);
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed id', async () => {
    const res = await api().get('/api/incidents/not-an-id').set(alice.auth);
    expect(res.status).toBe(400);
  });
});

describe('incident workflow', () => {
  let citizen;
  let ranger;
  let otherRanger;
  let id;

  const move = (who, body) => api().patch(`/api/incidents/${id}/status`).set(who.auth).send(body);

  beforeEach(async () => {
    [citizen, ranger, otherRanger] = await Promise.all([createUser(), createUser('ranger'), createUser('ranger')]);
    id = (await fileIncident(citizen.auth)).body.data._id;
  });

  it('walks reported → under_review → dispatched → resolved, recording each step', async () => {
    const review = await move(ranger, { status: 'under_review' });
    expect(review.status).toBe(200);
    expect(review.body.data.firstResponseAt).toEqual(expect.any(String));

    const dispatch = await move(ranger, { status: 'dispatched', note: 'Team of two' });
    expect(dispatch.body.data.assignedTo.name).toBe(ranger.user.name);
    expect(dispatch.body.data.timeline.at(-1).note).toBe(`Assigned to ${ranger.user.name}. Team of two`);

    const resolve = await move(ranger, { status: 'resolved', note: 'Logs seized, case booked' });
    expect(resolve.body.data).toMatchObject({ status: 'resolved' });
    expect(resolve.body.data.resolvedAt).toEqual(expect.any(String));
    expect(resolve.body.data.timeline.map((t) => t.status)).toEqual([
      'reported',
      'under_review',
      'dispatched',
      'resolved',
    ]);
  });

  it('can dispatch to another ranger, but not to a citizen', async () => {
    await move(ranger, { status: 'under_review' });

    const toCitizen = await move(ranger, { status: 'dispatched', assigneeId: citizen.user._id.toString() });
    expect(toCitizen.status).toBe(400);

    const toRanger = await move(ranger, { status: 'dispatched', assigneeId: otherRanger.user._id.toString() });
    expect(toRanger.status).toBe(200);
    expect(toRanger.body.data.assignedTo.name).toBe(otherRanger.user.name);

    const mine = await api().get('/api/incidents?assigned=me').set(otherRanger.auth);
    expect(mine.body.data.total).toBe(1);
  });

  it('blocks skipping steps with 409 and lists the allowed moves', async () => {
    const res = await move(ranger, { status: 'resolved', note: 'done' });
    expect(res.status).toBe(409);
    expect(res.body.error.details.allowed).toEqual(['under_review', 'rejected']);
  });

  it('requires a note to reject, and allows reopening', async () => {
    expect((await move(ranger, { status: 'rejected' })).status).toBe(400);
    expect((await move(ranger, { status: 'rejected', note: 'Duplicate report' })).status).toBe(200);

    const reopened = await move(ranger, { status: 'under_review', note: 'New evidence' });
    expect(reopened.body.data.status).toBe('under_review');
    expect(reopened.body.data.resolvedAt).toBeNull();
  });

  it('only lets rangers change status', async () => {
    const res = await move(citizen, { status: 'under_review' });
    expect(res.status).toBe(403);
  });

  it('lets the reporter and rangers add notes', async () => {
    await api().post(`/api/incidents/${id}/notes`).set(citizen.auth).send({ note: 'It is still happening' }).expect(201);
    const res = await api().post(`/api/incidents/${id}/notes`).set(ranger.auth).send({ note: 'Team informed' });
    expect(res.body.data.timeline.slice(-2).map((t) => [t.type, t.byRole])).toEqual([
      ['note', 'citizen'],
      ['note', 'ranger'],
    ]);
    const empty = await api().post(`/api/incidents/${id}/notes`).set(ranger.auth).send({ note: '   ' });
    expect(empty.status).toBe(400);
  });

  it('lets the reporter withdraw only until a ranger picks it up', async () => {
    const second = (await fileIncident(citizen.auth)).body.data._id;
    await api().delete(`/api/incidents/${second}`).set(citizen.auth).expect(204);

    await move(ranger, { status: 'under_review' });
    const res = await api().delete(`/api/incidents/${id}`).set(citizen.auth);
    expect(res.status).toBe(409);

    await api().delete(`/api/incidents/${id}`).set(ranger.auth).expect(204);
    expect(await Incident.countDocuments()).toBe(0);
  });
});
