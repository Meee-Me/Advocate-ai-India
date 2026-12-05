import { z } from 'zod';
import { audit } from '@/lib/audit';
import { assertNotLocked, clearFailures, noteFailure } from '@/lib/auth/lockout';
import { usernameToEmail } from '@/lib/auth/routes';
import { adminDeleteUser, authFor, clearAuthCookies, withAuthCookies } from '@/lib/auth/supabase';
import { eraseAdvocate } from '@/lib/db/repos/account';
import { getAdvocate } from '@/lib/db/repos/advocates';
import { api, HttpError, json, readBody } from '@/lib/http';
import { getStorage } from '@/lib/storage';

const body = z.object({ password: z.string().min(1).max(1024), confirm: z.literal('DELETE', { error: 'Type DELETE to confirm.' }) });

/**
 * Erases the signed-in person's own account and everything in it. It cannot be undone, so it asks for the password again
 * and for the word DELETE. A junior erases only their own account, never the senior's practice.
 */
export const POST = api(async ({ req, db, actorId }) => {
  const b = await readBody(req, body, 2048);
  const me = await getAdvocate(db, actorId);
  if (!me?.email) throw new HttpError(400, 'This account has no username to check the password against.', 'no_username');
  assertNotLocked(req);
  const { error } = await authFor(req, { remember: false }).supabase.auth.signInWithPassword({ email: usernameToEmail(me.email), password: b.password });
  if (error) { noteFailure(req); throw new HttpError(403, 'That password is not right.', 'wrong_password'); }
  clearFailures(req);
  await audit(db, { actorId, action: 'account_deleted', req });
  const filesLeft = await eraseAdvocate(db, actorId, (p) => getStorage().remove(p));
  await adminDeleteUser(actorId);
  return withAuthCookies(json({ ok: true, filesLeft }), null, clearAuthCookies(req));
});
