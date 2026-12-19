import { describe, expect, it } from 'vitest';
import { hashPin, User } from '../../src/models/User.js';
import { ensureDutyOfficer } from '../../src/services/officer.service.js';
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

  it('always creates a citizen: an old-style invite code is ignored', async () => {
    const res = await signup({ inviteCode: 'RANGER-2026' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('citizen');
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

describe('POST /api/auth/officer (PIN sign-in)', () => {
  const officerLogin = (pin) => api().post('/api/auth/officer').send({ pin });
  const createOfficer = (pin, name = 'Meera Nair') => User.create({ name, role: 'ranger', pinHash: hashPin(pin) });

  it('signs an officer in with the PIN alone and never returns the hash', async () => {
    await createOfficer('2468');
    const res = await officerLogin('2468');
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ name: 'Meera Nair', role: 'ranger' });
    expect(res.body.data.user.pinHash).toBeUndefined();

    const me = await api().get('/api/auth/me').set({ Authorization: `Bearer ${res.body.data.token}` });
    expect(me.body.data.role).toBe('ranger');
  });

  it('tells two officers apart by their PIN', async () => {
    await createOfficer('2468', 'Meera Nair');
    await createOfficer('1357', 'Arjun Rao');
    expect((await officerLogin('1357')).body.data.user.name).toBe('Arjun Rao');
  });

  it('stores a keyed hash, not the PIN', async () => {
    await createOfficer('2468');
    const stored = await User.findOne({ role: 'ranger' }).select('+pinHash');
    expect(stored.pinHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.pinHash).not.toContain('2468');
  });

  it('refuses a wrong PIN with 401', async () => {
    await createOfficer('2468');
    const res = await officerLogin('2469');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Incorrect officer PIN');
  });

  it.each([
    ['too short', '12'],
    ['containing spaces', '12 34'],
    ['an operator object', { $ne: '' }],
  ])('rejects a PIN %s with 400', async (_label, pin) => {
    const res = await officerLogin(pin);
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('pin');
  });

  it('opens a Duty Officer account for OFFICER_PIN, once', async () => {
    await ensureDutyOfficer();
    await ensureDutyOfficer();
    expect(await User.countDocuments({ systemKey: 'duty-officer' })).toBe(1);

    const res = await officerLogin('975310'); // OFFICER_PIN in vitest.config.js
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: 'Duty Officer', role: 'ranger' });
  });

  it('moves the Duty Officer to a new PIN when OFFICER_PIN changes', async () => {
    await ensureDutyOfficer('111111');
    await ensureDutyOfficer('222222');
    expect(await User.countDocuments({ role: 'ranger' })).toBe(1);
    expect((await officerLogin('111111')).status).toBe(401);
    expect((await officerLogin('222222')).status).toBe(200);
  });

  it('reuses an officer that already has the OFFICER_PIN', async () => {
    await createOfficer('975310');
    const officer = await ensureDutyOfficer();
    expect(officer.name).toBe('Meera Nair');
    expect(await User.countDocuments()).toBe(1);
  });

  it('does not let an officer account use the citizen email sign-in', async () => {
    const { user } = await createUser('ranger');
    const res = await api().post('/api/auth/login').send({ email: user.email, password: 'Password1' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Incorrect email or password');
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
