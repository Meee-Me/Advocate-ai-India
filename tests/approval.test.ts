import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as raw from '@/lib/auth/routes';
import { open } from '@/lib/http';
import * as clientsRoute from '@/app/api/clients/route';
import * as health from '@/app/api/health/route';
import { getDb } from '@/lib/db';
import { advocates } from '@/lib/db/schema';
import { call, setup } from './harness';

// Wrapped exactly as the real route files do, so thrown errors become responses.
const routes = { register: open(raw.register), whoAmI: open(raw.whoAmI) };
const base = { password: 'correct-horse-9', confirmPassword: 'correct-horse-9', acknowledged: true, barCouncil: 'Bar Council of Kerala', enrolmentNumber: 'K/1234/2015', enrolmentYear: 2015 };
const signUp = (username: string, extra: Record<string, unknown> = {}) => call(routes.register, 'POST', '/api/auth/register', { body: { fullName: 'New Person', username, ...base, ...extra } });

describe('advocate approval', () => {
  beforeAll(async () => { await setup(); });

  it('asks for the Bar Council details and refuses a made-up shape', async () => {
    for (const bad of [{ barCouncil: '' }, { enrolmentNumber: '' }, { enrolmentNumber: '!!' }, { enrolmentYear: 1800 }, { enrolmentYear: 3000 }, { enrolmentYear: 'abc' }]) {
      expect((await signUp('@bad.details', bad)).status).toBe(400);
    }
  });

  it('keeps a new account locked until the administrator approves it', async () => {
    const r = await signUp('@new.advocate');
    expect(r.status).toBe(200);
    const cookie = (r.res.headers.getSetCookie().find((c) => c.startsWith('advocate-auth=')) ?? '').split(';')[0];
    const who = { id: '', cookie };
    const me = (await call(routes.whoAmI, 'GET', '/api/auth/me', { who })).data;
    expect(me.pending).toBe(true);
    expect(me.advocate).toMatchObject({ barCouncil: 'Bar Council of Kerala', enrolmentNumber: 'K/1234/2015', enrolmentYear: 2015, approvedAt: null });
    const locked = await call(clientsRoute.GET, 'GET', '/api/clients', { who });
    expect([locked.status, locked.data.code]).toEqual([403, 'pending_approval']);

    await (await getDb()).update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, me.advocate.id));
    expect((await call(routes.whoAmI, 'GET', '/api/auth/me', { who })).data.pending).toBe(false);
    expect((await call(clientsRoute.GET, 'GET', '/api/clients', { who })).status).toBe(200);
  });

  it('will not approve two accounts with the same enrolment', async () => {
    const mk = async (u: string) => {
      const r = await signUp(u, { enrolmentNumber: 'D/777/2010' });
      const cookie = (r.res.headers.getSetCookie().find((c) => c.startsWith('advocate-auth=')) ?? '').split(';')[0];
      return (await call(routes.whoAmI, 'GET', '/api/auth/me', { who: { id: '', cookie } })).data.advocate.id as string;
    };
    const [a, b] = [await mk('@first.one'), await mk('@second.one')]; // both can wait at once
    const db = await getDb();
    await db.update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, a));
    await expect(db.update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, b))).rejects.toThrow();
  });

  it('reports on /api/health that approval is on', async () => {
    expect((await call(health.GET as never, 'GET', '/api/health')).data.approval).toBe(true);
  });
});
