import { and, asc, eq, gte, isNull, lt, lte, or } from 'drizzle-orm';
import { db } from '../src/db/index.js';
import { economicCalendarSync, economicEvents } from '../src/db/schema.js';
import { calendarConfig, calendarDayStart, fetchProviderCalendar, manilaDate } from '../src/server/economicCalendar/provider.js';

export async function GET() {
  try {
    const readSync = async () => (await db.select().from(economicCalendarSync)
      .where(eq(economicCalendarSync.id, 1)).limit(1))[0];
    let sync = await readSync();
    const start = calendarDayStart(new Date());
    if ((!sync?.lastSuccessAt || sync.lastSuccessAt < start) &&
        (!sync?.leaseUntil || sync.leaseUntil.getTime() <= Date.now())) {
      try {
        await syncDailyCalendar();
      } catch {
        console.warn('Calendar refresh failed. Serving saved events.');
      }
      sync = await readSync();
    }
    const visibleFrom = new Date(Date.now() - calendarConfig.warningAfterMinutes * 60_000);
    const events = await db.select().from(economicEvents)
      .where(gte(economicEvents.scheduledAt, visibleFrom)).orderBy(asc(economicEvents.scheduledAt));
    return Response.json({
      success: true, data: events.map(event => ({
        id: event.id, name: event.eventName, source: event.source, importance: event.importance,
        scheduledAt: event.scheduledAt.toISOString(), periodLabel: event.periodLabel,
        previous: event.previous, actual: event.actual, forecast: event.forecast, unit: event.unit,
      })),
      sync: {
        lastSuccessAt: sync?.lastSuccessAt?.toISOString() ?? null,
        lastError: sync?.lastError ? 'The provider update failed.' : null,
        retryAt: sync?.leaseUntil?.toISOString() ?? null,
        stale: Boolean(sync?.lastError) || !sync?.lastSuccessAt || sync.lastSuccessAt < start,
      },
      warningWindow: { beforeMinutes: calendarConfig.warningBeforeMinutes, afterMinutes: calendarConfig.warningAfterMinutes },
      attribution: { label: 'Data: XOOMAR', url: 'https://xoomar.com/markets/api/calendar' },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ success: false, message: 'Saved economic calendar is unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function syncDailyCalendar() {
  const now = new Date();
  const start = calendarDayStart(now);
  const leaseUntil = new Date(now.getTime() + 5 * 60_000);
  const sync = economicCalendarSync;
  await db.insert(sync).values({ id: 1 }).onConflictDoNothing();
  // Only one request can claim a due refresh, even across serverless instances.
  const [claim] = await db.update(sync).set({ lastAttemptDay: manilaDate(now), leaseUntil })
    .where(and(eq(sync.id, 1),
      or(isNull(sync.lastSuccessAt), lt(sync.lastSuccessAt, start)),
      or(isNull(sync.leaseUntil), lte(sync.leaseUntil, now))))
    .returning({ etag: sync.etag });
  if (!claim) return { skipped: true, reason: 'Calendar current or refresh pending' };

  const owned = and(eq(sync.id, 1), eq(sync.leaseUntil, leaseUntil));
  try {
    const result = await fetchProviderCalendar(claim.etag);
    const complete = db.update(sync).set({
      lastSuccessAt: now, lastError: null, etag: result.etag, leaseUntil: null,
    }).where(owned);
    if (result.notModified) {
      await complete;
    } else {
      const rows = result.events.map(({ name, scheduledAt, ...event }) => ({
        ...event, eventName: name, scheduledAt: new Date(scheduledAt),
      }));
      // Neon runs the batch in one transaction. A failed insert restores the prior calendar.
      await db.batch([db.delete(economicEvents), db.insert(economicEvents).values(rows), complete]);
    }
    return { skipped: false, notModified: result.notModified, eventCount: result.events.length };
  } catch (error) {
    await db.update(sync).set({
      lastError: 'Calendar synchronization failed',
      leaseUntil: new Date(Date.now() + 30 * 60_000),
    }).where(owned);
    throw error;
  }
}
