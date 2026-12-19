import { describe, expect, it } from 'vitest';
import { User } from '../../src/models/User.js';
import { useTestDb } from '../db.js';
import { api, createUser } from '../helpers.js';

useTestDb();

const signup = (overrides = {}) =>
  api()
    .post('/api/auth/register')
    .send({ name: 'Asha Patil', email: 'Asha@Example.com ', password: 'forest123', ...overrides });

describe('POST /api/auth/register', () => {
  it('creates a citizen, hashes the password and returns a token', async () => {
    const res = await signup();

    expect(res.status).toBe(201);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ name: 'Asha Patil', email: 'asha@example.com', role: 'citizen' });
    expect(res.body.data.user.password).toBeUndefined();

    const stored = await User.findOne({ email: 'asha@example.com' }).select('+password');
    expect(stored.password).not.toBe('forest123');
    expect(await stored.comparePassword('forest123')).toBe(true);
  });

  it('grants the ranger role with the correct invite code', async () => {
    const res = await signup({ inviteCode: 'TEST-RANGER' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('ranger');
  });

  it('refuses a wrong invite code', async () => {
    const res = await signup({ inviteCode: 'GUESS' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: 'inviteCode', message: 'This invite code is not valid' }]);
    expect(await User.countDocuments()).toBe(0);
  });

  it('ignores a "role" field sent by the client', async () => {
    const res = await signup({ role: 'ranger' });
    expect(res.body.data.user.role).toBe('citizen');
  });

  it('returns field-level errors for invalid input', async () => {
    const res = await signup({ name: 'A', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('rejects a duplicate email with 409', async () => {
    await signup();
    const res = await signup({ email: 'asha@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/email is already in use/);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with the right password (email is case-insensitive)', async () => {
    await signup();
    const res = await api().post('/api/auth/login').send({ email: 'ASHA@example.com', password: 'forest123' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('asha@example.com');
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await signup();
    const wrong = await api().post('/api/auth/login').send({ email: 'asha@example.com', password: 'nope12345' });
    const unknown = await api().post('/api/auth/login').send({ email: 'who@example.com', password: 'nope12345' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('rejects NoSQL operator injection in the email field', async () => {
    const res = await api().post('/api/auth/login').send({ email: { $gt: '' }, password: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the signed-in user', async () => {
    const { user, auth } = await createUser('ranger');
    const res = await api().get('/api/auth/me').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ email: user.email, role: 'ranger' });
  });

  it.each([
    ['no header', {}],
    ['a malformed token', { Authorization: 'Bearer not.a.jwt' }],
    ['the wrong scheme', { Authorization: 'Basic abc' }],
  ])('returns 401 with %s', async (_label, headers) => {
    const res = await api().get('/api/auth/me').set(headers);
    expect(res.status).toBe(401);
  });

  it('returns 401 once the account has been deleted', async () => {
    const { user, auth } = await createUser();
    await user.deleteOne();
    const res = await api().get('/api/auth/me').set(auth);
    expect(res.status).toBe(401);
  });
});
