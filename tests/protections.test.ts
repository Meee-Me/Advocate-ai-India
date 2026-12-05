import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as raw from '@/lib/auth/routes';
import { open } from '@/lib/http';
import * as del from '@/app/api/account/delete/route';
import * as activity from '@/app/api/account/activity/route';
import * as clientsRoute from '@/app/api/clients/route';
import * as exportRoute from '@/app/api/export/route';
import { getDb } from '@/lib/db';
import { advocates, auditLog, clients, feeEntries, invoices } from '@/lib/db/schema';
import { fakeUsers } from './fake-supabase';
import { call, setup } from './harness';

const routes = { register: open(raw.register), login: open(raw.login) };
const pw = 'correct-horse-9';
const cookieOf = (r: { res: Response }) => (r.res.headers.getSetCookie().find((c) => c.startsWith('advocate-auth=')) ?? '').split(';')[0];
const actions = async (id?: string) => (await (await getDb()).select().from(auditLog)).filter((a) => !id || a.actorId === id).map((a) => a.action);

/** Signs up through the real route and approves the account. */
async function member(username: string) {
  const r = await call(routes.register, 'POST', '/api/auth/register', { body: { username, password: pw, confirmPassword: pw, acknowledged: true } });
  const id = [...fakeUsers.values()].find((u) => u.username === username)!.id;
  await (await getDb()).update(advocates).set({ approvedAt: new Date() }).where(eq(advocates.id, id));
  return { id, cookie: cookieOf(r) };
}

describe('real protections', () => {
  beforeAll(async () => { await setup(); });

  it('records sign-up, sign-in, failed sign-in, export and shows them in recent activity', async () => {
    const who = await member('@audit.one');
    await call(routes.login, 'POST', '/api/auth/login', { body: { username: '@audit.one', password: pw } });
    await call(routes.login, 'POST', '/api/auth/login', { body: { username: '@audit.one', password: 'wrong-wrong-1' } });
    await call(exportRoute.GET, 'GET', '/api/export', { who });
    const all = await actions();
    for (const a of ['sign_up', 'sign_in', 'sign_in_failed', 'data_export']) expect(all).toContain(a);
    const shown = (await call(activity.GET, 'GET', '/api/account/activity', { who })).data.activity.map((a: { action: string }) => a.action);
    expect(shown).toContain('data_export');
    expect(shown).not.toContain('sign_in_failed');
  });

  it('locks sign-in from an address after 10 wrong passwords', async () => {
    await member('@lock.me');
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    const bad = () => call(routes.login, 'POST', '/api/auth/login', { body: { username: '@lock.me', password: 'wrong-wrong-1' }, headers });
    for (let i = 0; i < 10; i++) expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(429);
  });

  it('deletes an account only with the right password and the word DELETE, and erases everything', async () => {
    const who = await member('@erase.me');
    const db = await getDb();
    const [c] = await db.insert(clients).values({ advocateId: who.id, name: 'Made Up' } as never).returning();
    await db.insert(feeEntries).values({ advocateId: who.id, clientId: c.id, kind: 'professional_fee', amountPaise: 100, incurredOn: '2026-01-01' } as never);
    await db.insert(invoices).values({ advocateId: who.id, clientId: c.id, seq: 1, number: 'INV-1', issuedOn: '2026-01-01', totalPaise: 100 } as never);
    const headers = { 'x-forwarded-for': '198.51.100.7' };
    const post = (body: unknown) => call(open(del.POST as never), 'POST', '/api/account/delete', { who, body, headers });

    expect((await post({ password: pw, confirm: 'nope' })).status).toBe(400);
    expect((await post({ password: 'wrong-wrong-1', confirm: 'DELETE' })).status).toBe(403);
    expect((await db.select().from(advocates).where(eq(advocates.id, who.id))).length).toBe(1);

    const ok = await post({ password: pw, confirm: 'DELETE' });
    expect(ok.status).toBe(200);
    expect(ok.res.headers.getSetCookie().join(';')).toMatch(/advocate-auth=;|Max-Age=0/i);
    expect((await db.select().from(advocates).where(eq(advocates.id, who.id))).length).toBe(0);
    expect((await db.select().from(clients).where(eq(clients.advocateId, who.id))).length).toBe(0);
    expect((await db.select().from(invoices).where(eq(invoices.advocateId, who.id))).length).toBe(0);
    expect(await actions(who.id)).toContain('account_deleted');
    expect([...fakeUsers.values()].some((u) => u.id === who.id)).toBe(false);
    expect((await call(clientsRoute.GET, 'GET', '/api/clients', { who })).status).toBe(401);
  });
});
