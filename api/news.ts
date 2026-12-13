import { and, asc, gte, notInArray, sql } from 'drizzle-orm';
import { db } from '../src/db/index.js';
import { economicCalendarSync, economicEvents } from '../src/db/schema.js';
import { calendarConfig, fetchProviderCalendar, manilaDate } from '../src/server/economicCalendar/provider.js';

export async function GET() {
  try {
    const now = new Date();
    const visibleFrom = new Date(now.getTime() - calendarConfig.warningAfterMinutes * 60_000);
    const [events, syncRows] = await Promise.all([
      db.select().from(economicEvents).where(gte(economicEvents.scheduledAt, visibleFrom)).orderBy(asc(economicEvents.scheduledAt)),
      db.select().from(economicCalendarSync).where(sql`${economicCalendarSync.id} = 1`).limit(1),
    ]);
    const sync = syncRows[0];
    return Response.json({
      success: true, data: events.map(event => ({
        id: event.id, name: event.eventName, source: event.source, importance: event.importance,
        scheduledAt: event.scheduledAt.toISOString(), periodLabel: event.periodLabel,
        previous: event.previous, actual: event.actual, forecast: event.forecast, unit: event.unit,
      })),
      sync: {
        lastSuccessAt: sync?.lastSuccessAt?.toISOString() ?? null,
        lastError: sync?.lastError ?? null,
        stale: Boolean(sync?.lastError) || !sync?.lastSuccessAt || manilaDate(sync.lastSuccessAt) !== manilaDate(now),
      },
      warningWindow: { beforeMinutes: calendarConfig.warningBeforeMinutes, afterMinutes: calendarConfig.warningAfterMinutes },
      attribution: { label: 'Data: XOOMAR', url: 'https://xoomar.com/markets/api/calendar' },
    }, { headers: { 'Cache-Control': 'private, max-age=30' } });
  } catch {
    return Response.json({ success: false, message: 'Saved economic calendar is unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function syncDailyCalendar() {
  const today = manilaDate(new Date());
  await db.insert(economicCalendarSync).values({ id: 1 }).onConflictDoNothing();
  const claim = await db.update(economicCalendarSync).set({ lastAttemptDay: today, leaseUntil: new Date(Date.now() + 5 * 60_000) })
    .where(and(sql`${economicCalendarSync.id} = 1`, sql`${economicCalendarSync.lastAttemptDay} IS DISTINCT FROM ${today}`))
    .returning({ id: economicCalendarSync.id, etag: economicCalendarSync.etag });
  if (!claim.length) return { skipped: true, reason: 'Already synchronized or running today' };

  try {
    const result = await fetchProviderCalendar(claim[0].etag);
    if (!result.notModified) {
      for (const event of result.events) {
        await db.insert(economicEvents).values({
          id: event.id, provider: event.provider, eventName: event.name, source: event.source,
          importance: event.importance, scheduledAt: new Date(event.scheduledAt), periodLabel: event.periodLabel,
          previous: event.previous, actual: event.actual, forecast: event.forecast, unit: event.unit,
        }).onConflictDoUpdate({ target: economicEvents.id, set: {
          provider: event.provider, eventName: event.name, source: event.source, importance: event.importance,
          scheduledAt: new Date(event.scheduledAt), periodLabel: event.periodLabel,
          previous: event.previous, actual: event.actual, forecast: event.forecast, unit: event.unit,
        } });
      }
      const activeIds = result.events.map(event => event.id);
      if (activeIds.length) await db.delete(economicEvents).where(notInArray(economicEvents.id, activeIds));
      else await db.delete(economicEvents);
    }
    await db.update(economicCalendarSync).set({ lastSuccessAt: new Date(), lastError: null, etag: result.etag, leaseUntil: null }).where(sql`${economicCalendarSync.id} = 1`);
    return { skipped: false, notModified: result.notModified, eventCount: result.events.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Calendar synchronization failed';
    await db.update(economicCalendarSync).set({ lastError: message, leaseUntil: null }).where(sql`${economicCalendarSync.id} = 1`);
    throw error;
  }
}
