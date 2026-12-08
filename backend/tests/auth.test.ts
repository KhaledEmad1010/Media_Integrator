import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const credentials = { email: 'jane@example.com', password: 'a-long-password-1' };
let app: ReturnType<typeof createApp>;
let n = 0;
// Unique email per test so tests do not depend on each other's data.
const uniqueEmail = () => `user${++n}@example.com`;

beforeEach(() => {
  app = createApp(); // fresh app = fresh rate-limit counters
});

describe('POST /api/auth/register', () => {
  it('creates the user without signing in, and never returns the hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ ...credentials, email: uniqueEmail() });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), email: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);

    // No session yet: the user logs in on the next page.
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('rejects a duplicate email, case-insensitively', async () => {
    const email = uniqueEmail();
    await request(app).post('/api/auth/register').send({ email, password: credentials.password });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: email.toUpperCase(), password: credentials.password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates input with Zod', async () => {
    const badEmail = await request(app).post('/api/auth/register').send({ email: 'nope', password: credentials.password });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe('VALIDATION_ERROR');

    const shortPw = await request(app).post('/api/auth/register').send({ email: uniqueEmail(), password: 'short' });
    expect(shortPw.status).toBe(400);
    expect(shortPw.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login and GET /api/auth/me', () => {
  it('logs in and then /me returns the user (cookie session)', async () => {
    const email = uniqueEmail();
    await request(app).post('/api/auth/register').send({ email, password: credentials.password });

    const agent = request.agent(app); // keeps cookies between requests, like a browser
    const login = await agent.post('/api/auth/login').send({ email, password: credentials.password });
    expect(login.status).toBe(200);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const email = uniqueEmail();
    await request(app).post('/api/auth/register').send({ email, password: credentials.password });

    const wrongPw = await request(app).post('/api/auth/login').send({ email, password: 'not-the-password' });
    const unknown = await request(app).post('/api/auth/login').send({ email: uniqueEmail(), password: 'whatever-123' });

    expect(wrongPw.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrongPw.body).toEqual(unknown.body);
    expect(wrongPw.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('blocks brute force: the 11th failed login is rate limited', async () => {
    const email = uniqueEmail();
    for (let i = 0; i < 10; i++) {
      const r = await request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });
      expect(r.status).toBe(401);
    }
    const blocked = await request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('session protection', () => {
  it('rejects /me with no cookie', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a tampered token and an expired token', async () => {
    const tampered = await request(app).get('/api/auth/me').set('Cookie', 'session=not.a.jwt');
    expect(tampered.status).toBe(401);

    const secret = process.env.JWT_SECRET as string;
    const expired = jwt.sign({}, secret, { subject: 'user_1', expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Cookie', `session=${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a validly signed token for a user that does not exist', async () => {
    const token = jwt.sign({}, process.env.JWT_SECRET as string, { subject: 'ghost', expiresIn: 60 });
    const res = await request(app).get('/api/auth/me').set('Cookie', `session=${token}`);
    expect(res.status).toBe(401);
  });

  it('logout clears the cookie so /me is 401 again', async () => {
    const agent = request.agent(app);
    const email = uniqueEmail();
    await agent.post('/api/auth/register').send({ email, password: credentials.password });
    expect((await agent.get('/api/auth/me')).status).toBe(401); // registering does not sign in
    await agent.post('/api/auth/login').send({ email, password: credentials.password });
    expect((await agent.get('/api/auth/me')).status).toBe(200);

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});
