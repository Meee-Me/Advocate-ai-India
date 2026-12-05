// Mirrors supabase/migrations/*.sql (the SQL is the source of truth; tests run
// these queries against the real migration so any drift is caught).
import { sql } from 'drizzle-orm';
import {
  bigint, boolean, date, index, integer, jsonb, pgTable, real, text, timestamp, uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const created = () => timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow();
const updated = () => timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow();
const advocateRef = () => uuid('advocate_id').notNull().references(() => advocates.id, { onDelete: 'cascade' });

export const advocates = pgTable('advocates', {
  id: id(),
  // The advocate's id is the Supabase Auth user id (auth.users.id), so ownership checks can use auth.uid().
  email: text('email'),
  // Legacy columns from the former Deluxe Main sign-in. Kept so no existing record is touched; no longer written.
  deluxeAccountId: text('deluxe_account_id').unique(),
  deluxeHandle: text('deluxe_handle'),
  displayName: text('display_name').notNull(),
  enrolmentNumber: text('enrolment_number'),
  barCouncil: text('bar_council'),
  enrolmentYear: integer('enrolment_year'),
  // Null until the administrator has checked the enrolment details; until then the app is locked.
  approvedAt: timestamp('approved_at', { withTimezone: true, mode: 'date' }),
  phone: text('phone'),
  city: text('city'),
  state: text('state'),
  bio: text('bio'),
  practiceAreas: text('practice_areas').array().notNull().default(sql`'{}'`),
  courts: text('courts').array().notNull().default(sql`'{}'`),
  languages: text('languages').array().notNull().default(sql`'{english}'`),
  preferredLanguage: text('preferred_language').notNull().default('english'),
  createdAt: created(),
  updatedAt: updated(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true, mode: 'date' }),
});

export const clients = pgTable('clients', {
  id: id(),
  advocateId: advocateRef(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  notes: text('notes'),
  createdAt: created(),
  updatedAt: updated(),
});

export const cases = pgTable('cases', {
  id: id(),
  advocateId: advocateRef(),
  clientId: uuid('client_id').references(() => clients.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  caseNumber: text('case_number'),
  cnrNumber: text('cnr_number'),
  court: text('court'),
  caseType: text('case_type'),
  status: text('status').notNull().default('open'),
  stage: text('stage'),
  ourSide: text('our_side'),
  petitioner: text('petitioner'),
  respondent: text('respondent'),
  opposingCounsel: text('opposing_counsel'),
  judge: text('judge'),
  filingDate: date('filing_date', { mode: 'string' }),
  description: text('description'),
  fileLocation: text('file_location'), // where the physical file is kept
  createdAt: created(),
  updatedAt: updated(),
});

export const caseNotes = pgTable('case_notes', {
  id: id(),
  advocateId: advocateRef(),
  caseId: uuid('case_id').notNull().references(() => cases.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: created(),
});

export const hearings = pgTable('hearings', {
  id: id(),
  advocateId: advocateRef(),
  caseId: uuid('case_id').notNull().references(() => cases.id, { onDelete: 'cascade' }),
  hearingAt: timestamp('hearing_at', { withTimezone: true, mode: 'date' }).notNull(),
  purpose: text('purpose'),
  court: text('court'),
  courtroom: text('courtroom'),
  itemNumber: text('item_number'), // the serial number printed in the day's cause list
  assignedTo: uuid('assigned_to').references(() => advocates.id, { onDelete: 'set null' }), // the junior (or senior) covering it
  bench: text('bench'),
  status: text('status').notNull().default('scheduled'),
  notes: text('notes'),
  remindBeforeMinutes: integer('remind_before_minutes').notNull().default(1440),
  remindedAt: timestamp('reminded_at', { withTimezone: true, mode: 'date' }),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index('hearings_advocate_time_idx').on(t.advocateId, t.hearingAt)]);

export const notifications = pgTable('notifications', {
  id: id(),
  advocateId: advocateRef(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  hearingId: uuid('hearing_id').references(() => hearings.id, { onDelete: 'cascade' }),
  readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
  createdAt: created(),
});

export const documents = pgTable('documents', {
  id: id(),
  advocateId: advocateRef(),
  caseId: uuid('case_id').references(() => cases.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  storagePath: text('storage_path').notNull(),
  status: text('status').notNull().default('pending_upload'),
  pageCount: integer('page_count'),
  extractedText: text('extracted_text'),
  needsOcr: boolean('needs_ocr').notNull().default(false),
  ocrPagesDone: integer('ocr_pages_done').notNull().default(0),
  ocrConfidence: real('ocr_confidence'),
  createdAt: created(),
  updatedAt: updated(),
});

export const analyses = pgTable('analyses', {
  id: id(),
  advocateId: advocateRef(),
  documentId: uuid('document_id').references(() => documents.id, { onDelete: 'cascade' }),
  caseId: uuid('case_id').references(() => cases.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  result: jsonb('result').notNull(),
  model: text('model'),
  createdAt: created(),
});

export const drafts = pgTable('drafts', {
  id: id(),
  advocateId: advocateRef(),
  caseId: uuid('case_id').references(() => cases.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  docType: text('doc_type').notNull().default('custom'),
  language: text('language').notNull().default('english'),
  content: text('content').notNull().default(''),
  createdAt: created(),
  updatedAt: updated(),
});

export const draftVersions = pgTable('draft_versions', {
  id: id(),
  draftId: uuid('draft_id').notNull().references(() => drafts.id, { onDelete: 'cascade' }),
  advocateId: advocateRef(),
  content: text('content').notNull(),
  note: text('note'),
  createdAt: created(),
});

export const conversations = pgTable('conversations', {
  id: id(),
  advocateId: advocateRef(),
  caseId: uuid('case_id').references(() => cases.id, { onDelete: 'set null' }),
  title: text('title').notNull().default('New conversation'),
  createdAt: created(),
  updatedAt: updated(),
});

export type MessageFlag = { kind: string; text: string; note: string };

export const messages = pgTable('messages', {
  id: id(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  advocateId: advocateRef(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  flags: jsonb('flags').$type<MessageFlag[]>().notNull().default(sql`'[]'::jsonb`),
  model: text('model'),
  createdAt: created(),
});

export const aiUsage = pgTable('ai_usage', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  advocateId: advocateRef(),
  kind: text('kind').notNull(),
  model: text('model'),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  createdAt: created(),
});

export const invoices = pgTable('invoices', {
  id: id(),
  advocateId: advocateRef(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'restrict' }),
  seq: integer('seq').notNull(),
  number: text('number').notNull(),
  issuedOn: date('issued_on', { mode: 'string' }).notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  note: text('note'),
  createdAt: created(),
});

export const feeEntries = pgTable('fee_entries', {
  id: id(),
  advocateId: advocateRef(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'restrict' }),
  caseId: uuid('case_id').references(() => cases.id, { onDelete: 'set null' }),
  invoiceId: uuid('invoice_id').references(() => invoices.id, { onDelete: 'restrict' }),
  kind: text('kind').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
  incurredOn: date('incurred_on', { mode: 'string' }).notNull(),
  note: text('note'),
  createdAt: created(),
}, (t) => [index('fee_entries_client_idx').on(t.advocateId, t.clientId, t.incurredOn)]);

export const officeMembers = pgTable('office_members', {
  id: id(),
  advocateId: advocateRef(), // the senior who owns the office
  memberId: uuid('member_id').notNull().unique().references(() => advocates.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('junior'),
  createdAt: created(),
});

export const officeInvites = pgTable('office_invites', {
  id: id(),
  advocateId: advocateRef(),
  codeHash: text('code_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
  usedBy: uuid('used_by').references(() => advocates.id, { onDelete: 'set null' }),
  createdAt: created(),
});

export const auditLog = pgTable('audit_log', {
  id: id(),
  at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  actorId: uuid('actor_id'),
  advocateId: uuid('advocate_id'),
  action: text('action').notNull(),
  detail: text('detail'),
  ip: text('ip'),
});
