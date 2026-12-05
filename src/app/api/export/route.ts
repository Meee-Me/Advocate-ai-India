import { eq } from 'drizzle-orm';
import { api } from '@/lib/http';
import { audit } from '@/lib/audit';
import { caseNotes, cases, clients, documents, drafts, feeEntries, hearings, invoices } from '@/lib/db/schema';

/** A backup the advocate keeps: every record of the practice as one JSON file. Uploaded files are not inside it; their names and text are. */
export const GET = api(async ({ req, db, advocateId, actorId }) => {
  await audit(db, { actorId, advocateId, action: 'data_export', req });
  const [c, k, n, h, d, f, i, doc] = await Promise.all([
    db.select().from(clients).where(eq(clients.advocateId, advocateId)),
    db.select().from(cases).where(eq(cases.advocateId, advocateId)),
    db.select().from(caseNotes).where(eq(caseNotes.advocateId, advocateId)),
    db.select().from(hearings).where(eq(hearings.advocateId, advocateId)),
    db.select().from(drafts).where(eq(drafts.advocateId, advocateId)),
    db.select().from(feeEntries).where(eq(feeEntries.advocateId, advocateId)),
    db.select().from(invoices).where(eq(invoices.advocateId, advocateId)),
    db.select().from(documents).where(eq(documents.advocateId, advocateId)),
  ]);
  const body = { exportedAt: new Date().toISOString(), clients: c, cases: k, caseNotes: n, hearings: h, drafts: d, feeEntries: f, invoices: i, documents: doc.map(({ storagePath: _p, ...rest }) => rest) };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="advocate-ai-backup-${body.exportedAt.slice(0, 10)}.json"`, 'Cache-Control': 'no-store' },
  });
}, { senior: true });
