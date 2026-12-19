import request from 'supertest';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { WatchArea } from '../src/models/WatchArea.js';
import { toPoint } from '../src/utils/geo.js';

export const app = createApp();
export const api = () => request(app);

let counter = 0;

export async function createUser(role = 'citizen', overrides = {}) {
  counter += 1;
  const user = await User.create({
    name: `${role} ${counter}`,
    email: `${role}${counter}@test.in`,
    password: 'Password1',
    role,
    ...overrides,
  });
  return { user, token: signToken(user), auth: { Authorization: `Bearer ${signToken(user)}` } };
}

export function createArea(overrides = {}) {
  const { lat = 11.66, lng = 76.63, ...rest } = overrides;
  return WatchArea.create({
    name: `Test Reserve ${(counter += 1)}`,
    type: 'tiger_reserve',
    protectionLevel: 'strict',
    radiusKm: 10,
    center: toPoint(lat, lng),
    ...rest,
  });
}

export const validIncident = (overrides = {}) => ({
  title: 'Trees being cut near the road',
  description: 'Saw two people cutting large trees with a chainsaw near the road.',
  category: 'illegal_logging',
  lat: 11.66,
  lng: 76.63,
  estimatedAreaHa: 0.5,
  ...overrides,
});

/** Files an incident through the API as a multipart form (as the browser does). */
export function fileIncident(auth, fields = validIncident(), photo) {
  const req = api().post('/api/incidents').set(auth);
  for (const [key, value] of Object.entries(fields)) req.field(key, String(value));
  if (photo) req.attach('photo', photo.buffer, { filename: photo.name, contentType: photo.type });
  return req;
}

// Smallest valid PNG (1×1 transparent pixel).
export const tinyPng = {
  name: 'spot.png',
  type: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  ),
};
