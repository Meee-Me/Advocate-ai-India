import { beforeAll, describe, expect, it } from 'vitest';
import * as clientsRoute from '@/app/api/clients/route';
import * as casesRoute from '@/app/api/cases/route';
import * as exportRoute from '@/app/api/export/route';
import { call, setup, signIn, type Who } from './harness';

describe('backup export', () => {
  let A: Who; let B: Who;
  beforeAll(async () => {
    await setup(); A = await signIn('Backup'); B = await signIn('Other');
    const c = (await call(clientsRoute.POST, 'POST', '/api/clients', { who: A, body: { name: 'Ravi Kumar' } })).data.client.id;
    await call(casesRoute.POST, 'POST', '/api/cases', { who: A, body: { title: 'Ravi v State', clientId: c } });
    await call(clientsRoute.POST, 'POST', '/api/clients', { who: B, body: { name: 'Not yours' } });
  });
  it('needs sign-in', async () => {
    expect((await call(exportRoute.GET, 'GET', '/api/export')).status).toBe(401);
  });
  it('returns only the signed-in advocate\'s records as a download', async () => {
    const r = await call(exportRoute.GET, 'GET', '/api/export', { who: A, raw: true });
    expect(r.res.headers.get('content-disposition')).toMatch(/attachment; filename="advocate-ai-backup-/);
    const data = JSON.parse(await r.res.text());
    expect(data.clients.map((c: { name: string }) => c.name)).toEqual(['Ravi Kumar']);
    expect(data.cases).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('Not yours');
  });
});
