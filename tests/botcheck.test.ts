import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as raw from '@/lib/auth/routes';
import { open } from '@/lib/http';
import * as health from '@/app/api/health/route';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { advocates } from '@/lib/db/schema';
import { fakeUsers } from './fake-supabase';
import { call, setup } from './harness';

const register = open(raw.register);
const base = { password: 'correct-horse-9', confirmPassword: 'correct-horse-9', acknowledged: true };
const go = (username: string, botToken?: string) => call(register, 'POST', '/api/auth/register', { body: { username, ...base, ...(botToken ? { botToken } : {}) } });
const cloudflare = (reply: () => Response | Promise<Response>) => vi.stubGlobal('fetch', vi.fn(async () => reply()));

describe('human check on sign-up (Cloudflare Turnstile)', () => {
  beforeAll(async () => { await setup(); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY; });

  it('is skipped when no keys are set', async () => {
    expect((await go('@no.check')).status).toBe(200);
    expect((await call(health.GET as never, 'GET', '/api/health')).data.botCheckSiteKey).toBeNull();
  });

  describe('with keys set', () => {
    const on = () => { process.env.TURNSTILE_SITE_KEY = 'site-key-public'; process.env.TURNSTILE_SECRET_KEY = 'secret-key-never-shown'; };
    it('shows only the public site key on /api/health', async () => {
      on();
      const h = (await call(health.GET as never, 'GET', '/api/health')).data;
      expect(h.botCheckSiteKey).toBe('site-key-public');
      expect(JSON.stringify(h)).not.toContain('secret-key-never-shown');
    });
    it('creates nothing without a token, or when Cloudflare says no', async () => {
      on();
      const before = fakeUsers.size;
      expect(await go('@bot.one')).toMatchObject({ status: 400, data: { code: 'bot_check' } });
      cloudflare(() => Response.json({ success: false }));
      expect(await go('@bot.two', 'bad-token')).toMatchObject({ status: 400, data: { code: 'bot_check' } });
      expect(fakeUsers.size).toBe(before);
    });
    it('lets a real person through, sending the secret only to Cloudflare', async () => {
      on();
      cloudflare(() => Response.json({ success: true }));
      expect((await go('@human.one', 'good-token')).status).toBe(200);
      const [url, init] = (fetch as unknown as { mock: { calls: [string, { body: URLSearchParams }][] } }).mock.calls[0];
      expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
      expect(init.body.get('response')).toBe('good-token');
    });
    it('approves a person who passed the check, but leaves an account made with no check waiting', async () => {
      const waiting = async (u: string) => {
        const id = [...fakeUsers.values()].find((x) => x.username === u)!.id;
        return (await (await getDb()).select({ at: advocates.approvedAt }).from(advocates).where(eq(advocates.id, id)))[0].at === null;
      };
      on();
      cloudflare(() => Response.json({ success: true }));
      await go('@auto.in', 'good-token');
      expect(await waiting('@auto.in')).toBe(false);
      vi.unstubAllGlobals(); delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY;
      await go('@no.keys');
      expect(await waiting('@no.keys')).toBe(true);
    });
    it('refuses sign-up if Cloudflare cannot be reached, rather than letting bots in', async () => {
      on();
      cloudflare(() => { throw new Error('network down'); });
      expect(await go('@human.two', 'good-token')).toMatchObject({ status: 503, data: { code: 'bot_check_unavailable' } });
    });
  });
});
