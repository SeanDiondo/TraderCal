import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchProviderCalendar, isManilaSyncTime, manilaDate, normalizeCalendarPayload, warningWindow } from '../src/server/economicCalendar/provider.ts';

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
