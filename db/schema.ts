import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const emailOtps = pgTable('email_otps', {
  id: serial().primaryKey(),
  email: text().notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer().notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
