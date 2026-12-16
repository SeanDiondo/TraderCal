import { pgTable, serial, integer, varchar, text, timestamp, numeric, jsonb, primaryKey, index, unique } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  password: varchar('password', { length: 255 }).notNull(),
  name: varchar('name', { length: 255 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contacts = pgTable('contacts', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const journal = pgTable('journal', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  date: varchar('date', { length: 255 }).notNull(),
  pair: varchar('pair', { length: 255 }).notNull(),
  pnlUsd: numeric('pnl_usd', { precision: 10, scale: 2 }),
  usdToPhp: numeric('usd_to_php', { precision: 10, scale: 4 }),
  signalId: text('signal_id'),
  trade: jsonb('trade'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, t => [unique().on(t.userId, t.signalId), index("journal_owner_id_idx").on(t.userId, t.id)]);

export const signals = pgTable('cryo_events', {
  signal: text().notNull(), stage: text().notNull(), snapshot: jsonb().notNull(),
  received: timestamp({withTimezone:true}).defaultNow().notNull(),
}, t => [primaryKey({columns:[t.signal,t.stage]}), index("cryo_feed_idx").on(t.received, t.signal)]);

export const decisions = pgTable('cryo_decisions', {
  owner: integer().references(()=>users.id).notNull(), signal: text().notNull(),
  decision: text().notNull(), updated: timestamp({withTimezone:true}).defaultNow().notNull(),
}, t => [primaryKey({columns:[t.owner,t.signal]})]);

export const subscriptions = pgTable('cryo_push', {
  owner: integer().references(()=>users.id).primaryKey(), subscription: jsonb().notNull(),
});

export const limits = pgTable('cryo_limits', {
  actor: text().primaryKey(), bucket: integer().notNull(), hits: integer().notNull(),
});

export const audit = pgTable('cryo_audit', {
  id: serial().primaryKey(), actor: text().notNull(), action: text().notNull(), signal: text(),
  at: timestamp({withTimezone:true}).defaultNow().notNull(),
}, t => [index("cryo_audit_at_idx").on(t.at)]);

export const economicEvents = pgTable('economic_events', {
  id: varchar('id', { length: 64 }).primaryKey(),
  provider: varchar('provider', { length: 64 }).notNull(),
  eventName: text('event_name').notNull(),
  source: varchar('source', { length: 64 }).notNull(),
  importance: varchar('importance', { length: 16 }).notNull(),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
  periodLabel: text('period_label'),
  previous: text('previous'),
  actual: text('actual'),
  forecast: text('forecast'),
  unit: text('unit'),
}, t => [index("economic_scheduled_idx").on(t.scheduledAt)]);

export const economicCalendarSync = pgTable('economic_calendar_sync', {
  id: integer('id').primaryKey().default(1),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  lastError: text('last_error'),
  etag: text('etag'),
  lastAttemptDay: varchar('last_attempt_day', { length: 10 }),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
});
