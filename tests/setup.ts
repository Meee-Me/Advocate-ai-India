import { vi } from 'vitest';
import { fakeAuthFor, fakeUsers } from './fake-supabase';

vi.mock('@/lib/auth/supabase', async (orig) => {
  const real = await orig<typeof import('@/lib/auth/supabase')>();
  return { ...real, authFor: (req: Request) => fakeAuthFor(req, real),
    adminDeleteUser: async (id: string) => { for (const [k, u] of fakeUsers) if (u.id === id) fakeUsers.delete(k); } };
});
