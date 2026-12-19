import { describe, expect, it } from 'vitest';
import { useTestDb } from '../db.js';
import { api } from '../helpers.js';

useTestDb();

describe('app-level behaviour', () => {
  it('reports health with the database state', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', database: 'connected' });
  });

  it('answers unknown API routes with a JSON 404', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects malformed JSON with 400 instead of crashing', async () => {
    const res = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Request body is not valid JSON');
  });

  // Regression: helmet's default CSP blocked OpenStreetMap tiles, leaving maps blank in production.
  it('sends security headers whose CSP allows map tiles and photo previews', async () => {
    const res = await api().get('/api/health');
    const csp = res.headers['content-security-policy'];
    expect(csp).toMatch(/img-src[^;]*https:\/\/\*\.tile\.openstreetmap\.org/);
    expect(csp).toMatch(/img-src[^;]*blob:/);
    expect(csp).toMatch(/img-src[^;]*https:\/\/server\.arcgisonline\.com/);
    expect(csp).toMatch(/img-src[^;]*https:\/\/planetarycomputer\.microsoft\.com/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
