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
  sync: { lastSuccessAt: string | null; lastError: string | null; stale: boolean };
  warningWindow: { beforeMinutes: number; afterMinutes: number };
  attribution: { label: string; url: string };
}

const manilaFormatter = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
const dateFormatter = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full' });
const minute = 60_000;

function countdown(delta: number) {
  const total = Math.floor(Math.abs(delta) / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${delta < 0 ? 'Released' : 'In'} ${days ? `${days}d ` : ''}${hours}h ${mins}m ${secs}s`;
}

const News: React.FC = () => {
  const [result, setResult] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/news', { signal: controller.signal })
      .then(async response => {
        const body = await response.json() as CalendarResponse & { message?: string };
        if (!response.ok || !body.success) throw new Error(body.message || 'Saved calendar data is unavailable.');
        setNow(Date.now());
        setResult(body);
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setErrorMessage(error instanceof Error ? error.message : 'Calendar data is unavailable.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  const events = result?.data ?? [];
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const todayEvents = events.filter(event => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(event.scheduledAt)) === todayKey);
  const upcomingEvents = events.filter(event => !todayEvents.includes(event));
  const beforeMs = (result?.warningWindow.beforeMinutes ?? 30) * minute;
  const afterMs = (result?.warningWindow.afterMinutes ?? 30) * minute;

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
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Actual</span><span className={styles.dataValue}>{event.actual ?? '—'}{event.unit ? ` ${event.unit}` : ''}</span></div>
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Forecast</span><span className={styles.dataValue}>{event.forecast ?? 'Not supplied'}</span></div>
        <div className={styles.dataPoint}><span className={styles.dataLabel}>Previous</span><span className={styles.dataValue}>{event.previous ?? '—'}{event.unit ? ` ${event.unit}` : ''}</span></div>
      </div>
    </article>;
  });

  return <div className={styles.news}><div className="container">
    <h1 className={styles.title}>Economic Calendar</h1>
    <p className={styles.subtitle}>High impact US economic releases and configurable news risk windows.</p>
    <div className={styles.toolbar}>
      <span>{result?.sync.lastSuccessAt ? `Last successful sync: ${manilaFormatter.format(new Date(result.sync.lastSuccessAt))} PHT` : 'No successful sync recorded'}</span>
    </div>
    {result?.sync.stale && <div className={styles.stale} role="status"><strong>Calendar may be outdated.</strong> The latest scheduled sync failed{result.sync.lastError ? `: ${result.sync.lastError}` : ''}. Events below are from the last successful update ({result.sync.lastSuccessAt ? `${manilaFormatter.format(new Date(result.sync.lastSuccessAt))} PHT` : 'unknown time'}).</div>}
    {loading && <div className={styles.loading} role="status">Loading saved economic events…</div>}
    {!loading && errorMessage && <div className={styles.error} role="alert">{errorMessage}</div>}
    {!loading && !errorMessage && events.length === 0 && <div className={styles.noEvents}>No upcoming high impact events are available.</div>}
    {!loading && !errorMessage && events.length > 0 && <>
      <section className={styles.section} aria-labelledby="today-events"><h2 id="today-events" className={styles.sectionTitle}>Today · {dateFormatter.format(new Date(now))}</h2>{todayEvents.length ? <div className={styles.eventsList}>{renderEvents(todayEvents)}</div> : <p className={styles.sectionEmpty}>No high impact releases scheduled today.</p>}</section>
      <section className={styles.section} aria-labelledby="upcoming-events"><h2 id="upcoming-events" className={styles.sectionTitle}>Upcoming events</h2>{upcomingEvents.length ? <div className={styles.eventsList}>{renderEvents(upcomingEvents)}</div> : <p className={styles.sectionEmpty}>No other upcoming releases.</p>}</section>
    </>}
    <aside className={styles.note}><p>Warnings are informational and do not execute, close, or block trades. Times shown in Philippine Time (Asia/Manila).</p><p><a href={result?.attribution.url ?? 'https://xoomar.com/markets/api/calendar'} target="_blank" rel="noreferrer">{result?.attribution.label ?? 'Data: XOOMAR'}</a></p></aside>
  </div></div>;
};

export default News;
