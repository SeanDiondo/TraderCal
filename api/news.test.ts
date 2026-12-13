import assert from 'node:assert/strict';
import test from 'node:test';
import { GET, normalizeCalendarPayload } from './news.ts';

test('normalizes valid events, sorts chronologically, and removes duplicates', () => {
  const events = normalizeCalendarPayload([
    { event_name: 'Later event', date: '2026-12-14', time: '10:00', importance: 'high' },
    { event_name: 'Earlier event', date: '2026-12-13', time: '09:00', country_code: 'US', forecast: '1.5' },
    { event_name: 'Earlier event', date: '2026-12-13', time: '09:00', country_code: 'US', forecast: '1.5' },
  ]);
  assert.equal(events.length, 2);
  assert.equal(events[0].name, 'Earlier event');
  assert.equal(events[0].estimate, 1.5);
  assert.equal(events[1].name, 'Later event');
});

test('returns an empty list for a valid empty response', () => {
  assert.deepEqual(normalizeCalendarPayload([]), []);
});

test('skips malformed event rows and values without fabricating required fields', () => {
  const events = normalizeCalendarPayload([
    null,
    { event_name: 'Missing date' },
    { date: 'not-a-date', name: 'Bad date' },
    { name: 'Valid', date: '2026-12-13', actual: 'not numeric' },
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0].actual, null);
  assert.equal(events[0].country, '');
});

test('rejects unexpected response envelopes', () => {
  assert.throws(() => normalizeCalendarPayload({ data: [] }), /Invalid calendar response/);
});

test('reports missing credentials without making a provider request', async () => {
  const originalKey = process.env.RAPIDAPI_KEY;
  delete process.env.RAPIDAPI_KEY;
  try {
    const response = await GET();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).success, false);
  } finally {
    if (originalKey === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = originalKey;
  }
});

test('converts provider rate limits and network failures into handled API errors', async () => {
  const originalKey = process.env.RAPIDAPI_KEY;
  const originalFetch = globalThis.fetch;
  process.env.RAPIDAPI_KEY = 'test-key';
  try {
    globalThis.fetch = async () => new Response('', { status: 429, headers: { 'Retry-After': '30' } });
    const limited = await GET();
    assert.equal(limited.status, 503);
    assert.equal(limited.headers.get('Retry-After'), '30');

    globalThis.fetch = async () => new Response(JSON.stringify({ message: 'You are not subscribed to this API.' }), { status: 403 });
    const denied = await GET();
    assert.equal(denied.status, 503);
    assert.match((await denied.json()).message, /Subscribe the configured account/);

    globalThis.fetch = async () => { throw new Error('network detail'); };
    const failed = await GET();
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).message, /temporarily unreachable/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = originalKey;
  }
});
