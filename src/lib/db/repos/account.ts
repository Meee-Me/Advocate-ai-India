import { desc, eq } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { advocates, auditLog, documents, feeEntries, invoices } from '@/lib/db/schema';
import { lt } from 'drizzle-orm';

/**
 * Erases one advocate: their row and everything that hangs off it, then their uploaded files. Fees and invoices go first
 * because they point at clients with RESTRICT, which would otherwise stop the delete. Returns how many files could not be removed.
 */
export async function eraseAdvocate(db: Db, id: string, removeFile: (path: string) => Promise<void>): Promise<number> {
  const files = await db.select({ p: documents.storagePath }).from(documents).where(eq(documents.advocateId, id));
  await db.transaction(async (tx) => {
    await tx.delete(feeEntries).where(eq(feeEntries.advocateId, id));
    await tx.delete(invoices).where(eq(invoices.advocateId, id));
    await tx.delete(advocates).where(eq(advocates.id, id));
  });
  let left = 0;
  for (const f of files) await removeFile(f.p).catch(() => { left++; });
  return left;
}

const SHOWN = ['sign_in', 'sign_up', 'password_changed', 'data_export'];
/** The person's own recent sign-ins and exports, so an unfamiliar one stands out. */
export async function recentActivity(db: Db, id: string, limit = 15) {
  return db.select({ at: auditLog.at, action: auditLog.action, ip: auditLog.ip }).from(auditLog)
    .where(eq(auditLog.actorId, id)).orderBy(desc(auditLog.at)).limit(limit * 3).then((rows) => rows.filter((r) => SHOWN.includes(r.action)).slice(0, limit));
}

/** Deletes uploaded documents (rows and files) older than the given number of days. Returns how many were removed and how many files could not be. */
export async function purgeOldDocuments(db: Db, days: number, removeFile: (path: string) => Promise<void>, now = new Date()) {
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  const old = await db.select({ id: documents.id, p: documents.storagePath }).from(documents).where(lt(documents.createdAt, cutoff));
  let filesLeft = 0;
  for (const d of old) {
    await removeFile(d.p).catch(() => { filesLeft++; });
    await db.delete(documents).where(eq(documents.id, d.id));
  }
  return { removed: old.length, filesLeft };
}
