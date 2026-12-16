import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDayStart, fetchProviderCalendar, isManilaSyncTime, manilaDate, normalizeCalendarPayload, warningWindow } from '../src/server/economicCalendar/provider.ts';

const envelope = (data: unknown) => ({ data, updatedAt: '2026-12-13T00:00:00Z', source: 'xoomar', docs: '', license: '', attribution: '', meta: {} });

test('normalizes valid provider records and removes duplicate identities', () => {
  const event = { source: 'bls', eventName: 'CPI', importance: 'high', scheduledAt: '2026-12-15T13:30:00Z', periodLabel: 'November 2026', previous: '2.7%', actual: null, forecast: null, unit: '% y/y' };
  const records = normalizeCalendarPayload(envelope([event, event]));
  assert.equal(records.length, 1);
  assert.equal(records[0].scheduledAt, '2026-12-15T13:30:00.000Z');
  assert.equal(records[0].forecast, null);
  assert.equal(records[0].previous, '2.7%');
});

test('rejects malformed envelopes and scheduled times without an explicit timezone', () => {
  assert.throws(() => normalizeCalendarPayload({ data: {} }), /Invalid XOOMAR calendar data/);
  assert.deepEqual(normalizeCalendarPayload(envelope([{ source: 'fed', eventName: 'FOMC', importance: 'high', scheduledAt: '2026-12-15 13:30' }])), []);
});

test('keeps only high importance records and skips invalid rows without inventing data', () => {
  const rows = normalizeCalendarPayload(envelope([
    { source: 'bls', eventName: 'CPI', importance: 'high', scheduledAt: '2026-12-15T13:30:00Z' },
    { source: 'bea', eventName: 'PCE', importance: 'med', scheduledAt: '2026-12-15T13:30:00Z' },
    null,
  ]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'CPI');
  assert.equal(rows[0].forecast, null);
});

test('sends ETag and handles a not modified response without replacing saved events', async () => {
  let sentEtag: string | null = null;
  const result = await fetchProviderCalendar('calendar-v1', async (_input, init) => {
    sentEtag = new Headers(init?.headers).get('If-None-Match');
    return new Response(null, { status: 304, headers: { etag: 'calendar-v1' } });
  });
  assert.equal(sentEtag, 'calendar-v1');
  assert.equal(result.notModified, true);
  assert.deepEqual(result.events, []);
});

test('handles failed provider requests and invalid JSON without returning fake events', async () => {
  await assert.rejects(fetchProviderCalendar(null, async () => { throw new Error('offline'); }));
  await assert.rejects(fetchProviderCalendar(null, async () => new Response('{broken', { status: 200 })));
  await assert.rejects(fetchProviderCalendar(null, async () => new Response('', { status: 429, headers: { 'retry-after': '60' } })), /rate limited/);
});

test('converts scheduling checks and date keys in Philippine time', () => {
  const scheduleTime = new Date('2026-12-12T23:00:00.000Z');
  assert.equal(manilaDate(scheduleTime), '2026-12-13');
  assert.equal(isManilaSyncTime(scheduleTime), true);
  assert.equal(isManilaSyncTime(new Date('2026-12-12T22:59:00.000Z')), false);
});

test('activates event warnings and calculates countdowns on both sides of release', () => {
  const eventTime = new Date('2026-12-15T13:30:00Z');
  assert.equal(warningWindow(eventTime, new Date(eventTime.getTime() - 30 * 60_000)).active, true);
  assert.equal(warningWindow(eventTime, new Date(eventTime.getTime() + 30 * 60_000)).active, true);
  assert.equal(warningWindow(eventTime, new Date(eventTime.getTime() - 31 * 60_000)).active, false);
  assert.equal(warningWindow(eventTime, new Date(eventTime.getTime() + 31 * 60_000)).active, false);
  assert.equal(warningWindow(eventTime, new Date(eventTime.getTime() - 10_000)).countdownMs, 10_000);
});

test('calendar stays current until the next 7 AM Manila refresh', () => {
  assert.equal(calendarDayStart(new Date('2026-12-15T22:59:59Z')).toISOString(), '2026-12-14T23:00:00.000Z');
  assert.equal(calendarDayStart(new Date('2026-12-15T23:00:00Z')).toISOString(), '2026-12-15T23:00:00.000Z');
});

test('empty and unrecognizable provider snapshots cannot erase saved events', async () => {
  for (const rows of [[], [{}]]) {
    await assert.rejects(fetchProviderCalendar(null, async () => Response.json(envelope(rows))), /no valid/);
  }
});

test('missed daily runs recover on read, throttle failures and preserve the previous snapshot', async t => {
  process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
  const { readFileSync } = await import('node:fs');
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(readFileSync('src/db/migrations/0003_economic_calendar.sql', 'utf8'));
  const local = drizzle(pg);
  const { db } = await import('../src/db/index.ts');
  for (const method of ['select', 'insert', 'update', 'delete'] as const) {
    t.mock.method(db, method, local[method].bind(local));
  }
  t.mock.method(db, 'batch', async (queries: { toSQL(): { sql: string; params: unknown[] } }[]) =>
    pg.transaction(async tx => {
      for (const query of queries) {
        const { sql, params } = query.toSQL();
        await tx.query(sql, params);
      }
    }));
  const { GET } = await import('./news.ts');
  const provider = t.mock.method(globalThis, 'fetch', async () => Response.json(envelope([{
    eventName: 'CPI', source: 'bls', importance: 'high', scheduledAt: '2099-01-02T03:00:00Z',
  }]), { headers: { etag: 'v1' } }));
  const read = async () => (await GET()).json();
  assert.equal((await read()).sync.stale, false);
  assert.equal((await read()).data[0].name, 'CPI');
  assert.equal(provider.mock.callCount(), 1);
  await pg.exec("UPDATE economic_calendar_sync SET last_success_at=now()-interval '3 days'");
  provider.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  const failed = await read();
  assert.equal(failed.sync.stale, true);
  assert.ok(failed.sync.retryAt);
  assert.equal((await read()).data[0].name, 'CPI');
  assert.equal(provider.mock.callCount(), 2);
  await pg.exec("UPDATE economic_calendar_sync SET lease_until=now()-interval '1 second'");
  provider.mock.mockImplementation(async () => new Response(null, { status: 304 }));
  const recovered = await read();
  assert.equal(recovered.sync.stale, false);
  assert.equal(recovered.data[0].name, 'CPI');
  assert.equal(provider.mock.callCount(), 3);
});
