type CalendarEvent = {
  id: string;
  country: string;
  name: string;
  actual: number | null;
  estimate: number | null;
  previous: number | null;
  date: string;
  time: string;
  impact: string;
  currency: string;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
let cachedEvents: CalendarEvent[] | undefined;
let cacheExpiresAt = 0;
let inFlight: Promise<CalendarEvent[]> | undefined;

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numeric(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeCalendarPayload(payload: unknown): CalendarEvent[] {
  if (!Array.isArray(payload)) throw new Error('Invalid calendar response');

  const unique = new Map<string, CalendarEvent>();
  for (const item of payload) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const name = text(row.event_name) ?? text(row.name);
    const date = text(row.date);
    if (!name || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    const country = text(row.country_code) ?? text(row.country) ?? '';
    const currency = text(row.currency) ?? '';
    const time = text(row.time) ?? '';
    const identity = [date, time, country, name].join('|').toLowerCase();
    if (unique.has(identity)) continue;
    unique.set(identity, {
      id: identity,
      country,
      name,
      actual: numeric(row.actual),
      estimate: numeric(row.forecast),
      previous: numeric(row.previous),
      date,
      time,
      impact: text(row.importance) ?? 'unknown',
      currency,
    });
  }

  return [...unique.values()].sort((a, b) =>
    `${a.date} ${a.time || '00:00'}`.localeCompare(`${b.date} ${b.time || '00:00'}`),
  );
}

async function fetchCalendar(): Promise<CalendarEvent[]> {
  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) throw Object.assign(new Error('Economic calendar is not configured'), { status: 503 });

  const today = new Date();
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);
  const dateFrom = today.toISOString().slice(0, 10);
  const dateTo = nextWeek.toISOString().slice(0, 10);
  const host = 'multilingual-economic-calendar-api-by-truedata.p.rapidapi.com';
  const url = new URL(`https://${host}/economic-events/filter`);
  url.search = new URLSearchParams({ date_from: dateFrom, date_to: dateTo, lang: 'en' }).toString();

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'x-rapidapi-host': host, 'x-rapidapi-key': apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw Object.assign(new Error('Economic calendar provider is temporarily unreachable'), { status: 502 });
  }
  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after');
    const retryAfterSeconds = retryAfter && /^\d+$/.test(retryAfter) ? Math.min(Number(retryAfter), 3600) : undefined;
    const status = response.status === 429 ? 503 : response.status === 401 || response.status === 403 ? 503 : 502;
    const message = response.status === 429
      ? 'Economic calendar request limit reached'
      : response.status === 401
        ? 'RapidAPI rejected the configured credentials'
        : response.status === 403
          ? 'RapidAPI denied access. Subscribe the configured account to the TrueData economic calendar API'
          : 'Economic calendar provider request failed';
    throw Object.assign(
      new Error(message),
      { status, retryAfterSeconds },
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw Object.assign(new Error('Economic calendar provider returned invalid JSON'), { status: 502 });
  }
  return normalizeCalendarPayload(payload);
}

export async function GET() {
  if (cachedEvents && Date.now() < cacheExpiresAt) {
    return Response.json({ success: true, data: cachedEvents }, { headers: { 'Cache-Control': 'private, max-age=60' } });
  }

  try {
    inFlight ??= fetchCalendar();
    const events = await inFlight;
    cachedEvents = events;
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return Response.json({ success: true, data: events }, { headers: { 'Cache-Control': 'private, max-age=60' } });
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status: unknown }).status) || 502
      : 502;
    const message = error instanceof Error ? error.message : 'Economic calendar is temporarily unavailable';
    const retryAfterSeconds = typeof error === 'object' && error !== null && 'retryAfterSeconds' in error
      ? Number((error as { retryAfterSeconds: unknown }).retryAfterSeconds)
      : undefined;
    return Response.json({ success: false, message }, {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ...(retryAfterSeconds ? { 'Retry-After': String(retryAfterSeconds) } : {}),
      },
    });
  } finally {
    inFlight = undefined;
  }
}
