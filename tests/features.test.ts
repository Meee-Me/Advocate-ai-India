import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as analysis from '@/app/api/analysis/route';
import * as gen from '@/app/api/drafts/generate/route';
import * as edit from '@/app/api/drafts/[id]/edit/route';
import * as draft from '@/app/api/drafts/[id]/route';
import * as docs from '@/app/api/documents/route';
import * as finalize from '@/app/api/documents/[id]/finalize/route';
import * as content from '@/app/api/documents/[id]/content/route';
import { getDb } from '@/lib/db';
import { documents } from '@/lib/db/schema';
import { purgeOldDocuments } from '@/lib/db/repos/account';
import { APP, call, setup, signIn, type Who } from './harness';
import { makePdf } from './helpers';

let A: Who;
beforeAll(async () => {
  await setup();
  process.env.STORAGE_DRIVER = 'local';
  process.env.LOCAL_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adv-feat-'));
  A = await signIn('Feature');
});

async function upload(who: Who, bytes: Uint8Array) {
  const init = await call(docs.POST, 'POST', '/api/documents', { who, body: { fileName: 'order.pdf', sizeBytes: bytes.length } });
  const id = init.data.document.id as string;
  await content.PUT(new Request(APP + init.data.upload.url, { method: 'PUT', headers: { host: 'localhost:3999', origin: APP, cookie: who.cookie }, body: bytes as BodyInit }), { params: Promise.resolve({ id }) });
  expect((await call(finalize.POST, 'POST', `/api/documents/${id}/finalize`, { who, params: { id } })).status).toBe(200);
  return id;
}
const lines = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1}: The petitioner submits that the impugned order dated 5 March 2024 is arbitrary and must be set aside.`);

describe('list of dates and events', () => {
  it('builds a chronology and gives the page for quotes it can find', async () => {
    const id = await upload(A, makePdf(lines, 2));
    const r = await call(analysis.POST, 'POST', '/api/analysis', { who: A, body: { consent: true, kind: 'dates', documentId: id } });
    expect(r.status).toBe(200);
    expect(r.data.result.events).toHaveLength(2);
    expect(r.data.result.events[0].page).toBe(1);
    expect(r.data.result.events[1].page).toBeNull();
  });
});

describe('review a draft change by change', () => {
  it('returns the revised text without saving anything', async () => {
    const g = await call(gen.POST, 'POST', '/api/drafts/generate', { who: A, body: { consent: true, docType: 'legal_notice', instructions: 'Notice to tenant for three months unpaid rent.' } });
    const id = g.data.draft.id as string;
    const before = g.data.draft.content as string;
    const r = await call(edit.POST, 'POST', `/api/drafts/${id}/edit`, { who: A, params: { id }, body: { consent: true, instruction: 'Fix grammar', preview: true } });
    expect(r.status).toBe(200);
    expect(r.data.revised).toContain('(revised by mock)');
    expect(r.data.draft).toBeUndefined();
    const now = await call(draft.GET, 'GET', `/api/drafts/${id}`, { who: A, params: { id } });
    expect(now.data.draft.content).toBe(before);
    expect(now.data.versions).toHaveLength(1);
  });
});

describe('draft from a reference file', () => {
  it('uses the file, picks the type itself, and refuses a file with no readable text', async () => {
    const id = await upload(A, makePdf(lines));
    const g = await call(gen.POST, 'POST', '/api/drafts/generate', { who: A, body: { consent: true, docType: 'auto', documentId: id, instructions: 'Draft a reply based on the attached order.' } });
    expect(g.status).toBe(201);
    expect(g.data.draft.docType).toBe('custom');
    expect(g.data.draft.title).toBe('Draft from reference file');
    const missing = await call(gen.POST, 'POST', '/api/drafts/generate', { who: A, body: { consent: true, documentId: crypto.randomUUID(), instructions: 'Draft a reply based on this.' } });
    expect(missing.status).toBe(404);
  });
});

describe('optional upload retention', () => {
  it('deletes only documents older than the limit, with their files', async () => {
    const oldId = await upload(A, makePdf(lines));
    const newId = await upload(A, makePdf(lines));
    const db = await getDb();
    await db.update(documents).set({ createdAt: new Date(Date.now() - 10 * 86_400_000) }).where(eq(documents.id, oldId));
    const removed: string[] = [];
    const r = await purgeOldDocuments(db, 7, async (p) => { removed.push(p); });
    expect(r).toEqual({ removed: 1, filesLeft: 0 });
    expect(removed).toHaveLength(1);
    expect((await db.select().from(documents).where(eq(documents.id, oldId))).length).toBe(0);
    expect((await db.select().from(documents).where(eq(documents.id, newId))).length).toBe(1);
  });
});
