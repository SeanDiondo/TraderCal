import { createHash } from 'node:crypto';

export interface EconomicEvent {
  id: string;
  provider: string;
  name: string;
  source: string;
  importance: 'high';
  scheduledAt: string;
  periodLabel: string | null;
  previous: string | null;
  actual: string | null;
  forecast: string | null;
  unit: string | null;
}

function warningMinutes(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 1440 ? parsed : fallback;
}

export const calendarConfig = {
  provider: 'xoomar',
  endpoint: 'https://xoomar.com/api/markets/calendar?importance=high',
  attributionUrl: 'https://xoomar.com/markets/api/calendar',
  attribution: 'Data: XOOMAR',
  timeoutMs: 10_000,
  warningBeforeMinutes: warningMinutes(process.env.CALENDAR_WARNING_BEFORE_MINUTES, 30),
  warningAfterMinutes: warningMinutes(process.env.CALENDAR_WARNING_AFTER_MINUTES, 30),
} as const;

const nullableText = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return String(value).trim() || null;
};

export function normalizeCalendarPayload(payload: unknown): EconomicEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid XOOMAR calendar envelope');
  const envelope = payload as Record<string, unknown>;
  if (!Array.isArray(envelope.data)) throw new Error('Invalid XOOMAR calendar data');

  const events = new Map<string, EconomicEvent>();
  for (const candidate of envelope.data) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const row = candidate as Record<string, unknown>;
    const name = nullableText(row.eventName);
    const source = nullableText(row.source);
    const scheduledAt = nullableText(row.scheduledAt);
    const importance = nullableText(row.importance)?.toLowerCase();
    if (!name || !source || !scheduledAt || importance !== 'high') continue;
    const instant = new Date(scheduledAt);
    if (!Number.isFinite(instant.getTime()) || !/(Z|[+-]\d{2}:?\d{2})$/i.test(scheduledAt)) continue;
    const id = createHash('sha256').update(`${source}:${instant.toISOString()}:${name}`.toLowerCase()).digest('hex');
    events.set(id, {
      id, provider: calendarConfig.provider, name, source, importance: 'high',
      scheduledAt: instant.toISOString(), periodLabel: nullableText(row.periodLabel),
      previous: nullableText(row.previous), actual: nullableText(row.actual),
      forecast: nullableText(row.forecast), unit: nullableText(row.unit),
    });
  }
  return [...events.values()].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

export async function fetchProviderCalendar(etag: string | null, fetcher: typeof fetch = fetch) {
  const response = await fetcher(calendarConfig.endpoint, {
    headers: etag ? { 'If-None-Match': etag } : {},
    signal: AbortSignal.timeout(calendarConfig.timeoutMs),
  });
  if (response.status === 304) return { notModified: true as const, etag: response.headers.get('etag') ?? etag, events: [] };
  if (!response.ok) throw new Error(response.status === 429 ? `XOOMAR rate limited the request${response.headers.get('retry-after') ? `; retry after ${response.headers.get('retry-after')} seconds` : ''}` : `XOOMAR request failed (${response.status})`);
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new Error('XOOMAR returned invalid JSON'); }
  const events = normalizeCalendarPayload(payload);
  if (!events.length) throw new Error('XOOMAR returned no valid high-impact events');
  return { notModified: false as const, etag: response.headers.get('etag'), events };
}

export function warningWindow(scheduledAt: string | Date, now: Date, beforeMinutes = calendarConfig.warningBeforeMinutes, afterMinutes = calendarConfig.warningAfterMinutes) {
  const eventTime = new Date(scheduledAt).getTime();
  const deltaMs = eventTime - now.getTime();
  const active = deltaMs >= -afterMinutes * 60_000 && deltaMs <= beforeMinutes * 60_000;
  return { active, countdownMs: deltaMs, windowEndsAt: new Date(eventTime + afterMinutes * 60_000).toISOString() };
}

export function manilaDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function isManilaSyncTime(date: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  return parts === '07:00';
}

// Each daily calendar covers 07:00 Manila through 06:59 the following day.
export function calendarDayStart(now: Date): Date {
  const shifted = new Date(now.getTime() - 7 * 60 * 60_000);
  return new Date(`${manilaDate(shifted)}T07:00:00+08:00`);
}
