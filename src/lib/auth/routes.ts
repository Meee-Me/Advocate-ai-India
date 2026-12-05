import { createHash } from 'node:crypto';
import { audit, shortHash } from '@/lib/audit';
import { assertNotLocked, clearFailures, noteFailure } from './lockout';
import { z } from 'zod';
import { appUrl, approvalRequired, turnstile } from '@/lib/config';
import { getDb } from '@/lib/db';
import { approveNow, ensureAdvocate, getAdvocate, touchLastLogin } from '@/lib/db/repos/advocates';
import { officeOf } from '@/lib/db/repos/office';
import { HttpError, json, readBody } from '@/lib/http';
import { assertSameOrigin, requireSession } from './guard';
import { authFor, clearAuthCookies, rememberCookieLine, toAuthUser, withAuthCookies } from './supabase';
import { loginSchema, registerSchema, resetSchema } from './validation';

const SMALL = 10_000;

/** Supabase Auth needs an email, so a username becomes a made-up address nobody can receive mail at. Hashed: an email's local part may not exceed 64 characters. */
export const usernameToEmail = (username: string) => `u${createHash('sha256').update(username).digest('hex').slice(0, 40)}@users.advocate-ai.invalid`;

/** Only same-site paths: stops "/login?next=https://evil" style redirects. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\') || value.includes('\n')) return '/dashboard';
  return value;
}

/** Turns a Supabase Auth error into one message a person can act on, without saying which accounts exist. */
function failure(error: { name?: string; status?: number; code?: string } | null): HttpError {
  const status = error?.status ?? 0;
  if (error?.name === 'AuthRetryableFetchError' || status >= 500) return new HttpError(503, 'Sign-in is temporarily unavailable. Please try again in a moment.', 'auth_unavailable');
  if (status === 429 || error?.code === 'over_request_rate_limit' || error?.code === 'over_email_send_rate_limit') return new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.', 'rate_limited');
  if (error?.code === 'email_not_confirmed') return new HttpError(403, 'This account is not activated. Please contact the administrator.', 'email_not_confirmed');
  if (error?.code === 'email_provider_disabled' || error?.code === 'signup_disabled') return new HttpError(503, 'Sign-up is switched off right now. Please contact the administrator.', 'signup_disabled');
  if (error?.code === 'user_already_exists') return new HttpError(409, 'That username is already taken. Choose another, or sign in if it is yours.', 'already_registered');
  if (error?.code === 'weak_password') return new HttpError(400, 'That password is too weak. Use a longer one with letters and numbers.', 'weak_password');
  return new HttpError(401, 'Username or password is incorrect.', 'invalid_credentials');
}

const withNext = <T extends z.ZodRawShape>(s: z.ZodObject<T>) => s.extend({ next: z.string().max(500).optional() });

/** POST /api/auth/login */
export async function login(req: Request): Promise<Response> {
  assertSameOrigin(req);
  const b = await readBody(req, withNext(loginSchema), SMALL);
  assertNotLocked(req);
  const auth = authFor(req, { remember: b.remember });
  const { data, error } = await auth.supabase.auth.signInWithPassword({ email: usernameToEmail(b.username), password: b.password });
  const db = await getDb();
  if (error || !data.user) {
    noteFailure(req);
    await audit(db, { action: 'sign_in_failed', detail: shortHash(b.username), req });
    throw failure(error);
  }
  clearFailures(req);
  const user = toAuthUser(data.user);
  await ensureAdvocate(db, user);
  await touchLastLogin(db, user.id);
  await audit(db, { actorId: user.id, action: 'sign_in', req });
  return withAuthCookies(json({ ok: true, next: safeNext(b.next) }), auth, [rememberCookieLine(b.remember)]);
}

/** The human check on sign-up: nothing is created unless Cloudflare says the token is real. Skipped when no keys are set. */
async function requireHuman(req: Request, token: string | undefined) {
  const t = turnstile();
  if (!t) return;
  if (!token) throw new HttpError(400, 'Please complete the human check.', 'bot_check');
  const body = new URLSearchParams({ secret: t.secret, response: token });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (ip) body.set('remoteip', ip);
  let ok = false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    ok = ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    throw new HttpError(503, 'The human check could not be run. Please try again in a moment.', 'bot_check_unavailable'); // fail closed
  }
  if (!ok) throw new HttpError(400, 'The human check did not pass. Please try again.', 'bot_check');
}

/** POST /api/auth/register. Needs "Confirm email" switched off in Supabase: the person is signed in straight away. */
export async function register(req: Request): Promise<Response> {
  assertSameOrigin(req);
  const b = await readBody(req, registerSchema, SMALL);
  await requireHuman(req, b.botToken);
  const auth = authFor(req, { remember: false });
  const { data, error } = await auth.supabase.auth.signUp({
    email: usernameToEmail(b.username),
    password: b.password,
    options: { data: { username: b.username }, emailRedirectTo: `${appUrl()}/api/auth/confirm?next=/dashboard` },
  });
  if (error) throw failure(error);
  // A session exists only if the project has "Confirm email" switched off.
  if (data.session && data.user) {
    const db = await getDb();
    await ensureAdvocate(db, toAuthUser(data.user));
    if (turnstile()) await approveNow(db, data.user.id); // passed the human check above; with no keys set, the administrator approves by hand
    await audit(db, { actorId: data.user.id, action: 'sign_up', req });
    return withAuthCookies(json({ ok: true, signedIn: true, next: '/dashboard' }), auth, [rememberCookieLine(false)]);
  }
  throw new HttpError(503, 'Sign-up is not set up correctly yet. Please contact the administrator.', 'signup_misconfigured');
}

/** POST /api/auth/logout */
export async function logout(req: Request): Promise<Response> {
  assertSameOrigin(req);
  const auth = authFor(req);
  await auth.supabase.auth.signOut().catch(() => undefined);
  return withAuthCookies(json({ ok: true }), null, clearAuthCookies(req));
}

/** GET /api/auth/confirm: the link in a confirmation or password-reset email lands here with a one-use code. */
export async function confirm(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code') ?? '';
  const auth = authFor(req);
  const { data, error } = code ? await auth.supabase.auth.exchangeCodeForSession(code) : { data: null, error: new Error('no code') };
  const to = error || !data?.user ? '/login?error=link' : safeNext(url.searchParams.get('next'));
  if (data?.user) await ensureAdvocate(await getDb(), toAuthUser(data.user));
  return withAuthCookies(new Response(null, { status: 302, headers: { Location: `${appUrl()}${to}` } }), auth);
}

/** POST /api/auth/reset: sets a new password for the person who just followed a reset link (they are signed in by it). */
export async function reset(req: Request): Promise<Response> {
  assertSameOrigin(req);
  const b = await readBody(req, resetSchema, SMALL);
  const auth = authFor(req);
  const who = await requireSession(req, auth);
  const { error } = await auth.supabase.auth.updateUser({ password: b.password });
  if (error) throw failure(error);
  await audit(await getDb(), { actorId: who.user.id, action: 'password_changed', req });
  return withAuthCookies(json({ ok: true }), auth);
}

/** GET /api/auth/me */
export async function whoAmI(req: Request): Promise<Response> {
  const auth = await requireSession(req);
  const db = await getDb();
  await ensureAdvocate(db, auth.user);
  const advocate = await getAdvocate(db, auth.session.aid);
  const mine = await officeOf(db, auth.session.aid);
  const owner = mine ? await getAdvocate(db, mine.ownerId) : null;
  return withAuthCookies(json({ advocate, pending: approvalRequired() && !advocate?.approvedAt, office: mine ? { role: 'junior', ownerName: owner?.displayName ?? '' } : null }), null, auth.setCookies);
}
