import React, { useCallback, useEffect, useState } from 'react';
import styles from './styles/News.module.css';

interface EconomicEvent {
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
}

const News: React.FC = () => {
  const [events, setEvents] = useState<EconomicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchEconomicCalendar = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/news', { signal });
      const result: { success?: boolean; data?: EconomicEvent[]; message?: string } = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.message || 'Calendar data is temporarily unavailable. Please try again shortly.');
      }
      setEvents(result.data);
      setLastUpdated(new Date());
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setEvents([]);
      setErrorMessage(error instanceof Error ? error.message : 'Calendar data is temporarily unavailable.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const request = setTimeout(() => void fetchEconomicCalendar(controller.signal), 0);
    return () => {
      clearTimeout(request);
      controller.abort();
    };
  }, [fetchEconomicCalendar]);

  const getImpactColor = (impact: string) => {
    switch (impact.toLowerCase()) {
      case 'high': return styles.highImpact;
      case 'medium': return styles.mediumImpact;
      case 'low': return styles.lowImpact;
      default: return styles.unknownImpact;
    }
  };

  const formatDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
  });

  const formatTime = (time: string) => {
    const match = /^(\d{1,2}):(\d{2})/.exec(time);
    if (!match) return 'TBA';
    const hour = Number(match[1]);
    return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
  };

  const formatNumber = (num: number | null) => num === null ? 'N/A' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(num);

  return (
    <div className={styles.news}>
      <div className="container">
        <h1 className={styles.title}>Economic Calendar</h1>
        <p className={styles.subtitle}>Stay informed about upcoming economic events that impact financial markets</p>

        <div className={styles.toolbar}>
          {lastUpdated && <span>Updated {lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
          <button className={styles.refreshButton} onClick={() => void fetchEconomicCalendar()} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>

        <div className={styles.legend}>
          <span className={styles.legendItem}><span className={`${styles.impactDot} ${styles.highImpact}`} />High Impact</span>
          <span className={styles.legendItem}><span className={`${styles.impactDot} ${styles.mediumImpact}`} />Medium Impact</span>
          <span className={styles.legendItem}><span className={`${styles.impactDot} ${styles.lowImpact}`} />Low Impact</span>
        </div>

        {loading && <div className={styles.loading} role="status">Loading economic events…</div>}
        {!loading && errorMessage && (
          <div className={styles.error} role="alert">
            <p>{errorMessage}</p>
            <p>Check the server-side <code>RAPIDAPI_KEY</code> configuration, then retry.</p>
            <button className={styles.refreshButton} onClick={() => void fetchEconomicCalendar()}>Try again</button>
          </div>
        )}
        {!loading && !errorMessage && events.length === 0 && (
          <div className={styles.noEvents}>No economic events are available for the next 7 days.</div>
        )}
        {!loading && !errorMessage && events.length > 0 && (
          <div className={styles.eventsList}>
            {events.map((event) => (
              <article key={event.id} className={styles.eventCard}>
                <div className={styles.eventHeader}>
                  <span className={`${styles.impactBadge} ${getImpactColor(event.impact)}`}>{event.impact}</span>
                  {event.country && <span className={styles.country}>{event.country}</span>}
                  {event.currency && <span className={styles.currency}>{event.currency}</span>}
                </div>
                <h2 className={styles.eventName}>{event.name}</h2>
                <div className={styles.eventTime}>
                  <span className={styles.date}>{formatDate(event.date)}</span>
                  <span className={styles.time}>{formatTime(event.time)}</span>
                </div>
                <div className={styles.eventData}>
                  <div className={styles.dataPoint}><span className={styles.dataLabel}>Actual</span><span className={styles.dataValue}>{formatNumber(event.actual)}</span></div>
                  <div className={styles.dataPoint}><span className={styles.dataLabel}>Forecast</span><span className={styles.dataValue}>{formatNumber(event.estimate)}</span></div>
                  <div className={styles.dataPoint}><span className={styles.dataLabel}>Previous</span><span className={styles.dataValue}>{formatNumber(event.previous)}</span></div>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className={styles.note}>
          <p><strong>Note:</strong> Calendar information is provided by an external service. Verify important releases with official sources.</p>
        </div>
      </div>
    </div>
  );
};

export default News;
