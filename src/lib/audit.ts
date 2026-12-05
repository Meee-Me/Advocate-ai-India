import { createHash } from 'node:crypto';
import type { Db } from '@/lib/db';
import { auditLog } from '@/lib/db/schema';

export const ipOf = (req?: Request) => (req?.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
/** A failed sign-in records a short hash of the username tried, so repeated guesses at one account show up without storing it. */
export const shortHash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 12);

/** Writes one audit record. A failure here is swallowed on purpose: logging must never stop the work it describes. */
export async function audit(db: Db, e: { actorId?: string | null; advocateId?: string | null; action: string; detail?: string; req?: Request }): Promise<void> {
  try {
    await db.insert(auditLog).values({ actorId: e.actorId ?? null, advocateId: e.advocateId ?? e.actorId ?? null, action: e.action, detail: e.detail ?? null, ip: ipOf(e.req) });
  } catch { /* shortcut: no retry or queue; a lost record is better than a blocked sign-in */ }
}
