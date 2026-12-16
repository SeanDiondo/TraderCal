import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

// Aggregate results only. This report must never log database URLs or raw events.
try {
  const sql = neon(process.env.DATABASE_URL!);
  const [usage, audit, feed, indexes] = await sql.transaction([
    sql`SELECT pg_database_size(current_database()) AS database_bytes,
      current_setting('max_connections')::int AS connection_limit,
      count(*) AS clients, count(*) FILTER (WHERE state='active') AS active
      FROM pg_stat_activity WHERE backend_type='client backend'`,
    sql`SELECT pg_total_relation_size('cryo_audit') AS audit_bytes,
      count(*) AS audit_rows, count(*) FILTER (WHERE at < now()-interval '90 days') AS review_over_90_days,
      min(at) AS oldest FROM cryo_audit`,
    sql`SELECT max(received) AS last_signal_event,
      (SELECT max(last_success_at) FROM economic_calendar_sync) AS last_calendar_sync
      FROM cryo_events`,
    sql`SELECT count(*) AS expected_indexes_installed FROM pg_indexes
      WHERE schemaname='public' AND indexname IN
      ('cryo_audit_at_idx','economic_scheduled_idx','journal_owner_id_idx','cryo_feed_idx')`,
  ], { readOnly: true });
  console.log({ ...usage[0], ...audit[0], ...feed[0], ...indexes[0] });
} catch {
  console.error('Database health check failed. Check connectivity and database configuration.');
  process.exitCode = 1;
}
