import { HttpError } from '@/lib/http-errors';

// shortcut: counted per server instance and IP, so a determined attacker spread over many instances gets more tries; Supabase's own
// limits still apply. Move to the database if sign-in guessing is seen in the audit log.
const fails = new Map<string, { n: number; since: number }>();
const WINDOW = 15 * 60_000;
const MAX = 10;
const ipOf = (req: Request) => (req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();

/** Throws 429 once an address has had too many wrong passwords in 15 minutes. */
export function assertNotLocked(req: Request) {
  const f = fails.get(ipOf(req));
  if (f && Date.now() - f.since > WINDOW) fails.delete(ipOf(req));
  if ((fails.get(ipOf(req))?.n ?? 0) >= MAX) throw new HttpError(429, 'Too many wrong passwords. Please wait a few minutes and try again.', 'rate_limited');
}
export function noteFailure(req: Request) {
  const ip = ipOf(req);
  const f = fails.get(ip);
  fails.set(ip, { n: (f?.n ?? 0) + 1, since: f?.since ?? Date.now() });
  if (fails.size > 5000) fails.clear();
}
export const clearFailures = (req: Request) => { fails.delete(ipOf(req)); };
