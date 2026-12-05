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
const base = { password: 'correct-horse-9', confirmPassword: 'correct-horse-9', acknowledged: true };
const signUp = (username: string) => call(routes.register, 'POST', '/api/auth/register', { body: { username, ...base } });
const cookieOf = (r: { res: Response }) => (r.res.headers.getSetCookie().find((c) => c.startsWith('advocate-auth=')) ?? '').split(';')[0];

describe('advocate approval', () => {
  beforeAll(async () => { await setup(); });

  it('sign-up needs only a username and password, and names the account after the username', async () => {
    const r = await signUp('@new.advocate');
    expect(r.status).toBe(200);
    const me = (await call(routes.whoAmI, 'GET', '/api/auth/me', { who: { id: '', cookie: cookieOf(r) } })).data;
    expect(me.advocate.displayName).toBe('new.advocate');
  });

  it('keeps a new account locked until the administrator approves it', async () => {
    const r = await signUp('@locked.one');
    const who = { id: '', cookie: cookieOf(r) };
    const me = (await call(routes.whoAmI, 'GET', '/api/auth/me', { who })).data;
    expect(me.pending).toBe(true);
    const locked = await call(clientsRoute.GET, 'GET', '/api/clients', { who });
    expect([locked.status, locked.data.code]).toEqual([403, 'pending_approval']);

    await (await getDb()).update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, me.advocate.id));
    expect((await call(routes.whoAmI, 'GET', '/api/auth/me', { who })).data.pending).toBe(false);
    expect((await call(clientsRoute.GET, 'GET', '/api/clients', { who })).status).toBe(200);
  });

  it('will not approve two accounts with the same enrolment', async () => {
    const mk = async (u: string) => {
      const r = await signUp(u);
      return (await call(routes.whoAmI, 'GET', '/api/auth/me', { who: { id: '', cookie: cookieOf(r) } })).data.advocate.id as string;
    };
    const db = await getDb();
    const [a, b] = [await mk('@first.one'), await mk('@second.one')];
    for (const id of [a, b]) await db.update(advocates).set({ barCouncil: 'Bar Council of Kerala', enrolmentNumber: 'D/777/2010' }).where(eq(advocates.id, id));
    await db.update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, a));
    await expect(db.update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, b))).rejects.toThrow();
  });

  it('reports on /api/health that approval is on', async () => {
    expect((await call(health.GET as never, 'GET', '/api/health')).data.approval).toBe(true);
  });
});
