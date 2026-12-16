import React, { useEffect, useState } from 'react';
import styles from './styles/News.module.css';

interface EconomicEvent {
  id: string;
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

interface CalendarResponse {
  success: boolean;
  data: EconomicEvent[];
  sync: { lastSuccessAt: string | null; lastError: string | null; stale: boolean; retryAt?: string | null };
  warningWindow: { beforeMinutes: number; afterMinutes: number };
  attribution: { label: string; url: string };
}

const manilaFormatter = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
const dateFormatter = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const minute = 60_000;

function countdown(delta: number) {
  const total = Math.floor(Math.abs(delta) / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${delta < 0 ? 'Since scheduled time' : 'In'} ${days ? `${days}d ` : ''}${hours}h ${mins}m ${secs}s`;
}

const News: React.FC = () => {
  const [result, setResult] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const check = () => {
      if (!document.hidden) setRefresh(value => value + 1);
    };
    const poll = window.setInterval(check, 15 * minute);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/news', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const body = await response.json() as CalendarResponse;
        if (!response.ok || !body.success) throw new Error();
        if (controller.signal.aborted) return;
        setNow(Date.now());
        setResult(body);
        setErrorMessage(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrorMessage('Could not check the calendar. Please try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  const beforeMs = (result?.warningWindow.beforeMinutes ?? 30) * minute;
  const afterMs = (result?.warningWindow.afterMinutes ?? 30) * minute;
  const events = (result?.data ?? []).filter(event => Date.parse(event.scheduledAt) + afterMs >= now);
  const todayKey = dayKey.format(now);
  const todayEvents = events.filter(event => dayKey.format(Date.parse(event.scheduledAt)) === todayKey);
  const upcomingEvents = events.filter(event => !todayEvents.includes(event));
  const sync = result?.sync;
  const retry = sync?.retryAt && Date.parse(sync.retryAt) > now ? new Date(sync.retryAt) : null;

  const renderEvents = (items: EconomicEvent[]) => items.map(event => {
    const delta = new Date(event.scheduledAt).getTime() - now;
    const active = delta >= -afterMs && delta <= beforeMs;
    return <article key={event.id} className={`${styles.eventCard} ${active ? styles.eventCardActive : ''}`}>
      <div className={styles.eventHeader}>
        <span className={`${styles.impactBadge} ${styles.highImpact}`}>High impact</span>
        <span className={styles.country}>{event.source.toUpperCase()}</span>
        {active && <span className={styles.activeBadge} role="status">Risk window active</span>}
      </div>
      <h3 className={styles.eventName}>{event.name}</h3>
      <div className={styles.eventTime}>
        <time dateTime={event.scheduledAt} className={styles.date}>{manilaFormatter.format(new Date(event.scheduledAt))} PHT</time>
        <span className={active ? styles.activeCountdown : styles.countdown}>{countdown(delta)}</span>
      </div>
      {active && <p className={styles.warning}>Volatility risk window is active ({result?.warningWindow.beforeMinutes ?? 30} min before / {result?.warningWindow.afterMinutes ?? 30} min after). Informational only.</p>}
      {event.periodLabel && <p className={styles.period}>Reference period: {event.periodLabel}</p>}
      <div className={styles.eventData}>
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Actual</span><span className={styles.dataValue}>{event.actual ?? '—'}{event.actual && event.unit ? ` ${event.unit}` : ''}</span></div>
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Forecast</span><span className={styles.dataValue}>{event.forecast ?? 'Not supplied'}</span></div>
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Previous</span><span className={styles.dataValue}>{event.previous ?? '—'}{event.previous && event.unit ? ` ${event.unit}` : ''}</span></div>
      </div>
    </article>;
  });

  return <div className={styles.news}><div className="container">
    <h1 className={styles.title}>Economic Calendar</h1>
    <p className={styles.subtitle}>High-impact US releases · Philippine time (PHT)</p>
    <div className={styles.toolbar}>
      <div aria-live="polite">
        <strong className={sync && !sync.stale && !errorMessage ? styles.current : undefined}>
          {errorMessage ? 'Update unavailable' : loading ? 'Checking calendar…' :
            sync?.stale ? 'Update pending' : 'Calendar up to date'}
        </strong>
        {sync?.lastSuccessAt && <span>Last synced <time dateTime={sync.lastSuccessAt}>
          {manilaFormatter.format(new Date(sync.lastSuccessAt))} PHT
        </time></span>}
      </div>
      <button type="button" className={styles.refreshButton} disabled={loading}
        onClick={() => { setLoading(true); setRefresh(value => value + 1); }}>
        {loading ? 'Checking…' : 'Refresh'}
      </button>
    </div>
    {sync?.stale && <div className={styles.stale} role="status">
      {sync.lastSuccessAt ? 'Showing the last saved calendar. Times may have changed.' : 'Waiting for the first calendar update.'}
      {sync.lastError && retry && ` The next check can retry after ${manilaFormatter.format(retry)} PHT.`}
      {!sync.lastError && retry && ' An update is in progress.'}
    </div>}
    {!loading && errorMessage && <div className={styles.error} role="alert">
      {errorMessage}{result && ' Showing previously loaded events.'}
    </div>}
    {result && !sync?.stale && !errorMessage && events.length === 0 &&
      <div className={styles.noEvents}>No upcoming high-impact releases are listed.</div>}
    {result && events.length > 0 && <>
      <section className={styles.section} aria-labelledby="today-events"><h2 id="today-events" className={styles.sectionTitle}>Today · {dateFormatter.format(new Date(now))}</h2>{todayEvents.length ? <div className={styles.eventsList}>{renderEvents(todayEvents)}</div> : <p className={styles.sectionEmpty}>No remaining releases listed for today.</p>}</section>
      <section className={styles.section} aria-labelledby="upcoming-events"><h2 id="upcoming-events" className={styles.sectionTitle}>Upcoming events</h2>{upcomingEvents.length ? <div className={styles.eventsList}>{renderEvents(upcomingEvents)}</div> : <p className={styles.sectionEmpty}>No other upcoming releases.</p>}</section>
    </>}
    <aside className={styles.note}><p>Daily sync is scheduled for 7 AM PHT. Refresh checks the saved calendar and retries overdue updates. Warnings are informational only.</p><p><a href={result?.attribution.url ?? 'https://xoomar.com/markets/api/calendar'} target="_blank" rel="noreferrer">{result?.attribution.label ?? 'Data: XOOMAR'}</a></p></aside>
  </div></div>;
};

export default News;
